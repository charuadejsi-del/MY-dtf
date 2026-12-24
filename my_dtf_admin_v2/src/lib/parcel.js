// Colis commun Yalidine : ce que contient le colis et ce que paie le client (le serveur recalcule et vérifie tout).
export const readyOrders = data => (data?.orders || []).filter(x => !x.blocker);
export const waitingOrders = data => (data?.orders || []).filter(x => x.blocker && x.id !== data.lead);
/** Commandes choisies, la principale toujours en premier. */
export function chosenOrders(data, selected) {
  const list = data?.orders || [], lead = list.filter(x => x.id === data.lead);
  return [...lead, ...list.filter(x => x.id !== data.lead && !x.blocker && selected?.[x.id])];
}
export function parcelTotals(data, selected, credit) {
  const orders = chosenOrders(data, selected), goods = orders.reduce((s, x) => s + (+x.amount || 0), 0);
  return { count: orders.length, goods, collect: credit ? 0 : goods, debt: credit ? goods : 0 };
}
/** Une ligne par colis : les autres commandes du même colis sont masquées si la principale est visible. */
export function hideParcelMembers(rows) {
  const seen = new Set(rows.map(o => o.order_id));
  return rows.filter(o => !((o.kind === 'carrier' || o.kind === 'livreur') && o.parcel_lead && o.parcel_lead !== o.order_id && seen.has(o.parcel_lead)));
}
/** Regroupe les commandes d'un même numéro de suivi (bordereaux, total du colis). */
export function groupByTracking(list) {
  const map = new Map();
  for (const o of list) { const g = map.get(o.tracking_number); if (!g) map.set(o.tracking_number, { ...o, codes: [o.code], ship_cod: +o.ship_cod || 0 }); else { g.codes.push(o.code); g.ship_cod += +o.ship_cod || 0; } }
  return [...map.values()].map(g => ({ ...g, codes: g.codes.sort((a, b) => a - b) }));
}
