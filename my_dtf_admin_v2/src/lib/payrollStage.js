// Pages « الأجور » et « المكافآت » du site admin : modèle d'affichage (fonctions pures). Aucun montant n'est décidé ici : tout vient de dtf_payroll_preview.
const N = v => Number(v) || 0;
const sum = (list, k) => (list || []).reduce((n, x) => n + N(x[k]), 0);
/** Centimes → dinars, sans espace de milliers : 6382166 → « 63821.66 », 200000 → « 2000 ». */
export function money(cents) { const c = Math.round(N(cents)), a = Math.abs(c), r = a % 100; return (c < 0 ? '–' : '') + Math.floor(a / 100) + (r ? '.' + String(r).padStart(2, '0') : ''); }
export const whole = cents => { const v = Math.round(N(cents) / 100); return (v < 0 ? '–' : '') + Math.abs(v); };
/** Minutes → « 175:04 ». */
export function hm(minutes) { const m = Math.round(N(minutes)), a = Math.abs(m); return (m < 0 ? '–' : '') + Math.floor(a / 60) + ':' + String(a % 60).padStart(2, '0'); }
export const signed = (v, text) => (v > 0 ? '+' : '') + text;

/** Décomposition d'un relevé pour l'affichage. Les parts additionnées redonnent toujours le brut du serveur. */
export function breakdown(p) {
  if (!p) return null;
  const l = p.lines || [], extra = sum(l, 'overtime_amount'), meal = sum(l, 'meal_amount'), disc = N(p.discipline?.amount), gross = N(p.gross);
  return { normalMin: l.reduce((n, x) => n + (x.smart_policy ? N(x.normal_minutes) : N(x.minutes)), 0), extraMin: l.reduce((n, x) => n + (x.smart_policy ? N(x.overtime_minutes) : 0), 0), minutes: N(p.minutes),
    base: gross - extra - meal - disc, extra, meal, disc, discMin: N(p.discipline?.net_minutes), gross, advance: N(p.advance), paid: N(p.paid), remaining: N(p.remaining), carryIn: N(p.carryIn), carryOut: N(p.carryOut), review: l.filter(x => x.review).length, days: l.filter(x => N(x.minutes) > 0).length };
}
/** Pile de billets : [valeur, type, déjà pris]. Vert = heures normales, ambre = supplémentaires, blanc = repas. Ce qui est pris (avances, versements) est retiré par le haut. */
export function stackParts(b) {
  if (!b || b.gross <= 0) return [];
  const list = [[b.base + b.disc, 'g'], [b.extra, 'y'], [b.meal, 'm']]; let debt = 0, cut = b.remaining; const out = [];
  for (const x of list) if (x[0] < 0) { debt -= x[0]; x[0] = 0; }
  for (const x of list) { const d = Math.min(debt, x[0]); x[0] -= d; debt -= d; }
  for (const [v, k] of list) { const stay = Math.max(0, Math.min(v, cut)); if (stay > 0) out.push([stay, k, false]); if (v - stay > 0) out.push([v - stay, k, true]); cut -= v; }
  return out;
}
/** Situation d'un employé sur la période. */
export function sheetState(sheet, rate) {
  if (!sheet) return 'load';
  if (sheet.err) return /تتداخل/.test(sheet.err) ? 'over' : 'err';
  const p = sheet.p; if (p.locked) return N(p.remaining) > 0 ? 'due' : 'paid';
  const lines = p.lines || [];
  if (rate == null) return 'rate';
  if (lines.some(x => x.review)) return 'rev';
  if (!lines.length && !N(p.advance)) return 'none';
  if (p.issues) return 'stop';
  return N(p.remaining) > 0 ? 'due' : 'carry';
}
/** Même condition que la page d'origine : relevé sans problème, avec des heures ou une avance, pas déjà soldé. */
export const payable = p => !!p && !p.issues && ((p.lines || []).length > 0 || N(p.advance) > 0) && !(p.locked && N(p.remaining) === 0);
/** Arguments de dtf_treasury_payroll_settle : les montants attendus protègent contre un relevé périmé. */
export const settleArgs = (p, amount, method, source) => ({ p_worker: p.workerId, p_from: p.from, p_to: p.to, p_amount: amount, p_method: method, p_expected_gross: p.gross, p_expected_advance: p.advance, p_expected_paid: p.paid, p_expected_minutes: p.minutes, p_source: source });
export const batchItem = p => ({ worker: p.workerId, from: p.from, to: p.to, amount: N(p.remaining), gross: p.gross, advance: p.advance, paid: p.paid, minutes: p.minutes });

const UNITS = [100, 200, 500, 1000, 2000, 2500, 3000, 4000, 5000, 8000, 10000, 15000, 20000, 30000, 50000];
/** Valeur d'une liasse (dinars) pour que la plus haute pile tienne dans « free » pixels, à « pitch » pixels la liasse. */
export const bundleUnit = (max, pitch, free) => UNITS.find(u => max / u * pitch <= free) || 100000;

// --- Période
const D = d => new Date(d + 'T12:00:00Z'), K = d => d.toISOString().slice(0, 10);
export const addDays = (d, n) => { const x = D(d); x.setUTCDate(x.getUTCDate() + n); return K(x); };
export const monthStart = d => d.slice(0, 7) + '-01';
/** La semaine de paie commence le samedi, comme sur la page d'origine. */
export const weekStart = d => addDays(d, -((D(d).getUTCDay() + 1) % 7));
export const monthEnd = d => { const x = D(monthStart(d)); x.setUTCMonth(x.getUTCMonth() + 1); x.setUTCDate(0); return K(x); };
/** Mois voisin entier, coupé à aujourd'hui ; null s'il est dans le futur. */
export function monthShift(from, n, today) { const x = D(monthStart(from)); x.setUTCMonth(x.getUTCMonth() + n); const a = K(x); if (a > today) return null; const e = monthEnd(a); return { from: a, to: e > today ? today : e }; }
const fmt = (d, o) => new Intl.DateTimeFormat('ar-DZ-u-nu-latn', { timeZone: 'UTC', ...o }).format(D(d)).replace('،', '');
export const dayName = d => fmt(d, { weekday: 'long', day: 'numeric', month: 'long' });
export const dayShort = d => fmt(d, { day: 'numeric', month: 'long' });
export const monthName = d => fmt(d, { month: 'long' });
export const spanName = (a, b) => (a === b ? dayShort(a) : (a.slice(0, 7) === b.slice(0, 7) ? String(+a.slice(8)) : dayShort(a)) + ' إلى ' + dayShort(b));
const LETTER = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'];
/** Jours affichés en tubes : le mois entier quand la période tient dans un mois, sinon la période (62 jours au plus). */
export function dayCells(p, from, to, today) {
  const one = from.slice(0, 7) === to.slice(0, 7), a = one ? monthStart(from) : from, b = one ? monthEnd(from) : to, by = new Map((p?.lines || []).map(x => [x.date, x])), out = [];
  for (let d = a; d <= b && out.length < 62; d = addDays(d, 1)) { const x = by.get(d), out0 = d < from || d > to; out.push({ date: d, n: +d.slice(8), w: LETTER[D(d).getUTCDay()], friday: D(d).getUTCDay() === 5, off: out0 || d > today, line: x || null, min: N(x?.minutes), extra: x?.smart_policy ? N(x.overtime_minutes) : 0, review: !!x?.review }); }
  return out;
}
/** Heure locale en fraction de journée (0 à 1), bornée au jour affiché. */
export function dayFraction(iso, date) { const t = Date.parse(iso); if (!Number.isFinite(t)) return null; return Math.max(0, Math.min(1, (t - Date.parse(date + 'T00:00:00+01:00')) / 864e5)); }

// --- Récompenses et fautes
export const counts = e => e.status === 'pending' || e.status === 'approved';
export const rateOnDay = (rates, day) => [...(rates || [])].filter(r => r.effective <= day).sort((a, b) => (a.effective < b.effective ? 1 : -1))[0]?.rate ?? null;
/** Effet d'une opération sur la paie, en centimes, au tarif du jour : même calcul que discipline_period. */
export const eventValue = (e, rates) => { const r = rateOnDay(rates, e.day); return r == null ? null : Math.round((e.kind === 'reward' ? 1 : -1) * e.minutes * r / 60); };
/** Solde du mois d'un employé : en attente et validées, comme le relevé de paie. */
export function balanceOf(events, worker, from, to, rates) {
  const l = (events || []).filter(e => e.worker_id === worker && counts(e) && e.day >= from && e.day <= to), side = k => l.filter(e => e.kind === k);
  return { reward: side('reward'), penalty: side('penalty'), net: l.reduce((n, e) => n + (e.kind === 'reward' ? 1 : -1) * e.minutes, 0), value: l.reduce((n, e) => n + (eventValue(e, rates) || 0), 0) };
}
/** Fautes et récompenses en attente, puis demandes d'avance non soldées : une seule liste de décisions. */
export const waiting = board => [...(board?.events || []).filter(e => e.status === 'pending').map(e => ({ type: 'event', row: e })), ...(board?.requests || []).filter(r => r.status === 'pending' || r.status === 'approved').map(r => ({ type: 'request', row: r }))];
