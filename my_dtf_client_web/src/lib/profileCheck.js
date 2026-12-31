// Fiche client complète : nom + prénom, mobile algérien (05/06/07), wilaya et commune.
// Les comptes créés depuis un e-mail n'ont ni téléphone ni adresse : ils passent par « أكمل معلوماتك ».
export function normPhone(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.startsWith('00213')) d = d.slice(5);
  else if (d.startsWith('213')) d = d.slice(3);
  if (d.length === 9) d = '0' + d;
  return d;
}
export const phoneOk = v => /^0[5-7]\d{8}$/.test(normPhone(v));
export function profileIncomplete(p) {
  if (!p || p.role !== 'client') return false;
  const parts = String(p.full_name || '').trim().split(/\s+/).filter(Boolean);
  return parts.length < 2 || !phoneOk(p.phone) || !String(p.wilaya || '').trim() || !String(p.commune || '').trim();
}
