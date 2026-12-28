// Règles pures du dossier d'une commande d'objet : noms, contenu, lignes de la feuille, écriture vérifiée dans le navigateur.
import { printName } from './downloadNames.js';

/** Nom accepté par Windows, extension gardée. */
export function winName(v, max = 170) {
  const raw = String(v ?? '').normalize('NFC').replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim(), ext = /\.[A-Za-z0-9]{1,8}$/.exec(raw)?.[0] || '';
  let s = raw.slice(0, raw.length - ext.length).slice(0, max).replace(/[. ]+$/, ''); if (!s) s = 'fichier'; if (/^(CON|PRN|AUX|NUL|COM\d|LPT\d)$/i.test(s)) s = '_' + s; return s + ext;
}
export function dayFolder(now = new Date()) { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Algiers', day: '2-digit', month: '2-digit', year: '2-digit' }).formatToParts(now).map(x => [x.type, x.value])); return `${p.day}-${p.month}-${p.year}`; }

/** Tout ce qui part dans le dossier : originaux encore dans R2, fichiers d'impression, photos de la maquette. Deux noms ne se confondent jamais. */
export function planOf(o) {
  const md = 'MD' + o.code, seen = new Set(), ext = p => /\.[a-z0-9]+$/i.exec(p || '')?.[0] || '.jpg';
  const uniq = n => { const w = winName(n), e = /\.[A-Za-z0-9]{1,8}$/.exec(w)?.[0] || '', b = w.slice(0, w.length - e.length); let r = w; for (let i = 2; seen.has(r.toLowerCase()); i++) r = `${b} - ${i}${e}`; seen.add(r.toLowerCase()); return r; };
  const many = (o.files || []).length > 1, shots = o.mockups || [];
  return [
    ...shots.map((p, i) => ({ kind: 'mockup', path: p, size: 0, replace: true, name: uniq(`${md} الماكيت${shots.length > 1 ? (i === 0 ? ' الأمام' : i === 1 ? ' الخلف' : ' ' + (i + 1)) : ''}${ext(p)}`) })),
    ...(o.files || []).map(f => ({ kind: 'print', path: f.path, size: +f.size || 0, name: uniq(printName(o, { file_name: (many && f.side ? f.side + ' ' : '') + (f.name || 'design.png'), quantity: o.quantity })) })),
    ...(o.originals || []).filter(f => !f.gone).map(f => ({ kind: 'original', key: f.key, size: +f.size, name: uniq(`${md} ${f.name}`) })),
  ];
}

export const day = v => (v ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Algiers', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(v)) : '');
const cm = n => String(Math.round(+n * 100) / 100);
/** Lignes exactes de la commande, dans l'ordre de lecture. */
export function sheetRows(o, service) {
  const place = { pickup: 'استلام من الورشة', home: 'توصيل إلى المنزل', stopdesk: 'مكتب شركة التوصيل' }[o.delivery_mode] || '';
  const sizes = (o.sizes || []).filter(z => z.size);
  return [['الزبون', o.client_name], ['الهاتف', o.client_phone, 1], ['المنتج', [o.product_name, o.color_name].filter(Boolean).join('، ')], ['الكمية', `${o.quantity} قطعة`], ['المقاسات', sizes.map(z => `${z.size}: ${z.qty}`).join(' / '), sizes.length ? 1 : 0], ['نوع الطباعة', service],
    ...(o.files || []).map(f => [`التصميم، ${f.side || 'الأمام'}`, `عرض ${cm(f.w)} سم، ارتفاع ${cm(f.h)} سم`]), ...(o.places || []).map(p => [p.name, `${cm(p.w)} سم`]),
    ['المنتج من', o.supply === 'customer' ? 'الزبون يحضره' : 'مخزون الورشة'], ['الاستلام', [place, ...(o.delivery_mode === 'pickup' ? [] : [o.ship_wilaya, o.ship_commune, o.ship_address])].filter(Boolean).join('، ')], ['تاريخ الطلب', day(o.created_at), 1], ['موعد التسليم', day(o.promised_at), 1]].filter(r => String(r[1] ?? '').trim());
}
export function wrap(measure, text, width) {
  const out = []; for (const para of String(text).split(/\n/)) { let line = ''; for (let w of para.split(/\s+/)) { while (measure(w) > width && w.length > 1) { let n = w.length; while (n > 1 && measure(w.slice(0, n)) > width) n--; if (line) { out.push(line); line = ''; } out.push(w.slice(0, n)); w = w.slice(n); } const t = line ? line + ' ' + w : w; if (measure(t) > width) { out.push(line); line = w; } else line = t; } out.push(line); } return out;
}

async function pull(f, token) {
  if (f.data) return new Response(f.data);
  const r = await fetch(f.url, f.key ? { headers: { Authorization: 'Bearer ' + token } } : undefined); if (!r.ok || !r.body) throw Error(r.status === 404 ? 'الملف لم يعد في السحابة' : 'http ' + r.status); return r;
}
export async function writeWeb(dir, f, token) {
  const size = f.data ? f.data.byteLength : f.size, dot = f.name.lastIndexOf('.'); let name = f.name;
  if (!f.replace) for (let n = 2; ; n++) { let old = null; try { old = await (await dir.getFileHandle(name)).getFile(); } catch (_) { break; } if (size > 0 && old.size === size) return { ok: true, name, size }; name = `${f.name.slice(0, dot)} (${n})${f.name.slice(dot)}`; }
  const res = await pull(f, token), fh = await dir.getFileHandle(name, { create: true });
  try { await res.body.pipeTo(await fh.createWritable()); const got = (await fh.getFile()).size; if (!(got > 0) || (size > 0 && got !== size)) throw Error('incomplete'); return { ok: true, name, size: got }; }
  catch (e) { await dir.removeEntry(name).catch(() => {}); throw e; }
}
