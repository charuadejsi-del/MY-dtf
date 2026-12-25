// Nombre de copies écrit dans le nom du fichier (« bessa x 10.pdf », « logo QTT 100.pdf », « badge 56pcs.pdf »).
export function copiesInName(name) {
  const s = String(name || '').replace(/\.[^.]+$/, '');
  const m = /(?:^|[\s_\-(])(?:qtt|qte|qté|quantit[eé])[\s_:.]*(\d{1,4})(?!\d)/i.exec(s) || /(\d{1,4})[\s_]*(?:pcs|pi[eè]ces|copies|ex)(?![a-z])/i.exec(s) || /[xX×][\s_]*(\d{1,4})[\s_)]*(?:pcs)?$/.exec(s);
  if (!m) return null;
  // « 58 X 65 » est une dimension, pas une quantité.
  if (/^[xX×]/.test(m[0]) && /\d\s*(?:cm)?\s*$/i.test(s.slice(0, m.index)) && !/_$/.test(s.slice(0, m.index))) return null;
  const n = +m[1]; return n > 1 ? n : null;
}
