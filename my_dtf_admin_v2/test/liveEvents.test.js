import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {shouldReport,liveSignature,liveSnapshot,predictPrinted,EVENTS} from '../src/lib/reportPolicy.js';
const fx=JSON.parse(readFileSync(new URL('./fixtures/kj_samples.json',import.meta.url)));
// Relevés réels KJ DTF 2 NOIR interpolés toutes les 3 s (comme le lecteur local), vitesse lecteur ~10,8 m/h.
function replay(job,events,speed=10.8){
 const s=job.samples,t0=s[0][0],t1=s.at(-1)[0];let last=null,sends=0,maxErr=0,i=0;
 for(let t=t0;t<=t1;t+=3){
  while(i<s.length-2&&s[i+1][0]<=t)i++;
  const [ta,pa]=s[i],[tb,pb]=s[i+1];const p=tb>ta?pa+(pb-pa)*Math.min(1,(t-ta)/(tb-ta)):pa;
  const row={printer_key:'KJ2',source:'printexp',connection:'connected',activity:'printing',job_name:'J',printed_m:+p.toFixed(3),planned_m:job.planned,speed_m_h:speed,read_at:new Date(t*1000).toISOString()};
  const body={live:[row],runs:[]},now=t*1000;
  if(last&&events){const est=predictPrinted(last.rows.KJ2,now);maxErr=Math.max(maxErr,Math.abs(est-p));}
  if(shouldReport(body,last,now,events)){sends++;last={signature:liveSignature(body.live),at:now,rows:liveSnapshot(body.live,now)};}
 }
 return {sends,minutes:(t1-t0)/60,maxErr};
}
test('mode événements sur relevés réels : 10x moins d\'envois, écart écran borné',()=>{
 for(const [name,job] of Object.entries(fx.jobs)){
  const before=replay(job,false),after=replay(job,true);
  assert.ok(after.sends*5<=before.sends,`${name}: ${after.sends} envois contre ${before.sends}`);
  assert.ok(after.maxErr<=EVENTS.drift+0.12,`${name}: écart max ${after.maxErr.toFixed(2)} m`);
  console.log(`${name}: ${before.sends} -> ${after.sends} envois en ${after.minutes.toFixed(0)} min, écart max écran ${after.maxErr.toFixed(2)} m`);
 }
});
test('changement d\'état et fin de tirage toujours envoyés immédiatement',()=>{
 const row={printer_key:'K',connection:'connected',activity:'printing',job_name:'J',printed_m:1,planned_m:5,speed_m_h:10,read_at:new Date(0).toISOString()};
 const last={signature:liveSignature([row]),at:0,rows:liveSnapshot([row],0)};
 assert.equal(shouldReport({live:[{...row,activity:'paused'}],runs:[]},last,3000,true),true);
 assert.equal(shouldReport({live:[row],runs:[{run_key:'r'}]},last,3000,true),true);
 assert.equal(shouldReport({live:[{...row,read_at:new Date(3000).toISOString(),printed_m:1.008}],runs:[]},last,3000,true),false);
 assert.equal(shouldReport({live:[{...row,read_at:new Date(61000).toISOString(),printed_m:1.17}],runs:[]},last,61000,true),true);   // renouvellement du bail
});
