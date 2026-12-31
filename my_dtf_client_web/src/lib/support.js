// Numéros WhatsApp de l'atelier (réglés côté admin).
import { t as _t } from './i18n.js';
import { sb } from './sb.js';
let cache = null;
export async function contacts() {
  if (cache) return cache;
  const { data, error } = await sb.from('dtf_support_contacts').select('id,label_ar,label_fr,phone').eq('enabled', true).order('sort').order('id'); if (error) throw error;
  return (cache = (data || []).filter(c => /^[1-9][0-9]{7,14}$/.test(c.phone)));
}
export const waLink = c => 'https://wa.me/' + c.phone + '?text=' + encodeURIComponent(_t('السلام عليكم، أتواصل معكم من موقع debieb Graphic.'));
