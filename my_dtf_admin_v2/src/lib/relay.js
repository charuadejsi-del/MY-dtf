// No background download. Only explicit Windows clicks reserve and fetch a file.
import {sb,rpc} from './sb.js';
import {sessionWork,sameSessionWork,createRelayReadGate,usableRelaySession} from './sessionWork.js';
import {CONFIG} from '../config.js';
import {readyFileUrl,printName} from './files.js';
import {manualR2Mode,downloadManualR2} from './manualR2.js';
let started=false,busy=false;
const journalKey='mydtf.manual.download.receipts.v2';
function journal(){try{return JSON.parse(localStorage.getItem(journalKey)||'{}');}catch(_){return {};}}
function journalSet(id,entry){try{const j=journal();if(entry)j[id]=entry;else delete j[id];localStorage.setItem(journalKey,JSON.stringify(j));}catch(_){}}
async function confirmSaved(id,entry,r){if(!await r.verify(entry.path,entry.size))return false;await rpc('dtf_download_finish',{p_image:id,p_ticket:entry.ticket,p_path:entry.path,p_size:entry.size});journalSet(id,null);return true;}
const inFlight=new Map();
export const fileRelayBusy=()=>busy||inFlight.size>0;
export async function deleteSavedR2(r,f){
 if(!f.path||!f.size||!r.verify||!await r.verify(f.path,f.size))return false;
 const {data:{session}}=await sb.auth.getSession();if(!session?.access_token)return false;
 const result=await fetch(CONFIG.filesUrl+'/file?'+new URLSearchParams({key:f.key}),{method:'DELETE',headers:{Authorization:'Bearer '+session.access_token}}).catch(()=>null);
 if(!result?.ok)return false;
 try{await rpc('dtf_r2_mark_deleted',{p_key:f.key});return true;}catch(_){return false;}
}
export function transferR2(r,image,st){
 if(inFlight.has(image.id))return inFlight.get(image.id);
 const job=(async()=>{
  const mode=await manualR2Mode(r);
  const {data:{session}}=await sb.auth.getSession();if(!session?.user?.id||!session.access_token)throw Error('أعد الدخول بحسابك');
  const prior=journal()[image.id];
  if(prior?.actor===session.user.id&&prior.host===st.host){
   if(await confirmSaved(image.id,prior,r)){const removed=await deleteSavedR2(r,prior);return {ok:true,path:prior.path,existing:true,cloudPending:!removed};}
   throw Error('الملف المحفوظ سابقاً غير متاح — اتصل بالمدير');
  }
  const ticket=crypto.randomUUID();
  const f=await rpc('dtf_download_claim',{p_image:image.id,p_host:st.host,p_ticket:ticket});
  if(f.state==='busy')throw Error('جاري تنزيل الملف على الحاسوب: '+f.host);
  if(f.state==='owned'){
   if(f.host!==st.host)throw Error('تم تحميل الملف مسبقاً على الحاسوب: '+(f.host||''));
   if(!f.path||!await r.verify(f.path,f.size))throw Error('الملف محفوظ على هذا الحاسوب لكن مساره غير متاح — اتصل بالمدير');
   if(!f.deleted&&f.verified)await deleteSavedR2(r,{key:image.storage_path,path:f.path,size:f.size});
   return {ok:true,path:f.path,existing:true};
  }
  if(f.state!=='claimed')throw Error('تعذر حجز الملف');
  let saved=false,renewing=false;
  const timer=setInterval(async()=>{if(renewing)return;renewing=true;try{await rpc('dtf_download_renew',{p_image:image.id,p_ticket:ticket});}catch(_){}finally{renewing=false;}},30000);
  try{
   const name=printName({code:f.code,client_name:f.client},{file_name:f.file_name,storage_path:f.key,quantity:f.quantity});
   const {data:{session:active}}=await sb.auth.getSession();
   if(active?.user?.id!==session.user.id||!active.access_token)throw Error('تغيّرت الجلسة — أعد المحاولة');
   const res=await downloadManualR2(r,mode,readyFileUrl(f.key,name,ticket),name,f.client,f.size||0,active.access_token);
   if(!res?.ok)throw Error(res?.error||'تعذر التنزيل');
   saved=true;
   if(!await r.verify(res.path,res.size))throw Error('الملف المحلي غير مكتمل');
   const receipt={ticket,actor:session.user.id,host:st.host,key:f.key,path:res.path,size:res.size};journalSet(image.id,receipt);
   let confirmed=false;
   for(let attempt=0;attempt<3;attempt++){try{if(await confirmSaved(image.id,receipt,r)){confirmed=true;break;}throw Error('الملف المحلي غير متاح');}catch(e){if(attempt===2)throw Error('حُفظ الملف محلياً لكن تعذر تأكيده — لا تحذف الملف: '+res.path);await new Promise(resolve=>setTimeout(resolve,750));}}
   if(!confirmed)throw Error('تعذر تأكيد حفظ الملف');
   const removed=await deleteSavedR2(r,{key:f.key,path:res.path,size:res.size});
   return {...res,cloudPending:!removed};
  }finally{
   clearInterval(timer);
   if(!saved)try{await rpc('dtf_download_release',{p_image:image.id,p_ticket:ticket});}catch(_){}
  }
 })().finally(()=>inFlight.delete(image.id));
 inFlight.set(image.id,job);return job;
}
const relayGate=createRelayReadGate();
async function tick(r){
 const owner=sessionWork(['admin','manager','printer']);if(!owner||busy||!r.verify||!r.manualVersion)return;busy=true;
 try{
  const st=await r.status();if(!st?.host)return;
  const {data:{session}}=await sb.auth.getSession();if(!sameSessionWork(owner)||!usableRelaySession(session,owner))return;
  for(const [id,receipt] of Object.entries(journal())){
   if(!sameSessionWork(owner))return;
   if(receipt.host===st.host&&receipt.actor===session?.user?.id)try{if(await confirmSaved(id,receipt,r))await deleteSavedR2(r,receipt);}catch(_){}
  }
  // Retry deletion only for a previously verified manual receipt. No downloading or reservations.
  if(!sameSessionWork(owner))return;
  if(!relayGate.begin(owner,st.host))return;
  let pend;
  try{pend=await sb.rpc('dtf_relay_pending_delete',{p_host:st.host});}catch(_){relayGate.finish('error');return;}
  if(!sameSessionWork(owner))return;
  if(pend.status===401||pend.status===403){relayGate.finish('denied');return;}
  if(pend.error||!Array.isArray(pend.data)){relayGate.finish('error');return;}
  relayGate.finish(pend.data.length===0?'empty':'pending');
  for(const f of pend.data||[]){if(!sameSessionWork(owner))return;await deleteSavedR2(r,f).catch(()=>false);}
 }catch(_){}finally{busy=false;}
}
export function startFileRelay(){
 const r=typeof window!=='undefined'&&window.mydtfRelay;
 if(!r||started)return;started=true;
 import('./previewFill.js').then(m=>m.startPreviewFill(r)).catch(()=>{});
 setTimeout(()=>tick(r),15000);setInterval(()=>tick(r),90000);
}
