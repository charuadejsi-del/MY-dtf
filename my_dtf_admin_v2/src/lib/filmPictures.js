// Images des fichiers d'une commande, PDF compris. put(id, url) à chaque image prête.
import { signedUrls } from './sb.js';
import { picturePath } from './orderView.js';
import { canPreview, pdfPreview } from './pdfPreview.js';
export async function filmPictures(imgs, put) {
  const jobs = [signedUrls(imgs.map(picturePath)).then(u => { for (const im of imgs) { const v = u?.[picturePath(im)]; if (v) put(im.id, v); } }).catch(() => {})];
  for (const im of imgs) if (canPreview(im)) jobs.push(pdfPreview(im).then(v => put(im.id, v.url)).catch(() => {}));
  await Promise.all(jobs);
}
