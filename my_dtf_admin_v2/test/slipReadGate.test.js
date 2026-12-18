import test from 'node:test';import assert from 'node:assert/strict';
import {createSlipReadGate,shouldWakeForOrder,hasConfiguredSlipPrinter} from '../src/lib/slipReadGate.js';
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

test('only pending or incomplete order events wake slip polling',()=>{
 const event=(slip_due_at,slip_printed_at)=>({eventType:'UPDATE',new:{slip_due_at,slip_printed_at}});
 assert.equal(shouldWakeForOrder(event(null,null)),false);
 assert.equal(shouldWakeForOrder(event('2026-12-14',null)),true);
 assert.equal(shouldWakeForOrder(event('2026-12-14','2026-12-14')),false);
 assert.equal(shouldWakeForOrder({eventType:'INSERT',new:{slip_due_at:'2026-12-14',slip_printed_at:null}}),true);
 assert.equal(shouldWakeForOrder({eventType:'UPDATE',new:{id:'a'}}),true);
 assert.equal(shouldWakeForOrder({eventType:'DELETE',old:{id:'a'}}),false);
 assert.equal(shouldWakeForOrder(undefined),true);
});

test('skip reads only on stations with no configured automatic slip printer',()=>{
 const store=v=>({length:Object.keys(v).length,key:i=>Object.keys(v)[i],getItem:k=>v[k]});
 assert.equal(hasConfiguredSlipPrinter(store({other:'x'})),false);
 assert.equal(hasConfiguredSlipPrinter(store({'mydtf.slipPrinter.x':''})),false);
 assert.equal(hasConfiguredSlipPrinter(store({'mydtf.slipPrinter.x':'*'})),true);
 assert.equal(hasConfiguredSlipPrinter(store({'mydtf.slipPrinter.x':'XP-420B'})),true);
 assert.equal(hasConfiguredSlipPrinter({get length(){throw Error('unavailable')}}),true);
});
