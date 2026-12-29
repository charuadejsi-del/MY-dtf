import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SECTIONS, sectionsFor, sectionOf, sectionCount, liquidDrop, liveLine, pageLine, printLine, many, todoList, remember, lastPages, machineScale } from '../src/lib/machineNav.js';

const app = fs.readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8');
const NAV = [...app.matchAll(/\{ id: '(\w+)', icon: '(\w+)', t: '([^']+)', g: '\w+', roles: \[([^\]]*)\]/g)].map(m => ({ id: m[1], icon: m[2], t: m[3], roles: [...m[4].matchAll(/'(\w+)'/g)].map(x => x[1]) }));
const forRole = role => NAV.filter(n => n.roles.includes(role));
const plain = s => s.replace(/[\u2068\u2069]/g, '');

test('chaque compte retrouve toutes ses pages, une seule fois, et aucune autre', () => {
  assert.ok(NAV.length >= 28);
  for (const role of ['admin', 'manager', 'designer', 'counter', 'presser']) {
    const pages = sectionsFor(forRole(role)).flatMap(s => s.pages.map(p => p.id));
    assert.deepEqual([...pages].sort(), forRole(role).map(n => n.id).sort(), role);
    assert.ok(sectionsFor(forRole(role)).length <= 7, role);
  }
});
test('une page ajoutée plus tard au menu reste accessible', () => {
  const s = sectionsFor([{ id: 'dash' }, { id: 'nouvelle', t: 'جديدة', icon: 'bolt' }]);
  assert.deepEqual(s.map(x => x.id), ['home', 'sys']); assert.equal(s[1].pages[0].t, 'جديدة');
});
test('toutes les icônes existent et chaque page a la sienne dans sa section', () => {
  const icons = fs.readFileSync(new URL('../src/components/Icon.svelte', import.meta.url), 'utf8');
  for (const s of SECTIONS) { for (const i of [s.icon, ...s.pages.map(p => p[2])]) assert.match(icons, new RegExp(`\\b${i}: '`), i); }
});
test('le programme Windows et le poste d’impression gardent leur menu', () => {
  assert.match(app, /\{#if !stationDesktop\(\) && \$me\?\.role !== 'printer'\}\s*\{#if !\$tv\}<MachineNav/);
});
test('compteurs, niveau du liquide et liste d’attente', () => {
  const s = sectionsFor(forRole('admin')), counts = { confirmations: 3, orders: 1, objects: 2, chat: 0, box: 1 };
  assert.equal(sectionCount(s[1], counts), 6); assert.equal(sectionOf(s, 'stock'), 4); assert.equal(sectionOf(s, 'inconnue'), 0);
  assert.equal(liquidDrop(0, false), 30); assert.ok(liquidDrop(6, false) < liquidDrop(1, false)); assert.equal(liquidDrop(99, false), 9); assert.equal(liquidDrop(0, true), 1);
  assert.deepEqual(todoList(s, counts).map(x => [x.id, x.n]), [['confirmations', 3], ['orders', 1], ['objects', 2], ['box', 1]]);
  assert.deepEqual(todoList(sectionsFor(forRole('counter')), counts), []);
});
test('lignes vivantes : jamais de chiffre inventé, accord correct', () => {
  for (const s of SECTIONS) assert.equal(liveLine(s.id, {}), '');
  assert.equal(plain(printLine([{ code: 214, pct: 65.4 }])), 'MD 214 تُطبع، 65%'); assert.equal(plain(printLine([{ code: null, pct: 10 }, { code: 9, pct: null }])), 'MD 9 تُطبع');
  assert.equal(printLine([]), 'لا توجد طباعة الآن'); assert.equal(printLine([], 1), 'آلة متعطلة');
  assert.equal(liveLine('home', { open: false }), 'الورشة مغلقة الآن'); assert.equal(plain(liveLine('money', { film: 142.4 })), 'بقي 142 م من فيلم DTF');
  assert.equal(liveLine('ship', { pickup: 2 }), 'طلبيتان جاهزتان للاستلام'); assert.equal(plain(liveLine('ship', { pickup: 12 })), '12 طلبية جاهزة للاستلام');
  assert.equal(pageLine('machines', { jobs: [1, 2] }), 'آلتان تطبعان الآن'); assert.equal(pageLine('stock', {}), ''); assert.equal(plain(many(5, 'a', 'b', 'c', 'd')), '5 c');
});
test('dernières pages ouvertes', () => {
  const s = sectionsFor(forRole('admin')); let l = [];
  for (const p of ['orders', 'counter', 'stock', 'orders', 'retiree']) l = remember(l, p);
  assert.deepEqual(l, ['retiree', 'orders', 'stock', 'counter']);
  assert.deepEqual(lastPages(l, s, 'orders', 1, 3).map(x => x.id), ['stock', 'counter']); assert.deepEqual(lastPages(l, s, 'orders', 1, 1), []); assert.deepEqual(lastPages(l, s, 'orders', 1, -2), []);
});
test('la machine tient sur les petits et les grands écrans', () => {
  assert.equal(machineScale(900), 1); assert.ok(Math.abs(600 / machineScale(600) - 640) < 1e-9); assert.ok(Math.abs(1400 / machineScale(1400) - 1100) < 1e-9);
});
