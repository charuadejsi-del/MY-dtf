'use strict';
// NEXUS CHRONOS LIVE — ZKTeco collector integrated in debieb Graphic (main process).
// ZKTeco → ADMS receiver → encrypted local journal → durable sync queue → Supabase (station token).
// Independent of the signed-in employee: it never uses a personal JWT except once, to enrol the station.
// Any failure stays inside this module: PrintExp and the production UI are never stopped by it.
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const net = require('node:net');
const path = require('node:path');
const os = require('node:os');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { randomBytes } = require('node:crypto');
const { createReceiver, durableSave, recordKey } = require('./adms');
const { createSync, createSecretStore, enrollWithSession, rpc } = require('./sync');
const pilot = require('./pilot-import');
const { createRecovery } = require('./recovery');
const run = promisify(execFile);

const SUPABASE_URL = 'https://rgvstogngayhbyvijrbd.supabase.co';
const SUPABASE_KEY = 'sb_publishable_59GBDPq_jj4kVlKNBAIcfA_c03u3zbu'; // public, no secret
const DEFAULTS = Object.freeze({ enabled: false, serial: '', deviceIp: '192.168.1.11', listenIp: '192.168.1.20', port: 8082, label: 'Atelier' });
const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
const POWERSHELL = () => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

function validateConfig(c) {
  const errors = [];
  if (!/^[A-Za-z0-9]{6,32}$/.test(String(c.serial || ''))) errors.push('serial');
  if (!IPV4.test(String(c.deviceIp || ''))) errors.push('deviceIp');
  if (!IPV4.test(String(c.listenIp || ''))) errors.push('listenIp');
  if (!Number.isInteger(c.port) || c.port < 1 || c.port > 65535) errors.push('port');
  if (typeof c.label !== 'string' || !c.label.trim() || c.label.length > 60) errors.push('label');
  return errors;
}
function sanitizeConfig(input, prev = DEFAULTS) {
  const c = { ...prev };
  if (input && typeof input === 'object') {
    for (const k of ['serial', 'deviceIp', 'listenIp', 'label']) if (typeof input[k] === 'string') c[k] = input[k].trim().slice(0, 64);
    if (input.port !== undefined) c.port = Number(input.port);
    if (typeof input.enabled === 'boolean') c.enabled = input.enabled;
  }
  return c;
}
// Visual state: never "green" just because the process runs.
function health({ enabled, phase, lastContact, sync, nowMs = Date.now() }) {
  if (!enabled) return 'gray';
  if (phase === 'error' || phase === 'stopped') return 'red';
  if (phase !== 'listening') return 'orange';
  if (sync?.authBlocked) return 'red';
  const fresh = lastContact && nowMs - Date.parse(lastContact) < 3 * 60000;
  const queued = (sync?.pending || 0) + (sync?.retry || 0) + (sync?.sending || 0);
  return fresh && !sync?.lastError && queued === 0 ? 'green' : 'orange';
}

async function portOwner(port) {
  try {
    const script = `$c=Get-NetTCPConnection -LocalPort ${Number(port)} -State Listen -ErrorAction SilentlyContinue|Select-Object -First 1; if($c){$p=Get-Process -Id $c.OwningProcess -ErrorAction SilentlyContinue; [Console]::WriteLine((@{pid=$c.OwningProcess;name=$p.ProcessName;path=$p.Path}|ConvertTo-Json -Compress))}`;
    const { stdout } = await run(POWERSHELL(), ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 10000 });
    const o = stdout.trim() ? JSON.parse(stdout.trim()) : null;
    if (!o) return null;
    return { pid: Number(o.pid), name: String(o.name || ''), path: String(o.path || ''), isPilot: /NEXUS[ -]Attendance[ -]Pilot/i.test(String(o.name || '') + ' ' + String(o.path || '')), isSelf: Number(o.pid) === process.pid };
  } catch { return null; }
}
function portFree(host, port) {
  return new Promise(resolve => { const s = net.createServer(); s.once('error', e => resolve(e.code || 'error')); s.listen(port, host, () => s.close(() => resolve(null))); });
}
function tcpReach(host, port = 4370, timeout = 2500) {
  return new Promise(resolve => { const t0 = Date.now(); const s = net.connect({ host, port, timeout }); const done = ok => { s.destroy(); resolve({ ok, ms: Date.now() - t0 }); }; s.once('connect', () => done(true)); s.once('timeout', () => done(false)); s.once('error', () => done(false)); });
}

function createChronosLive({ app, safeStorage, notify = () => {} }) {
  const root = path.join(app.getPath('userData'), 'chronos');
  const cfgPath = path.join(root, 'config.json'), journal = path.join(root, 'journal');
  const secrets = createSecretStore(path.join(root, 'station-v1.dpapi'), safeStorage);
  const certCommand = Buffer.from(fs.readFileSync(path.join(__dirname, 'certificate.ps1'), 'utf8'), 'utf16le').toString('base64');
  let config = { ...DEFAULTS }, receiver = null, sync = null, phase = 'disabled', lastError = null, owner = null, busy = false, retryTimer = null;
  let enrolled = false, startedAt = null, recovery = null;
  const recent = [], rx = new Map(), latency = [], logLines = [];
  const counters = { day: null, received: 0, synced: 0, duplicates: 0 };
  const cpu0 = { t: Date.now(), u: process.cpuUsage() };

  function log(msg) { logLines.push(new Date().toISOString() + ' ' + msg); if (logLines.length > 300) logLines.splice(0, logLines.length - 300); }
  function today() { const d = new Date(Date.now() + 3600000).toISOString().slice(0, 10); if (counters.day !== d) Object.assign(counters, { day: d, received: 0, synced: 0, duplicates: 0 }); }
  function loadConfig() { try { config = sanitizeConfig(JSON.parse(fs.readFileSync(cfgPath, 'utf8'))); } catch { config = { ...DEFAULTS }; } }
  async function saveConfig() { await fsp.mkdir(root, { recursive: true }); const tmp = cfgPath + '.tmp'; await fsp.writeFile(tmp, JSON.stringify(config, null, 1)); await fsp.rename(tmp, cfgPath); }

  async function temporaryCertificate() {
    const folder = await fsp.mkdtemp(path.join(os.tmpdir(), 'chronos-'));
    const pfxPath = path.join(folder, 'server.pfx'), passphrase = randomBytes(32).toString('hex');
    try {
      await run(POWERSHELL(), ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', certCommand],
        { windowsHide: true, timeout: 30000, env: { ...process.env, NEXUS_PFX_PATH: pfxPath, NEXUS_PFX_PASSWORD: passphrase, NEXUS_LISTEN_IP: config.listenIp } });
      return { pfx: await fsp.readFile(pfxPath), passphrase };
    } catch { throw Object.assign(Error('certificate'), { code: 'certificate' }); }
    finally { await fsp.rm(folder, { recursive: true, force: true }); }
  }

  async function save(sn, rows) {
    const r = await durableSave(journal, safeStorage, sn, rows, { verify: true });
    today(); counters.received += r.inserted; counters.duplicates += r.duplicates;
    const now = Date.now();
    for (const row of rows) {
      const key = recordKey(sn, row);
      if (!rx.has(key)) rx.set(key, { rx: now, at: Date.parse(row.at) });
      recent.unshift({ key, pin: row.pin, at: row.at, rx: new Date(now).toISOString() });
    }
    if (recent.length > 50) recent.length = 50;
    if (rx.size > 2000) rx.clear();
    sync?.kick();
    return r;
  }

  // Read the verified existing local journal once per recovery request.
  // Never count names, biometrics, other devices, or unverified files.
  async function loadRecoveryLocal(serial, from, to, consume) {
    let names;
    try { names = await fsp.readdir(journal); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
    const batch = [];
    for (const name of names) {
      if (!/^[a-f0-9]{64}\.dpapi$/.test(name)) continue;
      const file = path.join(journal, name), stat = await fsp.lstat(file);
      if (!stat.isFile() || stat.size < 1 || stat.size > 16384) throw Error('journal_unverified');
      const row = JSON.parse(safeStorage.decryptString(await fsp.readFile(file)));
      if (recordKey(row.serial,row)+'.dpapi'!==name) throw Error('journal_unverified');
      if (row.serial!==serial) continue;
      const d = String(row.localTime||'').slice(0,10);
      if (d>=from&&d<=to) batch.push(row);
      if (batch.length>=200) consume(batch.splice(0));
    }
    if(batch.length) consume(batch);
  }

  function ensureSync() {
    if (sync) return;
    sync = createSync({
      journalDir: journal, statePath: path.join(root, 'sync-v1.dpapi'), secrets, safeStorage, recordKey,
      version: app.getVersion(), receiverState: () => receiver ? {...receiver.state, recovery:recovery?.status()||null} : null,
      onConfirmed: keys => { today(); counters.synced += keys.length; const now = Date.now(); for (const k of keys) { const t = rx.get(k); if (t) { latency.push(now - t.rx); rx.delete(k); } } if (latency.length > 500) latency.splice(0, latency.length - 500); },
    });
    sync.start();
  }

  async function start() {
    clearTimeout(retryTimer); retryTimer = null;
    if (busy || receiver || !config.enabled) return;
    busy = true; phase = 'starting'; lastError = null; owner = null;
    try {
      if (validateConfig(config).length) throw Object.assign(Error('config'), { code: 'config' });
      if (!safeStorage.isEncryptionAvailable()) throw Object.assign(Error('encryption'), { code: 'encryption' });
      const busyPort = await portFree(config.listenIp, config.port);
      if (busyPort === 'EADDRINUSE') { owner = await portOwner(config.port); throw Object.assign(Error('port_busy'), { code: 'port_busy' }); }
      if (busyPort) throw Object.assign(Error(busyPort), { code: busyPort === 'EADDRNOTAVAIL' ? 'listen_ip_absent' : busyPort });
      const tls = await temporaryCertificate();
      try {
        const serial = config.serial;
        const queue = createRecovery({ log, loadLocal: (from,to,consume)=>loadRecoveryLocal(serial,from,to,consume) });
        const next = createReceiver({ serial: config.serial, host: config.listenIp, device: config.deviceIp, port: config.port, tls, acknowledge: true, save, query: queue });
        await next.start(); receiver = next; recovery = queue;
        if (enrolled) recovery.request(2);
      } finally { tls.pfx.fill(0); }
      ensureSync(); phase = 'listening'; startedAt = new Date().toISOString(); log('collector started');
    } catch (e) {
      phase = 'error'; lastError = e.code || 'start_failed'; log('start failed: ' + lastError);
      // The network card may not be ready at boot: retry calmly, except for conflicts that need a human.
      // A busy port (another collector, e.g. the old pilot) is retried every 60 s instead of leaving the collector stopped.
      if (config.enabled && !['config', 'encryption'].includes(lastError)) retryTimer = setTimeout(() => void start(), lastError === 'port_busy' ? 60000 : 30000);
    } finally { busy = false; }
  }
  async function stop(reason = 'stopped') {
    clearTimeout(retryTimer); retryTimer = null;
    const r = receiver; receiver = null; recovery = null;
    if (r) { try { await r.stop(); } catch {} log('collector stopped: ' + reason); }
    phase = config.enabled ? 'stopped' : 'disabled';
  }

  // Admin check through Supabase with the caller's own session (cached 5 min).
  const verified = new Map();
  async function requireAdmin(accessToken) {
    if (typeof accessToken !== 'string' || accessToken.length < 20 || accessToken.length > 8000) throw Error('admin_required');
    const hit = verified.get(accessToken); if (hit && hit > Date.now()) return;
    const role = await rpc(fetch, { url: SUPABASE_URL, anonKey: SUPABASE_KEY }, 'dtf_my_role', {}, accessToken).catch(() => null);
    if (role !== 'admin') throw Error('admin_required');
    verified.clear(); verified.set(accessToken, Date.now() + 300000);
  }

  function status() {
    const s = sync ? sync.status() : null, st = receiver?.state || {};
    const sorted = [...latency].sort((a, b) => a - b), pct = p => sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : null;
    const u = process.cpuUsage(cpu0.u), el = Math.max(1, Date.now() - cpu0.t) * 1000;
    today();
    return {
      config: { ...config }, phase, lastError, owner, enrolled, startedAt,
      color: health({ enabled: config.enabled, phase, lastContact: st.lastContact, sync: s }),
      device: { lastContact: st.lastContact || null, lastAttendance: st.lastAttendance || null, tlsFailures: st.tlsFailures || 0, rejected: st.rejected || 0, biometricRefusals: st.biometricRefusals || 0, discarded: {...(st.discarded||{})}, discardedRecords: st.discardedRecords || 0, lastDiscard: st.lastDiscard || null, polls: st.polls||0, optionsSent: st.optionsSent||0, requests:{...st.requests}, failures:{...st.failures}, lastReject:st.lastReject||null, lastShape:st.lastShape||null },
      sync: s && { pending: s.pending + s.retry + s.sending, confirmed: s.confirmed, rejected: s.rejected + s.quarantine, lastSyncOk: s.lastSyncOk, lastError: s.lastError, authBlocked: s.authBlocked, serverMode: s.serverMode, clockSkewMs: s.clockSkewMs },
      recovery: recovery?.status() || null,
      today: { ...counters }, latencyMs: { p50: pct(0.5), p95: pct(0.95), p99: pct(0.99), n: sorted.length },
      recent: recent.slice(0, 30).map(r => ({ pin: r.pin, at: r.at, rx: r.rx, sync: sync?.stateOf(r.key) || 'local' })),
      resources: { rssMb: Math.round(process.memoryUsage().rss / 1048576), cpuPct: Math.round(((u.user + u.system) / el) * 1000) / 10 },
    };
  }

  return {
    async init() {
      loadConfig();
      try { enrolled = !!(await secrets.read()); } catch { enrolled = false; lastError = 'credentials_unreadable'; }
      if (enrolled) ensureSync();
      if (config.enabled) await start(); else phase = 'disabled';
    },
    status,
    logs: () => logLines.slice(-200),
    async setConfig(token, input) {
      await requireAdmin(token);
      const next = sanitizeConfig(input, config), errors = validateConfig(next);
      if (errors.length) return { ok: false, errors };
      const restart = receiver && ['serial', 'deviceIp', 'listenIp', 'port'].some(k => next[k] !== config[k]);
      config = { ...next, enabled: config.enabled }; await saveConfig();
      if (restart) { await stop('config'); await start(); }
      return { ok: true, status: status() };
    },
    async setEnabled(token, on) {
      await requireAdmin(token);
      if (on && validateConfig(config).length) return { ok: false, errors: validateConfig(config) };
      config.enabled = !!on; await saveConfig();
      if (on) { await start(); if (enrolled) sync?.kick(); }
      else { await stop('disabled'); notify('تم إيقاف استقبال البصمات', 'NEXUS CHRONOS LIVE معطّل — البصمات المحلية محفوظة'); }
      return { ok: true, status: status() };
    },
    async restart(token) { await requireAdmin(token); await stop('restart'); await start(); return status(); },
    async syncNow(token) { await requireAdmin(token); if (!sync) throw Error('not_enrolled'); await sync.syncOnce(); return status(); },
    async recoverAttendance(token, days) {
      await requireAdmin(token);
      if (!enrolled) throw Error('not_enrolled');
      if (!receiver || !recovery) throw Error('collector_not_listening');
      return recovery.request(days);
    },
    async testConfig() {
      const errors = validateConfig(config);
      const port = receiver ? 'in_use_by_this_program' : await portFree(config.listenIp, config.port);
      return { errors, port, owner: port === 'EADDRINUSE' ? await portOwner(config.port) : null, encryption: safeStorage.isEncryptionAvailable() };
    },
    async testConnection() {
      const st = receiver?.state || {};
      const reach = IPV4.test(config.deviceIp) ? await tcpReach(config.deviceIp) : { ok: false };
      let cloud = false; try { const r = await fetch(SUPABASE_URL + '/auth/v1/health', { headers: { apikey: SUPABASE_KEY }, signal: AbortSignal.timeout(5000) }); cloud = r.ok; } catch {}
      return { deviceReachable: reach.ok, deviceMs: reach.ms, lastContact: st.lastContact || null, listening: !!st.listening, supabase: cloud };
    },
    async enroll(token, label) {
      await requireAdmin(token);
      if (validateConfig(config).includes('serial')) throw Error('serial');
      await enrollWithSession({ url: SUPABASE_URL, anonKey: SUPABASE_KEY, accessToken: token, serial: config.serial, label: label || config.label, secrets });
      enrolled = true; ensureSync(); sync.kick(); recovery?.request(2); log('station enrolled');
      return status();
    },
    diagnostic() {
      const s = status();
      return { generatedAt: new Date().toISOString(), version: app.getVersion(), platform: process.platform + ' ' + os.release(), phase: s.phase, color: s.color, lastError: s.lastError,
        config: { deviceIp: s.config.deviceIp, listenIp: s.config.listenIp, port: s.config.port, enabled: s.config.enabled, serialSet: !!s.config.serial },
        enrolled: s.enrolled, device: { ...s.device }, sync: s.sync, recovery: s.recovery, today: s.today, latencyMs: s.latencyMs, resources: s.resources,
        portOwner: s.owner && { name: s.owner.name, isPilot: s.owner.isPilot }, logs: logLines.slice(-100).map(l => l.replace(/\b\d{6,}\b/g, '…')) };
    },
    // ---- migration from the standalone pilot (explicit admin actions only) ----
    async pilotInspect() {
      const info = await pilot.inspect(app.getPath('appData'));
      if (info.found && info.hasKey) { try { info.pending = await pilot.pilotPending(info.dir, await pilot.pilotKey(info.dir)); } catch (e) { info.pendingError = e.message; } }
      info.portOwner = await portOwner(config.port);
      return info;
    },
    async pilotImport(token) {
      await requireAdmin(token);
      const appData = app.getPath('appData'), info = await pilot.inspect(appData);
      if (!info.found || !info.journal) return { ok: false, reason: 'no_pilot_journal' };
      const backupDir = await pilot.backup(appData, root);
      const key = await pilot.pilotKey(info.dir);
      const res = await pilot.importJournal({ appData, key, targetDir: journal, safeStorage, recordKey, durableSave, serial: config.serial || null });
      key.fill(0); log(`pilot import: ${res.imported} new, ${res.duplicates} known, ${res.failed} failed of ${res.total}`);
      sync?.kick();
      return { ok: res.failed === 0 && res.imported + res.duplicates + res.foreign === res.total, backupDir, ...res };
    },
    async pilotStop(token, confirm) {
      await requireAdmin(token);
      if (confirm !== true) return { ok: false, reason: 'confirmation_required' };
      const o = await portOwner(config.port);
      if (!o) return { ok: true, reason: 'port_already_free' };
      if (!o.isPilot || o.isSelf) return { ok: false, reason: 'unknown_process', owner: { name: o.name } }; // never stop an unknown process
      await run('taskkill', ['/PID', String(o.pid), '/T', '/F'], { windowsHide: true, timeout: 10000 });
      log('pilot collector stopped by admin');
      return { ok: true };
    },
    async pilotDisableAutostart(token, confirm) {
      await requireAdmin(token);
      if (confirm !== true) return { ok: false, reason: 'confirmation_required' };
      const script = "$k='HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'; $v=Get-ItemProperty -Path $k; $r=@(); foreach($p in $v.PSObject.Properties){ if($p.Name -notlike 'PS*' -and [string]$p.Value -match 'NEXUS[ -]Attendance[ -]Pilot'){ Remove-ItemProperty -Path $k -Name $p.Name; $r+=$p.Name } }; [Console]::WriteLine(($r -join ';'))";
      const { stdout } = await run(POWERSHELL(), ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 10000 });
      log('pilot autostart removed: ' + (stdout.trim() || 'none'));
      return { ok: true, removed: stdout.trim() ? stdout.trim().split(';') : [] };
    },
    async shutdown() { await stop('quit'); sync?.stop(); },
  };
}

module.exports = { createChronosLive, validateConfig, sanitizeConfig, health, portFree, DEFAULTS };
