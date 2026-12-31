// Page « à confirmer » : un client = un appel. Règles pures (testées), aucune lecture ni écriture.
/** Regroupe les commandes par client, le plus ancien d'abord ; les clients remis à plus tard passent à la fin, dans l'ordre choisi. */
export function groupCalls(rows, extra = {}, later = []) {
  const by = new Map();
  for (const r of rows) {
    const x = extra[r.id] || {}, key = x.client_id || r.client_code || r.id;
    if (!by.has(key)) by.set(key, { key, name: r.client_name || 'زبون', code: r.client_code || '', phone: r.client_phone || '', trusted: !!r.trusted, since: r.created_at, orders: [] });
    const c = by.get(key); c.orders.push({ ...x, ...r }); if (Date.parse(r.created_at) < Date.parse(c.since)) c.since = r.created_at;
  }
  const rank = c => later.indexOf(c.key);
  return [...by.values()].sort((a, b) => rank(a) - rank(b) || Date.parse(a.since) - Date.parse(b.since));
}
export const canReject = o => ['new', 'ready_to_print'].includes(o.status);
/** Décision d'une commande : yes, no, ou wait (fichiers pas encore arrivés). */
export const choice = (o, picks) => (picks[o.id] === 'no' && canReject(o) ? 'no' : o.confirmation_has_files === false || o.can_confirm === false ? 'wait' : 'yes');
export const price = o => +o.confirmation_total || 0;
/** Ce que fera le grand bouton. */
export function plan(orders, picks = {}, why = {}) {
  const yes = orders.filter(o => choice(o, picks) === 'yes'), no = orders.filter(o => choice(o, picks) === 'no'), wait = orders.filter(o => choice(o, picks) === 'wait');
  return { yes, no, wait, missing: no.some(o => !String(why[o.id] || '').trim()), sum: yes.reduce((a, o) => a + price(o), 0) };
}
export const callsText = n => (n === 1 ? 'زبون واحد' : n === 2 ? 'زبونان' : n <= 10 ? `${n} زبائن` : `${n} زبوناً`);
