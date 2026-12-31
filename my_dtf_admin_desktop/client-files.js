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
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&((u.hostname===R2_HOST&&(u.pathname==='/file'||(manual&&u.pathname==='/workflow/file')))||(manual&&u.hostname===STORAGE_HOST&&u.pathname.startsWith('/storage/v1/object/sign/dtf-images/')));}catch(_){return false;}
}
// Credentials may only be sent to the two exact R2 download endpoints.
function authorizedOptions(value,token,manual){
 if(!manual||typeof token!=='string'||token.length>16384||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)||!acceptedUrl(value,true))return null;
 const u=new URL(value);
 if(u.hostname!==R2_HOST||u.hash||!['/file','/workflow/file'].includes(u.pathname))return null;
 if([...u.searchParams.keys()].some(k=>!['key','ticket','n'].includes(k)))return null;
 if(u.searchParams.getAll('key').length!==1||!u.searchParams.get('key')||u.searchParams.getAll('ticket').length!==1||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(u.searchParams.get('ticket')))return null;
 return {redirect:'error',credentials:'omit',headers:{Authorization:'Bearer '+token}};
}
function algeriaDate(now=new Date()){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Algiers',day:'2-digit',month:'2-digit',year:'2-digit'}).formatToParts(now).map(p=>[p.type,p.value]));
 return parts.day+'-'+parts.month+'-'+parts.year;
}
function customerFolder(root,client,now=new Date()){
 fs.mkdirSync(root,{recursive:true});const base=fs.realpathSync(root);
 const day=path.join(base,algeriaDate(now));fs.mkdirSync(day,{recursive:true});
 const realDay=fs.realpathSync(day);if(path.dirname(realDay)!==base)throw Error('Invalid date folder');
 const folder=path.join(realDay,safeSegment(client));fs.mkdirSync(folder,{recursive:true});
 const actual=fs.realpathSync(folder);if(path.dirname(actual)!==realDay)throw Error('Invalid customer folder');return actual;
}
// Commande d'objet : originaux du client lus par la route d'aperçu (droit vérifié en base), jeton en en-tête seulement.
function previewOptions(value,token){
 if(typeof token!=='string'||token.length>16384||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))return null;
 try{const u=new URL(value);if(u.protocol!=='https:'||u.hostname!==R2_HOST||u.port||u.username||u.password||u.hash||u.pathname!=='/preview'||[...u.searchParams.keys()].join()!=='key'||!u.searchParams.get('key'))return null;}catch(_){return null;}
 return {redirect:'error',credentials:'omit',headers:{Authorization:'Bearer '+token}};
}
/** Un fichier du dossier d'une commande d'objet. Déjà là et complet : gardé. La feuille des détails (replace) est toujours refaite. */
async function saveOrderFile({root,client,name,url,data,size=0,token,replace=false,fetcher,now=new Date()}){
 let temp;
 try{
  if(!String(client||'').trim())return {ok:false,error:'client'};
  const bytes=data?Buffer.from(data):null,expected=bytes?bytes.length:Number(size)||0;
  if(bytes&&(bytes.length<1||bytes.length>40*1024*1024))return {ok:false,error:'data'};
  const options=bytes?null:token?previewOptions(url,token):acceptedUrl(url,true)&&new URL(url).hostname===STORAGE_HOST?{redirect:'error'}:null;
  if(!bytes&&!options)return {ok:false,error:'url'};
  const folder=customerFolder(root,client,now),file=safeFile(name),p=path.parse(file);
  let target=path.join(folder,file);
  if(!replace)for(let n=2;fs.existsSync(target);n++){if(expected>0&&fs.statSync(target).isFile()&&fs.statSync(target).size===expected)return {ok:true,path:target,size:expected,existing:true};target=path.join(folder,p.name+' ('+n+')'+p.ext);}
  temp=path.join(folder,'.download-'+randomUUID()+'.part');
  if(bytes)fs.writeFileSync(temp,bytes,{flag:'wx'});
  else{
   const r=await fetcher(url,options);if(!r.ok||!r.body)return {ok:false,error:'http '+r.status};
   await pipeline(Readable.fromWeb(r.body),fs.createWriteStream(temp,{flags:'wx'}));
  }
  const got=fs.statSync(temp).size;if(got<=0||(expected>0&&got!==expected))return {ok:false,error:'incomplete'};
  const fd=fs.openSync(temp,'r+');try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
  fs.renameSync(temp,target);temp=null;
  return {ok:true,path:target,size:got};
 }catch(e){return {ok:false,error:String(e.code||'download failed').slice(0,80)};}
 finally{if(temp)try{fs.unlinkSync(temp)}catch(_){}}
}
async function saveClientFile({root,client,name,url,expected=0,manual=false,accessToken,fetcher,now=new Date()}){
 if(!acceptedUrl(url,manual))return {ok:false,error:'url'};
 const options=accessToken===undefined?{redirect:'error'}:authorizedOptions(url,accessToken,manual);
 if(!options)return {ok:false,error:'authorization'};
 let temp;
 try{
  const folder=client?customerFolder(root,client,now):(fs.mkdirSync(root,{recursive:true}),fs.realpathSync(root));
  const file=safeFile(name),p=path.parse(file);
  temp=path.join(folder,'.download-'+randomUUID()+'.part');
  const r=await fetcher(url,options);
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
  const fd=fs.openSync(target,'r+');try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
  return {ok:true,path:target,size};
 }catch(e){return {ok:false,error:String(e.code||'download failed').slice(0,80)};}
 finally{if(temp)try{fs.unlinkSync(temp)}catch(_){}}
}
module.exports={safeSegment,safeFile,acceptedUrl,customerFolder,saveClientFile,algeriaDate,saveOrderFile,previewOptions};
