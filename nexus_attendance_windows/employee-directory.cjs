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
 function writeBatch(serial,rows,allowReplace=false,exact=false){
  const op=tail.then(async()=>{
   if(!serialOk(serial)||!Array.isArray(rows)||rows.length<1||rows.length>500)throw Error('Liste invalide');
   const checked=new Map();
   for(const r of rows){
    if(!r||!pinOk(r.pin)||typeof r.name!=='string'||!validName(r.name.trim())||checked.has(r.pin))throw Error('Identifiant ou nom invalide');
    checked.set(r.pin,{serial,pin:r.pin,name:r.name.trim()});
   }
   const previous=await read();
   const entries=exact?new Map():previous;
   for(const r of checked.values()){
    const old=entries.get(key(serial,r.pin));
    if(old&&old.name!==r.name&&!allowReplace)throw Error('Conflit avec une association existante : ID '+r.pin);
   }
   for(const r of checked.values())entries.set(key(serial,r.pin),r);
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
   return [...checked.values()];
  });
  tail=op.catch(()=>{});return op;
 }
 async function set(serial,pin,name){return (await writeBatch(serial,[{pin,name}],true))[0];}
 function seed(serial,rows){return writeBatch(serial,rows,false);}
 function replaceRoster(serial,rows){return writeBatch(serial,rows,true,true);}
 return {read,set,seed,replaceRoster};
}
function attachNames(rows,entries){return rows.map(r=>({...r,name:entries.get(key(r.serial,r.pin))?.name||null}));}
function listEmployees(records,entries,serial){
 if(!serialOk(serial))throw Error('Numero de serie invalide');
 const found=new Map();
 for(const r of records){if(r.serial!==serial)continue; if(!pinOk(r.pin))throw Error('Identifiant journal invalide');const old=found.get(r.pin);found.set(r.pin,{pin:r.pin,count:(old?.count||0)+1,name:entries.get(key(serial,r.pin))?.name||null});}
 for(const r of entries.values())if(r.serial===serial&&!found.has(r.pin))found.set(r.pin,{pin:r.pin,count:0,name:r.name});
 return [...found.values()].sort((a,b)=>a.pin.localeCompare(b.pin,undefined,{numeric:true}));
}
function activeEmployees(records,entries,serial){return listEmployees(records,entries,serial).filter(r=>entries.has(key(serial,r.pin)));}
function activeReview(rows,entries){return rows.map(r=>{const name=entries.get(key(r.serial,r.pin))?.name;return name?{...r,name,excluded:false}:{serial:r.serial,count:r.count,excluded:true};});}
module.exports={createDirectory,attachNames,listEmployees,activeEmployees,activeReview};
