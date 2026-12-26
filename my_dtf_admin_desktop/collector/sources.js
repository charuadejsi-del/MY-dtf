'use strict';
// Sources de lecture PrintExp (lecture seule). Aucune n'envoie de commande à PrintExp ni à la machine.
//  - LogSource : lit en continu un journal / historique texte de PrintExp selon des règles (expressions régulières)
//                décrites dans printexp.json — les règles exactes seront fixées d'après de vrais fichiers de l'atelier.
//  - UiaSource : lit les textes de la fenêtre PrintExp via Windows UI Automation (repli), sans coordonnées d'écran.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const UNIT = { m: 1, cm: 0.01, mm: 0.001 };
const toNum = v => { if (v == null) return null; const n = +String(v).replace(',', '.').replace(/[^\d.\-]/g, ''); return isFinite(n) && String(v).trim() !== '' ? n : null; };
function parseTs(v) { if (!v) return null; const t = Date.parse(String(v).replace(/\//g, '-').replace(' ', 'T')); return isNaN(t) ? null : t; }

/** Modèle d'état d'une imprimante tenu à partir des événements du journal. */
function emptyModel(printer) { return { key: printer.key, name: printer.name, connection: 'unknown', activity: 'unknown', job: null, ended: [] }; }

/** Applique une ligne de journal au modèle. Pur : utilisé tel quel par les tests. */
function applyLine(model, line, rules, unit = 'm', now = Date.now()) {
  const k = UNIT[unit] || 1;
  for (const r of rules) {
    const m = r._re ? r._re.exec(line) : new RegExp(r.match, r.flags || 'i').exec(line);
    if (!m) continue;
    const g = m.groups || {};
    const ts = parseTs(g.ts) || now;
    const meters = toNum(g.m) != null ? toNum(g.m) * k : null;
    const planned = toNum(g.planned) != null ? toNum(g.planned) * k : null;
    const job = model.job || (model.job = {});
    if (g.id) job.id = g.id; if (g.name) job.name = g.name.trim();
    if (planned != null) job.plannedM = planned;
    if (meters != null) job.printedM = meters;
    if (toNum(g.progress) != null) job.progress = toNum(g.progress);
    switch (r.event) {
      case 'connected': model.connection = 'connected'; if (model.activity === 'unknown') model.activity = 'idle'; model.job = model.job && model.job.startedAt ? model.job : null; break;
      case 'disconnected': model.connection = 'disconnected'; break;
      case 'start': model.job = { id: g.id || null, name: g.name ? g.name.trim() : null, startedAt: ts, plannedM: planned, printedM: meters ?? 0, progress: toNum(g.progress) };
        model.activity = 'printing'; model.connection = 'connected'; break;
      case 'progress': model.activity = 'printing'; model.connection = 'connected'; break;
      case 'pause': model.activity = 'paused'; break;
      case 'resume': model.activity = 'printing'; break;
      case 'error': model.activity = 'error'; break;
      case 'end': {
        const j = model.job || {};
        model.ended.push({ printer: model.key, id: j.id || g.id || null, name: j.name || (g.name && g.name.trim()) || null, startedAt: j.startedAt || null,
          endedAt: ts, reportedM: meters ?? j.printedM ?? null, plannedM: planned ?? j.plannedM ?? null, outcome: r.outcome || 'unknown' });
        model.job = null; model.activity = 'idle'; break;
      }
    }
    return r.event;
  }
  return null;
}

class LogSource {
  constructor(cfg, store) { this.cfg = cfg; this.store = store; this.model = emptyModel(cfg.printer); this.lastErr = null;
    this.rules = (cfg.log.rules || []).map(r => ({ ...r, _re: new RegExp(r.match, r.flags || 'i') }));
    this.fileRe = new RegExp(cfg.log.file || '\\.(log|txt|csv)$', 'i'); }
  async read() {
    const now = Date.now();
    const c = this.cfg.log; let ok = false;
    try {
      const files = fs.readdirSync(c.folder).filter(f => this.fileRe.test(f)).map(f => ({ f, st: fs.statSync(path.join(c.folder, f)) }))
        .sort((a, b) => a.st.mtimeMs - b.st.mtimeMs);
      const offs = this.store.offsets || (this.store.offsets = {});
      for (const { f, st } of files.slice(-3)) {             // le fichier du jour (+ rotation récente)
        const p = path.join(c.folder, f); let from = offs[f] ?? 0;
        if (st.size < from) from = 0;                       // fichier recréé
        if (st.size > from) {
          const fd = fs.openSync(p, 'r'); const buf = Buffer.alloc(Math.min(st.size - from, 4 << 20));
          fs.readSync(fd, buf, 0, buf.length, from); fs.closeSync(fd);
          const text = buf.toString(c.encoding || 'utf8'); const lastNl = text.lastIndexOf('\n');
          if (lastNl >= 0) { for (const line of text.slice(0, lastNl).split(/\r?\n/)) applyLine(this.model, line, this.rules, c.units, now); offs[f] = from + Buffer.byteLength(text.slice(0, lastNl + 1), c.encoding || 'utf8'); }
        }
      }
      ok = files.length > 0; this.lastErr = ok ? null : 'لا يوجد ملف سجل في المجلد';
    } catch (e) { this.lastErr = e.message; }
    const ended = this.model.ended.splice(0);
    return { at: now, ok, source: 'log', printers: [{ key: this.model.key, name: this.model.name, connection: this.model.connection, activity: this.model.activity, job: this.model.job }], ended };
  }
}

/** Interprète la liste d'éléments UIA (nom / valeur) selon les règles de printexp.json. Pur, testable. */
function interpretUia(elements, cfg, printer, now = Date.now()) {
  const u = cfg.uia; const single = elements.map(e => [e.name, e.value].filter(Boolean).join(' ').trim()).filter(Boolean);
  // PrintExp affiche souvent le libellé et la valeur dans deux éléments voisins (« Print Proc » puis « 100.00% ») : on teste aussi les paires.
  const texts = [...single, ...single.slice(0, -1).map((t, i) => t + ' ' + single[i + 1])];
  const pick = re => { if (!re) return null; const r = new RegExp(re, 'i'); for (const t of texts) { const m = r.exec(t); if (m) return (m.groups && m.groups.v) || m[1] || m[0]; } return null; };
  const status = pick(u.status) || '';
  let activity = 'unknown';
  for (const [act, re] of Object.entries(u.activity || {})) if (new RegExp(re, 'i').test(status) || (!u.status && texts.some(t => new RegExp(re, 'i').test(t)))) { activity = act; break; }
  const connection = u.disconnected && texts.some(t => new RegExp(u.disconnected, 'i').test(t)) ? 'disconnected'
    : u.connected && texts.some(t => new RegExp(u.connected, 'i').test(t)) ? 'connected' : 'unknown';
  const k = UNIT[u.units] || 1;
  const pm = toNum(pick(u.printedM)), pl = toNum(pick(u.plannedM));
  const job = (activity === 'printing' || activity === 'paused') ? { id: pick(u.jobId), name: pick(u.jobName), printedM: pm != null ? pm * k : null, plannedM: pl != null ? pl * k : null, progress: toNum(pick(u.progress)) } : null;
  return { at: now, ok: true, source: 'uia', printers: [{ key: printer.key, name: printer.name, connection, activity, job }], ended: [] };
}

class UiaSource {
  constructor(cfg, script) { this.cfg = cfg; this.script = script; this.lastErr = null; }
  read() {
    return new Promise(res => {
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', this.script, '-Process', this.cfg.uia.process || 'PrintExp', '-Json'],
        { windowsHide: true, timeout: 15000, maxBuffer: 8 << 20 }, (err, out) => {
          const now = Date.now();
          let els = null; try { els = JSON.parse(out || 'null'); } catch (_) {}
          if (err || !Array.isArray(els) || !els.length) { this.lastErr = err ? err.message : 'نافذة PrintExp غير موجودة'; return res({ at: now, ok: false, source: 'uia', printers: [{ key: this.cfg.printer.key, name: this.cfg.printer.name }], ended: [] }); }
          this.lastErr = null; res(interpretUia(els, this.cfg, this.cfg.printer, now));
        });
    });
  }
}

// ---------- Hosonsoft PrintExp (fenêtre MFC) : lecture par identifiants d'éléments ----------
// Relevés sur le PC de l'atelier (PrintExp_X64 V5.7.6.5.122.BS_20230110, rapport du 29/11/2026) :
//   1091 Print Progress « 3.54% » · 1096 Print Length « 0.07 m » · 1095 Job size « 0.58 m  X  2.05 m »
//   1094 Print Copy « 0 / 1 » · 1093 Print Time « 00:00:33 / 00:00:33 » · 1097 Remain time · 1089 Print Mode
//   1280 premier travail de la liste (nom du fichier .prn) · 31028 état de la machine « Device Ready »
//   11027 Pause / 11028 Cancel : actifs seulement pendant une impression (grisés à l'arrêt, vu sur les captures).
// Les valeurs restent affichées après l'arrêt jusqu'au travail suivant.
// 06/12/2026 (rapports 14:32 et 14:44, KINGJET2) : chaque travail de « Print job list » = 1124 (Print Mode, liste déroulante)
// puis 1280 (nom). Le travail EN COURS a sa liste 1124 grisée (enabled=false), les travaux « Task Ready » l'ont active.
// Le texte « Print Finish / Print Cancel » est dessiné (illisible en UI Automation) ; on lit à la place le bouton
// « Print » (id 4) : actif seulement quand la machine est vraiment libre (grisé pendant l'impression ET le nettoyage).
const UNIT_RECHECK = 10;   // ≈ 30 s à une lecture toutes les 3 s
const PX = { progress: '1091', length: '1096', size: '1095', copies: '1094', time: '1093', remain: '1097', mode: '1089', job: '1280', status: '31028', pause: '11027', cancel: '11028', print: '4', open: '5', jobMode: '1124' };
// PrintExp editions and locales can show metres, centimetres or millimetres.
function pxMetricValues(text, count){
 const fields=[...String(text||'').matchAll(/(-?\d+(?:[.,]\d+)?)\s*(mm|cm|m)(?![a-z])/gi)];
 const all=[...String(text||'').matchAll(/-?\d+(?:[.,]\d+)?/g)].map(m=>Number(m[0].replace(',','.')));
 const converted=fields.map(m=>Number(m[1].replace(',','.'))*UNIT[m[2].toLowerCase()]);
 if(fields.length===count&&all.length===count)return converted;
 // A shared unit at the end of a job dimension is explicit, e.g. "490 X 440 mm".
 if(count===2&&all.length===2&&fields.length===1&&/\b(?:mm|cm|m)\s*$/i.test(text)&&Number(fields[0][1].replace(',','.'))===all[1]){
  const k=UNIT[fields[0][2].toLowerCase()];return all.map(n=>n*k);
 }
 return Array(count).fill(null);
}
function pxFields(elements) {
  const by = {}, jobs = [], panels = [];
  let printBtn = null, openBtn = null, lastMode = null;
  for (const e of elements || []) {
    if (!e || e.id == null || e.id === '') continue;
    const id = String(e.id), on = e.enabled === true || e.enabled === 'True' ? true : e.enabled === false || e.enabled === 'False' ? false : null;
    if (id === PX.print && /^print$/i.test(String(e.name || '').trim())) printBtn = on;
    if (id === PX.open && /^openfiles$/i.test(String(e.name || '').trim())) openBtn = on;
    if (id === PX.jobMode) lastMode = on;
    if (id === PX.job && (e.name || '').trim()) { panels.push({ name: e.name.trim(), modeEnabled: lastMode }); lastMode = null; }
    if (id === PX.job && (e.name || '').trim()) jobs.push(e.name.trim());   // chaque travail de « Print job list »
    const previous=by[String(e.id)];
    if (!previous || ((!String(previous.name||previous.value||'').trim()) && String(e.name||e.value||'').trim()) || (previous.offscreen===true && e.offscreen===false)) by[String(e.id)] = e;
  }
  const txt = id => String(by[id]?.name || by[id]?.value || '').trim();
  const has = id => by[id] && [true,false,'True','False'].includes(by[id].enabled);
  const en = id => !!(by[id] && (by[id].enabled === true || by[id].enabled === 'True'));
  const nums = t => (t.match(/-?\d+(?:[.,]\d+)?/g) || []).map(x => +x.replace(',', '.'));
  const size = pxMetricValues(txt(PX.size),2), length=pxMetricValues(txt(PX.length),1)[0], cop = nums(txt(PX.copies));
  const locked = panels.filter(p => p.modeEnabled === false);
  const activeJob = locked.length === 1 ? locked[0].name : null;
  return {
    found: !!(by[PX.progress] || by[PX.status]),
    progress: nums(txt(PX.progress))[0] ?? null,
    printedM: length,
    widthM: size[0], plannedM: size[1],
    metricUnitsVerified: length!=null&&length>=0&&size.every(n=>n!=null&&Number.isFinite(n)&&n>=0)&&size[0]<=5,
    copiesDone: cop[0] ?? null, copiesTotal: cop[1] ?? null,
    time: txt(PX.time) || null, remain: txt(PX.remain) || null, mode: txt(PX.mode) || null,
    jobName: activeJob || txt(PX.job) || null, activeJob, jobs, status: txt(PX.status) || null, printBtn, openBtn,
    // Machine libre : « Print » ou « OpenFiles » actif. Occupée (impression, nettoyage, préparation) : les deux grisés.
    free: printBtn === true || openBtn === true ? true : printBtn === false && openBtn === false ? false : null,
    // Lecture de secours (fenêtre cachée) : si les boutons manquent, « Printing… » suffit à dire que la machine imprime.
    busy: en(PX.cancel) || en(PX.pause) || (!has(PX.cancel) && !has(PX.pause) && /^printing/i.test(txt(PX.status)) && by[PX.status].type === 'Win32'), hasEnabled: !!(has(PX.cancel) && has(PX.pause)),
  };
}
const RE_DISC = /(disconn|offline|not\s*conn|no\s*device|connect\s*fail|usb\s*(err|lost))/i;
const RE_ERR = /(error|fault|alarm|abnormal)/i;
const RE_PAUSE = /pause/i;
const RE_MAINTENANCE = /clean|init/i;
const RE_CANCEL = /\b(?:cancel|cancelled|canceled|canceling|cancelling|aborted|aborting|abort|annul[ée])\b/i;
const COMPLETE_PCT = 95;
// A free button is not evidence of cancellation. Keep an unresolved partial run open during transient idle.
const UNCONFIRMED_STOP_MS = 60000;
/** Lecture PrintExp → instantané pour le Tracker. `mem` garde l'activité précédente pour détecter la fin d'un travail. */
function pxRemainingSeconds(value) {
  const m = /^([0-9]{1,3}):([0-5][0-9]):([0-5][0-9])$/.exec(String(value || '').trim());
  return m ? +m[1]*3600 + +m[2]*60 + +m[3] : null;
}
// Le panneau du bas de PrintExp montre le fichier SÉLECTIONNÉ dans la file, pas forcément celui qui imprime.
// 12/12/2026 (KJ DTF 2 NOIR) : pendant « QUICK PRINT » 5,73 m à 5,8 %, l'opérateur clique sur « DJAMEL LOUZE A »
// ⇒ panneau « 100 % 0,11/0,11 m 1/1 » ⇒ fausse fin de travail. Un panneau qui change brutalement de taille ou
// d'avancement est masqué (on garde la dernière lecture valide) tant qu'il n'avance pas réellement :
// un fichier consulté reste figé, un vrai nouveau travail progresse (FOREIGN_UPS lectures en hausse ⇒ accepté).
const FOREIGN_UPS = 3;
const RESTART_UPS = 5;
function maskForeignPanel(f, mem) {
  const cur = mem.cur;
  // Seulement pendant une impression suivie (machine occupée, pas d'arrêt observé) et quand la TAILLE affichée change :
  // les autres cas (fin, arrêt, compteur remis à zéro, même fichier relancé) gardent leur logique existante.
  if (!cur || !f.found || !f.busy || cur.idleSince != null || cur.lastProgress == null || !(cur.plannedM > 0)) { if (cur) cur.foreign = null; return f; }
  const sizeChanged = f.plannedM > 0 && Math.abs(f.plannedM - cur.plannedM) > Math.max(0.02, cur.plannedM * 0.02);
  if (!sizeChanged) { cur.foreign = null; return f; }
  const fo = cur.foreign || { ups: 0, last: null, plannedM: f.plannedM };
  if (fo.plannedM !== f.plannedM) { fo.ups = 0; fo.last = null; fo.plannedM = f.plannedM; }
  if (f.progress != null && fo.last != null && f.progress > fo.last && f.progress - fo.last < 20) fo.ups++;
  else if (f.progress != null && fo.last != null && f.progress < fo.last) fo.ups = 0;
  fo.last = f.progress;
  cur.foreign = fo;
  if (fo.ups >= FOREIGN_UPS) return f;   // il avance : c'est un vrai travail, la logique de transition s'applique
  return { ...f, foreign: true, progress: cur.lastProgress, printedM: cur.lastM ?? f.printedM, plannedM: cur.plannedM,
    widthM: cur.widthM ?? f.widthM, copiesDone: cur.lastCopiesDone ?? 0, copiesTotal: cur.lastCopiesTotal ?? 1,
    jobName: cur.name || f.jobName, activeJob: cur.name || f.activeJob, metricUnitsVerified: cur.metricUnitsVerified !== false };
}
function interpretPrintExp(elements, printer, mem, now = Date.now()) {
  const f = maskForeignPanel(pxFields(elements), mem);
  if (!f.found) { if (mem.cur) { mem.cur.gap = true; mem.cur.freeReads=0; mem.cur.firstFreeAt=null; mem.cur.idleSince=null; mem.cur.idleReads=0; } return { at: now, ok: false, source: 'printexp', printers: [{ key: printer.key, name: printer.name, diagnostic: 'window_fields_missing' }], ended: [], fields: f }; }
  const st = f.status || '';
  const connection = RE_DISC.test(st) ? 'disconnected' : st || f.busy ? 'connected' : 'unknown';
  let activity = 'unknown';
  if (connection === 'disconnected') activity = 'unknown';
  else if (RE_ERR.test(st)) activity = 'error';
  else if (RE_CANCEL.test(st) && !f.busy && f.free!==false) activity = 'idle';
  else if (f.busy) activity = RE_PAUSE.test(st) ? 'paused' : 'printing';
  // Nettoyage / préparation au milieu d'un travail : Pause et Cancel grisés mais la machine n'est pas libre ⇒ toujours en cours.
  else if (f.free === false && (mem.cur || /print|clean|init/i.test(st))) activity = 'printing';
  else if (f.hasEnabled && st) activity = 'idle';
  // A missing control or status is not a confirmed end. Retain the open run internally.
  let diagnostic = connection === 'disconnected' ? 'device_disconnected' : !st ? 'status_missing' : activity === 'unknown' ? 'controls_missing' : 'ok';
  // Maintenance is independent of button availability; some PrintExp versions enable Print during cleaning.
  // A pause/cleaning latch survives idle/zero panels, read gaps and persisted collector restarts.
  const maintenanceStatus=connection!=='disconnected'&&(RE_MAINTENANCE.test(st)?'cleaning':RE_PAUSE.test(st)?'pause':null);
  const holdMaintenance=(cur,kind)=>{
    if(cur){
      cur.maintenance=cur.maintenance||{kind,since:now};
      cur.maintenance.kind=kind;
      cur.freeReads=0;cur.firstFreeAt=null;cur.idleSince=null;cur.idleReads=0;cur.stopSnapshot=null;cur.drop=null;cur.nextCandidate=null;
      cur.speedSamples=[];
    }
    const job=cur?{name:cur.name,plannedM:cur.plannedM??null,printedM:cur.maxM??null,progress:cur.progress??null,
      copiesDone:cur.lastCopiesDone??null,copiesTotal:cur.lastCopiesTotal??null,widthM:cur.widthM??null,
      metricUnitsVerified:cur.metricUnitsVerified===true,liveQuality:cur.lastLiveQuality||'ambiguous',remainingSeconds:null,speedMH:null}:null;
    return {at:now,ok:true,source:'printexp',printers:[{key:printer.key,name:printer.name,connection,
      activity:cur?'paused':'unknown',job,diagnostic:kind==='cleaning'?'maintenance_cleaning':'maintenance_pause'}],ended:[],fields:f};
  };
  if(maintenanceStatus) return holdMaintenance(mem.cur,maintenanceStatus);
  const boundaryEnds=[];
  // Même fichier annulé puis relancé depuis zéro (26/12/2026, KJ DTF UV, MD166 : 1,75 m annulés, nettoyage, relance).
  // L'ancien passage restait figé « en pause » jusqu'à ce que le nouveau dépasse ses mètres.
  // Un compteur bas ne prouve rien ; un compteur bas, cohérent, qui monte RESTART_UPS fois en 30 s est une vraie relance.
  if(mem.cur&&activity==='printing'){
    const old=mem.cur;
    const real=!f.foreign&&!old.multi&&f.metricUnitsVerified===true&&old.name&&f.jobName===old.name&&(!f.activeJob||f.activeJob===old.name)&&f.copiesTotal===1&&f.copiesDone===0&&
      f.plannedM>0&&f.progress!=null&&f.progress>=0&&f.printedM!=null&&f.printedM>=0&&Math.abs(f.printedM-f.plannedM*f.progress/100)<=Math.max(.05,f.plannedM*.03);
    // Les mètres seuls : si le fichier relancé est plus court, son pourcentage dépasse vite l'ancien (5,85 m → 4,22 m).
    if(real&&f.printedM<(old.maxM||0)-.1){
      const r=old.restart;
      if(!r||f.progress<r.last||now-r.lastAt>60000)old.restart={at:now,progress:f.progress,m:f.printedM,last:f.progress,lastAt:now,ups:0};
      else{
        if(f.progress>r.last)r.ups++;
        r.last=f.progress;r.lastAt=now;
        if(r.ups>=RESTART_UPS&&now-r.at>=30000){
          const oldDone=!old.cancelSeen&&(old.progress||0)>=COMPLETE_PCT,oldPlan=old.plannedM||null;
          boundaryEnds.push({printer:printer.key,name:old.name,endedAt:r.at,reportedM:oldDone&&oldPlan?oldPlan:(old.maxM||null),plannedM:oldPlan,outcome:oldDone?'completed':old.cancelSeen?'cancelled':'unknown',
            review:oldDone||old.cancelSeen?null:'توقفت الطبعة ثم أُعيد نفس الملف من البداية — أكّد الأمتار المهدورة',
            raw:{explicit_cancel:!!old.cancelSeen,metric_units_verified:old.metricUnitsVerified===true,progress:old.progress,measured_m:old.maxM||null,completion_threshold_pct:COMPLETE_PCT,restarted:true,boundary:true,integrity_version:74,diagnostic_samples:old.trace||[]}});
          mem.cur={name:f.jobName,maxM:0,plannedM:null,progress:0,firstSeen:r.at,firstM:r.m,firstProg:r.progress,metricUnitsVerified:true};
        }
      }
    }else if(real)old.restart=null;
  }
  if(mem.cur?.maintenance){
    const old=mem.cur, kind=old.maintenance.kind;
    const matching=!!(old.name&&f.jobName===old.name&&(!f.activeJob||f.activeJob===old.name)&&!f.foreign);
    const samePlan=old.plannedM>0&&f.plannedM>0&&Math.abs(f.plannedM-old.plannedM)<=Math.max(.03,old.plannedM*.02);
    const coherent=f.metricUnitsVerified===true&&f.copiesTotal===1&&f.progress!=null&&f.progress>=0&&f.progress<=100&&f.printedM!=null&&f.printedM>=0&&f.plannedM>0&&Math.abs(f.printedM-f.plannedM*f.progress/100)<=Math.max(.05,f.plannedM*.03);
    const advanced=matching&&samePlan&&coherent&&f.progress>(old.progress||0)&&f.printedM>(old.maxM||0);
    const complete=matching&&samePlan&&coherent&&(f.copiesDone>=f.copiesTotal||(advanced&&f.progress>=COMPLETE_PCT));
    const confirmedCancel=connection!=='disconnected'&&RE_CANCEL.test(st);
    const distinctNew=activity==='printing'&&!f.foreign&&coherent&&f.jobName&&f.jobName!==old.name&&(!f.activeJob||f.activeJob===f.jobName)&&f.progress<=15&&f.copiesDone===0;
    if(connection==='disconnected'||activity==='unknown'){
      old.gap=true;old.freeReads=0;old.firstFreeAt=null;old.idleSince=null;old.idleReads=0;old.nextCandidate=null;
      return {at:now,ok:true,source:'printexp',printers:[{key:printer.key,name:printer.name,connection,activity:'unknown',job:null,diagnostic}],ended:[],fields:f};
    }
    if(confirmedCancel||activity==='error'||(activity==='printing'&&advanced)||(activity==='idle'&&complete)){
      // Resume or a genuinely evidenced terminal result; do not use the time spent cleaning for a stop timer.
      delete old.maintenance;old.freeReads=0;old.firstFreeAt=null;old.idleSince=null;old.idleReads=0;
    }else if(distinctNew){
      // Existing two-sample boundary confirmation handles a genuinely different job.
      if(old.idleSince==null)old.idleSince=now;
    }else return holdMaintenance(old,kind);
  }
  const busy = activity === 'printing' || activity === 'paused';
  if(mem.cur&&connection!=='disconnected'&&RE_CANCEL.test(st))mem.cur.cancelSeen=true;
  // A new, distinctly named job after observed idle requires two coherent samples.
  // A fleeting name or counter change alone never starts a second run.
  if(busy && mem.cur && mem.cur.idleSince!=null){
    const old=mem.cur;
    const validNew=f.jobName && old.name && f.jobName!==old.name && f.copiesTotal===1 && f.copiesDone===0 &&
      f.plannedM>0 && f.progress!=null && f.progress>=0 && f.progress<=15 && f.printedM!=null && f.printedM>=0 &&
      Math.abs(f.printedM-f.plannedM*f.progress/100)<=Math.max(0.03,f.plannedM*0.03);
    if(validNew){
      const c=old.nextCandidate;
      if(c&&c.name===f.jobName&&now>c.at&&now-c.at<=15000&&f.progress>=c.progress&&f.printedM>=c.m){
        // Un nouveau fichier a démarré : le précédent est forcément fini. ≥ 99,5 % ⇒ terminé (toute la longueur), sinon annulé (mètres lus).
        const oldDone=!old.cancelSeen&&(old.progress||0)>=COMPLETE_PCT, oldPlan=old.plannedM||null;
        boundaryEnds.push({printer:printer.key,name:old.name,endedAt:old.idleSince,reportedM:oldDone&&oldPlan?oldPlan:(old.maxM||null),plannedM:oldPlan,outcome:oldDone?'completed':old.cancelSeen?'cancelled':'unknown',review:!oldDone&&!old.cancelSeen?'انتهت المتابعة دون دليل إلغاء أو اكتمال — تحقق من النتيجة':old.maxM||oldDone?null:'لم يُقرأ أي طول لهذه الطبعة — أكّد الأمتار',raw:{explicit_cancel:!!old.cancelSeen,metric_units_verified:old.metricUnitsVerified===true,progress:old.progress,measured_m:old.maxM||null,completion_threshold_pct:COMPLETE_PCT,boundary:true,integrity_version:73,diagnostic_samples:old.trace||[]}});
        mem.cur={name:f.jobName,maxM:0,plannedM:null,progress:0,firstSeen:c.at,firstM:c.m,firstProg:c.progress,metricUnitsVerified:c.metricUnitsVerified===true&&f.metricUnitsVerified};
      }else{
        old.nextCandidate={name:f.jobName,at:now,progress:f.progress,m:f.printedM,metricUnitsVerified:f.metricUnitsVerified};
        return {at:now,ok:true,source:'printexp',printers:[{key:printer.key,name:printer.name,connection,activity:'unknown',job:null,diagnostic:'finish_pending'}],ended:[],fields:f};
      }
    }else old.nextCandidate=null;
  }
  // Début d'impression : le fichier imprimé est celui qui vient d'apparaître dans la liste ; sinon le dernier de la liste.
  // (Le cadre du bas peut afficher un ancien travail resté en tête de liste : cas « f22 » du 29/11/2026.)
  if (busy && !mem.cur) {
    const known = new Set(mem.jobsBefore || []);
    const fresh = (f.jobs || []).filter(n => !known.has(n));
    mem.cur = { name: f.activeJob || (fresh.length ? fresh[fresh.length - 1] : ((f.jobs || []).slice(-1)[0] || f.jobName || null)), maxM: 0, plannedM: null, progress: 0, firstSeen: now, firstM: f.printedM, firstProg: f.progress, metricUnitsVerified:f.metricUnitsVerified };
  }
  // A busy printer with a zeroed/missing panel is not a new physical pass.
  // MD19: 79.14% / 8.58 m -> 0% / 0 m / 0 planned -> same file at 86.22%.
  // Keep the original tracker key and last good counters; never emit a cancellation.
  if (busy && mem.cur && (mem.cur.progress || 0) - (f.progress ?? -1) >= 30 && (f.progress == null || f.progress <= 20)) {
    const old=mem.cur;
    const distinct=!!(f.activeJob && old.name && f.activeJob!==old.name);
    const coherent=f.plannedM>0 && f.copiesTotal>0 && f.printedM!=null && f.progress!=null &&
      Math.abs(f.printedM-f.plannedM*f.progress/100)<=Math.max(0.03,f.plannedM*0.03);
    // A partial same-name run cannot be proved restarted by a falling UI counter.
    const nearComplete=!old.cancelSeen&&(old.progress||0)>=COMPLETE_PCT && f.plannedM>0 && f.copiesTotal>0 && f.progress!=null && f.printedM!=null;
    if ((!coherent && !nearComplete) || (!distinct && !nearComplete)) {
      old.drop=null;old.gap=true;old.freeReads=0;if(coherent)old.reset=true;
      return {at:now,ok:true,source:'printexp',printers:[{key:printer.key,name:printer.name,connection,activity:'unknown',job:null,diagnostic:'counter_recovery_pending'}],ended:[],fields:f};
    }
  }
  // Enchaînement sans arrêt (même fichier relancé ou fichier suivant) : l'avancement retombe d'un coup.
  // La machine ne passe au travail suivant qu'après la fin du précédent ⇒ ≥ 95 % : terminé (toute la longueur),
  // sinon annulé avec les mètres lus. Cas réel : « AFRICA GC NEW X2 » 97,16 % → 1,81 % le 06/12/2026 à 03:30.
  // Confirmé sur deux lectures (la seconde ne redescend pas) : un seul échantillon bas reste un « compteur réinitialisé ».
  if (busy && mem.cur && f.progress != null && (mem.cur.progress || 0) - f.progress >= 30 && f.progress <= 20) {
    const old = mem.cur, c = old.drop;
    if (c && now - c.at <= 90000 && f.progress >= c.progress) {
      const plan = old.plannedM || null, done = !old.cancelSeen && (old.progress || 0) >= COMPLETE_PCT;
      boundaryEnds.push({ printer: printer.key, name: old.name, endedAt: c.at, reportedM: done && plan ? plan : (old.maxM || null), plannedM: plan,
        outcome: done ? 'completed' : old.cancelSeen ? 'cancelled' : 'unknown', review: !done&&!old.cancelSeen?'انتهت المتابعة دون دليل إلغاء أو اكتمال — تحقق من النتيجة':null,
        raw: { explicit_cancel:!!old.cancelSeen,metric_units_verified:old.metricUnitsVerified===true, progress: old.progress, measured_m:old.maxM||null,completion_threshold_pct:COMPLETE_PCT, transition: true, integrity_version: 72, diagnostic_samples: old.trace || [] } });
      mem.cur = { name: f.jobName || old.name, maxM: 0, plannedM: null, progress: 0, firstSeen: c.at, firstM: c.m, firstProg: c.progress,
        staleM: c.m > 0 ? c.m : null, metricUnitsVerified:c.metricUnitsVerified===true&&f.metricUnitsVerified };   // la case « longueur » peut garder la valeur du travail précédent
    } else old.drop = { at: now, progress: f.progress, m: f.printedM, metricUnitsVerified:f.metricUnitsVerified };
  } else if (mem.cur) mem.cur.drop = null;
  if (activity === 'unknown' && mem.cur) mem.cur.gap = true;
  if (activity === 'idle') mem.jobsBefore = f.jobs || [];
  const cur = mem.cur;
  // Unité douteuse sur une lecture (fenêtre cachée, redémarrage…) : les mètres sont mis de côté.
  // 12/12/2026 : le doute restait jusqu'à la fin de la tâche (« b 6.prt » sur UV) alors que PrintExp redevenait cohérent.
  // Il est levé après UNIT_RECHECK lectures consécutives cohérentes du même fichier (1 copie, longueur = taille × avancement).
  if(cur&&busy){
    if(!f.metricUnitsVerified){cur.metricUnitsVerified=false;cur.unitOk=0;}
    else if(cur.metricUnitsVerified===false||cur.mismatch||cur.reset){
      const exp=f.plannedM>0&&f.progress>0&&f.progress<=100?f.plannedM*f.progress/100:null;
      const ok=!!(f.jobName&&cur.name&&f.jobName===cur.name&&f.copiesTotal===1&&f.copiesDone>=0&&f.copiesDone<=1&&exp!=null&&f.printedM!=null&&f.printedM<=f.plannedM&&Math.abs(f.printedM-exp)<=Math.max(0.05,exp*0.03));
      cur.unitOk=ok?(cur.unitOk||0)+1:0;
      // Même règle pour un nom mal lu ou un compteur qui a reculé un instant : 10 lectures cohérentes rétablissent la cohérence
      // (jamais pour une tâche multi-copies). La trace garde l'information pour la revue.
      if(cur.unitOk>=UNIT_RECHECK){if(cur.mismatch||cur.reset)cur.recovered=true;cur.metricUnitsVerified=true;cur.mismatch=false;cur.reset=false;cur.unitOk=0;}
    }
  }
  if(cur){
    if(connection!=='disconnected'&&RE_CANCEL.test(st))cur.cancelSeen=true;
    else if(busy&&f.jobName===cur.name&&f.progress!=null&&f.printedM!=null&&f.progress>(cur.progress||0)&&f.printedM>(cur.maxM||0))cur.cancelSeen=false;
    const sample={at:now,status:f.status,busy:f.busy,activity,job:f.jobName,progress:f.progress,m:f.printedM,planned:f.plannedM,copiesDone:f.copiesDone,copiesTotal:f.copiesTotal};
    cur.trace=[...(cur.trace||[]).slice(-19),sample];
  }
  if (busy && cur) {
    // Le travail verrouillé dans « Print job list » fait foi : il corrige un nom mal deviné au départ
    // (ou repris d'un état sauvegardé par une ancienne version) — cas « SYSTEM PUB » au lieu de « E CONCEPT 1 », 06/12 15:12.
    if (f.activeJob && cur.name !== f.activeJob) { cur.name = f.activeJob; cur.mismatch = false; }
    if(cur.idleSince!=null){cur.idleSince=null;cur.idleReads=0;cur.stopSnapshot=null;}
    if(!cur.name && f.jobName)cur.name=f.jobName;
    if (f.printedM != null && cur.lastM != null && f.printedM < cur.lastM - 0.05) cur.reset = true;
    if (f.progress != null && cur.lastProgress != null && f.progress < cur.lastProgress - 5) cur.reset = true;
    if (f.printedM != null) cur.lastM = f.printedM;
    if (f.progress != null) cur.lastProgress = f.progress;
    if (!f.foreign && f.copiesTotal != null) { cur.lastCopiesDone = f.copiesDone; cur.lastCopiesTotal = f.copiesTotal; }
    if (f.jobName && cur.name && f.jobName !== cur.name) cur.mismatch = true;
    if (f.copiesTotal > 1) cur.multi = true;
    if (cur.staleM != null && f.printedM != null && Math.abs(f.printedM - cur.staleM) > 0.005) cur.staleM = null;
    if (f.printedM > 0 && cur.staleM == null) cur.maxM = Math.max(cur.maxM || 0, f.printedM);
    // Chute d'avancement en attente de confirmation (fichier suivant lancé, souvent du même nom) : la taille affichée
    // est déjà celle du travail suivant — ne pas l'écrire sur le travail en cours (12/12/2026 : « b 6.prt » 10,78 m
    // clôturé à 97,62 % avec 0,21 m, la taille du fichier suivant).
    if (f.plannedM > 0 && !cur.drop) cur.plannedM = f.plannedM;
    if(f.widthM>0 && f.jobName===cur.name && !cur.drop)cur.widthM=f.widthM;
    if (f.progress != null && f.progress >= 0) cur.progress = Math.max(cur.progress || 0, f.progress);
  }
  const single = f.copiesTotal === 1 && f.copiesDone >= 0 && f.copiesDone <= 1;
  const expected = f.plannedM > 0 && f.progress >= 0 && f.progress <= 100 ? f.plannedM * f.progress / 100 : null;
  const stalePanel = !!(cur && cur.staleM != null && f.plannedM > 0 && f.progress != null);
  const consistent = stalePanel ? !!(cur.name && f.jobName === cur.name && single) : !!(cur && !cur.mismatch && !cur.multi && !cur.reset && single && cur.name && f.jobName === cur.name && expected != null && f.printedM != null && f.printedM >= 0 && f.printedM <= f.plannedM && Math.abs(f.printedM - expected) <= Math.max(0.15, expected*0.3));
  // Speed is a measured average over a bounded window, never used for stock.
  let speed = null;
  if (cur) {
    if (!consistent || activity !== 'printing') cur.speedSamples = [];
    else {
      const points = (cur.speedSamples || []).filter(p => now - p.at <= 120000 && p.at < now);
      points.push({ at: now, m: stalePanel ? f.plannedM * f.progress / 100 : f.printedM, progress:f.progress });
      cur.speedSamples = points.slice(-150); // retain the existing 120-second time window at 1-second sampling
      const first = cur.speedSamples[0], dt = (now - first.at)/1000, dm = points[points.length-1].m-first.m;
      if(dt>=30 && dm>0 && dm/dt*3600<=500) speed = Math.round(dm/dt*360000)/100;
      if(dt>=60 && dm<0.01 && diagnostic==='ok') diagnostic='counter_not_moving';
    }
  }
  // Travail lancé mais rien d'imprimé (préchauffage, nettoyage, envoi des données) : « في التحضير », pas une incohérence.
  if(activity==='printing' && (diagnostic==='ok'||diagnostic==='counter_not_moving') && !(f.progress>0) && !(f.printedM>0)) diagnostic='preparing';
  if(busy && !consistent && diagnostic==='ok') diagnostic = !cur?.name ? 'name_missing' : 'meters_ambiguous';
  if(f.foreign && (diagnostic==='ok'||diagnostic==='meters_ambiguous')) diagnostic='viewing_other_job';
  if(cur&&busy)cur.lastLiveQuality=consistent?'consistent':'ambiguous';
  const nativeEta = consistent && activity === 'printing' && diagnostic!=='counter_not_moving' ? pxRemainingSeconds(f.remain) : null;
  const job = busy ? { metricUnitsVerified:cur?.metricUnitsVerified===true&&f.metricUnitsVerified, name: cur?.name || f.jobName, widthM: consistent ? cur?.widthM ?? null : null, plannedM: cur?.plannedM ?? f.plannedM, printedM: stalePanel ? Math.round(f.plannedM * f.progress / 100 * 100) / 100 : cur?.maxM > 0 ? cur.maxM : f.printedM, progress: f.progress, copiesDone: f.copiesDone, copiesTotal: f.copiesTotal, remainingSeconds: nativeEta, speedMH: speed, liveQuality: consistent ? 'consistent' : 'ambiguous' } : null;
  const ended = boundaryEnds;
  // A partially printed job cannot end on one disabled-control sample.
  // Preserve the same run across transient idle, errors and UI counter regression.
  // A real near-complete reading or a stable stop is required.
  let finish = false, decided = false;
  // Two free-button samples may confirm an already evidenced completion/cancel, never infer cancellation.
  // For a partial run hold the identity during transient idle; only stable idle can close it as unknown.
  if(cur && f.free===true && activity==='idle'){
    if(cur.freeReads==null||cur.freeReads===0){cur.firstFreeAt=now;cur.idleSince=now;}
    cur.freeReads=(cur.freeReads||0)+1;
    const matching=!f.jobName||!cur.name||f.jobName===cur.name;
    const terminalEvidence=cur.cancelSeen||(cur.progress||0)>=COMPLETE_PCT||(matching&&((f.progress||0)>=COMPLETE_PCT||(f.copiesTotal>0&&f.copiesDone>=f.copiesTotal)));
    const stableUnknown=cur.freeReads>=3&&now-cur.firstFreeAt>=UNCONFIRMED_STOP_MS;
    if(cur.freeReads>=2&&(terminalEvidence||stableUnknown)){finish=true;decided=true;}
    else {return {at:now,ok:true,source:'printexp',printers:[{key:printer.key,name:printer.name,connection,activity:'unknown',job:null,diagnostic:'finish_pending'}],ended,fields:f};}
  } else if(cur && activity!=='idle'){ cur.freeReads=0;cur.firstFreeAt=null; }
  if(decided){}
  else if(cur && (activity==='idle'||activity==='error')){
    const matching = !f.jobName || !cur.name || f.jobName===cur.name;
    const plan=cur.plannedM || f.plannedM;
    const finalProgress=Math.max(cur.progress||0,matching?(f.progress||0):0);
    const finalMeters=Math.max(cur.maxM||0,matching?(f.printedM||0):0);
    const full=activity==='idle' && !cur.multi && !cur.mismatch && !cur.reset && matching && plan>0 && finalProgress>=COMPLETE_PCT && finalMeters>=plan*0.95-Math.max(0.03,plan*0.01) && finalMeters<=plan+Math.max(0.03,plan*0.01);
    if(full&&!cur.cancelSeen)finish=true;
    else {
      if(cur.idleSince==null){cur.idleSince=now;cur.idleReads=0;cur.stopSnapshot={...f};}
      cur.idleReads++;
      // Never reuse the first partial stop as proof of cancellation.
      finish=(cur.cancelSeen&&activity==='idle'&&cur.idleReads>=2) || (cur.idleReads>=3 && now-cur.idleSince>=60000);
      if(!finish){activity='unknown';diagnostic='finish_pending';}
    }
  } else if(cur && activity==='unknown'){
    cur.idleSince=null;cur.idleReads=0;cur.stopSnapshot=null;
  }
  if (finish && cur) {
    // Fin : un travail terminé quitte la liste et le cadre du bas retombe à 0 → on garde les dernières valeurs lues pendant l'impression.
    const finalM = f.printedM > 0 && (!decided||!f.jobName||!cur.name||f.jobName===cur.name) ? Math.max(f.printedM, cur.maxM || 0) : (cur.maxM || 0);
    const planned = cur.plannedM || (f.plannedM > 0 ? f.plannedM : null);
    const endMatches=!f.jobName||!cur.name||f.jobName===cur.name;
    const prog = Math.max(cur.progress || 0, (!decided||endMatches)?(f.progress||0):0);
    const copiesDone = (!decided||endMatches)&&f.copiesTotal > 0 && f.copiesDone >= f.copiesTotal;
    const outcome = activity === 'error' ? 'failed' : cur.cancelSeen ? 'cancelled' : (prog >= COMPLETE_PCT || copiesDone) ? 'completed' : 'unknown';
    let reported = finalM || null, review = null;
    if (outcome === 'completed' && planned) reported = Math.max(reported || 0, planned);   // terminé ⇒ toute la longueur du fichier
    // Cohérence : longueur lue vs avancement × longueur du fichier (écart > 30 % et > 15 cm ⇒ à vérifier, pas de déduction)
    if (planned && prog > 0 && reported) {
      const expect = planned * Math.min(prog, 100) / 100;
      if (Math.abs(reported - expect) > Math.max(0.15, expect * 0.3)) review = `الطول المقروء ${reported.toFixed(2)} م لا يوافق التقدّم ${prog.toFixed(1)}% من ${planned.toFixed(2)} م — أكّد الأمتار`;
    }
    // Cadre figé : l'avancement a progressé mais la longueur affichée n'a pas bougé (ancien travail en tête de liste).
    if (cur.firstM != null && prog - (cur.firstProg || 0) >= 30 && (cur.maxM || 0) - cur.firstM < 0.05) review = 'خانة الطول لم تتابع هذه الطبعة (ملف قديم في أول القائمة) — أكّد الأمتار';
    if (cur.gap) review = 'انقطعت قراءة PrintExp أثناء الطبعة — أكّد الأمتار';
    if (cur.reset) review = 'تراجع عداد الطباعة أثناء الطبعة — تحقّق من عدد الطبعات والأمتار';
    if (cur.mismatch || (f.jobName && cur.name && f.jobName !== cur.name)) review = 'اسم الملف المعروض لا يطابق الطبعة — أكّد الأمتار';
    if (cur.multi || f.copiesTotal > 1) review = 'طبعة متعددة النسخ — أكّد مجموع الأمتار';
    if (!reported) review = 'لم يُقرأ أي طول لهذه الطبعة — أكّد الأمتار';
    if(outcome==='unknown')review='توقف مستمر دون تأكيد نهاية الطبعة — تحقق من الطباعة الفعلية قبل خصم الأمتار';
    // Fin décidée par le bouton Print : le nom vient du travail verrouillé et les mètres de la machine elle-même.
    // Seuls restent à vérifier : aucune longueur lue, plusieurs copies, ou une coupure de lecture sur une annulation.
    if(decided && outcome!=='unknown') review = !reported ? 'لم يُقرأ أي طول لهذه الطبعة — أكّد الأمتار' : (cur.multi || f.copiesTotal > 1) ? 'طبعة متعددة النسخ — أكّد مجموع الأمتار' : (cur.gap && outcome==='cancelled') ? 'انقطعت قراءة PrintExp أثناء طبعة ملغاة — أكّد الأمتار' : null;
    ended.push({ printer: printer.key, name: cur.name || f.jobName || null, endedAt: decided?(cur.firstFreeAt||now):now, reportedM: reported, plannedM: planned, outcome, review,
      raw: { metric_units_verified:cur.metricUnitsVerified===true,coherence_recovered:!!cur.recovered,completion_threshold_pct:COMPLETE_PCT, measured_m:finalM||null, explicit_cancel:!!cur.cancelSeen, width_m: !cur.mismatch && !cur.multi && !cur.reset ? cur.widthM ?? null : null, max_read_m: cur.maxM || 0, planned_m: planned, progress: prog, copies: f.copiesTotal ? `${f.copiesDone}/${f.copiesTotal}` : null, end_panel_m: f.printedM, integrity_version: decided ? 73 : 71, decided_by: decided ? 'print_button' : null, read_gap:!!cur.gap, diagnostic_samples: cur.trace || [] } });
    mem.cur = null;
  }
  if (activity !== 'unknown') mem.activity = activity;
  if (f.jobName) mem.jobName = f.jobName;
  return { at: now, ok: true, source: 'printexp', printers: [{ key: printer.key, name: printer.name, connection, activity, job, diagnostic }], ended, fields: f };
}
class PrintExpSource {
  // A persistent PowerShell process samples PrintExp every printExpIntervalSec; other sources keep intervalSec.
  // read() attend la ligne suivante. Relancé automatiquement s'il s'arrête.
  constructor(cfg, script, store) { this.cfg = cfg; this.script = script; this.mem = store.px || (store.px = {}); this.lastErr = null; this.last = null;
    this.streaming = true; this.proc = null; this.buf = ''; this.waiters = []; this.queue = []; this.restarts = 0; }
  intervalMs() {
    const seconds = Number(this.cfg.printExpIntervalSec ?? 1);
    return Number.isFinite(seconds) && seconds >= 1 ? Math.round(seconds * 1000) : 1000;
  }
  ensure() {
    if (this.proc) return;
    const { spawn } = require('child_process');
    const ms = this.intervalMs();
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', this.script, '-Process', this.cfg.uia.process || 'PrintExp', '-Loop', '-IntervalMs', String(ms), '-ParentPid', String(process.pid)], { windowsHide: true });
    this.proc = p; this.buf = '';
    p.stdout.setEncoding('utf8');
    p.stdout.on('data', d => { if (this.proc !== p) return; this.buf += d; let i; while ((i = this.buf.indexOf('\n')) >= 0) { const line = this.buf.slice(0, i).trim(); this.buf = this.buf.slice(i + 1); if (line) this.line(line); } });
    p.stderr.resume();
    p.on('exit', () => { if (this.proc === p) { this.proc = null; this.restarts++; if (this.mem.cur) this.mem.cur.gap = true; } });
    p.on('error', e => { if (this.proc === p) { this.lastErr = 'تعذّر تشغيل قارئ PrintExp: ' + e.message; this.proc = null; if (this.mem.cur) this.mem.cur.gap = true; } });
  }
  line(text) {
    const item = { text, at: Date.now() };
    const waiter = this.waiters.shift();
    if (waiter) waiter(this.decode(item));
    else { this.queue.push(item); if(this.queue.length>200){this.queue.shift();if(this.mem.cur)this.mem.cur.gap=true;} }
  }
  decode({ text, at: now }) {
    let els = null; try { els = JSON.parse(text); if (els && !Array.isArray(els)) els = [els]; } catch (_) {}
    let snap;
    if (!Array.isArray(els) || !els.length) { if (this.mem.cur) this.mem.cur.gap = true; this.last = null; this.lastErr = 'برنامج PrintExp غير مفتوح'; snap = { at: now, ok: false, source: 'printexp', printers: [{ key: this.cfg.printer.key, name: this.cfg.printer.name }], ended: [] }; }
    else { snap = interpretPrintExp(els, this.cfg.printer, this.mem, now); this.lastErr = snap.ok ? null : 'نافذة PrintExp مفتوحة لكن خانات الطباعة غير ظاهرة'; this.last = snap.fields; }
    return snap;
  }
  read() {
    this.ensure();
    if (this.queue.length) return Promise.resolve(this.decode(this.queue.shift()));
    return new Promise(res => {
      const t = setTimeout(() => { this.waiters = this.waiters.filter(f => f !== done); this.lastErr = this.lastErr || 'لا توجد قراءة من PrintExp'; this.last = null; if (this.mem.cur) this.mem.cur.gap = true; try { this.proc?.kill(); } catch (_) {} this.proc = null; res({ at: Date.now(), ok: false, source: 'printexp', printers: [{ key: this.cfg.printer.key, name: this.cfg.printer.name }], ended: [] }); }, 15000);
      const done = snap => { clearTimeout(t); res(snap); };
      this.waiters.push(done);
    });
  }
  stop() { try { this.proc && this.proc.kill(); } catch (_) {} this.proc = null; this.queue = []; this.buf = ''; const pending = this.waiters.splice(0); pending.forEach(done => done({ at: Date.now(), ok: false, source: 'printexp', printers: [], ended: [] })); }
}

module.exports = { applyLine, emptyModel, interpretUia, interpretPrintExp, pxFields, LogSource, UiaSource, PrintExpSource, parseTs };
