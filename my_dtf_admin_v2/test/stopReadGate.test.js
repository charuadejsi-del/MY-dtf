import test from 'node:test';
import assert from 'node:assert/strict';
import {createStopReadGate} from '../src/lib/stopReadGate.js';
test('concurrent events keep one immediate read and one trailing read',async()=>{
 let calls=0,applied=[],resolve;const first=new Promise(r=>resolve=r);const owner={id:'a'};
 const gate=createStopReadGate({read:async()=>++calls===1?first:['new'],apply:r=>applied.push(r),isCurrent:o=>o===owner});
 const q=gate.request(owner);for(let i=0;i<20;i++)void gate.request(owner);
 resolve(['old']);await q;assert.equal(calls,2);assert.deepEqual(applied,[['old'],['new']]);
});
test('changing account discards old results; destroyed host stops reading',async()=>{
 let calls=0,applied=[],resolve;const first=new Promise(r=>resolve=r);let owner={id:'a'};
 const gate=createStopReadGate({read:async()=>++calls===1?first:['new'],apply:r=>applied.push(r),isCurrent:o=>o===owner});
 const q=gate.request(owner);owner={id:'b'};void gate.request(owner);resolve(['old']);await q;
 assert.deepEqual(applied,[['new']]);gate.close();await gate.request(owner);assert.equal(calls,2);
});
test('errors do not prevent next safety read',async()=>{
 let calls=0,applied=[];const owner={id:'a'};
 const gate=createStopReadGate({read:async()=>{if(++calls===1)throw Error('offline');return ['recovered']},apply:r=>applied.push(r),isCurrent:o=>o===owner});
 await gate.request(owner);await gate.request(owner);assert.deepEqual(applied,[['recovered']]);
});
