// Local polling remains unchanged. Send state transitions and all durable runs immediately;
// live-only repeats: see heartbeatMs (printing stays well below the 45-second server freshness threshold).
export function liveSignature(rows){return JSON.stringify((rows||[]).map(x=>[x.printer_key,x.source,x.connection,x.activity,x.job_name,x.live_run_key,x.reader_diagnostic,x.live_quality]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));}
export function shouldReport(body,last,now){if(body.runs?.length)return true;if(!body.live?.length)return false;if(!last||liveSignature(body.live)!==last.signature)return true;return now-last.at>=heartbeatMs(body.live);}
// Rythme du « battement » quand rien ne change : impression 9 s (inchangé, suivi des mètres) ;
// machine allumée sans impression 30 s (reste sous les 45 s de fraîcheur) ;
// machine éteinte / lecteur sans connexion 120 s (l'écran accepte 180 s pour cet état).
export const HEARTBEAT={active:9000,idle:30000,offline:120000};
export function heartbeatMs(live){const rows=live||[];if(rows.some(x=>['printing','paused'].includes(x.activity)))return HEARTBEAT.active;if(rows.some(x=>x.connection==='connected'))return HEARTBEAT.idle;return HEARTBEAT.offline;}
export function nextReportRetry(failures,random=Math.random()){return Math.min(120000,8000*2**Math.min(4,Math.max(0,failures)))+Math.floor(random*3000);}
