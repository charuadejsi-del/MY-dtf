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

import { waitKey, groupWaiting } from '../src/lib/parcel.js';
test('commandes en attente : une carte par client et adresse', () => {
  const w = (code, x = {}) => ({ order_id: 'o' + code, code, kind: 'waiting', client_code: 'C1', delivery_mode: 'home', ship_phone: '0560 75 92 59', ship_wilaya: 'Alger', ship_commune: 'Kouba', ship_address: 'Vieux  Kouba', ...x });
  const rows = [w(112), { order_id: 'p', code: 5, kind: 'box' }, w(110, { ship_address: 'vieux kouba' }), w(111, { ship_phone: '+213560759259' }), w(120, { ship_address: 'Bab Ezzouar' }), w(130, { client_code: 'C2' }), w(140, { creation_pending: true }), w(115, { delivery_mode: 'stopdesk', center_name: 'Agence A' }), w(116, { delivery_mode: 'stopdesk', center_name: 'agence a', ship_address: 'x' })];
  const g = groupWaiting(rows);
  assert.deepEqual(g.map(o => o.code), [112, 5, 120, 130, 140, 115]);
  assert.deepEqual(g[0].wait_codes, [110, 111, 112]); assert.equal(g[1].wait_codes, undefined); assert.deepEqual(g[2].wait_codes, [120]); assert.equal(g[4].wait_codes, undefined); assert.deepEqual(g[5].wait_codes, [115, 116]);
  assert.equal(waitKey(w(1)), waitKey(w(2, { ship_address: ' VIEUX kouba ' })));
  assert.deepEqual(groupWaiting([]), []);
});
