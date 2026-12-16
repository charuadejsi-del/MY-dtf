import test from 'node:test';
import assert from 'node:assert/strict';
import {get} from 'svelte/store';
import {binsTick,treasuryTick,setOperationalSession,setOperationalLive,invalidateOperational,flushOperational,readOperational} from '../src/lib/operationSync.js';
test('ten background/foreground cycles and 100 route visits do not read an unchanged board again',async()=>{
 globalThis.document={hidden:false};
 setOperationalSession({id:'A',role:'admin'});setOperationalLive(true);
 let reads=0;const loader=async()=>++reads;const baseline=get(binsTick);
 for(let i=0;i<10;i++){document.hidden=true;document.hidden=false;flushOperational();for(let j=0;j<10;j++)assert.equal(await readOperational('bins','board',loader),1)}
 assert.equal(reads,1);assert.equal(get(binsTick),baseline);
});
test('hidden changes accumulate per section, then signal once when foreground returns',async()=>{
 globalThis.document={hidden:false};setOperationalSession({id:'B',role:'admin'});setOperationalLive(true);
 let reads=0;const loader=async()=>++reads;
 await readOperational('bins','board',loader);await readOperational('treasury','report',loader);
 const b=get(binsTick),t=get(treasuryTick);
 document.hidden=true;invalidateOperational('bins');invalidateOperational('bins');
 assert.equal(get(binsTick),b);assert.equal(get(treasuryTick),t);
 document.hidden=false;flushOperational();assert.equal(get(binsTick),b+1);assert.equal(get(treasuryTick),t);
 assert.equal(await readOperational('treasury','report',loader),2);assert.equal(await readOperational('bins','board',loader),3);
});
test('real loss of event coverage forces a safe read and account switch clears data',async()=>{
 globalThis.document={hidden:false};setOperationalSession({id:'C',role:'admin'});setOperationalLive(true);
 let n=0;const loader=async()=>++n;
 assert.equal(await readOperational('bins','board',loader),1);
 setOperationalLive(false);setOperationalLive(true);assert.equal(await readOperational('bins','board',loader),2);
 setOperationalSession({id:'D',role:'counter'});setOperationalLive(true);assert.equal(await readOperational('bins','board',loader),3);
 delete globalThis.document;
});
