// Feuille A4 « تفاصيل الطلبية » : maquette, remarque du client et détails exacts, en image (s'ouvre et s'imprime partout). Sans prix.
import { day, wrap } from './orderPlan.js';
const W = 1240, H = 1754, M = 70, INK = '#12201A', MUTED = '#5C6B63', LINE = '#D5DDD8', FONT = '"IBM Plex Sans Arabic", "Segoe UI", Tahoma, Arial, sans-serif';
const pic = url => new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => no(Error('تعذر تحميل صورة الماكيت، أعد المحاولة')); i.src = url; });
export async function orderSheet(o, rows, urls) {
  const imgs = await Promise.all(urls.slice(0, 2).map(pic)); try { await document.fonts.load('600 30px "IBM Plex Sans Arabic"', 'طلبية'); } catch (_) { /* police système */ }
  const probe = document.createElement('canvas').getContext('2d'), note = String(o.note || '').trim();
  probe.font = `400 32px ${FONT}`; const notes = note ? wrap(t => probe.measureText(t).width, note, W - 2 * M - 60) : [];
  probe.font = `600 30px ${FONT}`; const cells = rows.map(r => wrap(t => probe.measureText(t).width, r[1], W - 2 * M - 300));
  const bw = (W - 2 * M - (imgs.length > 1 ? 24 : 0)) / (imgs.length || 1), noteH = notes.length ? 92 + notes.length * 46 + 26 : 0, rowsH = cells.reduce((s, c) => s + 24 + c.length * 40, 0);
  const shotH = imgs.length ? Math.max(380, Math.min(720, H - 190 - noteH - rowsH - 80)) : 0, height = Math.max(H, 190 + shotH + 30 + noteH + rowsH + 60);
  const c = document.createElement('canvas'); c.width = W; c.height = height; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, height); x.textBaseline = 'middle';
  const say = (t, px, py, font, color, ltr = false, align = 'right') => { x.font = `${font} ${FONT}`; x.fillStyle = color; x.direction = ltr ? 'ltr' : 'rtl'; x.textAlign = align; x.fillText(t, px, py); };
  say(`MD ${o.code}`, W - M, 96, '700 68px', INK, true); say('تفاصيل الطلبية', M, 80, '600 34px', INK, false, 'left'); say(day(new Date()), M, 124, '400 26px', MUTED, true, 'left');
  let y = 170;
  imgs.forEach((im, i) => { const bx = W - M - (i + 1) * bw - i * 24, k = Math.min(bw / im.width, shotH / im.height), w = im.width * k, h = im.height * k; x.fillStyle = '#F1F4F2'; x.beginPath(); x.roundRect(bx, y, bw, shotH, 22); x.fill(); x.save(); x.clip(); x.drawImage(im, bx + (bw - w) / 2, y + (shotH - h) / 2, w, h); x.restore(); });
  y += shotH + 30;
  if (notes.length) { x.fillStyle = '#FFF3D6'; x.beginPath(); x.roundRect(M, y, W - 2 * M, noteH - 26, 22); x.fill(); say('ملاحظة الزبون', W - M - 30, y + 40, '700 30px', '#7A4B00'); notes.forEach((t, i) => say(t, W - M - 30, y + 88 + i * 46, '400 32px', INK)); y += noteH; }
  rows.forEach((r, i) => { const h = 24 + cells[i].length * 40; say(r[0], W - M, y + 12 + 20, '400 28px', MUTED); cells[i].forEach((t, n) => say(t, W - M - 300, y + 12 + 20 + n * 40, '600 30px', INK, !!r[2])); y += h; x.fillStyle = LINE; x.fillRect(M, y - 1, W - 2 * M, 1); });
  const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.92)); if (!blob) throw Error('تعذر تجهيز ورقة التفاصيل'); return new Uint8Array(await blob.arrayBuffer());
}
