// Bons de fin d'impression (programme Windows uniquement : window.mydtfSlips).
// Read immediately on the normal cadence after an order event. An empty queue
// with healthy Realtime only needs an occasional safety check.
import { rpc } from './sb.js';
import {createSlipReadGate,shouldWakeForOrder,hasConfiguredSlipPrinter} from './slipReadGate.js';
const gate=createSlipReadGate();
export const wakeSlips=event=>{if(shouldWakeForOrder(event))gate.wake();};
export const setSlipsLive=value=>gate.live(value);
import {sessionWork,sameSessionWork} from './sessionWork.js';
import { printerSlipHtml } from './print.js';
import {thermalPrinter,sendThermal} from './thermal.js';

const K = id => 'mydtf.slipPrinter.' + id;
export const slipsAvailable = () => typeof window !== 'undefined' && !!window.mydtfSlips;
export function getSlipPrinter(machineId) { try { return localStorage.getItem(K(machineId)) || ''; } catch (_) { return ''; } }
export function setSlipPrinter(machineId, name) { try { name ? localStorage.setItem(K(machineId), name) : localStorage.removeItem(K(machineId)); wakeSlips(); } catch (_) {} }
export async function listPrinters() { return slipsAvailable() ? (await window.mydtfSlips.printers()) || [] : []; }

let logo = '', running = false, settingsRef = null, warned = new Set(), notify = null;
export const slipsBusy=()=>running;
const submitted=new Set();
async function logoData() {
  if (logo) return logo;
  try { const b = await (await fetch('/logo-bon.png')).blob(); logo = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }); } catch (_) { logo = ''; }
  return logo;
}
export function configureSlips(st, onWarn) { settingsRef = st; notify = onWarn; }

/** Appelé après chaque relevé du collecteur (nom du poste = d.collector). */
export async function slipsTick(collector) {
  const owner=sessionWork(['admin','manager','printer']);
  if (!owner || !settingsRef || !slipsAvailable() || running || !collector) return;
  // Avoid a server read on stations that cannot print an automatic slip.
  if(!hasConfiguredSlipPrinter(localStorage))return;
  const token=gate.begin(owner,collector);if(token===null)return;
  running=true;
  try {
    const due = await rpc('dtf_slips_due', { p_collector: collector });
    gate.finish(token,Array.isArray(due)&&due.length===0);
    for (const o of due || []) {
      if(!sameSessionWork(owner))break;
      const configured = getSlipPrinter(o.machine_id);
      if(!configured)continue; // Existing per-machine opt-in is preserved.
      const printer = configured==='*'?thermalPrinter():configured;
      if (!printer) { if (!warned.has(o.machine_id)) { warned.add(o.machine_id); notify?.(`اختر «طابعة الوصولات» للآلة ${o.machine || ''} لطباعة الوصولات تلقائياً`); } continue; }
      try{
        const card=await rpc('dtf_printer_slip_card',{p_order:o.order_id});
        // Never issue a delivery label before completion, or an unofficial carrier label.
        if(!['counter','box','livreur'].includes(card.kind))continue;
        if(card.slip_count>0||submitted.has(o.order_id)){await rpc('dtf_slip_done',{p_order:o.order_id});continue;}
        const html=await printerSlipHtml(card,settingsRef,await logoData());
        if(await sendThermal(html,printer)){submitted.add(o.order_id);await rpc('dtf_printer_slip_log',{p_order:o.order_id,p_request:crypto.randomUUID(),p_kind:card.kind,p_result:'submitted'});await rpc('dtf_slip_done',{p_order:o.order_id});}
      }catch(e){notify?.('تعذّر إرسال أو تسجيل بون MD'+o.code+': '+(e.message||e));}
    }
  } catch (_) { gate.finish(token,false); /* normal retry after error */ }
  finally { running=false; }
}
