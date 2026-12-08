'use strict';
// Relais des fichiers prêts : R2 (Cloudflare) n'est qu'un passage. Le PC de l'atelier télécharge chaque fichier
// dans son dossier « Commandes » (nom « MD125 … » reconnu par PrintExp), puis la page demande sa suppression de R2.
// R2 reste ainsi presque vide → offre gratuite. Rien n'est supprimé de R2 tant que le fichier n'est pas complet ici.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

const {saveClientFile}=require('./client-files');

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

  async download(url,name,client='',expected=0,manual=false) {
    if(!manual&&!this.enabled())return {ok:false,error:'disabled'};
    const {net}=require('electron');
    const res=await saveClientFile({root:this.cfg.folder,client,name,url,expected,manual,fetcher:(...args)=>net.fetch(...args)});
    if(res.ok){this.count++;this.last={name:path.basename(res.path),at:new Date().toISOString()};this.lastErr=null;}
    else this.lastErr=res.error;
    return res;
  }
  remove(p) {
    if (!p || !this.inside(p)) return false;
    try { if (fs.existsSync(p)) fs.unlinkSync(p); return true; } catch (_) { return false; }
  }
}

module.exports = { Relay };
