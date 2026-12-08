// No background download. Only explicit Windows clicks reserve and fetch a file.
import {sb,rpc} from './sb.js';
import {CONFIG} from '../config.js';
import {readyFileUrl,printName} from './files.js';
let started=false,busy=false;
const inFlight=new Map();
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
  if(!r.manualVersion||await r.manualVersion()<2)throw Error('حدّث برنامج Windows أولاً');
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
   const res=await r.downloadOrder(await readyFileUrl(f.key,name,ticket),name,f.client,f.size||0);
   if(!res?.ok)throw Error(res?.error||'تعذر التنزيل');
   if(!await r.verify(res.path,res.size))throw Error('الملف المحلي غير مكتمل');
   saved=true;
   let confirmed=false;
   for(let attempt=0;attempt<3;attempt++){try{await rpc('dtf_download_finish',{p_image:f.id,p_ticket:ticket,p_path:res.path,p_size:res.size});confirmed=true;break;}catch(e){if(attempt===2)throw Error('حُفظ الملف محلياً لكن تعذر تأكيده — لا تحذف الملف: '+res.path);await new Promise(resolve=>setTimeout(resolve,750));}}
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
async function tick(r){
 if(busy||!r.verify||!r.manualVersion)return;busy=true;
 try{
  const st=await r.status();if(!st?.host)return;
  // Retry deletion only for a previously verified manual receipt. No downloading or reservations.
  for(const f of await rpc('dtf_relay_pending_delete',{p_host:st.host})||[])await deleteSavedR2(r,f).catch(()=>false);
 }catch(_){}finally{busy=false;}
}
export function startFileRelay(){
 const r=typeof window!=='undefined'&&window.mydtfRelay;
 if(!r||started)return;started=true;
 setTimeout(()=>tick(r),5000);setInterval(()=>tick(r),60000);
}
