'use strict';
// Relais des fichiers prêts : R2 (Cloudflare) n'est qu'un passage. Le PC de l'atelier télécharge chaque fichier
// dans son dossier « Commandes » (nom « MD125 … » reconnu par PrintExp), puis la page demande sa suppression de R2.
// R2 reste ainsi presque vide → offre gratuite. Rien n'est supprimé de R2 tant que le fichier n'est pas complet ici.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

const FILES_HOSTS = ['mydtf-files.mydtf.workers.dev'];

class Relay {
  constructor(app, collector) {
    this.app = app; this.collector = collector;
    this.cfgFile = path.join(app.getPath('userData'), 'relay.json');
    this.last = null; this.lastErr = null; this.count = 0;
    this.load();
  }
  defaultFolder() {
    const d = 'D:\\';
    try { if (process.platform === 'win32' && fs.existsSync(d)) return path.join(d, 'MyDTF', 'Commandes'); } catch (_) {}
    return path.join(this.app.getPath('documents'), 'MyDTF', 'Commandes');
  }
  load() {
    let c = {};
    try { c = JSON.parse(fs.readFileSync(this.cfgFile, 'utf8')) || {}; } catch (_) {}
    this.cfg = { enabled: typeof c.enabled === 'boolean' ? c.enabled : null, folder: c.folder || this.defaultFolder(), keepDays: Number.isFinite(c.keepDays) ? c.keepDays : 30 };
  }
  save() { try { fs.writeFileSync(this.cfgFile, JSON.stringify(this.cfg, null, 2)); } catch (e) { this.lastErr = e.message; } }
  // Par défaut : activé sur le PC qui lit PrintExp (le PC de la machine), désactivé ailleurs.
  enabled() { return this.cfg.enabled === null ? (this.collector?.cfg?.source || 'off') !== 'off' : this.cfg.enabled; }
  set(patch) { this.cfg = { ...this.cfg, ...patch }; this.save(); }
  status() { return { enabled: this.enabled(), folder: this.cfg.folder, keepDays: this.cfg.keepDays, host: os.hostname(), count: this.count, last: this.last, lastErr: this.lastErr }; }
  inside(p) { const f = path.resolve(this.cfg.folder) + path.sep; return path.resolve(p).startsWith(f); }
  safeName(n) { return String(n || 'fichier').replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180) || 'fichier'; }

  async download(url, name) {
    if (!this.enabled()) return { ok: false, error: 'disabled' };
    let u; try { u = new URL(url); } catch (_) { return { ok: false, error: 'url' }; }
    if (u.protocol !== 'https:' || !FILES_HOSTS.includes(u.hostname) || u.pathname !== '/file') return { ok: false, error: 'url' };
    fs.mkdirSync(this.cfg.folder, { recursive: true });
    const base = this.safeName(name), p = path.parse(base);
    let target = path.join(this.cfg.folder, base), n = 2;
    while (fs.existsSync(target)) target = path.join(this.cfg.folder, `${p.name} (${n++})${p.ext}`);
    const tmp = target + '.part';
    try {
      const { net } = require('electron');
      const r = await net.fetch(url);
      if (!r.ok || !r.body) return { ok: false, error: 'http ' + r.status };
      await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(tmp));
      const size = fs.statSync(tmp).size;
      const expected = Number(r.headers.get('content-length') || 0);
      if (expected && size !== expected) { try { fs.unlinkSync(tmp); } catch (_) {} return { ok: false, error: 'incomplete' }; }
      fs.renameSync(tmp, target);
      this.count++; this.last = { name: path.basename(target), at: new Date().toISOString() }; this.lastErr = null;
      return { ok: true, path: target, size };
    } catch (e) {
      try { fs.unlinkSync(tmp); } catch (_) {}
      this.lastErr = String(e.message || e).slice(0, 200);
      return { ok: false, error: this.lastErr };
    }
  }
  remove(p) {
    if (!p || !this.inside(p)) return false;
    try { if (fs.existsSync(p)) fs.unlinkSync(p); return true; } catch (_) { return false; }
  }
}

module.exports = { Relay };
