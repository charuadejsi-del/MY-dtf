import test from 'node:test'; import assert from 'node:assert/strict';
import { stageOf, counts, firstStage, route, variantsFor, autoPick, stockLines, money, waNumber, dayIn } from '../src/lib/objectBoard.js';
const cat = [{ name: 'MUG', active: true, variants: [{ id: 'w', label: '250 ml', color: 'أبيض', stock: 50 }, { id: 'b', label: '250 ml', color: 'أسود', stock: 50 }] }, { name: 'totbag', active: true, variants: [{ id: 't1', label: '30 × 30', color: 'أبيض', stock: 9 }, { id: 't2', label: '40 × 40', color: 'أبيض', stock: 9 }, { id: 'old', label: 'x', color: 'أبيض', stock: 9, active: false }] }];
test('les étapes suivent la commande réelle', () => {
  const rows = [{ state: 'waiting' }, { state: 'confirmed', status: 'in_design' }, { state: 'confirmed', status: 'printing' }, { state: 'confirmed', status: 'printed' }, { state: 'confirmed', status: 'shipped' }];
  assert.deepEqual(rows.map(stageOf), [0, 1, 2, 3, 4]); assert.deepEqual(counts(rows), [1, 1, 1, 1, 1]); assert.equal(firstStage([rows[3]]), 3); assert.equal(firstStage([]), 0);
});
test('fichier prêt vers l’impression, sinon vers le designer', () => { assert.match(route({ state: 'waiting', ready: true }).t, /الطباعة/); assert.match(route({ state: 'waiting', ready: false }).t, /المصمم/); assert.equal(route({ state: 'confirmed', status: 'printed', press_done: 3, press_total: 9 }).t, 'رُكّبت 3 من 9'); });
test('le stock ne se choisit seul que sans doute possible', () => {
  const mug = { product: 'mug', color_name: 'أبيض', sizes: [{ size: '', qty: 30 }] }, list = variantsFor(mug, cat); assert.equal(list[0].id, 'w'); assert.ok(!list.some(v => v.id === 'old'));
  assert.equal(autoPick(mug, mug.sizes[0], list), 'w'); assert.equal(autoPick(mug, { size: '', qty: 60 }, list), ''); const tote = { product: 'tote', color_name: 'أبيض', sizes: [] }; assert.equal(autoPick(tote, { size: '', qty: 1 }, variantsFor(tote, cat)), '');
  assert.deepEqual(stockLines(mug, ['w'], list), [{ ok: true, t: 'متوفر 50، يبقى 20 بعد الطلبية' }]); assert.deepEqual(stockLines({ sizes: [{ qty: 30 }, { qty: 30 }] }, ['w', 'w'], list).map(x => x.ok), [false, false]); assert.equal(stockLines(mug, [''], list)[0].ok, false);
});
test('prix, téléphone et date', () => { assert.equal(money('1800,50'), 1800.5); assert.ok(Number.isNaN(money('')) && Number.isNaN(money('-3')) && Number.isNaN(money('1.234'))); assert.equal(waNumber('0551 51 03 39'), '213551510339'); assert.equal(waNumber('+213551510339'), '213551510339'); assert.equal(dayIn(3, new Date(2026, 11, 30)), '2027-01-02'); });
