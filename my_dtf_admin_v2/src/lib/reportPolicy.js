// Local polling remains unchanged. Send state transitions and all durable runs immediately;
// live-only repeats: see heartbeatMs (printing stays well below the 45-second server freshness threshold).
export function liveSignature(rows){return JSON.stringify((rows||[]).map(x=>[x.printer_key,x.source,x.connection,x.activity,x.job_name,x.live_run_key,x.reader_diagnostic,x.live_quality]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));}
export function shouldReport(body,last,now,events=false){if(body.runs?.length)return true;if(!body.live?.length)return false;if(!last||liveSignature(body.live)!==last.signature)return true;if(!body.live.some(busyRow))return now-last.at>=HEARTBEAT.quiet;if(events)return eventDue(body.live,last,now);return now-last.at>=heartbeatMs(body.live);}
const busyRow=x=>['printing','paused'].includes(x.activity);
// Mode « événements » : l'écran prolonge le dernier relevé avec speed_m_h ; on ne renvoie que si le réel
// s'écarte de cette estimation de plus de EVENTS.drift mètres, ou pour renouveler le bail (90 s côté serveur).
export const EVENTS={refresh:60000,offline:120000,drift:0.25};
const num=v=>v===null||v===undefined||v===''?NaN:Number(v);
export function predictPrinted(prev,t){if(!prev||!Number.isFinite(prev.printed)||!Number.isFinite(prev.t))return NaN;if(!(prev.speed>0))return prev.printed;let p=prev.printed+prev.speed*Math.max(0,t-prev.t)/3600000;if(prev.planned>0)p=Math.min(p,prev.planned);return p;}
export function liveSnapshot(rows,now){return Object.fromEntries((rows||[]).map(r=>{const t=Date.parse(r.read_at);return [r.printer_key,{printed:num(r.printed_m),planned:num(r.planned_m),speed:r.activity==='printing'?num(r.speed_m_h):0,t:Number.isFinite(t)?t:now}];}));}
function eventDue(rows,last,now){
 for(const r of rows){
  if(r.activity!=='printing')continue;
  const prev=last.rows?.[r.printer_key],cur=num(r.printed_m);if(!prev)return true;if(!Number.isFinite(cur))continue;
  const t=Date.parse(r.read_at),pred=predictPrinted(prev,Number.isFinite(t)?t:now);
  if(!Number.isFinite(pred)||Math.abs(cur-pred)>EVENTS.drift)return true;
 }
 return now-last.at>=(rows.some(x=>x.connection==='connected')?EVENTS.refresh:EVENTS.offline);
}
// Rythme du « battement » quand rien ne change : impression 9 s (suivi des mètres, hors mode événements).
// 12/12/2026 : machine qui n'imprime pas (allumée ou éteinte) ⇒ un seul envoi toutes les 10 min (« quiet ») ;
// tout changement d'état part immédiatement ; le serveur garde ce relevé valable 12 min (lease_until).
// idle/offline restent pour les anciens appels de heartbeatMs.
export const HEARTBEAT={active:9000,idle:600000,offline:600000,quiet:600000};
export function heartbeatMs(live){const rows=live||[];if(rows.some(x=>['printing','paused'].includes(x.activity)))return HEARTBEAT.active;if(rows.some(x=>x.connection==='connected'))return HEARTBEAT.idle;return HEARTBEAT.offline;}
export function nextReportRetry(failures,random=Math.random()){return Math.min(120000,8000*2**Math.min(4,Math.max(0,failures)))+Math.floor(random*3000);}
// Mode événements actif seulement si toutes les machines du relevé ont un bail (tableau de bord ou réponse du poste).
export function eventsActive(body,keys){return !!body?.live?.length&&body.live.every(r=>keys.has(r.printer_key));}
