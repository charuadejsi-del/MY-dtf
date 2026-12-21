'use strict';
// PrinterManager (3ᵉ machine) : fichiers réels de l'atelier (Joblist.xml, PrintHistroy) relevés le 05/12/2026.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseJoblist, parseHistory, parseState, applyLog, PrinterManagerSource } = require('../collector/printermanager');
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

test('journal réel : dalil a lancé à 15:21:23, annulé à 6,43 % (Aborting puis Job_End à 15:22:34)', () => {
  const S = applyLog({}, fs.readFileSync(path.join(FX, 'log-dalil-annule.txt'), 'latin1'));
  assert.equal(S.job.file, 'D:\\DTF PRT\\02 12 2026\\dalil a.prt');
  assert.equal(S.job.begin, Date.parse('2026-12-05T15:21:23.225'));
  assert.equal(S.job.endAt, Date.parse('2026-12-05T15:22:34.331'));
  assert.equal(S.job.aborted, true);
  assert.equal(S.job.pct, 6.433357);
});

test('historique réel écrit à la fin : 0,126 m imprimés en 71 s = 6,43 % de 1,956 m', () => {
  const h = parseHistory(fs.readFileSync(path.join(FX, 'history-dalil-annule.xml'), 'utf8'));
  assert.equal(h.name, 'dalil a.prt'); assert.equal(h.printedM, 0.126); assert.equal(h.plannedM, 1.956); assert.equal(h.seconds, 71);
  assert.equal(h.startedAt, Date.parse('2026-12-05T15:22:34.3316327+01:00'));
});

test('lecture complète : en direct (nom, %, mètres), fin en attente de l\'historique, puis un seul passage « annulé »', async () => {
  const { Tracker } = require('../collector/tracker');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-'));
  const now = new Date(); const pad = x => String(x).padStart(2, '0');
  const y = now.getFullYear(), m = pad(now.getMonth() + 1), dd = pad(now.getDate());
  fs.mkdirSync(path.join(d, 'Log'));
  const logF = path.join(d, 'Log', `log_${y}-${m}-${dd}.txt`);
  // Journal réel décalé dans le temps : la fin (Job_End 15:22:34.331) tombe « maintenant ».
  const delta = Date.now() - Date.parse('2026-12-05T15:22:34.331');
  const loc = t => { const x = new Date(t); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())} ${pad(x.getHours())}:${pad(x.getMinutes())}:${pad(x.getSeconds())}.${String(x.getMilliseconds()).padStart(3, '0')}`; };
  const shift = l => l.replace(/^\[(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d\.\d+)\]/, (_, dd0, tt) => `[${loc(Date.parse(`${dd0}T${tt}`) + delta)}]`);
  const lines = fs.readFileSync(path.join(FX, 'log-dalil-annule.txt'), 'latin1').split('\n').map(shift);
  const cut = lines.findIndex(l => /Percentage is 6\.103494/.test(l));
  fs.writeFileSync(logF, lines.slice(0, cut + 1).join('\n') + '\n');
  fs.copyFileSync(path.join(FX, 'Joblist.xml'), path.join(d, 'Joblist.xml'));
  const hist = path.join(d, 'PrintHistroy', String(y), `${y}${m}`, `${y}${m}${dd}`); fs.mkdirSync(hist, { recursive: true });
  fs.writeFileSync(path.join(hist, 'ancien.xml'), fs.readFileSync(path.join(FX, 'history-test.xml')));
  const store = {}; const tr = new Tracker({}, { collector: 'pc' });
  const src = new PrinterManagerSource({ printer: { key: 'PX-KN', name: 'K' }, pm: { folder: d } }, store);
  const a = await src.read(); tr.ingest(a);
  assert.equal(a.ok, true);
  assert.equal(a.printers[0].activity, 'printing');
  assert.equal(a.printers[0].job.name, 'dalil a.prt');
  assert.equal(a.printers[0].job.plannedM, 1.956);
  assert.ok(a.printers[0].job.progress > 6 && a.printers[0].job.printedM > 0.11);
  assert.equal(a.ended.length, 0, 'l\'historique déjà présent au démarrage n\'est pas renvoyé');
  fs.appendFileSync(logF, lines.slice(cut + 1).join('\n') + '\n');           // annulation + Job_End
  const b = await src.read(); tr.ingest(b);
  assert.equal(b.printers[0].activity, 'printing', 'fin en attente de l\'historique : le passage reste ouvert');
  assert.equal(b.printers[0].diagnostic, 'finish_pending');
  const endIso = new Date(Date.parse('2026-12-05T15:22:34.331') + delta).toISOString();   // heure de fin du journal (fuseau du PC)
  fs.writeFileSync(path.join(hist, '20261205032234.xml'), fs.readFileSync(path.join(FX, 'history-dalil-annule.xml'), 'utf8').replace('2026-12-05T15:22:34.3316327+01:00', endIso));
  const c = await src.read(); const r = tr.ingest(c);
  assert.equal(c.ended.length, 1);
  assert.equal(r.newRuns.length, 1);
  assert.equal(r.newRuns[0].job_name, 'dalil a.prt');
  assert.equal(r.newRuns[0].reported_m, 0.126);
  assert.equal(r.newRuns[0].outcome, 'cancelled');
  assert.equal(r.newRuns[0].started_at, new Date(Date.parse('2026-12-05T15:21:23.225') + delta).toISOString());
  const e = await src.read(); const r2 = tr.ingest(e);
  assert.equal(r2.newRuns.length, 0, 'aucun doublon');
  assert.notEqual(e.printers[0].activity, 'printing');
});

test('PrintExp : même fichier relancé sans arrêt (97,16 % → 1,81 %) = 1ʳᵉ terminée + 2ᵉ qui repart de 0 (cas du 06/12/2026)', () => {
  const { interpretPrintExp } = require('../collector/sources');
  const { Tracker } = require('../collector/tracker');
  const els = (pct, len, busy = true) => [
    { id: '1091', name: pct.toFixed(2) + '%', enabled: true }, { id: '1096', name: len.toFixed(2) + ' m', enabled: true },
    { id: '1095', name: '0.58 m X 2.39 m', enabled: true }, { id: '1094', name: '0/1', enabled: true },
    { id: '1280', name: 'AFRICA GC NEW X2.prt', enabled: true }, { id: '31028', name: 'Printing', enabled: true },
    { id: '11027', name: 'Pause', enabled: busy }, { id: '11028', name: 'Cancel', enabled: busy }];
  const mem = {}, tr = new Tracker({}, { collector: 'pc' }), P = { key: 'PX-DEBIEB-UV', name: 'K' };
  let t = Date.parse('2026-12-06T03:29:00'); const runs = [];
  const step = (pct, len, busy) => { t += 30000; const s = interpretPrintExp(els(pct, len, busy), P, mem, t); runs.push(...tr.ingest(s).newRuns); return s; };
  step(91.48, 2.19); step(94.23, 2.25); step(97.16, 2.32);
  step(1.81, 2.39);                           // 1ʳᵉ lecture basse : à confirmer
  assert.equal(runs.length, 0);
  const b = step(4.73, 2.39);                 // confirmée ; la case longueur garde encore 2,39 m du travail précédent
  assert.equal(runs.length, 1);
  assert.equal(runs[0].outcome, 'completed');
  assert.equal(runs[0].reported_m, 2.39);
  assert.equal(b.printers[0].job.printedM, 0.11, '2ᵉ impression : mètres d\'après l\'avancement, pas 2,39 m');
  const c = step(7.66, 2.39);
  assert.equal(c.printers[0].job.printedM, 0.18);
  assert.equal(runs.length, 1, 'pas de doublon');
});
