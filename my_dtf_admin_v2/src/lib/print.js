// Impression du comptoir : bon de commande (à coller sur le colis) et bon de paiement.
// Deux formats au choix, mémorisés sur ce poste : ticket thermique 80 mm ou feuille A4.
import QRCode from 'qrcode';
import {bonHtml,bonPayload} from './professionalBon.js';
import {qrArt,barArt} from './bonArt.js';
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
  @page{size:100mm 150mm;margin:0}.slip{width:94mm;min-height:144mm;padding:3mm;margin:3mm;border:1.5px solid #000;border-radius:3mm;display:flex;flex-direction:column;justify-content:space-between;break-after:page}.slip:last-child{break-after:auto}.logo{max-height:15mm;max-width:46mm;width:auto}.qr{width:32mm;height:32mm;margin:2mm auto}.bar svg{width:85mm;height:12mm}.big{font-size:24px}.tag{font-size:13px}td{overflow-wrap:anywhere}.ccode{font-size:26px}hr{margin:4px 0}.slip.box-compact{height:139mm;min-height:0;margin:3mm 3mm 0;gap:1mm;break-inside:avoid;page-break-inside:avoid}.box-compact .tag{margin:1mm 0;padding:1mm}.box-compact .ccode{margin:1mm 0}.box-compact hr{margin:1mm 0}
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
/** Commande produits : une ligne par article (quantité × prix de la pièce) ; sinon les mètres. */
function metersOrItems(o) {
  const items = Array.isArray(o.items) ? o.items : [];
  if (o.order_type === 'products' || items.length) return items.map(x => { const u = Number(x.unit_price ?? (+x.article_price || 0) + (+x.print_price || 0) + (+x.press_price || 0)), q = Number(x.quantity) || 0; return `<tr><td>${esc([x.product_name, x.variant_name].filter(Boolean).join(' · '))}</td><td class="v">${q} × ${money(u)} = ${money(q * u)}</td></tr>`; }).join('');
  return `<tr><td>الأمتار</td><td class="v">${(+o.billed_meters || 0).toFixed(2)} م</td></tr>`;
}
export async function paymentReceipt(o, p, st, format = getFormat()) {
  const body = `<div class="slip">${head(st)}<hr>
    <div class="c">وصل دفع</div>
    <div class="big">#${esc(o.code)}</div>
    <table>
      <tr><td>الزبون</td><td class="v">${esc(o.client_name)}</td></tr>
      <tr><td>الهاتف</td><td class="v">${esc(o.client_phone)}</td></tr>
      ${o.service ? `<tr><td>الخدمة</td><td class="v">${esc(o.service)}</td></tr>` : ''}
      ${o.options ? `<tr><td>الخيارات</td><td class="v">${esc(o.options)}</td></tr>` : ''}
      ${metersOrItems(o)}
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
  // Chaque commande garde ses propres informations : produits = type × quantité × prix de la pièce ; impression = mètres × prix du mètre.
  const custom = v.display_mode === 'custom';
  const tt = custom ? (d.custom_totals || { base: 0, tva: 0, total: 0 }) : t;
  const qty = n => (+n || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
  const row = (code, date, label, q, unit, amount) => `<tr>${code === null ? '' : `<td class="ltr">${code}</td><td class="ltr">${date}</td>`}<td>${label}</td><td class="n">${q}</td><td class="n">${unit}</td><td class="n">${amount}</td></tr>`;
  const orderRows = o => {
    const code = 'MD' + esc(o.code), date = dd(o.created_at);
    const tag = (o.free_redo ? ' <b>(إعادة مجانية)</b>' : '') + (+o.reward_discount_amount > 0 ? ` <b>(خصم مكافأة − ${money(o.reward_discount_amount)})</b>` : '');
    const out = [];
    if (o.order_type === 'products' && (o.items || []).length) {
      o.items.forEach((x, i) => out.push(row(i ? '' : code, i ? '' : date, esc([x.product_name, x.variant_name].filter(Boolean).join(' · ')) + (i ? '' : tag), qty(x.quantity), money(x.unit_price), money(o.free_redo ? 0 : x.total))));
    } else {
      const m = +o.meters || 0, ppm = +o.price_per_meter || (m > 0 ? (+o.print_amount || 0) / m : 0);
      out.push(row(code, date, 'طباعة ' + esc(o.service || 'DTF') + tag, qty(m) + ' م', m > 0 ? money(ppm) : '—', money(o.free_redo ? 0 : o.print_amount)));
    }
    if (+o.delivery_fee > 0 && !o.free_redo) out.push(row('', '', 'التوصيل', '1', money(o.delivery_fee), money(o.delivery_fee)));
    return out.join('');
  };
  const rows = custom
    ? (d.custom_lines || []).map(l => row(null, null, esc(l.label), qty(l.quantity) + (l.unit ? ' ' + esc(l.unit) : ''), money(l.unit_price), money(l.total))).join('')
    : d.orders.map(orderRows).join('') + d.lines.map(l => row('', '', esc(l.label), '', '', money(l.amount))).join('');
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
    <table><thead><tr>${custom ? '' : '<th>الطلبية</th><th>التاريخ</th>'}<th>البيان</th><th class="n">الكمية</th><th class="n">سعر الوحدة</th><th class="n">المبلغ</th></tr></thead><tbody>${rows || `<tr><td colspan="${custom ? 4 : 6}">—</td></tr>`}</tbody></table>
    <table class="tot">
      ${!custom && +t.reward_discount_amount>0?`<tr><td>خصومات المكافآت (مدرجة في الصافي)</td><td class="n">− ${money(t.reward_discount_amount)}</td></tr>`:'' }
      ${v.tva_enabled ? `<tr><td>المجموع دون ضريبة (HT)</td><td class="n">${money(tt.base)}</td></tr><tr><td>TVA ${(+v.tva_rate)}%</td><td class="n">${money(tt.tva)}</td></tr>
        <tr class="g"><td>المجموع مع الضريبة (TTC)</td><td class="n">${money(tt.total)}</td></tr>` : `<tr class="g"><td>المجموع</td><td class="n">${money(tt.total)}</td></tr>`}
      ${custom ? '' : `<tr><td>المدفوع</td><td class="n">${money(t.paid)}</td></tr><tr><td><b>الباقي</b></td><td class="n"><b>${money(t.remaining)}</b></td></tr>`}</table>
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
  const qr = o.carrier==='livreur'||o.courier_id ? await qrSvg('MD'+o.code) : o.pickup_code ? await qrSvg(boxUrl(o.pickup_code)) : await qrSvg('MD'+o.code);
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
  const body = `<div class="slip${ship?'':' box-compact'}">${head2}<hr>
    ${!ship ? `<div class="c">كود الزبون</div><div class="ccode">${esc(o.client_code || '—')}</div>` : ''}
    <div class="big" style="font-size:${ship ? 30 : 22}px">MD${esc(o.code)}</div>
    <span class="tag">${esc(how)}</span>${o.service ? ` <span class="tag">${esc(o.service)}</span>` : ''}
    ${rows.length ? `<table>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="v">${esc(v)}</td></tr>`).join('')}</table>` : ''}
    <div class="qr">${qr}</div>
    ${own ? `<div class="sub">الموزّع: امسح الكود من تطبيقك لمعرفة المبلغ</div>` : ''}
    <hr><div class="sub">${when()}</div></div>`;
  return shell(body, 't100');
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
      ${o.options ? `<tr><td>الخيارات</td><td class="v">${esc(o.options)}</td></tr>` : ''}
      ${metersOrItems(o)}
      <tr><td>مبلغ الطلبية</td><td class="v">${money(o.total)}</td></tr>
      <tr><td>المدفوع</td><td class="v">${money(o.paid)}</td></tr>
      <tr><td><b>الباقي للدفع</b></td><td class="v">${money(rem)}</td></tr>
    </table>
    <span class="tag">${rem <= 0 ? 'خالص' : 'الباقي للدفع: ' + money(rem)}</span>
    <hr><div class="sub">${when()}</div></div>`;
  await printThermal(shell(body, format));
}

/** 100 x 150, distinct from the old automatic 80 mm ticket. No customer data on internal press slip. */
export async function printerSlipHtml(o,st){
 const payload=bonPayload(o,boxUrl);
 return bonHtml(o,st,qrArt(payload.qr),barArt(payload.bar),o.kind==='box'||payload.bar===o.pickup_code?showCode(payload.bar):payload.bar,when(),await bonFont());
}
// Police chargée une fois par session ; en cas d'échec le bon sort quand même, avec la police du système.
let font='';
async function bonFont(){if(!font)try{font=(await import('./bonFont.js')).BON_FONT;}catch(_){}return font;}
export async function printerSlipPreview(html){await thermalPreview(html);}
