// Page présence du site admin : modèle d'une journée (fonctions pures). L'affichage n'écrit rien ; la paie reste calculée par le serveur.
import { isLiveOpen, timelineHour } from './chronosView.js';

export const NIGHT_END = 8;
const pad = n => String(n).padStart(2, '0');
export const hhmm = h => { const m = Math.round(h * 60); return pad(Math.floor(m / 60)) + ':' + pad(m % 60); };
export const dur = h => { const m = Math.max(0, Math.floor(h * 60 + 0.001)); return Math.floor(m / 60) + ':' + pad(m % 60); };
export const isFriday = day => new Date(day + 'T12:00:00Z').getUTCDay() === 5;
export const initials = name => { const n = String(name || '؟').trim(); return n.split(/\s+/).slice(0, 2).map(w => Array.from(w)[0]).join(/[A-Za-z]/.test(n) ? '' : ' ').toUpperCase(); };

/** Séances du jour en heures depuis minuit (Alger). b = null : en cours. k : 'auto' (entrée de minuit), 'bad' (sortie manquante ou durée impossible). */
export function daySessions(p, day, nowMs, today) {
  const live = day === today, end = live ? timelineHour(nowMs, day) : 24;
  const list = (p?.sessions || []).map(s => {
    const a = Math.max(0, timelineHour(s.in_at, day)), out = s.out_at ? Math.min(24, timelineHour(s.out_at, day)) : null;
    if (s.state === 'closed' && out != null) return { a, b: out, k: s.auto_in ? 'auto' : '', autoOut: !!s.auto_out };
    if (live && s.state === 'open' && isLiveOpen({ open_since: s.in_at }, nowMs)) return { a, b: null, k: s.auto_in ? 'auto' : '' };
    return { a, b: out, k: 'bad', auto: !!s.auto_in, issue: s.issue || 'missing_out' };
  }).filter(s => Number.isFinite(s.a) && s.a < 24).sort((x, y) => x.a - y.a);
  return list.map((s, i) => (s.k !== 'bad' ? s : { ...s, end: s.b ?? Math.min(list[i + 1]?.a ?? 24, end, s.auto ? NIGHT_END : s.a + 8) }));
}
/** Morceaux du jour jusqu'à l'heure t. gold = payé ×1,5 : nuit (avant 08:00), au-delà des heures normales, vendredi. */
export function parts(ses, t, { normal = 8, friday = false } = {}) {
  const out = []; let used = 0;
  for (const s of ses) {
    if (s.a >= t) continue;
    if (s.k === 'bad') { const b = Math.min(t, s.end); if (b > s.a) out.push({ a: s.a, b, k: 'bad' }); continue; }
    const end = Math.min(s.b ?? t, t), cuts = [s.a, end]; if (s.a < NIGHT_END && end > NIGHT_END) cuts.push(NIGHT_END);
    const from = Math.max(s.a, NIGHT_END), lim = from + Math.max(0, normal - used); if (lim > from && lim < end) cuts.push(lim);
    cuts.sort((x, y) => x - y);
    for (let i = 1; i < cuts.length; i++) {
      const a = cuts[i - 1], b = cuts[i]; if (b - a < 1e-4) continue;
      const night = b <= NIGHT_END + 1e-6;
      out.push({ a, b, k: night || friday || used >= normal - 1e-6 ? 'gold' : 'green', live: (s.b == null || s.b > t) && i === cuts.length - 1 });
      if (!night) used += b - a;
    }
  }
  return out;
}
export const worked = ps => ps.reduce((n, x) => n + (x.k === 'bad' ? 0 : x.b - x.a), 0);
export const goldOf = ps => ps.reduce((n, x) => n + (x.k === 'gold' ? x.b - x.a : 0), 0);
/** 'in' | 'out' | 'bad' | 'none' à l'heure t. */
export function stateAt(ses, t) {
  const s = ses.filter(x => x.a < t).pop(); if (!s) return 'none';
  return s.k === 'bad' ? 'bad' : s.b == null || s.b > t ? 'in' : 'out';
}
export const hasBad = (ses, t) => ses.some(s => s.k === 'bad' && s.a < t);
/** Heure à laquelle les heures normales du jour seront atteintes (la suite est payée ×1,5) ; null si déjà atteintes ou hors travail. */
export function normalReached(ses, t, normal = 8) {
  if (stateAt(ses, t) !== 'in') return null;
  const used = ses.reduce((n, s) => (s.k === 'bad' || s.a >= t ? n : n + Math.max(0, Math.min(s.b ?? t, t) - Math.max(s.a, NIGHT_END))), 0);
  const at = Math.max(t, NIGHT_END) + normal - used; return used >= normal || at > 24 ? null : at;
}

// --- Paie du jour : même règle que nexus_payroll_private.smart_daily (migrations 191 et 241). Estimation : les séances en cours comptent jusqu'à maintenant.
export const policyOn = (info, day) => [info?.active, ...(info?.scheduled || []), ...(info?.history || []).filter(v => !v.superseded_at)].filter(v => v && v.effective_day <= day).sort((a, b) => (a.effective_day < b.effective_day ? 1 : a.effective_day > b.effective_day ? -1 : b.id - a.id))[0] || null;
export function dayPay(ses, t, rate, policy, day) {
  if (rate == null) return null;
  let minutes = 0, night = 0;
  for (const s of ses) { if (s.k === 'bad' || s.a >= t) continue; const e = Math.min(s.b ?? t, t); minutes += Math.floor((e - s.a) * 60 + 0.001); night += Math.max(0, Math.floor((Math.min(e, NIGHT_END) - s.a) * 60 + 0.001)); }
  if (!policy) return Math.round(minutes * rate / 60);
  night = Math.min(night, minutes);
  const pct = policy.overtime_percent ?? 100, normal = Math.min(minutes - night, policy.normal_minutes), extra = Math.max(0, minutes - night - policy.normal_minutes);
  return Math.round(normal * rate * (isFriday(day) ? pct : 100) / 6000) + Math.round(normal * (policy.meal_cents_per_hour || 0) / 60) + Math.round(extra * rate * pct / 6000) + Math.round(night * rate * pct / 6000);
}
/** Fiche du personnel reliée à un numéro de pointeuse : { id, kind, rates }. */
export const personOf = (directory, p) => (directory || []).find(x => (p.worker_id && x.id === p.worker_id) || (x.links || []).some(l => l.serial === p.serial && l.pin === p.pin)) || null;
export const dinars = cents => (cents == null ? '' : String(Math.round(cents / 100)));

/** Dernier pointage connu à l'heure t, pour l'écran de la pointeuse. */
export function lastPunch(people, t) {
  let best = null;
  for (const p of people) for (const s of p.ses) {
    const hit = (h, what) => { if (h != null && h <= t + 1e-3 && (!best || h > best.h)) best = { h, name: p.name, what }; };
    hit(s.a, s.k === 'auto' || s.auto ? 'دخول تلقائي' : 'دخول'); if (s.b != null && !s.autoOut) hit(s.b, 'خروج');
  }
  return best;
}
/** Sorties proposées pour une séance sans sortie : après l'entrée, avant l'entrée suivante et jamais dans le futur. */
export function exitChoices(s, max) {
  const all = s.a < NIGHT_END ? [2, 3, 4, 5, 6, 7] : [12, 16.5, 17, 18, 19, 20, 22];
  return all.filter(h => h > s.a + 0.24 && h <= max).slice(0, 4);
}
export const clampExit = (h, s, max) => Math.max(s.a + 1 / 60, Math.min(max, Math.round(h * 60) / 60));
export function parseClock(v) { const m = String(v).trim().match(/^(\d{1,2})[:.hH ]?(\d{2})$/); if (!m || +m[1] > 23 || +m[2] > 59) return null; return +m[1] + m[2] / 60; }

/** Tableau 7 / 30 jours : une ligne par employé, une case par jour. */
export function periodRows(audit, today, nowMs) {
  return (audit?.rows || []).map(r => {
    let total = 0, review = 0;
    const cells = audit.days.map(d => {
      const c = r.days[d]; if (!c) return { d, v: 0, gold: 0, rev: false, linked: false };
      const ses = daySessions(c, d, nowMs, today), t = d === today ? timelineHour(nowMs, d) : 24, ps = parts(ses, t, { friday: isFriday(d) }), v = worked(ps);
      const rev = hasBad(ses, t) || (c.anomalies || []).some(a => a.severity === 'review');
      total += v; if (rev) review++;
      return { d, v, gold: goldOf(ps), rev, linked: true, pin: c.pins?.[0] || null };
    });
    return { key: r.key, name: r.name, cells, total, review };
  });
}
