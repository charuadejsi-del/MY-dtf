'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {createDirectory,attachNames,listEmployees}=require('./employee-directory.cjs');
// Synthetic AES-GCM fixture simulates encrypted persistence without Electron.
const k=crypto.randomBytes(32),storage={isEncryptionAvailable:()=>true,encryptString(s){const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',k,iv);const b=Buffer.concat([c.update(s,'utf8'),c.final()]);return Buffer.concat([iv,c.getAuthTag(),b]);},decryptString(b){const d=crypto.createDecipheriv('aes-256-gcm',k,b.subarray(0,12));d.setAuthTag(b.subarray(12,28));return Buffer.concat([d.update(b.subarray(28)),d.final()]).toString('utf8');}};
test('persist names, isolate devices, preserve rows and reject corrupt data',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'nexus-roster-')),file=path.join(dir,'employees.dpapi');
 try{
  const d=createDirectory(file,storage);assert.equal((await d.read()).size,0);
  await Promise.all([d.set('TEST123','6','Employe Test'),d.set('TEST123','15','Second Test'),d.set('OTHER123','6','Other Test')]);
  const reopened=createDirectory(file,storage),m=await reopened.read();
  const records=[{serial:'TEST123',pin:'6',count:2},{serial:'TEST123',pin:'6',count:3},{serial:'TEST123',pin:'8'},{serial:'OTHER123',pin:'6'}];
  assert.deepEqual(attachNames(records,m).map(r=>r.name),['Employe Test','Employe Test',null,'Other Test']);
  assert.equal(records[0].name,undefined);
  assert.deepEqual(listEmployees(records,m,'TEST123'),[{pin:'6',count:2,name:'Employe Test'},{pin:'8',count:1,name:null},{pin:'15',count:0,name:'Second Test'}]);
  await reopened.set('TEST123','6','Corrected Test');
  assert.equal(attachNames(records,await reopened.read())[0].name,'Corrected Test');
  assert.ok(!(await fs.readFile(file)).includes(Buffer.from('Corrected Test')));
  await assert.rejects(reopened.set('TEST123','6',''));
  await assert.rejects(reopened.set('TEST123','../6','Invalid'));
  await fs.writeFile(file,'broken');
  await assert.rejects(reopened.read());await assert.rejects(reopened.set('TEST123','6','Do not overwrite'));
  assert.equal(await fs.readFile(file,'utf8'),'broken');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

test('one-shot setup is atomic, idempotent and rejects conflicts',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'nexus-seed-')),file=path.join(dir,'employees.dpapi');
 try{
  const d=createDirectory(file,storage);await d.set('TEST123','1','Existing');
  const rows=[{pin:'2',name:'Synthetic A'},{pin:'3',name:'Synthetic B'}];
  assert.equal((await d.seed('TEST123',rows)).length,2);
  assert.equal((await d.seed('TEST123',rows)).length,2);
  const before=await fs.readFile(file);
  await assert.rejects(d.seed('TEST123',[{pin:'4',name:'Synthetic C'},{pin:'1',name:'Conflict'}]),/Conflit/);
  await assert.rejects(d.seed('TEST123',[{pin:'4',name:'A'},{pin:'4',name:'B'}]));
  await assert.rejects(d.seed('TEST123',[{pin:'4',name:'A'},{pin:'5',name:''}]));
  assert.deepEqual(await fs.readFile(file),before);
  assert.deepEqual([...((await d.read()).values())].map(r=>r.name),['Existing','Synthetic A','Synthetic B']);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

test('active roster replaces only its own file and excludes unlisted records without deleting them',async()=>{
 const {activeEmployees,activeReview}=require('./employee-directory.cjs');
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'nexus-active-'));
 try{
 const old=createDirectory(path.join(dir,'manual.dpapi'),storage),active=createDirectory(path.join(dir,'active.dpapi'),storage);
 await old.set('TEST123','1','Manual name');
 await active.replaceRoster('TEST123',[{pin:'1',name:'Initial'},{pin:'2',name:'Old'}]);
 await active.replaceRoster('TEST123',[{pin:'1',name:'Corrected'},{pin:'3',name:'New'}]);
 const rows=[{serial:'TEST123',pin:'1',count:2},{serial:'TEST123',pin:'2',count:3},{serial:'OTHER123',pin:'1',count:4}];
 const m=await createDirectory(path.join(dir,'active.dpapi'),storage).read();
 assert.deepEqual(activeEmployees(rows,m,'TEST123').map(r=>r.pin),['1','3']);
 assert.deepEqual(activeReview(rows,m),[{...rows[0],name:'Corrected',excluded:false},{serial:'TEST123',count:3,excluded:true},{serial:'OTHER123',count:4,excluded:true}]);
 assert.equal((await old.read()).size,1);assert.equal(rows.length,3);
 await assert.rejects(active.replaceRoster('TEST123',[{pin:'1',name:''}]));
 assert.equal((await active.read()).size,2);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
