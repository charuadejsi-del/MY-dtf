// NEXUS CHRONOS — pure helpers for the ZKTeco attendance page (no network, testable).
export const ANOMALY = {
  missing_out: 'خروج ناقص',
  too_long: 'مدة أطول من 12 ساعة',
  rapid_punch: 'بصمة مكرّرة',
  status_mismatch: 'دخول/خروج غير متطابق',
  closed_period: 'ضمن فترة أجور محفوظة',
  projection_error: 'خطأ في الحساب',
};
export const anomalyLabel = k => ANOMALY[k] || k;

const pad = n => String(n).padStart(2, '0');
export const hm = mn => { const m = Math.max(0, Math.floor(mn || 0)); return `${Math.floor(m / 60)}:${pad(m % 60)}`; };

export function shiftDay(day, delta) {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + delta));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

// An entry without exit counts as "present" for 12 h at most (workshop day 8:00–16:30);
// beyond that it is a missing exit to review, never live work.
export const OPEN_LIMIT_MIN = 720;
export const isLiveOpen = (p, nowMs = Date.now()) => !!p.open_since && (nowMs - Date.parse(p.open_since)) / 60000 <= OPEN_LIMIT_MIN;
// present · out: closed work, nothing open · review: anomalies or stale entry · absent: nothing.
export function personStatus(p, nowMs = Date.now()) {
  if (isLiveOpen(p, nowMs)) return 'present';
  if (p.open_since) return 'review';
  const s = p.sessions || [];
  if (s.some(x => x.state === 'closed')) return 'out';
  if (s.length) return 'review';
  return 'absent';
}
export const STATUS_LABEL = { present: 'حاضر الآن', out: 'خرج', review: 'يحتاج مراجعة', absent: 'لم يبصم' };

// Counter progresses locally from the server timestamp: no database write per second.
export function liveMinutes(p, nowMs) {
  const base = Number(p.closed_minutes || 0);
  return isLiveOpen(p, nowMs) ? base + Math.max(0, (nowMs - Date.parse(p.open_since)) / 60000) : base;
}

export function daySummary(roster, nowMs = Date.now()) {
  const c = { total: roster.length, present: 0, out: 0, review: 0, absent: 0, anomalies: 0 };
  for (const p of roster) { c[personStatus(p, nowMs)]++; c.anomalies += Number(p.anomalies || 0); }
  return c;
}

// dashboards: [{day, roster:[...]}] → one row per employee with closed minutes per day.
export function periodRows(dashboards) {
  const days = dashboards.map(d => d.day);
  const byPin = new Map();
  for (const d of dashboards) for (const p of d.roster || []) {
    const key = p.serial + ':' + p.pin;
    if (!byPin.has(key)) byPin.set(key, { key, pin: p.pin, name: p.name, has_account: p.has_account, days: {}, total: 0, anomalies: 0 });
    const row = byPin.get(key), mins = Number(p.closed_minutes || 0);
    row.days[d.day] = { mins, review: (p.sessions || []).some(s => s.state === 'anomaly') };
    row.total += mins; row.anomalies += Number(p.anomalies || 0);
  }
  return { days, rows: [...byPin.values()].sort((a, b) => Number(a.pin) - Number(b.pin) || a.pin.localeCompare(b.pin)) };
}
