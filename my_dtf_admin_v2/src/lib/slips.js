// Bons de fin d'impression (programme Windows uniquement : window.mydtfSlips).
// Toutes les 15 s, le poste demande les bons dus pour les machines qu'il lit, les imprime sans fenêtre
// sur la petite imprimante choisie pour chaque machine, puis les marque imprimés.
import { rpc } from './sb.js';
import { autoSlipHtml } from './print.js';
import {thermalPrinter,sendThermal} from './thermal.js';

const K = id => 'mydtf.slipPrinter.' + id;
export const slipsAvailable = () => typeof window !== 'undefined' && !!window.mydtfSlips;
export function getSlipPrinter(machineId) { try { return localStorage.getItem(K(machineId)) || ''; } catch (_) { return ''; } }
export function setSlipPrinter(machineId, name) { try { name ? localStorage.setItem(K(machineId), name) : localStorage.removeItem(K(machineId)); } catch (_) {} }
export async function listPrinters() { return slipsAvailable() ? (await window.mydtfSlips.printers()) || [] : []; }

let logo = '', last = 0, running = false, settingsRef = null, warned = new Set(), notify = null;
async function logoData() {
  if (logo) return logo;
  try { const b = await (await fetch('/logo-bon.png')).blob(); logo = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }); } catch (_) { logo = ''; }
  return logo;
}
export function configureSlips(st, onWarn) { settingsRef = st; notify = onWarn; }

/** Appelé après chaque relevé du collecteur (nom du poste = d.collector). */
export async function slipsTick(collector) {
  if (!slipsAvailable() || running || Date.now() - last < 15000 || !collector) return;
  running = true; last = Date.now();
  try {
    const due = await rpc('dtf_slips_due', { p_collector: collector });
    for (const o of due || []) {
      const configured = getSlipPrinter(o.machine_id);
      if(!configured)continue; // Existing per-machine opt-in is preserved.
      const printer = configured==='*'?thermalPrinter():configured;
      if (!printer) { if (!warned.has(o.machine_id)) { warned.add(o.machine_id); notify?.(`اختر «طابعة الوصولات» للآلة ${o.machine || ''} لطباعة الوصولات تلقائياً`); } continue; }
      const html = await autoSlipHtml(o, settingsRef, await logoData());
      const ok = await sendThermal(html,printer);
      if (ok === true) await rpc('dtf_slip_done', { p_order: o.order_id });
      else notify?.(`تعذّرت طباعة وصل MD${o.code}: ${ok || ''}`);
    }
  } catch (_) { /* réseau : on réessaie au prochain relevé */ }
  running = false;
}
