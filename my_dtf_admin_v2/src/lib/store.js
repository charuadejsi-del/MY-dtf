import { derived, writable, get } from 'svelte/store';
import {mergeLiveReading} from './fastSync.js';
import {createDisplayCache} from './displayCache.js';

export const me = writable(null);        // profil connecté
export const settings = writable(null);
export const staff = writable([]);       // équipe (hors clients)
export const shift = writable(null);     // { since } si pointé
export const badges = writable({});      // compteurs du menu
export const sheet = writable(null);     // { component, props } panneau latéral / bas
export const modal = writable(null);     // { component, props }
export const toastMsg = writable(null);
export const liveTick = writable(0);     // actualisation générale : action locale ou rattrapage
const orderEvents = writable(0);
const chatEvents = writable(0);
const productionEvents = writable(0);
export const ordersTick = derived([liveTick, orderEvents], ([all, orders]) => all + orders);
export const chatTick = derived([liveTick, chatEvents], ([all, chat]) => all + chat);
export const productionTick = derived([liveTick, productionEvents], ([all, production]) => all + production);
export const workshopTick = derived([liveTick, orderEvents, productionEvents], ([all, orders, production]) => all + orders + production);

export function refreshSections(sections) {
  if (sections.has('all')) {
    liveTick.update(n => n + 1);
    return;
  }
  if (sections.has('orders')) orderEvents.update(n => n + 1);
  if (sections.has('chat')) chatEvents.update(n => n + 1);
  if (sections.has('production')) productionEvents.update(n => n + 1);
}

let th;
import { settleLiquidAction } from './liquidAsk.js';
export function toast(text, error = false) {
  settleLiquidAction(error);
  toastMsg.set({ text, error });
  clearTimeout(th);
  th = setTimeout(() => toastMsg.set(null), 3400);
}
export const openSheet = (component, props = {}) => sheet.set({ component, props });
export const closeSheet = () => sheet.set(null);
export const openModal = (component, props = {}) => modal.set({ component, props });
export const closeModal = () => modal.set(null);

export const staffName = id => get(staff).find(s => s.id === id)?.full_name || '—';
export const isMgr = () => ['admin', 'manager'].includes(get(me)?.role);

// Parc de machines (tableau de bord temps réel) — partagé par toutes les vues.
// Services (DTF, UV DTF, UV DTF TPU…) et service de chaque machine.
export const services = writable([]);
export const machineSvc = writable({});
// Tous les services qu'une machine sait faire (service principal inclus).
export const machineSvcs = writable({});
export const svcColors = writable([]);
export const machineCan = (map, machineId, service) => (map[machineId] || ['dtf']).includes(service || 'dtf');
export const svcName = id => (get(services).find(v => v.id === (id || 'dtf')) || { name: id || 'DTF' }).name;
const displayCache=createDisplayCache();
let displayScope=null,displayEpoch=0;
const appliedDisplay=new Map();
me.subscribe(p=>{
  const scope=p?.id?JSON.stringify([p.id,p.role]):null;
  if(scope===displayScope)return;
  displayScope=scope;displayEpoch++;displayCache.setScope(scope);appliedDisplay.clear();
  services.set([]);svcColors.set([]);machineSvc.set({});machineSvcs.set({});
});
const SERVICE_KEYS=['services','colors','machineMapping'];
export function invalidateServices(...keys){for(const key of keys)displayCache.invalidate(key);}
export async function loadServices(cached=false,keys=SERVICE_KEYS){
  if(!displayScope)return;
  const epoch=displayEpoch;
  if(!cached)invalidateServices(...keys);
  const {sb,startupRead}=await import('./sb.js');
  if(epoch!==displayEpoch)return;
  const reads={
    services:[()=>startupRead(()=>sb.from('dtf_services').select('*').order('sort')),v=>services.set(v)],
    colors:[()=>startupRead(()=>sb.from('dtf_option_colors').select('*').order('sort')),v=>svcColors.set(v)],
    machineMapping:[()=>startupRead(()=>sb.from('dtf_machines').select('id,service_id,services')),ms=>{
      machineSvc.set(Object.fromEntries(ms.map(m=>[m.id,m.service_id])));
      machineSvcs.set(Object.fromEntries(ms.map(m=>[m.id,[...new Set([m.service_id||'dtf',...(m.services||[])])]])));
    }]
  };
  await Promise.all(keys.map(async key=>{
    const [read,apply]=reads[key];
    try{const data=await displayCache.read(key,read);if(epoch===displayEpoch&&appliedDisplay.get(key)!==data){appliedDisplay.set(key,data);apply(data);}}
    catch(_){/* Keep the last successful display data; next recovery or manual refresh retries. */}
  }));
}
export const board = writable(null);
export const liveOrphans = writable([]);
// État PrintExp affichable : la connexion, l'activité et la fraîcheur sont trois signaux distincts.
export const LIVE_STALE_S = 45;
// Lecteur qui signale une machine éteinte : battement espacé (120 s), donc fraîcheur tolérée plus longue.
export const LIVE_STALE_OFFLINE_S = 180;
export const liveStaleLimit = l => (l?.connection === 'connected' ? LIVE_STALE_S : LIVE_STALE_OFFLINE_S);
// Mode « événements » (essai par machine) : le PC n'envoie qu'aux changements, le relevé reste
// valable jusqu'à lease_until, et l'écran estime l'avancement avec la vitesse du lecteur.
export function liveNow(l, now = Date.now()) {
  if (!l?.lease_until || l.activity !== 'printing' || !(+l.speed_m_h > 0) || !Number.isFinite(+l.printed_m) || l.printed_m === null) return l;
  const t0 = Date.parse(l.read_at), until = Math.min(now, Date.parse(l.lease_until));
  if (!Number.isFinite(t0) || !Number.isFinite(until)) return l;
  const dt = Math.max(0, (until - t0) / 1000);
  if (!dt) return l;
  const planned = +l.planned_m;
  let p = +l.printed_m + (+l.speed_m_h) * dt / 3600;
  if (planned > 0) p = Math.min(p, planned);
  const progress = planned > 0 ? Math.min(100, (p / planned) * 100) : l.progress;
  const rem = l.remaining_seconds == null ? null : Math.max(0, Math.round(+l.remaining_seconds - dt));
  return { ...l, printed_m: +p.toFixed(3), progress: progress == null ? progress : +(+progress).toFixed(1), remaining_seconds: rem, estimated: true };
}
export function liveView(l, now = Date.now()) {
  if (!l) return null;
  l = liveNow(l, now);
  const leased = !!l.lease_until && Date.parse(l.lease_until) >= now;
  const age = (now - new Date(l.read_at).getTime()) / 1000;
  const updatedAge = (now - new Date(l.updated_at).getTime()) / 1000;
  const stale = !leased && (!l.read_at || !l.updated_at || ![age, updatedAge].every(v => Number.isFinite(v) && v >= -15 && v <= liveStaleLimit(l)));
  const conn = stale || l.connection === 'unknown' ? { t: stale ? 'قراءة غير حديثة' : 'اتصال غير مؤكد', c: 'amber' } : l.connection === 'connected' ? { t: 'متصلة', c: 'green' } : { t: 'غير متصلة', c: 'red' };
  const act = stale || l.connection !== 'connected' ? null : l.activity === 'printing' ? { t: 'تطبع الآن', c: 'green' } : l.activity === 'paused' ? { t: 'متوقفة مؤقتاً', c: 'amber' }
    : l.activity === 'error' ? { t: 'خطأ في الطابعة', c: 'red' } : l.activity === 'idle' ? { t: 'لا تطبع', c: 'blue' } : null;
  return { ...l, age, stale, conn, act, activeJob: !!act && ['printing','paused'].includes(l.activity) };
}
export function machineLive(x, now = Date.now()) {
  if (x?.live_error) return { ...(x.live?.machine_id===x.id&&x.live?.printer_key===x.printexp_id?x.live:{}), activeJob:false, state: 'unavailable', t: 'تعذّر تحديث الاتصال', c: 'amber', linked: !!x.printexp_id };
  if (!x?.printexp_id) return { state: 'unlinked', t: 'غير مربوطة بـ PrintExp', c: 'gray', linked: false };
  const l = x.live;
  const v = l && l.machine_id === x.id && l.printer_key === x.printexp_id ? liveView(l, now) : null;
  if (!v) return { state: 'stale', t: 'بانتظار أول قراءة', c: 'amber', linked: true };
  const state = v.stale ? 'stale' : v.connection !== 'connected' ? (v.connection === 'disconnected' ? 'disconnected' : 'unknown') : v.act ? v.activity : 'unknown';
  const preparing = state === 'printing' && l.reader_diagnostic === 'preparing';
  const t = state === 'idle' ? 'متصلة — لا تطبع' : preparing ? 'في التحضير — لم تبدأ الطباعة بعد' : v.act?.t || v.conn.t;
  return { ...v, state, preparing, t, c: preparing ? 'amber' : v.act?.c || v.conn.c, linked: true };
}
export function machinePrinting(x, now = Date.now()) {
  const v = machineLive(x, now);
  return v.state === 'unlinked' ? x.status === 'running' : v.state === 'printing';
}
export const OUTCOME = { completed: ['اكتملت', 'green'], cancelled: ['أُلغيت', 'amber'], failed: ['فشلت', 'red'], unknown: ['النتيجة غير معروفة', 'gray'] };
let boardRequest=null,lastBoard=0,liveRevision=0,boardEpoch=0,boardScope=null;
me.subscribe(p=>{const next=p?.id?JSON.stringify([p.id,p.role]):null;if(next===boardScope)return;boardScope=next;boardEpoch++;boardRequest=null;lastBoard=0;board.set(null);liveOrphans.set([]);});
export function applyLiveReading(l){
 if(!l?.machine_id||!l.printer_key||!get(me)?.id)return;
 liveRevision++;
 board.update(rows=>mergeLiveReading(rows,l));
}
export function loadBoard(cached=false) {
 const owner=get(me)?.id;if(!owner)return Promise.resolve([]);
 if(boardRequest)return boardRequest;
 if(cached&&get(board)&&Date.now()-lastBoard<15000)return Promise.resolve(get(board));
 const revision=liveRevision,epoch=boardEpoch;
 const pending=(async()=>{
  try{
   const {sb,startupRead}=await import('./sb.js');
   const data=await startupRead(()=>sb.rpc('dtf_fast_board'));
   if(get(me)?.id!==owner||epoch!==boardEpoch)return [];
   const L=data.live||[],ids=data.ids||[],P=Object.fromEntries(ids.map(r=>[r.id,r.printexp_id])),previous=get(board)||[];
   let rows=(data.rows||[]).map(x=>{const key=P[x.id]||null;
     return {...x,print_client:(data.clients||[]).find(z=>z.machine_id===x.id)||null,assigned_operator_id:ids.find(r=>r.id===x.id)?.assigned_operator_id||null,printexp_id:key,live_error:false,live:key?L.find(l=>l.machine_id===x.id&&l.printer_key===key)||null:null};
   });
   // Keep newer readings received while the snapshot was in flight; never copy across a changed reader.
   if(revision!==liveRevision)for(const x of previous)if(x.live)rows=mergeLiveReading(rows,x.live);
   liveOrphans.set(L.filter(l=>!l.machine_id||P[l.machine_id]!==l.printer_key));
   board.set(rows);lastBoard=Date.now();return rows;
  }catch(e){if(get(me)?.id!==owner||epoch!==boardEpoch)return [];if(get(me)?.role==='printer')board.set([]);else board.update(rows=>rows?.map(x=>({...x,live_error:true}))||null);return get(board)||[];}
 })().finally(()=>{if(boardRequest===pending)boardRequest=null;});
 boardRequest=pending;return pending;
}
// Machine choisie par le poste d'impression (mémorisée sur cet appareil).
const MK = 'mydtf.machine';
let saved = null; try { saved = localStorage.getItem(MK); } catch (_) {}
export const myMachine = writable(saved);
myMachine.subscribe(v => { try { v ? localStorage.setItem(MK, v) : localStorage.removeItem(MK); } catch (_) {} });
// État déclaré de la machine (choisi par l'équipe). « idle » = à l'arrêt, pas forcément prête à imprimer.
export const MSTATUS = { idle: ['متوقفة', 'idle', 'blue'], running: ['تطبع', 'run', 'green'], maintenance: ['صيانة', 'maint', 'amber'], down: ['عطل', 'down', 'red'] };
// Aptitude réelle à imprimer, déduite de l'état ET du rouleau : t = libellé, c = couleur, block = impression impossible, why = raison / action.
export function readiness(x) {
  if (!x) return { t: '—', c: 'gray' };
  const left = +x.roll_remaining, hasRoll = !!x.roll_code;
  if (x.active === false) return { t: 'غير مفعّلة', c: 'gray', block: true, why: 'الآلة موقوفة من الإعدادات' };
  if (x.status === 'down') return { t: 'معطّلة', c: 'red', block: true, why: x.status_note || 'عطل — أصلح الآلة ثم غيّر حالتها' };
  if (x.status === 'maintenance') return { t: 'في الصيانة', c: 'amber', block: true, why: x.status_note || 'صيانة جارية' };
  if (x.status === 'running') return hasRoll ? { t: 'تطبع', c: 'green' } : { t: 'تطبع — دون رولو مسجّل', c: 'amber', why: 'سجّل الرولو المركّب حتى يُحسب الاستهلاك' };
  if (!hasRoll) return { t: 'تحتاج رولو', c: 'amber', block: true, why: 'لا يوجد رولو مركّب — ركّب رولو لتبدأ الطباعة' };
  if (left <= 0) return { t: 'الرولو انتهى', c: 'red', block: true, why: 'الرولو فارغ — بدّله برولو جديد' };
  if (left <= +x.alert_m) return { t: 'جاهزة — الرولو ينفد', c: 'amber', why: `بقي ${left.toFixed(1)} م فقط — جهّز رولو جديداً` };
  return { t: 'جاهزة للطباعة', c: 'green' };
}
export const tv = writable(false);
