import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';
import { rpc } from './sb.js';
import {thermalPrinter,saveThermalPrinter,printThermal} from './thermal.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=v=>Number(v||0).toLocaleString('fr-FR',{maximumFractionDigits:2})+' دج';
const KEY='mydtf.manual.printer';
export const manualPrinter=thermalPrinter;
export const saveManualPrinter=saveThermalPrinter;
export async function manualTicketHtml(o){
 // Commande de l'application ou en livraison : pas encore de code de retrait, le bon porte alors son numéro.
 const pick=!!o.pickup_code,away=!!o.delivery_mode&&o.delivery_mode!=='pickup',priced=+o.total>0||(o.items||[]).length>0;
 const qr=!pick?'':await QRCode.toString(String(o.pickup_code),{type:'svg',margin:4,errorCorrectionLevel:'M'});
 const s=document.createElementNS('http://www.w3.org/2000/svg','svg');
 JsBarcode(s,pick?String(o.pickup_code):'MD'+o.code,{format:'CODE128',width:2,height:55,margin:15,displayValue:false});
 const bar=s.outerHTML;
 let logo='';try{const b=await(await fetch('/logo-bon.png')).blob();logo=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(b);});}catch(_){}
 const items=o.items||[], chunks=[];for(let i=0;i<items.length;i+=4)chunks.push(items.slice(i,i+4));if(!chunks.length)chunks.push([]);
 const body=chunks.map((part,i)=>`<section><header>${logo?`<img src="${logo}">`:'<strong>debieb Graphic</strong>'}<b>وصل طلبية MD${esc(o.code)} · ${i+1}/${chunks.length}</b></header>
 <div>${esc(o.client_name)} · <span dir="ltr">${esc(o.client_phone)}</span></div><div>رمز الزبون: ${esc(o.client_code)} · ${esc(o.service)}</div>
 ${o.bins?.red?.length?`<b>الصندوق الأحمر ${esc(o.bins.red.join('، '))}</b>`:''}
 <div class="bar">${bar}</div><div class="code">${esc(pick?o.pickup_code:'MD'+o.code)}</div>${pick?'':`<div class="kind">وصل طلبية، ليس بون ${away?'توصيل':'استلام'}</div>`}
 <table>${part.map(x=>`<tr><td>${esc(x.product_name)} · ${esc(x.variant_name)}<br>${x.origin==='customer'?'سلعة الزبون — مستلم: '+x.customer_received:'سلعة الورشة'}</td><td>${x.quantity} × ${money(+x.article_price + +x.print_price + +x.press_price)}<br><b>= ${money(x.quantity*(+x.article_price + +x.print_price + +x.press_price))}</b></td></tr>`).join('')}</table>
 ${!items.length?`<div>طباعة فقط · ${pick||+o.billed_meters>0?esc(o.billed_meters)+' م':'الأمتار تُحدَّد لاحقاً'}</div>`:''}
 <div class="totals">${+o.discount>0?`قبل التخفيض: ${money(+o.total + +o.discount)} · تخفيض: ${money(o.discount)}<br>`:''}${pick||priced?`المجموع: ${money(o.total)} · المدفوع: ${money(o.paid)}<br><b>الباقي: ${money(o.remaining)}</b>`:`<b>السعر يُحدَّد لاحقاً</b>${+o.paid>0?`<br>المدفوع: ${money(o.paid)}`:''}`}${away?`<br>${+o.delivery_fee>0?'منها التوصيل: '+money(o.delivery_fee):'دون ثمن التوصيل'}`:''}</div>
 ${away?`<div class="to"><b>${o.delivery_mode==='home'?'توصيل إلى المنزل':'توصيل إلى المكتب'}</b><br>${esc([o.ship_name,o.ship_phone].filter(Boolean).join(' · '))}<br>${esc([o.ship_wilaya,o.ship_commune,o.ship_address].filter(Boolean).join('، '))}</div>`:''}
 ${o.promised_at?`<div>موعد الاستلام: ${esc(new Date(o.promised_at).toLocaleString('fr-DZ',{timeZone:'Africa/Algiers'}))}</div>`:''}
 ${qr?`<div class="qr">${qr}</div>`:''}</section>`).join('');
 return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>@page{size:100mm 150mm;margin:0}*{box-sizing:border-box}body{margin:0;color:#000;font:11px Tahoma,Arial,sans-serif}section{width:94mm;min-height:144mm;margin:3mm;padding:3mm;border:1.5px solid #000;border-radius:3mm;display:flex;flex-direction:column;justify-content:space-between;break-after:page}section:last-child{break-after:auto}header{text-align:center}header img{display:block;max-width:42mm;max-height:13mm;margin:auto}header b{display:block;font-size:14px}.bar svg{width:85mm;height:12mm}.bar,.code,.qr{text-align:center;direction:ltr}.code{font-weight:bold}.qr svg{width:24mm;height:24mm}table{width:100%;border-collapse:collapse;table-layout:fixed}td{border-bottom:1px solid #222;padding:2px;overflow-wrap:anywhere;vertical-align:top}td:first-child{width:65%}.totals{border-top:1px solid #222;padding-top:3px}.totals b{font-size:15px}.kind{text-align:center;font-weight:bold;font-size:14px;border:1.5px solid #000;padding:3px}.to{border-top:1px solid #222;padding-top:3px;overflow-wrap:anywhere}</style></head><body>${body}</body></html>`;
}
export async function printManual(o,device=manualPrinter()){
 const ok=await printThermal(await manualTicketHtml(o),device);
 if(ok)await rpc('dtf_counter_label_printed',{p_order:o.id});
}
// Icône de la fiche : bon relu dans la base (montants du moment). Seule la commande du comptoir est marquée « étiquette sortie »,
// sinon une commande de l'application disparaîtrait des bons de retrait à sortir quand elle sera prête.
export async function printOrderBon(id,device=manualPrinter()){
 const o=await rpc('dtf_order_bon',{p_order:id});
 if(o.order_source==='counter'&&o.pickup_code)return printManual(o,device);
 await printThermal(await manualTicketHtml(o),device);
}
