'use strict';
// Lecture (seule) de PrinterManager — logiciel d'impression de certaines machines DTF (3ᵉ machine de l'atelier).
// Rien n'est envoyé à PrinterManager ni à la machine : on lit uniquement ses fichiers.
//  - Log\log_AAAA-MM-JJ.txt : état en direct (« labelState.Text is Ready / Moving / Printing… »).
//  - Joblist.xml            : travail en cours (nom, heure, longueur du fichier).
//  - PrintHistroy\AAAA\AAAAMM\AAAAMMJJ\*.xml : écrit à la FIN de chaque impression (heure de fin, durée,
//    mètres réellement imprimés : 6,43 % de 1,956 m = 0,126 m vérifié le 05/12/2026).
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
const base = f => String(f || '').split(/[\\/]/).pop() || null;
const LINE_TS = /^\[(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d(?:\.\d+)?)\]/;

/** Applique des lignes du journal à l'état du travail (relevé sur le journal réel du 05/12/2026) :
 *  « WorkingThreadProc  job <fichier> » → « CoreMsgEnum.Job_Begin » → « Percentage is x » … →
 *  (« labelState.Text is Aborting » si annulé) → « Enter CoreMsgEnum.Job_End ». Pur : utilisé par les tests. */
function applyLog(S, text) {
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = LINE_TS.exec(line); if (!m) continue;
    const t = Date.parse(`${m[1]}T${m[2]}`);
    let x;
    if ((x = /WorkingThreadProc\s+job\s+(.+?)\s*$/.exec(line))) S.file = x[1];
    else if (/CoreMsgEnum\.Job_Begin/.test(line)) { S.job = { file: S.file || null, begin: t, pct: 0, aborted: false, endAt: null, done: false }; }
    else if ((x = /Percentage is ([\d.]+)/.exec(line))) {
      if (S.job && !S.job.endAt) S.job.pct = +x[1];
      else if (!S.job) S.job = { file: S.file || null, begin: t, pct: +x[1], aborted: false, endAt: null, done: false, partial: true };   // démarrage en cours de travail
    }
    else if ((x = /labelState\.Text is ([^\r\n]+)/.exec(line))) { S.label = x[1].trim(); S.labelAt = t; if (/abort/i.test(S.label) && S.job && !S.job.done) S.job.aborted = true; }
    else if (/Enter CoreMsgEnum\.Job_End/.test(line)) { if (S.job && !S.job.endAt) S.job.endAt = t; }
  }
  return S;
}
function outcomeOf(job, printedM, plannedM) {
  if (job && job.aborted) return 'cancelled';
  if ((job && job.pct >= 95) || (printedM != null && plannedM && printedM >= plannedM * 0.95)) return 'completed';
  return 'unknown';
}

class PrinterManagerSource {
  constructor(cfg, store) { this.cfg = cfg; this.store = store; this.lastErr = null; this.last = null; this.dir = (cfg.pm && cfg.pm.folder) || DEFAULT_DIR; }
  /** Lit seulement la suite du journal du jour (au premier passage : les 512 derniers Ko). */
  readLog(now) {
    const dir = path.join(this.dir, 'Log');
    let f = path.join(dir, `log_${ymd(new Date(now))}.txt`);
    if (!fs.existsSync(f)) {
      const list = fs.readdirSync(dir).filter(x => /^log_.*\.txt$/i.test(x)).map(x => ({ x, t: fs.statSync(path.join(dir, x)).mtimeMs })).sort((a, b) => b.t - a.t);
      if (!list.length) return 0;
      f = path.join(dir, list[0].x);
    }
    const st = fs.statSync(f); const S = this.store.pmLog || (this.store.pmLog = {});
    let from = S.f === path.basename(f) ? S.off : Math.max(0, st.size - (4 << 20));
    if (from > st.size) from = 0;
    if (st.size > from) {
      const len = Math.min(st.size - from, 4 << 20); const buf = Buffer.alloc(len);
      const fd = fs.openSync(f, 'r'); fs.readSync(fd, buf, 0, len, from); fs.closeSync(fd);
      const text = buf.toString('latin1'); const nl = text.lastIndexOf('\n');
      if (nl >= 0) { applyLog(S, text.slice(0, nl)); S.off = from + nl + 1; S.f = path.basename(f); }
    }
    return st.mtimeMs;
  }
  jobs() {
    const f = path.join(this.dir, 'Joblist.xml'); const st = fs.statSync(f);
    if (!this._jobs || this._jobsAt !== st.mtimeMs) { this._jobs = parseJoblist(fs.readFileSync(f, 'utf8')); this._jobsAt = st.mtimeMs; }
    return this._jobs;
  }
  /** Nouveaux fichiers d'historique (écrits à la fin de chaque impression). Au tout premier passage : l'existant est marqué vu. */
  history(now) {
    const seen = this.store.pmSeen || (this.store.pmSeen = []);
    const files = [];
    for (const d of [new Date(now - 864e5), new Date(now)]) {
      const y = d.getFullYear(), m = pad(d.getMonth() + 1), dd = pad(d.getDate());
      const dir = path.join(this.dir, 'PrintHistroy', String(y), `${y}${m}`, `${y}${m}${dd}`);
      try { for (const x of fs.readdirSync(dir)) if (/\.xml$/i.test(x)) files.push(path.join(dir, x)); } catch (_) {}
    }
    const first = !this.store.pmInit; this.store.pmInit = true;
    const seenSet = new Set(seen);
    const fresh = files.filter(f => !seenSet.has(path.basename(f)));
    const out = [];
    for (const f of fresh) {
      const key=path.basename(f); if(seenSet.has(key))continue;
      if (first) { seen.push(key);seenSet.add(key); continue; }
      try { const h = parseHistory(fs.readFileSync(f, 'utf8')); if (h.printedM == null || !Number.isFinite(h.startedAt) || h.startedAt<=0) continue; seen.push(key);seenSet.add(key);out.push(h); }
      catch (_) { /* fichier en cours d'écriture : relu au prochain passage */ }
    }
    // Retain history identities across restarts; a rolling cap replays old files.
    return out;
  }
  async read() {
    const now = Date.now(); const p = this.cfg.printer;
    const fail = msg => { this.lastErr = msg; this.last = null; return { at: now, ok: false, source: 'printermanager', printers: [{ key: p.key, name: p.name }], ended: [] }; };
    try {
      if (!fs.existsSync(this.dir)) return fail('برنامج PrinterManager غير موجود في ' + this.dir);
      const mtime = this.readLog(now); const S = this.store.pmLog || {};
      const fresh = mtime && now - mtime < 15 * 60e3;   // journal écrit dans le quart d'heure : logiciel ouvert
      const J = S.job && !S.job.done ? S.job : null;
      if (J && J.plannedM == null && J.file) { try { const j = this.jobs().find(x => (x.file || '').toLowerCase() === J.file.toLowerCase()); if (j) J.plannedM = j.plannedM; } catch (_) {} }
      const ended = [];
      for (const h of this.history(now)) {
        const mine = J && h.name === base(J.file) && h.startedAt >= J.begin && (J.endAt == null || Math.abs(h.startedAt - J.endAt) < 15e3);
        // Le fichier d'historique porte l'heure de FIN ; sa durée donne le début. Mètres = réellement imprimés.
        const startedAt = mine ? J.begin : (h.startedAt && h.seconds != null ? h.startedAt - h.seconds * 1000 : h.startedAt);
        ended.push({ printer: p.key, name: h.name, startedAt, endedAt: h.startedAt || now, reportedM: h.printedM, plannedM: h.plannedM, outcome: outcomeOf(mine ? J : null, h.printedM, h.plannedM),raw:{measured_m:h.printedM,completion_threshold_pct:95,completion_evidence:'printermanager_history',explicit_cancel:!!(mine&&J.aborted)} });
        if (mine) J.done = true;
      }
      // Fin vue dans le journal mais pas d'historique après 60 s : on clôt avec le pourcentage du journal.
      if (J && !J.done && J.endAt && now - J.endAt > 60e3) {
        const m = J.plannedM ? Math.round(J.plannedM * J.pct / 100 * 1000) / 1000 : null;
        ended.push({ printer: p.key, name: base(J.file), startedAt: J.begin, endedAt: J.endAt, reportedM: outcomeOf(J,m,J.plannedM)==='completed'&&J.plannedM?Math.max(m||0,J.plannedM):m, plannedM: J.plannedM || null, outcome: outcomeOf(J, m, J.plannedM),raw:{measured_m:m,completion_threshold_pct:95,explicit_cancel:!!J.aborted} });
        J.done = true;
      }
      const active = J && !J.done;
      const s = parseState(S.label ? `labelState.Text is ${S.label}` : '');
      // Pendant le travail (et jusqu'à l'arrivée de l'historique) : « printing », sauf pause ou erreur affichée.
      const activity = !fresh ? 'unknown' : active ? (s.activity === 'paused' || s.activity === 'error' ? s.activity : 'printing')
        : s.activity === 'printing' ? 'idle' : s.activity;   // hors travail, « Printing » = tête qui revient après annulation
      const printedM = active && J.plannedM ? Math.round(J.plannedM * J.pct / 100 * 1000) / 1000 : null;
      // Vitesse moyenne sur les 2 dernières minutes d'impression réelle → temps restant.
      let speedMH = null, remainingSeconds = null;
      if (active && activity === 'printing' && printedM != null && !J.endAt) {
        J.samples = [...(J.samples || []).filter(x => now - x.t <= 120e3 && x.t < now), { t: now, m: printedM }].slice(-60);
        const a = J.samples[0], dt = (now - a.t) / 1000, dm = printedM - a.m;
        if (dt >= 30 && dm > 0 && dm / dt * 3600 <= 500) {
          speedMH = Math.round(dm / dt * 360000) / 100;
          remainingSeconds = Math.max(0, Math.round((J.plannedM - printedM) / (dm / dt)));
        }
      } else if (J) J.samples = [];
      const job = active ? { name: base(J.file), startedAt: J.begin, plannedM: J.plannedM ?? null, progress: Math.round(J.pct * 100) / 100,
        printedM, speedMH, remainingSeconds, liveQuality: J.plannedM ? 'consistent' : 'ambiguous' } : null;
      this.lastErr = fresh ? null : 'PrinterManager مغلق أو لا يكتب في سجله';
      this.last = { status: S.label || '—', jobName: job ? job.name : null, progress: job ? job.progress : null, printedM: job ? job.printedM : null, plannedM: job ? job.plannedM : null, busy: activity === 'printing' };
      return { at: now, ok: !!fresh, source: 'printermanager', printers: [{ key: p.key, name: p.name, connection: fresh ? s.connection : 'unknown', activity, job,
        diagnostic: active && J.endAt ? 'finish_pending' : active && activity === 'printing' && !(J.pct > 0) ? 'preparing' : null }], ended };
    } catch (e) { return fail(e.message); }
  }
  stop() {}
}

function hasPrinterManager() { try { return fs.existsSync(DEFAULT_DIR) || fs.existsSync('C:\\Program Files (x86)\\PrinterManager'); } catch (_) { return false; } }
function pmFolder() { return fs.existsSync(DEFAULT_DIR) ? DEFAULT_DIR : 'C:\\Program Files (x86)\\PrinterManager'; }

module.exports = { PrinterManagerSource, parseJoblist, parseHistory, parseState, applyLog, plannedM, hasPrinterManager, pmFolder };
