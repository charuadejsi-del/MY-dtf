// Relais du collecteur PrintExp (programme Windows My DTF uniquement : window.mydtfCollector).
// Reçoit les relevés, les enregistre avec la session de l'équipe, puis accuse réception :
// le programme ne retire un passage de son journal local qu'après cet accusé (pas de perte si le réseau tombe,
// et pas de doublon grâce à la clé unique côté serveur).
import { sb } from './sb.js';
import { slipsTick } from './slips.js';
import {paired,stationCall} from './nexusStation.js';
let stop = null, busy = false, queued = null, failures=0, retryAt=0;
export function startCollectorRelay(onChange) {
  const c = typeof window !== 'undefined' && window.mydtfCollector;
  if (!c || stop) return;
  const send = async d => {
    if (busy) { queued = d; return; }
    if(Date.now()<retryAt)return; // collector retains unacknowledged runs; retry on its next report
    busy = true;
    try {
      if(paired()){
        const result=await stationCall('report',{collector:d.collector||'pc',live:d.live||[],runs:(d.runs||[]).slice(0,100)});
        failures=0;retryAt=0;if(result.acked?.length)c.ack(result.acked);onChange?.(d);
        // Slip printing still uses the signed-in user's permissions.
        if((await sb.auth.getSession()).data.session)slipsTick(d.collector);
      }else{
        const {data,error}=await sb.rpc('dtf_printexp_report',{p_collector:d.collector||'pc',p_live:d.live||[],p_runs:d.runs||[]});
        if(error)throw error;failures=0;retryAt=0;if(data?.length)c.ack(data);onChange?.(d);slipsTick(d.collector);
      }
    } catch (_) { failures=Math.min(failures+1,4);retryAt=Date.now()+Math.min(30000,2000*2**failures); /* never acknowledge failed reports */ }
    busy = false;
    if (queued) { const n = queued; queued = null; send(n); }
  };
  stop = c.onReport(send);
}
