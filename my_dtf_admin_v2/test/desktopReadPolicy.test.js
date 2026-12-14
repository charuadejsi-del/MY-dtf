import test from 'node:test';
import assert from 'node:assert/strict';
import {dashboardScope,desktopReadAge,unlinkedMode} from '../src/lib/desktopReadPolicy.js';
test('dashboard reads have independent domains',()=>{assert.equal(dashboardScope('recent'),'orders');assert.equal(dashboardScope('conversations'),'chat');assert.equal(dashboardScope('attendance'),'attendance');});
test('bounded desktop cache does not serve disconnected dynamic data',()=>{assert.equal(desktopReadAge('stock',true),60000);assert.equal(desktopReadAge('orders',false),0);});
test('unlinked check is conservative when telemetry is missing',()=>{assert.equal(unlinkedMode([]),'unknown');assert.equal(unlinkedMode(['idle']),'idle');assert.equal(unlinkedMode(['idle','stale']),'unknown');assert.equal(unlinkedMode(['printing','stale']),'active');});

import {createEventReads} from '../src/lib/eventReads.js';
test('desktop dashboard coalesces concurrent and rapid disconnected reads without serving expired data',async()=>{
 let now=0,calls=0;const c=createEventReads({now:()=>now});c.setScope('a');
 const read=()=>c.read('orders','dashboard:recent',()=>++calls,{ttl:30000,offlineTtl:5000});
 assert.deepEqual(await Promise.all([read(),read()]),[1,1]);
 now=4999;assert.equal(await read(),1);
 now=5000;assert.equal(await read(),2);
 c.invalidate('orders');assert.equal(await read(),3);
 c.setScope('b');assert.equal(await read(),4);
});
