// AUTHENTIC — calculations are local quotation estimates, never accounting entries.
// Keep business data and financial ledger operations on the authorized server side.
export function canAccessMultiCompany(profile) {
  return profile?.active === true && profile?.role === 'admin';
}
function safeNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, number) : 0;
}
function amount(value) {
  return Math.round(safeNumber(value) * 100) / 100;
}
export function estimateAuthenticQuote(input = {}) {
  const quantity = safeNumber(input.quantity);
  const printing = amount(safeNumber(input.meters) * safeNumber(input.pricePerMeter));
  const mounting = amount(quantity * safeNumber(input.mountingPerUnit));
  const pressing = amount(quantity * safeNumber(input.pressingPerUnit));
  const boxes = amount(quantity * safeNumber(input.boxPerUnit));
  const debiebPart = amount(printing + mounting + pressing + boxes);
  const salePrice = amount(input.salePrice);
  return {
    printing, mounting, pressing, boxes, debiebPart, salePrice,
    authenticGrossMargin: amount(Math.max(0, salePrice - debiebPart)),
    deficit: amount(Math.max(0, debiebPart - salePrice)),
  };
}
export function formatDzd(value) {
  return new Intl.NumberFormat('fr-DZ', {maximumFractionDigits:2}).format(value) + ' DA';
}

// ——— Espace AUTHENTIC : règles d'affichage pures, testées dans test/authenticBusiness.test.js.
// Les montants font foi côté serveur ; ici on ne fait que les additionner et les présenter.
export const STAGES = [['received','Reçue'],['confirmed','Confirmée'],['in_production','En fabrication'],['ready','Prête'],['delivered','Remise']];
export const stageName = s => STAGES.find(x => x[0] === s)?.[1] || (s === 'cancelled' ? 'Annulée' : s);
export const DTF_STATUS = {new:'Nouvelle',in_design:'Chez le designer',ready_to_print:'À imprimer',printing:'Impression',printed:'Presse et montage',ready_pickup:'Prête',shipped:'Expédiée',delivered:'Remise à AUTHENTIC',cancelled:'Annulée par l’atelier',rejected:'Refusée par l’atelier'};
export const foldText = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function phoneKey(p) {
  const n = String(p ?? '').replace(/\D/g,'');
  return n.startsWith('00213') ? '0'+n.slice(5) : n.length === 12 && n.startsWith('213') ? '0'+n.slice(3) : n;
}
export const waPhone = p => { const n = phoneKey(p); return /^0\d{9}$/.test(n) ? '213'+n.slice(1) : ''; };
const sum = (a, f) => amount(a.reduce((s, x) => s + safeNumber(f(x)), 0));

export function saleTotals(sale) {
  const lines = (sale.lines || []).filter(l => sale.live_stage === 'cancelled' || l.state !== 'cancelled');
  const total = sum(lines, l => l.sale_total), paid = sum((sale.payments || []).filter(p => !p.voided), p => p.amount);
  const workshop = sale.dtf && !['cancelled','rejected'].includes(sale.dtf.status) ? amount(sale.dtf.total) : sum(lines, l => l.production_total);
  return {total, paid, due: amount(total - paid), workshop, margin: Math.round((total - workshop) * 100) / 100, pieces: lines.reduce((s, l) => s + safeNumber(l.quantity), 0)};
}
export const isLate = (sale, now = Date.now()) => !!sale.promised_at && !['ready','delivered','cancelled'].includes(sale.live_stage) && Date.parse(sale.promised_at) < now;
export const isSold = s => !['received','cancelled'].includes(s.live_stage);

export function findSales(sales, q) {
  const words = foldText(q).split(/\s+/).filter(Boolean);
  if (!words.length) return sales;
  return sales.filter(s => { const h = foldText([s.code, s.client_name, s.client_phone, phoneKey(s.client_phone), s.dtf && 'MD'+s.dtf.code, ...(s.lines || []).map(l => l.title+' '+l.sku)].join(' ')); return words.every(w => h.includes(w)); });
}
export function customers(sales) {
  const map = new Map();
  for (const s of sales) {
    const key = phoneKey(s.client_phone) || 'nom:'+foldText(s.client_name).trim();
    const c = map.get(key) || {key, name: s.client_name, phone: s.client_phone, sales: [], total: 0, paid: 0, due: 0, last: s.created_at};
    c.sales.push(s);
    if (s.created_at > c.last) { c.last = s.created_at; c.name = s.client_name; }
    if (isSold(s)) { const t = saleTotals(s); c.total = amount(c.total + t.total); c.paid = amount(c.paid + t.paid); c.due = amount(c.due + t.due); }
    map.set(key, c);
  }
  return [...map.values()].sort((a, b) => b.last.localeCompare(a.last));
}
// L'Algérie est à UTC+1 toute l'année.
export const dayKey = d => new Date(new Date(d).getTime() + 3600000).toISOString().slice(0, 10);
export function finance(sales, month) {
  const inMonth = d => d && dayKey(d).startsWith(month);
  const sold = sales.filter(s => isSold(s) && inMonth(s.confirmed_at || s.created_at)).map(s => ({s, t: saleTotals(s)}));
  const pays = sales.flatMap(s => (s.payments || []).filter(p => !p.voided && inMonth(p.at)).map(p => ({...p, code: s.code, client: s.client_name})));
  const products = new Map();
  for (const {s} of sold) for (const l of s.lines) if (l.state !== 'cancelled') {
    const p = products.get(l.product_id) || {title: l.title, sku: l.sku, quantity: 0, total: 0, cost: 0};
    p.quantity += safeNumber(l.quantity); p.total = amount(p.total + safeNumber(l.sale_total)); p.cost = amount(p.cost + safeNumber(l.production_total)); products.set(l.product_id, p);
  }
  return {count: sold.length, total: sum(sold, x => x.t.total), workshop: sum(sold, x => x.t.workshop), margin: Math.round(sold.reduce((a, x) => a + x.t.margin, 0) * 100) / 100,
    collected: sum(pays, p => p.amount), payments: pays.sort((a, b) => b.at.localeCompare(a.at)), products: [...products.values()].sort((a, b) => b.total - a.total)};
}
export function workshopAccount(sales) {
  const o = sales.filter(s => s.dtf && !['cancelled','rejected'].includes(s.dtf.status));
  const billed = sum(o, s => s.dtf.total), paid = sum(o, s => s.dtf.paid);
  return {orders: o.length, billed, paid, due: amount(billed - paid)};
}
export function dailySales(sales, days = 14, now = Date.now()) {
  const keys = Array.from({length: days}, (_, i) => dayKey(now - (days - 1 - i) * 864e5)), m = Object.fromEntries(keys.map(k => [k, 0]));
  for (const s of sales) if (isSold(s)) { const k = dayKey(s.confirmed_at || s.created_at); if (k in m) m[k] = amount(m[k] + saleTotals(s).total); }
  return keys.map(k => ({day: k, total: m[k]}));
}
export const unitCost = (p, perMeter) => amount(safeNumber(p.meters_per_unit) * safeNumber(perMeter) + safeNumber(p.box_cost) + safeNumber(p.mounting_price) + safeNumber(p.pressing_price));
export const optionList = v => [...new Set(String(v ?? '').split(/[,;\n]/).map(x => x.trim().slice(0, 60)).filter(Boolean))].slice(0, 24);
export const promisedIso = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') ? new Date(d+'T16:00:00+01:00').toISOString() : null;
export function csv(rows) {
  // Une cellule qui commence par = + - @ serait exécutée par Excel : elle est neutralisée.
  const cell = v => { let s = String(v ?? ''); if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = "'"+s; if (typeof v === 'number') s = s.replace('.', ','); return '"'+s.replace(/"/g, '""')+'"'; };
  return '\ufeff'+rows.map(r => r.map(cell).join(';')).join('\r\n');
}
// Un poste relié à PrintExp / PrinterManager ne doit jamais afficher AUTHENTIC. En cas de doute : masqué.
export const isMachinePc = (desktop, paired, status, failed) => !!desktop && (!!paired || !!failed || (!!status?.configured && status?.source !== 'off'));
// « 3 pièces », « 2 rouleaux » : accord simple du premier mot de l'unité, les symboles (m, kg, m²) restent inchangés.
export const unitLabel = (quantity, unit) => {
  const [word = '', ...rest] = String(unit || 'pièce').split(' ');
  if (!(Number(quantity) >= 2) || word.length < 3 || /[sxz²]$/i.test(word)) return [word, ...rest].join(' ');
  return [word + (/(eau|eu)$/i.test(word) ? 'x' : 's'), ...rest].join(' ');
};
