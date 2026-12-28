// NEXUS CHRONOS — pure helpers for the ZKTeco attendance page (no network, testable).
export const ANOMALY = {
  missing_out: 'خروج ناقص',
  too_long: 'مدة تحتاج مراجعة',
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

// An unpaired punch needs review after 16 h; this is not a cap on validated overtime.
// beyond that it is a missing exit to review, never live work.
export const OPEN_LIMIT_MIN = 960;
export const isLiveOpen = (p, nowMs = Date.now()) => {const minutes=(nowMs-Date.parse(p.open_since))/60000;return !!p.open_since&&Number.isFinite(minutes)&&minutes>=0&&minutes<=OPEN_LIMIT_MIN;};
// A session opened before midnight and still running: it shows on the new day from 00:00 (display only).
// Payroll already splits at midnight on the server; this only stops the board saying "no punch today".
export function carryOver(p, day, nowMs = Date.now()) {
  if (!p || !p.open_since || !isLiveOpen(p, nowMs)) return p;
  const dayStart = Date.parse(day + 'T00:00:00+01:00');
  const since = Date.parse(p.open_since);
  if (!(since < dayStart) || nowMs < dayStart) return p;
  if ((p.sessions || []).some(x => x.state === 'open')) return p;
  const in_at = new Date(dayStart).toISOString();
  return { ...p, carry_since: p.open_since, open_since: in_at, sessions: [...(p.sessions || []), { state: 'open', in_at, out_at: null, minutes: 0, carry: true }] };
}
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

// Display coordinates only, relative to midnight in Algeria, never payroll minutes.
export function timelineHour(at, day) {
  const timestamp = typeof at === 'number' ? at : Date.parse(at);
  return (timestamp - Date.parse(day + 'T00:00:00+01:00')) / 3600000;
}

function timelineInterval(session, day, nowMs) {
  const start = timelineHour(session.in_at, day);
  const live = session.state === 'open' && Number.isFinite(nowMs) && isLiveOpen({ open_since: session.in_at }, nowMs);
  let end = NaN;
  if (session.out_at) end = timelineHour(session.out_at, day);
  else if (live) end = timelineHour(nowMs, day);
  else if (session.state !== 'closed') end = start + 0.25;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  const clippedStart = Math.max(0, start), clippedEnd = Math.min(24, end);
  if (clippedEnd <= clippedStart) return null;
  return { start: clippedStart, end: clippedEnd, kind: session.state === 'closed' ? 'done' : live ? 'live' : 'bad' };
}

export function timelineSpan(roster, day, nowMs) {
  let lo = 7, hi = 19;
  for (const person of roster) for (const session of person.sessions || []) {
    const interval = timelineInterval(session, day, nowMs);
    if (!interval) continue;
    lo = Math.min(lo, Math.floor(interval.start));
    hi = Math.max(hi, Math.ceil(interval.end));
  }
  return { lo, hi };
}

export function timelineTicks({ lo, hi }) {
  const ticks = Array.from({ length: Math.floor((hi - lo) / 2) + 1 }, (_, i) => lo + i * 2);
  if (ticks[ticks.length - 1] !== hi) ticks.push(hi);
  return ticks;
}

export const timelinePosition = (hour, { lo, hi }) => 100 * Math.max(0, Math.min(1, (hour - lo) / (hi - lo)));

export function timelineBars(person, day, nowMs, span) {
  const bars = [];
  for (const session of person.sessions || []) {
    const interval = timelineInterval(session, day, nowMs);
    if (!interval) continue;
    const start = Math.max(span.lo, interval.start), end = Math.min(span.hi, interval.end);
    if (end <= start) continue;
    const right = timelinePosition(start, span);
    const width = Math.min(100 - right, timelinePosition(end, span) - right);
    bars.push({ right, width, kind: interval.kind, session });
  }
  return bars;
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

/* Linking UI: keep drafts separate from server data; never infer a worker from a name. */
export const NO_ACCOUNT = '__no_account__';
export const pinKey = p => JSON.stringify([p.serial, p.pin]);
export const linkDraft = p => ({ worker: p.link?.worker_id || (p.link ? NO_ACCOUNT : ''), label: p.link?.label || '' });
export const activeLinkStaff = team => (team || []).filter(s => s.active === true && s.role !== 'client');
// Display-only exclusion. Never delete or detach the historical account or its punches.
export function activeChronosRoster(roster, team) {
  const ids=new Set(activeLinkStaff(team).map(s=>s.id));
  return (roster||[]).filter(p=>!p.worker_id || ids.has(p.worker_id));
}
export function currentLinkName(pin,team) {
  const l=pin?.link;
  if(!l)return 'غير مربوط';
  if(l.worker_id && !activeLinkStaff(team).some(s=>s.id===l.worker_id))return 'ارتباط قديم — اختر عاملاً نشطاً';
  return l.name || 'غير مربوط';
}
export function linkPayload(p, draft, team) {
  const worker = draft?.worker || '';
  const label = String(draft?.label || '').trim();
  if (!worker) throw Error('worker_required');
  if (worker === NO_ACCOUNT) {
    if (!label) throw Error('label_required');
    if (Array.from(label).length > 80) throw Error('invalid_label');
    return { p_serial: p.serial, p_pin: p.pin, p_worker: null, p_label: label };
  }
  if (!activeLinkStaff(team).some(s => s.id === worker)) throw Error('worker_invalid');
  return { p_serial: p.serial, p_pin: p.pin, p_worker: worker, p_label: null };
}
const LINK_ERRORS = {
  worker_required: 'اختر العامل أو خيار بدون حساب.',
  worker_already_linked: 'هذا العامل مرتبط برقم بصمة آخر. صحّح الربط الآخر أولاً.',
  worker_invalid: 'حساب العامل غير نشط أو غير صالح.',
  label_required: 'أدخل اسم العامل بدون حساب.',
  invalid_label: 'الاسم يجب ألا يتجاوز 80 حرفًا.',
  invalid_link: 'رقم البصمة أو المحطة غير صالح.',
  pin_not_found: 'لم يتم العثور على بصمات لهذا الرقم.',
  link_overlap: 'توجد فترة ربط سابقة متداخلة؛ يلزم مراجعتها.',
  personnel_link_managed: 'هذا الرقم مرتبط بملف مهني؛ استعمل إدارة العمال.',
  link_mode_locked: 'تصحيح الربط غير متاح في وضع احتساب الأجور.',
  admin_only: 'هذه العملية متاحة للمدير فقط.',
};
export function linkError(e) {
  const message = String(e?.message || e || '');
  return Object.entries(LINK_ERRORS).find(([code]) => message.includes(code))?.[1] || 'تعذّر تنفيذ العملية. تحقّق من الاتصال ثم أعد المحاولة.';
}

// A historical PIN can be reassigned. Never aggregate distinct people into one row.
export function auditPeriod(dashboards){
 const days=dashboards.map(d=>d.day), rows=new Map();
 for(const d of dashboards)for(const p of d.roster||[]){
  const identity=p.worker_id?'account:'+p.worker_id:JSON.stringify(['local',p.serial,p.pin,p.name]);
  if(!rows.has(identity))rows.set(identity,{key:identity,name:p.name,has_account:p.has_account,pins:[],days:{},total:0,confirmed:0,worked:0,reviewDays:0,noSession:0});
  const r=rows.get(identity), key=JSON.stringify([p.serial,p.pin]);if(!r.pins.some(x=>x.key===key))r.pins.push({key,serial:p.serial,pin:p.pin});
  const c=r.days[d.day]||{mins:0,review:false,sessions:[],pins:[],anomalies:[],linked:true};
  const sessions=p.sessions||[];
  c.mins+=Number(p.closed_minutes||0);c.sessions.push(...sessions.map(s=>({...s,serial:p.serial,pin:p.pin})));c.pins.push({serial:p.serial,pin:p.pin});
  const findings=(d.anomalies||[]).filter(a=>a.serial===p.serial&&a.pin===p.pin);
  c.anomalies.push(...findings);
  c.review=c.review||Number(p.anomalies||0)>0||sessions.some(s=>s.state!=='closed')||findings.some(a=>a.severity==='review'||a.kind==='status_mismatch');
  r.days[d.day]=c;
 }
 for(const r of rows.values())for(const d of days){const c=r.days[d];if(!c)continue;
  const spans=c.sessions.filter(s=>s.state==='closed').map(s=>[Date.parse(s.in_at),Date.parse(s.out_at)]).filter(x=>Number.isFinite(x[0])&&Number.isFinite(x[1])).sort((a,b)=>a[0]-b[0]);
  let end=-Infinity;for(const [a,b] of spans){if(a<end||b<=a)c.review=true;end=Math.max(end,b);}
  if(c.mins>1440)c.review=true;
  r.total+=c.mins;if(c.review)r.reviewDays++;else if(c.sessions.length){r.worked++;r.confirmed+=c.mins;}else r.noSession++;
 }
 const list=[...rows.values()].sort((a,b)=>String(a.name).localeCompare(String(b.name),'ar'));
 return {days,rows:list,totals:list.reduce((a,r)=>({closed:a.closed+r.total,confirmed:a.confirmed+r.confirmed,review:a.review+r.reviewDays,worked:a.worked+r.worked,noSession:a.noSession+r.noSession}),{closed:0,confirmed:0,review:0,worked:0,noSession:0})};
}
export const chronosWeekday=day=>new Intl.DateTimeFormat('ar-DZ',{weekday:'long',timeZone:'UTC'}).format(new Date(day+'T12:00:00Z'));
export const chronosTime=at=>at?new Intl.DateTimeFormat('fr-DZ',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false,timeZone:'Africa/Algiers'}).format(new Date(at)):'—';
export function auditBreakMinutes(sessions){const s=(sessions||[]).filter(x=>x.state==='closed'&&x.in_at&&x.out_at).sort((a,b)=>Date.parse(a.in_at)-Date.parse(b.in_at));let total=0;for(let i=1;i<s.length;i++){const gap=Date.parse(s[i].in_at)-Date.parse(s[i-1].out_at);if(gap>0)total+=Math.floor(gap/60000);}return total;}

// Daily timeline view helpers (display only, never payroll).
export const TIMELINE_ORDER = { present: 0, review: 1, out: 2, absent: 3 };
export function timelineSort(roster, nowMs) {
  return [...roster].sort((a, b) => (TIMELINE_ORDER[personStatus(a, nowMs)] ?? 9) - (TIMELINE_ORDER[personStatus(b, nowMs)] ?? 9));
}
export function timelineRange(span, full) {
  return full ? { lo: 0, hi: 24 } : span;
}
// Bars split where the worker's day reaches `limit` worked minutes (8 h): the part beyond is marked `over`.
export function timelineSegments(person, day, nowMs, span, limit = 480) {
  const out = [];
  let used = 0;
  const sessions = [...(person.sessions || [])].sort((a, b) => Date.parse(a.in_at) - Date.parse(b.in_at));
  for (const session of sessions) {
    const interval = timelineInterval(session, day, nowMs);
    if (!interval) continue;
    const len = (interval.end - interval.start) * 60;
    const cut = interval.kind === 'bad' ? interval.end : interval.start + Math.max(0, Math.min(len, limit - used)) / 60;
    if (interval.kind !== 'bad') used += len;
    for (const [s, e, over] of [[interval.start, cut, false], [cut, interval.end, true]]) {
      const start = Math.max(span.lo, s), end = Math.min(span.hi, e);
      if (end <= start) continue;
      const right = timelinePosition(start, span);
      out.push({ right, width: Math.min(100 - right, timelinePosition(end, span) - right), kind: interval.kind, over, session,
        minutes: Math.round(len), tail: e === interval.end });
    }
  }
  return out;
}
