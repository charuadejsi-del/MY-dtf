// NEXUS CHRONOS LIVE — pure display helpers for the Windows settings panel.
const COLORS = {
  green: { hex: '#2fa463', label: 'يعمل بشكل طبيعي' },
  orange: { hex: '#f0a640', label: 'مزامنة في الانتظار أو اتصال ضعيف' },
  red: { hex: '#e5484d', label: 'خطأ أو انقطاع مؤكد' },
  gray: { hex: '#6b7280', label: 'المُجمِّع معطّل' },
};
export const chronosColor = c => COLORS[c] || COLORS.gray;

const ERRORS = {
  port_busy: 'المنفذ مشغول ببرنامج آخر', config: 'إعداد الآلة غير مكتمل', encryption: 'التشفير غير متاح في Windows',
  certificate: 'تعذّر إنشاء شهادة HTTPS المحلية', listen_ip_absent: 'عنوان الاستماع غير موجود في هذا الحاسوب (Ethernet مفصول؟)',
  station_denied: 'توكن المحطة مرفوض أو ملغى — أعد تسجيل المحطة', network: 'الإنترنت أو الخادم غير متاح — البصمات في الانتظار',
  credentials_unreadable: 'بيانات المحطة غير مقروءة (حساب Windows مختلف؟)', admin_required: 'هذه العملية للأدمين فقط',
  not_enrolled: 'المحطة غير مسجّلة', serial: 'الرقم التسلسلي غير صالح', confirmation_required: 'يلزم التأكيد',
  unknown_process: 'المنفذ يشغله برنامج غير معروف — لن يُوقف تلقائيًا', no_pilot_journal: 'لا يوجد أرشيف للبرنامج القديم',
  port_already_free: 'المنفذ متاح', start_failed: 'تعذّر تشغيل المُجمِّع', denied: 'غير مسموح',
};
export const chronosError = code => ERRORS[code] || (String(code || '').startsWith('http_') ? 'خطأ من الخادم (' + code.slice(5) + ')' : String(code || 'خطأ'));

export function ageText(iso, nowMs = Date.now()) {
  if (!iso) return '—';
  const s = Math.max(0, Math.round((nowMs - Date.parse(iso)) / 1000));
  if (s < 60) return 'منذ ' + s + ' ث';
  if (s < 3600) return 'منذ ' + Math.floor(s / 60) + ' د';
  if (s < 86400) return 'منذ ' + Math.floor(s / 3600) + ' سا';
  return 'منذ ' + Math.floor(s / 86400) + ' يوم';
}
