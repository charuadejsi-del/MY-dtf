import test from 'node:test';import assert from 'node:assert/strict';import {liveSignature,shouldReport,nextReportRetry} from '../src/lib/reportPolicy.js';
const live={printer_key:'A',activity:'printing',connection:'connected',job_name:'M1',progress:5};
const body={live:[live],runs:[]};const last={signature:liveSignature(body.live),at:1000};
test('bound repeat live reports but send state changes and durable runs immediately',()=>{assert.equal(shouldReport(body,last,3000),false);assert.equal(shouldReport({...body,live:[{...live,activity:'paused'}]},last,3000),true);assert.equal(shouldReport({...body,runs:[{run_key:'r'}]},last,3000),true);assert.equal(shouldReport(body,last,7000),false);assert.equal(shouldReport(body,last,10000),true);});
test('progress only uses heartbeat; idle and offline send only on change or every 10 min',()=>{assert.equal(shouldReport({...body,live:[{...live,progress:9}]},last,3000),false);const idle={live:[{...live,activity:'idle'}],runs:[]};const li={at:1000,signature:liveSignature(idle.live)};assert.equal(shouldReport(idle,li,31000),false);assert.equal(shouldReport(idle,li,599000),false);assert.equal(shouldReport(idle,li,601000),true);assert.equal(shouldReport(idle,li,31000,true),false);assert.equal(shouldReport({...idle,live:[{...live,activity:'printing'}]},li,4000),true);const off={live:[{...live,activity:'idle',connection:'disconnected'}],runs:[]};const lo={at:1000,signature:liveSignature(off.live)};assert.equal(shouldReport(off,lo,121000),false);assert.equal(shouldReport(off,lo,601000),true);assert.equal(shouldReport({...off,live:[{...live,activity:'idle',connection:'connected'}]},lo,5000),true);assert.ok(nextReportRetry(3,0)>nextReportRetry(1,0));});
test('60-second three-second telemetry stream reduces progress-only reports; transitions and runs are not delayed',()=>{let last=null,sends=0;for(let t=0;t<60000;t+=3000){const b={live:[{...live,progress:t/600}],runs:[]};if(shouldReport(b,last,t)){sends++;last={at:t,signature:liveSignature(b.live)};}}assert.equal(sends,7);assert.equal(shouldReport({...body,live:[{...live,connection:'disconnected'}]},last,55000),true);assert.equal(shouldReport({...body,runs:[{run_key:'finished'}]},last,55000),true);});

import { eventsActive } from '../src/lib/reportPolicy.js';
test('eventsActive: poste sans compte suit la réponse du serveur', () => {
  const body = { live: [{ printer_key: 'UV' }] };
  assert.equal(eventsActive(body, new Set()), false);
  assert.equal(eventsActive(body, new Set(['UV'])), true);
  assert.equal(eventsActive({ live: [{ printer_key: 'UV' }, { printer_key: 'B' }] }, new Set(['UV'])), false);
  assert.equal(eventsActive({ live: [] }, new Set(['UV'])), false);
});
