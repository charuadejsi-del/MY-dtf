import test from 'node:test';
import assert from 'node:assert/strict';
import { saleTotals, customers, finance, unitLabel, workshopAccount, dailySales, isLate, findSales, phoneKey, waPhone, unitCost, optionList, promisedIso, csv, isMachinePc, dayKey } from '../src/lib/authentic.js';
const line = (o={}) => ({product_id:'p1',title:'Boîte',sku:'BX',state:'confirmed',quantity:100,sale_total:5000,production_total:3000,...o});
const sale = (o={}) => ({code:'AUT-00001',client_name:'Leïla',client_phone:'0551 00 00 00',live_stage:'confirmed',created_at:'2026-12-01T10:00:00Z',confirmed_at:'2026-12-02T10:00:00Z',lines:[line()],payments:[],dtf:null,...o});
test('totaux : paiements annulés ignorés, perte affichée comme perte', () => {
  const t = saleTotals(sale({payments:[{amount:2000,voided:false},{amount:900,voided:true}]}));
  assert.deepEqual(t, {total:5000,paid:2000,due:3000,workshop:3000,margin:2000,pieces:100});
  assert.equal(saleTotals(sale({lines:[line({production_total:6000})]})).margin, -1000);
});
test('la facture réelle de l’atelier remplace l’estimation, sauf si elle est annulée', () => {
  assert.equal(saleTotals(sale({dtf:{status:'printing',total:3100,paid:0}})).workshop, 3100);
  assert.equal(saleTotals(sale({dtf:{status:'cancelled',total:3100,paid:0}})).workshop, 3000);
});
test('clients regroupés par téléphone, ventes non confirmées hors dette', () => {
  const c = customers([sale(), sale({client_phone:'+213551000000',created_at:'2026-12-05T10:00:00Z',client_name:'Leila B.'}), sale({live_stage:'received'}), sale({client_phone:'',client_name:'Sami'})]);
  assert.equal(c.length, 2); assert.equal(c[0].name, 'Leila B.'); assert.equal(c[0].sales.length, 3); assert.equal(c[0].due, 10000);
});
test('finances du mois en heure algérienne', () => {
  const f = finance([sale({payments:[{amount:1000,at:'2026-12-31T23:30:00Z'},{amount:500,at:'2026-12-10T10:00:00Z'}]}), sale({live_stage:'cancelled'}), sale({confirmed_at:'2026-11-30T23:30:00Z'})], '2026-12');
  assert.equal(f.count, 2); assert.equal(f.total, 10000); assert.equal(f.collected, 500); assert.equal(f.products[0].quantity, 200);
  assert.equal(dayKey('2026-11-30T23:30:00Z'), '2026-12-01');
});
test('compte atelier et courbe', () => {
  assert.deepEqual(workshopAccount([sale({dtf:{status:'delivered',total:3000,paid:1000}}), sale({dtf:{status:'cancelled',total:9,paid:0}}), sale()]), {orders:1,billed:3000,paid:1000,due:2000});
  const d = dailySales([sale()], 14, Date.parse('2026-12-10T12:00:00Z')); assert.equal(d.length, 14); assert.equal(d.at(-1).day, '2026-12-10'); assert.equal(d.find(x => x.day === '2026-12-02').total, 5000);
});
test('retard, recherche, téléphone', () => {
  const now = Date.parse('2026-12-10T00:00:00Z');
  assert.equal(isLate(sale({promised_at:'2026-12-09T00:00:00Z'}), now), true); assert.equal(isLate(sale({promised_at:'2026-12-09T00:00:00Z',live_stage:'ready'}), now), false); assert.equal(isLate(sale(), now), false);
  assert.equal(findSales([sale()], 'leila boite').length, 1); assert.equal(findSales([sale({dtf:{code:512}})], 'md512').length, 1); assert.equal(findSales([sale()], 'zzz').length, 0);
  assert.equal(phoneKey('00213 551 00 00 00'), '0551000000'); assert.equal(waPhone('0551000000'), '213551000000'); assert.equal(waPhone('12'), '');
});
test('coûts, options, dates et export', () => {
  assert.equal(unitCost({meters_per_unit:.2,box_cost:5,mounting_price:7,pressing_price:3}, 75), 30);
  assert.deepEqual(optionList('Rouge, Noir,, rouge ,Noir'), ['Rouge','Noir','rouge']);
  assert.equal(promisedIso('2026-12-24'), '2026-12-24T15:00:00.000Z'); assert.equal(promisedIso(''), null);
  assert.ok(csv([['=1+1', 12.5, 'a"b']]).endsWith('"\'=1+1";"12,5";"a""b"'));
});
test('AUTHENTIC masqué sur les postes reliés aux machines, et en cas de doute', () => {
  assert.equal(isMachinePc(false, false, null, false), false);
  assert.equal(isMachinePc(true, true, null, false), true);
  assert.equal(isMachinePc(true, false, {configured:true}, false), true);
  assert.equal(isMachinePc(true, false, {configured:false}, false), false);
  assert.equal(isMachinePc(true, false, null, true), true);
});
test('AUTHENTIC : accord des unités', () => {
  assert.equal(unitLabel(1,'pièce'),'pièce'); assert.equal(unitLabel(10,'pièce'),'pièces'); assert.equal(unitLabel(2,'rouleau 20 m'),'rouleaux 20 m'); assert.equal(unitLabel(5,'m²'),'m²'); assert.equal(unitLabel(3,'kg'),'kg');
});
