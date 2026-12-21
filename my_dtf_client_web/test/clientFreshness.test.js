import test from 'node:test';
import assert from 'node:assert/strict';
import {createDisplayCache} from '../src/lib/displayCache.js';
import {createEventReads} from '../src/lib/eventReads.js';
test('seeded profile is reused then expires and does not leak across owners',async()=>{
 let now=0,calls=0;const c=createDisplayCache({now:()=>now});
 c.setScope('a');c.seed('profile',{id:'a'});
 const load=()=>{calls++;return {id:'a'}};
 assert.equal((await c.read('profile',load)).id,'a');assert.equal(calls,0);
 now=300000;await c.read('profile',load);assert.equal(calls,1);
 c.setScope('b');assert.equal((await c.read('profile',()=>({id:'b'}))).id,'b');
});
test('catalog stays cached during short disconnect and refreshes at five minutes',async()=>{
 let now=0,calls=0;const c=createEventReads({now:()=>now});c.setScope('a');c.setHealthy(true);
 const read=()=>c.read('catalog','display',()=>++calls,{ttl:300000,offlineTtl:300000});
 assert.equal(await read(),1);c.setHealthy(false,{preserve:true});
 now=1000;assert.equal(await read(),1);
 now=300000;assert.equal(await read(),2);
 c.invalidate('catalog');assert.equal(await read(),3);
});
test('live details do not get static offline TTL',async()=>{
 let calls=0;const c=createEventReads();c.setScope('a');
 const read=()=>c.read('details','order',()=>++calls);
 assert.equal(await read(),1);assert.equal(await read(),2);
});