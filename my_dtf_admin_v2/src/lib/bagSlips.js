// Un seul bon pour plusieurs commandes d'un client à retirer : règles pures (testées).
/** Clients qui ont au moins deux commandes prêtes hors d'un sac. only : ne garder que ces commandes (fenêtre d'un client). */
export function bagGroups(ready = [], only = null) {
  const by = new Map();
  for (const o of ready) {
    if (o.bag_id || (only && !only.includes(o.order_id))) continue;
    if (!by.has(o.client_id)) by.set(o.client_id, { key: o.client_id, name: o.client_name || 'زبون', code: o.client_code || '', orders: [] });
    by.get(o.client_id).orders.push(o);
  }
  return [...by.values()].filter(g => g.orders.length > 1).map(g => ({ ...g, orders: g.orders.sort((a, b) => a.code - b.code) }));
}
/** Sacs encore ouverts ; dans la fenêtre d'un client, seulement ceux qui touchent ses commandes. */
export const openBags = (bags = [], only = null) => bags.filter(b => b.open && (!only || b.orders.some(o => only.includes(o.order_id))));
export const picked = (g, off = {}) => g.orders.filter(o => !off[o.order_id]).map(o => o.order_id);
export const codesText = orders => orders.map(o => 'MD' + o.code).join(' + ');
export const timesText = n => (!n ? 'لم يُطبع بعد' : n === 1 ? 'طُبع مرة واحدة' : n === 2 ? 'طُبع مرتين' : `طُبع ${n} مرات`);
