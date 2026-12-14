import test from 'node:test';import assert from 'node:assert/strict';
import {createSectionBatch,orderAffectsProduction,createLiveEpoch,liveRetryDelay} from '../src/lib/sectionBatch.js';
test('duplicate transaction notifications yield one signal per affected section',()=>{
 const b=createSectionBatch();for(let i=0;i<20;i++)b.add('orders','confirmations');b.add('counter');
 assert.deepEqual(b.drain(),['orders','confirmations','counter']);assert.equal(b.size,0);
});
test('new orders do not reload the production board; printing transitions do',()=>{
 assert.equal(orderAffectsProduction({new:{id:'a',status:'new'}},[{job_id:'b'}]),false);
 assert.equal(orderAffectsProduction({new:{id:'a',status:'printing'}},[]),true);
 assert.equal(orderAffectsProduction({new:{id:'a',status:'printed'}},[{job_id:'a'}]),true);
 assert.equal(orderAffectsProduction({old:{id:'a',status:'printing'}},[]),true);
 assert.equal(orderAffectsProduction({new:{status:'new'}},[{}]),false);
});

test('removed channels and prior account callbacks are ignored immediately',()=>{
 const a={id:'a'},b={id:'b'},gate=createLiveEpoch();const first=gate.begin(a);
 assert.equal(first(a),true);assert.equal(first(b),false);
 const second=gate.begin(a);assert.equal(first(a),false);assert.equal(second(a),true);
 gate.stop();assert.equal(second(a),false);const third=gate.begin(b);assert.equal(third(b),true);assert.equal(third(a),false);
});
test('reconnect retry is bounded and preserves the existing first retry',()=>{
 assert.deepEqual([0,1,2,3,4,5].map(n=>liveRetryDelay(false,n)),[10000,10000,20000,40000,80000,120000]);
 assert.deepEqual([0,1,2,3].map(n=>liveRetryDelay(true,n)),[60000,60000,120000,120000]);
});
