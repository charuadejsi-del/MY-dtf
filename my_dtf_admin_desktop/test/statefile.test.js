const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { readState, writeState } = require('../collector/statefile');
const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mydtf-state-'));
const good = { tracker: { pending: [], emitted: ['r1'], runs: {} }, source: { px: {} } };

test('état absent ⇒ départ à vide sans avertissement', () => {
  const f = path.join(dir(), 'printexp-state.json');
  assert.deepEqual(readState(f), { st: {}, warn: null });
});
test('écriture puis lecture ⇒ même contenu, aucun .tmp restant', () => {
  const d = dir(), f = path.join(d, 'printexp-state.json');
  writeState(f, good); assert.deepEqual(readState(f).st, good);
  assert.equal(fs.existsSync(f + '.tmp'), false);
});
test('fichier rempli de zéros (redémarrage Windows) ⇒ copie .bak restaurée, fichier abîmé mis de côté', () => {
  const d = dir(), f = path.join(d, 'printexp-state.json');
  writeState(f, good, 0); writeState(f, good, 120000);   // la 2ᵉ écriture crée la copie .bak
  assert.ok(fs.existsSync(f + '.bak'));
  fs.writeFileSync(f, Buffer.alloc(64));
  const r = readState(f, 1797082977234);
  assert.deepEqual(r.st, good); assert.match(r.warn, /استُرجعت/);
  assert.ok(fs.readdirSync(d).some(n => n.includes('.corrupt-')));
});
test('fichier vide sans copie ⇒ départ à vide avec avertissement, jamais de blocage', () => {
  const d = dir(), f = path.join(d, 'printexp-state.json');
  fs.writeFileSync(f, '');
  const r = readState(f);
  assert.deepEqual(r.st, {}); assert.match(r.warn, /بدأت القراءة من جديد/);
  assert.equal(fs.existsSync(f), false);
});
test('coupure entre les deux renommages (principal absent, .bak présent) ⇒ .bak utilisé', () => {
  const d = dir(), f = path.join(d, 'printexp-state.json');
  fs.writeFileSync(f + '.bak', JSON.stringify(good));
  assert.deepEqual(readState(f), { st: good, warn: null });
});
