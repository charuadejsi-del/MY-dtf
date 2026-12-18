import {beginFusion} from './liquidFusion.js';
import { sb } from './sb.js';
import { CONFIG } from '../config.js';
const CHUNK=8*1024*1024, MAX=2*1024*1024*1024;
async function request(route,body,method='POST',raw=false){
 const {data:{session}}=await sb.auth.getSession();
 if(!session)throw new Error('أعد تسجيل الدخول');
 const r=await fetch(CONFIG.filesUrl+route,{method,headers:{Authorization:'Bearer '+session.access_token,...(raw?{}:{'Content-Type':'application/json'})},body:raw?body:JSON.stringify(body)});
 const result=await r.json();if(!r.ok)throw new Error(result.error||'فشل رفع الملف');return result;
}
// Envoi d'un morceau avec la progression réelle des octets (XHR).
export async function putChunk(route,blob,onBytes){
 const {data:{session}}=await sb.auth.getSession();
 if(!session)throw new Error('أعد تسجيل الدخول');
 if(typeof XMLHttpRequest==='undefined'){const r=await request(route,blob,'PUT',true);onBytes?.(blob.size);return r;}
 return new Promise((resolve,reject)=>{
  const x=new XMLHttpRequest();x.open('PUT',CONFIG.filesUrl+route);x.setRequestHeader('Authorization','Bearer '+session.access_token);
  x.upload.onprogress=e=>{if(e.lengthComputable)onBytes?.(e.loaded);};
  x.onload=()=>{let b={};try{b=JSON.parse(x.responseText||'{}')}catch(_){}if(x.status>=200&&x.status<300){onBytes?.(blob.size);resolve(b);}else reject(new Error(b.error||'فشل رفع الملف'));};
  x.onerror=()=>reject(new Error('انقطع الاتصال أثناء رفع الملف'));x.send(blob);
 });
}
export async function manualUpload(draft,file,onProgress){
 const job=beginFusion('upload',file?.size);try{const v=await manualUploadCore(draft,file,(p,b)=>{job.bytes(b);onProgress?.(p)});job.finish();return v}catch(e){job.fail();throw e}
}
async function manualUploadCore(draft,file,onProgress){
 if(!file.size||file.size>MAX||!/\.(tiff?|png|pdf|psd|ai|jpe?g|webp)$/i.test(file.name))throw new Error('ملف غير مدعوم أو أكبر من 2 جيغا');
 const u=await request('/upload/create',{manual:true,order_id:draft,name:file.name,size:file.size,type:file.type});
 let parts=[],complete=false;
 try{
 for(let offset=0,n=1;offset<file.size;offset+=CHUNK,n++){
   const qs=new URLSearchParams({key:u.key,uploadId:u.uploadId,part:String(n)});
   const base=offset;
   parts.push(await putChunk('/upload/part?'+qs,file.slice(offset,offset+CHUNK),b=>{const sent=Math.min(file.size,base+b);onProgress?.(Math.floor(sent*100/file.size),sent);}));
 }
 try {const r=await request('/upload/complete',{...u,parts,manual:true});complete=true;return r;}
 catch(e){try{const r=await request('/manual/register',{key:u.key});complete=true;return r;}catch(_){throw e;}}
 }finally{if(!complete)await request('/upload/abort',u).catch(()=>{});}
}
