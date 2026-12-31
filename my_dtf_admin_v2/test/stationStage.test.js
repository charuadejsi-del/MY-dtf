import test from 'node:test';
import assert from 'node:assert/strict';
import { jobCode, stageView, primaryAction } from '../src/lib/stationStage.js';

const machine = { id: 'm1', status: 'running' };
const a = { id: 'a', code: 142, status: 'printing', machine_id: 'm1', printer_id: 'me' };
const b = { id: 'b', code: 145, status: 'ready_to_print', printer_id: null };
const live = x => ({ state: 'printing', job_name: 'x.prt', progress: 64, printed_m: 2, planned_m: 3.2, ...x });

test('job names are read with the same rule as the server', () => {
  assert.equal(jobCode('MD142 - test.prt'), 142);
  assert.equal(jobCode('58cm_md-0145.prn'), 145);
  assert.equal(jobCode('CMD12.prn'), null);
  assert.equal(jobCode('logo.prt'), null);
});

test('the running file decides which order is shown', () => {
  const orders = [a, b];
  assert.equal(stageView({ machine, live: live({ job_name: 'MD145.prt' }), mine: [a], orders }).order, b);
  assert.equal(stageView({ machine, live: live({ tracked_order_id: 'b' }), mine: [a], orders }).order, b);
  assert.equal(stageView({ machine, live: live(), mine: [a], orders }).order, a);
});

test('a file without a known order is never attributed to someone', () => {
  const v = stageView({ machine, live: live(), mine: [a], orders: [a], unlinked: [{ machine_id: 'm1', job_name: 'x.prt' }] });
  assert.equal(v.order, null); assert.equal(v.lost, true);
  assert.equal(stageView({ machine, live: live(), mine: [a], orders: [a], checked: false }).order, null);
  const other = stageView({ machine, live: live({ job_name: 'MD900.prt' }), mine: [a], orders: [a] });
  assert.equal(other.order, null); assert.equal(other.code, 900);
  assert.equal(stageView({ machine, live: live(), mine: [a, { ...a, id: 'c' }], orders: [a] }).order, null);
});

test('progress is a 0-100 percentage and is not invented', () => {
  assert.equal(stageView({ machine, live: live({ progress: 1 }), mine: [a], orders: [a] }).pct, 1);
  assert.equal(stageView({ machine, live: live({ progress: null }), mine: [a], orders: [a] }).pct, null);
  assert.equal(stageView({ machine, live: { state: 'idle' }, mine: [a], orders: [a] }).pct, null);
  assert.equal(stageView({ machine, live: { state: 'idle' } }).mode, 'idle');
  assert.equal(stageView({ machine, live: { state: 'stale' } }).mode, 'offline');
});

test('one action per order, in working order', () => {
  const o = { ...b, needs_confirmation: true };
  assert.equal(primaryAction(o, { me: 'me' }).kind, 'confirm');
  assert.equal(primaryAction(b, { me: 'me' }).kind, 'claim');
  assert.equal(primaryAction({ ...b, printer_id: 'me' }, { me: 'me' }).kind, 'start');
  assert.equal(primaryAction({ ...b, printer_id: 'me' }, { me: 'me', rec: { pending: 1, auto_stock: true } }).off, true);
  assert.equal(primaryAction({ ...a, production: { enabled: true, ready: false } }, { me: 'me' }).off, true);
});
