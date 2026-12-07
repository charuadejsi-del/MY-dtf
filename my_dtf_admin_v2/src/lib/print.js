// Impression du comptoir : bon de commande (à coller sur le colis) et bon de paiement.
// Deux formats au choix, mémorisés sur ce poste : ticket thermique 80 mm ou feuille A4.
import QRCode from 'qrcode';
import {printThermal,thermalPreview} from './thermal.js';
import JsBarcode from 'jsbarcode';
import { CONFIG } from '../config.js';

const KEY = 'mydtf.printFormat';
export const FORMATS = { t100: 'ملصق حراري 100 × 150 مم' };
export function getFormat() { return 't100'; }
export function setFormat(f) { try { localStorage.setItem(KEY,'t100'); } catch (_) {} }

export const METHOD = { cash: 'نقداً', transfer: 'تحويل', other: 'أخرى' };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = v => (Math.round((+v || 0) * 100) / 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' دج';
const when = iso => { const d = iso ? new Date(iso) : new Date(); const p = n => String(n).padStart(2, '0'); return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`; };
/** Code de retrait lisible : 68421 28312 */
export const showCode = c => String(c || '').replace(/^(\d{5})(\d+)$/, '$1 $2');

/** Normalise ce que tape la douchette : chiffres AZERTY sans Maj, chiffres arabes, séparateurs. */
const AZ = { '&': '1', 'é': '2', '"': '3', "'": '4', '(': '5', '-': '6', 'è': '7', '_': '8', 'ç': '9', 'à': '0' };
export function normCode(s) {
  return String(s || '').split('').map(ch => {
    if (AZ[ch]) return AZ[ch];
    const c = ch.charCodeAt(0);
    if (c >= 0x660 && c <= 0x669) return String(c - 0x660);
    if (c >= 0x6f0 && c <= 0x6f9) return String(c - 0x6f0);
    return /\d/.test(ch) ? ch : '';
  }).join('');
}

/** Lien du QR : ouvre la boîte de retrait dans le site client (la douchette du comptoir ne garde que les chiffres). */
export const boxUrl = c => `https://${CONFIG.clientUrl}/#/box/${c}`;
async function qrSvg(text) { return QRCode.toString(text, { type: 'svg', margin: 4, errorCorrectionLevel: 'M' }); }
function barSvg(text) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  JsBarcode(svg, text, { format: 'CODE128', displayValue: false, height: 46, width: 2, margin: 15 });
  return svg.outerHTML;
}

function shell(body, format) {
  const t80 = true;
  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>debieb Graphic</title><style>
  @page { size: ${t80 ? '80mm auto' : 'A4'}; margin: ${t80 ? '3mm' : '14mm'}; }
  * { box-sizing: border-box; } body { margin: 0; font-family: Tahoma, Arial, sans-serif; color: #000; font-size: ${t80 ? '12px' : '14px'}; }
  .slip { width: ${t80 ? '72mm' : '120mm'}; margin: 0 auto; padding: ${t80 ? '0' : '8mm'}; ${t80 ? '' : 'border: 1px solid #000; border-radius: 4mm;'} page-break-after: always; }
  .slip:last-child { page-break-after: auto; }
  h1 { font-size: ${t80 ? '16px' : '20px'}; margin: 0 0 2px; text-align: center; } .c { text-align: center; } .sub { text-align: center; font-size: .85em; }
  .big { font-size: ${t80 ? '22px' : '28px'}; font-weight: 700; letter-spacing: 1px; text-align: center; direction: ltr; }
  .tag { display: block; text-align: center; border: 2px solid #000; padding: 3px; margin: 6px 0; font-weight: 700; font-size: 1.15em; }
  table { width: 100%; border-collapse: collapse; margin: 6px 0; } td { padding: 2px 0; vertical-align: top; } td.v { text-align: left; direction: ltr; font-weight: 700; }
  hr { border: 0; border-top: 1px dashed #000; margin: 6px 0; }
  .qr { width: ${t80 ? '34mm' : '42mm'}; height: ${t80 ? '34mm' : '42mm'}; margin: 4px auto; } .qr svg { width: 100%; height: 100%; }
  .bar { margin: 4px auto 0; text-align: center; } .bar svg { width: ${t80 ? '66mm' : '90mm'}; height: 14mm; }
  .ltr { direction: ltr; unicode-bidi: embed; }
  .logo { width: ${t80 ? '46mm' : '60mm'}; height: auto; margin: 0 auto 4px; display: block; }
  .ccode { font-size: ${t80 ? '30px' : '36px'}; font-weight: 800; text-align: center; direction: ltr; letter-spacing: 3px; border: 2px solid #000; border-radius: 3mm; padding: 2px 0; margin: 6px 0; }
  @page{size:100mm 150mm;margin:0}.slip{width:100mm;min-height:149mm;padding:3mm;margin:0;break-after:page}.slip:last-child{break-after:auto}.logo{max-height:15mm;max-width:46mm;width:auto}.qr{width:32mm;height:32mm;margin:2mm auto}.bar svg{width:85mm;height:12mm}.big{font-size:24px}.tag{font-size:13px}td{overflow-wrap:anywhere}.ccode{font-size:26px}hr{margin:4px 0}
  </style></head><body>${body}</body></html>`;
}

function head(st) {
  // Logo en tête (noir et blanc pour les tickets thermiques).
  return `<div class="c"><img class="logo" src="${location.origin}/logo-bon.png" alt=""></div>` +
    (st?.workshop_phone || st?.workshop_address ? `<div class="sub">${esc([st?.workshop_phone, st?.workshop_address].filter(Boolean).join(' · '))}</div>` : '');
}

function printDoc(html) {
  return new Promise(resolve => {
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;left:-10000px;top:0;width:0;height:0;border:0';
    document.body.appendChild(f);
    const d = f.contentWindow.document; d.open(); d.write(html); d.close();
    setTimeout(() => {
      try { f.contentWindow.focus(); f.contentWindow.print(); } catch (_) {}
      setTimeout(() => { f.remove(); resolve(); }, 1500);
    }, 250);
  });
}

/** Bon(s) de commande à coller sur le colis — affiche « غير مدفوع » tant que tout n'est pas réglé. */
export async function orderSlips(cards, st, format = getFormat()) {
  const parts = [];
  for (const o of [].concat(cards)) {
    const qr = await qrSvg(boxUrl(o.pickup_code)), bar = barSvg(o.pickup_code);
    const paidAll = (+o.remaining || 0) <= 0;
    parts.push(`<div class="slip">${head(st)}<hr>
      <div class="c">كود الزبون</div>
      <div class="ccode">${esc(o.client_code || '—')}</div>
      <div class="big">MD${esc(o.code)}</div>
      <span class="tag">${paidAll ? 'خالص' : 'استلام من الورشة / الصندوق'}</span>
      <div class="qr">${qr}</div>
      <div class="bar">${bar}</div>
      <div class="big" style="font-size:1.1em">${esc(showCode(o.pickup_code))}</div>
      <hr><div class="sub">${when()}</div></div>`);
  }
  if (parts.length) return printThermal(shell(parts.join(''), format));
  return false;
}

/** Bon de paiement : informations du client, montant versé, total payé et reste. */
export async function paymentReceipt(o, p, st, format = getFormat()) {
  const body = `<div class="slip">${head(st)}<hr>
    <div class="c">وصل دفع</div>
    <div class="big">#${esc(o.code)}</div>
    <table>
      <tr><td>الزبون</td><td class="v">${esc(o.client_name)}</td></tr>
      <tr><td>الهاتف</td><td class="v">${esc(o.client_phone)}</td></tr>
      ${o.service ? `<tr><td>الخدمة</td><td class="v">${esc(o.service)}</td></tr>` : ''}
      <tr><td>الأمتار</td><td class="v">${(+o.billed_meters || 0).toFixed(2)} م</td></tr>
    </table><hr>
    <table>
      <tr><td>مبلغ الطلبية</td><td class="v">${money(o.total)}</td></tr>
      <tr><td>هذه الدفعة (${esc(METHOD[p.method] || p.method || '')})</td><td class="v">${money(p.amount)}</td></tr>
      <tr><td>مجموع المدفوع</td><td class="v">${money(o.paid)}</td></tr>
      <tr><td>المتبقي</td><td class="v">${money(o.remaining)}</td></tr>
    </table>
    <span class="tag">${(+o.remaining || 0) <= 0 ? 'خالص' : 'بقي ' + money(o.remaining)}</span>
    ${p.note ? `<div class="sub">${esc(p.note)}</div>` : ''}
    <hr><div class="sub">${when(p.created_at)}${p.by ? ' · ' + esc(p.by) : ''}${p.id ? ' · <span class="ltr">N° ' + esc(p.id) + '</span>' : ''}</div></div>`;
  await printThermal(shell(body, format));
}

/** Facture mensuelle A4 (logo, client, commandes, lignes manuelles, TVA facultative, payé / reste). */
export function invoicePrint(d, st) {
  const v = d.invoice, c = d.client, t = d.totals;
  const dd = s => { if (!s) return '—'; const x = new Date(s); return `${String(x.getDate()).padStart(2, '0')}/${String(x.getMonth() + 1).padStart(2, '0')}/${x.getFullYear()}`; };
  const month = new Date(v.period).toLocaleDateString('ar-DZ', { month: 'long', year: 'numeric' });
  const rows = d.orders.map(o => `<tr><td class="ltr">MD${esc(o.code)}</td><td class="ltr">${dd(o.created_at)}</td><td>${o.service && o.service !== 'DTF' ? `<b>${esc(o.service)}</b> · ` : ''}${esc(o.files || '')}${o.free_redo ? ' <b>(إعادة مجانية)</b>' : ''}</td>
      <td class="n">${(+o.meters || 0).toFixed(2)}</td><td class="n">${money(o.amount)}</td></tr>`).join('')
    + d.lines.map(l => `<tr><td></td><td></td><td>${esc(l.label)}</td><td></td><td class="n">${money(l.amount)}</td></tr>`).join('');
  const html = `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${esc(v.number)}</title><style>
    @page { size: A4; margin: 14mm; } * { box-sizing: border-box; } body { margin: 0; font-family: Tahoma, Arial, sans-serif; color: #111; font-size: 13px; }
    .top { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #1E7D46; padding-bottom: 10px; }
    .top img { width: 55mm; } .co { text-align: center; } .co h1 { margin: 0; color: #1E7D46; font-size: 22px; }
    .meta { text-align: left; direction: ltr; } .meta b { font-size: 18px; color: #1E7D46; }
    .box { margin: 12px 0; padding: 8px 10px; border: 1px solid #cfd8d2; border-radius: 6px; background: #f5f9f6; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; } th { background: #1E7D46; color: #fff; padding: 6px; font-weight: 600; }
    td { padding: 6px; border-bottom: 1px solid #e3e9e5; } td.n, th.n { text-align: left; direction: ltr; white-space: nowrap; } .ltr { direction: ltr; unicode-bidi: embed; }
    .tot { width: 60%; margin-right: auto; margin-top: 10px; } .tot td { border: 0; padding: 4px 6px; } .tot tr.g td { font-size: 16px; font-weight: 700; border-top: 2px solid #1E7D46; }
    .foot { margin-top: 24px; font-size: 11px; color: #555; text-align: center; }
  </style></head><body>
    <div class="top"><img src="${location.origin}/logo-bon.png" alt=""><div class="co"><h1>${esc(st?.workshop_name || 'debieb Graphic')}</h1>
      ${st?.workshop_phone || st?.workshop_address ? `<div>${esc([st?.workshop_phone, st?.workshop_address].filter(Boolean).join(' · '))}</div>` : ''}</div>
      <div class="meta">FACTURE · فاتورة<br><b>${esc(v.number)}</b><br>${dd(v.invoice_date)}</div></div>
    <div class="box"><b>الزبون:</b> ${esc(c.name || '')} ${c.phone ? ' · <span class="ltr">' + esc(c.phone) + '</span>' : ''}
      ${c.address || c.commune || c.wilaya ? '<br>' + esc([c.address, c.commune, c.wilaya].filter(Boolean).join(' · ')) : ''}<br><b>الفترة:</b> ${esc(month)}</div>
    <table><thead><tr><th>الطلبية</th><th>التاريخ</th><th>البيان</th><th class="n">الأمتار</th><th class="n">المبلغ</th></tr></thead><tbody>${rows || '<tr><td colspan="5">—</td></tr>'}</tbody></table>
    <table class="tot">
      ${v.tva_enabled ? `<tr><td>المجموع دون ضريبة (HT)</td><td class="n">${money(t.base)}</td></tr><tr><td>TVA ${(+v.tva_rate)}%</td><td class="n">${money(t.tva)}</td></tr>
        <tr class="g"><td>المجموع مع الضريبة (TTC)</td><td class="n">${money(t.total)}</td></tr>` : `<tr class="g"><td>المجموع</td><td class="n">${money(t.total)}</td></tr>`}
      <tr><td>المدفوع</td><td class="n">${money(t.paid)}</td></tr><tr><td><b>الباقي</b></td><td class="n"><b>${money(t.remaining)}</b></td></tr></table>
    ${v.note ? `<div class="box">${esc(v.note)}</div>` : ''}
    <div class="foot">${esc(st?.workshop_name || 'debieb Graphic')} — ${esc(v.number)}${v.status === 'locked' ? '' : ' · مسودة'}</div>
  </body></html>`;
  return printDoc(html);
}


/** Bon de fin d'impression (à coller sur la commande) : nom, numéro, mode de retrait, QR de la boîte. Sans prix. */
const DELIVERY = { pickup: 'استلام من الورشة / الصندوق', home: 'توصيل إلى المنزل', stopdesk: 'مكتب شركة التوصيل' };
export async function autoSlipHtml(o, st, logo = '') {
  const ship = o.delivery_mode !== 'pickup';
  const how = !ship ? DELIVERY.pickup
    : o.carrier ? `${o.carrier} — ${DELIVERY[o.delivery_mode] || ''}`
    : o.courier_id ? 'موزّعو الورشة' : DELIVERY[o.delivery_mode] || 'توصيل';
  const qr = o.pickup_code ? await qrSvg(boxUrl(o.pickup_code)) : await qrSvg('MD' + o.code);
  // Retrait atelier / boîte : code client + QR seulement (les autres clients ne voient pas à qui est la commande).
  // Livreurs de l'atelier : nom, téléphone, adresse + QR (le livreur voit le montant en scannant). Société : nom et lieu.
  const own = ship && (o.carrier === 'livreur' || o.courier_id);
  const rows = !ship ? [] : [
    ['الاسم', o.ship_name || o.client_name], ['الهاتف', o.ship_phone || o.client_phone],
    ['الولاية / البلدية', [o.ship_wilaya, o.ship_commune].filter(Boolean).join(' / ')],
    o.center_name ? ['المكتب', o.center_name] : null,
    (own || o.delivery_mode === 'home') && o.ship_address ? ['العنوان', o.ship_address] : null,
  ].filter(Boolean);
  const head2 = logo ? `<div class="c"><img class="logo" src="${logo}" alt=""></div>` : `<h1>${esc(st?.workshop_name || 'debieb Graphic')}</h1>`;
  const body = `<div class="slip">${head2}<hr>
    ${!ship ? `<div class="c">كود الزبون</div><div class="ccode">${esc(o.client_code || '—')}</div>` : ''}
    <div class="big" style="font-size:${ship ? 30 : 22}px">MD${esc(o.code)}</div>
    <span class="tag">${esc(how)}</span>${o.service ? ` <span class="tag">${esc(o.service)}</span>` : ''}
    ${rows.length ? `<table>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="v">${esc(v)}</td></tr>`).join('')}</table>` : ''}
    <div class="qr">${qr}</div>
    ${!ship && o.pickup_code ? `<div class="sub">امسح الكود من تطبيق debieb لمعرفة المبلغ واستلام طلبيتك</div>` : ''}
    ${own ? `<div class="sub">الموزّع: امسح الكود من تطبيقك لمعرفة المبلغ</div>` : ''}
    <hr><div class="sub">${when()}</div></div>`;
  return shell(body, 't80');
}
/** Impression manuelle (aperçu du navigateur) du même bon. */
export async function autoSlipPrint(o, st) { await printThermal(await autoSlipHtml(o, st, `${location.origin}/logo-bon.png`)); }

/** Reçu de remise au comptoir : montant, payé, reste à payer (crédit). */
export async function pickupReceipt(o, st, format = getFormat()) {
  const rem = +o.remaining || 0;
  const body = `<div class="slip">${head(st)}<hr>
    <div class="c">وصل استلام الطلبية</div>
    <div class="ccode">${esc(o.client_code || '—')}</div>
    <div class="big">MD${esc(o.code)}</div>
    <table>
      <tr><td>الزبون</td><td class="v">${esc(o.client_name)}</td></tr>
      ${o.service ? `<tr><td>الخدمة</td><td class="v">${esc(o.service)}</td></tr>` : ''}
      <tr><td>الأمتار</td><td class="v">${(+o.billed_meters || 0).toFixed(2)} م</td></tr>
      <tr><td>مبلغ الطلبية</td><td class="v">${money(o.total)}</td></tr>
      <tr><td>المدفوع</td><td class="v">${money(o.paid)}</td></tr>
      <tr><td><b>الباقي للدفع</b></td><td class="v">${money(rem)}</td></tr>
    </table>
    <span class="tag">${rem <= 0 ? 'خالص' : 'الباقي للدفع: ' + money(rem)}</span>
    <hr><div class="sub">${when()}</div></div>`;
  await printThermal(shell(body, format));
}

/** 100 x 150, distinct from the old automatic 80 mm ticket. No customer data on internal press slip. */
export async function printerSlipHtml(o,st,logo=''){
 const names={press:'إلى محطة الضغط — ليس للتسليم',counter:'الاستلام من الكونتوار',box:'الاستلام من الصندوق',livreur:'موزع الورشة'};
 if(!names[o.kind])throw Error('البون الرسمي للشركة مطلوب');
 const qr=await QRCode.toString(o.kind==='press'?'MD'+o.code:o.pickup_code?boxUrl(o.pickup_code):'MD'+o.code,{type:'svg',margin:4,errorCorrectionLevel:'M'});
 const rows=o.kind==='livreur'?[['الاسم',o.ship_name||o.client_name],['الهاتف',o.ship_phone||o.client_phone],['الولاية / البلدية',[o.ship_wilaya,o.ship_commune].filter(Boolean).join(' / ')],['العنوان',o.ship_address]]:o.kind==='press'?[['القطع المتبقية للضغط',o.press_remaining]]:[['رمز الزبون',o.client_code||'—']];
 const body=`<div class="slip">${logo?`<img class="logo" src="${logo}">`:'<h1>debieb Graphic</h1>'}<div class="big">MD${esc(o.code)}</div><span class="tag">${names[o.kind]}</span><table>${rows.filter(x=>x[1]!=null).map(([k,v])=>`<tr><td>${esc(k)}</td><td class="v">${esc(v)}</td></tr>`).join('')}</table><div class="qr">${qr}</div>${o.kind!=='press'&&o.pickup_code?`<div class="bar">${barSvg(o.pickup_code)}</div><div class="big">${esc(showCode(o.pickup_code))}</div>`:''}<div class="sub">${when()}</div></div>`;
 return shell(body,'t80').replace('</style>', '@page{size:100mm 150mm;margin:0}.slip{width:100mm;padding:3mm;margin:0;page-break-after:auto}.logo{max-height:15mm;width:auto;max-width:46mm}.qr{width:32mm;height:32mm}.bar svg{width:85mm;height:12mm}td{overflow-wrap:anywhere}.big{font-size:20px}.tag{font-size:12px}body{font-size:11px}</style>');
}
export async function printerSlipPreview(html){await thermalPreview(html);}
