// One shared transfer queue for manual and automatic downloads. R2 is deleted only after durable local save + DB receipt.
import {sb,rpc} from './sb.js';
import {CONFIG} from '../config.js';
import {readyFileUrl,printName} from './files.js';
let started=false,busy=false,lastClean=0;
const inFlight=new Map();
export async function deleteSavedR2(r,f){
 if(!f.path||!f.size||!r.verify||!await r.verify(f.path,f.size))return false;
 if(f.id&&f.host){try{await rpc('dtf_relay_done_checked',{p_image:f.id,p_path:f.path,p_host:f.host,p_size:f.size});}catch(_){return false;}}
 const {data:{session}}=await sb.auth.getSession();if(!session?.access_token)return false;
 const result=await fetch(CONFIG.filesUrl+'/file?'+new URLSearchParams({key:f.key}),{method:'DELETE',headers:{Authorization:'Bearer '+session.access_token}}).catch(()=>null);
 if(!result?.ok)return false;
 // Worker currently marks deletion itself; retry the idempotent mark in case its REST call failed.
 try{await rpc('dtf_r2_mark_deleted',{p_key:f.key});return true;}catch(_){return false;}
}
export function transferR2(r,image,st,manual=false){
 if(inFlight.has(image.id))return inFlight.get(image.id);
 const job=(async()=>{
  const f=await rpc('dtf_relay_claim_one',{p_image:image.id,p_host:st.host});
  if(f.keep_cloud)return {keep_cloud:true};
  if(f.done){
   if(f.host!==st.host||!f.path||!await r.verify(f.path,f.size))throw Error('الملف محفوظ على حاسوب آخر أو غير متاح محلياً: '+(f.host||''));
   if(!f.deleted)await deleteSavedR2(r,{id:image.id,host:st.host,key:image.storage_path||image.key,path:f.path,size:f.size});
   return {ok:true,path:f.path,existing:true};
  }
  const name=printName({code:f.code,client_name:f.client},{file_name:f.file_name,storage_path:f.key,quantity:f.quantity});
  const res=await (manual?r.downloadOrder:r.download)(await readyFileUrl(f.key,name),name,f.client,f.size||0);
  if(!res?.ok)throw Error(res?.error||'تعذر التنزيل');
  if(!await r.verify(res.path,res.size))throw Error('الملف المحلي غير مكتمل');
  await rpc('dtf_relay_done_checked',{p_image:f.id,p_path:res.path,p_host:st.host,p_size:res.size});
  const removed=await deleteSavedR2(r,{key:f.key,path:res.path,size:res.size});
  return {...res,cloudPending:!removed};
 })().finally(()=>inFlight.delete(image.id));
 inFlight.set(image.id,job);return job;
}
async function tick(r){
 if(busy||!r.verify)return;busy=true;
 try{
  const st=await r.status();if(!st?.host)return;
  // Recover only from verified files on this PC; never delete an unverified cloud object.
  for(const f of await rpc('dtf_relay_pending_delete',{p_host:st.host})||[])await deleteSavedR2(r,{...f,host:st.host}).catch(()=>false);
  if(!st.enabled)return;
  const list=await rpc('dtf_relay_claim',{p_host:st.host});
  for(const f of list||[])await transferR2(r,f,st).catch(()=>{});
  if(st.keepDays>0&&Date.now()-lastClean>3600e3){
   lastClean=Date.now();const old=await rpc('dtf_relay_expired',{p_host:st.host,p_days:st.keepDays});
   const ids=[];for(const x of old||[])if(await r.remove(x.path))ids.push(x.id);
   if(ids.length)await rpc('dtf_relay_local_deleted',{p_ids:ids});
  }
 }catch(_){}finally{busy=false;}
}
export function startFileRelay(){
 const r=typeof window!=='undefined'&&window.mydtfRelay;
 if(!r||started)return;started=true;
 setTimeout(()=>tick(r),5000);setInterval(()=>tick(r),60000);
}
