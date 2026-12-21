import { writable } from 'svelte/store';
export const me = writable(null);
export const settings = writable(null);
export const orders = writable([]);
// Services de l'atelier (DTF, UV DTF, UV DTF TPU…) : prix au mètre propres à chacun.
export const services = writable([]);
export const optionColors = writable([]);
// Prix spéciaux du client connecté, par service : { dtf: 1300, uvdtf: 1500 }.
export const myPrices = writable({});
/** Prix au mètre spécial de ce client pour un service, ou null (prix normal). */
export function specialFor(prices, id, me) { const v = prices?.[id]; return v != null ? +v : (id === 'dtf' && me?.special_price != null ? +me.special_price : null); }
export const messages = writable([]);
export const notifs = writable([]);
export const liveTick = writable(0);
export const toastMsg = writable(null);
let th;
import { settleLiquidAction } from './liquidAsk.js';
export function toast(text, error = false) { settleLiquidAction(error); toastMsg.set({ text, error }); clearTimeout(th); th = setTimeout(() => toastMsg.set(null), 3400); }
