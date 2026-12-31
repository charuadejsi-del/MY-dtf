// Langue du site client : l'arabe est la langue d'origine (les clés), le français vient de fr.js.
// Le choix est gardé sur l'appareil ; le changer recharge la page, donc les textes
// calculés au chargement des modules suivent aussi.
import { FR } from './fr.js';

const KEY = 'dg_lang';
const read = () => { try { const v = globalThis.localStorage?.getItem(KEY); return v === 'fr' || v === 'ar' ? v : null; } catch { return null; } };
export const chosen = read();
export const lang = chosen || 'ar';

export function t(s, ...values) {
  const tagged = Array.isArray(s);
  const key = tagged ? s.reduce((a, part, i) => a + (i ? `{${i - 1}}` : '') + part, '') : s;
  const out = lang === 'fr' ? (FR[key] ?? key) : key;
  return tagged ? out.replace(/\{(\d+)\}/g, (_, i) => String(values[i] ?? '')) : out;
}

// Wilayas et communes portent les deux noms : on affiche celui de la langue choisie.
export const placeName = x => (lang === 'fr' ? x?.fr || x?.ar : x?.ar);

export function setLang(value) {
  try { localStorage.setItem(KEY, value); } catch { return; }
  location.reload();
}

export function applyLang(doc = document) {
  doc.documentElement.lang = lang;
  doc.documentElement.dir = lang === 'fr' ? 'ltr' : 'rtl';
  if (lang === 'fr') doc.title = 'debieb Graphic — Impression DTF';
}
