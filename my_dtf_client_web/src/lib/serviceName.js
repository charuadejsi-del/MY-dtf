/** Nom court d'un service (« DTF TEXTILE 58cm » → « DTF ») : la largeur est affichée à part. */
export const shortName = v => { const n = String(v?.name || 'DTF').replace(/\s*\d+\s*cm\s*$/i, '').trim(); return /tpu/i.test(n) ? 'UV TPU' : /autocol/i.test(n) ? 'Autocollant' : /sublim/i.test(n) ? 'Sublimation' : /^dtf\b/i.test(n) ? 'DTF' : n || 'DTF'; };
/** Largeur utile du film : écrite dans le nom du service (« AUTOCOLANT 48 cm »), sinon celle des réglages. Même règle que l'application. */
export const filmWidth = (v, base) => { const all = +base || 58, n = +(/(\d{2,3})\s*cm/i.exec(v?.name || '')?.[1] || 0); return n >= 10 && n <= 200 ? Math.min(n, all) : all; };
