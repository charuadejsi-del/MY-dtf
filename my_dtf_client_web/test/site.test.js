import test from 'node:test';
import assert from 'node:assert/strict';
import { nest } from '../src/lib/nest.js';
import { nestBest } from '../src/lib/nestBest.js';
import { quote } from '../src/lib/pricing.js';
import { shortName, filmWidth } from '../src/lib/serviceName.js';

test('largeur du film lue dans le nom du service, comme dans l’application', () => {
  assert.equal(filmWidth({ name: 'AUTOCOLANT 48 cm' }, 58), 48); assert.equal(filmWidth({ name: 'DTF TEXTILE 58cm' }, 58), 58);
  assert.equal(filmWidth({ name: 'DTF' }, 58), 58); assert.equal(filmWidth({ name: 'X 90cm' }, 58), 58); assert.equal(filmWidth(null, null), 58);
});
test('noms courts des services', () => {
  assert.deepEqual(['DTF TEXTILE 58cm', 'UV DTF 58cm', 'UV DTF TPU 58cm', 'AUTOCOLANT 48 cm', 'SUBLIMATION 58cm', 'Vinyle'].map(name => shortName({ name })), ['DTF', 'UV DTF', 'UV TPU', 'Autocollant', 'Sublimation', 'Vinyle']);
});
test('le rangement ne coûte jamais plus cher qu’avant et reste exact', () => {
  let seed = 7; const rnd = n => (seed = (seed * 16807) % 2147483647) % n;
  for (let t = 0; t < 60; t++) {
    const items = Array.from({ length: 1 + rnd(4) }, (_, i) => ({ id: 'i' + i, width_cm: 3 + rnd(50), height_cm: 3 + rnd(70), quantity: 1 + rnd(5) })), old = nest(items, 58, .4, true), now = nestBest(items, 58, .4, true, t % 2 === 0);
    if (old.error) { assert.equal(now.error, old.error); continue; }
    assert.ok(now.length <= old.length + 1e-9); assert.equal(now.placements.length, items.reduce((s, i) => s + i.quantity, 0));
    for (const p of now.placements) { const it = items.find(i => i.id === p.id); const [w, h] = p.rot ? [p.h, p.w] : [p.w, p.h]; assert.ok(Math.abs(w - it.width_cm) < 1e-6 && Math.abs(h - it.height_cm) < 1e-6); assert.ok(p.x >= -1e-9 && p.x + p.w <= 58 + 1e-6 && p.y + p.h <= now.length + .06); }
  }
});

test('un service sans minimum de commande garde un prix juste', () => {
  assert.equal(quote(72, { price_per_meter: 1000, price_tiers: [], min_order_amount: undefined }).amount, 720);
  assert.equal(quote(5, { price_per_meter: 4600, price_tiers: [], min_order_amount: '500.0' }).amount, 500);
});
