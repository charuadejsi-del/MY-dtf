import test from 'node:test';
import assert from 'node:assert/strict';
import { chosenOrders, parcelTotals, waitingOrders, hideParcelMembers, groupByTracking } from '../src/lib/parcel.js';
const data = { lead: 'c', orders: [{ id: 'c', code: 3, amount: 850, blocker: null }, { id: 'a', code: 1, amount: 800, blocker: null }, { id: 'b', code: 2, amount: 5890, blocker: null }, { id: 'd', code: 4, amount: 10385, blocker: 'لم تكتمل الطباعة' }] };
test('la commande principale est toujours en tête et les non prêtes ne partent jamais', () => {
  assert.deepEqual(chosenOrders(data, { a: true, b: true, d: true }).map(x => x.id), ['c', 'a', 'b']);
  assert.deepEqual(chosenOrders(data, {}).map(x => x.id), ['c']); assert.deepEqual(waitingOrders(data).map(x => x.id), ['d']);
});
test('contre remboursement et crédit', () => {
  assert.deepEqual(parcelTotals(data, { a: true, b: true }, false), { count: 3, goods: 7540, collect: 7540, debt: 0 });
  assert.deepEqual(parcelTotals(data, { a: true, b: true }, true), { count: 3, goods: 7540, collect: 0, debt: 7540 });
});
test('un colis = une ligne, sauf si la principale appartient à un autre poste', () => {
  const m = (id, lead) => ({ order_id: id, kind: 'carrier', parcel_lead: lead });
  assert.deepEqual(hideParcelMembers([m('a', 'a'), m('b', 'a'), m('x', null)]).map(o => o.order_id), ['a', 'x']);
  assert.deepEqual(hideParcelMembers([m('b', 'a')]).map(o => o.order_id), ['b']);
});
test('bordereaux regroupés par numéro de suivi', () => {
  const g = groupByTracking([{ id: 1, code: 112, tracking_number: 'T', ship_cod: '850' }, { id: 2, code: 110, tracking_number: 'T', ship_cod: 800 }, { id: 3, code: 9, tracking_number: 'U', ship_cod: 5 }]);
  assert.deepEqual(g.map(x => [x.codes, x.ship_cod]), [[[110, 112], 1650], [[9], 5]]);
});
