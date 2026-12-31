import test from 'node:test';
import assert from 'node:assert/strict';
import { isOverrun, overrunView, OVERRUN_MIN } from '../src/lib/overrun.js';

test('écart inférieur ou égal à 0,05 m : pas de fenêtre', () => {
  assert.equal(OVERRUN_MIN, 0.05);
  assert.equal(isOverrun(1, 1), false);
  assert.equal(isOverrun(1, 1.05), false);
  assert.equal(isOverrun(1, 0.5), false);
});

test('imprimé plus que commandé : fenêtre', () => {
  assert.equal(isOverrun(1, 2.5), true);
  assert.equal(isOverrun('0.08', '0.14'), true);
  assert.equal(isOverrun(0, 2), false);
  assert.equal(isOverrun(null, 2), false);
});

test('la vue ne contient aucun prix', () => {
  const v = overrunView({ order_id: 'x', code: 154, machine: 'KJ DTF 2 NOIR', order_m: '1', printed_m: '2.5', print_amount: 1750, price_per_meter: 700 });
  assert.deepEqual(Object.keys(v).sort(), ['code', 'diffTxt', 'machine', 'orderTxt', 'order_id', 'printedTxt']);
  assert.match(v.diffTxt, /1\.50/);
  assert.match(v.printedTxt, /2\.50/);
  assert.doesNotMatch(JSON.stringify(v), /1750|700|دج/);
});
