// Impression du comptoir : bon de commande (à coller sur le colis) et bon de paiement.
// Deux formats au choix, mémorisés sur ce poste : ticket thermique 80 mm ou feuille A4.
import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';

const KEY = 'mydtf.printFormat';
export const FORMATS = { t80: 'تذكرة حرارية 80 مم', a4: 'ورقة A4' };
export function getFormat() { try { return localStorage.getItem(KEY) === 'a4' ? 'a4' : 't80'; } catch (_) { return 't80'; } }
export function setFormat(f) { try { localStorage.setItem(KEY, f === 'a4' ? 'a4' : 't80'); } catch (_) {} }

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

async function qrSvg(text) { return QRCode.toString(text, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' }); }
function barSvg(text) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  JsBarcode(svg, text, { format: 'CODE128', displayValue: false, height: 46, width: 2, margin: 0 });
  return svg.outerHTML;
}

function shell(body, format) {
  const t80 = format !== 'a4';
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
  .logo { width: ${t80 ? '22mm' : '28mm'}; height: auto; margin: 0 auto 2px; display: block; filter: grayscale(1) contrast(1.4); }
  </style></head><body>${body}</body></html>`;
}

function head(st) {
  // Logo en tête (noir et blanc pour les tickets thermiques).
  return `<div class="c"><img class="logo" src="${location.origin}/logo.png" alt=""></div><h1>${esc(st?.workshop_name || 'debieb Graphic')}</h1>` +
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
    const qr = await qrSvg(o.pickup_code), bar = barSvg(o.pickup_code);
    const paidAll = (+o.remaining || 0) <= 0;
    parts.push(`<div class="slip">${head(st)}<hr>
      <div class="c">وصل طلبية — استلام من الورشة</div>
      <div class="big">#${esc(o.code)}</div>
      <span class="tag">${paidAll ? 'خالص' : 'غير مدفوع'}</span>
      <table>
        <tr><td>الزبون</td><td class="v">${esc(o.client_name)}</td></tr>
        <tr><td>الهاتف</td><td class="v">${esc(o.client_phone)}</td></tr>
        <tr><td>الأمتار</td><td class="v">${(+o.billed_meters || 0).toFixed(2)} م</td></tr>
        <tr><td>المبلغ</td><td class="v">${money(o.total)}</td></tr>
        ${(+o.paid || 0) > 0 ? `<tr><td>مدفوع</td><td class="v">${money(o.paid)}</td></tr><tr><td>المتبقي</td><td class="v">${money(o.remaining)}</td></tr>` : ''}
      </table>
      <div class="qr">${qr}</div>
      <div class="bar">${bar}</div>
      <div class="big" style="font-size:1.1em">${esc(showCode(o.pickup_code))}</div>
      <hr><div class="sub">${when()}</div></div>`);
  }
  if (parts.length) await printDoc(shell(parts.join(''), format));
}

/** Bon de paiement : informations du client, montant versé, total payé et reste. */
export async function paymentReceipt(o, p, st, format = getFormat()) {
  const body = `<div class="slip">${head(st)}<hr>
    <div class="c">وصل دفع</div>
    <div class="big">#${esc(o.code)}</div>
    <table>
      <tr><td>الزبون</td><td class="v">${esc(o.client_name)}</td></tr>
      <tr><td>الهاتف</td><td class="v">${esc(o.client_phone)}</td></tr>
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
  await printDoc(shell(body, format));
}
