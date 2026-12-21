// Windows collector: locally persisted runs are removed only after server ACK.
import { sb } from './sb.js';
import { slipsTick } from './slips.js';
import {paired,stationCall,stationStatus} from './nexusStation.js';
import {get} from 'svelte/store';
import {board,loadBoard} from './store.js';
import {sessionWork,sameSessionWork,filterReport} from './sessionWork.js';
import {liveSignature,shouldReport,nextReportRetry,liveSnapshot,eventsActive} from './reportPolicy.js';
let lastSent=null;
// Machines en mode « événements » : le serveur pose lease_until sur leur relevé (interrupteur dans la fiche machine).
const eventKeys=()=>new Set((get(board)||[]).filter(m=>m?.printexp_id&&m.live?.printer_key===m.printexp_id&&m.live?.lease_until).map(m=>m.printexp_id));
// Poste sans compte : pas de tableau de bord, le serveur renvoie les machines en mode événements dans sa réponse.
let deviceEvents=new Set();
const eventsFor=body=>eventsActive(body,new Set([...eventKeys(),...deviceEvents]));
// Session refusée (401/403) : on cesse d'envoyer pour ce compte au lieu de réessayer sans fin ;
// l'application vérifie la session et redemande la connexion si nécessaire.
let refused=null,refusedAt=0;const REFUSED_PAUSE=10*60*1000;   // nouvel essai après 10 min (session réparée entre-temps)
const isRefused=(status,e)=>status===401||status===403||e?.status===401||e?.status===403||e?.code==='42501'||e?.code==='PGRST301'||/jwt/i.test(e?.message||'');
let stop=null,busy=false,queued=null,failures=0,retryAt=0,context=null,ecoOwner=null,ecoKeys=new Set(),ecoAt=0,lastNoScope=0;
const staffRoles=['admin','manager','printer'];
async function printerKeys(owner,report){
 const keys=new Set((get(board)||[]).filter(m=>m.active&&m.assigned_operator_id===owner.id).map(m=>m.printexp_id).filter(Boolean));
 const needsEco=[...(report.live||[]),...(report.runs||[])].some(r=>/^ECO-/i.test(r?.printer_key||''));
 if(needsEco){
  if(ecoOwner!==owner||Date.now()-ecoAt>30000){
   const {data,error}=await sb.from('eco_machines').select('printer_key').eq('active',true).eq('operator_id',owner.id);
   if(error)throw error;ecoOwner=owner;ecoAt=Date.now();ecoKeys=new Set((data||[]).map(m=>m.printer_key).filter(Boolean));
  }
  for(const k of ecoKeys)keys.add(k);
 }
 return keys;
}
export function startCollectorRelay(onChange){
 const c=typeof window!=='undefined'&&window.mydtfCollector;if(!c||stop)return;
 async function send(d){
  if(busy){queued=d;return;}
  const device=paired(),owner=sessionWork(staffRoles),nextContext=device?'device':owner;
  if(nextContext!==context){context=nextContext;failures=0;retryAt=0;lastNoScope=0;lastSent=null;deviceEvents=new Set();}
  if(!device&&!owner)return;
  if(refused&&refused===nextContext&&Date.now()-refusedAt<REFUSED_PAUSE)return;
  if(Date.now()<retryAt)return;
  busy=true;
  try{
   let result,body;
   if(device){
    const st=await stationStatus();
    if(!st?.configured||!st.pairedKey||st.printer?.key!==st.pairedKey)return;
    body=filterReport(d,new Set([st.pairedKey]));
    if(!shouldReport(body,lastSent,Date.now(),eventsFor(body)))return;
    try{result=await stationCall('report',{collector:d.collector||'pc',...body});}
    catch(e){
     // A rejected historical run must not prevent fresh live status reaching the server.
     // Do not acknowledge rejected runs; the journal retains them for reconciliation.
     if(e.status===409&&body.live.length&&body.runs.length){await stationCall('report',{collector:d.collector||'pc',live:body.live,runs:[]});}
     throw e;
    }
    if(result.acked?.length)c.ack(result.acked);
    deviceEvents=new Set(Array.isArray(result.events)?result.events:[]);
   }else{
    const {data:{session},error:sessionError}=await sb.auth.getSession();
    if(sessionError||!sameSessionWork(owner)||session?.user?.id!==owner.id)return;
    const keys=owner.role==='printer'?await printerKeys(owner,d):null;
    if(!sameSessionWork(owner))return;
    body=filterReport(d,keys);
    if(!body.live.length&&!body.runs.length){if(Date.now()-lastNoScope>20000){lastNoScope=Date.now();void loadBoard();}return;}
    if(!shouldReport(body,lastSent,Date.now(),eventsFor(body)))return;
    const {data,error,status}=await sb.rpc('dtf_printexp_report',{p_collector:d.collector||'pc',p_live:body.live,p_runs:body.runs});
    if(error&&isRefused(status,error)){refused=nextContext;refusedAt=Date.now();window.dispatchEvent(new Event('mydtfresume'));return;}
    if(error){if(error.code==='P0001'&&owner.role==='printer')void loadBoard();throw error;}
    if(data?.length)c.ack(data);
   }
   lastSent={signature:liveSignature(body.live),at:Date.now(),rows:liveSnapshot(body.live,Date.now())};failures=0;refused=null;retryAt=0;onChange?.(d);
   if(sessionWork(staffRoles))void slipsTick(d.collector);
  }catch(e){if(device&&(e?.status===401||e?.status===403)){refused=nextContext;refusedAt=Date.now();}failures=Math.min(failures+1,4);retryAt=Date.now()+nextReportRetry(failures);}
  finally{busy=false;if(queued){const n=queued;queued=null;void send(n);}}
 }
 stop=c.onReport(send);
}
