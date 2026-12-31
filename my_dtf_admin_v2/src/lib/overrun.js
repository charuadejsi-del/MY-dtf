// Fenêtre rouge « طُبع أكثر من المكتوب » : prépare l'affichage (aucun prix, jamais).
import { m } from './fmt.js';

// Écart minimal (m) sous lequel on ne dérange pas l'opérateur — identique au serveur (dtf_print_overrun_pending).
export const OVERRUN_MIN = 0.05;

export const isOverrun = (orderM, printedM) => {
  const o = Number(orderM), p = Number(printedM);
  return Number.isFinite(o) && Number.isFinite(p) && o > 0 && p > o + OVERRUN_MIN;
};

export function overrunView(x) {
  const o = Number(x.order_m), p = Number(x.printed_m);
  return {
    order_id: x.order_id,
    code: x.code,
    machine: x.machine || '',
    orderTxt: m(o),
    printedTxt: m(p),
    diffTxt: m(Math.max(0, p - o)),
  };
}
