import { t as _t, lang } from './i18n.js';
// Toutes les valeurs numériques sont isolées (gauche→droite) : elles ne s'inversent jamais dans le texte arabe.
const L = '⁦', R = '⁩';
export const ltr = s => L + s + R;
/** Suite courte « DTF، 2.00 م » : le mot latin ne renverse pas l'ordre du texte arabe. */
export const chain = (...p) => p.filter(Boolean).join(lang === 'fr' ? ', ' : '\u200f، ');
export const da = v => ltr((v < 0 ? '-' : '') + Math.round(Math.abs(+v || 0))) + _t(' دج');
export const m = (v, d = 2) => ltr((+v || 0).toFixed(d)) + _t(' م');
export const cm = v => ltr(String(+(+v || 0).toFixed(1))) + _t(' سم');
export const size = (w, h) => ltr(`${+w} × ${+h}`) + _t(' سم');
export const num = v => ltr(String(v ?? 0));
export const pct = v => ltr(Math.round(v) + '%');
const pad = x => String(x).padStart(2, '0');
export const time = iso => { if (!iso) return '—'; const d = new Date(iso); return ltr(`${pad(d.getHours())}:${pad(d.getMinutes())}`); };
export const date = iso => { if (!iso) return '—'; const d = new Date(iso); return ltr(`${pad(d.getDate())}/${pad(d.getMonth() + 1)}`); };
export const dt = iso => { if (!iso) return '—'; const d = new Date(iso); return ltr(`${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`); };
export const minsSince = iso => (Date.now() - new Date(iso)) / 60000;
export const dur = mn => mn < 60 ? ltr(String(Math.max(0, Math.round(mn)))) + _t(' د') : mn < 1440 ? ltr((mn / 60).toFixed(1)) + _t(' سا') : ltr((mn / 1440).toFixed(1)) + _t(' يوم');
export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const ROLE = { admin: _t('المدير'), manager: _t('المسيّر'), designer: _t('المصمّم'), printer: _t('الطابع'), client: _t('زبون') };
export const STATUS = {
  new: [_t('جديدة'), 'blue'], in_design: [_t('في التصميم'), 'violet'], ready_to_print: [_t('جاهزة للطباعة'), 'amber'],
  printing: [_t('قيد الطباعة'), 'orange'], printed: [_t('مطبوعة'), 'teal'], ready_pickup: [_t('جاهزة للاستلام'), 'teal'],
  shipped: [_t('عند شركة التوصيل'), 'indigo'], delivered: [_t('مُسلَّمة'), 'green'], rejected: [_t('مرفوضة'), 'red'], cancelled: [_t('ملغاة'), 'red'],
};
export const MODE = { pickup: _t('استلام من الورشة'), home: _t('توصيل إلى المنزل'), stopdesk: _t('مكتب شركة التوصيل') };
export const clock = mn => { const t = Math.max(0, Math.floor(mn * 60)); const h = Math.floor(t / 3600), x = Math.floor((t % 3600) / 60), s = t % 60;
  return ltr(h ? `${h}:${pad(x)}:${pad(s)}` : `${pad(x)}:${pad(s)}`); };
export const ACT = {
  new: _t('أرسل طلبية جديدة'), in_design: _t('حوّل إلى التصميم'), ready_to_print: _t('أنهى التصميم'), printing: _t('بدأ الطباعة'),
  printed: _t('أنهى الطباعة'), ready_pickup: _t('أنهى الطباعة — جاهزة للاستلام'), shipped: _t('سلّم لشركة التوصيل'), delivered: _t('سلّم للزبون'),
  rejected: _t('رفض'), cancelled: _t('ألغى'), open: _t('فتح الورشة'), closed: _t('أغلق الورشة'), idle: _t('الآلة جاهزة'), running: _t('الآلة تطبع'), maintenance: _t('صيانة'), down: _t('عطل'),
};
