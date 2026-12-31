import {writable} from 'svelte/store';
import {createEventReads} from './eventReads.js';
import {createSectionBatch} from './sectionBatch.js';
import {desktopReads,dashboardScope,desktopReadAge} from './desktopReadPolicy.js';
export const domains=['orders','bins','counter','ready','treasury','cashbox','stock','catalog','quotes_staff','attendance','confirmations','chat','activity','gmail'];
const cache=createEventReads();
const hiddenChanges=new Set();
const serverBatch=createSectionBatch();let serverTimer=null;
export function queueOperational(...sections){serverBatch.add(...sections);if(serverTimer!==null)return;serverTimer=setTimeout(()=>{serverTimer=null;invalidateOperational(...serverBatch.drain());},600);}
const signals=Object.fromEntries(domains.map(s=>[s,writable(0)]));
export const dashboardDataTick=writable(0);
export const gmailTick=signals.gmail;
export const attendanceTick=signals.attendance,confirmationsTick=signals.confirmations,quotesStaffTick=signals.quotes_staff,chatViewTick=signals.chat;
export const binsTick=signals.bins,counterTick=signals.counter,readyTick=signals.ready,treasuryTick=signals.treasury,cashboxTick=signals.cashbox,stockTick=signals.stock;
export function setOperationalSession(p){if(serverTimer!==null){clearTimeout(serverTimer);serverTimer=null;}serverBatch.clear();hiddenChanges.clear();cache.setScope(p?.id?JSON.stringify([p.id,p.role]):null)}
export function flushOperational(){if(typeof document!=='undefined'&&document.hidden)return;const relevant=[...hiddenChanges].some(s=>['orders','attendance','chat','stock','activity'].includes(s));for(const s of hiddenChanges)signals[s].update(n=>n+1);hiddenChanges.clear();if(desktopReads()&&relevant)dashboardDataTick.update(n=>n+1)}
export function invalidateOperational(...scopes){const valid=[...new Set(scopes)].filter(s=>signals[s]);cache.invalidate(...valid);if(typeof document!=='undefined'&&document.hidden){for(const s of valid)hiddenChanges.add(s);return;}for(const s of valid)signals[s].update(n=>n+1);if(desktopReads()&&valid.some(s=>['orders','attendance','chat','stock','activity'].includes(s)))dashboardDataTick.update(n=>n+1)}
export function setOperationalLive(healthy){if(cache.setHealthy(healthy)&&healthy)invalidateOperational(...domains)}
export function operationalHealthy(){return cache.isHealthy()}
export function readOperational(section,key,loader,opts){return cache.read(section,key,loader,opts)}
export function readDashboard(key,loader){const section=dashboardScope(key);return desktopReads()&&section?cache.read(section,key==='conversations'?'conversations':`dashboard:${key}`,loader,{daily:key==='recent'||key==='attendance',ttl:desktopReadAge(section,true),offlineTtl:5000}):loader();}
const views={dtf_press_station_queue:'ready',dtf_press_stats:'ready',dtf_staff_quotes_list:'quotes_staff',dtf_orders_to_confirm:'confirmations',dtf_object_board:'confirmations',dtf_bins_board:'bins',dtf_bin_ready_queue:'ready',dtf_counter_orders:'counter',dtf_counter_today:'counter',dtf_treasury_report:'treasury',dtf_treasury_pending:'treasury',dtf_cashbox_report:'cashbox',dtf_manual_catalog:'stock',dtf_material_reserve_board:'stock',dtf_stock_service_purchases:'stock'};
export function viewSection(fn){return views[fn]}
export function changedBy(fn){
 if(/^dtf_press_(receive|record|done)$/.test(fn)||fn==='dtf_manual_confirm_print')return ['ready','counter'];
 if(/^dtf_staff_quote_(offer|link)$/.test(fn))return ['quotes_staff'];
 if(/^dtf_(confirm_order|reject_unconfirmed)$/.test(fn))return ['orders','confirmations','ready','counter'];
 if(/^dtf_object_(confirm|reject|here)$/.test(fn))return ['orders','confirmations','ready','counter','stock'];
 if(fn==='dtf_order_items_set')return ['orders','ready','counter','stock'];
 if(fn==='dtf_chat_mark_read')return ['chat'];
 if(fn==='dtf_bins_config')return ['bins'];
 if(/^dtf_(bins_put_green|bin_(move|release|assign_red))$/.test(fn))return ['bins','ready','counter'];
 if(fn==='dtf_bin_create_product_order')return ['bins','ready','counter','stock','treasury','cashbox'];
 if(fn==='dtf_counter_discount'||fn==='dtf_treasury_customer_pay'||fn==='dtf_counter_pay')return ['treasury','cashbox','counter'];
 if(/^dtf_treasury_(initialize|open|close|move|resolve|reverse|adjust_balance|set_expense_limit)$/.test(fn))return ['treasury'];
 if(/^dtf_cashbox_(open|manual|classify)$/.test(fn))return ['cashbox'];
 if(/^dtf_counter_(cancel_order|create_print_order|create_product_order)$/.test(fn))return ['counter','ready','bins','stock','treasury','cashbox'];
 if(fn==='dtf_counter_deliver')return ['counter','ready','bins'];
 if(/^dtf_(counter_(confirm_return|label_printed)|set_credit_allowed)$/.test(fn))return ['counter'];
 if(/^dtf_pickup_bag_(create|undo)$/.test(fn))return ['counter'];
 if(/^dtf_(product_(save|stock_in|batch_create|photo_set)|variant_save)$/.test(fn))return ['stock','catalog'];
 return [];
}
