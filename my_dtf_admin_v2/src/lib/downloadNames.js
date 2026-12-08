const clean = s => String(s || '').replace(/[\\/:*?"<>|#]/g, ' ').replace(/\s+/g, ' ').trim();
/** Préfixe que PrintExp doit voir dans le nom de la passe : « MD125 ». */
export const printPrefix = o => 'MD' + o.code;
/** Nom de fichier à l'impression : « MD125 Fares pro.tif » (nom d'origine du fichier prêt, sinon nom du client). */
export function printName(o, im, i = 0, n = 1) {
  const src = im.file_name || im.storage_path?.split('/').pop() || '';
  const ext = (src.includes('.') ? src.split('.').pop() : 'png').toLowerCase();
  const base = clean(src.replace(/\.[^.]+$/, '')) || 'fichier';
  const client=clean(o.client_name||o.client?.full_name||o.ship_name||'client').split(' ')[0].slice(0,50)||'client';
  const qty=Number(im.quantity);
  const prefix=printPrefix(o)+' - '+client+' - ', suffix=(!im.file_name&&n>1?' ('+(i+1)+')':'')+(Number.isSafeInteger(qty)&&qty>0?' - X'+qty:''), extension='.'+(clean(ext).slice(0,12)||'png');
  return prefix+base.slice(0,Math.max(1,180-prefix.length-suffix.length-extension.length))+suffix+extension;
}
