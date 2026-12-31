// État d'une commande dit simplement au client : texte, couleur, étape.
import { t as _t } from './i18n.js';
export const DONE = ['delivered', 'rejected', 'cancelled'];
const S = {
  new: [_t('وصلت الورشة'), '#8CFFA6', 0], in_design: [_t('عند المصمم'), '#E2C8FF', 1], ready_to_print: [_t('تنتظر الطباعة'), '#FFD24D', 2], printing: [_t('تُطبع الآن'), '#7DF09A', 2], printed: [_t('طُبعت، قيد التغليف'), '#8CFFDF', 3],
  ready_pickup: [_t('جاهزة للاستلام'), '#FFD24D', 4], shipped: [_t('في الطريق إليك'), '#A9CCFF', 4], delivered: [_t('استلمتها'), '#D2E6D7', 5], rejected: [_t('مرفوضة'), '#FFC4BD', -1], cancelled: [_t('أُلغيت'), '#FFC4BD', -1],
};
export function stateOf(o) {
  const [t, c, step] = S[o.status] || [o.status, '#fff', 0];
  if (o.stop_requested_at && !DONE.includes(o.status)) return { t: _t('طلبت الإلغاء'), c: '#FFC4BD', step };
  if (o.needs_confirmation && !DONE.includes(o.status)) return { t: _t('بانتظار تأكيد الورشة'), c: '#FFD24D', step: 0 };
  if (o.status === 'shipped' && o.carrier === 'livreur') return { t: o.courier_state === 'arrived' ? _t('الموزّع أمام بابك') : _t('مع موزّع الورشة'), c, step };
  if (o.status === 'printed' && o.opt_cut && !o.cut_done_at) return { t: _t('في مرحلة القصّ'), c, step };
  return { t, c, step };
}
export const dueOf = o => (['rejected', 'cancelled'].includes(o.status) ? Math.max(0, (+o.cancel_fee || 0) - (+o.amount_paid || 0)) : Math.max(0, (+o.print_amount || 0) + (+o.delivery_fee || 0) - (+o.amount_paid || 0)));
