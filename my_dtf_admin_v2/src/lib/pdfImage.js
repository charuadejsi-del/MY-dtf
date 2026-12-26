// Dessine la première page d'un PDF (ou d'un AI compatible PDF) en image WebP au fond transparent.
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
GlobalWorkerOptions.workerSrc = workerUrl;
const PT = 72 / 2.54;

/** Partie de la page à montrer : le fichier est mesuré sur sa zone de coupe, la page peut avoir une marge autour. */
export function cropBox(pw, ph, wcm, hcm) {
  const w = +wcm * PT, h = +hcm * PT, fits = w > 0 && h > 0 && w <= pw + 1 && h <= ph + 1 && w > pw * .5 && h > ph * .5;
  return fits ? { x: Math.max(0, (pw - w) / 2), y: Math.max(0, (ph - h) / 2), w: Math.min(w, pw), h: Math.min(h, ph) } : { x: 0, y: 0, w: pw, h: ph };
}
/** Un rouleau de plusieurs mètres garde assez de points en largeur (WebP : 16383 points au plus par côté). */
export function pdfScale(w, h, { side = 2000, area = 12e6, short = 1400 } = {}) {
  const wide = Math.max(side / Math.max(w, h), short / Math.min(w, h));
  return Math.min(6, wide, Math.max(side / Math.max(w, h), Math.sqrt(area / (w * h))), 16000 / Math.max(w, h));
}
export async function pdfToImage(data, { width_cm, height_cm } = {}) {
  const task = getDocument({ data, isEvalSupported: false, useSystemFonts: true });
  try {
    const pdf = await task.promise, page = await pdf.getPage(1), base = page.getViewport({ scale: 1 });
    const b = cropBox(base.width, base.height, width_cm, height_cm), scale = pdfScale(b.w, b.h);
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(b.w * scale)); c.height = Math.max(1, Math.round(b.h * scale));
    await page.render({ canvasContext: c.getContext('2d'), viewport: page.getViewport({ scale, offsetX: -b.x * scale, offsetY: -b.y * scale }), background: 'rgba(0,0,0,0)' }).promise;
    const blob = await new Promise(r => c.toBlob(r, 'image/webp', .86)); c.width = c.height = 0;
    if (!blob) throw Error('تعذر رسم الملف');
    return { blob, pages: pdf.numPages, w: +(base.width / PT).toFixed(2), h: +(base.height / PT).toFixed(2) };
  } catch (e) {
    if (e?.name === 'PasswordException') throw Error('ملف PDF محمي بكلمة سر');
    if (e?.name === 'InvalidPDFException') throw Error('الملف تالف أو ليس PDF صالحاً');
    throw e;
  } finally { await task.destroy(); }
}
