import { t as _t } from './i18n.js';
import { createClient } from '@supabase/supabase-js';
import { CONFIG } from '../config.js';
import {boundedFetch,transient} from './network.js';
export const sb = createClient(
  CONFIG.supabaseUrl,
  CONFIG.supabaseAnonKey,
  { global:{fetch:boundedFetch(CONFIG.supabaseUrl)}, realtime: { params: { eventsPerSecond: 5 } } },
);
export const BUCKET = 'dtf-images';
export async function q(p) { const { data, error } = await p; if (error) throw error; return data; }
export async function rpc(fn, args = {}) { const { data, error } = await sb.rpc(fn, args); if (error) throw error; return data; }
export function errMsg(e) {
  const m = (e && (e.message || e.error_description || e.error)) || String(e);
  if (/Invalid login/i.test(m)) return _t('البريد الإلكتروني أو كلمة السر غير صحيحة');
  if (/already registered|already been registered/i.test(m)) return _t('هذا البريد مسجّل من قبل، ادخل بكلمة السر');
  if (/Password should be/i.test(m)) return _t('كلمة السر قصيرة جداً (6 أحرف على الأقل)');
  if (/Email not confirmed/i.test(m)) return _t('أكّد بريدك الإلكتروني أولاً من الرسالة التي وصلتك');
  if (typeof navigator!=='undefined'&&navigator.onLine===false) return _t('لا يوجد اتصال بالإنترنت');
  if(transient(e))return _t('تعذّر الاتصال بالخادم مؤقتاً — أعد المحاولة دون إنشاء حساب جديد');
  return m;
}
