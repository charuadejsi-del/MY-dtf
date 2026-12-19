import {beginFusion} from './liquidFusion.js';
import {putChunk} from './manualUploads.js';
import {sb,rpc} from './sb.js';
import {CONFIG} from '../config.js';
import {printName} from './files.js';
import {manualR2Mode,downloadManualR2} from './manualR2.js';
const CHUNK=8*1024*1024,MAX=2*1024*1024*1024;
async function session(){const {data:{session:s}}=await sb.auth.getSession();if(!s?.access_token)throw Error('أعد تسجيل الدخول');return s}
async function request(route,body,method='POST',raw=false){
 const s=await session();const r=await fetch(CONFIG.filesUrl+'/workflow'+route,{method,headers:{Authorization:'Bearer '+s.access_token,...(raw?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:raw?body:JSON.stringify(body)})});
 const v=await r.json().catch(()=>({}));if(!r.ok)throw Error(v.error||'تعذر الاتصال بخادم الملفات');return v;
}
const UP='mydtf.workflow.upload.v1',DOWN='mydtf.workflow.receipt.v1';
function get(key,id){try{return JSON.parse(localStorage.getItem(key)||'{}')[id]}catch(_){return null}}
function put(key,id,value){try{const all=JSON.parse(localStorage.getItem(key)||'{}');if(value)all[id]=value;else delete all[id];localStorage.setItem(key,JSON.stringify(all))}catch(_){}}
export async function uploadProduction(order,kind,id,file,onProgress){
 const job=beginFusion('upload',file?.size);try{const v=await uploadProductionCore(order,kind,id,file,(p,b)=>{job.bytes(b);onProgress?.(p)});job.finish();return v}catch(e){job.fail();throw e}
}
async function uploadProductionCore(order,kind,id,file,onProgress){
 if(!file||!file.size||file.size>MAX||!/\.(tiff?|png|pdf|psd|ai|jpe?g|webp)$/i.test(file.name))throw Error('ملف غير مدعوم أو أكبر من 2 جيغا');
 const s=await session();let u=get(UP,id);
 if(u&&(u.actor!==s.user.id||u.name!==file.name||u.size!==file.size||u.order!==order||u.kind!==kind))throw Error('اختر نفس الملف لاستئناف الرفع');
 if(u){
  try{const v=await request('/register',{id,order});put(UP,id,null);return v}catch(_){}
 }
 if(!u?.uploadId){u=await request('/create',{id,order,kind,name:file.name,size:file.size});if(u.verified){put(UP,id,null);return {id}};u={...u,actor:s.user.id,order,kind,name:file.name,size:file.size,parts:[]};put(UP,id,u)}
 for(let offset=0,n=1;offset<file.size;offset+=CHUNK,n++){
  // Re-upload the same part number safely; don't trust a new local file merely because its name matches.
  const base=offset;
  const part=await putChunk('/workflow/part?'+new URLSearchParams({key:u.key,uploadId:u.uploadId,part:String(n)}),file.slice(offset,offset+CHUNK),b=>{const sent=Math.min(file.size,base+b);onProgress?.(Math.floor(sent/file.size*100),sent);});
  u.parts[n-1]=part;put(UP,id,u);
 }
 let v;try{v=await request('/complete',{key:u.key,uploadId:u.uploadId,parts:u.parts})}catch(e){try{v=await request('/register',{id,order})}catch(_){throw e}}
 put(UP,id,null);return v;
}
export async function abandonProduction(order,id){const u=get(UP,id);await request('/abandon',{id,order,uploadId:u?.uploadId});put(UP,id,null)}
async function deleteRemote(key){const s=await session();const r=await fetch(CONFIG.filesUrl+'/workflow/file?'+new URLSearchParams({key}),{method:'DELETE',headers:{Authorization:'Bearer '+s.access_token}}).catch(()=>null);return !!r?.ok}
const inFlight=new Map();
export function downloadProduction(file,opts={}){
 const open=opts.open!==false;
 if(inFlight.has(file.id))return inFlight.get(file.id);
 const job=(async()=>{
  const r=window.mydtfRelay;const mode=await manualR2Mode(r);
  const st=await r.status(),s=await session();if(!st?.host)throw Error('حاسوب غير متاح');
  const old=get(DOWN,file.id);
  if(old){if(old.actor!==s.user.id||old.host!==st.host)throw Error('الملف محجوز في جلسة أخرى');if(!await r.verify(old.path,old.size))throw Error('الملف المحلي غير مكتمل');await rpc('dtf_design_download_finish',{p_id:file.id,p_ticket:old.ticket,p_path:old.path,p_size:old.size});put(DOWN,file.id,null);const removed=await deleteRemote(old.key);if(open)await r.open(old.path);return {removed}}
  const ticket=crypto.randomUUID(),a=await rpc('dtf_design_download_claim',{p_id:file.id,p_ticket:ticket,p_host:st.host});
  if(a.state==='busy')throw Error('الملف محجوز على الحاسوب: '+(a.host||''));
  if(a.state==='owned'){if(!await r.verify(a.path,a.size))throw Error('الملف المحلي غير متاح؛ اتصل بالمدير');const removed=await deleteRemote(a.key);if(open)await r.open(a.path);return {removed}}
  if(a.state!=='claimed')throw Error('تعذر حجز الملف');
  let saved=false,renew=false;const timer=setInterval(async()=>{if(renew)return;renew=true;try{await rpc('dtf_design_download_renew',{p_id:file.id,p_ticket:ticket})}catch(_){}finally{renew=false}},30000);
  try{
   // Keep the real order prefix; add a version marker, not a new order number.
   const sourceName=String(a.name||file.name||'file').replace(new RegExp('^MD'+a.code+'(?:\\s*[-–]\\s*|\\s+)','i'),'');
   const versionName=file.version>1?sourceName.replace(/(\.[^.]+)$/,' - V'+file.version+'$1'):sourceName;
   const name=printName({code:a.code,client_name:a.client},{file_name:file.kind==='prepared'?versionName:'CORRECTION V'+file.version+' '+String(file.name||sourceName),quantity:1});
   const active=await session();if(active.user.id!==s.user.id)throw Error('تغيّرت الجلسة — أعد المحاولة');
   const url=CONFIG.filesUrl+'/workflow/file?'+new URLSearchParams({key:a.key,ticket,n:name});
   const dl=await downloadManualR2(r,mode,url,name,a.client,a.size,active.access_token);
   if(!dl?.ok)throw Error(dl?.error||'تعذر التنزيل');
   if(!await r.verify(dl.path,a.size))throw Error('الملف المحلي غير مكتمل');
   saved=true;const receipt={actor:s.user.id,host:st.host,path:dl.path,size:a.size,key:a.key,ticket};put(DOWN,file.id,receipt);
   await rpc('dtf_design_download_finish',{p_id:file.id,p_ticket:ticket,p_path:dl.path,p_size:a.size});put(DOWN,file.id,null);
   const removed=await deleteRemote(a.key);if(open)await r.open(dl.path);return {removed};
  }finally{clearInterval(timer);if(!saved)await rpc('dtf_design_download_release',{p_id:file.id,p_ticket:ticket}).catch(()=>{})}
 })().finally(()=>inFlight.delete(file.id));inFlight.set(file.id,job);return job;
}
