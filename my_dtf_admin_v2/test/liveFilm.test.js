import test from 'node:test';
import assert from 'node:assert/strict';
import { liveJob, jobFiles, piecesOut } from '../src/lib/liveFilm.js';
const now = Date.parse('2026-12-26T10:00:00Z'), ago = min => new Date(now - min * 60000).toISOString();
const o = { id: 'a', code: 164, status: 'printing' };
const last = x => ({ state: 'stale', last_job_name: 'MD164 - Brandily - Handball - X3.prt', last_job_progress: 62, last_job_printed_m: .6, last_job_planned_m: .96, last_job_read_at: ago(2), ...x });
const f = (id, file_name, width_cm, height_cm, quantity = 1) => ({ id, file_name, width_cm, height_cm, quantity });

test('a running job follows the machine reading', () => {
  const j = liveJob({ stage: { mode: 'printing', order: o, code: 164, job: 'MD164.prt', pct: null, printed: .5, planned: 1 }, live: { read_at: ago(0) }, now });
  assert.equal(j.state, 'printing'); assert.equal(j.pct, 50); assert.equal(j.remaining, null);
  assert.equal(liveJob({ stage: { mode: 'printing', printed: .5, planned: 1 }, live: { speed_m_h: 10 }, now }).remaining, 180);
});
test('without a reading the film stays at the last known place, then disappears', () => {
  const stage = { mode: 'offline' };
  assert.deepEqual([liveJob({ stage, live: last(), orders: [o], now }).state, liveJob({ stage, live: last(), orders: [o], now }).pct], ['lost', 62]);
  assert.equal(liveJob({ stage, live: last({ last_job_read_at: ago(31) }), orders: [o], now }), null);
  assert.equal(liveJob({ stage, live: last({ last_job_read_at: null }), orders: [o], now }), null);
});
test('finished, stopped, or already closed orders', () => {
  const stage = { mode: 'started' };
  assert.equal(liveJob({ stage, live: last({ state: 'idle', last_job_progress: 99 }), orders: [o], now }).state, 'done');
  assert.equal(liveJob({ stage, live: last({ state: 'idle' }), orders: [o], now }).state, 'stopped');
  assert.equal(liveJob({ stage, live: last({ state: 'idle' }), orders: [{ ...o, status: 'printed' }], now }), null);
  assert.equal(liveJob({ stage, live: last({ last_job_name: 'logo.prt' }), orders: [o], now }), null);
});
test('the file named by the machine is the one shown', () => {
  const imgs = [f('v', 'VELORA_planche_58x50cm_4x2.pdf', 58, 50), f('m', 'montage_sarlluxe19_sans_fond_58x50.pdf', 58, 50), f('s', 'soumia.pdf', 58, 50)];
  const r = jobFiles('MD165 - B - soumia - X1.prt', imgs, .5, [58, .3]);
  assert.deepEqual(r.imgs.map(x => x.id), ['s']); assert.equal(r.near, true);
});
test('several files printed as one sheet are recognised by the length', () => {
  const imgs = [f('a', 'Cirta_93cm.pdf', 58, 93), f('b', 'Dream Party_11cm.pdf', 58, 11, 2), f('c', 'Bab Dzira.pdf', 58, 192)];
  assert.equal(jobFiles('MD145 - Brandily - Dream Party_11cm - X2.prt', imgs, 3.07, [58, .3]).imgs.length, 3);
  assert.deepEqual(jobFiles('MD145 - Brandily - Dream Party_11cm - X2.prt', imgs, .22, [58, .3]).imgs.map(x => x.id), ['b']);
});
test('an unknown file never shows a guessed picture', () => {
  const imgs = [f('a', 'un.pdf', 58, 93), f('b', 'deux.pdf', 58, 11)];
  assert.equal(jobFiles('MD9.prt', imgs, 7, [58, .3]).film, null);
  assert.equal(jobFiles('MD9.prt', imgs, null, [58, .3]).film, null);
  const one = jobFiles('MD9.prt', [imgs[0]], 2, [58, .3]); assert.equal(one.imgs.length, 1); assert.equal(one.near, false);
});
test('pieces come out from the bottom of the picture', () => {
  const film = { length: 40, placements: [{ y: 0 }, { y: 10 }, { y: 20 }, { y: 30 }] };
  assert.deepEqual(piecesOut(film, 0), { out: 0, all: 4 }); assert.equal(piecesOut(film, 50).out, 2); assert.equal(piecesOut(film, 100).out, 4); assert.equal(piecesOut(film, null), null);
});
