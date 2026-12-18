'use strict';
const {randomInt}=require('node:crypto');
const {validDay}=require('./attendance-review');
const pinOk=p=>typeof p==='string'&&/^[A-Za-z0-9_-]{1,32}$/.test(p);
function parseUsers(body){
 if(typeof body!=='string'||!body.length||body.length>32768)throw Error('Invalid user batch');
 const lines=body.split(/\r?\n/).filter(Boolean);
 if(lines.length>256)throw Error('Too many users');
 return lines.map(line=>{
  const m=/^(?:USER[ \t]+)?(PIN=.*)$/.exec(line);
  if(!m)throw Error('Not a basic user record');
  const fields=new Map();
  for(const part of m[1].split('\t')){
   const i=part.indexOf('='),key=part.slice(0,i);
   if(i<1||!['PIN','Name','Pri','Passwd','Card','Grp','TZ','Verify','ViceCard','StartDatetime','EndDatetime','StartTime','EndTime'].includes(key)||fields.has(key))throw Error('Unsupported user field');
   fields.set(key,part.slice(i+1));
  }
  const pin=fields.get('PIN'),name=(fields.get('Name')||'').trim();
  if(!pinOk(pin)||name.length>120||/[\p{Cc}\p{Cf}]/u.test(name))throw Error('Invalid basic user');
  return {pin,name};
 });
}
function createQuery(serial,day,pins=[],namesOnly=false){
 if(!validDay(day)||day>new Date(Date.now()+3600000).toISOString().slice(0,10))throw Error('Invalid date');
 const queue=[],requested=new Set(),names=new Map(),history=new Map();
 let sent=0,failed=0,completed=0,attendanceReturn=null,attendanceSeen=0,deviceCount=null,countReturn=null;
 const add=(kind,command,pin)=>{let id;do{id=randomInt(1,2147483647);}while(history.has(id));const item={id,kind,command,pin,sent:false,result:null};queue.push(item);history.set(id,item);};
 const period='StartTime='+day+' 00:00:00\tEndTime='+day+' 23:59:59';
 if(!namesOnly){add('attendance','DATA QUERY ATTLOG '+period);add('count','VERIFY SUM ATTLOG '+period);}
 function addPins(values){for(const pin of values){if(!pinOk(pin)||requested.has(pin)||requested.size>=256)continue;requested.add(pin);add('user','DATA QUERY USERINFO PIN='+pin,pin);}}
 addPins(pins);
 return {serial,day,names,namesOnly,
  addRows(rows){const selected=rows.filter(r=>r.localTime.slice(0,10)===day);attendanceSeen+=selected.length;addPins(selected.map(r=>r.pin));},
  poll(){const next=queue.shift();if(!next)return 'OK';next.sent=true;sent++;return 'C:'+next.id+':'+next.command+'\n';},
  userBody(body){const rows=parseUsers(body);if(rows.some(r=>!requested.has(r.pin)))throw Error('Unrequested user');for(const r of rows)names.set(r.pin,r.name);return rows.length;},
  result(body){
   const fields=new URLSearchParams(body.trim());const id=Number(fields.get('ID'));const raw=fields.get('Return');
   const item=history.get(id);if(!item||!item.sent)throw Error('Unknown command result');
   const cmd=fields.get('CMD');if(!raw||! /^-?\d{1,10}$/.test(raw)||(item.kind==='count'?cmd!=='VERIFY SUM':!['DATA','DATA QUERY'].includes(cmd)))throw Error('Invalid result');
   if(item.result!==null)return;
   const code=Number(raw);item.result=code;completed++;if(code<0)failed++;
   if(item.kind==='attendance')attendanceReturn=code;
   if(item.kind==='count'){countReturn=code;const n=fields.get('AttlogSum');if(code>=0&&n!==null&&/^\d{1,8}$/.test(n)&&fields.get('StartTime')===day+' 00:00:00'&&fields.get('EndTime')===day+' 23:59:59')deviceCount=Number(n);}
  },
  status(){return {serial,day,namesOnly,queued:queue.length,sent,completed,failed,attendanceReturn,attendanceSeen,deviceCount,countReturn,names:[...names.values()].filter(Boolean).length,requested:requested.size};}
 };
}
module.exports={parseUsers,createQuery};
