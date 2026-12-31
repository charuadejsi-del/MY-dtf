// Tableau des commandes en cuves : règles d'affichage pures (testées). Aucune lecture réseau, aucune écriture.
import { STAGES } from './adminViews.js';

// Couleurs du liquide de chaque étape : clair, corps, fond, encre, bord.
export const TANK = {
  new: { c0: '#4B8BE6', c1: '#2A5FAA', c2: '#18386A', ink: '#A9CCFF', edge: '#2F4E78', short: 'جديدة' },
  in_design: { c0: '#8D74E8', c1: '#5E47B0', c2: '#372A70', ink: '#CFC2FF', edge: '#4A3E78', short: 'تصميم' },
  ready_to_print: { c0: '#C08A1C', c1: '#85590B', c2: '#523706', ink: '#FFD66B', edge: '#6B5420', short: 'للطباعة' },
  printing: { c0: '#E07A2C', c1: '#9C4A11', c2: '#5E2C07', ink: '#FFBE8A', edge: '#74472A', short: 'تُطبع' },
  printed: { c0: '#35A86B', c1: '#1B6E44', c2: '#0F422B', ink: '#8FF0BC', edge: '#2B6A4A', short: 'جاهزة' },
  shipped: { c0: '#25A797', c1: '#136B61', c2: '#0A413C', ink: '#7FEBDC', edge: '#23605A', short: 'توصيل' },
};
// Attente tolérée avant alerte (minutes) — même règle que l'ancien bord rouge des cartes.
export const LIMIT = { new: 60, in_design: 240, ready_to_print: 240 };
export const stageIndex = status => STAGES.findIndex(s => s.states.includes(status));
const age = (o, now) => Math.max(0, (now - Date.parse(o.updated_at)) / 60000);
export const overdue = (o, now = Date.now()) => !!o.promised_at && Date.parse(o.promised_at) < now && !['ready_pickup', 'delivered', 'cancelled', 'rejected'].includes(o.status);
export const isLate = (o, now = Date.now()) => overdue(o, now) || (!!LIMIT[o.status] && age(o, now) > LIMIT[o.status]);
/** Goutte du temps : se remplit pendant l'attente, rouge au dépassement. null = pas de limite pour cette étape. */
export function gauge(o, now = Date.now()) {
  if (overdue(o, now)) return { p: 100, tone: 'red' };
  const limit = LIMIT[o.status]; if (!limit) return null;
  const p = Math.min(100, age(o, now) / limit * 100);
  return { p: Math.max(12, p), tone: p >= 100 ? 'red' : p > 60 ? 'amber' : 'green' };
}
/** À confirmer d'abord, puis en retard, puis la plus ancienne. */
export const byUrgency = now => (a, b) => (b.needs_confirmation ? 1 : 0) - (a.needs_confirmation ? 1 : 0) || (isLate(b, now) ? 1 : 0) - (isLate(a, now) ? 1 : 0) || Date.parse(a.updated_at) - Date.parse(b.updated_at);

// Commandes qu'on peut traiter ensemble : même client, même état, même mode de remise.
const groupKey = o => (!o.client_id || o.needs_confirmation || o.order_type === 'products' || ['in_design', 'printing'].includes(o.status) || o.carrier === 'livreur') ? null
  : [o.client_id, o.status, o.delivery_mode === 'pickup' ? 'p' : 'd'].join('|');
/** Cartes d'une étape : une seule carte par client quand il a plusieurs commandes au même point. */
export function cells(list, now = Date.now()) {
  const out = [], by = new Map();
  for (const o of [...list].sort(byUrgency(now))) {
    const k = groupKey(o), g = k && by.get(k);
    if (g) { g.orders.push(o); continue; }
    const c = { key: k || o.id, orders: [o] }; if (k) by.set(k, c); out.push(c);
  }
  return out.map(c => ({ ...c, key: c.orders.length > 1 ? 'g' + c.key : c.orders[0].id }));
}
/** Prochaine étape d'une carte. tone : go = action, soft = ouverture ou suivi, warn = à confirmer. */
export function nextStep(o, many = false) {
  if (o.needs_confirmation) return { kind: 'confirm', label: 'تأكيد', tone: 'warn' };
  switch (o.status) {
    case 'new': return { kind: 'assign', label: 'للتصميم', tone: 'soft' };
    case 'in_design': return { kind: 'open', label: 'للطباعة', tone: 'soft' };
    case 'ready_to_print': return { kind: 'print', label: many ? 'اطبعها' : 'اطبع', tone: 'go' };
    case 'printing': return { kind: 'finish', label: 'إنهاء', tone: 'go' };
    case 'printed':
      if (o.order_type === 'products') return { kind: 'open', label: `الضغط ${+o.press_qty_done || 0}/${+o.press_qty_total || 0}`, tone: 'go' };
      if (o.carrier === 'livreur' && o.courier_id) return { kind: 'open', label: 'عند الموزّع', tone: 'soft' };
      return o.delivery_mode === 'pickup' ? { kind: 'deliver', label: many ? 'سلّم الكل' : 'سلّم', tone: 'go' } : { kind: 'ship', label: many ? 'طرد واحد' : 'اشحن', tone: 'go' };
    case 'ready_pickup': return { kind: 'deliver', label: many ? 'سلّم الكل' : 'سلّم', tone: 'go' };
    case 'shipped': return { kind: 'track', label: 'تتبّع', tone: 'soft' };
    default: return { kind: 'open', label: 'افتح', tone: 'soft' };
  }
}
/** Ligne d'information sous le prix : rendez-vous, employé, colis. */
export function extraLine(o, now, name, dt) {
  if (overdue(o, now)) return { t: `موعدها ${dt(o.promised_at)}، متأخرة`, tone: 'red' };
  if (o.status === 'in_design') return { t: o.designer_id ? 'عند المصمّم ' + name(o.designer_id) : 'لم يأخذها مصمّم بعد', tone: 'violet' };
  if (o.status === 'shipped') return { t: [+o.ship_attempts > 0 ? (+o.ship_attempts === 1 ? 'محاولة فاشلة' : `${+o.ship_attempts} محاولات فاشلة`) : '', o.carrier, o.ship_status_raw].filter(Boolean).join('، '), tone: +o.ship_attempts > 0 ? 'red' : 'teal' };
  if (o.status === 'printed' || o.status === 'ready_pickup') {
    const by = o.printer_id ? `طبعها ${name(o.printer_id)}، ` : '';
    if (o.status === 'printed' && o.carrier === 'livreur' && o.courier_id) return { t: 'عند الموزّع ' + name(o.courier_id), tone: 'teal' };
    return { t: by + (o.order_type === 'products' ? 'عند الضغط' : o.status === 'ready_pickup' ? 'جاهزة للاستلام' : o.delivery_mode === 'pickup' ? 'مطبوعة' : 'تنتظر الشحن'), tone: o.status === 'ready_pickup' ? 'green' : 'teal' };
  }
  return o.promised_at ? { t: 'موعدها ' + dt(o.promised_at), tone: 'muted' } : null;
}
export const total = o => (+o.print_amount || 0) + (+o.delivery_fee || 0);
export const sums = list => ({ n: list.length, m: list.reduce((a, o) => a + (+o.billed_meters || 0), 0), da: list.reduce((a, o) => a + total(o), 0) });
/** Niveau du liquide (%), selon la charge de l'étape. */
export const tankLevel = (n, top) => (n ? Math.round(30 + 40 * n / Math.max(1, top)) : 2);
/** Étapes dont le liquide vient de couler vers la suivante, entre deux lectures. */
export function flowed(before, list) {
  const pipes = new Set(), after = new Map(list.map(o => [o.id, stageIndex(o.status)]));
  if (before) for (const [id, to] of after) { const from = before.get(id); if (from !== undefined && to > from) for (let i = from; i < to; i++) pipes.add(i); }
  return { after, pipes };
}
export const ordersText = n => (n === 1 ? 'طلبية واحدة' : n === 2 ? 'طلبيتان' : n <= 10 ? `${n} طلبيات` : `${n} طلبية`);
export const initial = s => (String(s || '').trim().replace(/^(شركة|محل|مطبعة|ورشة|مؤسسة)\s+(ال)?/, '')[0] || '؟').toUpperCase();
