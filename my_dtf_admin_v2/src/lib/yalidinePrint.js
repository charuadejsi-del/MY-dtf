// Analyse visuelle à 144 dpi uniquement pour déterminer les limites. Le PDF final reste vectoriel.
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
GlobalWorkerOptions.workerSrc = workerUrl;
const MAX = 12 * 1024 * 1024;
export async function printYalidine(result, bridge) {
  const encoded = result.pdf || await bridge.fetch(result.url);
  if (typeof encoded !== 'string' || encoded.length > MAX * 1.4) throw new Error('PDF كبير جداً');
  const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
  if (bytes.length > MAX) throw new Error('PDF كبير جداً');
  const task = getDocument({ data: bytes, isEvalSupported: false, useSystemFonts: true, stopAtErrors: true });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > 50) throw new Error('الحد الأقصى 50 صفحة');
    const boxes = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      if (page.rotate !== 0) throw new Error('اتجاه PDF غير مدعوم — استعمل PDF الأصلي');
      const viewport = page.getViewport({ scale: 2 });
      if (viewport.width * viewport.height > 12000000) throw new Error('صفحة PDF كبيرة جداً');
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      await page.render({ canvasContext: ctx, viewport, background: '#ffffff' }).promise;
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let left = canvas.width, right = -1, top = canvas.height, bottom = -1;
      for (let y = 0; y < canvas.height; y++) {
        for (let x = 0; x < canvas.width; x++) {
          const k = (y * canvas.width + x) * 4;
          if (Math.min(data[k], data[k+1], data[k+2]) < 245 && data[k+3] > 0) {
            left = Math.min(left,x); right = Math.max(right,x);
            top = Math.min(top,y); bottom = Math.max(bottom,y);
          }
        }
      }
      if (right >= 0) {
        // 4 mm de sécurité autour du contenu, notamment les zones de silence des codes-barres.
        const pad = 23;
        const a = viewport.convertToPdfPoint(Math.max(0,left-pad), Math.max(0,top-pad));
        const b = viewport.convertToPdfPoint(Math.min(viewport.width,right+1+pad), Math.min(viewport.height,bottom+1+pad));
        boxes.push({ index:i-1,left:Math.min(a[0],b[0]),right:Math.max(a[0],b[0]),bottom:Math.min(a[1],b[1]),top:Math.max(a[1],b[1]) });
      }
      canvas.width = canvas.height = 0; page.cleanup();
    }
    if (!boxes.length) throw new Error('PDF فارغ');
    return await bridge.print(encoded, boxes);
  } finally { await task.destroy(); }
}
