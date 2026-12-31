'use strict';
// Attendance-only adaptation of NEXUS Attendance Pilot 0.5.0 read-query.cjs.
// No user, biometric, device settings or destructive commands.
const {randomInt}=require('node:crypto');
const day=ms=>new Date(ms+3600000).toISOString().slice(0,10);
const identity=r=>JSON.stringify([r.pin,r.at,r.status,r.verify]);
function createRecovery({now=Date.now,nextId=()=>randomInt(1,2147483647),log=()=>{},loadLocal=null}={}){
 let job=null,sequence=0;
 const active=()=>job&&['queued','sent','acknowledged','receiving'].includes(job.state);
 const period=d=>'StartTime='+d+' 00:00:00\tEndTime='+d+' 23:59:59';
 function expire(){
  if(!active())return;
  if(now()-job.created>10*60000){job.state=job.sent===0?'no_poll':'unverified';log('attendance recovery: '+job.state);}
 }
 function assess(){
  if(!active()||job.localLoading)return;
  const days=Object.values(job.daily);
  if(job.localError)return;
  if(days.every(d=>d.attendanceReturn!==null&&d.attendanceReturn>=0&&d.countReturn!==null&&d.countReturn>=0&&d.deviceCount!==null&&d.deviceCount===d.localKeys.size)){
   job.state='counts_match';log('attendance recovery: daily counts match (not identity proof)');
  }
 }
 function status(){
  expire();assess();if(!job)return null;
  const {daily,commands,queue,...safe}=job;
  return {...safe,queued:queue.length,daily:Object.values(daily).map(d=>({day:d.day,rows:d.receivedKeys.size,localCount:job.localLoading||job.localError?null:d.localKeys.size,deviceCount:d.deviceCount,attendanceReturn:d.attendanceReturn,countReturn:d.countReturn}))};
 }
 function addLocal(j,rows,received){
  for(const r of rows){
   const d=j.daily[String(r.localTime||'').slice(0,10)];if(!d)continue;
   const k=identity(r);
   if(d.localKeys.size>=100000&&!d.localKeys.has(k)){j.localError='local_limit';continue;}
   d.localKeys.add(k);
   if(received&&!d.receivedKeys.has(k)){d.receivedKeys.add(k);j.rows++;j.lastDataAt=now();}
  }
 }
 function request(days=1){
  if(!Number.isInteger(days)||days<1||days>7)throw Error('recovery_range');
  expire();if(active()||job&&now()-job.created<60000)return status();
  const t=now(),daily={},commands=new Map(),queue=[];
  const push=(kind,d)=>{
   // Unique even if an injected test ID generator repeats.
   let id=nextId();while(commands.has(id))id=id===2147483646?1:id+1;
   const c={id,day:d,kind,sent:false,result:null};commands.set(id,c);queue.push(c);
  };
  for(let i=0;i<days;i++){
   const d=day(t-i*86400000);
   daily[d]={day:d,deviceCount:null,attendanceReturn:null,countReturn:null,localKeys:new Set(),receivedKeys:new Set()};
   push('attendance',d);push('count',d);
  }
  const j=job={id:++sequence,created:t,from:day(t-(days-1)*86400000),to:day(t),state:'queued',rows:0,sent:0,completed:0,failed:0,returnCode:null,sentAt:null,ackAt:null,lastDataAt:null,localLoading:!!loadLocal,localError:null,daily,commands,queue};
  log('attendance recovery queued: '+j.from+' / '+j.to);
  if(loadLocal)Promise.resolve().then(()=>loadLocal(j.from,j.to,rows=>addLocal(j,rows,false))).then(()=>{j.localLoading=false;if(job===j)assess();},()=>{j.localLoading=false;j.localError='journal_unverified';});
  return status();
 }
 function poll(){
  expire();if(!active()||!job.queue.length)return 'OK';
  const c=job.queue.shift();c.sent=true;job.sent++;
  if(job.state==='queued')job.state='sent';
  if(!job.sentAt)job.sentAt=now();
  return 'C:'+c.id+':'+(c.kind==='count'?'VERIFY SUM ATTLOG ':'DATA QUERY ATTLOG ')+period(c.day)+'\n';
 }
 function result(body){
  expire();if(!active()||job.state==='queued')return;
  const p=new URLSearchParams(String(body).trim()),c=job.commands.get(Number(p.get('ID'))),raw=p.get('Return'),cmd=p.get('CMD');
  if(!c||!c.sent||c.result!==null||!raw||!/^[-+]?\d{1,10}$/.test(raw)||(c.kind==='count'?cmd!=='VERIFY SUM':!['DATA','DATA QUERY'].includes(cmd)))return;
  c.result=Number(raw);job.completed++;job.ackAt=now();if(c.result<0)job.failed++;
  const d=job.daily[c.day];
  if(c.kind==='attendance'){
   d.attendanceReturn=c.result;job.returnCode=c.result;
   if(c.result<0&&Object.keys(job.daily).length===1){job.state='device_rejected';return;}
  }else{
   d.countReturn=c.result;
   const n=p.get('AttlogSum');
   if(c.result>=0&&n!==null&&/^\d{1,8}$/.test(n)&&p.get('StartTime')===c.day+' 00:00:00'&&p.get('EndTime')===c.day+' 23:59:59')d.deviceCount=Number(n);
  }
  job.state=job.rows?'receiving':'acknowledged';assess();
 }
 function addRows(rows){
  expire();if(!active())return;
  // The receiver invokes this only after durable storage verification.
  addLocal(job,rows,true);if(job.sent&&job.rows)job.state='receiving';assess();
 }
 function userBody(){throw Error('Unsupported data');}
 return {request,poll,result,addRows,userBody,status};
}
module.exports={createRecovery};
