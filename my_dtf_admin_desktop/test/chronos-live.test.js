'use strict';
// Synthetic data only.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path'), net = require('node:net');
const { createCipheriv, randomBytes, createHash } = require('node:crypto');
const { validateConfig, sanitizeConfig, health, portFree, DEFAULTS } = require('../chronos/live');
const pilot = require('../chronos/pilot-import');
const { durableSave, recordKey } = require('../chronos/adms');

test('configuration is validated strictly and never enabled implicitly', () => {
  const ok = { ...DEFAULTS, serial: 'TESTSN0001' };
  assert.deepEqual(validateConfig(ok), []);
  assert.deepEqual(validateConfig({ ...ok, deviceIp: '192.168.1.300', port: 70000, serial: 'x' }).sort(), ['deviceIp', 'port', 'serial']);
  const s = sanitizeConfig({ port: '8082', serial: ' TESTSN0001 ', enabled: 'yes', extra: 1 });
  assert.equal(s.port, 8082); assert.equal(s.serial, 'TESTSN0001'); assert.equal(s.enabled, false); assert.equal(s.extra, undefined);
  assert.equal(DEFAULTS.enabled, false);
});

test('status colour reflects real communication, not just a running process', () => {
  const now = Date.parse('2026-12-19T08:00:00Z'), fresh = '2026-12-19T07:59:00Z', old = '2026-12-19T07:40:00Z';
  const clean = { pending: 0, retry: 0, sending: 0 };
  assert.equal(health({ enabled: false, phase: 'listening' }), 'gray');
  assert.equal(health({ enabled: true, phase: 'error' }), 'red');
  assert.equal(health({ enabled: true, phase: 'listening', lastContact: fresh, sync: clean, nowMs: now }), 'green');
  assert.equal(health({ enabled: true, phase: 'listening', lastContact: old, sync: clean, nowMs: now }), 'orange');
  assert.equal(health({ enabled: true, phase: 'listening', lastContact: fresh, sync: { ...clean, pending: 3 }, nowMs: now }), 'orange');
  assert.equal(health({ enabled: true, phase: 'listening', lastContact: fresh, sync: { ...clean, authBlocked: true }, nowMs: now }), 'red');
});

test('an occupied ADMS port is detected before starting', async () => {
  const s = net.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const port = s.address().port;
  try { assert.equal(await portFree('127.0.0.1', port), 'EADDRINUSE'); }
  finally { await new Promise(r => s.close(r)); }
  assert.equal(await portFree('127.0.0.1', port), null);
});

// Build a synthetic pilot folder encrypted exactly like Chromium os_crypt v10.
async function fakePilot(records) {
  const appData = await fs.mkdtemp(path.join(os.tmpdir(), 'pilot-')), dir = pilot.pilotDir(appData), key = randomBytes(32);
  await fs.mkdir(path.join(dir, 'journal'), { recursive: true });
  const blob = Buffer.concat([Buffer.from('DPAPI'), Buffer.from('fake-dpapi:' + key.toString('base64'))]);
  await fs.writeFile(path.join(dir, 'Local State'), JSON.stringify({ os_crypt: { encrypted_key: blob.toString('base64') } }));
  const enc = text => { const n = randomBytes(12), c = createCipheriv('aes-256-gcm', key, n); const b = Buffer.concat([c.update(text, 'utf8'), c.final()]); return Buffer.concat([Buffer.from('v10'), n, b, c.getAuthTag()]); };
  for (const r of records) await fs.writeFile(path.join(dir, 'journal', recordKey(r.serial, r) + '.dpapi'), enc(JSON.stringify(r)));
  await fs.writeFile(path.join(dir, 'sync-state-v1.dpapi'), enc(JSON.stringify({ a: { s: 'confirmed' }, b: { s: 'retry' } })));
  const unprotect = async b => Buffer.from(b.toString().replace('fake-dpapi:', ''), 'base64');
  return { appData, dir, key, enc, unprotect };
}
const safeStorage = { isEncryptionAvailable: () => true, encryptString: s => Buffer.from('ENC:' + Buffer.from(s).toString('base64')), decryptString: b => Buffer.from(b.toString().slice(4), 'base64').toString() };
const rec = (pin, at, serial = 'TESTSN0001') => ({ serial, pin, localTime: 'x', at, status: 0, verify: 1 });

test('pilot migration: inspect, back up, decrypt, verify and re-encrypt without touching the source', async () => {
  const records = [rec('901', '2026-12-10T07:00:00.000Z'), rec('901', '2026-12-10T15:00:00.000Z'), rec('902', '2026-12-10T07:05:00.000Z', 'OTHERSN001')];
  const f = await fakePilot(records);
  const info = await pilot.inspect(f.appData);
  assert.equal(info.found, true); assert.equal(info.journal, 3); assert.equal(info.hasKey, true);
  const key = await pilot.pilotKey(f.dir, f.unprotect);
  assert.equal(await pilot.pilotPending(f.dir, key), 1);
  const before = (await fs.readdir(path.join(f.dir, 'journal'))).sort();
  const target = await fs.mkdtemp(path.join(os.tmpdir(), 'target-'));
  const backupDir = await pilot.backup(f.appData, target);
  assert.equal((await fs.readdir(path.join(backupDir, 'journal'))).length, 3);
  const res = await pilot.importJournal({ appData: f.appData, key, targetDir: path.join(target, 'journal'), safeStorage, recordKey, durableSave, serial: 'TESTSN0001' });
  assert.deepEqual(res, { total: 3, imported: 2, duplicates: 0, failed: 0, foreign: 1 });
  const again = await pilot.importJournal({ appData: f.appData, key, targetDir: path.join(target, 'journal'), safeStorage, recordKey, durableSave, serial: 'TESTSN0001' });
  assert.equal(again.imported, 0); assert.equal(again.duplicates, 2);
  // Same deterministic keys as the pilot: server-side deduplication still applies.
  assert.deepEqual((await fs.readdir(path.join(target, 'journal'))).sort(), before.filter(n => records.slice(0, 2).some(r => recordKey(r.serial, r) + '.dpapi' === n)).sort());
  assert.deepEqual((await fs.readdir(path.join(f.dir, 'journal'))).sort(), before, 'pilot journal untouched');
});

test('pilot migration rejects tampered or corrupt entries', async () => {
  const f = await fakePilot([rec('901', '2026-12-10T07:00:00.000Z')]);
  const key = await pilot.pilotKey(f.dir, f.unprotect);
  const name = (await fs.readdir(path.join(f.dir, 'journal')))[0];
  const buf = await fs.readFile(path.join(f.dir, 'journal', name)); buf[buf.length - 1] ^= 1;
  await fs.writeFile(path.join(f.dir, 'journal', name), buf);
  await fs.writeFile(path.join(f.dir, 'journal', 'a'.repeat(64) + '.dpapi'), f.enc(JSON.stringify(rec('903', '2026-12-10T08:00:00.000Z'))));
  const target = await fs.mkdtemp(path.join(os.tmpdir(), 'target-'));
  const res = await pilot.importJournal({ appData: f.appData, key, targetDir: target, safeStorage, recordKey, durableSave, serial: null });
  assert.equal(res.failed, 2); assert.equal(res.imported, 0);
  assert.throws(() => pilot.decryptV10(Buffer.from('v11xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'), key));
});

test('lifecycle: disabled by default, admin-only changes, activation errors are contained, deactivation keeps data', async () => {
  const { createChronosLive } = require('../chronos/live');
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'live-'));
  const app = { getPath: k => (k === 'userData' ? userData : os.tmpdir()), getVersion: () => '0.0.0-test' };
  const realFetch = global.fetch; const notes = [];
  global.fetch = async (url, init) => ({ ok: true, status: 200, json: async () => (init.headers.Authorization === 'Bearer admin-session-token-xyz' ? 'admin' : 'printer') });
  const live = createChronosLive({ app, safeStorage, notify: (t) => notes.push(t) });
  try {
    await live.init();
    assert.equal(live.status().phase, 'disabled'); assert.equal(live.status().color, 'gray');
    await assert.rejects(live.setEnabled('printer-session-token-xyz', true), /admin_required/);
    assert.equal((await live.setConfig('admin-session-token-xyz', { serial: 'bad' })).ok, false);
    assert.equal((await live.setConfig('admin-session-token-xyz', { serial: 'TESTSN0001', listenIp: '127.0.0.1', deviceIp: '127.0.0.1', port: 0 })).ok, false, 'port 0 refused');
    assert.equal((await live.setConfig('admin-session-token-xyz', { serial: 'TESTSN0001', listenIp: '127.0.0.1', deviceIp: '127.0.0.1', port: 18082 })).ok, true);
    const on = await live.setEnabled('admin-session-token-xyz', true);
    assert.equal(on.ok, true);
    // No PowerShell certificate on this CI runner: the failure is reported, never thrown to the app.
    assert.ok(['listening', 'error'].includes(live.status().phase));
    const off = await live.setEnabled('admin-session-token-xyz', false);
    assert.equal(off.status.phase, 'disabled'); assert.equal(off.status.color, 'gray');
    assert.equal(notes.length, 1);
    const saved = JSON.parse(await fs.readFile(path.join(userData, 'chronos', 'config.json'), 'utf8'));
    assert.equal(saved.enabled, false); assert.equal(saved.serial, 'TESTSN0001');
    const d = live.diagnostic();
    assert.equal(JSON.stringify(d).includes('TESTSN0001'), false, 'diagnostic hides the serial');
  } finally { await live.shutdown(); global.fetch = realFetch; }
});
