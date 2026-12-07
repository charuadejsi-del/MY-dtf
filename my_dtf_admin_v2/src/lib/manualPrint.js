import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';
import { rpc } from './sb.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=v=>Number(v||0).toLocaleString('fr-FR',{maximumFractionDigits:2})+' دج';
const KEY='mydtf.manual.printer';
export const manualPrinter=()=>localStorage.getItem(KEY)||'';
export const saveManualPrinter=n=>localStorage.setItem(KEY,n);
export async function manualTicketHtml(o){
 const qr=await QRCode.toString(String(o.pickup_code),{type:'svg',margin:4,errorCorrectionLevel:'M'});
 const s=document.createElementNS('http://www.w3.org/2000/svg','svg');
 JsBarcode(s,String(o.pickup_code),{format:'CODE128',width:2,height:55,margin:15,displayValue:false});
 const bar=s.outerHTML;
 let logo='';try{const b=await(await fetch('/logo-bon.png')).blob();logo=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(b);});}catch(_){}
 const items=o.items||[], chunks=[];for(let i=0;i<items.length;i+=4)chunks.push(items.slice(i,i+4));if(!chunks.length)chunks.push([]);
 const body=chunks.map((part,i)=>`<section><header>${logo?`<img src="${logo}">`:'<strong>debieb Graphic</strong>'}<b>وصل طلبية MD${esc(o.code)} · ${i+1}/${chunks.length}</b></header>
 <div>${esc(o.client_name)} · <span dir="ltr">${esc(o.client_phone)}</span></div><div>رمز الزبون: ${esc(o.client_code)} · ${esc(o.service)}</div>
 <div class="bar">${bar}</div><div class="code">${esc(o.pickup_code)}</div>
 <table>${part.map(x=>`<tr><td>${esc(x.product_name)} · ${esc(x.variant_name)}<br>${x.origin==='customer'?'سلعة الزبون — مستلم: '+x.customer_received:'سلعة الورشة'}</td><td>${x.quantity} × ${money(+x.article_price + +x.print_price + +x.press_price)}</td></tr>`).join('')}</table>
 ${!items.length?`<div>طباعة فقط · ${esc(o.billed_meters)} م</div>`:''}
 <div class="totals">المجموع: ${money(o.total)} · المدفوع: ${money(o.paid)}<br><b>الباقي: ${money(o.remaining)}</b></div>
 ${o.promised_at?`<div>موعد الاستلام: ${esc(new Date(o.promised_at).toLocaleString('fr-DZ',{timeZone:'Africa/Algiers'}))}</div>`:''}
 <div class="qr">${qr}</div></section>`).join('');
 return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>@page{size:100mm 150mm;margin:0}*{box-sizing:border-box}body{margin:0;color:#000;font:11px Tahoma,Arial,sans-serif}section{width:100mm;min-height:150mm;padding:3mm;break-after:page}section:last-child{break-after:auto}header{text-align:center}header img{display:block;max-width:42mm;max-height:13mm;margin:auto}header b{display:block;font-size:14px}.bar svg{width:85mm;height:12mm}.bar,.code,.qr{text-align:center;direction:ltr}.code{font-weight:bold}.qr svg{width:24mm;height:24mm}table{width:100%;border-collapse:collapse;table-layout:fixed}td{border-bottom:1px solid #222;padding:2px;overflow-wrap:anywhere;vertical-align:top}td:first-child{width:65%}.totals{border-top:1px solid #222;padding-top:3px}.totals b{font-size:15px}</style></head><body>${body}</body></html>`;
}
export async function printManual(o,device=manualPrinter()){
 const html=await manualTicketHtml(o);
 if(window.mydtfSlips?.printLabel){
  if(!device)throw new Error('اختر طابعة 10 × 15 أولاً');
  const result=await window.mydtfSlips.printLabel(html,device);
  if(result!==true)throw new Error('فشل إرسال الوصل للطابعة: '+result);
  await rpc('dtf_counter_label_printed',{p_order:o.id});return;
 }
 const f=document.createElement('iframe');f.style.cssText='position:fixed;width:1px;height:1px;left:-10000px';document.body.append(f);
 try{const doc=f.contentDocument;doc.open();doc.write(html);doc.close();await Promise.all([...doc.images].map(i=>i.decode().catch(()=>{})));f.contentWindow.focus();f.contentWindow.print();}finally{setTimeout(()=>f.remove(),60000);}
}
