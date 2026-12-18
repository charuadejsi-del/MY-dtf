'use strict';
// NEXUS CHRONOS LIVE — read-only migration from the standalone "NEXUS Attendance Pilot".
// The pilot encrypted its journal with Electron safeStorage (Chromium os_crypt "v10":
// AES-256-GCM, key in its own "Local State", protected by Windows DPAPI for the same user).
// Nothing is modified or deleted in the pilot folder: files are backed up, decrypted,
// verified against their deterministic key, then re-encrypted with this program's safeStorage.
const fs = require('node:fs/promises');
const path = require('node:path');
const { createDecipheriv } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const run = promisify(execFile);
const KEY_FILE = /^[a-f0-9]{64}\.dpapi$/;

const pilotDir = appData => path.join(appData, 'NEXUS Attendance Pilot');

async function dpapiUnprotect(blob) {
  const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = 'Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String($env:NEXUS_BLOB); $p=[Security.Cryptography.ProtectedData]::Unprotect($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::WriteLine([Convert]::ToBase64String($p))';
  const { stdout } = await run(exe, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
    { windowsHide: true, timeout: 15000, maxBuffer: 100000, env: { ...process.env, NEXUS_BLOB: blob.toString('base64') } });
  return Buffer.from(stdout.trim(), 'base64');
}

async function pilotKey(dir, unprotect = dpapiUnprotect) {
  const state = JSON.parse(await fs.readFile(path.join(dir, 'Local State'), 'utf8'));
  const raw = Buffer.from(String(state?.os_crypt?.encrypted_key || ''), 'base64');
  if (raw.length < 6 || raw.subarray(0, 5).toString() !== 'DPAPI') throw Error('pilot_key_format');
  const key = await unprotect(raw.subarray(5));
  if (key.length !== 32) throw Error('pilot_key_length');
  return key;
}

function decryptV10(buf, key) {
  if (buf.length < 3 + 12 + 16 || buf.subarray(0, 3).toString() !== 'v10') throw Error('pilot_cipher_format');
  const nonce = buf.subarray(3, 15), tag = buf.subarray(buf.length - 16), body = buf.subarray(15, buf.length - 16);
  const d = createDecipheriv('aes-256-gcm', key, nonce); d.setAuthTag(tag);
  return Buffer.concat([d.update(body), d.final()]).toString('utf8');
}

async function inspect(appData) {
  const dir = pilotDir(appData), out = { found: false, dir, journal: 0, hasKey: false, hasStation: false, hasSyncState: false };
  try { await fs.access(dir); out.found = true; } catch { return out; }
  try { out.journal = (await fs.readdir(path.join(dir, 'journal'))).filter(n => KEY_FILE.test(n)).length; } catch {}
  for (const [k, f] of [['hasKey', 'Local State'], ['hasStation', 'station-v1.dpapi'], ['hasSyncState', 'sync-state-v1.dpapi']]) {
    try { await fs.access(path.join(dir, f)); out[k] = true; } catch {}
  }
  return out;
}

// Pending (non-confirmed) events according to the pilot's own sync state.
async function pilotPending(dir, key) {
  try {
    const st = JSON.parse(decryptV10(await fs.readFile(path.join(dir, 'sync-state-v1.dpapi')), key));
    return Object.values(st).filter(v => v && v.s !== 'confirmed').length;
  } catch (e) { if (e.code === 'ENOENT') return null; throw Error('pilot_sync_state_unreadable'); }
}

async function backup(appData, targetRoot, now = Date.now) {
  const src = pilotDir(appData), dst = path.join(targetRoot, 'pilot-backup-' + new Date(now()).toISOString().replace(/[:.]/g, '-'));
  await fs.mkdir(dst, { recursive: true });
  await fs.cp(path.join(src, 'journal'), path.join(dst, 'journal'), { recursive: true, errorOnExist: false, force: false });
  for (const f of ['Local State', 'sync-state-v1.dpapi']) await fs.copyFile(path.join(src, f), path.join(dst, f)).catch(() => {});
  return dst;
}

async function importJournal({ appData, key, targetDir, safeStorage, recordKey, durableSave, serial }) {
  const src = path.join(pilotDir(appData), 'journal');
  const names = (await fs.readdir(src)).filter(n => KEY_FILE.test(n));
  const res = { total: names.length, imported: 0, duplicates: 0, failed: 0, foreign: 0 };
  for (const name of names) {
    try {
      const st = await fs.lstat(path.join(src, name));
      if (!st.isFile() || st.size < 1 || st.size > 16384) throw Error('invalid');
      const r = JSON.parse(decryptV10(await fs.readFile(path.join(src, name)), key));
      if (recordKey(r.serial, r) + '.dpapi' !== name) throw Error('integrity');
      if (serial && r.serial !== serial) { res.foreign++; continue; }
      const { serial: sn, ...record } = r;
      const out = await durableSave(targetDir, safeStorage, sn, [record], { verify: true });
      res.imported += out.inserted; res.duplicates += out.duplicates;
    } catch { res.failed++; }
  }
  return res;
}

module.exports = { pilotDir, pilotKey, decryptV10, inspect, pilotPending, backup, importJournal, dpapiUnprotect };
