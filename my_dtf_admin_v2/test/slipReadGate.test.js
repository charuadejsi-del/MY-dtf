import test from 'node:test';import assert from 'node:assert/strict';
import {createSlipReadGate} from '../src/lib/slipReadGate.js';
test('healthy empty queue checks once per five minutes rather than every thirty seconds',()=>{
 let t=0;const g=createSlipReadGate({now:()=>t});const owner={};g.live(true);let n=0;
 for(t=0;t<600000;t+=1000){const k=g.begin(owner,'PC');if(k!==null){n++;g.finish(k,true)}}
 assert.equal(n,2);
});
test('event while reading, pending queue and disconnected recovery retain normal cadence',()=>{
 let t=0;const g=createSlipReadGate({now:()=>t});const owner={};g.live(true);
 const k=g.begin(owner,'PC');g.wake();g.finish(k,true);t=30000;const n=g.begin(owner,'PC');assert.notEqual(n,null);g.finish(n,false);t=60000;const p=g.begin(owner,'PC');assert.notEqual(p,null);g.finish(p,true);g.live(false);t=90000;assert.notEqual(g.begin(owner,'PC'),null);
});
test('new account or collector never inherits empty status',()=>{
 let t=0;const g=createSlipReadGate({now:()=>t});const a={},b={};g.live(true);
 g.finish(g.begin(a,'PC1'),true);assert.notEqual(g.begin(b,'PC1'),null);assert.notEqual(g.begin(b,'PC2'),null);
});
