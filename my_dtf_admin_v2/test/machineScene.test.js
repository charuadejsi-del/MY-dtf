import test from 'node:test';
import assert from 'node:assert/strict';
import { machineVariant, machineState, rememberPrint, layoutFilm, labelFilm, dayCurve, curvePath, tankLevel, FILM_W } from '../src/lib/machineScene.js';
import { machineFacts } from '../src/lib/machineFacts.js';

const x = { active: true, status: 'idle', roll_code: 5, roll_remaining: 40, roll_length: 100, alert_m: 15 };
const ok = { t: 'جاهزة للطباعة', c: 'green' };

test('the 3D model follows the service, then the machine name', () => {
  assert.equal(machineVariant('KJ DTF UV', 'autouclant25j AUTOCOLANT 48 cm'), 'uv');
  assert.equal(machineVariant('DTF UV TPU', 'uvtpu UV DTF TPU'), 'uv');
  assert.equal(machineVariant('KJ SUBLIMATION', 'sublimation8ib'), 'sub');
  assert.equal(machineVariant('KJ DTF 1 BLANC', 'dtf DTF TEXTILE'), 'blanc');
  assert.equal(machineVariant('KJ DTF 2 NOIR', 'dtf DTF TEXTILE'), 'noir');
});

test('a machine never looks alive without a real reading', () => {
  for (const state of ['stale', 'unknown', 'unavailable', 'disconnected']) {
    const s = machineState(x, { state, t: 'قراءة غير حديثة' }, ok, false);
    assert.equal(s.lit, false); assert.notEqual(s.tone, 'green'); assert.notEqual(s.tone, 'blue');
  }
  assert.equal(machineState(x, { state: 'idle' }, ok, false).tone, 'blue');
  assert.equal(machineState(x, { state: 'printing' }, ok, true).chip, 'تطبع الآن');
  assert.equal(machineState(x, { state: 'printing', preparing: true }, ok, true).tone, 'amber');
});

test('faults and a missing roll are shown before the connection', () => {
  assert.equal(machineState({ ...x, status: 'down', status_note: 'الرأس' }, { state: 'idle' }, ok, false).say, 'الرأس');
  assert.equal(machineState({ ...x, status: 'maintenance' }, { state: 'idle' }, ok, false).tone, 'amber');
  const s = machineState({ ...x, roll_code: null }, { state: 'idle' }, ok, false);
  assert.equal(s.film, false); assert.equal(s.chip, 'بلا رولو');
  assert.equal(machineState({ ...x, active: false }, { state: 'idle' }, ok, false).tone, 'gray');
});

test('the known order is kept only for the same file on the same printer', () => {
  const m = job => ({ live: { printer_key: 'P', job_name: job, activity: 'printing' } });
  const a = rememberPrint(null, m('a.prt'), { order: 142, client: 'C' });
  assert.deepEqual(rememberPrint(a, m('a.prt'), { order: null }), a);
  assert.equal(rememberPrint(a, m('b.prt'), { order: null }), null);
  assert.equal(rememberPrint(a, { live: { printer_key: 'P', job_name: 'a.prt', activity: 'idle' } }, { order: null }), null);
});

test('client images are laid to scale inside the film width and loop without a gap', () => {
  const f = layoutFilm([{ url: 'u', width_cm: 28, height_cm: 20, quantity: 3 }, { url: 'v', width_cm: 90, height_cm: 45 }, { url: null, width_cm: 5 }]);
  assert.ok(f.height >= 1000);
  for (const i of f.items) { assert.ok(i.x >= 0 && i.x + i.w <= FILM_W); assert.ok(i.y + i.h <= f.height); }
  assert.ok(f.items.some(i => i.url === 'v')); assert.ok(f.items.every(i => i.url));
  for (const a of f.items) for (const b of f.items) if (a !== b) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
  assert.ok(layoutFilm([{ url: 'long', width_cm: 58, height_cm: 900 }]).height < 3000);
  assert.equal(layoutFilm([]), null); assert.equal(layoutFilm([{ url: null }]), null);
  assert.equal(labelFilm('MD 142', 'C').items[0].text, 'MD 142');
});

test('today curve adds the orders hour by hour and ends at the day total', () => {
  const day = h => new Date(2026, 0, 5, Math.floor(h), Math.round(h % 1 * 60));
  const pts = dayCurve([{ created_at: day(9.5), print_amount: 1000 }, { created_at: day(11.2), print_amount: 500 }, { created_at: day(11.5), print_amount: 0 }], day(12.5));
  assert.equal(pts[0][0], 8); assert.equal(pts.at(-1)[1], 1500); assert.ok(pts.every((p, i) => !i || p[1] >= pts[i - 1][1]));
  assert.ok(dayCurve([], day(2.6)).length >= 2);
  for (const now of [0, .01, 8, 23.9]) { const c = curvePath(dayCurve([], day(now))); assert.ok(!/NaN|Infinity/.test(c.line + c.area + c.back + c.x + c.y)); }
});

test('tank levels stay readable', () => { assert.equal(tankLevel(0, 5), 6); assert.equal(tankLevel(1, .01), 14); assert.equal(tankLevel(9, 40), 76); });

test('missing figures stay missing and the last job is announced as such', () => {
  const none = { active: false, progress: null, planned: null, printed: null, rem: null, eta: null, speed: null };
  const last = machineFacts(x, { last_job_name: 'a.prt', last_job_progress: '35.09' }, none, null, false);
  assert.equal(last.last, true); assert.match(last.sub, /ليس مباشراً/); assert.equal(last.cells[0][2], '—'); assert.equal(Math.round(last.pct), 35);
  const live = machineFacts(x, { job_name: 'b.prt', read_at: new Date().toISOString() }, { ...none, active: true }, null, true);
  assert.equal(live.sub, 'الزبون غير مؤكد'); assert.ok(live.cells.every(c => c[2] === '—')); assert.equal(live.eta, 'الوقت غير متاح');
  assert.equal(machineFacts(x, {}, none, null, false).cells, null);
  assert.equal(machineFacts({ ...x, roll_code: null }, {}, none, null, false).roll, null);
});
