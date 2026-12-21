import test from 'node:test';import assert from 'node:assert/strict';import {liveSignature,shouldReport,nextReportRetry} from '../src/lib/reportPolicy.js';
const live={printer_key:'A',activity:'printing',connection:'connected',job_name:'M1',progress:5};
const body={live:[live],runs:[]};const last={signature:liveSignature(body.live),at:1000};
test('bound repeat live reports but send state changes and durable runs immediately',()=>{assert.equal(shouldReport(body,last,3000),false);assert.equal(shouldReport({...body,live:[{...live,activity:'paused'}]},last,3000),true);assert.equal(shouldReport({...body,runs:[{run_key:'r'}]},last,3000),true);assert.equal(shouldReport(body,last,7000),false);assert.equal(shouldReport(body,last,10000),true);});
test('progress only uses heartbeat; idle freshness stays below 45 s',()=>{assert.equal(shouldReport({...body,live:[{...live,progress:9}]},last,3000),false);const idle={live:[{...live,activity:'idle'}],runs:[]};assert.equal(shouldReport(idle,{at:1000,signature:liveSignature(idle.live)},13000),false);assert.equal(shouldReport(idle,{at:1000,signature:liveSignature(idle.live)},31000),true);const off={live:[{...live,activity:'idle',connection:'disconnected'}],runs:[]};assert.equal(shouldReport(off,{at:1000,signature:liveSignature(off.live)},61000),false);assert.equal(shouldReport(off,{at:1000,signature:liveSignature(off.live)},121000),true);assert.ok(nextReportRetry(3,0)>nextReportRetry(1,0));});
test('60-second three-second telemetry stream reduces progress-only reports; transitions and runs are not delayed',()=>{let last=null,sends=0;for(let t=0;t<60000;t+=3000){const b={live:[{...live,progress:t/600}],runs:[]};if(shouldReport(b,last,t)){sends++;last={at:t,signature:liveSignature(b.live)};}}assert.equal(sends,7);assert.equal(shouldReport({...body,live:[{...live,connection:'disconnected'}]},last,55000),true);assert.equal(shouldReport({...body,runs:[{run_key:'finished'}]},last,55000),true);});

import { eventsActive } from '../src/lib/reportPolicy.js';
test('eventsActive: poste sans compte suit la réponse du serveur', () => {
  const body = { live: [{ printer_key: 'UV' }] };
  assert.equal(eventsActive(body, new Set()), false);
  assert.equal(eventsActive(body, new Set(['UV'])), true);
  assert.equal(eventsActive({ live: [{ printer_key: 'UV' }, { printer_key: 'B' }] }, new Set(['UV'])), false);
  assert.equal(eventsActive({ live: [] }, new Set(['UV'])), false);
});

import {liveSnapshot} from '../src/lib/reportPolicy.js';
test('short PrintExp jobs report changed real progress after five seconds, not every local sample',()=>{
 const r={...live,source:'printexp',planned_m:0.13,printed_m:0,progress:1.12,read_at:new Date(1000).toISOString()};
 const last={signature:liveSignature([r]),at:1000,rows:liveSnapshot([r],1000)};
 const next={...r,progress:24.72,printed_m:0.03};
 assert.equal(shouldReport({live:[next]},last,5999,true),false);
 assert.equal(shouldReport({live:[next]},last,6000,true),true);
 assert.equal(shouldReport({live:[r]},last,6000,true),false);
 assert.equal(shouldReport({live:[{...next,activity:'idle'}]},last,2000,true),true);
 assert.equal(shouldReport({live:[next],runs:[{run_key:'cancelled'}]},last,2000,true),true);
 const long={...r,planned_m:7}; const l={signature:liveSignature([long]),at:1000,rows:liveSnapshot([long],1000)};
 assert.equal(shouldReport({live:[{...long,progress:2,printed_m:0.03}]},l,6000,true),false);
});
