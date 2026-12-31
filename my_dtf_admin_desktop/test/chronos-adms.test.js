const test=require('node:test'),assert=require('node:assert/strict');
const {parseAttendance,recordKey,options,createReceiver,durableSave}=require('../chronos/adms');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const line='1\t2024-07-28 10:41:21\t0\t1\t\t0\t0\t\r\n';
test('strict parser and Algerian timezone',()=>{const [r]=parseAttendance(line);assert.equal(r.at,'2024-07-28T09:41:21.000Z');assert.throws(()=>parseAttendance('FP PIN=1\tTMP=secret'));assert.throws(()=>parseAttendance('1\t2024-02-30 10:00:00\t0\t1'));assert.throws(()=>parseAttendance('1\t2024-01-01 10:00:00\t0\t1\tbase64'));assert.ok(options('TEST123').includes('TransFlag=TransData AttLog'));});
test('durable dedup, failed encryption is not acknowledged',async()=>{const dir=await fs.mkdtemp(path.join(os.tmpdir(),'att-'));try{const s={isEncryptionAvailable:()=>true,encryptString:v=>Buffer.from(v)};const records=parseAttendance(line);assert.deepEqual(await durableSave(dir,s,'TEST123',records),{inserted:1,duplicates:0});assert.deepEqual(await durableSave(dir,s,'TEST123',records),{inserted:0,duplicates:1});await assert.rejects(durableSave(dir,{isEncryptionAvailable:()=>false},'TEST123',records));}finally{await fs.rm(dir,{recursive:true,force:true});}});
test('HTTP receiver restricts device serial and payload type, acknowledges only saved logs',async()=>{let saves=0,fail=false;const r=createReceiver({serial:'TEST123',host:'127.0.0.1',device:'127.0.0.1',port:0,save:async(_sn,rows)=>{saves++;if(fail)throw Error('disk');return {inserted:rows.length,duplicates:0};}});await r.start();const base='http://127.0.0.1:'+r.server.address().port;try{let x=await fetch(base+'/iclock/cdata?SN=WRONG01&options=all');assert.equal(x.status,403);x=await fetch(base+'/iclock/cdata?SN=TEST123&options=all');assert.match(await x.text(),/TransFlag=TransData AttLog/);x=await fetch(base+'/iclock/cdata?SN=TEST123&table=OPERLOG',{method:'POST',body:'FP PIN=1'});assert.equal(x.status,200);assert.equal(saves,0);x=await fetch(base+'/iclock/cdata?SN=TEST123&table=ATTLOG',{method:'POST',body:line});assert.equal(await x.text(),'OK: 1');fail=true;x=await fetch(base+'/iclock/cdata?SN=TEST123&table=ATTLOG',{method:'POST',body:line});assert.equal(x.status,503);assert.equal(r.state.accepted,1);}finally{await r.stop();}});

test('observed 11-column format, strict validation, distinct extended records',()=>{
 const line='123\t2024-12-18 08:00:00\t0\t1\t0\t0\t0\t0\t0\t1\t';
 const [row]=parseAttendance(line);
 assert.equal(row.at,'2024-12-18T07:00:00.000Z');
 assert.equal(row.format,'extended11');assert.equal(row.extra.length,6);
 assert.equal(parseAttendance(Array(128).fill(line).join('\r\n')).length,128);
 assert.notEqual(recordKey('TEST123',row),recordKey('TEST123',parseAttendance(line.replace('0\t1\t','0\t2\t'))[0]));
 assert.throws(()=>parseAttendance(line+'1'));
 assert.throws(()=>parseAttendance(line.replace('0\t0\t0\t0','0\tPHOTO\t0\t0')));
 assert.throws(()=>parseAttendance(line.replace('2024-12-18','2024-02-30')));
});
test('options POST receives acknowledgement only for bounded configuration metadata',async()=>{
 let saves=0;const r=createReceiver({serial:'TEST123',host:'127.0.0.1',device:'127.0.0.1',port:0,save:async()=>{saves++;return {inserted:1,duplicates:0}}});await r.start();
 const url='http://127.0.0.1:'+r.server.address().port+'/iclock/cdata?SN=TEST123&table=options';
 try{let x=await fetch(url,{method:'POST',body:'~DeviceName=TEST,PushVersion=2.2.14'});assert.equal(await x.text(),'OK');x=await fetch(url,{method:'POST',body:'DeviceName=TEST,PHOTO=secret'});assert.equal(x.status,503);assert.equal(saves,0);}finally{await r.stop();}
});

test('isolated portable pilot stores but never acknowledges real attendance',async()=>{
 let saves=0;const r=createReceiver({serial:'TEST123',host:'127.0.0.1',device:'127.0.0.1',port:0,acknowledge:false,save:async(_sn,rows)=>{saves+=rows.length;return {inserted:rows.length,duplicates:0};}});await r.start();
 try{const x=await fetch('http://127.0.0.1:'+r.server.address().port+'/iclock/cdata?SN=TEST123&table=ATTLOG',{method:'POST',body:line});assert.equal(x.status,503);assert.equal(saves,1);assert.equal(r.state.accepted,1);}finally{await r.stop();}
});

test('verified storage refuses corrupted existing journal',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'att-verify-'));
 const storage={isEncryptionAvailable:()=>true,encryptString:v=>Buffer.from(v),decryptString:v=>v.toString()};
 try{const rows=parseAttendance(line);await durableSave(dir,storage,'TEST123',rows,{verify:true});assert.equal((await durableSave(dir,storage,'TEST123',rows,{verify:true})).duplicates,1);
 await fs.writeFile(path.join(dir,recordKey('TEST123',rows[0])+'.dpapi'),'bad');await assert.rejects(durableSave(dir,storage,'TEST123',rows,{verify:true}));}finally{await fs.rm(dir,{recursive:true,force:true});}
});

test('diagnostics distinguish unsupported frames, invalid attendance and journal errors without exposing values',async()=>{
 const r=createReceiver({serial:'TEST123',host:'127.0.0.1',device:'127.0.0.1',port:0,save:async()=>{throw Error('private content must not appear');}});await r.start();
 const base='http://127.0.0.1:'+r.server.address().port+'/iclock/cdata?SN=TEST123&table=';
 try{
  let x=await fetch(base+'ATTLOG',{method:'POST',body:'PRIVATE_PIN\tinvalid timestamp\t1\t1'});assert.equal(x.status,503);assert.equal(r.state.lastReject.stage,'attendance_format');assert.ok(!JSON.stringify(r.state).includes('PRIVATE_PIN'));
  x=await fetch(base+'attlog',{method:'POST',body:line});assert.equal(x.status,503);assert.equal(r.state.lastReject.stage,'journal_verification');assert.ok(!JSON.stringify(r.state).includes('private content'));
  x=await fetch(base+'OPERLOG',{method:'POST',body:'FP PIN=1'});assert.equal(x.status,200);assert.equal(await x.text(),'OK: 1');assert.equal(r.state.discarded.operlog,1);
  x=await fetch(base+'UNKNOWNTABLE',{method:'POST',body:'x'});assert.equal(x.status,415);assert.equal(r.state.lastReject.stage,'unsupported_request');
 }finally{await r.stop();}
});

test('biometric and user uploads are acknowledged and discarded, never stored, so the device queue moves on',async()=>{
 let saves=0;
 const r=createReceiver({serial:'TEST123',host:'127.0.0.1',device:'127.0.0.1',port:0,save:async()=>{saves++;throw Error('must not be called');}});await r.start();
 try{
  const base='http://127.0.0.1:'+r.server.address().port+'/iclock/cdata?SN=TEST123';
  const x=await fetch(base+'&options=all');const body=await x.text();
  assert.match(body,/^MultiBioDataSupport=0:0:0:0:0:0:0:0:0:0$/m);
  assert.match(body,/^MultiBioPhotoSupport=0:0:0:0:0:0:0:0:0:0$/m);
  assert.match(body,/^TransFlag=TransData AttLog$/m);assert.equal(r.state.optionsSent,1);
  for(const type of ['BIODATA','BIOPHOTO','ATTPHOTO','FINGERTMP','USERPIC','USERINFO','OPERLOG']){
   const res=await fetch(base+'&table='+type,{method:'POST',body:'SYNTHETIC_TEST_PAYLOAD 1\nSYNTHETIC_TEST_PAYLOAD 2\n'});
   assert.equal(res.status,200);assert.equal(await res.text(),'OK: 2');
  }
  const big=await fetch(base+'&table=BIODATA',{method:'POST',body:'A'.repeat(3*1024*1024)});assert.equal(big.status,200);assert.equal(await big.text(),'OK: 1');
  assert.equal(saves,0);assert.equal(r.state.acknowledged,0);assert.equal(r.state.discardedRecords,15);assert.equal(r.state.discarded.biodata,2);
  assert.ok(!JSON.stringify(r.state).includes('SYNTHETIC_TEST_PAYLOAD'));
 }finally{await r.stop();}
});

test('device blocked on BIODATA resumes: after the ack it can poll and upload ATTLOG',async()=>{
 const saved=[];
 const r=createReceiver({serial:'TEST123',host:'127.0.0.1',device:'127.0.0.1',port:0,save:async(_s,rows)=>{saved.push(...rows);return {inserted:rows.length,duplicates:0};},query:{poll:()=>'OK',result:()=>{},addRows:()=>{}}});await r.start();
 try{
  const base='http://127.0.0.1:'+r.server.address().port+'/iclock/';
  let x=await fetch(base+'cdata?SN=TEST123&table=BIODATA',{method:'POST',body:'Pin=99\tNo=0\tType=9\tTMP=SYNTHETIC'});assert.equal(x.status,200);
  x=await fetch(base+'getrequest?SN=TEST123');assert.equal(x.status,200);assert.equal(r.state.polls,1);
  x=await fetch(base+'cdata?SN=TEST123&table=ATTLOG',{method:'POST',body:'99\t2026-12-21 08:00:00\t0\t15\n99\t2026-12-21 17:00:00\t1\t15\n'});
  assert.equal(x.status,200);assert.equal(await x.text(),'OK: 2');assert.equal(saved.length,2);assert.equal(r.state.acknowledged,2);
 }finally{await r.stop();}
});

test('direct recovery reads original attendance via ADMS without mutating the device',async()=>{
 const {createRecovery}=require('../chronos/recovery');
 let clock=Date.parse('2024-12-21T13:00:00Z');
 const query=createRecovery({now:()=>clock,nextId:()=>123});
 const seen=new Set();let inserted=0;
 const receiver=createReceiver({serial:'TEST123',host:'127.0.0.1',device:'127.0.0.1',port:0,query,save:async(sn,rows)=>{
  let n=0;for(const row of rows){const key=recordKey(sn,row);if(!seen.has(key)){seen.add(key);n++;inserted++;}}
  return {inserted:n,duplicates:rows.length-n};
 }});
 await receiver.start();
 const base='http://127.0.0.1:'+receiver.server.address().port;
 try{
  assert.equal(query.request(2).from,'2024-12-20');
  assert.equal(query.request(7).from,'2024-12-20','one request at a time');
  let response=await fetch(base+'/iclock/getrequest?SN=WRONG01');assert.equal(response.status,403);
  response=await fetch(base+'/iclock/getrequest?SN=TEST123');
  assert.equal(await response.text(),'C:123:DATA QUERY ATTLOG StartTime=2024-12-21 00:00:00\tEndTime=2024-12-21 23:59:59\n');
  assert.equal(await (await fetch(base+'/iclock/getrequest?SN=TEST123')).text(),'C:124:VERIFY SUM ATTLOG StartTime=2024-12-21 00:00:00\tEndTime=2024-12-21 23:59:59\n');
  await fetch(base+'/iclock/devicecmd?SN=TEST123',{method:'POST',body:'ID=999&Return=0&CMD=DATA'});
  assert.equal(query.status().state,'sent');
  await fetch(base+'/iclock/devicecmd?SN=TEST123',{method:'POST',body:'ID=123&Return=0&CMD=DATA'});
  assert.equal(query.status().state,'acknowledged');
  const original='901\t2024-12-21 08:10:00\t0\t1';
  for(let i=0;i<2;i++){response=await fetch(base+'/iclock/cdata?SN=TEST123&table=ATTLOG',{method:'POST',body:original});assert.equal(await response.text(),'OK: 1');}
  assert.equal(inserted,1);assert.equal(query.status().rows,1);
  assert.equal(query.status().state,'receiving');
  response=await fetch(base+'/iclock/cdata?SN=TEST123&table=USERINFO',{method:'POST',body:'PIN=901'});
  assert.equal(response.status,200);assert.equal(query.status().rows,1);
  clock+=11*60000;assert.equal(query.status().state,'unverified');
  assert.equal(query.request(1).from,'2024-12-21');
 }finally{await receiver.stop();}
});
test('history request timeout, invalid ranges and rejected device command',()=>{
 const {createRecovery}=require('../chronos/recovery');
 let clock=Date.parse('2024-12-21T23:30:00Z');
 const q=createRecovery({now:()=>clock,nextId:()=>7});
 assert.throws(()=>q.request(8));assert.throws(()=>q.request('1'));
 assert.equal(q.request(1).from,'2024-12-22','Algerian local date');
 clock+=11*60000;assert.equal(q.status().state,'no_poll');
 q.request(1);q.poll();q.result('ID=7&Return=-1&CMD=DATA');
 assert.equal(q.status().state,'device_rejected');
});

test('pilot parity: day-specific queries, count responses, verified local comparison and late data',async()=>{
 const {createRecovery}=require('../chronos/recovery');
 const row={pin:'901',localTime:'2024-12-21 08:10:00',at:'2024-12-21T07:10:00.000Z',status:0,verify:1};
 let id=10;
 const q=createRecovery({now:()=>Date.parse('2024-12-21T13:00:00Z'),nextId:()=>id++,loadLocal:async(_from,_to,consume)=>consume([row])});
 q.request(1);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(q.status().daily[0].localCount,1);
 assert.match(q.poll(),/^C:10:DATA QUERY ATTLOG /);
 assert.match(q.poll(),/^C:11:VERIFY SUM ATTLOG /);
 q.result('ID=10&Return=0&CMD=DATA+QUERY');
 q.result('ID=11&Return=0&CMD=VERIFY+SUM&StartTime=2024-12-20+00%3A00%3A00&EndTime=2024-12-21+23%3A59%3A59&AttlogSum=1');
 assert.equal(q.status().daily[0].deviceCount,null,'wrong period cannot establish count');
 assert.notEqual(q.status().state,'counts_match');
 let n=20;
 const p=createRecovery({now:()=>Date.parse('2024-12-21T13:00:00Z'),nextId:()=>n++,loadLocal:async(_from,_to,consume)=>consume([row])});
 p.request(1);await new Promise(resolve=>setImmediate(resolve));
 p.poll();p.poll();
 p.result('ID=20&Return=0&CMD=DATA+QUERY');
 p.result('ID=21&Return=0&CMD=VERIFY+SUM&StartTime=2024-12-21+00%3A00%3A00&EndTime=2024-12-21+23%3A59%3A59&AttlogSum=2');
 assert.equal(p.status().daily[0].deviceCount,2);
 assert.notEqual(p.status().state,'counts_match');
 const second={...row,localTime:'2024-12-21 09:10:00',at:'2024-12-21T08:10:00.000Z'};
 p.addRows([row,second,second]);
 assert.equal(p.status().daily[0].localCount,2);
 assert.equal(p.status().state,'counts_match');
 assert.equal(p.status().rows,2);
 assert.ok(!JSON.stringify(p.status()).includes('901'),'no PIN exposed in diagnostic');
});
