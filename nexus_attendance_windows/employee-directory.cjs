'use strict';
// Local, manually confirmed names only. Never communicates with the terminal.
const fs=require('node:fs/promises'),path=require('node:path'),{randomUUID}=require('node:crypto');
const serialOk=s=>typeof s==='string'&&/^[A-Za-z0-9]{6,32}$/.test(s);
const pinOk=p=>typeof p==='string'&&/^[0-9A-Za-z_-]{1,32}$/.test(p);
function validName(n){return typeof n==='string'&&n===n.trim()&&n.length>=1&&n.length<=120&&!/[\p{Cc}\p{Cf}]/u.test(n);}
const key=(s,p)=>JSON.stringify([s,p]);
function createDirectory(file,storage){
 function checkStorage(){if(!storage.isEncryptionAvailable())throw Error('Chiffrement Windows indisponible');}
 async function read(){
  checkStorage();let st;
  try{st=await fs.lstat(file);}catch(e){if(e.code==='ENOENT')return new Map();throw e;}
  if(!st.isFile()||st.size<1||st.size>4194304)throw Error('Annuaire local invalide');
  const data=JSON.parse(storage.decryptString(await fs.readFile(file)));
  if(data.version!==1||!Array.isArray(data.entries)||data.entries.length>5000)throw Error('Annuaire local invalide');
  const result=new Map();
  for(const r of data.entries){
   if(!r||!serialOk(r.serial)||!pinOk(r.pin)||!validName(r.name)||result.has(key(r.serial,r.pin)))throw Error('Annuaire local invalide');
   result.set(key(r.serial,r.pin),{serial:r.serial,pin:r.pin,name:r.name});
  }
  return result;
 }
 let tail=Promise.resolve();
 function set(serial,pin,name){
  const op=tail.then(async()=>{
   if(!serialOk(serial)||!pinOk(pin)||typeof name!=='string')throw Error('Identifiant invalide');
   name=name.trim();if(!validName(name))throw Error('Nom invalide');
   const entries=await read();entries.set(key(serial,pin),{serial,pin,name});
   if(entries.size>5000)throw Error('Annuaire trop volumineux');
   const data=storage.encryptString(JSON.stringify({version:1,entries:[...entries.values()]}));
   await fs.mkdir(path.dirname(file),{recursive:true});
   const temp=file+'.'+randomUUID()+'.tmp';
   try{const f=await fs.open(temp,'wx',0o600);try{await f.writeFile(data);await f.sync();}finally{await f.close();}
    // Check encrypted file before atomic replacement; do not alter the attendance journal.
    const verified=JSON.parse(storage.decryptString(await fs.readFile(temp)));
    if(JSON.stringify(verified.entries)!==JSON.stringify([...entries.values()]))throw Error('Verification annuaire impossible');
    await fs.rename(temp,file);
   }finally{await fs.unlink(temp).catch(()=>{});}
   return {serial,pin,name};
  });
  tail=op.catch(()=>{});return op;
 }
 return {read,set};
}
function attachNames(rows,entries){return rows.map(r=>({...r,name:entries.get(key(r.serial,r.pin))?.name||null}));}
function listEmployees(records,entries,serial){
 if(!serialOk(serial))throw Error('Numero de serie invalide');
 const found=new Map();
 for(const r of records){if(r.serial!==serial)continue; if(!pinOk(r.pin))throw Error('Identifiant journal invalide');const old=found.get(r.pin);found.set(r.pin,{pin:r.pin,count:(old?.count||0)+1,name:entries.get(key(serial,r.pin))?.name||null});}
 for(const r of entries.values())if(r.serial===serial&&!found.has(r.pin))found.set(r.pin,{pin:r.pin,count:0,name:r.name});
 return [...found.values()].sort((a,b)=>a.pin.localeCompare(b.pin,undefined,{numeric:true}));
}
module.exports={createDirectory,attachNames,listEmployees};
