'use strict';
// PrinterManager (3ᵉ machine) : fichiers réels de l'atelier (Joblist.xml, PrintHistroy) relevés le 05/12/2026.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseJoblist, parseHistory, parseState, PrinterManagerSource } = require('../collector/printermanager');
const FX = path.join(__dirname, 'fixtures', 'printermanager');

test('Joblist.xml réel : nom, heure et longueur du fichier (test 1,00 m ; dalil a 1,96 m)', () => {
  const jobs = parseJoblist(fs.readFileSync(path.join(FX, 'Joblist.xml'), 'utf8'));
  assert.equal(jobs.length, 2);
  assert.equal(jobs[0].name, 'TEST DTF TEXTILE 2025 RAOUF+9.prt');
  assert.equal(jobs[0].plannedM, 1);
  assert.equal(jobs[1].name, 'dalil a.prt');
  assert.equal(jobs[1].plannedM, 1.956);
  assert.equal(jobs[1].file, 'D:\\DTF PRT\\02 12 2026\\dalil a.prt');
  assert.equal(jobs[1].id, new Date('2026-12-02T10:46:22.9334787+01:00').toISOString());
});

test('historique réel : mètres imprimés et durée (impression partielle de 0,047 m en 86 s)', () => {
  const h = parseHistory(fs.readFileSync(path.join(FX, 'history-test.xml'), 'utf8'));
  assert.equal(h.name, 'TEST DTF TEXTILE 2025 RAOUF+9.prt');
  assert.equal(h.printedM, 0.047);
  assert.equal(h.plannedM, 1);
  assert.equal(h.seconds, 86);
});

test('journal : dernier état affiché', () => {
  assert.deepEqual(parseState('x labelState.Text is Ready\r\ny labelState.Text is Moving\r\n'), { label: 'Moving', activity: 'idle', connection: 'connected' });
  assert.equal(parseState('labelState.Text is Printing').activity, 'printing');
  assert.equal(parseState('labelState.Text is Pause').activity, 'paused');
  assert.equal(parseState('rien').activity, 'unknown');
});

test('lecture complète : travail en cours, puis fin rapportée par un nouveau fichier d\'historique (sans doublon)', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-'));
  const now = new Date(); const pad = x => String(x).padStart(2, '0');
  const y = now.getFullYear(), m = pad(now.getMonth() + 1), dd = pad(now.getDate());
  fs.mkdirSync(path.join(d, 'Log'));
  fs.writeFileSync(path.join(d, 'Log', `log_${y}-${m}-${dd}.txt`), '[x] labelState.Text is Ready\n[x] labelState.Text is Printing\n');
  fs.copyFileSync(path.join(FX, 'Joblist.xml'), path.join(d, 'Joblist.xml'));
  const hist = path.join(d, 'PrintHistroy', String(y), `${y}${m}`, `${y}${m}${dd}`); fs.mkdirSync(hist, { recursive: true });
  fs.writeFileSync(path.join(hist, 'ancien.xml'), fs.readFileSync(path.join(FX, 'history-test.xml')));
  const store = {};
  const src = new PrinterManagerSource({ printer: { key: 'PX-KN', name: 'K' }, pm: { folder: d } }, store);
  const a = await src.read();
  assert.equal(a.ok, true);
  assert.equal(a.printers[0].activity, 'printing');
  assert.equal(a.printers[0].job.name, 'dalil a.prt');
  assert.equal(a.ended.length, 0, 'l\'historique déjà présent au démarrage n\'est pas renvoyé');
  fs.writeFileSync(path.join(hist, 'nouveau.xml'), fs.readFileSync(path.join(FX, 'history-test.xml')));
  const b = await src.read();
  assert.equal(b.ended.length, 1);
  assert.equal(b.ended[0].reportedM, 0.047);
  assert.equal(b.ended[0].outcome, 'unknown');   // partiel : à vérifier, jamais « completed » inventé
  const c = await src.read();
  assert.equal(c.ended.length, 0, 'aucun doublon');
});
