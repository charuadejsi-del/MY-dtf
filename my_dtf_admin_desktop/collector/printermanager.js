'use strict';
// Lecture (seule) de PrinterManager — logiciel d'impression de certaines machines DTF (3ᵉ machine de l'atelier).
// Rien n'est envoyé à PrinterManager ni à la machine : on lit uniquement ses fichiers.
//  - Log\log_AAAA-MM-JJ.txt : état en direct (« labelState.Text is Ready / Moving / Printing… »).
//  - Joblist.xml            : travail en cours (nom, heure, longueur du fichier).
//  - PrintHistroy\AAAA\AAAAMM\AAAAMMJJ\*.xml : un fichier par impression, avec les mètres réellement imprimés.
// Le nom du fichier d'historique = date/heure du travail ; on s'en sert comme identifiant commun (pas de doublon).
const fs = require('fs');
const path = require('path');

const DEFAULT_DIR = 'C:\\Program Files\\PrinterManager';
const INCH = 0.0254;

const ent = s => String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim();
const tag = (xml, t) => { const m = new RegExp(`<${t}>([^<]*)</${t}>`).exec(xml); return m ? ent(m[1]) : null; };
const n = v => (v == null || v === '' || !isFinite(+v) ? null : +v);

/** Longueur du fichier (m) d'après la taille de l'image : hauteur / (résolution Y × facteur Y) en pouces. */
function plannedM(xml) {
  const h = n(tag(xml, 'nImageHeight')), ry = n(tag(xml, 'nResolutionY')), fy = n(tag(xml, 'nImageResolutionY')) || 1;
  return h > 0 && ry > 0 ? Math.round((h / (ry * fy)) * INCH * 1000) / 1000 : null;
}
/** Un <UIJob> → { id, name, file, status, startedAt, plannedM }. */
function parseJob(xml) {
  const name = tag(xml, 'string'); const when = tag(xml, 'dateTime');
  const t = when ? Date.parse(when) : NaN;
  return { id: isNaN(t) ? null : new Date(t).toISOString(), name, file: (/<dateTime>[^<]*<\/dateTime>\s*<string>([^<]*)<\/string>/.exec(xml) || [])[1] || null,
    status: tag(xml, 'JobStatus'), startedAt: isNaN(t) ? null : t, plannedM: plannedM(xml) };
}
/** Joblist.xml → liste des travaux. */
function parseJoblist(xml) { return String(xml || '').split('<UIJob>').slice(1).map(b => parseJob(b.split('</UIJob>')[0])); }
/** Fichier d'historique → { id, name, startedAt, plannedM, printedM, seconds }. Les mètres imprimés suivent l'encre utilisée. */
function parseHistory(xml) {
  const s = String(xml || ''); const job = parseJob(s.split('</UIJob>')[0]);
  const tail = s.split('</ArrayOfInnerInkCount>')[1] || '';
  const m = /<long>(\d+)<\/long>\s*<float>([-\d.eE+]+)<\/float>/.exec(tail);
  return { ...job, seconds: m ? Math.round(+m[1] / 1e7) : null, printedM: m ? Math.round(+m[2] * 1000) / 1000 : null };
}
/** Dernier état affiché dans le journal (« Ready », « Printing »…) → activité. */
function parseState(text) {
  const all = [...String(text || '').matchAll(/labelState\.Text is ([^\r\n]+)/g)];
  const label = all.length ? all[all.length - 1][1].trim() : null;
  const l = (label || '').toLowerCase();
  const activity = !label ? 'unknown' : /pause|suspend/.test(l) ? 'paused' : /print|clean|spray/.test(l) && !/ready/.test(l) ? 'printing'
    : /error|fault|abort/.test(l) ? 'error' : /offline|disconnect|power ?off/.test(l) ? 'unknown' : 'idle';
  const connection = !label ? 'unknown' : /offline|disconnect|power ?off/.test(l) ? 'disconnected' : 'connected';
  return { label, activity, connection };
}

const pad = x => String(x).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

class PrinterManagerSource {
  constructor(cfg, store) { this.cfg = cfg; this.store = store; this.lastErr = null; this.last = null; this.dir = (cfg.pm && cfg.pm.folder) || DEFAULT_DIR; }
  tailLog(now) {
    const dir = path.join(this.dir, 'Log');
    let f = path.join(dir, `log_${ymd(new Date(now))}.txt`);
    if (!fs.existsSync(f)) {            // pas encore de journal aujourd'hui : le plus récent
      const list = fs.readdirSync(dir).filter(x => /^log_.*\.txt$/i.test(x)).map(x => ({ x, t: fs.statSync(path.join(dir, x)).mtimeMs })).sort((a, b) => b.t - a.t);
      if (!list.length) return { text: '', mtime: 0 };
      f = path.join(dir, list[0].x);
    }
    const st = fs.statSync(f); const len = Math.min(st.size, 128 << 10);
    const fd = fs.openSync(f, 'r'); const buf = Buffer.alloc(len); fs.readSync(fd, buf, 0, len, st.size - len); fs.closeSync(fd);
    return { text: buf.toString('latin1'), mtime: st.mtimeMs };
  }
  jobs() {
    const f = path.join(this.dir, 'Joblist.xml'); const st = fs.statSync(f);
    if (!this._jobs || this._jobsAt !== st.mtimeMs) { this._jobs = parseJoblist(fs.readFileSync(f, 'utf8')); this._jobsAt = st.mtimeMs; }
    return this._jobs;
  }
  /** Fichiers d'historique d'aujourd'hui et d'hier pas encore vus. Au tout premier passage : on marque l'existant comme vu. */
  history(now) {
    const seen = this.store.pmSeen || (this.store.pmSeen = []);
    const files = [];
    for (const d of [new Date(now - 864e5), new Date(now)]) {
      const y = d.getFullYear(), m = pad(d.getMonth() + 1), dd = pad(d.getDate());
      const dir = path.join(this.dir, 'PrintHistroy', String(y), `${y}${m}`, `${y}${m}${dd}`);
      try { for (const x of fs.readdirSync(dir)) if (/\.xml$/i.test(x)) files.push(path.join(dir, x)); } catch (_) {}
    }
    const first = !this.store.pmInit; this.store.pmInit = true;
    const fresh = files.filter(f => !seen.includes(path.basename(f)));
    for (const f of fresh) seen.push(path.basename(f));
    if (seen.length > 400) seen.splice(0, seen.length - 400);
    if (first) return [];
    const out = [];
    for (const f of fresh) {
      try {
        const st = fs.statSync(f); const h = parseHistory(fs.readFileSync(f, 'utf8'));
        const ok = h.printedM != null && h.plannedM != null && h.printedM >= h.plannedM * 0.97;
        out.push({ printer: this.cfg.printer.key, id: h.id, name: h.name, startedAt: h.startedAt, endedAt: st.mtimeMs, reportedM: h.printedM,
          plannedM: h.plannedM, outcome: ok ? 'completed' : 'unknown' });
      } catch (_) { /* fichier en cours d'écriture : relu au prochain passage */ seen.splice(seen.indexOf(path.basename(f)), 1); }
    }
    return out;
  }
  async read() {
    const now = Date.now(); const p = this.cfg.printer;
    try {
      if (!fs.existsSync(this.dir)) { this.lastErr = 'برنامج PrinterManager غير موجود في ' + this.dir; this.last = null; return { at: now, ok: false, source: 'printermanager', printers: [{ key: p.key, name: p.name }], ended: [] }; }
      const log = this.tailLog(now); const s = parseState(log.text);
      const fresh = log.mtime && now - log.mtime < 15 * 60e3;   // journal écrit dans le quart d'heure : logiciel ouvert
      let jobs = []; try { jobs = this.jobs(); } catch (_) {}
      const cur = jobs.find(j => /printing|pause/i.test(j.status || ''));
      const activity = !fresh ? 'unknown' : cur && s.activity === 'idle' && /print/i.test(cur.status) ? 'printing' : s.activity;
      const job = (activity === 'printing' || activity === 'paused') && cur ? { id: cur.id, name: cur.name, startedAt: cur.startedAt, plannedM: cur.plannedM, printedM: null } : null;
      const ended = this.history(now);
      this.lastErr = fresh ? null : 'PrinterManager مغلق أو لا يكتب في سجله';
      this.last = { status: s.label || '—', jobName: job ? job.name : (jobs[jobs.length - 1] || {}).name || null, progress: null, printedM: null, plannedM: job ? job.plannedM : null, busy: activity === 'printing' };
      return { at: now, ok: !!fresh, source: 'printermanager', printers: [{ key: p.key, name: p.name, connection: fresh ? s.connection : 'unknown', activity, job }], ended };
    } catch (e) {
      this.lastErr = e.message; this.last = null;
      return { at: now, ok: false, source: 'printermanager', printers: [{ key: p.key, name: p.name }], ended: [] };
    }
  }
  stop() {}
}

function hasPrinterManager() { try { return fs.existsSync(DEFAULT_DIR) || fs.existsSync('C:\\Program Files (x86)\\PrinterManager'); } catch (_) { return false; } }
function pmFolder() { return fs.existsSync(DEFAULT_DIR) ? DEFAULT_DIR : 'C:\\Program Files (x86)\\PrinterManager'; }

module.exports = { PrinterManagerSource, parseJoblist, parseHistory, parseState, plannedM, hasPrinterManager, pmFolder };
