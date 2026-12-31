import test from 'node:test'; import assert from 'node:assert/strict';
import { gauge, isLate, overdue, cells, nextStep, extraLine, flowed, tankLevel, sums, stageIndex, ordersText, initial } from '../src/lib/orderBoard.js';
const now = Date.parse('2026-12-24T12:00:00Z'), ago = mn => new Date(now - mn * 60000).toISOString();
const O = (id, status, mn, x = {}) => ({ id, code: 100 + (+String(id).replace(/\D/g, '') || 0), status, updated_at: ago(mn), client_id: 'c1', delivery_mode: 'pickup', order_type: 'print', billed_meters: 1, print_amount: 1000, delivery_fee: 0, ...x });
test('late follows the former red border and the promised date, never a finished pickup', () => {
  assert.equal(isLate(O(1, 'new', 61), now), true); assert.equal(isLate(O(1, 'new', 59), now), false);
  assert.equal(isLate(O(1, 'ready_to_print', 241), now), true); assert.equal(isLate(O(1, 'printing', 900), now), false);
  assert.equal(overdue(O(1, 'printed', 5, { promised_at: ago(10) }), now), true); assert.equal(overdue(O(1, 'ready_pickup', 5, { promised_at: ago(10) }), now), false);
});
test('the time drop fills, turns red at the limit and is absent where no limit exists', () => {
  assert.deepEqual(gauge(O(1, 'new', 60), now), { p: 100, tone: 'red' }); assert.equal(gauge(O(1, 'new', 45), now).tone, 'amber'); assert.equal(gauge(O(1, 'new', 6), now).tone, 'green');
  assert.equal(gauge(O(1, 'ready_pickup', 900), now), null);
});
test('orders of one client are merged only when they can be handled together', () => {
  const list = [O(1, 'ready_pickup', 10), O(2, 'ready_pickup', 20), O(3, 'ready_pickup', 30, { client_id: 'c2' }), O(4, 'ready_pickup', 5, { delivery_mode: 'home' }), O(5, 'printed', 5, { order_type: 'products' })];
  const c = cells(list, now); assert.equal(c.reduce((n, x) => n + x.orders.length, 0), list.length);
  assert.deepEqual(c.map(x => x.orders.map(o => o.id)).filter(x => x.length > 1), [[2, 1]]);
  assert.equal(new Set(c.map(x => x.key)).size, c.length);
  assert.ok(cells([O(1, 'ready_to_print', 9, { needs_confirmation: true }), O(2, 'ready_to_print', 9, { needs_confirmation: true })], now).every(x => x.orders.length === 1));
  assert.ok(cells([O(1, 'ready_to_print', 9, { client_id: null }), O(2, 'ready_to_print', 9, { client_id: null })], now).every(x => x.orders.length === 1));
});
test('confirmation always comes before any other step, then late orders, then the oldest', () => {
  const c = cells([O(1, 'ready_to_print', 10, { client_id: 'a' }), O(2, 'ready_to_print', 300, { client_id: 'b' }), O(3, 'ready_to_print', 5, { client_id: 'c', needs_confirmation: true })], now);
  assert.deepEqual(c.map(x => x.orders[0].id), [3, 2, 1]); assert.equal(nextStep(c[0].orders[0]).kind, 'confirm');
});
test('each state offers one step that respects the workshop rules', () => {
  const k = (s, x) => nextStep(O(1, s, 1, x)).kind;
  assert.deepEqual(['new', 'in_design', 'ready_to_print', 'printing', 'ready_pickup', 'shipped'].map(s => k(s)), ['assign', 'open', 'print', 'finish', 'deliver', 'track']);
  assert.equal(k('printed', { order_type: 'products', press_qty_done: 3, press_qty_total: 50 }), 'open'); assert.equal(nextStep(O(1, 'printed', 1, { order_type: 'products', press_qty_done: 3, press_qty_total: 50 })).label, 'الضغط 3/50');
  assert.equal(k('printed', { delivery_mode: 'home' }), 'ship'); assert.equal(k('printed', { delivery_mode: 'home', carrier: 'livreur', courier_id: 'x' }), 'open'); assert.equal(k('printed'), 'deliver');
});
test('employee, parcel and appointment stay readable on the card', () => {
  const name = () => 'اسم', dt = () => '23/12 08:00';
  assert.match(extraLine(O(1, 'printed', 1, { promised_at: ago(5) }), now, name, dt).t, /متأخرة/); assert.match(extraLine(O(1, 'ready_pickup', 1, { printer_id: 'p' }), now, name, dt).t, /طبعها اسم، جاهزة للاستلام/);
  assert.equal(extraLine(O(1, 'shipped', 1, { carrier: 'Yalidine', ship_status_raw: 'Transfert' }), now, name, dt).t, 'Yalidine، Transfert'); assert.equal(extraLine(O(1, 'shipped', 1, { carrier: 'Yalidine', ship_attempts: 2 }), now, name, dt).tone, 'red');
  assert.equal(extraLine(O(1, 'printed', 1, { delivery_mode: 'home', carrier: 'livreur', courier_id: 'x' }), now, name, dt).t, 'عند الموزّع اسم'); assert.match(extraLine(O(1, 'shipped', 1, { carrier: 'Yalidine', ship_attempts: 2 }), now, name, dt).t, /^2 محاولات فاشلة/);
  assert.equal(extraLine(O(1, 'new', 1), now, name, dt), null);
});
test('liquid flows only forward and only for orders already on the board', () => {
  const first = flowed(null, [O(1, 'new', 1), O(2, 'printing', 1)]); assert.equal(first.pipes.size, 0);
  const next = flowed(first.after, [O(1, 'ready_to_print', 1), O(2, 'ready_to_print', 1), O(3, 'shipped', 1)]); assert.deepEqual([...next.pipes], [0, 1]);
  assert.equal(stageIndex('ready_pickup'), stageIndex('printed'));
});
test('levels, totals and words', () => {
  assert.equal(tankLevel(0, 8), 2); assert.equal(tankLevel(8, 8), 70); assert.ok(tankLevel(1, 8) >= 30);
  assert.deepEqual(sums([O(1, 'new', 1, { billed_meters: '0.25', print_amount: '1075', delivery_fee: '400' }), O(2, 'new', 1, { billed_meters: null, print_amount: null })]), { n: 2, m: .25, da: 1475 });
  assert.deepEqual([1, 2, 7, 21].map(ordersText), ['طلبية واحدة', 'طلبيتان', '7 طلبيات', '21 طلبية']); assert.equal(initial('شركة الأفق'), 'أ'); assert.equal(initial(''), '؟');
});
