// Calcul pur du coût d'un mètre imprimé (film + poudre + encre + autre) — miroir exact de la SQL (migration 221).
const n = v => (Number.isFinite(+v) && +v >= 0 ? +v : 0);
export function costParts(c) {
  const film = n(c.film), powder = n(c.powderG) * n(c.powderPriceKg) / 1000, ink = n(c.inkMl) * n(c.inkPriceL) / 1000, other = n(c.other);
  return { film, powder, ink, other, total: film + powder + ink + other };
}
export function simulate(c, sell, meters) {
  const p = costParts(c), M = n(meters), S = n(sell);
  const profitPerM = S - p.total;
  return { perMeter: p.total, profitPerM, margin: S > 0 ? profitPerM / S * 100 : 0, cost: p.total * M, profit: profitPerM * M, powderKg: n(c.powderG) * M / 1000, inkL: n(c.inkMl) * M / 1000 };
}
export const validCost = c => ['film', 'powderG', 'powderPriceKg', 'inkMl', 'inkPriceL', 'other'].every(k => c[k] !== '' && c[k] != null && Number.isFinite(+c[k]) && +c[k] >= 0) && costParts(c).total > 0;
export const fromUnit = u => u ? { film: u.film_per_m, powderG: u.powder_g, powderPriceKg: u.powder_price_kg, inkMl: u.ink_ml, inkPriceL: u.ink_price_l, other: u.other_per_m } : { film: '', powderG: '', powderPriceKg: '', inkMl: '', inkPriceL: '', other: 0 };
export function summarize(machines) {
  const priced = machines.filter(x => x.has_cost);
  const revenue = machines.reduce((s, x) => s + +x.revenue, 0), meters = machines.reduce((s, x) => s + +x.order_meters, 0);
  const cost = priced.reduce((s, x) => s + +x.cost, 0), profit = priced.reduce((s, x) => s + +x.profit, 0);
  return { revenue, meters, cost, profit, missing: machines.filter(x => !x.has_cost && (+x.order_meters > 0 || +x.meters_print > 0)).length };
}
