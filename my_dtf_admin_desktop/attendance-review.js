'use strict';
// Provisional day review only. No payroll or employee identity writes.
const fs=require('node:fs/promises');
const path=require('node:path');
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const dayAt=ms=>new Date(ms+3600000).toISOString().slice(0,10);
function validDay(day){
 if(typeof day!=='string'||!DAY.test(day))return false;
 const ms=Date.parse(day+'T00:00:00+01:00');
 return Number.isFinite(ms)&&dayAt(ms)===day;
}
function reviewDay(records,day){
 if(!validDay(day))throw Error('Invalid day');
 const groups=new Map();
 for(const r of records){
  if(!r||typeof r.serial!=='string'||!/^[A-Za-z0-9]{6,32}$/.test(r.serial)||typeof r.pin!=='string'||!/^[0-9A-Za-z_-]{1,32}$/.test(r.pin))throw Error('Invalid stored record');
  const ms=Date.parse(r.at);
  if(!Number.isFinite(ms))throw Error('Invalid stored timestamp');
  if(dayAt(ms)!==day)continue;
  const key=JSON.stringify([r.serial,r.pin]);
  if(!groups.has(key))groups.set(key,{serial:r.serial,pin:r.pin,times:[]});
  groups.get(key).times.push(ms);
 }
 return [...groups.values()].map(({serial,pin,times})=>{
  times.sort((a,b)=>a-b);
  const issues=[];
  const unique=[...new Set(times)];
  if(unique.length!==times.length)issues.push('same_time_conflict');
  if(unique.some((t,i)=>i>0&&t-unique[i-1]<60000))issues.push('rapid_punch');
  if(unique.length%2)issues.push('unpaired_punch');
  // No guessed direction for ambiguous groups. Day boundaries are never paired.
  // Even a clean sequence can conceal missed punches: all proposals require approval.
  let pairs=[],minutes=null;
  if(!issues.length){
   for(let i=0;i<unique.length;i+=2)pairs.push({in:new Date(unique[i]).toISOString(),out:new Date(unique[i+1]).toISOString()});
   const elapsed=unique.reduce((total,t,i)=>i%2?total+t-unique[i-1]:total,0);
   minutes=Math.round(elapsed/60000);
  }
  return {serial,pin,count:times.length,events:unique.map(t=>new Date(t).toISOString()),pairs,minutes,issues,requiresReview:true};
 }).sort((a,b)=>a.serial.localeCompare(b.serial)||a.pin.localeCompare(b.pin));
}
async function loadJournal(dir,safeStorage,recordKey){
 if(!safeStorage.isEncryptionAvailable())throw Error('Encryption unavailable');
 const records=[];
 let names;
 try{names=await fs.readdir(dir);}catch(e){if(e.code==='ENOENT')return [];throw e;}
 names=names.filter(n=>/^[a-f0-9]{64}\.dpapi$/.test(n));
 // Fail closed rather than silently returning an incomplete attendance day.
 if(names.length>20000)throw Error('Local journal too large for pilot review');
 for(const name of names){
  const file=path.join(dir,name),st=await fs.lstat(file);
  if(!st.isFile()||st.size<1||st.size>16384)throw Error('Invalid local journal entry');
  const r=JSON.parse(safeStorage.decryptString(await fs.readFile(file)));
  if(recordKey(r.serial,r)+'.dpapi'!==name)throw Error('Local journal integrity failure');
  records.push(r);
 }
 return records;
}
async function loadReview(dir,safeStorage,day,recordKey){
 if(!validDay(day))throw Error('Invalid day');
 return reviewDay(await loadJournal(dir,safeStorage,recordKey),day);
}
module.exports={validDay,reviewDay,loadReview,loadJournal};
