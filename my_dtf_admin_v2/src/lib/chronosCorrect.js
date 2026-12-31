// NEXUS CHRONOS — correction drawer logic (pure, tested). The server stays the authority: this only previews.
const ALGIERS = '+01:00';
export const MAX_SESSION = 720, MAX_GAP_MS = 16 * 3600e3, RAPID_MS = 60e3, NIGHT_END_MS = 8 * 3600e3;

// "2026-12-18" + "17:05" -> ISO instant in Algiers time (UTC+1, no DST).
export function algiersInstant(day, hhmm) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '') || !/^\d{2}:\d{2}$/.test(hhmm || '')) return null;
  const [h, m] = hhmm.split(':').map(Number);
  if (h > 23 || m > 59) return null;
  return new Date(`${day}T${hhmm}:00${ALGIERS}`).toISOString();
}
export function algiersClock(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('fr-DZ', { timeZone: 'Africa/Algiers', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

// Same pairing rule as nexus_chronos_private.rebuild: alternate in/out, skip duplicates < 60 s, break pairs > 16 h.
// autoIn: automatic 00:00 entry of a night worker; from 08:00 the next punch is a new entry, not his exit.
export function pairPunches(times, autoIn = null) {
  const sorted = [...times].map(t => new Date(t).getTime()).filter(Number.isFinite).sort((a, b) => a - b);
  const sessions = []; let open = null, prev = null;
  for (const t of sorted) {
    if (prev !== null && t - prev < RAPID_MS) continue;
    prev = t;
    if (open === null) { open = t; continue; }
    if (t - open > MAX_GAP_MS || (autoIn !== null && open === autoIn && t - open >= NIGHT_END_MS)) { sessions.push({ in: open, out: null }); open = t; continue; }
    sessions.push({ in: open, out: t }); open = null;
  }
  if (open !== null) sessions.push({ in: open, out: null });
  return sessions.map(s => {
    const minutes = s.out === null ? null : Math.floor((s.out - s.in) / 60000);
    return { in_at: new Date(s.in).toISOString(), out_at: s.out === null ? null : new Date(s.out).toISOString(), minutes,
      ok: minutes !== null && minutes <= MAX_SESSION };
  });
}

export function summarize(sessions, rateCents) {
  const minutes = sessions.filter(s => s.ok).reduce((n, s) => n + s.minutes, 0);
  const review = sessions.some(s => !s.ok);
  const amount = rateCents == null || review ? null : Math.round(rateCents * minutes / 60);
  return { minutes, review, amount, sessions };
}

// Preview of the day after the correction. action: {kind:'add', times:[iso]} | {kind:'ignore', ids:[id]} | {kind:'close'}
export function previewDay(events, action, rateCents) {
  const live = (events || []).filter(e => !e.ignored);
  let times = live.map(e => e.at);
  if (action?.kind === 'add') times = times.concat((action.times || []).filter(Boolean));
  if (action?.kind === 'ignore') { const drop = new Set(action.ids || []); times = live.filter(e => !drop.has(e.id)).map(e => e.at); }
  const auto = live.find(e => e.source === 'auto' && e.id % 2 === 0);
  let sessions = pairPunches(times, auto ? Date.parse(auto.at) : null);
  if (action?.kind === 'close') sessions = sessions.filter(s => s.ok);
  return summarize(sessions, rateCents);
}

export function validReason(r) { const n = String(r || '').trim().length; return n >= 3 && n <= 200; }

// autoEntry: the night worker's 00:00 entry already exists. Sending it again would be stored as the exit of the day before.
export const hasAutoEntry = events => (events || []).some(e => e.source === 'auto' && e.id % 2 === 0);
export function addTimes(day, entry, exit, autoEntry = false) {
  if (autoEntry && entry === '00:00') { if (!exit) return { error: 'الدخول 00:00 مسجّل تلقائياً. اكتب وقت الخروج فقط.' }; entry = ''; }
  const a = entry ? algiersInstant(day, entry) : null, b = exit ? algiersInstant(day, exit) : null;
  if ((entry && !a) || (exit && !b)) return { error: 'وقت غير صالح' };
  if (!a && !b) return { error: 'أدخل وقت الدخول أو الخروج' };
  if (a && b && b <= a) return { error: 'الخروج يجب أن يكون بعد الدخول' };
  const now = Date.now();
  if ((a && Date.parse(a) > now) || (b && Date.parse(b) > now)) return { error: 'لا يمكن تسجيل وقت في المستقبل' };
  return { times: [a, b].filter(Boolean) };
}

const ERR = {
  closed_period: 'هذا اليوم داخل كشف أجر محفوظ؛ لا يمكن تعديله.',
  duplicate_punch: 'توجد بصمة في نفس الدقيقة تقريباً.',
  pin_not_linked: 'الرقم غير مربوط بعامل في هذا التاريخ.',
  invalid_correction: 'السبب مطلوب (3 أحرف على الأقل) والوقت يجب ألا يكون في المستقبل.',
  admin_only: 'التصحيح للمدير فقط.',
  event_not_found: 'البصمة لم تعد موجودة. أعد التحميل.'
};
export function correctionError(e) {
  const m = String(e?.message || e || '');
  for (const k of Object.keys(ERR)) if (m.includes(k)) return ERR[k];
  return m || 'تعذّر الحفظ';
}

// A worker still at work is not a day to review: the only unpaired punch is today's last entry, less than 16 h old.
export function stillWorking(summary, day, today, nowMs = Date.now()) {
  const pending = (summary?.sessions || []).filter(s => !s.ok), last = summary?.sessions?.at(-1);
  return day === today && pending.length === 1 && pending[0] === last && !last.out_at && nowMs - Date.parse(last.in_at) <= MAX_GAP_MS;
}
