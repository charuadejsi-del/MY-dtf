'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {reviewDay,loadReview}=require('../attendance-review');
const {durableSave,recordKey}=require('../attendance-adms');
const day='2024-12-18';
const event=(time,pin='7',serial='TEST123')=>({serial,pin,at:day+'T'+time+'Z',status:0,verify:1});
test('sort, pair breaks, isolate employees and require manual approval',()=>{
 const [a,b]=reviewDay([event('16:00:00'),event('07:00:00'),event('12:00:00'),event('11:00:00'),event('08:00:00','8')],day);
 assert.equal(a.minutes,480);assert.equal(a.pairs.length,2);assert.equal(a.requiresReview,true);
 assert.equal(b.minutes,null);assert.deepEqual(b.issues,['unpaired_punch']);
});
test('rapid and same-time punches never silently change parity',()=>{
 for(const times of [['07:00:00','07:00:20'],['07:00:00','07:00:00']]){
  const [r]=reviewDay(times.map(t=>event(t)),day);assert.equal(r.minutes,null);assert.ok(r.issues.length);
 }
});
test('separate stations, Algeria day boundary, invalid dates',()=>{
 const rows=reviewDay([event('22:59:00'),event('23:00:00'),event('08:00:00','7','OTHER123')],day);
 assert.equal(rows.length,2);assert.ok(rows.every(r=>r.minutes===null));
 assert.throws(()=>reviewDay([],'2024-02-30'));
});
test('encrypted journal preview fails closed on integrity mismatch',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'att-review-'));
 const safe={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()};
 try{
  const r=event('07:00:00');await durableSave(dir,safe,r.serial,[r,event('15:00:00')]);
  assert.equal((await loadReview(dir,safe,day,recordKey))[0].minutes,480);
  await fs.writeFile(path.join(dir,recordKey(r.serial,r)+'.dpapi'),JSON.stringify({...r,pin:'99'}));
  await assert.rejects(loadReview(dir,safe,day,recordKey),/integrity/);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
