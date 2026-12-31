'use strict';
// NEXUS CHRONOS LIVE — ZKTeco ADMS receiver (reused unchanged from the validated pilot).
// Attendance metadata only: biometric and user uploads are acknowledged and discarded, never parsed or stored.
const http=require('node:http');
const https=require('node:https');
const fs=require('node:fs/promises');
const path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const HOST='192.168.1.20', DEVICE='192.168.1.11', PORT=8082;
// Strictly attendance metadata only. Local timestamps interpreted in Africa/Algiers.
// Unknown firmware formats are rejected, not silently acknowledged.
function parseAttendance(body){
 if(typeof body!=='string'||!body.length||body.length>262144)throw Error('Invalid batch size');
 const lines=body.split(/\r?\n/).filter(Boolean);
 if(!lines.length||lines.length>2000)throw Error('Invalid record count');
 return lines.map(line=>{
  const fields=line.split('\t');
  const [pin,time,status,verify]=fields;
  const extended=fields.length===11;
  if(extended&&(!/^\d{1,32}$/.test(pin)||fields[10]!==''||fields.slice(2,10).some(x=>!/^\d{1,16}$/.test(x))))throw Error('Unsupported extended ATTLOG format');
  if((!extended&&(fields.length<4||fields.length>8))||!/^[0-9A-Za-z_-]{1,32}$/.test(pin)||!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(time)||!/^\d{1,3}$/.test(status)||!/^\d{1,3}$/.test(verify))throw Error('Unsupported ATTLOG format');
  if(fields.slice(4).some(x=>!/^\d{0,16}$/.test(x)))throw Error('Unsupported extra ATTLOG fields');
  const instant=new Date(time.replace(' ','T')+'+01:00');
  if(!Number.isFinite(instant.getTime())||new Date(instant.getTime()+3600000).toISOString().slice(0,19).replace('T',' ')!==time||instant.getUTCFullYear()<2000||instant.getTime()>Date.now()+86400000)throw Error('Invalid timestamp');
  return {pin,localTime:time,at:instant.toISOString(),status:Number(status),verify:Number(verify),...(extended?{format:'extended11',extra:fields.slice(4,10)}:{})};
 });
}

const recordKey=(serial,r)=>createHash('sha256').update(JSON.stringify([serial,r.pin,r.at,r.status,r.verify,...(r.format==='extended11'?['extended11',...r.extra]:[])])).digest('hex');
function options(serial){return ['GET OPTION FROM: '+serial,'ATTLOGStamp=None','ErrorDelay=30','Delay=30','TransInterval=1','TransFlag=TransData AttLog','MultiBioDataSupport=0:0:0:0:0:0:0:0:0:0','MultiBioPhotoSupport=0:0:0:0:0:0:0:0:0:0','TimeZone=1','Realtime=1','ServerVer=2.2.14','PushProtVer=2.2.14',''].join('\n');}
function reply(res,status,body){res.writeHead(status,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','Connection':'close','Content-Length':Buffer.byteLength(body)});res.end(body);}
async function receive(req,limit=262144){
 const chunks=[];let n=0;
 for await(const chunk of req){n+=chunk.length;if(n>limit)throw Error('Too large');chunks.push(chunk);}
 return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));
}
// Read and discard a non-attendance upload without keeping its content. Returns the number of records.
async function drain(req,limit=16777216){
 let n=0,lines=0,last=10;
 for await(const chunk of req){n+=chunk.length;if(n>limit)throw Error('Too large');for(const b of chunk)if(b===10)lines++;last=chunk[chunk.length-1];}
 return n?lines+(last===10?0:1):0;
}
// PUSH protocol: an upload that is not answered "OK" is resent after ErrorDelay and blocks the device queue
// (ATTLOG and GETREQUEST included). These tables are acknowledged and discarded: nothing is parsed or stored.
const discardTables=new Set(['biodata','biophoto','attphoto','fp','face','fingertmp','userpic','operlog','userinfo','user','errorlog']);
function attendanceShape(body){
 const rows=body.split(/\r?\n/).filter(Boolean);
 const kind=v=>!v?'EMPTY':/^\d+$/.test(v)?'UINT':/^[+-]\d+$/.test(v)?'SIGNED':/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(v)?'DATETIME':/^[A-Za-z0-9_-]{1,32}$/.test(v)?'TOKEN':'OTHER';
 const shapes=[...new Set(rows.slice(0,32).map(row=>{const fields=row.split('\t');return fields.length+':'+fields.slice(0,16).map(kind).join(',');}))].slice(0,4);
 return {rows:rows.length,shapes};
}
const knownTables=new Set(['attlog','options','operlog','userinfo','user','biophoto','biodata','attphoto','fp','face','fingertmp','userpic','errorlog']);
function createReceiver({serial,save,host=HOST,device=DEVICE,port=PORT,tls=null,acknowledge=true,query=null}){
 if(!/^[A-Za-z0-9]{6,32}$/.test(serial))throw Error('Invalid serial');
 const state={listening:false,lastContact:null,lastAttendance:null,accepted:0,duplicates:0,rejected:0,lastError:null,tls:!!tls,lastTls:null,tlsFailures:0,polls:0,acknowledged:0,requests:{},failures:{},lastReject:null,lastShape:null,optionsSent:0,biometricRefusals:0,discarded:{},discardedRecords:0,lastDiscard:null};
 let busy=false;
 const increment=(bag,key)=>{bag[key]=(bag[key]||0)+1;};
 const server=(tls?https:http).createServer({requestTimeout:10000,headersTimeout:5000,maxHeaderSize:8192,...(tls?{...tls,minVersion:'TLSv1.2',handshakeTimeout:10000}: {})},async(req,res)=>{
  let stage='routing',kind='other';
  try{
   if(req.socket.remoteAddress!==device&&req.socket.remoteAddress!=='::ffff:'+device){reply(res,403,'Denied');return;}
   const u=new URL(req.url,'http://local');
   if(u.searchParams.get('SN')!==serial){reply(res,403,'Denied');return;}
   state.lastContact=new Date().toISOString();
   const endpoint=u.pathname.replace(/\.aspx$/i,'').toLowerCase();
   const table=(u.searchParams.get('table')||'').toLowerCase();
   const route=['/iclock/cdata','/iclock/getrequest','/iclock/ping','/iclock/devicecmd'].includes(endpoint)?endpoint.split('/').pop():'other';
   kind=(req.method==='GET'?'GET':req.method==='POST'?'POST':'OTHER')+' '+route+(table?' '+(knownTables.has(table)?table:'unknown_table'):'');
   increment(state.requests,kind);
   if(req.method==='GET'&&endpoint==='/iclock/cdata'&&u.searchParams.get('options')==='all'){state.optionsSent++;reply(res,200,options(serial));return;}
   if(req.method==='GET'&&['/iclock/getrequest','/iclock/ping'].includes(endpoint)){if(endpoint==='/iclock/getrequest')state.polls++;reply(res,200,endpoint==='/iclock/getrequest'&&query?query.poll():'OK');return;}
   if(req.method==='POST'&&endpoint==='/iclock/cdata'&&discardTables.has(table)){stage='discard_'+table;const n=await drain(req);increment(state.discarded,table);state.discardedRecords+=n;state.lastDiscard=new Date().toISOString();reply(res,200,'OK: '+n);return;}
   if(query&&['POST','GET'].includes(req.method)&&endpoint==='/iclock/devicecmd'){stage='command_result';query.result(req.method==='POST'?await receive(req,8192):u.searchParams.toString());reply(res,200,'OK');return;}
   if(req.method==='POST'&&endpoint==='/iclock/cdata'&&u.searchParams.get('table')?.toLowerCase()==='options'){
    stage='device_options';const metadata=await receive(req,8192);
    if(!/^\s*~?[A-Za-z][A-Za-z0-9_~.-]{0,63}=/.test(metadata)||/(?:^|[,;\r\n\t])\s*(?:FP|FACE|BIOPHOTO|BIODATA|TMP|TEMPLATE|PHOTO|PIN|USER)\s*=/i.test(metadata))throw Error('Unsupported options content');
    reply(res,200,'OK');return;
   }
   if(req.method!=='POST'||endpoint!=='/iclock/cdata'||table!=='attlog'){stage='unsupported_request';throw Error('Unsupported data');}
   if(busy){reply(res,503,'Retry');return;}busy=true;
   try{
    stage='attendance_body';const body=await receive(req);
    stage='attendance_format';let records;
    try{records=parseAttendance(body);}catch(e){state.lastShape=attendanceShape(body);throw e;}
    stage='journal_verification';const result=await save(serial,records);
    state.accepted+=result.inserted;state.duplicates+=result.duplicates;state.lastAttendance=new Date().toISOString();state.lastError=null;
    stage='query_queue';if(query)query.addRows(records);
    if(acknowledge){state.acknowledged+=records.length;reply(res,200,'OK: '+records.length);}else reply(res,503,'Retry');
   }finally{busy=false;}
  }catch(err){state.rejected++;increment(state.failures,stage);const safeCode=['EACCES','EPERM','ENOSPC','EIO','ENOENT','EBUSY','EMFILE'].includes(err?.code)?err.code:null;state.lastReject={stage,kind,code:safeCode};state.lastError=stage;if(!res.headersSent&&!res.destroyed)reply(res,['unsupported_request','biometric_not_supported'].includes(stage)?415:503,'Retry');}
 });
 const sockets=new Set();
 server.on('connection',socket=>{sockets.add(socket);socket.once('close',()=>sockets.delete(socket));if(socket.remoteAddress!==device&&socket.remoteAddress!=='::ffff:'+device)socket.destroy();});
 server.on('secureConnection',socket=>{if(socket.remoteAddress===device||socket.remoteAddress==='::ffff:'+device){state.lastTls=new Date().toISOString();state.lastError=null;}});
 server.on('tlsClientError',(_err,socket)=>{if(socket.remoteAddress===device||socket.remoteAddress==='::ffff:'+device){state.tlsFailures++;state.lastError='TLS handshake failed';}});
 server.maxConnections=4;
 server.on('clientError',(_err,socket)=>socket.destroy());
 return {state,server,start:()=>new Promise((resolve,reject)=>{const error=e=>reject(e);server.once('error',error);server.listen(port,host,()=>{server.removeListener('error',error);state.listening=true;resolve();});}),stop:()=>new Promise(resolve=>{state.listening=false;server.close(()=>resolve());for(const socket of sockets)socket.destroy();})};
}
async function durableSave(dir,safeStorage,serial,records,{verify=false}={}){
 if(!safeStorage.isEncryptionAvailable())throw Error('Encryption unavailable');
 await fs.mkdir(dir,{recursive:true});
 let inserted=0,duplicates=0;
 for(const record of records){
  const key=recordKey(serial,record),file=path.join(dir,key+'.dpapi'),temp=path.join(dir,randomUUID()+'.tmp');
  async function check(){if(!verify)return;const st=await fs.lstat(file);if(!st.isFile()||st.size<1||st.size>16384)throw Error('Invalid stored record');const saved=JSON.parse(safeStorage.decryptString(await fs.readFile(file)));if(saved.serial!==serial||recordKey(serial,saved)!==key||saved.localTime!==record.localTime)throw Error('Journal verification failed');}
  try{await fs.access(file);await check();duplicates++;continue;}catch(e){if(e.code!=='ENOENT')throw e;}
  try{
   const f=await fs.open(temp,'wx',0o600);
   try{await f.writeFile(safeStorage.encryptString(JSON.stringify({serial,...record})));await f.sync();}finally{await f.close();}
   // Hard link is atomic and never overwrites a prior record.
   try{await fs.link(temp,file);inserted++;}catch(e){if(e.code==='EEXIST')duplicates++;else throw e;}
   await check();
  }finally{await fs.unlink(temp).catch(()=>{});}
 }
 return {inserted,duplicates};
}
module.exports={parseAttendance,attendanceShape,recordKey,options,createReceiver,durableSave,discardTables};
