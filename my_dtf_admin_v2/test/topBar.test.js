import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MAX_PINS, SECTIONS, sectionsFor, pagesOf, liveLine, printLine, many, todoList, cleanPins, togglePin, barTabs, pageMatches, tabWidth } from '../src/lib/topBar.js';

const app = fs.readFileSync(new URL('../src/App.svelte', import.meta.url), 'utf8');
const NAV = [...app.matchAll(/\{ id: '(\w+)', icon: '(\w+)', t: '([^']+)', g: '\w+', roles: \[([^\]]*)\]/g)].map(m => ({ id: m[1], icon: m[2], t: m[3], roles: [...m[4].matchAll(/'(\w+)'/g)].map(x => x[1]) }));
const forRole = role => NAV.filter(n => n.roles.includes(role)), S = role => sectionsFor(forRole(role));
const plain = s => s.replace(/[\u2068\u2069]/g, '');

test('chaque compte retrouve toutes ses pages, une seule fois, et aucune autre', () => {
  assert.ok(NAV.length >= 28);
  for (const role of ['admin', 'manager', 'designer', 'counter', 'presser']) assert.deepEqual(pagesOf(S(role)).map(p => p.id).sort(), forRole(role).map(n => n.id).sort(), role);
});
test('une page ajoutée plus tard au menu reste accessible', () => {
  const s = sectionsFor([{ id: 'dash' }, { id: 'nouvelle', t: 'جديدة', icon: 'bolt' }]);
  assert.deepEqual(s.map(x => x.id), ['home', 'sys']); assert.equal(s[1].pages[0].short, 'جديدة');
});
test('toutes les icônes et les photos existent', () => {
  const icons = fs.readFileSync(new URL('../src/components/Icon.svelte', import.meta.url), 'utf8');
  for (const s of SECTIONS) { assert.ok(fs.existsSync(new URL(`../src/assets/nav/${s.id}.webp`, import.meta.url)), s.id); for (const p of s.pages) assert.match(icons, new RegExp(`\\b${p[2]}: '`), p[2]); }
});
test('le programme Windows et le poste d’impression gardent leur menu', () => {
  assert.match(app, /\$: webBar = !stationDesktop\(\) && !!\$me && \$me\.role !== 'printer';/);
  assert.match(app, /\{#if webBar\}\s*\{#if !\$tv\}<TopBar[^]*?\{:else\}<aside class="side"/);
});
test('liste d’attente : seulement les pages permises', () => {
  const counts = { confirmations: 3, orders: 1, objects: 2, chat: 0, box: 1 };
  assert.deepEqual(todoList(S('admin'), counts).map(x => [x.id, x.n]), [['confirmations', 3], ['orders', 1], ['objects', 2], ['box', 1]]);
  assert.deepEqual(todoList(S('counter'), counts), []);
});
test('lignes vivantes : jamais de chiffre inventé, accord correct', () => {
  for (const s of SECTIONS) assert.equal(liveLine(s.id, {}), '');
  assert.equal(plain(printLine([{ code: 214, pct: 65.4 }])), 'MD 214 تُطبع، 65%'); assert.equal(plain(printLine([{ code: null, pct: 10 }, { code: 9, pct: null }])), 'MD 9 تُطبع');
  assert.equal(printLine([]), 'لا توجد طباعة الآن'); assert.equal(printLine([], 1), 'آلة متعطلة');
  assert.equal(liveLine('home', { open: false }), 'الورشة مغلقة الآن'); assert.equal(plain(liveLine('money', { film: 142.4 })), 'بقي 142 م من فيلم DTF');
  assert.equal(liveLine('ship', { pickup: 2 }), 'طلبيتان جاهزتان للاستلام'); assert.equal(plain(liveLine('ship', { pickup: 12 })), '12 طلبية جاهزة للاستلام'); assert.equal(plain(many(5, 'a', 'b', 'c', 'd')), '5 c');
});
test('pages épinglées : par défaut selon le rôle, choix abîmé ignoré, six au plus, jamais vide', () => {
  const s = S('admin');
  assert.deepEqual(cleanPins(null, s), ['dash', 'orders', 'confirmations', 'counter', 'machines', 'chat']);
  for (const role of ['manager', 'designer', 'counter', 'presser']) { const pins = cleanPins(undefined, S(role)); assert.ok(pins.length >= 1 && pins.every(id => forRole(role).some(n => n.id === id)), role); }
  assert.deepEqual(cleanPins(['stock', 'stock', 'inconnue', 'costs'], s), ['stock', 'costs']); assert.equal(cleanPins('casse', s).length, 6); assert.equal(cleanPins(pagesOf(s).map(p => p.id), s).length, MAX_PINS);
  const full = cleanPins(null, s); assert.equal(togglePin(full, 'stock'), full); assert.deepEqual(togglePin(['dash'], 'dash'), ['dash']); assert.deepEqual(togglePin(['dash', 'chat'], 'dash'), ['chat']); assert.deepEqual(togglePin(['dash'], 'stock'), ['dash', 'stock']);
});
test('la page ouverte est toujours dans la barre', () => {
  const s = S('admin'); assert.deepEqual(barTabs(['dash', 'chat'], 'chat', s).map(t => t.id), ['dash', 'chat']); assert.deepEqual(barTabs(['dash', 'chat'], 'stock', s).map(t => t.id), ['dash', 'chat', 'stock']); assert.deepEqual(barTabs(['dash'], 'inconnue', s).map(t => t.id), ['dash']);
});
test('recherche de page tolérante', () => {
  const all = pagesOf(S('admin')), hit = t => all.filter(p => pageMatches(p, t)).map(p => p.id);
  assert.deepEqual(hit('مخ'), ['stock']); assert.deepEqual(hit('الات'), ['machines']); assert.deepEqual(hit('المكافات'), ['rewards']); assert.ok(hit('الارباح').includes('costs')); assert.deepEqual(hit('zzz'), []); assert.equal(hit('').length, all.length);
});
test('la barre tient entre ses deux blocs, du petit portable au grand écran', () => {
  for (const w of [1024, 1100, 1180, 1280, 1366, 1440, 1920, 2560]) for (const n of [1, 6, 7]) { const t = tabWidth(w, n); assert.ok(t >= 58 && t <= 98); assert.ok(10 + n * t + (w >= 1400 ? 345 : 236) + (w >= 1180 ? 224 : 116) + 72 <= w, `${w}/${n}`); }
});
