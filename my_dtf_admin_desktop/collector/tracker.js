'use strict';
// Suivi des passages d'impression à partir de lectures successives d'une source (PrintExp).
// Logique pure, sans E/S : testable avec des lectures simulées (test/fixtures).
//
// Lecture (snapshot) fournie par une source :
//   { at: ms, ok: bool, source: 'log'|'uia'|…, printers: [{ key, name, connection, activity, job }], ended: [...] }
//   connection : 'connected' | 'disconnected' | 'unknown'
//   activity   : 'printing' | 'paused' | 'idle' | 'error' | 'unknown'
//   job        : { id?, name?, startedAt?, plannedM?, printedM?, progress? } | null
//   ended      : fins de travail rapportées explicitement par la source (historique / journal)
//                [{ printer, id?, name?, startedAt?, endedAt, reportedM?, plannedM?, outcome }]
//
// Principe : on ne compte un passage qu'une fois (clé stable), on n'invente pas l'issue
// (« unknown » si la source ne la donne pas), et on signale ce qui est ambigu (needs_review).

const OUTCOMES = new Set(['completed', 'cancelled', 'failed', 'unknown']);
const RESET_DROP_M = 0.3;        // mètres en baisse au-delà desquels on considère un nouveau passage
// Never discard a recorded run identity just because the reader has processed more jobs.
const RECENT_WINDOW = 120e3;

function h(s) { let x = 2166136261; for (const c of String(s || '')) { x ^= c.codePointAt(0); x = Math.imul(x, 16777619) >>> 0; } return x.toString(36); }
const num = v => (v == null || v === '' || !isFinite(+v) ? null : +v);
const iso = t => (t == null ? null : new Date(t).toISOString());

class Tracker {
  constructor(state = {}, opts = {}) {
    this.staleMs = opts.staleMs || 30e3;
    this.collector = opts.collector || 'pc';
    this.s = { runs: {}, emitted: [], pending: [], lastOk: 0, ...state };   // runs : passage en cours par imprimante
    this.emittedKeys = new Set(this.s.emitted.map(x=>x.key));
    // Migrate any pending identity trimmed by the legacy rolling history.
    for(const r of this.s.pending){
      if(this.emittedKeys.has(r.run_key))continue;
      this.s.emitted.push({key:r.run_key,printer:r.printer_key,name:r.job_name||null,endedAt:new Date(r.ended_at).getTime(),m:r.reported_m});
      this.emittedKeys.add(r.run_key);
    }
  }
  state() { return this.s; }

  key(src, printer, job, firstSeen) {
    if (job && job.id != null && job.id !== '') return `${src}:${printer}:id:${job.id}`;
    return `${src}:${printer}:t:${job && job.startedAt ? new Date(job.startedAt).getTime() : firstSeen}:${h(job && job.name)}`;
  }

  /** Traite une lecture ; renvoie { live, newRuns }. */
  ingest(snap) {
    const now = snap.at || Date.now();
    const src = snap.source || 'unknown';
    const newRuns = [];
    const close = (pk, run, end) => {
      delete this.s.runs[pk];
      const r = this.finish(src, pk, run, end, now);
      if (r) newRuns.push(r);
    };
    if (snap.ok) this.s.lastOk = now;

    // Accumulate only intervals between reliable printing samples. Pause and missing reads freeze the clock.
    for(const p of snap.printers||[]){
      const cur=this.s.runs[String(p.key)]; if(!cur)continue;
      const activity=snap.ok&&!['preparing','counter_recovery_pending','finish_pending','window_fields_missing','controls_missing'].includes(p.diagnostic)?p.activity:'unknown';
      const dt=now-(cur.timingAt||now);
      if(cur.activeMs!=null&&cur.timingActivity==='printing'&&activity==='printing'&&dt>0&&dt<=45000&&!['counter_recovery_pending','finish_pending'].includes(p.diagnostic)&&!(snap.ended||[]).some(e=>String(e.printer)===String(p.key)))cur.activeMs+=dt;
      cur.timingAt=now;cur.timingActivity=activity;
    }
    // 1) Fins explicites rapportées par la source : elles font foi (issue + métrage final).
    for (const e of snap.ended || []) {
      const pk = String(e.printer);
      const cur = this.s.runs[pk];
      const eventKey = this.key(src,pk,{id:e.id,name:e.name,startedAt:e.startedAt},e.endedAt?new Date(e.endedAt).getTime():now);
      // An explicit old completion must not close an unrelated active reprint.
      if ((e.id!=null || e.startedAt || e.endedAt) && this.emittedKeys.has(eventKey)) continue;
      const precedesCurrent=cur&&e.endedAt&&new Date(e.endedAt).getTime()<new Date(cur.job.startedAt||cur.firstSeen).getTime();
      const same = cur && !precedesCurrent && ((e.id != null && cur.job.id != null && String(e.id) === String(cur.job.id)) ||
        (e.id == null && (src === 'printexp' || !e.name || e.name === cur.job.name)));
      if (same) close(pk, cur, e);
      else {
        const run = { key: this.key(src, pk, { id: e.id, name: e.name, startedAt: e.startedAt }, e.endedAt ? new Date(e.endedAt).getTime() : now),
          job: { id: e.id, name: e.name, startedAt: e.startedAt, plannedM: e.plannedM }, firstSeen: null, maxM: null };
        const r = this.finish(src, pk, run, e, now);
        if (r) newRuns.push(r);
      }
    }

    // 2) État courant de chaque imprimante.
    const live = [];
    for (const p of snap.printers || []) {
      const pk = String(p.key);
      const job = p.job || null;
      let cur = this.s.runs[pk];
      const active = p.activity === 'printing' || p.activity === 'paused';
      if (snap.ok && active && job) {
        const m = num(job.printedM);
        const differs = src !== 'printexp' && cur && (
          (job.id != null && cur.job.id != null && String(job.id) !== String(cur.job.id)) ||
          (job.startedAt && cur.job.startedAt && new Date(job.startedAt).getTime() !== new Date(cur.job.startedAt).getTime()) ||
          (job.name && cur.job.name && job.name !== cur.job.name) ||
          (m != null && cur.maxM != null && m < cur.maxM - RESET_DROP_M));   // le compteur repart : réimpression
        if (differs) { close(pk, cur, null); cur = null; }
        if (!cur) {
          cur = this.s.runs[pk] = { key: this.key(src, pk, job, now), job: { ...job }, firstSeen: now, maxM: null, paused: 0, activeMs:0,timingAt:now,timingActivity:p.diagnostic==='preparing'?'unknown':p.activity, startObserved:src==='printexp'&&num(job.progress)!=null&&num(job.progress)<=15&&job.liveQuality==='consistent', observedAdvance:false };
        }
        if(cur.startObserved&&m!=null&&cur.maxM!=null&&m>cur.maxM+0.01&&num(job.progress)>Number(cur.progress||0)&&job.liveQuality==='consistent')cur.observedAdvance=true;
        cur.job = { ...cur.job, ...stripNull(job) };
        if (m != null) cur.maxM = Math.max(cur.maxM ?? 0, m);
        if (num(job.progress) != null) cur.progress = num(job.progress);
        if (p.activity === 'paused') cur.paused = (cur.paused || 0) + 1;
        cur.lastSeen = now;
      } else if (src !== 'printexp' && snap.ok && cur && (p.activity === 'idle' || p.activity === 'error')) {
        // La machine ne bouge plus : fin, pause non signalée ou erreur. Sans fin explicite, l'issue reste à confirmer.
        close(pk, cur, p.activity === 'error' ? { outcome: 'failed', endedAt: now } : null);
        cur = null;
      }
      // Déconnexion ou lecture impossible pendant un passage : on garde le passage ouvert (il peut reprendre).
      live.push({
        printer_key: pk, printer_name: p.name || null, source: src,
        connection: snap.ok ? (p.connection || 'unknown') : 'unknown',
        activity: snap.ok ? (p.activity || 'unknown') : 'unknown',
        job_name: (snap.ok && job && job.name) || null,
        progress: snap.ok && job ? num(job.progress) : null,
        printed_m: snap.ok && job ? num(job.printedM) : null,
        planned_m: snap.ok && job ? num(job.plannedM) : null,
        copies_done: snap.ok && job ? num(job.copiesDone) : null,
        copies_total: snap.ok && job ? num(job.copiesTotal) : null,
        remaining_seconds: snap.ok && job ? num(job.remainingSeconds) : null,
        live_quality: snap.ok && job && ['consistent','ambiguous'].includes(job.liveQuality) ? job.liveQuality : 'unknown',
        live_run_key: snap.ok && active && cur && job ? cur.key : null,
        tracked_seconds:cur?.activeMs==null?null:Math.floor(cur.activeMs/1000),
        tracked_run_key:cur?.key||null,
        tracked_job_name:cur?.job?.name||null,
        reader_diagnostic: p.diagnostic || (!snap.ok ? 'reader_unavailable' : null),
        width_m: snap.ok && job && job.liveQuality === 'consistent' ? num(job.widthM) : null,
        ...(src==='printexp'&&job?{metric_units_verified:job.metricUnitsVerified===true}:{}),
        speed_m_h: snap.ok && job && job.liveQuality === 'consistent' ? num(job.speedMH) : null,
        read_at: iso(now),
      });
    }
    this.s.pending.push(...newRuns);
    return { live, newRuns };
  }

  /** Lecture devenue trop ancienne (PrintExp fermé, fichier figé…) */
  isStale(now = Date.now()) { return now - (this.s.lastOk || 0) > this.staleMs; }

  finish(src, pk, run, end, now) {
    end = end || {};
    const reported = (num(end.reportedM) > 0 ? num(end.reportedM) : null) ?? (run.maxM > 0 ? run.maxM : null);
    let outcome = OUTCOMES.has(end.outcome) ? end.outcome : 'unknown';
    if (src !== 'printexp' && outcome === 'unknown' && run.progress != null && run.progress >= 100 && !end.outcome) outcome = 'completed';
    const endedAt = end.endedAt ? new Date(end.endedAt).getTime() : now;
    const notes = [];
    if (src==='printexp'&&end.raw?.metric_units_verified===false)notes.push('وحدة قياس PrintExp غير مؤكدة');
    if (end.review) notes.push(end.review);
    else if (outcome === 'unknown') notes.push('الآلة توقفت دون أن يذكر PrintExp سبب التوقف');
    if (reported == null) notes.push('لا يوجد طول مطبوع في القراءة');

    // Déjà compté ? (relecture de l'historique, redémarrage)
    if (this.emittedKeys.has(run.key)) return null;
    // Ambiguïté : même imprimante, même nom, fin très proche, sans identifiant de la source.
    const twin = this.s.emitted.find(x => x.printer === pk && x.name === (run.job.name || null) && !run.job.id &&
      !(src==='printexp'&&run.startObserved&&run.observedAdvance&&run.firstSeen>=x.endedAt&&!end.review&&(end.raw?.decided_by==='print_button'||end.raw?.transition||end.raw?.boundary)) &&
      Math.abs(x.endedAt - endedAt) < RECENT_WINDOW && Math.abs((x.m ?? -1) - (reported ?? -1)) < 0.05);
    if (twin) notes.push('قد يكون نفس الطبعة المسجّلة سابقاً — تحقّق');

    this.s.emitted.push({ key: run.key, printer: pk, name: run.job.name || null, endedAt, m: reported });
    this.emittedKeys.add(run.key);
    return {
      run_key: run.key, printer_key: pk, source: src,
      source_run_id: run.job.id != null ? String(run.job.id) : null,
      job_name: run.job.name || end.name || null,
      planned_m: num(end.plannedM) ?? num(run.job.plannedM),
      reported_m: reported,
      outcome,
      started_at: iso(run.job.startedAt || end.startedAt || run.firstSeen),
      ended_at: iso(endedAt),
      needs_review: !!twin || outcome === 'unknown' || !!end.review || reported == null || (src==='printexp'&&end.raw?.metric_units_verified===false),
      review_note: notes.join(' · ') || null,
      raw: { ...(run.activeMs!=null?{active_seconds:Math.floor(run.activeMs/1000),timing_basis:'observed_printing_samples'}:{}), paused_reads: run.paused || 0, progress: run.progress ?? null, collector: this.collector, ...(end.raw || {}) },
    };
  }

  /** Accusé de réception du serveur : ces passages sont enregistrés (ou l'étaient déjà). */
  ack(keys) { const k = new Set(keys); this.s.pending = this.s.pending.filter(r => !k.has(r.run_key)); }
  pending() { return this.s.pending.slice(); }
}
function stripNull(o) { const r = {}; for (const k in o) if (o[k] != null && o[k] !== '') r[k] = o[k]; return r; }

module.exports = { Tracker };
