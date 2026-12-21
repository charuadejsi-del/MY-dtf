'use strict';
// Only the read-only ATTLOG query is generated. No arbitrary device commands.
const { randomInt } = require('node:crypto');
const day = ms => new Date(ms + 3600000).toISOString().slice(0,10);
function createRecovery({ now=Date.now, nextId=()=>randomInt(1,2147483647), log=()=>{} }={}) {
  let job=null;
  const active=()=>job&&['queued','sent','acknowledged','receiving'].includes(job.state);
  function expire(){
    if(!active())return;
    const t=now();
    if(t-job.created>10*60000){job.state=job.state==='queued'?'no_poll':'unverified';log('attendance recovery: '+job.state);}
  }
  function status(){expire();return job?{...job,keys:undefined}:null;}
  function request(days=1){
    expire();
    if(active())return status();
    if(job&&now()-job.created<60000)return status();
    if(!Number.isInteger(days)||days<1||days>7)throw Error('recovery_range');
    const t=now();job={id:nextId(),created:t,from:day(t-(days-1)*86400000),to:day(t),state:'queued',rows:0,returnCode:null,sentAt:null,ackAt:null,lastDataAt:null,keys:new Set()};
    log('attendance recovery queued: '+job.from+' / '+job.to);return status();
  }
  function poll(){
    expire();
    if(!job||job.state!=='queued')return 'OK';
    job.state='sent';job.sentAt=now();
    return 'C:'+job.id+':DATA QUERY ATTLOG StartTime='+job.from+' 00:00:00\tEndTime='+job.to+' 23:59:59\n';
  }
  function result(body){
    expire();if(!active()||job.state==='queued')return;
    const p=new URLSearchParams(body);
    if(p.get('ID')!==String(job.id)||p.get('CMD')!=='DATA'||!/^[-+]?\d{1,10}$/.test(p.get('Return')||''))return;
    job.returnCode=Number(p.get('Return'));job.ackAt=now();
    if(job.returnCode<0){job.state='device_rejected';log('attendance recovery rejected: '+job.returnCode);}
    else {job.state=job.rows?'receiving':'acknowledged';log('attendance recovery acknowledged');}
  }
  function addRows(rows){
    expire();if(!active()||job.state==='queued')return;
    for(const r of rows){const d=r.localTime.slice(0,10);if(d<job.from||d>job.to)continue;const k=JSON.stringify([r.pin,r.at,r.status,r.verify,r.extra||[]]);if(!job.keys.has(k)&&job.keys.size<20000){job.keys.add(k);job.rows++;job.lastDataAt=now();}}
    if(job.rows)job.state='receiving';
  }
  // Never accept user/biometric payloads through the optional query hook.
  function userBody(){throw Error('Unsupported data');}
  return {request,poll,result,addRows,userBody,status};
}
module.exports={createRecovery};
