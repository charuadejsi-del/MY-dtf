// Chiffres d'une machine pour le centre de contrôle, prêts à afficher. Rien n'est estimé ici :
// une lecture absente reste « — », et la dernière tâche enregistrée est toujours annoncée comme telle.
import { m, num, clock, time, minsSince, ltr } from './fmt.js';
export function machineFacts(x, lv, display, print, printing, now = Date.now()) {
  const met = v => (v == null ? '—' : m(v, 2)), live = display.active || lv.preparing, last = !live && !!lv.last_job_name;
  const declared = printing && !live;
  const f = { live, last, declared, pct: display.progress, order: print?.order ?? null, client: print?.client || '' };
  if (live) {
    f.file = lv.job_name || 'اسم الملف غير متاح'; f.sub = f.client || 'الزبون غير مؤكد';
    f.cells = [['orders', 'المطلوب', met(display.planned)], ['check', 'المطبوع', met(display.printed)], ['roll', 'المتبقي', met(display.rem)], ['clock', display.estimated ? 'الوقت، تقديري' : 'الوقت المتبقي', display.eta == null ? '—' : clock(display.eta / 60)]];
    f.eta = display.eta == null ? (lv.preparing ? 'لم تبدأ التمريرة الأولى' : 'الوقت غير متاح') : display.eta < 60 ? 'تنتهي بعد أقل من دقيقة' : display.eta >= 5400 ? 'تنتهي بعد ' + ltr((display.eta / 3600).toFixed(1)) + ' سا' : 'تنتهي بعد ' + ltr(String(Math.round(display.eta / 60))) + ' د';
  } else if (declared) {
    f.order = x.job_code ?? null; f.file = x.job_code ? 'طلبية ' + num(x.job_code) : 'طباعة مسجّلة يدوياً'; f.sub = 'سجّلها الطابع، بدون قراءة من الآلة';
    f.cells = [['orders', 'المطلوب', x.job_meters == null ? '—' : m(x.job_meters, 2)], ['check', 'المطبوع', '—'], ['roll', 'المتبقي', '—'], ['clock', 'منذ البداية', x.job_started ? clock((now - new Date(x.job_started)) / 60000) : '—']]; f.eta = 'النسبة غير متاحة';
  } else if (last) {
    const n = v => (v == null || v === '' ? null : +v);
    f.file = lv.last_job_name; f.sub = 'آخر ملف محفوظ، ليس مباشراً'; f.pct = n(lv.last_job_progress);
    f.cells = [['orders', 'المطلوب', met(n(lv.last_job_planned_m))], ['check', 'المطبوع', met(n(lv.last_job_printed_m))], ['roll', 'النسبة', f.pct == null ? '—' : ltr(f.pct.toFixed(1) + '%')], ['clock', 'آخر قراءة له', lv.last_job_read_at ? time(lv.last_job_read_at) : '—']];
  } else { f.file = 'لا يوجد ملف محفوظ'; f.sub = 'في انتظار أول قراءة'; f.cells = null; }
  const left = +x.roll_remaining, len = +x.roll_length || 100;
  f.roll = x.roll_code ? { name: 'رولو ' + num(x.roll_code), text: ltr(left.toFixed(1) + ' / ' + len.toFixed(0)) + ' م', p: Math.max(0, Math.min(100, left / len * 100)), low: left <= +x.alert_m } : null;
  f.speed = display.speed == null ? (printing ? '—' : 'متوقفة') : ltr(display.speed.toFixed(1)) + ' م/سا';
  f.read = lv.read_at ? (live && minsSince(lv.read_at) < 1 ? 'مباشرة' : time(lv.read_at)) : '—';
  return f;
}
