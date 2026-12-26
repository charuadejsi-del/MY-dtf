'use strict';
// Tests du collecteur avec des lectures SIMULÉES (format de journal inventé pour les tests uniquement :
// le vrai format PrintExp sera relevé sur le PC de l'atelier). Lancement : node --test test/
const test = require('node:test');
const assert = require('node:assert/strict');
const { Tracker } = require('../collector/tracker');
const { applyLine, emptyModel, interpretUia } = require('../collector/sources');

const P = { key: 'AUDLEY-1', name: 'Audley' };
const T0 = Date.parse('2026-11-28T09:00:00Z');
const snap = (s, at, extra = {}) => ({ at: T0 + at * 1000, ok: true, source: 'test', printers: [{ key: P.key, name: P.name, ...s }], ended: [], ...extra });
const job = (m, o = {}) => ({ name: 'logo.png', startedAt: T0, printedM: m, ...o });

test('imprimante connectée au repos : aucun passage, état « idle »', () => {
  const t = new Tracker();
  const { live, newRuns } = t.ingest(snap({ connection: 'connected', activity: 'idle', job: null }, 0));
  assert.equal(newRuns.length, 0);
  assert.equal(live[0].connection, 'connected'); assert.equal(live[0].activity, 'idle');
});

test('imprimante déconnectée pendant un passage : le passage reste ouvert puis reprend', () => {
  const t = new Tracker();
  t.ingest(snap({ connection: 'connected', activity: 'printing', job: job(1.2) }, 0));
  const r = t.ingest(snap({ connection: 'disconnected', activity: 'unknown', job: null }, 5));
  assert.equal(r.live[0].connection, 'disconnected'); assert.equal(r.newRuns.length, 0);
  t.ingest(snap({ connection: 'connected', activity: 'printing', job: job(2.0) }, 10));
  const end = t.ingest(snap({ connection: 'connected', activity: 'idle', job: null }, 15, { ended: [{ printer: P.key, name: 'logo.png', endedAt: T0 + 15e3, reportedM: 2.4, outcome: 'completed' }] }));
  assert.equal(end.newRuns.length, 1); assert.equal(end.newRuns[0].reported_m, 2.4); assert.equal(end.newRuns[0].outcome, 'completed');
});

test('passage terminé : fin explicite de la source ⇒ métrage final et issue', () => {
  const t = new Tracker();
  t.ingest(snap({ connection: 'connected', activity: 'printing', job: job(0.5, { plannedM: 3 }) }, 0));
  t.ingest(snap({ connection: 'connected', activity: 'printing', job: job(2.9, { plannedM: 3 }) }, 60));
  const r = t.ingest(snap({ connection: 'connected', activity: 'idle', job: null }, 65, { ended: [{ printer: P.key, name: 'logo.png', endedAt: T0 + 65e3, reportedM: 3.02, outcome: 'completed' }] }));
  assert.equal(r.newRuns.length, 1);
  assert.deepEqual([r.newRuns[0].planned_m, r.newRuns[0].reported_m, r.newRuns[0].outcome, r.newRuns[0].needs_review], [3, 3.02, 'completed', false]);
});

test('passage annulé avec mètres partiels', () => {
  const t = new Tracker();
  t.ingest(snap({ connection: 'connected', activity: 'printing', job: job(1.1, { plannedM: 4 }) }, 0));
  const r = t.ingest(snap({ connection: 'connected', activity: 'idle', job: null }, 30, { ended: [{ printer: P.key, name: 'logo.png', endedAt: T0 + 30e3, reportedM: 1.35, outcome: 'cancelled' }] }));
  assert.equal(r.newRuns[0].outcome, 'cancelled'); assert.equal(r.newRuns[0].reported_m, 1.35);
});

test('arrêt sans fin explicite : issue « unknown », à vérifier, jamais inventée', () => {
  const t = new Tracker();
  t.ingest(snap({ connection: 'connected', activity: 'printing', job: job(1.7) }, 0));
  const r = t.ingest(snap({ connection: 'connected', activity: 'idle', job: null }, 20));
  assert.equal(r.newRuns[0].outcome, 'unknown'); assert.equal(r.newRuns[0].needs_review, true); assert.equal(r.newRuns[0].reported_m, 1.7);
});

test('pause puis reprise : un seul passage', () => {
  const t = new Tracker();
  t.ingest(snap({ connection: 'connected', activity: 'printing', job: job(1) }, 0));
  t.ingest(snap({ connection: 'connected', activity: 'paused', job: job(1.4) }, 10));
  t.ingest(snap({ connection: 'connected', activity: 'paused', job: job(1.4) }, 20));
  t.ingest(snap({ connection: 'connected', activity: 'printing', job: job(2.2) }, 30));
  const r = t.ingest(snap({ connection: 'connected', activity: 'idle', job: null }, 40, { ended: [{ printer: P.key, name: 'logo.png', endedAt: T0 + 40e3, reportedM: 2.5, outcome: 'completed' }] }));
  assert.equal(r.newRuns.length, 1); assert.equal(t.pending().length, 1); assert.equal(r.newRuns[0].raw.paused_reads, 2);
});

test('réimpression volontaire du même fichier : deux passages distincts', () => {
  const t = new Tracker();
  t.ingest(snap({ connection: 'connected', activity: 'printing', job: job(1.9) }, 0));
  t.ingest(snap({ connection: 'connected', activity: 'idle', job: null }, 10, { ended: [{ printer: P.key, name: 'logo.png', endedAt: T0 + 10e3, reportedM: 2, outcome: 'completed' }] }));
  t.ingest(snap({ connection: 'connected', activity: 'printing', job: job(0.4, { startedAt: T0 + 300e3 }) }, 310));
  t.ingest(snap({ connection: 'connected', activity: 'idle', job: null }, 400, { ended: [{ printer: P.key, name: 'logo.png', endedAt: T0 + 400e3, reportedM: 2, outcome: 'completed' }] }));
  const keys = t.pending().map(r => r.run_key);
  assert.equal(keys.length, 2); assert.notEqual(keys[0], keys[1]);
});

test('réimpression sans heure de départ : le compteur qui repart à zéro ouvre un nouveau passage', () => {
  const t = new Tracker();
  t.ingest(snap({ connection: 'connected', activity: 'printing', job: { name: 'a.png', printedM: 1.8 } }, 0));
  const r = t.ingest(snap({ connection: 'connected', activity: 'printing', job: { name: 'a.png', printedM: 0.1 } }, 5));
  assert.equal(r.newRuns.length, 1); assert.equal(r.newRuns[0].reported_m, 1.8);
});

test('identifiant de passage fourni par la source : relecture de l\'historique sans doublon', () => {
  const t = new Tracker();
  const e = { printer: P.key, id: 'J-77', name: 'x.png', startedAt: T0, endedAt: T0 + 50e3, reportedM: 1.2, outcome: 'completed' };
  t.ingest(snap({ connection: 'connected', activity: 'idle', job: null }, 50, { ended: [e] }));
  const r = t.ingest(snap({ connection: 'connected', activity: 'idle', job: null }, 55, { ended: [e] }));   // même ligne relue
  assert.equal(r.newRuns.length, 0); assert.equal(t.pending().length, 1);
});

test('données périmées : lecture impossible ⇒ état inconnu, aucun passage fermé à tort', () => {
  const t = new Tracker({}, { staleMs: 30e3 });
  t.ingest(snap({ connection: 'connected', activity: 'printing', job: job(1) }, 0));
  const r = t.ingest({ at: T0 + 40e3, ok: false, source: 'test', printers: [{ key: P.key }], ended: [] });
  assert.equal(r.live[0].connection, 'unknown'); assert.equal(r.live[0].activity, 'unknown');
  assert.equal(r.newRuns.length, 0); assert.equal(t.isStale(T0 + 40e3), true);
});

test('redémarrage du programme pendant un passage : même passage repris depuis l\'état sauvegardé', () => {
  const a = new Tracker();
  a.ingest(snap({ connection: 'connected', activity: 'printing', job: { name: 'b.png', printedM: 0.8 } }, 0));
  const saved = JSON.parse(JSON.stringify(a.state()));
  const b = new Tracker(saved);
  b.ingest(snap({ connection: 'connected', activity: 'printing', job: { name: 'b.png', printedM: 1.6 } }, 30));
  const r = b.ingest(snap({ connection: 'connected', activity: 'idle', job: null }, 40, { ended: [{ printer: P.key, name: 'b.png', endedAt: T0 + 40e3, reportedM: 1.9, outcome: 'completed' }] }));
  assert.equal(r.newRuns.length, 1); assert.equal(r.newRuns[0].started_at, new Date(T0).toISOString());
});

test('réseau coupé : passages gardés jusqu\'à l\'accusé du serveur, puis retirés une seule fois', () => {
  const t = new Tracker();
  t.ingest(snap({ connection: 'connected', activity: 'idle', job: null }, 0, { ended: [{ printer: P.key, id: 1, endedAt: T0, reportedM: 1, outcome: 'completed' }] }));
  t.ingest(snap({ connection: 'connected', activity: 'idle', job: null }, 5, { ended: [{ printer: P.key, id: 2, endedAt: T0 + 5e3, reportedM: 2, outcome: 'completed' }] }));
  assert.equal(t.pending().length, 2);
  t.ack([t.pending()[0].run_key]); assert.equal(t.pending().length, 1);
  t.ack([t.pending()[0].run_key, 'inconnu']); assert.equal(t.pending().length, 0);
});

test('deux fins indiscernables sans identifiant : la seconde est signalée à vérifier', () => {
  const t = new Tracker();
  t.ingest(snap({ connection: 'connected', activity: 'idle', job: null }, 0, { ended: [{ printer: P.key, name: 'c.png', startedAt: T0, endedAt: T0 + 60e3, reportedM: 1.5, outcome: 'completed' }] }));
  const r = t.ingest(snap({ connection: 'connected', activity: 'idle', job: null }, 70, { ended: [{ printer: P.key, name: 'c.png', startedAt: T0 + 1e3, endedAt: T0 + 70e3, reportedM: 1.5, outcome: 'completed' }] }));
  assert.equal(r.newRuns.length, 1); assert.equal(r.newRuns[0].needs_review, true);
});

test('lecture de journal par règles (format de test) : départ, progression, pause, fin annulée', () => {
  const rules = [
    { match: '^(?<ts>\\S+ \\S+) START job=(?<id>\\S+) file=(?<name>.+?) len=(?<planned>[\\d.]+)$', event: 'start' },
    { match: '^(?<ts>\\S+ \\S+) PRINTED (?<m>[\\d.]+)', event: 'progress' },
    { match: 'PAUSE', event: 'pause' }, { match: 'RESUME', event: 'resume' },
    { match: '^(?<ts>\\S+ \\S+) CANCEL printed=(?<m>[\\d.]+)', event: 'end', outcome: 'cancelled' },
    { match: 'USB LOST', event: 'disconnected' },
  ];
  const md = emptyModel(P);
  ['2026-11-28 10:00:00 START job=55 file=team.png len=4.00', '2026-11-28 10:01:00 PRINTED 0.80', '2026-11-28 10:02:00 PAUSE', '2026-11-28 10:03:00 RESUME',
   '2026-11-28 10:04:00 PRINTED 1.60', '2026-11-28 10:05:00 CANCEL printed=1.75'].forEach(l => applyLine(md, l, rules));
  assert.equal(md.ended.length, 1);
  assert.deepEqual([md.ended[0].id, md.ended[0].name, md.ended[0].reportedM, md.ended[0].plannedM, md.ended[0].outcome], ['55', 'team.png', 1.75, 4, 'cancelled']);
  assert.equal(md.activity, 'idle');
  applyLine(md, '2026-11-28 10:06:00 USB LOST', rules); assert.equal(md.connection, 'disconnected');
});

test('lecture UI Automation (textes de test) : état et mètres sans coordonnées d\'écran', () => {
  const cfg = { uia: { units: 'm', status: 'Status:\\s*(?<v>\\w+)', activity: { printing: 'Printing', paused: 'Pause', idle: 'Ready|Idle', error: 'Error' },
    connected: 'Online', disconnected: 'Offline', printedM: 'Printed:\\s*(?<v>[\\d.,]+)', jobName: 'File:\\s*(?<v>.+)' } };
  const s = interpretUia([{ name: 'Status: Printing' }, { name: 'Online' }, { name: 'Printed: 2,35 m' }, { name: 'File: logo.png' }], cfg, P, T0);
  assert.equal(s.printers[0].activity, 'printing'); assert.equal(s.printers[0].connection, 'connected');
  assert.equal(s.printers[0].job.printedM, 2.35); assert.equal(s.printers[0].job.name, 'logo.png');
});

test('script PowerShell en ASCII pur (Windows PowerShell 5 lit les .ps1 sans BOM en ANSI)', () => {
  const s = require('fs').readFileSync(require('path').join(__dirname, '..', 'collector', 'printexp-probe.ps1'), 'utf8');
  const bad = [...s].findIndex(c => c.codePointAt(0) > 127);
  assert.equal(bad, -1, 'caractère non ASCII à la position ' + bad);
});

test('UI Automation : libellé et valeur dans deux éléments voisins (disposition vue dans PrintExp)', () => {
  const cfg = { uia: { units: 'm', activity: { printing: 'Print Proc\\s*(?!100)\\d' }, progress: 'Print Proc\\s*(?<v>[\\d.]+)', plannedM: 'Job size\\s*[\\d.]+\\s*m\\s*X\\s*(?<v>[\\d.]+)' } };
  const s = interpretUia([{ name: 'Print Proc' }, { name: '42.50%' }, { name: 'Job size' }, { name: '0.58 m X 2.05 m' }], cfg, P, T0);
  assert.equal(s.printers[0].activity, 'printing'); assert.equal(s.printers[0].job.progress, 42.5); assert.equal(s.printers[0].job.plannedM, 2.05);
});

// ---- Lecture PrintExp par identifiants : valeurs RÉELLES du rapport de l'atelier (29/11/2026, travail annulé à 3,54 %) ----
const { interpretPrintExp } = require('../collector/sources');
const px = (o = {}) => {
  const v = { progress: '3.54%', time: '00:00:33 / 00:00:33', size: '0.58 m  X  2.05 m', copies: '0 / 1', length: '0.07 m', remain: '00:14:59', job: 'dsedze14578.prn', status: 'Device Ready', busy: false, ...o };
  return [{ id: '1091', name: v.progress }, { id: '1093', name: v.time }, { id: '1095', name: v.size }, { id: '1094', name: v.copies }, { id: '1096', name: v.length },
    { id: '1097', name: v.remain }, { id: '1089', name: '6PASS_LM' }, { id: '1280', name: v.job }, { id: '31028', name: v.status },
    { id: '11027', name: 'Pause', enabled: v.busy }, { id: '11028', name: 'Cancel', enabled: v.busy }];
};

test('PrintExp réel : arrêt à 3,54 % ⇒ un passage à vérifier après délai de 0,07 m sur 2,05 m prévus', () => {
  const t = new Tracker(); const mem = {};
  t.ingest(interpretPrintExp(px({ busy: true, progress: '1.20%', length: '0.02 m', copies: '0 / 1' }), P, mem, T0));
  t.ingest(interpretPrintExp(px({ busy: true }), P, mem, T0 + 5e3));
  const firstStop=t.ingest(interpretPrintExp(px({busy:false}),P,mem,T0+10e3));assert.equal(firstStop.newRuns.length,0);
  t.ingest(interpretPrintExp(px({busy:false}),P,mem,T0+40e3));
  const s = interpretPrintExp(px({ busy: false }), P, mem, T0 + 70e3);
  assert.equal(s.printers[0].connection, 'connected'); assert.equal(s.printers[0].activity, 'idle');
  const r = t.ingest(s);
  assert.equal(r.newRuns.length, 1);
  assert.deepEqual([r.newRuns[0].job_name, r.newRuns[0].reported_m, r.newRuns[0].planned_m, r.newRuns[0].outcome], ['dsedze14578.prn', 0.07, 2.05, 'unknown']);
});

test('PrintExp réel : travail terminé (Print Copy 1 / 1, 100 %) ⇒ « completed » avec la longueur affichée', () => {
  const t = new Tracker(); const mem = {};
  t.ingest(interpretPrintExp(px({ busy: true, progress: '50.00%', length: '1.02 m' }), P, mem, T0));
  const r = t.ingest(interpretPrintExp(px({ busy: false, progress: '100.00%', length: '2.05 m', copies: '1 / 1', remain: '00:00:00' }), P, mem, T0 + 900e3));
  assert.equal(r.newRuns[0].outcome, 'completed'); assert.equal(r.newRuns[0].reported_m, 2.05);
});

test('PrintExp : au repos, relectures répétées ⇒ aucun passage ; état de la machine lu', () => {
  const t = new Tracker(); const mem = {};
  for (let i = 0; i < 5; i++) assert.equal(t.ingest(interpretPrintExp(px(), P, mem, T0 + i * 5e3)).newRuns.length, 0);
  const s = interpretPrintExp(px({ status: 'Device not connected' }), P, mem, T0 + 30e3);
  assert.equal(s.printers[0].connection, 'disconnected');
});

test('PrintExp : fenêtre absente ⇒ lecture impossible (pas de faux état)', () => {
  const s = interpretPrintExp([{ id: '5', name: 'OpenFiles' }], P, {}, T0);
  assert.equal(s.ok, false);
});

test('PrintExp réel (29/11) : travail terminé, cadre du bas remis à 0 en fin ⇒ « completed » avec la dernière longueur lue', () => {
  const t = new Tracker(); const mem = {};
  t.ingest(interpretPrintExp(px({ busy: false, job: 'sdedssawdf1457.prn', progress: '0.00%', length: '0 m', size: '0.58 m  X  2.34 m', copies: '0 / 1' }), P, mem, T0));
  t.ingest(interpretPrintExp(px({ busy: true, job: 'sdedssawdf1457.prn', progress: '40.00%', length: '0.94 m', size: '0.58 m  X  2.34 m', copies: '0 / 1' }), P, mem, T0 + 5e3));
  t.ingest(interpretPrintExp(px({ busy: true, job: 'sdedssawdf1457.prn', progress: '99.80%', length: '2.33 m', size: '0.58 m  X  2.34 m', copies: '0 / 1' }), P, mem, T0 + 10e3));
  const r = t.ingest(interpretPrintExp(px({ busy: false, job: '', progress: '0.00%', length: '0 m', size: '0 m  X  0 m', copies: '0 / 0' }), P, mem, T0 + 15e3));
  assert.equal(r.newRuns.length, 1);
  assert.deepEqual([r.newRuns[0].job_name, r.newRuns[0].outcome, r.newRuns[0].reported_m, r.newRuns[0].needs_review], ['sdedssawdf1457.prn', 'completed', 2.34, false]);
});

test('PrintExp réel (29/11, « f22 ») : ancien travail annulé en tête de liste ⇒ nom du nouveau fichier, et à vérifier (pas de déduction)', () => {
  const t = new Tracker(); const mem = {};
  const old = { job: 'dsedze14578.prn', length: '0.19 m', size: '0.58 m  X  2.05 m', copies: '0 / 1' };
  const two = els => [...els, { id: '1280', name: 'f22.prn' }];   // 2e travail de la liste
  t.ingest(interpretPrintExp(px({ ...old, busy: false, progress: '9.37%' }), P, mem, T0));
  t.ingest(interpretPrintExp(two(px({ ...old, busy: true, progress: '1.00%' })), P, mem, T0 + 5e3));
  t.ingest(interpretPrintExp(two(px({ ...old, busy: true, progress: '60.00%' })), P, mem, T0 + 600e3));
  t.ingest(interpretPrintExp(two(px({ ...old, busy: false, progress: '99.91%' })), P, mem, T0 + 1080e3));
  t.ingest(interpretPrintExp(two(px({ ...old, busy: false, progress: '99.91%' })), P, mem, T0 + 1110e3));
  const r = t.ingest(interpretPrintExp(two(px({ ...old, busy: false, progress: '99.91%' })), P, mem, T0 + 1140e3));
  assert.equal(r.newRuns.length, 1);
  assert.equal(r.newRuns[0].job_name, 'f22.prn'); assert.equal(r.newRuns[0].outcome, 'completed'); assert.equal(r.newRuns[0].needs_review, true);
});

test('PrintExp : compteur réinitialisé pendant un passage -> contrôle manuel, sans second passage automatique', () => {
  const t = new Tracker(), mem = {};
  t.ingest(interpretPrintExp(px({ busy: true, progress: '60%', length: '1.23 m' }), P, mem, T0));
  assert.equal(t.ingest(interpretPrintExp(px({ busy: true, progress: '10%', length: '0.20 m' }), P, mem, T0 + 3000)).newRuns.length, 0);
  t.ingest(interpretPrintExp(px({ busy: false, progress: '100%', length: '2.05 m', copies: '1 / 1' }), P, mem, T0 + 6000));
  t.ingest(interpretPrintExp(px({ busy: false, progress: '100%', length: '2.05 m', copies: '1 / 1' }), P, mem, T0 + 36000));
  const r = t.ingest(interpretPrintExp(px({ busy: false, progress: '100%', length: '2.05 m', copies: '1 / 1' }), P, mem, T0 + 66000));
  assert.equal(r.newRuns.length, 1); assert.equal(r.newRuns[0].needs_review, true);
});
test('PrintExp : fenêtre indisponible pendant une impression -> contrôle manuel', () => {
  const t = new Tracker(), mem = {};
  t.ingest(interpretPrintExp(px({ busy: true, progress: '40%', length: '0.82 m' }), P, mem, T0));
  t.ingest(interpretPrintExp([], P, mem, T0 + 3000));
  const r = t.ingest(interpretPrintExp(px({ busy: false, progress: '100%', length: '2.05 m', copies: '1 / 1' }), P, mem, T0 + 6000));
  assert.equal(r.newRuns.length, 1); assert.equal(r.newRuns[0].needs_review, true);
});
test('PrintExp : plusieurs copies -> total à confirmer', () => {
  const t = new Tracker(), mem = {};
  t.ingest(interpretPrintExp(px({ busy: true, progress: '50%', length: '1.02 m', copies: '0 / 2' }), P, mem, T0));
  t.ingest(interpretPrintExp(px({ busy: false, progress: '100%', length: '2.05 m', copies: '2 / 2' }), P, mem, T0 + 3000));
  t.ingest(interpretPrintExp(px({ busy: false, progress: '100%', length: '2.05 m', copies: '2 / 2' }), P, mem, T0 + 33000));
  const r = t.ingest(interpretPrintExp(px({ busy: false, progress: '100%', length: '2.05 m', copies: '2 / 2' }), P, mem, T0 + 63000));
  assert.equal(r.newRuns.length, 1); assert.equal(r.newRuns[0].needs_review, true);
});
test('PrintExp : deux lectures reçues avant read restent disponibles dans l’ordre', async () => {
  const { PrintExpSource } = require('../collector/sources');
  const src = new PrintExpSource({ printer: P, uia: {} }, '', {});
  src.ensure = () => {};
  src.line(JSON.stringify(px({ busy: true, progress: '50%', length: '1.02 m' })));
  src.line(JSON.stringify(px({ busy: false, progress: '100%', length: '2.05 m', copies: '1 / 1' })));
  assert.equal((await src.read()).printers[0].activity, 'printing');
  const end = await src.read();
  assert.equal(end.ended.length, 1); assert.equal(end.ended[0].reportedM, 2.05);
});

test('Collecteur : une ancienne lecture ne peut pas modifier le tracker après redémarrage', async () => {
  const { Collector } = require('../collector');
  const c = Object.create(Collector.prototype);
  let resolve, ingested = 0;
  const src = { read: () => new Promise(r => { resolve = r; }) };
  Object.assign(c, { generation: 1, stopped: false, tracker: { ingest: () => { ingested++; } } });
  const polling = c.poll(src, 1);
  c.generation = 2;
  resolve(snap({ activity: 'idle' }, 0));
  await polling;
  assert.equal(ingested, 0);
});
test('Collecteur : une sauvegarde impossible interdit l’envoi', () => {
  const { Collector } = require('../collector');
  const c = Object.create(Collector.prototype);
  let sent = 0;
  Object.assign(c, { save: () => false, send: () => { sent++; } });
  c.push();
  assert.equal(sent, 0);
});


test('V6: only consistent single-copy live readings expose the PrintExp ETA', () => {
  const t = new Tracker(), mem = {};
  const good = t.ingest(interpretPrintExp(px({busy:true,progress:'50%',length:'1.02 m',copies:'0 / 1',remain:'00:14:59'}),P,mem,T0)).live[0];
  assert.equal(good.live_quality,'consistent');
  assert.equal(good.remaining_seconds,899);
  assert.equal(good.copies_total,1);
  const bad = new Tracker().ingest(interpretPrintExp(px({busy:true,progress:'50%',length:'1.02 m',copies:'0 / 2'}),P,{},T0)).live[0];
  assert.equal(bad.live_quality,'ambiguous');assert.equal(bad.remaining_seconds,null);
  const mismatch = new Tracker().ingest(interpretPrintExp(px({busy:true,progress:'90%',length:'0.02 m'}),P,{},T0)).live[0];
  assert.equal(mismatch.live_quality,'ambiguous');assert.equal(mismatch.remaining_seconds,null);
});


test('V6: a preview is scoped to the active tracker run and cleared at the end', () => {
  const t = new Tracker(), mem = {};
  const first = t.ingest(interpretPrintExp(px({busy:true,progress:'30%',length:'0.61 m'}),P,mem,T0)).live[0];
  const next = t.ingest(interpretPrintExp(px({busy:true,progress:'50%',length:'1.02 m'}),P,mem,T0+3000)).live[0];
  assert.ok(first.live_run_key); assert.equal(first.live_run_key,next.live_run_key);
  const idle=t.ingest(interpretPrintExp(px({busy:false,progress:'100%',length:'2.05 m',copies:'1 / 1'}),P,mem,T0+6000)).live[0];
  assert.equal(idle.live_run_key,null);
});


test('V7: missing status with enabled print controls still reads the job', () => {
  const t=new Tracker(), mem={};
  const row=t.ingest(interpretPrintExp(px({busy:true,status:'',progress:'50%',length:'1.02 m'}),P,mem,T0)).live[0];
  assert.equal(row.connection,'connected');assert.equal(row.activity,'printing');assert.equal(row.job_name,'dsedze14578.prn');assert.equal(row.reader_diagnostic,'status_missing');
});
test('V7: missing one control never closes an open run or deducts film', () => {
  const t=new Tracker(),mem={};
  t.ingest(interpretPrintExp(px({busy:true,progress:'50%',length:'1.02 m'}),P,mem,T0));
  const incomplete=px({busy:false}).filter(e=>e.id!=='11027');
  const r=t.ingest(interpretPrintExp(incomplete,P,mem,T0+3000));
  assert.equal(r.live[0].activity,'unknown');assert.equal(r.newRuns.length,0);
  const resumed=t.ingest(interpretPrintExp(px({busy:true,progress:'60%',length:'1.23 m'}),P,mem,T0+6000));
  assert.equal(resumed.newRuns.length,0);
});
test('V7: measured speed needs 30 seconds of consistent samples, not one reading', () => {
  const t=new Tracker(),mem={};
  const a=t.ingest(interpretPrintExp(px({busy:true,progress:'40%',length:'0.82 m'}),P,mem,T0)).live[0];
  assert.equal(a.speed_m_h,null);
  const b=t.ingest(interpretPrintExp(px({busy:true,progress:'50%',length:'1.02 m'}),P,mem,T0+60000)).live[0];
  assert.equal(b.speed_m_h,12);
  const c=t.ingest(interpretPrintExp(px({busy:true,progress:'50%',length:'1.02 m',copies:'0 / 2'}),P,mem,T0+90000)).live[0];
  assert.equal(c.speed_m_h,null);
});

test('V7: recovered consistent reading restores live values but gap still requires review',()=> {
 const t=new Tracker(),mem={};
 t.ingest(interpretPrintExp(px({busy:true,progress:'40%',length:'0.82 m'}),P,mem,T0));
 t.ingest(interpretPrintExp([],P,mem,T0+3000));
 const r=t.ingest(interpretPrintExp(px({busy:true,progress:'50%',length:'1.02 m'}),P,mem,T0+6000));
 assert.equal(r.live[0].live_quality,'consistent');assert.equal(r.newRuns.length,0);
 const end=t.ingest(interpretPrintExp(px({busy:false,progress:'100%',length:'2.05 m',copies:'1 / 1'}),P,mem,T0+9000));
 assert.equal(end.newRuns.length,1);assert.equal(end.newRuns[0].needs_review,true);
});
test('V7: stationary counters are not presented as moving speed',()=> {
 const t=new Tracker(),mem={};
 t.ingest(interpretPrintExp(px({busy:true,progress:'50%',length:'1.02 m'}),P,mem,T0));
 const r=t.ingest(interpretPrintExp(px({busy:true,progress:'50%',length:'1.02 m'}),P,mem,T0+65000)).live[0];
 assert.equal(r.reader_diagnostic,'counter_not_moving');assert.equal(r.speed_m_h,null);assert.equal(r.remaining_seconds,null);
});


test('V7.1 ZN23: one stable run through two partial stop glitches and a counter regression',()=>{
 const t=new Tracker(),mem={};const run=(sec,busy,progress,length)=>t.ingest(interpretPrintExp(px({job:'ZN 23.prn',size:'0.58 m X 2.44 m',busy,progress,length}),P,mem,T0+sec*1000));
 const first=run(0,true,'17.24%','0.42 m');const key=first.live[0].live_run_key;
 assert.equal(run(3,false,'17.24%','0.42 m').newRuns.length,0);
 assert.equal(run(6,true,'20.58%','0.50 m').live[0].live_run_key,key);
 assert.equal(run(60,true,'81.62%','1.99 m').newRuns.length,0);
 assert.equal(run(63,false,'81.62%','1.99 m').newRuns.length,0);
 assert.equal(run(66,true,'83.38%','2.03 m').live[0].live_run_key,key);
 const last=run(100,true,'99.91%','2.43 m');assert.equal(last.live[0].live_run_key,key);
 const done=run(103,false,'100%','2.44 m');assert.equal(done.newRuns.length,1);
 assert.equal(done.newRuns[0].run_key,key);assert.equal(done.newRuns[0].reported_m,2.44);assert.equal(done.newRuns[0].needs_review,false);
 assert.equal(t.pending().length,1);
});
test('V7.1: tracker does not split PrintExp on regressing raw meter or changed display name',()=>{
 const t=new Tracker();const mk=(m,name,at)=>snap({connection:'connected',activity:'printing',job:{name,printedM:m} },at,{source:'printexp'});
 const a=t.ingest(mk(1.99,'a.prn',0));const b=t.ingest(mk(0.42,'b.prn',3));assert.equal(b.newRuns.length,0);
 assert.equal(b.live[0].live_run_key,a.live[0].live_run_key);
 const c=t.ingest(snap({connection:'connected',activity:'idle',job:null},6,{source:'printexp'}));assert.equal(c.newRuns.length,0);
 const end=t.ingest(snap({connection:'connected',activity:'idle',job:null},9,{source:'printexp',ended:[{printer:P.key,name:'a.prn',reportedM:2.44,outcome:'completed'}]}));
 assert.equal(end.newRuns.length,1);assert.equal(end.newRuns[0].run_key,a.live[0].live_run_key);
});

test('V8: two coherent samples of a distinct new job close an unconfirmed partial run as unknown',()=>{
 const t=new Tracker(),mem={};
 const go=(sec,opts)=>t.ingest(interpretPrintExp(px(opts),P,mem,T0+sec*1000));
 const a=go(0,{job:'a.prn',busy:true,progress:'50%',length:'1.02 m'});
 assert.equal(go(3,{job:'a.prn',busy:false,progress:'50%',length:'1.02 m'}).newRuns.length,0);
 assert.equal(go(6,{job:'b.prn',busy:true,progress:'1%',length:'0.02 m'}).newRuns.length,0);
 const next=go(9,{job:'b.prn',busy:true,progress:'2%',length:'0.04 m'});
 assert.equal(next.newRuns.length,1);assert.equal(next.newRuns[0].run_key,a.live[0].live_run_key);
 assert.equal(next.newRuns[0].needs_review,true);assert.equal(next.newRuns[0].outcome,'unknown');assert.equal(next.newRuns[0].reported_m,1.02);assert.equal(next.live[0].job_name,'b.prn');
 assert.notEqual(next.live[0].live_run_key,a.live[0].live_run_key);
 // Simulate real moving counters before completion; the frozen-counter guard must remain enabled.
 const advancing=go(12,{job:'b.prn',busy:true,progress:'50%',length:'1.02 m'});
 assert.equal(advancing.newRuns.length,0);
 assert.equal(advancing.live[0].live_run_key,next.live[0].live_run_key);
 const done=go(15,{job:'b.prn',busy:false,progress:'100%',length:'2.05 m',copies:'1 / 1'});
 assert.equal(done.newRuns.length,1);assert.equal(done.newRuns[0].job_name,'b.prn');assert.equal(done.newRuns[0].needs_review,false);
});

 test('V8: measured job width is independent of machine width and retained in final raw sample',()=>{const mem={},t=new Tracker();const a=t.ingest(interpretPrintExp(px({busy:true,size:'1.50 m X 2.05 m',progress:'50%',length:'1.02 m'}),P,mem,T0));assert.equal(a.live[0].width_m,1.5);const b=t.ingest(interpretPrintExp(px({busy:false,size:'1.50 m X 2.05 m',progress:'100%',length:'2.05 m',copies:'1 / 1'}),P,mem,T0+3000));assert.equal(b.newRuns[0].raw.width_m,1.5);});

// ---- 06/12/2026 (KINGJET2, rapports 14:32 / 14:44) : bouton Print/OpenFiles + travail verrouillé dans « Print job list » ----
const px2 = (o = {}) => {
  const v = { free: false, busy: true, status: 'Printing...', jobs: [['SYSTEM PUB.prt', false], ['HABBAR.prt', true]], size: '0.58 m  X  2.51 m', ...o };
  const els = px({ ...v, job: v.jobs[0]?.[0] || '' }).filter(e => e.id !== '1280');
  for (const [name, modeOn] of v.jobs) els.push({ id: '1124', name: '6Pass_LM', enabled: modeOn }, { id: '1280', name });
  els.push({ id: '5', name: 'OpenFiles', enabled: v.free }, { id: '4', name: 'Print', enabled: v.free });
  return els;
};
test('V8: nom = travail verrouillé (en cours), pas le travail « Task Ready »', () => {
  const t = new Tracker(), mem = {};
  const jobs = [['HABBAR.prt', true], ['SYSTEM PUB.prt', false]];
  const r = t.ingest(interpretPrintExp(px2({ jobs, progress: '52.53%', length: '1.32 m' }), P, mem, T0));
  assert.equal(r.live[0].job_name, 'SYSTEM PUB.prt');
});
test('V8: Print Finish ⇒ « completed », toute la longueur, sans vérification', () => {
  const t = new Tracker(), mem = {};
  t.ingest(interpretPrintExp(px2({ progress: '67.47%', length: '1.70 m' }), P, mem, T0));
  t.ingest(interpretPrintExp(px2({ progress: '99.90%', length: '2.50 m' }), P, mem, T0 + 3e3));
  const done = { free: true, busy: false, status: 'Device Ready', progress: '100.00%', length: '2.51 m', copies: '1 / 1', jobs: [['HABBAR.prt', true]] };
  assert.equal(t.ingest(interpretPrintExp(px2(done), P, mem, T0 + 6e3)).newRuns.length, 0);
  const r = t.ingest(interpretPrintExp(px2(done), P, mem, T0 + 9e3));
  assert.equal(r.newRuns.length, 1); assert.equal(r.newRuns[0].outcome, 'completed'); assert.equal(r.newRuns[0].job_name, 'SYSTEM PUB.prt');
  assert.equal(r.newRuns[0].reported_m, 2.51); assert.equal(r.newRuns[0].needs_review, false);
});
test('V8: Print Cancel à 67 % ⇒ « cancelled » avec les mètres imprimés, sans vérification', () => {
  const t = new Tracker(), mem = {};
  const jobs = [['HABBAR.prt', false]];
  t.ingest(interpretPrintExp(px2({ jobs, progress: '40.00%', length: '1.00 m' }), P, mem, T0));
  t.ingest(interpretPrintExp(px2({ jobs, progress: '67.47%', length: '1.70 m' }), P, mem, T0 + 3e3));
  const stop = { jobs: [['HABBAR.prt', true]], free: true, busy: false, status: 'Aborted', progress: '67.47%', length: '1.70 m', copies: '0 / 1' };
  t.ingest(interpretPrintExp(px2(stop), P, mem, T0 + 6e3));
  const r = t.ingest(interpretPrintExp(px2(stop), P, mem, T0 + 9e3));
  assert.equal(r.newRuns.length, 1); assert.equal(r.newRuns[0].outcome, 'cancelled'); assert.equal(r.newRuns[0].job_name, 'HABBAR.prt');
  assert.equal(r.newRuns[0].reported_m, 1.7); assert.equal(r.newRuns[0].needs_review, false);
});
test('V8: nettoyage au milieu (Pause/Cancel grisés, machine pas libre) ⇒ le passage continue', () => {
  const t = new Tracker(), mem = {};
  const jobs = [['HABBAR.prt', false]];
  const a = t.ingest(interpretPrintExp(px2({ jobs, progress: '30.00%', length: '0.64 m' }), P, mem, T0));
  for (let i = 1; i <= 30; i++) assert.equal(t.ingest(interpretPrintExp(px2({ jobs, busy: false, free: false, status: 'Cleanning...', progress: '30.00%', length: '0.64 m' }), P, mem, T0 + i * 3e3)).newRuns.length, 0);
  const b = t.ingest(interpretPrintExp(px2({ jobs, progress: '35.00%', length: '0.75 m' }), P, mem, T0 + 100e3));
  assert.equal(b.live[0].live_run_key, a.live[0].live_run_key);
});
test('V8: nom mal deviné au départ (ancien état) ⇒ corrigé par le travail verrouillé, lecture cohérente', () => {
  const t = new Tracker(), mem = { cur: { name: 'SYSTEM PUB.prt', maxM: 1.5, plannedM: 3.5, progress: 43, firstSeen: T0 - 60e3 } };
  const jobs = [['E CONCEPT 1.prt', false], ['SAM DZ.prt', true]];
  const r = t.ingest(interpretPrintExp(px2({ jobs, size: '0.58 m  X  3.50 m', progress: '50.50%', length: '1.77 m' }), P, mem, T0));
  assert.equal(r.live[0].job_name, 'E CONCEPT 1.prt'); assert.equal(r.live[0].live_quality, 'consistent');
});

 test('MD19: zeroed panel while busy and repeated low samples do not cancel the same partial run',()=>{const t=new Tracker(),mem={},jobs=[['MD19.prt',false]];const go=(s,x)=>t.ingest(interpretPrintExp(px2({jobs,size:'0.58 m X 10.84 m',...x}),P,mem,T0+s*1000));const a=go(0,{progress:'79.14%',length:'8.58 m'});const key=a.live[0].live_run_key;for(const s of [3,6,9]){const z=go(s,{progress:'0%',length:'0 m',size:'0 m X 0 m',copies:'0 / 0'});assert.equal(z.newRuns.length,0);}for(const s of [12,15])assert.equal(go(s,{progress:'1%',length:'0.11 m'}).newRuns.length,0);const resumed=go(18,{progress:'86.22%',length:'9.35 m'});assert.equal(resumed.newRuns.length,0);assert.equal(resumed.live[0].live_run_key,key);assert.equal(resumed.live[0].printed_m,9.35);const end={free:true,busy:false,status:'Device Ready',progress:'100%',length:'10.84 m',copies:'1 / 1',jobs:[['MD19.prt',true]]};assert.equal(go(21,end).newRuns.length,0);const final=go(24,end);assert.equal(final.newRuns.length,1);assert.equal(final.newRuns[0].run_key,key);assert.equal(final.newRuns[0].outcome,'completed');assert.equal(final.newRuns[0].reported_m,10.84);});

test('95% natural stop credits full planned length, but not while printing',()=>{
 const t=new Tracker(),mem={},jobs=[['MD95.prt',false]],go=(s,o)=>t.ingest(interpretPrintExp(px2({jobs,size:'0.58 m X 10 m',...o}),P,mem,T0+s*1000));
 assert.equal(go(0,{progress:'95%',length:'9.50 m'}).newRuns.length,0);
 assert.equal(go(3,{progress:'96%',length:'9.60 m'}).newRuns.length,0);
 const stop={free:true,busy:false,status:'Device Ready',progress:'96%',length:'9.60 m',jobs:[['MD95.prt',true]]};
 assert.equal(go(6,stop).newRuns.length,0);
 const r=go(9,stop).newRuns[0];assert.equal(r.outcome,'completed');assert.equal(r.reported_m,10);assert.equal(r.raw.measured_m,9.6);assert.equal(r.raw.completion_threshold_pct,95);
});
test('explicit cancellation at 97% remains cancelled, no full-length credit',()=>{
 const t=new Tracker(),mem={},jobs=[['MD97.prt',false]],go=(s,o)=>t.ingest(interpretPrintExp(px2({jobs,size:'0.58 m X 10 m',...o}),P,mem,T0+s*1000));
 go(0,{progress:'97%',length:'9.70 m'});
 const stop={free:true,busy:false,status:'Aborted',progress:'97%',length:'9.70 m',jobs:[['MD97.prt',true]]};
 assert.equal(go(3,stop).newRuns.length,0);const r=go(6,stop).newRuns[0];
 assert.equal(r.outcome,'cancelled');assert.equal(r.reported_m,9.7);assert.equal(r.raw.explicit_cancel,true);
});
test('94.99% free stop is not completed',()=>{
 const t=new Tracker(),mem={},jobs=[['MD94.prt',false]],go=(s,o)=>t.ingest(interpretPrintExp(px2({jobs,size:'0.58 m X 10 m',...o}),P,mem,T0+s*1000));
 go(0,{progress:'94.99%',length:'9.499 m'});const stop={free:true,busy:false,status:'Device Ready',progress:'94.99%',length:'9.499 m',jobs:[['MD94.prt',true]]};
 assert.equal(go(3,stop).newRuns.length,0);assert.equal(go(6,stop).newRuns.length,0);const r=go(63,stop).newRuns[0];assert.equal(r.outcome,'unknown');assert.equal(r.needs_review,true);assert.equal(r.reported_m,9.499);
});
test('active clock freezes on pause and lost reading, resumes on same key',()=>{
 const t=new Tracker(),mem={},jobs=[['MDTIME.prt',false]],go=(s,o)=>t.ingest(interpretPrintExp(px2({jobs,size:'0.58 m X 10 m',progress:'50%',length:'5 m',...o}),P,mem,T0+s*1000));
 const a=go(0,{}).live[0];assert.equal(go(3,{}).live[0].tracked_seconds,3);
 assert.equal(go(6,{status:'Pause'}).live[0].tracked_seconds,3);
 t.ingest(interpretPrintExp([],P,mem,T0+9000));
 const b=go(30,{progress:'51%',length:'5.1 m'}).live[0];assert.equal(b.tracked_seconds,3);assert.equal(b.live_run_key,a.live_run_key);
 assert.equal(go(33,{progress:'52%',length:'5.2 m'}).live[0].tracked_seconds,6);
 const stop={free:true,busy:false,status:'Device Ready',progress:'95%',length:'9.5 m',jobs:[['MDTIME.prt',true]]};
 go(36,stop);const r=go(39,stop).newRuns[0];assert.equal(r.raw.active_seconds,6);assert.equal(r.outcome,'completed');
});

test('two short real passes with same name are not flagged as duplicate',()=>{
 const t=new Tracker(),mem={},jobs=[['MD_REPEAT.prt',false]],go=(s,o)=>t.ingest(interpretPrintExp(px2({jobs,size:'0.58 m X 1 m',...o}),P,mem,T0+s*1000));
 const stop={free:true,busy:false,status:'Device Ready',progress:'100%',length:'1 m',copies:'1 / 1',jobs:[['MD_REPEAT.prt',true]]};
 go(0,{progress:'5%',length:'0.05 m'});go(3,{progress:'50%',length:'0.5 m'});go(6,stop);const a=go(9,stop).newRuns[0];
 go(12,{progress:'5%',length:'0.05 m'});go(15,{progress:'50%',length:'0.5 m'});go(18,stop);const b=go(21,stop).newRuns[0];
 assert.equal(a.needs_review,false);assert.equal(b.needs_review,false);assert.notEqual(a.run_key,b.run_key);
});

const {pxFields}=require('../collector/sources');
test('PrintExp: converts explicit mm/cm/m and decimal commas without unit guessing',()=>{let f=pxFields(px({size:'490,01 mm X 440 mm',length:'269,41 mm'}));assert.ok(Math.abs(f.widthM-.49001)<1e-8);assert.ok(Math.abs(f.plannedM-.44)<1e-8);assert.ok(Math.abs(f.printedM-.26941)<1e-8);assert.equal(f.metricUnitsVerified,true);f=pxFields(px({size:'49 X 44 cm',length:'26.9 cm'}));assert.equal(f.plannedM,.44);assert.ok(Math.abs(f.printedM-.269)<1e-8);assert.equal(f.metricUnitsVerified,true);f=pxFields(px({size:'490 X 440',length:'269'}));assert.equal(f.printedM,null);assert.equal(f.metricUnitsVerified,false);});


test('durable history identity survives more than 500 finishes and restart without replay',()=>{
 const t=new Tracker();const e=i=>({printer:P.key,id:'job-'+i,name:'same.prn',startedAt:T0+i*10000,endedAt:T0+i*10000+1000,reportedM:1,outcome:'completed'});
 for(let i=0;i<650;i++){const result=t.ingest(snap({activity:'idle'},i*10+1,{ended:[e(i)]}));assert.equal(result.newRuns.length,1);t.ack([result.newRuns[0].run_key]);}
 const restored=new Tracker(JSON.parse(JSON.stringify(t.state())));assert.equal(restored.pending().length,0);assert.equal(restored.ingest(snap({activity:'idle'},7000,{ended:[e(0),e(649)]})).newRuns.length,0);
 assert.equal(restored.ingest(snap({activity:'idle'},7010,{ended:[e(700)]})).newRuns.length,1);
});
test('unacknowledged run identity remains protected even if legacy emitted list lost it',()=>{
 const a=new Tracker();const e={printer:P.key,id:'lost-ack',name:'x.prn',startedAt:T0,endedAt:T0+1000,reportedM:1,outcome:'completed'};
 a.ingest(snap({activity:'idle'},1,{ended:[e]}));const state=JSON.parse(JSON.stringify(a.state()));state.emitted=[];
 const b=new Tracker(state);assert.equal(b.ingest(snap({activity:'idle'},2,{ended:[e]})).newRuns.length,0);assert.equal(b.pending().length,1);b.ack([b.pending()[0].run_key]);assert.equal(b.pending().length,0);const c=new Tracker(JSON.parse(JSON.stringify(b.state())));assert.equal(c.ingest(snap({activity:'idle'},3,{ended:[e]})).newRuns.length,0);
});

test('known historical completion does not close current reprint of the same filename',()=>{const t=new Tracker();const old={printer:P.key,name:'same.prn',startedAt:T0,endedAt:T0+1000,reportedM:1,outcome:'completed'};t.ingest(snap({activity:'idle'},1,{ended:[old]}));t.ack([t.pending()[0].run_key]);const fresh={name:'same.prn',startedAt:T0+5000,printedM:.2};const first=t.ingest(snap({activity:'printing',job:fresh},5));const second=t.ingest(snap({activity:'printing',job:{...fresh,printedM:.4}},6,{ended:[old]}));assert.equal(second.newRuns.length,0);assert.equal(second.live[0].live_run_key,first.live[0].live_run_key);});

test('PrintExp : unité douteuse sur une lecture puis 10 lectures cohérentes ⇒ mètres de nouveau vérifiés', () => {
  const mem = {}; const at = i => T0 + i * 3e3;
  const good = (p, m) => px({ busy: true, status: 'Printing', job: 'b 6.prt', size: '0.58 m  X  10.78 m', progress: p.toFixed(2) + '%', length: m.toFixed(2) + ' m', copies: '0 / 1' });
  interpretPrintExp(good(10, 1.08), P, mem, at(0));
  let s = interpretPrintExp(px({ busy: true, status: 'Printing', job: 'b 6.prt', size: '0.58 m  X  10.78 m', progress: '10.20%', length: '', copies: '0 / 1' }), P, mem, at(1));
  assert.equal(s.printers[0].job.metricUnitsVerified, false);
  for (let i = 0; i < 9; i++) { const p = 11 + i * 0.1; s = interpretPrintExp(good(p, 10.78 * p / 100), P, mem, at(2 + i)); assert.equal(s.printers[0].job.metricUnitsVerified, false); }
  s = interpretPrintExp(good(12, 10.78 * 0.12), P, mem, at(11));
  assert.equal(s.printers[0].job.metricUnitsVerified, true);
});

test('PrintExp : lectures incohérentes après le doute ⇒ unité reste non vérifiée', () => {
  const mem = {}; const at = i => T0 + i * 3e3;
  const r = (p, m, c = '0 / 1') => px({ busy: true, status: 'Printing', job: 'b 6.prt', size: '0.58 m  X  10.78 m', progress: p + '%', length: m, copies: c });
  interpretPrintExp(r('10.00', '1.08 m'), P, mem, at(0));
  interpretPrintExp(r('10.10', ''), P, mem, at(1));
  let s;
  for (let i = 0; i < 15; i++) s = interpretPrintExp(r('20.00', '4.00 m'), P, mem, at(2 + i));   // 4 m ≠ 2,16 m attendus
  assert.equal(s.printers[0].job.metricUnitsVerified, false);
});

test('PrintExp : compteur reculé un instant puis 10 lectures cohérentes ⇒ relevé de nouveau cohérent', () => {
  const mem = {}; const at = i => T0 + i * 3e3;
  const r = (p, m) => px({ busy: true, status: 'Printing', job: 'b 6.prt', size: '0.58 m  X  10.78 m', progress: p.toFixed(2) + '%', length: m.toFixed(2) + ' m', copies: '0 / 1' });
  interpretPrintExp(r(40, 4.31), P, mem, at(0));
  interpretPrintExp(r(40.1, 4.0), P, mem, at(1));   // recul de 0,31 m ⇒ reset
  assert.equal(mem.cur.reset, true);
  let s;
  for (let i = 0; i < 10; i++) { const p = 41 + i * 0.1; s = interpretPrintExp(r(p, 10.78 * p / 100), P, mem, at(2 + i)); }
  assert.equal(mem.cur.reset, false); assert.equal(mem.cur.recovered, true);
  assert.equal(s.printers[0].job.liveQuality, 'consistent');
});

test('PrintExp réel 12/12 : « b 6.prt » 97,62 % puis fichier suivant du même nom (0,21 m) ⇒ terminé avec 10,78 m', () => {
  const t = new Tracker(); const mem = {}; const at = i => T0 + i * 3e3; const out = [];
  const r = (size, p, m) => px({ busy: true, status: 'Printing', job: 'b 6.prt', size: '0.58 m  X  ' + size + ' m', progress: p + '%', length: m + ' m', copies: '0 / 1' });
  out.push(...t.ingest(interpretPrintExp(r('10.78', '97.40', '10.50'), P, mem, at(0))).newRuns);
  out.push(...t.ingest(interpretPrintExp(r('10.78', '97.62', '10.53'), P, mem, at(1))).newRuns);
  out.push(...t.ingest(interpretPrintExp(r('0.21', '0.00', '0.00'), P, mem, at(5))).newRuns);
  out.push(...t.ingest(interpretPrintExp(r('0.21', '0.00', '0.00'), P, mem, at(6))).newRuns);
  // Le nouveau fichier avance réellement : la fin du précédent est alors confirmée.
  for (let i = 1; i <= 6; i++) out.push(...t.ingest(interpretPrintExp(r('0.21', (i * 2).toFixed(2), (i * 0.004).toFixed(3)), P, mem, at(6 + i))).newRuns);
  const done = out.filter(e => e.job_name === 'b 6.prt' && e.planned_m === 10.78);
  assert.equal(done.length, 1, 'travail précédent clôturé');
  assert.equal(done[0].outcome, 'completed'); assert.equal(done[0].reported_m, 10.78);
  assert.equal(mem.cur.plannedM, 0.21);
});

// 12/12/2026 KJ DTF 2 NOIR : l'opérateur consulte d'autres fichiers de la file pendant « QUICK PRINT » (5,73 m).
const npx = (job, p, m, plan, c = '0 / 1', status = 'Printing...') => px({ busy: true, status, job, size: '0.58 m  X  ' + plan + ' m', progress: p + '%', length: m + ' m', copies: c });
test('PrintExp réel NOIR : fichier consulté (100 % 0,11 m) pendant une impression ⇒ aucune fausse fin, lecture conservée', () => {
  const t = new Tracker(); const mem = {}; const at = i => T0 + i * 3e3; let out = [];
  for (let i = 0; i < 6; i++) out.push(...t.ingest(interpretPrintExp(npx('QUICK PRINT.prt', (5.09 + i * 0.1).toFixed(2), (0.29 + i * 0.006).toFixed(2), '5.73'), P, mem, at(i))).newRuns);
  let s;
  for (let i = 6; i < 12; i++) { s = interpretPrintExp(npx('DJAMEL LOUZE A.prt', '100', '0.11', '0.11', '1 / 1'), P, mem, at(i)); out.push(...t.ingest(s).newRuns); }
  assert.equal(s.printers[0].diagnostic, 'viewing_other_job');
  assert.equal(s.printers[0].job.plannedM, 5.73);
  for (let i = 12; i < 16; i++) { s = interpretPrintExp(npx('QUICK PRINT.prt', '0', '0', '9.70', '0 / 1', 'Pause'), P, mem, at(i)); out.push(...t.ingest(s).newRuns); }
  s = interpretPrintExp(npx('QUICK PRINT.prt', '6.20', '0.36', '5.73'), P, mem, at(16)); out.push(...t.ingest(s).newRuns);
  assert.equal(out.length, 0, 'aucun passage enregistré');
  assert.equal(s.printers[0].job.plannedM, 5.73); assert.equal(s.printers[0].diagnostic, 'ok');
});
test('PrintExp : vrai nouveau travail après la fin (le panneau avance) ⇒ transition acceptée', () => {
  const t = new Tracker(); const mem = {}; const at = i => T0 + i * 3e3; let out = [];
  out.push(...t.ingest(interpretPrintExp(npx('b 6.prt', '97.40', '10.50', '10.78'), P, mem, at(0))).newRuns);
  out.push(...t.ingest(interpretPrintExp(npx('b 6.prt', '97.62', '10.53', '10.78'), P, mem, at(1))).newRuns);
  for (let i = 0; i < 8; i++) out.push(...t.ingest(interpretPrintExp(npx('b 7.prt', (i * 2).toFixed(2), (i * 0.004).toFixed(3), '0.21'), P, mem, at(2 + i))).newRuns);
  const ends = out.filter(r => r.job_name === 'b 6.prt');
  assert.equal(ends.length, 1); assert.equal(ends[0].outcome, 'completed'); assert.equal(ends[0].planned_m, 10.78);
});


test('PrintExp: faster local sampling does not change other collector intervals', () => {
  const { PrintExpSource } = require('../collector/sources');
  const { DEFAULT_CFG } = require('../collector');
  const reader = cfg => new PrintExpSource({ printer:P, uia:{}, ...cfg }, '', {});
  assert.equal(DEFAULT_CFG.intervalSec, 3);
  assert.equal(DEFAULT_CFG.printExpIntervalSec, 1);
  assert.equal(reader({intervalSec:3}).intervalMs(), 1000);
  assert.equal(reader({printExpIntervalSec:2}).intervalMs(), 2000);
  assert.equal(reader({printExpIntervalSec:0.5}).intervalMs(), 1000);
  assert.equal(reader({printExpIntervalSec:'invalid'}).intervalMs(), 1000);
});

test('MD42: interrupted reader and transient free button preserve same physical run',()=>{
 const t=new Tracker(),mem={},jobs=[['MD42.prt',false]];
 const go=(s,o)=>t.ingest(interpretPrintExp(px2({jobs,size:'0.48 m X 5.63 m',...o}),P,mem,T0+s*1000));
 const a=go(0,{progress:'70.75%',length:'3.99 m'}),key=a.live[0].live_run_key;
 assert.ok(key);assert.equal(t.ingest(interpretPrintExp([],P,mem,T0+1000)).newRuns.length,0);
 const idle={free:true,busy:false,status:'Device Ready',progress:'0%',length:'0 m',jobs:[['OTHER.prt',true]]};
 for(const sec of [10,11,12,20])assert.equal(go(sec,idle).newRuns.length,0);
 const resume=go(21,{progress:'90%',length:'5.07 m'});assert.equal(resume.live[0].live_run_key,key);assert.equal(resume.newRuns.length,0);
 const stop={free:true,busy:false,status:'Device Ready',progress:'100%',length:'5.63 m',copies:'1 / 1',jobs:[['MD42.prt',true]]};
 assert.equal(go(22,stop).newRuns.length,0);const done=go(23,stop).newRuns;
 assert.equal(done.length,1);assert.equal(done[0].run_key,key);assert.equal(done[0].outcome,'completed');assert.equal(done[0].reported_m,5.63);assert.equal(done[0].needs_review,false);
 assert.equal(t.pending().length,1);
});
test('MD42: cleaning without an active print never creates a ghost run',()=>{
 const t=new Tracker(),mem={};
 for(const s of [0,1,2,3]){const r=t.ingest(interpretPrintExp(px2({busy:false,free:false,status:'Cleanning...',progress:'0%',length:'0 m'}),P,mem,T0+s*1000));assert.equal(r.newRuns.length,0);assert.equal(r.live[0].live_run_key,null);}
 assert.equal(mem.cur,undefined);
 for(const s of [4,5])assert.equal(t.ingest(interpretPrintExp(px2({busy:false,free:true,status:'Device Ready',progress:'0%',length:'0 m'}),P,mem,T0+s*1000)).newRuns.length,0);
 assert.equal(t.pending().length,0);
});

test('maintenance: pause, 30-minute cleaning, idle and restart keep frozen meters and active time',()=>{
 let t=new Tracker(),mem={};const jobs=[['MD_CLEAN.prt',false]];
 const go=(sec,o)=>t.ingest(interpretPrintExp(px2({jobs,size:'0.48 m X 10 m',...o}),P,mem,T0+sec*1000));
 const first=go(0,{progress:'40%',length:'4 m'}).live[0],key=first.live_run_key;
 assert.equal(go(3,{progress:'41%',length:'4.1 m'}).live[0].tracked_seconds,3);
 const pause=go(6,{busy:false,free:true,status:'Pause',progress:'0%',length:'0 m',jobs:[['OTHER.prt',true]]});
 assert.equal(pause.live[0].activity,'paused');assert.equal(pause.live[0].printed_m,4.1);assert.equal(pause.live[0].live_run_key,key);
 for(const sec of [10,70,600,1200,1800]){
   const clean=go(sec,{busy:false,free:true,status:'Cleanning...',progress:'100%',length:'99 m',size:'0.48 m X 99 m',copies:'1 / 1',jobs:[['OTHER.prt',true]]});
   assert.equal(clean.newRuns.length,0);assert.equal(clean.live[0].reader_diagnostic,'maintenance_cleaning');assert.equal(clean.live[0].printed_m,4.1);assert.equal(clean.live[0].progress,41);assert.equal(clean.live[0].tracked_seconds,3);
 }
 t=new Tracker(JSON.parse(JSON.stringify(t.state())));mem=JSON.parse(JSON.stringify(mem));
 for(const sec of [1810,1900,2000]){
   const idle=go(sec,{busy:false,free:true,status:'Device Ready',progress:'0%',length:'0 m',jobs:[['OTHER.prt',true]]});
   assert.equal(idle.newRuns.length,0);assert.equal(idle.live[0].live_run_key,key);assert.equal(idle.live[0].printed_m,4.1);
 }
 const resumed=go(2003,{progress:'42%',length:'4.2 m'});
 assert.equal(resumed.live[0].activity,'printing');assert.equal(resumed.live[0].live_run_key,key);assert.equal(resumed.live[0].tracked_seconds,3);
 assert.equal(go(2006,{progress:'43%',length:'4.3 m'}).live[0].tracked_seconds,6);
 const clean2=go(2010,{status:'Cleaning...',progress:'0%',length:'0 m',busy:false,free:false});
 assert.equal(clean2.newRuns.length,0);assert.equal(clean2.live[0].tracked_seconds,6);
 go(2100,{progress:'96%',length:'9.6 m'});
 const stop={free:true,busy:false,status:'Device Ready',progress:'100%',length:'10 m',copies:'1 / 1',jobs:[['MD_CLEAN.prt',true]]};
 assert.equal(go(2103,stop).newRuns.length,0);const done=go(2106,stop).newRuns;
 assert.equal(done.length,1);assert.equal(done[0].run_key,key);assert.equal(done[0].outcome,'completed');assert.equal(done[0].reported_m,10);assert.equal(done[0].raw.active_seconds,6);assert.equal(done[0].needs_review,false);assert.equal(t.pending().length,1);
});
test('maintenance: paused above 95% never finishes from unchanged idle or zero panel',()=>{
 const t=new Tracker(),mem={},jobs=[['MD95_CLEAN.prt',false]],go=(sec,o)=>t.ingest(interpretPrintExp(px2({jobs,size:'0.48 m X 10 m',...o}),P,mem,T0+sec*1000));
 const key=go(0,{progress:'97%',length:'9.7 m'}).live[0].live_run_key;
 go(3,{status:'Pause',busy:false,free:true,progress:'97%',length:'9.7 m'});
 for(const sec of [6,9,100,1800]){const a=go(sec,{status:'Device Ready',busy:false,free:true,progress:'97%',length:'9.7 m'});assert.equal(a.newRuns.length,0);assert.equal(a.live[0].live_run_key,key);}
 const a=go(1803,{progress:'98%',length:'9.8 m'});assert.equal(a.live[0].live_run_key,key);assert.equal(a.newRuns.length,0);
 const done={status:'Device Ready',busy:false,free:true,progress:'100%',length:'10 m',copies:'1 / 1',jobs:[['MD95_CLEAN.prt',true]]};
 go(1806,done);assert.equal(go(1809,done).newRuns[0].outcome,'completed');
});
test('maintenance: explicit cancellation after cleaning remains a real cancellation',()=>{
 const t=new Tracker(),mem={},jobs=[['MD_CANCEL_CLEAN.prt',false]],go=(sec,o)=>t.ingest(interpretPrintExp(px2({jobs,size:'0.48 m X 10 m',...o}),P,mem,T0+sec*1000));
 const key=go(0,{progress:'50%',length:'5 m'}).live[0].live_run_key;
 go(3,{status:'Cleaning...',busy:false,free:true,progress:'0%',length:'0 m'});
 const stop={status:'Aborted',busy:false,free:true,progress:'50%',length:'5 m'};
 go(300,stop);const r=go(303,stop).newRuns[0];assert.equal(r.run_key,key);assert.equal(r.outcome,'cancelled');assert.equal(r.reported_m,5);assert.equal(r.raw.explicit_cancel,true);
});

test('PrintExp caché : lecture de secours sans boutons ⇒ l\'impression continue, sans faux arrêt', () => {
  const rows = (progress, length, status, type) => [['1091', progress], ['1096', length], ['1095', '0.48 m X 5.85 m'], ['1094', '0/1'], ['1280', 'MD166.prt'], ['31028', status]].map(([id, name]) => ({ id, name, type, enabled: true, offscreen: false }));
  assert.equal(pxFields(rows('10%', '0.58 m', 'Printing...', 'Win32')).busy, true);
  assert.equal(pxFields(rows('10%', '0.58 m', 'Printing...', 'ControlType.Text')).busy, false);
  assert.equal(pxFields(rows('0%', '0 m', 'Device Ready', 'Win32')).busy, false);
});

test('MD166 : 1,75 m annulés, nettoyage, même fichier relancé ⇒ nouveau passage suivi, ancien gardé à vérifier', () => {
  let t = new Tracker(), mem = {}; const jobs = [['MD166.prt', false]];
  const go = (sec, o) => t.ingest(interpretPrintExp(px2({ jobs, size: '0.59 m X 5.85 m', ...o }), P, mem, T0 + sec * 1000));
  const at = (plan, pc) => ({ size: `0.59 m X ${plan} m`, progress: `${pc.toFixed(2)}%`, length: `${(plan * pc / 100).toFixed(2)} m` });
  const key = go(0, at(5.85, 29)).live[0].live_run_key; go(5, at(5.85, 29.98));
  go(10, { status: 'Cleaning...', busy: false, free: false, progress: '0%', length: '0 m' });
  // état sauvegardé puis programme redémarré (mise à jour) au milieu de la relance
  t = new Tracker(JSON.parse(JSON.stringify(t.state()))); mem = JSON.parse(JSON.stringify(mem));
  let runs = [], last; for (let i = 0; i < 20; i++) { last = go(900 + i * 5, at(4.22, 22.8 + i * 0.12)); runs.push(...last.newRuns); }
  assert.equal(runs.length, 1); assert.equal(runs[0].run_key, key); assert.equal(runs[0].reported_m, 1.75); assert.equal(runs[0].outcome, 'unknown'); assert.equal(runs[0].needs_review, true);
  assert.equal(last.live[0].activity, 'printing'); assert.notEqual(last.live[0].live_run_key, key); assert.equal(last.live[0].planned_m, 4.22); assert.ok(last.live[0].printed_m < 1.1); assert.equal(last.live[0].live_quality, 'consistent');
  go(2000, at(4.22, 97)); const stop = { ...at(4.22, 100), status: 'Device Ready', busy: false, free: true, copies: '1 / 1', jobs: [['MD166.prt', true]] };
  go(2003, stop); const end = go(2006, stop).newRuns; assert.equal(end.length, 1); assert.equal(end[0].outcome, 'completed'); assert.equal(end[0].reported_m, 4.22);
});
test('MD166 : compteur bas mais figé, ou qui remonte d\'un coup ⇒ même passage, aucune coupure', () => {
  const t = new Tracker(), mem = {}, jobs = [['A.prt', false]], go = (sec, pc) => t.ingest(interpretPrintExp(px2({ jobs, size: '0.59 m X 5 m', progress: `${pc}%`, length: `${(5 * pc / 100).toFixed(2)} m` }), P, mem, T0 + sec * 1000));
  const key = go(0, 28).live[0].live_run_key; let n = 0; for (let i = 0; i < 20; i++) n += go(5 + i * 5, 10).newRuns.length;
  const r = go(200, 40); assert.equal(n + r.newRuns.length, 0); assert.equal(r.live[0].live_run_key, key);
});
test('MD166 : programme mis à jour tard, 36 % de 4,22 m contre 29,98 % de 5,85 m ⇒ relance reconnue par les mètres', () => {
  const t = new Tracker(), mem = {}, jobs = [['MD166.prt', false]], go = (sec, o) => t.ingest(interpretPrintExp(px2({ jobs, ...o }), P, mem, T0 + sec * 1000));
  const at = (plan, pc) => ({ size: `0.59 m X ${plan} m`, progress: `${pc.toFixed(2)}%`, length: `${(plan * pc / 100).toFixed(2)} m` });
  const key = go(0, at(5.85, 29)).live[0].live_run_key; go(5, at(5.85, 29.98)); go(10, { status: 'Cleaning...', busy: false, free: false, progress: '0%', length: '0 m' });
  let runs = [], last; for (let i = 0; i < 60; i++) { last = go(900 + i, at(4.22, 36 + Math.floor(i / 6) * 0.12)); runs.push(...last.newRuns); }
  assert.equal(runs.length, 1); assert.equal(runs[0].reported_m, 1.75); assert.equal(last.live[0].activity, 'printing'); assert.notEqual(last.live[0].live_run_key, key); assert.ok(last.live[0].printed_m < 1.6);
});
