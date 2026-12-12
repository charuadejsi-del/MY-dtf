'use strict';
// Collecteur local PrintExp : lit la source toutes les 5 s, suit les passages, garde un journal local
// des passages confirmés tant que le serveur ne les a pas accusés, et les transmet à la page My DTF
// (session de l'utilisateur connecté) qui les enregistre via dtf_printexp_report.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { Tracker } = require('./tracker');
const { LogSource, UiaSource, PrintExpSource } = require('./sources');
const { PrinterManagerSource, hasPrinterManager, pmFolder } = require('./printermanager');

const DEFAULT_CFG = {
  _aide: 'source: printexp (fenêtre Hosonsoft PrintExp) | printermanager (fichiers de PrinterManager) | log | uia | off — lecture seule.',
  version: 5,
  source: 'printexp',
  printer: { key: 'AUDLEY-1', name: 'Audley' },
  intervalSec: 3,
  staleSec: 30,
  log: { folder: '', file: '\\.(log|txt|csv)$', encoding: 'utf8', units: 'm', rules: [] },
  uia: { process: 'PrintExp', units: 'm', status: null, activity: {}, connected: null, disconnected: null, printedM: null, plannedM: null, progress: null, jobName: null, jobId: null },
};

function hasPrintExp() {
  try {
    if (['C:\\PrintExp_X64', 'C:\\Program Files (x86)\\Hosonsoft', 'C:\\Program Files\\Hosonsoft'].some(d => fs.existsSync(d))) return true;
    // PrintExp copié ailleurs (C:\PrintExp, D:\PrintExp_X64…) : dossier « PrintExp… » à la racine d'un disque.
    return ['C:\\', 'D:\\', 'E:\\'].some(r => { try { return fs.readdirSync(r).some(n => /^printexp/i.test(n)); } catch (_) { return false; } });
  } catch (_) { return false; }
}
function autoKey() { return ('PX-' + os.hostname().toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '')).slice(0, 32) || 'PX-ATELIER'; }

class Collector {
  constructor(app, send) {
    this.dir = app.getPath('userData');
    this.cfgFile = path.join(this.dir, 'printexp.json');
    this.stateFile = path.join(this.dir, 'printexp-state.json');
    this.send = send; this.timer = null; this.lastErr = null; this.lastLive = []; this.lastPush = 0; this.generation = 0; this.saveErr = null; this.stateErr = null;
    this.script = path.join(__dirname, 'printexp-probe.ps1').replace('app.asar', 'app.asar.unpacked');
    this.load();
  }
  load(keepState = false) {
    const previousCfg = this.cfg;
    const previousKey = previousCfg?.printer?.key;
    const previousSource = previousCfg?.source;
    if (!fs.existsSync(this.cfgFile)) fs.writeFileSync(this.cfgFile, JSON.stringify({...DEFAULT_CFG,version:3,source:'off',printer:{key:'UNCONFIGURED',name:'New printer'}}, null, 2));
    try {
      const raw = JSON.parse(fs.readFileSync(this.cfgFile, 'utf8'));
      // v1 → v2 : la lecture PrintExp est vérifiée sur le PC de l'atelier ; l'ancien « off » par défaut devient « printexp ».
      if (!raw.version || raw.version < 2) { if (raw.source === 'off' || !raw.source) raw.source = 'printexp'; raw.version = 2; raw._aide = DEFAULT_CFG._aide; }
      // v3 : lecture toutes les 3 s (demande de l'atelier, 29/11/2026)
      if (raw.version < 3) { if (!raw.intervalSec || raw.intervalSec === 5) raw.intervalSec = 3; raw.version = 3; }
      // v4 : réglage automatique (05/12/2026) — sur le PC où PrintExp est installé, la lecture s'active seule
      // et la machine reçoit un identifiant tiré du nom du PC ; la base lie cet identifiant à la machine sans saisie.
      if (raw.version < 4) {
        if ((!raw.source || raw.source === 'off') && hasPrintExp()) raw.source = 'printexp';
        if (!raw.printer || !raw.printer.key || raw.printer.key === 'UNCONFIGURED') raw.printer = { key: autoKey(), name: raw.printer?.name && raw.printer.name !== 'New printer' ? raw.printer.name : os.hostname() };
        raw.version = 4;
      }
      // v5 : PrinterManager (3ᵉ machine, 05/12/2026) — PC sans PrintExp mais avec PrinterManager : lecture de ses fichiers.
      if (raw.version < 5) {
        if ((!raw.source || raw.source === 'off' || (raw.source === 'printexp' && !hasPrintExp())) && hasPrinterManager()) raw.source = 'printermanager';
        raw.version = 5;
      }
      if (raw.version !== JSON.parse(fs.readFileSync(this.cfgFile, 'utf8')).version) fs.writeFileSync(this.cfgFile, JSON.stringify(raw, null, 2));
      this.cfg = { ...DEFAULT_CFG, ...raw }; this.cfgErr = null;
    }
    catch (e) { this.cfg = { ...DEFAULT_CFG, source: 'off' }; this.cfgErr = 'printexp.json غير صالح: ' + e.message; }
    if (!keepState) {
      let st = {};
      try { st = JSON.parse(fs.readFileSync(this.stateFile, 'utf8')); if (!st || typeof st !== 'object' || Array.isArray(st) || (st.tracker && (!Array.isArray(st.tracker.pending) || !Array.isArray(st.tracker.emitted) || !st.tracker.runs || typeof st.tracker.runs !== 'object'))) throw new Error('invalid state'); }
      catch (e) { st = {}; if (e.code !== 'ENOENT') this.stateErr = 'تعذّر قراءة سجل الطباعة المحلي: ' + e.message; }
      this.tracker = new Tracker(st?.tracker || {}, { staleMs: this.cfg.staleSec * 1000, collector: os.hostname() });
      this.store = st?.source || {};
    } else {
      this.tracker.staleMs = this.cfg.staleSec * 1000;
      if (previousKey !== this.cfg.printer.key || previousSource !== this.cfg.source) {
        if (Object.keys(this.tracker.state().runs || {}).length) { this.cfgErr = 'لا تغيّر مصدر القراءة أو الطابعة أثناء وجود طبعة مفتوحة'; this.cfg = previousCfg; }
        else this.store = {};
      }
    }
    if (this.stateErr) { this.src = null; return; }
    if (this.store.px?.cur) this.store.px.cur.gap = true;
    if (this.cfg.source === 'printermanager' && !(this.cfg.pm && this.cfg.pm.folder)) this.cfg.pm = { folder: pmFolder() };
    this.src = this.cfg.source === 'printexp' ? new PrintExpSource(this.cfg, this.script, this.store)
      : this.cfg.source === 'printermanager' ? new PrinterManagerSource(this.cfg, this.store)
      : this.cfg.source === 'log' && this.cfg.log.folder ? new LogSource(this.cfg, this.store)
      : this.cfg.source === 'uia' ? new UiaSource(this.cfg, this.script) : null;
  }
  save() {
    if (this.stateErr) return false;
    try { fs.writeFileSync(this.stateFile + '.tmp', JSON.stringify({ tracker: this.tracker.state(), source: this.store })); fs.renameSync(this.stateFile + '.tmp', this.stateFile); this.saveErr = null; return true; }
    catch (e) { this.saveErr = 'تعذّر حفظ سجل الطباعة محلياً: ' + e.message; return false; }
  }
  start() {
    this.stop(); if (!this.src) return;
    // Source continue (PrintExp) : read() attend déjà la lecture suivante, on enchaîne sans délai supplémentaire.
    const source = this.src, generation = this.generation;
    const wait = () => (source.streaming ? 0 : this.cfg.intervalSec * 1000);
    const current = () => !this.stopped && generation === this.generation;
    const tick = async () => { if (!current()) return; await this.poll(source, generation); if (current()) this.timer = setTimeout(tick, wait()); };
    this.stopped = false; tick();
  }
  stop() { this.generation++; this.stopped = true; clearTimeout(this.timer); this.timer = null; this.src?.stop?.(); }
  restart() { this.stop(); if (!this.save()) return; this.load(true); this.lastLive = []; this.start(); }
  // Activation de la lecture sans toucher au fichier à la main (bouton « تفعيل القراءة » ou PrintExp détecté).
  setSource(source, autoDetect) {
    let raw = {};
    try { raw = JSON.parse(fs.readFileSync(this.cfgFile, 'utf8')) || {}; } catch (_) { raw = { ...this.cfg }; }
    raw.source = source; raw.autoDetect = autoDetect;
    if (!raw.printer || !raw.printer.key || raw.printer.key === 'UNCONFIGURED') raw.printer = { key: autoKey(), name: os.hostname() };
    try { fs.writeFileSync(this.cfgFile, JSON.stringify(raw, null, 2)); } catch (e) { this.cfgErr = 'تعذّر حفظ الإعداد: ' + e.message; return this.status(); }
    this.restart(); return this.status();
  }
  enable() { return this.setSource(!hasPrintExp() && hasPrinterManager() ? 'printermanager' : 'printexp', true); }
  // Toutes les 20 s, tant que la lecture est éteinte (sauf arrêt voulu) : si PrintExp tourne sur ce PC, on l'active.
  watch() {
    if (process.platform !== 'win32' || this.watchTimer) return;
    const { execFile } = require('child_process');
    const check = () => {
      if (this.cfg.source !== 'off' || this.cfg.autoDetect === false) return;
      execFile('tasklist', ['/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 15000 }, (err, out) => {
        if (!err && /printexp|printermanager/i.test(out || '') && this.cfg.source === 'off' && this.cfg.autoDetect !== false) this.enable();
      });
    };
    check(); this.watchTimer = setInterval(check, 20000);
  }

  async poll(source = this.src, generation = this.generation) {
    try {
      const snap = await source.read();
      if (generation !== this.generation || this.stopped) return;
      this.lastErr = source.lastErr;
      const { live } = this.tracker.ingest(snap);
      if (!this.save()) return;                       // aucun envoi avant sauvegarde réussie
      const changed = JSON.stringify(live.map(l => ({ ...l, read_at: 0 }))) !== JSON.stringify(this.lastLive.map(l => ({ ...l, read_at: 0 })));
      this.lastLive = live;
      if (changed || Date.now() - this.lastPush > 15e3 || this.tracker.pending().length) this.push();
    } catch (e) { if (generation === this.generation) this.lastErr = e.message; }
  }
  push() { if (!this.save()) return; this.lastPush = Date.now(); this.send({ collector: os.hostname(), live: this.lastLive, runs: this.tracker.pending() }); }
  ack(keys) { this.tracker.ack(keys || []); this.save(); }
  status() {
    return { source: this.cfg.source, printer: this.cfg.printer, configured: !!this.src, cfgErr: this.cfgErr, lastErr: this.stateErr || this.saveErr || this.lastErr,
      collector: os.hostname(), stale: this.src ? this.tracker.isStale() : null, pending: this.tracker.pending().length, cfgFile: this.cfgFile, fields: this.src?.last || null };
  }
}

module.exports = { Collector, DEFAULT_CFG };
