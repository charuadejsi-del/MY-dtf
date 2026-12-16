import { createClient } from '@supabase/supabase-js';
import { CONFIG } from '../config.js';
import { authFetch, withStartupDeadline } from './startup.js';
import {requireRestSession} from './sessionWork.js';
import {viewSection,readOperational,changedBy,invalidateOperational} from './operationSync.js';

export const sb = createClient(
  CONFIG.supabaseUrl,
  CONFIG.supabaseAnonKey,
  { global: { fetch: requireRestSession(CONFIG.supabaseUrl,CONFIG.supabaseAnonKey,authFetch(CONFIG.supabaseUrl)) }, realtime: { params: { eventsPerSecond: 5 } } },
);

// Session perdue (jeton expiré / révoqué) : la requête part en « anon » → « permission denied ».
const lostSession = e => e && (e.code === 'PGRST301' || /JWT expired|invalid JWT|JWT is expired|invalid token/i.test(e.message || ''));
const invalidSession = e => e && ['refresh_token_not_found','refresh_token_already_used','session_not_found','user_not_found'].includes(e.code);
export const retryableRead = e => /Failed to fetch|NetworkError|network request failed|timeout|timed out|connection reset/i.test(e?.message || String(e)) || [502,503,504].includes(e?.status);
export async function retryRead(read) {
  for (let attempt = 0; ; attempt++) {
    try { return await read(); } catch (e) {
      if (attempt >= 2 || !retryableRead(e)) throw e;
      await new Promise(resolve => setTimeout(resolve, attempt === 0 ? 500 : 1500));
    }
  }
}
let healing = null;
/** Tente de récupérer la session une seule fois (partagé entre les appels simultanés). */
export async function heal() {
  if (!healing) healing = (async () => {
    const { data, error } = await sb.auth.getSession();
    if (error) { if (invalidSession(error)) return false; throw error; }
    if (data.session && data.session.expires_at * 1000 > Date.now() + 30000) return true;
    if (!data.session) return false;
    const r = await sb.auth.refreshSession();
    if (r.error) { if (invalidSession(r.error)) return false; throw r.error; }
    return !!r.data.session;
  })().finally(() => { healing = null; });
  return healing;
}
// Only used by the login flow. Never wrap or replay a mutation.
export const startupSession=()=>withStartupDeadline(async()=>{const {data,error}=await sb.auth.getSession();if(error)throw error;return data.session;});
export const startupRead=build=>withStartupDeadline(async signal=>{const {data,error}=await build().abortSignal(signal);if(error)throw error;return data;});
export const SESSION_LOST = 'انتهت جلستك — أعد الدخول بحسابك';

export async function rpc(fn, args = {}) {
  let { data, error } = await sb.rpc(fn, args);
  if (error && lostSession(error)) {
    const ok = await heal();
    if (!ok) { window.dispatchEvent(new Event('mydtfsessionlost')); throw new Error(SESSION_LOST); }
    // Do not replay RPCs automatically: some modify orders or payments.
    window.dispatchEvent(new Event('mydtfhealed'));
  }
  if (error) throw error;
  const changed=changedBy(fn);if(changed.length)invalidateOperational(...changed);
  return data;
}

// Explicit read-only display API. Authoritative scans, confirmations, and mutations still use rpc.
export function viewRpc(fn,args={},opts={}){const section=viewSection(fn);return section?readOperational(section,JSON.stringify([fn,args]),()=>rpc(fn,args),{daily:['dtf_counter_today','dtf_bins_board','dtf_press_station_queue','dtf_press_stats'].includes(fn),...opts}):rpc(fn,args);}

export async function q(promise) {
  const { data, error } = await promise;
  if (error && lostSession(error)) {
    const ok = await heal();
    window.dispatchEvent(new Event(ok ? 'mydtfhealed' : 'mydtfsessionlost'));
    if (!ok) throw new Error(SESSION_LOST);
  }
  if (error) throw error;
  return data;
}

/** URLs signées en un seul appel (miniatures si disponibles). */
export async function signedUrls(paths, download = false) {
  const list = [...new Set(paths.filter(p => typeof p === 'string' && p.trim().length > 0))];
  if (!list.length) return {};
  const { data } = await sb.storage.from('dtf-images').createSignedUrls(list, 3600, download ? { download: true } : undefined);
  return Object.fromEntries((data || []).map(d => [d.path, d.signedUrl]));
}

export const invokeDhd = body => invokeAdmin(body, 'dtf-dhd');
export async function invokeAdmin(body, fn = 'dtf-admin') {
  const { data, error } = await sb.functions.invoke(fn, { body });
  if (error) {
    let msg = error.message;
    try { msg = (await error.context.json()).error || msg; } catch (_) {}
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export function errMsg(e) {
  const m = (e && (e.message || e.error_description || e.error)) || String(e);
  if (/Invalid login/i.test(m)) return 'البريد الإلكتروني أو كلمة السر غير صحيحة';
  if (/Failed to fetch|NetworkError|timeout|timed out|aborted|AbortError|connection reset|504|503/i.test(m)) return 'تعذّر الاتصال بالخادم مؤقتًا';
  return m;
}
