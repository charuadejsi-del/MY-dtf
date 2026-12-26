// Page Yalidine : règles pures (testées), aucune lecture ni écriture. Un colis = un numéro de suivi, qui peut porter plusieurs commandes.
const RANK = { created: 0, pending: 0, picked: 1, transit: 2, hub: 2, out: 3, attempt: 3, hold: 3, delivered: 4, returned: 5, cancelled: 5, paid: 6 };
/** Étape sur 5 de la barre de trajet. */
export const STEP = { created: 0, pending: 0, picked: 1, transit: 2, hub: 2, out: 3, attempt: 3, hold: 3, delivered: 4, returned: 5, cancelled: 5, paid: 5 };
export const LABEL = {
  created: 'قيد التحضير', pending: 'بانتظار الاستلام', picked: 'استُلم من الورشة', transit: 'في الطريق', hub: 'في المركز', out: 'خارج للتوصيل',
  attempt: 'محاولة توصيل فاشلة', hold: 'معلّق', delivered: 'مُسلَّم، بانتظار الدفع', paid: 'مدفوع من ياليدين', returned: 'مرتجع', cancelled: 'ملغى', unknown: 'غير معروف',
};
/** Teinte de la pastille et du liquide. */
export const TONE = { created: 'gray', pending: 'gray', picked: 'blue', transit: 'blue', hub: 'blue', out: 'indigo', attempt: 'amber', hold: 'amber', delivered: 'teal', paid: 'green', returned: 'red', cancelled: 'red', unknown: 'gray' };
const cod = o => Math.max(0, Math.round(+o.ship_cod || 0));
const rank = o => RANK[o.ship_status] ?? 0;
/** Regroupe les commandes par colis. L'état du colis est celui de sa commande la moins avancée. */
export function parcels(rows = []) {
  const map = new Map();
  for (const o of rows) { const k = o.tracking_number; if (!k) continue; if (!map.has(k)) map.set(k, []); map.get(k).push(o); }
  return [...map.entries()].map(([track, list]) => {
    const orders = list.slice().sort((a, b) => a.code - b.code), lead = orders.slice().sort((a, b) => rank(a) - rank(b))[0];
    const due = orders.filter(o => o.ship_status === 'delivered' && !o.ship_paid_at), wait = due.reduce((s, o) => s + cod(o), 0);
    let status = RANK[lead.ship_status] == null ? 'unknown' : lead.ship_status;
    const settled = status === 'delivered' && wait === 0;                       // livré, rien à encaisser (dette du client ou déjà réglé)
    if (settled && orders.some(o => o.ship_status === 'paid')) status = 'paid';
    const ev = orders.map(o => (Array.isArray(o.ship_events) ? o.ship_events : [])).sort((a, b) => b.length - a.length)[0];
    return {
      track, orders, status, nocod: settled && status === 'delivered', name: lead.ship_name || '', city: lead.ship_commune || '',
      total: orders.reduce((s, o) => s + cod(o), 0), wait, due, credit: orders.some(o => o.ship_credit),
      tries: Math.max(0, ...orders.map(o => +o.ship_attempts || 0)), reason: orders.map(o => o.ship_reason).find(Boolean) || '',
      sent: orders.map(o => o.shipped_at).filter(Boolean).sort()[0] || null, paid: orders.map(o => o.ship_paid_at).filter(Boolean).sort().pop() || null,
      synced: orders.map(o => o.ship_synced_at).filter(Boolean).sort().pop() || null, events: ev,
    };
  }).sort((a, b) => String(b.sent || '').localeCompare(String(a.sent || '')));
}
/** Famille d'un colis : en route, à encaisser, encaissé, livré sans encaissement, clos. */
export const group = p => (p.status === 'paid' ? 'paid' : p.status === 'delivered' ? (p.nocod ? 'nocod' : 'ready') : ['returned', 'cancelled'].includes(p.status) ? 'closed' : 'transit');
export const needsAction = p => ['attempt', 'hold'].includes(p.status);
export const FILTERS = [['all', 'الكل'], ['transit', 'في الطريق'], ['act', 'يحتاج تدخّلاً'], ['ready', 'بانتظار الدفع'], ['paid', 'مدفوع'], ['nocod', 'مُسلَّم دون تحصيل'], ['closed', 'مرتجع / ملغى']];
export const inFilter = (p, f) => f === 'all' || (f === 'act' ? needsAction(p) : group(p) === f);
export function matches(p, q) {
  const s = String(q || '').trim().toLowerCase().replace(/^(md|#)/, '');
  return !s || [p.track, p.name, p.city, ...p.orders.map(o => String(o.code))].some(x => String(x).toLowerCase().includes(s));
}
/** Somme d'argent d'une famille (colis en route : montant attendu ; encaissé : montant des commandes payées). */
export const money = (list, g) => list.filter(p => group(p) === g).reduce((s, p) => s + (g === 'ready' ? p.wait : p.total), 0);
/**
 * Répartit le montant reçu sur les commandes à encaisser du colis (le serveur enregistre une entrée par commande, au moins 1 دج chacune).
 * L'écart avec le montant attendu est porté par la dernière commande, puis les précédentes. null si le montant ne peut pas être réparti.
 */
export function paySplit(p, typed) {
  const l = (p?.due || []).filter(o => cod(o) > 0), t = Math.round(+typed);
  if (!l.length || !Number.isSafeInteger(t) || t < l.length) return null;
  const out = l.map(o => ({ id: o.id, code: o.code, amount: cod(o) }));
  let diff = t - out.reduce((s, x) => s + x.amount, 0);
  if (diff > 0) out[out.length - 1].amount += diff;
  for (let i = out.length - 1; diff < 0 && i >= 0; i--) { const cut = Math.min(out[i].amount - 1, -diff); out[i].amount -= cut; diff += cut; }
  return diff < 0 ? null : out;
}
const EV = {
  'en préparation': 'قيد التحضير', 'pas encore expédié': 'لم يُرسَل بعد', 'a vérifier': 'يُراجَع', 'en ramassage': 'في طريق الاستلام', 'pas encore ramassé': 'لم يُستلَم بعد', 'ramassé': 'استُلم من الورشة',
  'expédié': 'أُرسل', 'transfert': 'تحويل بين المراكز', 'centre': 'وصل إلى المركز', 'en localisation': 'تحديد الموقع', 'vers wilaya': 'نحو الولاية', 'reçu à wilaya': 'وصل إلى الولاية',
  'en attente du client': 'بانتظار الزبون', 'prêt pour livreur': 'جاهز للموزّع', 'sorti en livraison': 'خارج للتوصيل', 'en attente': 'في الانتظار', 'en alerte': 'تنبيه',
  'tentative échouée': 'محاولة توصيل فاشلة', 'echèc livraison': 'فشل التوصيل', 'échec livraison': 'فشل التوصيل', 'livré': 'سُلِّم للزبون', 'retour vers centre': 'يعود إلى المركز',
  'retourné au centre': 'عاد إلى المركز', 'retour transfert': 'تحويل المرتجع', 'retour à retirer': 'مرتجع ينتظر السحب', 'retour vers vendeur': 'يعود إلى الورشة', 'retourné au vendeur': 'عاد إلى الورشة',
};
const WHY = { 'client ne répond pas': 'الزبون لا يرد', 'client injoignable': 'تعذّر الاتصال بالزبون', 'client absent': 'الزبون غائب', 'client absent (reporté)': 'الزبون غائب، مؤجَّل', 'numéro erroné': 'رقم خاطئ', 'annulé par le client': 'ألغاه الزبون', 'refusé par le client': 'رفضه الزبون', 'adresse erronée': 'عنوان خاطئ' };
export const reasonText = r => (r ? WHY[String(r).trim().toLowerCase()] || String(r) : '');
const BAD = /échou|echèc|échec|alerte|retour/i, GOOD = /^livré$/i;
/** Trajet du colis, du plus récent au plus ancien. */
export function timeline(events = []) {
  return (Array.isArray(events) ? events : []).slice().reverse().map((e, i) => {
    const s = String(e?.s || ''), m = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)/.exec(String(e?.d || ''));
    return { text: EV[s.trim().toLowerCase()] || s || '—', where: [reasonText(e?.r), e?.w].filter(Boolean).join(' · '), at: m ? `${m[3]}/${m[2]} ${m[4]}:${m[5]}` : '', kind: BAD.test(s) ? 'bad' : GOOD.test(s) ? 'ok' : '', last: i === 0 };
  });
}
export const triesText = n => (n === 1 ? 'محاولة واحدة' : n === 2 ? 'محاولتان' : n <= 10 ? n + ' محاولات' : n + ' محاولة');
export const parcelsText = n => (n === 1 ? 'طرد واحد' : n === 2 ? 'طردان' : n <= 10 ? n + ' طرود' : n + ' طرداً');
