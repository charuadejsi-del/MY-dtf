// Miniature d'un PDF ou d'un AI compatible PDF (première page, fond transparent), faite sur l'appareil du client.
// Version « legacy » de pdf.js : elle fonctionne aussi sur les anciens téléphones.
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
GlobalWorkerOptions.workerSrc = workerUrl;
const PT = 72 / 2.54;
export async function pdfThumb(file, wcm, hcm) {
  const task = getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, useSystemFonts: true });
  const timer = setTimeout(() => task.destroy(), 20000);
  try {
    const page = await (await task.promise).getPage(1), v = page.getViewport({ scale: 1 });
    // Le fichier est mesuré sur sa zone de coupe : on retire la marge autour.
    const w = +wcm * PT, h = +hcm * PT, cut = w > v.width * .5 && h > v.height * .5 && w <= v.width + 1 && h <= v.height + 1;
    const bw = cut ? Math.min(w, v.width) : v.width, bh = cut ? Math.min(h, v.height) : v.height, long = Math.max(bw, bh), short = Math.min(bw, bh);
    // Planche de plusieurs mètres : assez de points en largeur, sans dépasser la mémoire d'un téléphone.
    const base = 1600 / long, scale = Math.min(6, 16000 / long, Math.max(base, Math.min(1100 / short, Math.sqrt(8e6 / (bw * bh)))));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(bw * scale)); c.height = Math.max(1, Math.round(bh * scale));
    await page.render({ canvasContext: c.getContext('2d'), viewport: page.getViewport({ scale, offsetX: -(v.width - bw) / 2 * scale, offsetY: -(v.height - bh) / 2 * scale }), background: 'rgba(0,0,0,0)' }).promise;
    return await new Promise(r => c.toBlob(r, 'image/webp', .84));
  } finally { clearTimeout(timer); await task.destroy(); }
}
