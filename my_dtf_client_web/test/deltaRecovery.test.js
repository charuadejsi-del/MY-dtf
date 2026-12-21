import test from 'node:test';
import assert from 'node:assert/strict';
import {createEventReads} from '../src/lib/eventReads.js';
test('checkpoint recovery keeps unaffected views warm',async()=>{
 const cache=createEventReads();cache.setScope('client-a');cache.setHealthy(true);
 const reads={catalog:0,quotes:0,details:0};
 const read=s=>cache.read(s,'view',async()=>++reads[s]);
 for(const s of Object.keys(reads))await read(s);
 cache.setHealthy(false,{preserve:true});
 // Server checkpoint reports only a modified quote.
 cache.invalidate('quotes');
 cache.setHealthy(true,{preserve:true});
 for(const s of Object.keys(reads))await read(s);
 assert.deepEqual(reads,{catalog:1,quotes:2,details:1});
});
test('no committed changes across reconnect means zero rereads',async()=>{
 const cache=createEventReads();cache.setScope('client-a');cache.setHealthy(true);
 let n=0;const read=()=>cache.read('details','order:1',async()=>++n);
 await read();cache.setHealthy(false,{preserve:true});cache.setHealthy(true,{preserve:true});
 for(let i=0;i<100;i++)assert.equal(await read(),1);
 assert.equal(n,1);
});
test('a new account never inherits preserved reconnect cache',async()=>{
 const cache=createEventReads();cache.setScope('client-a');cache.setHealthy(true);
 await cache.read('details','view',async()=>({amount:1500}));
 cache.setHealthy(false,{preserve:true});cache.setScope('client-b');cache.setHealthy(true,{preserve:true});
 assert.deepEqual(await cache.read('details','view',async()=>({amount:2000})),{amount:2000});
});

import {channelRetryDelay} from '../src/lib/network.js';
test('client reconnect replacement has bounded backoff',()=>{assert.deepEqual([0,1,2,3,4,100].map(channelRetryDelay),[30000,30000,60000,120000,120000,120000]);});
