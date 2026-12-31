// Images de l'atelier : un décor par service, le banc d'impression, le flacon d'encre.
import w_dtf from '../assets/liquid/w_dtf.webp'; import w_uv from '../assets/liquid/w_uv.webp'; import w_tpu from '../assets/liquid/w_tpu.webp'; import w_sub from '../assets/liquid/w_sub.webp';
import b_dtf from '../assets/liquid/b_dtf.webp'; import b_uv from '../assets/liquid/b_uv.webp'; import b_tpu from '../assets/liquid/b_tpu.webp'; import b_sub from '../assets/liquid/b_sub.webp';
import film_dtf from '../assets/liquid/film_dtf.webp'; import film_uv from '../assets/liquid/film_uv.webp'; import film_tpu from '../assets/liquid/film_tpu.webp'; import film_sub from '../assets/liquid/film_sub.webp';
import flat_dtf from '../assets/liquid/flat_dtf.webp'; import flat_uv from '../assets/liquid/flat_uv.webp'; import flat_tpu from '../assets/liquid/flat_tpu.webp'; import flat_sub from '../assets/liquid/flat_sub.webp';
import head from '../assets/liquid/head.webp'; import photos from '../assets/liquid/o_photos.webp'; import ready from '../assets/liquid/o_ready.webp'; import objets from '../assets/liquid/objets.jpg';
import machine from '../assets/liquid/machine.webp'; import parcel from '../assets/liquid/parcel.webp';
import m_tab from '../assets/liquid/m_tab.png'; import m_cap from '../assets/liquid/m_cap.png'; import m_rnd from '../assets/liquid/m_rnd.png';

export const HERO = { dtf: w_dtf, uv: w_uv, tpu: w_tpu, sub: w_sub };
export const BENCH = { dtf: b_dtf, uv: b_uv, tpu: b_tpu, sub: b_sub };
export const ROLL = { dtf: film_dtf, uv: film_uv, tpu: film_tpu, sub: film_sub };
export const FLAT = { dtf: flat_dtf, uv: flat_uv, tpu: flat_tpu, sub: flat_sub };
export const PIC = { head, photos, ready, objets, machine, parcel };
export const GLASS = { tab: m_tab, cap: m_cap, rnd: m_rnd };
const inks = import.meta.glob('../assets/liquid/ink*.webp', { eager: true, import: 'default' });
/** Flacon rempli selon l'avancement de la récompense (0 → 1). */
export const inkOf = f => { const n = Object.keys(inks).length; return inks[`../assets/liquid/ink${Math.round(Math.max(0, Math.min(1, f || 0)) * (n - 1))}.webp`]; };
/** Décor d'un service (sublimation et autocollant : film blanc). */
export const sceneOf = v => { const s = `${v?.id ?? v ?? ''} ${v?.name || ''}`; return /tpu/i.test(s) ? 'tpu' : /uv/i.test(s) ? 'uv' : /sub|auto|stick|colla/i.test(s) ? 'sub' : 'dtf'; };
export const PRO = 'https://pro.debiebgraphicpro.com/';
// Dernière version de l'application Android des clients (lien stable de la release).
export const APK = 'https://github.com/charuadejsi-del/MY-dtf/releases/download/my-dtf-android-latest/My-DTF.apk';
