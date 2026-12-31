import test from 'node:test'; import assert from 'node:assert/strict';
import { costParts, simulate, validCost, fromUnit, summarize } from '../src/lib/machineCost.js';
const c = { film: 200, powderG: 30, powderPriceKg: 3500, inkMl: 25, inkPriceL: 9000, other: 0 };
test('cost per meter', () => { const p = costParts(c); assert.equal(p.powder, 105); assert.equal(p.ink, 225); assert.equal(p.total, 530); });
test('simulate', () => { const s = simulate(c, 1400, 100); assert.equal(s.profitPerM, 870); assert.equal(Math.round(s.margin), 62); assert.equal(s.cost, 53000); assert.equal(s.powderKg, 3); assert.equal(s.inkL, 2.5); });
test('validation', () => { assert.ok(validCost(c)); assert.ok(!validCost({ ...c, film: '' })); assert.ok(!validCost({ ...c, film: -1 })); assert.ok(!validCost(fromUnit(null))); });
test('summarize', () => { const s = summarize([{ has_cost: true, revenue: 1000, order_meters: 2, cost: 400, profit: 600, meters_print: 2 }, { has_cost: false, revenue: 500, order_meters: 1, meters_print: 1 }]); assert.equal(s.profit, 600); assert.equal(s.revenue, 1500); assert.equal(s.missing, 1); });
