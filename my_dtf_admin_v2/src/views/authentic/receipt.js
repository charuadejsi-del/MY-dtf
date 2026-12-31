import { formatDzd as da, saleTotals } from '../../lib/authentic.js';
const e = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Reçu client : aucun coût d'atelier ni marge.
export function receiptHtml(s) {
  const t = saleTotals(s), d = x => new Date(x).toLocaleDateString('fr-FR');
  return `<!doctype html><html lang="fr"><meta charset="utf-8"><title>${e(s.code)}</title><style>@page{size:A5;margin:12mm}body{font:12px/1.5 system-ui,sans-serif;color:#1b1a1d}h1{font-size:22px;letter-spacing:.2em;font-weight:500;margin:0}table{width:100%;border-collapse:collapse;margin:16px 0}th,td{text-align:left;padding:7px 4px;border-bottom:1px solid #ccc;vertical-align:top}.r{text-align:right;white-space:nowrap}small{color:#555}p{margin:3px 0;white-space:pre-line}.h{display:flex;justify-content:space-between;border-bottom:2px solid #6b0f21;padding-bottom:10px}</style>
<div class="h"><div><h1>AUTHENTIC</h1><small>Créations personnalisées</small></div><div class="r"><b>Reçu ${e(s.code)}</b><br><small>${d(s.created_at)}</small></div></div>
<p><b>${e(s.client_name)}</b> ${e(s.client_phone)}</p>${s.promised_at ? `<p>Remise prévue : ${d(s.promised_at)}</p>` : ''}
<table><tr><th>Article</th><th class="r">Qté</th><th class="r">Total</th></tr>${s.lines.map(l => `<tr><td><b>${e(l.title)}</b><br><small>${e([l.sku, l.color, l.size].filter(Boolean).join(' · '))}</small>${l.notes ? `<p><small>${e(l.notes)}</small></p>` : ''}</td><td class="r">${e(l.quantity)}</td><td class="r">${da(l.sale_total)}</td></tr>`).join('')}</table>
<p class="r">Total : <b>${da(t.total)}</b></p><p class="r">Payé : ${da(t.paid)}</p><p class="r">Reste à payer : <b>${da(t.due)}</b></p></html>`;
}
