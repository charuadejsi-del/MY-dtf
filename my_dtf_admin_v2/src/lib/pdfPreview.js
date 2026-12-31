// Aperçu d'un PDF de commande : lu une fois, dessiné, puis enregistré comme miniature pour tout l'atelier.
import { sb, rpc } from './sb.js';
import { CONFIG } from '../config.js';
export const PREVIEW_MAX = 250 * 1024 * 1024;
export const isPdf = im => /\.(pdf|ai)$/i.test(im?.file_name || im?.storage_path || '');
export const canPreview = im => isPdf(im) && !im.thumb_path && !im.r2_deleted_at && !(+im.file_size > PREVIEW_MAX);
/** Pourquoi un PDF n'a pas d'image (texte pour l'écran), ou '' s'il peut être lu. */
export const whyNoPreview = im => (!isPdf(im) || im.thumb_path ? '' : im.r2_deleted_at ? 'الملف نُقل إلى حاسوب الورشة ولم يعد في السحابة، افتحه من الحاسوب.' : +im.file_size > PREVIEW_MAX ? 'الملف كبير جداً للمعاينة، نزّله لرؤيته.' : '');
const jobs = new Map(); let line = Promise.resolve();

async function read(im) {
  const { data: { session } } = await sb.auth.getSession(); if (!session?.access_token) throw Error('أعد الدخول بحسابك');
  let r;
  if (im.storage === 'r2') r = await fetch(CONFIG.filesUrl + '/preview?' + new URLSearchParams({ key: im.storage_path }), { headers: { Authorization: 'Bearer ' + session.access_token } });
  else { const { data, error } = await sb.storage.from('dtf-images').createSignedUrl(im.storage_path, 600); if (error) throw error; r = await fetch(data.signedUrl); }
  if (!r.ok) throw Error(r.status === 403 ? 'لا يمكن معاينة هذا الملف من حسابك' : r.status === 404 ? 'الملف لم يعد في السحابة' : 'تعذر قراءة الملف');
  return { data: new Uint8Array(await r.arrayBuffer()), uid: session.user.id };
}
async function make(im) {
  const { data, uid } = await read(im), { pdfToImage } = await import('./pdfImage.js');
  const { blob, pages, w, h } = await pdfToImage(data, im);
  // Enregistrement en arrière-plan : un échec n'empêche pas de voir l'image.
  (async () => {
    const path = `${uid}/pdf-preview/${im.id}-${Date.now()}.webp`;
    const { error } = await sb.storage.from('dtf-images').upload(path, blob, { contentType: 'image/webp' });
    if (!error) await rpc('dtf_preview_save', { p_image: im.id, p_path: path });
  })().catch(() => {});
  return { url: URL.createObjectURL(blob), pages, w, h };
}
/** Taille réelle (cm) lue dans un PDF encore dans le nuage. */
export async function pdfSize(im) {
  if (im.r2_deleted_at) throw Error('الملف على حاسوب الورشة، اكتب مقاسه من PrintExp');
  const v = await (jobs.get(im.id) || read(im).then(async x => (await import('./pdfImage.js')).pdfToImage(x.data, {}))); return { w: v.w, h: v.h };
}
/** Un seul PDF lu à la fois ; le résultat est gardé tant que la page est ouverte. */
export function pdfPreview(im) {
  if (!jobs.has(im.id)) { const job = line.then(() => make(im)); line = job.catch(() => {}); jobs.set(im.id, job); job.catch(() => jobs.delete(im.id)); }
  return jobs.get(im.id);
}
