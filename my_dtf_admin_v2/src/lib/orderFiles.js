// Téléchargement manuel des fichiers d'une commande (même règle partout : Windows garde l'original, le navigateur ne lit que les images du nuage).
import { sb, rpc, errMsg } from './sb.js';
import { toast } from './store.js';
import { beginFusion } from './liquidFusion.js';
import { readyFileUrl, printName, printPrefix } from './files.js';
import { transferR2 } from './relay.js';

export const onWindows = () => typeof window !== 'undefined' && !!window.mydtfRelay?.downloadOrder;
export const fileName = im => im.file_name || im.storage_path?.split('/').pop() || 'ملف';
export function copyPrintName(o) { const t = (printPrefix(o) + ' ' + (o.client?.full_name || o.client_name || '')).trim(); return navigator.clipboard?.writeText(t).then(() => { toast('نُسخ: ' + t); return true; }, () => { toast(t); return false; }); }
async function fileHref(im, name) {
  if (im.storage === 'r2') return await readyFileUrl(im.storage_path, name);
  const { data, error } = await sb.storage.from('dtf-images').createSignedUrl(im.storage_path, 600, { download: name }); if (error) throw error; return data?.signedUrl || null;
}
/** Télécharge ou ouvre les fichiers choisis. Renvoie { errors, message, changed }. */
export async function downloadOrderFiles(o, imgs, selected) {
  const r = window.mydtfRelay; let errors = [], message = '', lastPath = '', n = 0, opened = 0, pending = 0;
  const job = beginFusion('download'), desktop = r?.downloadOrder;
  try {
    const st = desktop ? await r.status() : null;
    const context = await rpc('dtf_order_download_context', { p_order: o.id });
    if (!context?.client_name) throw Error('اسم الزبون غير متاح');
    for (const im of selected) {
      try {
        const name = printName({ ...o, client_name: context.client_name }, im, imgs.indexOf(im), imgs.length);
        if (im.storage === 'r2') {
          if (!desktop || !r.verify) throw Error('تنزيل الملفات الأصلية متاح من برنامج Windows فقط');
          const res = await transferR2(r, im, st);
          if (!res?.ok) throw Error(res?.error || 'تعذر تنزيل الملف');
          lastPath = res.path; if (res.cloudPending) pending++; if (res.existing) opened++; else n++;
        } else {
          const href = await fileHref(im, name); if (!href) throw Error('رابط غير متاح');
          if (desktop) { const res = await desktop(href, name, context.client_name, im.file_size || 0); if (!res?.ok) throw Error(res?.error || 'تعذر تنزيل الملف'); lastPath = res.path; }
          else { const a = document.createElement('a'); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove(); await new Promise(resolve => setTimeout(resolve, 400)); }
          n++;
        }
      } catch (e) { errors = [...errors, fileName(im) + ': ' + errMsg(e)]; }
    }
    if (n || opened) message = (n ? (desktop ? 'تم حفظ ' : 'أُرسل إلى مدير تنزيلات المتصفح: ') + n + ' ملف' : '') + (opened ? ' — فتح ' + opened + ' ملف محفوظ' : '') + (pending ? ' — الحذف السحابي قيد إعادة المحاولة' : '');
    if (errors.length) { job.fail(); toast(errors[0], true); } else if (message) { if (desktop) job.finish(); else job.handoff(); toast(message); } else job.fail();
  } catch (e) { job.fail(); errors = [errMsg(e)]; toast(errMsg(e), true); }
  finally { if (lastPath && r) try { if (!await r.open(lastPath)) errors = [...errors, 'الملف غير متاح على هذا الحاسوب']; } catch (_) {} }
  return { errors, message, changed: !!(n || opened) && !!desktop };
}
