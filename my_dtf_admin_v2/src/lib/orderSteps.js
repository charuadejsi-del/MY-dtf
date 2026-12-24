// Boutons rapides des cartes : exactement les mêmes appels serveur et les mêmes confirmations que la fiche complète.
import { sb, q, rpc, errMsg, invokeDhd } from './sb.js';
import { get } from 'svelte/store';
import { toast, liveTick, staff, openSheet, openModal } from './store.js';
import { da } from './fmt.js';
import { liquidConfirm } from './liquidAsk.js';
import { ordersText, total } from './orderBoard.js';
const label = orders => (orders.length > 1 ? ordersText(orders.length) : 'MD' + orders[0].code);
const client = o => o.client?.full_name || o.ship_name || 'الزبون';
/** Une commande après l'autre ; une erreur n'arrête pas les suivantes et reste visible. */
export async function eachOrder(orders, call) {
  const ok = [], bad = [];
  for (const o of orders) { try { await call(o); ok.push(o); } catch (e) { bad.push({ o, msg: errMsg(e) }); } }
  if (ok.length) liveTick.update(n => n + 1);
  return { ok, bad };
}
const report = ({ ok, bad }, done) => { if (bad.length) toast(bad.map(b => `MD${b.o.code}: ${b.msg}`).join(' · '), true); else if (ok.length) toast(done); };

/** views : { panel, sheet, StageSheet, StartPrint, ShipForm } — composants fournis par la page. */
export async function runStep(orders, step, views) {
  const o = orders[0], name = label(orders);
  if (step.kind === 'open') return views.panel(o);
  if (step.kind === 'confirm') {
    const i = await rpc('dtf_confirmation_info', { p_order: o.id });
    if (!i?.can_confirm || i.confirmation_has_files === false) return views.panel(o);
    if (!await liquidConfirm(`هل اتصلت بـ ${i.client_name || client(o)}${i.client_phone ? ' (' + i.client_phone + ')' : ''} وتحققت من الملف والسعر ${da(i.confirmation_total ?? total(o))}؟`, { label: 'تأكيد الطلبية' })) return;
    await rpc('dtf_confirm_order', { p_order: o.id, p_note: null }); toast('تم تأكيد ' + name); liveTick.update(n => n + 1); return;
  }
  if (step.kind === 'assign') {
    const designers = get(staff).filter(s => s.role === 'designer' && s.active);
    if (designers.length !== 1) return openSheet(views.StageSheet, { title: 'إلى المصمّم', items: orders, fresh: true });
    if (!await liquidConfirm(`إرسال ${name} إلى المصمّم ${designers[0].full_name}؟`, { label: 'إرسال' })) return;
    return report(await eachOrder(orders, x => rpc('dtf_assign_designer', { p_order: x.id, p_designer: designers[0].id })), `عند المصمّم: ${name}`);
  }
  if (step.kind === 'print') return openModal(views.StartPrint, { orders });
  if (step.kind === 'finish') {
    if (!await liquidConfirm(`هل انتهت طباعة كل ملفات ${name}؟`, { label: 'انتهت الطباعة' })) return;
    try { await rpc('dtf_finish_printing', { p_order: o.id }); toast('انتهت طباعة ' + name); liveTick.update(n => n + 1); }
    catch (e) { toast(errMsg(e), true); views.panel(o, errMsg(e)); }
    return;
  }
  if (step.kind === 'deliver') {
    const sum = orders.reduce((a, x) => a + total(x), 0);
    if (!await liquidConfirm(`تسليم ${name} إلى ${client(o)}، مدفوعة كاملة ${da(sum)}؟ إذا دفع مبلغاً آخر ألغِ وافتح الطلبية.`, { label: 'تم التسليم والدفع' })) return;
    return report(await eachOrder(orders, x => rpc('dtf_mark_delivered', { p_order: x.id, p_amount_paid: total(x) })), 'سُلّمت ' + name);
  }
  if (step.kind === 'ship') {
    const full = await q(sb.from('dtf_orders').select('*,client:dtf_profiles!dtf_orders_client_id_fkey(full_name,phone,special_price)').eq('id', o.id).maybeSingle());
    if (!full) throw new Error('هذه الطلبية لم تعد موجودة'); return openModal(views.ShipForm, { o: full });
  }
  if (step.kind === 'track') { const r = await invokeDhd({ action: 'track' }); toast(r?.updated ? `حُدّثت حالة الطرود (${r.updated} تغيير)` : 'لا جديد من شركة التوصيل'); liveTick.update(n => n + 1); }
}
