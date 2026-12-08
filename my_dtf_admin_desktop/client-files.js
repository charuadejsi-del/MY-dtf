'use strict';
const fs=require('fs');
const path=require('path');
const {randomUUID}=require('crypto');
const {Readable}=require('stream');
const {pipeline}=require('stream/promises');
const STORAGE_HOST='rgvstogngayhbyvijrbd.supabase.co';
const R2_HOST='mydtf-files.mydtf.workers.dev';
function safeSegment(value,fallback='client',max=100){
 let s=String(value??'').normalize('NFC').replace(/[\\/:*?"<>|\x00-\x1f]/g,' ').replace(/\s+/g,' ').trim().replace(/[. ]+$/g,'').slice(0,max).replace(/[. ]+$/g,'');
 if(!s||s==='.'||s==='..')s=fallback;
 if(/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(s))s='_'+s;
 return s;
}
function safeFile(value){
 const raw=String(value??'fichier').split(/[\\/]/).pop(),parsed=path.parse(raw);
 const ext=parsed.ext?'.'+safeSegment(parsed.ext.slice(1),'bin',12):'';
 return safeSegment(parsed.name,'fichier',Math.max(1,180-ext.length))+ext;
}
function acceptedUrl(value,manual=false){
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&((u.hostname===R2_HOST&&u.pathname==='/file')||(manual&&u.hostname===STORAGE_HOST&&u.pathname.startsWith('/storage/v1/object/sign/dtf-images/')));}catch(_){return false;}
}
function customerFolder(root,client){
 fs.mkdirSync(root,{recursive:true});const base=fs.realpathSync(root);
 const folder=path.join(base,safeSegment(client));fs.mkdirSync(folder,{recursive:true});
 const actual=fs.realpathSync(folder);if(path.dirname(actual)!==base)throw Error('Invalid customer folder');return actual;
}
async function saveClientFile({root,client,name,url,expected=0,manual=false,fetcher}){
 if(!acceptedUrl(url,manual))return {ok:false,error:'url'};
 let temp;
 try{
  const folder=client?customerFolder(root,client):(fs.mkdirSync(root,{recursive:true}),fs.realpathSync(root));
  const file=safeFile(name),p=path.parse(file);
  temp=path.join(folder,'.download-'+randomUUID()+'.part');
  const r=await fetcher(url,{redirect:'error'});
  if(!r.ok||!r.body)return {ok:false,error:'http '+r.status};
  await pipeline(Readable.fromWeb(r.body),fs.createWriteStream(temp,{flags:'wx'}));
  const size=fs.statSync(temp).size,header=Number(r.headers.get('content-length')||0);
  if(size<=0||(header>0&&size!==header)||(Number(expected)>0&&size!==Number(expected)))return {ok:false,error:'incomplete'};
  let target;
  for(let n=1;;n++){
   target=path.join(folder,n===1?file:p.name+' ('+n+')'+p.ext);
   try{fs.linkSync(temp,target);break;}catch(e){
    if(e.code==='EEXIST')continue;
    if(!['EPERM','EXDEV','ENOTSUP','EOPNOTSUPP','ENOSYS','EINVAL'].includes(e.code))throw e;
    try{fs.copyFileSync(temp,target,fs.constants.COPYFILE_EXCL);break;}catch(x){if(x.code==='EEXIST')continue;throw x;}
   }
  }
  return {ok:true,path:target,size};
 }catch(e){return {ok:false,error:String(e.code||'download failed').slice(0,80)};}
 finally{if(temp)try{fs.unlinkSync(temp)}catch(_){}}
}
module.exports={safeSegment,safeFile,acceptedUrl,customerFolder,saveClientFile};
