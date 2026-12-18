// Suppression immédiate, dans R2, des fichiers des commandes annulées ou refusées.
// Lancée par le personnel connecté (site admin, programme Windows) dès qu'une commande change.
import {sb} from './sb.js';
import {CONFIG} from '../config.js';
let running=false,last=0;
export async function purgeCancelledR2({force=false}={}){
 if(running||(!force&&Date.now()-last<60000))return 0;
 running=true;last=Date.now();let n=0;
 try{
  const {data:keys,error}=await sb.rpc('dtf_r2_cancelled_keys');
  if(error||!Array.isArray(keys)||!keys.length)return 0;
  const {data:{session}}=await sb.auth.getSession();if(!session)return 0;
  for(const key of keys){
   const r=await fetch(CONFIG.filesUrl+'/file?'+new URLSearchParams({key}),{method:'DELETE',headers:{Authorization:'Bearer '+session.access_token}}).catch(()=>null);
   if(r?.ok)n++;
  }
 }catch(_){}finally{running=false;}
 return n;
}
