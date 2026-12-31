import { test } from 'node:test'; import assert from 'node:assert/strict';
import { planOf, winName, writeWeb, dayFolder, sheetRows, wrap } from '../src/lib/orderPlan.js';
const o = { code: 211, client_name: 'مقهى الياسمين', client_phone: '0550000000', product_name: 'هودي', color_name: 'أخضر', service_id: 'dtf', quantity: 27, sizes: [{ size: 'M', qty: 20 }, { size: 'L', qty: 7 }], places: [], supply: 'customer', delivery_mode: 'home', ship_wilaya: 'Alger', ship_commune: 'Draria', note: 'x', created_at: '2026-12-28T03:56:00Z', amount: 7777,
  mockups: ['u/m1.jpg', 'u/m2.jpg'], files: [{ path: 'u/p1.png', name: 'design.png', size: 9, side: 'الأمام', w: 11.96, h: 11.96 }, { path: 'u/p2.png', name: 'design.png', size: 8, side: 'الخلف', w: 38.64, h: 38.64 }], originals: [{ key: 'a', name: 'logo.pdf', size: 4 }, { key: 'b', name: 'LOGO.pdf', size: 4 }, { key: 'c', name: 'x.ai', size: 4, gone: true }] };
test('le dossier contient maquette, impression et originaux, chaque nom une seule fois', () => {
  const p = planOf(o), n = p.map(f => f.name); assert.deepEqual(p.map(f => f.kind), ['mockup', 'mockup', 'print', 'print', 'original', 'original']); assert.equal(new Set(n.map(x => x.toLowerCase())).size, 6);
  assert.equal(n[0], 'MD211 الماكيت الأمام.jpg'); assert.ok(n[2].startsWith('MD211 - ') && n[2].includes('الأمام') && n[2].endsWith('X27.png')); assert.deepEqual(n.slice(4), ['MD211 logo.pdf', 'MD211 LOGO - 2.pdf']);
});
test('détails exacts, tailles et centimètres, sans prix', () => {
  const r = Object.fromEntries(sheetRows(o, 'DTF')); assert.equal(r['المقاسات'], 'M: 20 / L: 7'); assert.equal(r['التصميم، الخلف'], 'عرض 38.64 سم، ارتفاع 38.64 سم'); assert.equal(r['المنتج من'], 'الزبون يحضره'); assert.match(r['الاستلام'], /Draria/); assert.ok(!JSON.stringify(r).includes('7777')); assert.ok(!('موعد التسليم' in r));
  assert.deepEqual(wrap(t => t.length, 'aa bb\ncccccc', 5), ['aa bb', 'ccccc', 'c']);
});
test('noms Windows et jour algérien', () => { assert.equal(winName('a/b:c?.pdf'), 'a b c.pdf'); assert.equal(winName('CON.png'), '_CON.png'); assert.equal(winName('مقهى. '), 'مقهى'); assert.equal(dayFolder(new Date('2026-12-27T23:30:00Z')), '28-12-26'); });
test('navigateur : fichier coupé retiré, fichier complet gardé', async () => {
  const m = new Map(), dir = { getFileHandle: async (n, q) => { if (!m.has(n)) { if (!q?.create) throw Error('NotFound'); m.set(n, new Uint8Array()); } return { getFile: async () => ({ size: m.get(n).length }), createWritable: async () => { const b = []; return new WritableStream({ write: c => { b.push(...c); }, close: () => { m.set(n, Uint8Array.from(b)); } }); } }; }, removeEntry: async n => { m.delete(n); } };
  const old = globalThis.fetch; globalThis.fetch = async (u, q) => { assert.equal(q.headers.Authorization, 'Bearer T'); return new Response('abc'); };
  try { await assert.rejects(writeWeb(dir, { name: 'x.pdf', key: 'k', url: 'u', size: 9 }, 'T'), /incomplete/); assert.equal(m.size, 0); assert.equal((await writeWeb(dir, { name: 'x.pdf', key: 'k', url: 'u', size: 3 }, 'T')).size, 3); globalThis.fetch = () => assert.fail('déjà là'); assert.equal((await writeWeb(dir, { name: 'x.pdf', key: 'k', url: 'u', size: 3 }, 'T')).name, 'x.pdf'); } finally { globalThis.fetch = old; }
});
