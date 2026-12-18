const test=require('node:test'),assert=require('node:assert/strict');
const {parseAttendance,recordKey,options,createReceiver,durableSave}=require('../attendance-adms');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const line='1\t2024-07-28 10:41:21\t0\t1\t\t0\t0\t\r\n';
test('strict parser and Algerian timezone',()=>{const [r]=parseAttendance(line);assert.equal(r.at,'2024-07-28T09:41:21.000Z');assert.throws(()=>parseAttendance('FP PIN=1\tTMP=secret'));assert.throws(()=>parseAttendance('1\t2024-02-30 10:00:00\t0\t1'));assert.throws(()=>parseAttendance('1\t2024-01-01 10:00:00\t0\t1\tbase64'));assert.ok(options('TEST123').includes('TransFlag=TransData AttLog'));});
test('durable dedup, failed encryption is not acknowledged',async()=>{const dir=await fs.mkdtemp(path.join(os.tmpdir(),'att-'));try{const s={isEncryptionAvailable:()=>true,encryptString:v=>Buffer.from(v)};const records=parseAttendance(line);assert.deepEqual(await durableSave(dir,s,'TEST123',records),{inserted:1,duplicates:0});assert.deepEqual(await durableSave(dir,s,'TEST123',records),{inserted:0,duplicates:1});await assert.rejects(durableSave(dir,{isEncryptionAvailable:()=>false},'TEST123',records));}finally{await fs.rm(dir,{recursive:true,force:true});}});
test('HTTP receiver restricts device serial and payload type, acknowledges only saved logs',async()=>{let saves=0,fail=false;const r=createReceiver({serial:'TEST123',host:'127.0.0.1',device:'127.0.0.1',port:0,save:async(_sn,rows)=>{saves++;if(fail)throw Error('disk');return {inserted:rows.length,duplicates:0};}});await r.start();const base='http://127.0.0.1:'+r.server.address().port;try{let x=await fetch(base+'/iclock/cdata?SN=WRONG01&options=all');assert.equal(x.status,403);x=await fetch(base+'/iclock/cdata?SN=TEST123&options=all');assert.match(await x.text(),/TransFlag=TransData AttLog/);x=await fetch(base+'/iclock/cdata?SN=TEST123&table=OPERLOG',{method:'POST',body:'FP PIN=1'});assert.equal(x.status,415);assert.equal(saves,0);x=await fetch(base+'/iclock/cdata?SN=TEST123&table=ATTLOG',{method:'POST',body:line});assert.equal(await x.text(),'OK: 1');fail=true;x=await fetch(base+'/iclock/cdata?SN=TEST123&table=ATTLOG',{method:'POST',body:line});assert.equal(x.status,503);assert.equal(r.state.accepted,1);}finally{await r.stop();}});

test('TLS 1.2+ validates a trusted certificate and rejects an untrusted one',async(t)=>{
 const pfxFile=process.env.ATT_TEST_PFX,certFile=process.env.ATT_TEST_CERT;
 if(!pfxFile||!certFile){if(process.env.CI)assert.fail('TLS fixture missing');return t.skip('TLS fixture not supplied');}
 const https=require('node:https'),pfx=await fs.readFile(pfxFile),ca=await fs.readFile(certFile);
 const r=createReceiver({serial:'TEST123',host:'127.0.0.1',device:'127.0.0.1',port:0,tls:{pfx,passphrase:'pilot-test-only'},save:async(_sn,rows)=>({inserted:rows.length,duplicates:0})});await r.start();
 const send=(trust)=>new Promise((resolve,reject)=>{const req=https.request({host:'127.0.0.1',port:r.server.address().port,path:'/iclock/cdata?SN=TEST123&table=ATTLOG',method:'POST',...(trust?{ca}:{}),minVersion:'TLSv1.2'},res=>{let body='';res.on('data',b=>body+=b);res.on('end',()=>resolve({status:res.statusCode,body}));});req.on('error',reject);req.end(line);});
 try{await assert.rejects(send(false));assert.deepEqual(await send(true),{status:200,body:'OK: 1'});assert.ok(r.state.lastTls);assert.equal(r.state.accepted,1);}finally{await r.stop();}
});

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
  x=await fetch(base+'OPERLOG',{method:'POST',body:'FP PIN=1'});assert.equal(x.status,415);assert.equal(r.state.lastReject.stage,'unsupported_request');
 }finally{await r.stop();}
});

test('server advertises no biometric capability and never acknowledges biometric transfers',async()=>{
 let saves=0;
 const r=createReceiver({serial:'TEST123',host:'127.0.0.1',device:'127.0.0.1',port:0,save:async()=>{saves++;throw Error('must not be called');}});await r.start();
 try{
  const base='http://127.0.0.1:'+r.server.address().port+'/iclock/cdata?SN=TEST123';
  const x=await fetch(base+'&options=all');const body=await x.text();
  assert.match(body,/^MultiBioDataSupport=0:0:0:0:0:0:0:0:0:0$/m);
  assert.match(body,/^MultiBioPhotoSupport=0:0:0:0:0:0:0:0:0:0$/m);
  assert.match(body,/^TransFlag=TransData AttLog$/m);assert.equal(r.state.optionsSent,1);
  for(const type of ['BIODATA','BIOPHOTO','ATTPHOTO','FINGERTMP','USERPIC']){
   const res=await fetch(base+'&table='+type,{method:'POST',body:'SYNTHETIC_TEST_PAYLOAD'});
   assert.equal(res.status,415);assert.equal(await res.text(),'Retry');
  }
  assert.equal(saves,0);assert.equal(r.state.biometricRefusals,5);assert.equal(r.state.acknowledged,0);assert.ok(!JSON.stringify(r.state).includes('SYNTHETIC_TEST_PAYLOAD'));
 }finally{await r.stop();}
});
