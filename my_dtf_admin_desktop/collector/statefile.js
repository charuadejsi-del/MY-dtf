'use strict';
// Journal local du collecteur (printexp-state.json) — écriture sûre et lecture tolérante.
// 12/12/2026 : sur le PC « DTF UV TPU », chaque redémarrage de Windows laissait le fichier vide ou rempli de zéros
// (écriture non vidée sur le disque) ; le lecteur se bloquait alors jusqu'à intervention manuelle.
// Écriture : fichier temporaire vidé sur le disque (fsync), ancien fichier gardé en .bak, puis renommage.
// Lecture : fichier principal, sinon la copie .bak ; un fichier illisible est mis de côté (jamais supprimé)
// et la lecture repart à vide avec un avertissement au lieu de bloquer.
const fs = require('fs');

function valid(st) {
  return !!st && typeof st === 'object' && !Array.isArray(st) &&
    (!st.tracker || (Array.isArray(st.tracker.pending) && Array.isArray(st.tracker.emitted) && !!st.tracker.runs && typeof st.tracker.runs === 'object'));
}

function parse(file) {
  const raw = fs.readFileSync(file, 'utf8');
  const st = JSON.parse(raw);
  if (!valid(st)) throw new Error('invalid state');
  return st;
}

function quarantine(file, now) {
  try {
    const stamp = new Date(now).toISOString().replace(/[:.]/g, '-');
    const dest = file.replace(/\.json$/i, '') + '.corrupt-' + stamp + '.json';
    fs.renameSync(file, dest);
    return dest;
  } catch (_) { return null; }
}

/** Retourne { st, warn } ; warn est un message à afficher (ou null). Ne lève jamais d'exception. */
function readState(file, now = Date.now()) {
  const bak = file + '.bak';
  let mainErr = null;
  try { return { st: parse(file), warn: null }; }
  catch (e) { mainErr = e; }
  let fromBak = null;
  try { fromBak = parse(bak); } catch (_) { fromBak = null; }
  if (mainErr.code === 'ENOENT') return { st: fromBak || {}, warn: null };
  const kept = quarantine(file, now);
  const where = kept ? ' (نسخة محفوظة للمراجعة)' : '';
  if (fromBak) return { st: fromBak, warn: 'سجل الطباعة المحلي كان تالفاً' + where + ' — استُرجعت آخر نسخة سليمة' };
  return { st: {}, warn: 'سجل الطباعة المحلي كان تالفاً' + where + ' — بدأت القراءة من جديد؛ تحقّق من آخر طبعة قبل الانقطاع' };
}

/** Écrit l'état de façon sûre ; lève une exception en cas d'échec. */
const lastBak = new Map();
function writeState(file, obj, now = Date.now()) {
  const tmp = file + '.tmp', bak = file + '.bak';
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeSync(fd, JSON.stringify(obj)); fs.fsyncSync(fd); }
  finally { fs.closeSync(fd); }
  // Copie de secours au plus une fois par minute (le journal est réécrit toutes les 3 s).
  if (now - (lastBak.get(file) || 0) >= 60000 && fs.existsSync(file)) {
    let good = false;
    try { parse(file); good = true; } catch (_) { good = false; }
    if (good) { try { fs.copyFileSync(file, bak); lastBak.set(file, now); } catch (_) {} }
  }
  fs.renameSync(tmp, file);
}

module.exports = { readState, writeState };
