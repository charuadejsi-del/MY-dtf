// État partagé entre le menu latéral du poste d'impression et sa page (Printer.svelte).
import { writable } from 'svelte/store';
export const stationTab = writable('work');
export const stationPick = writable(null);
export const stationCounts = writable({});
// Interface du poste : 'new' (2027) ou 'old'. Le choix reste sur cet ordinateur ; l'ancienne interface est gardée entière.
let saved = 'new'; try { saved = localStorage.getItem('ps_ui') === 'old' ? 'old' : 'new'; } catch (_) {}
export const stationUi = writable(saved);
export function setStationUi(v) { try { localStorage.setItem('ps_ui', v); } catch (_) {} stationUi.set(v); }
export const STATION_TABS = [
  ['work', 'flow', 'الطلبيات'], ['design', 'brush', 'تحتاج تصميم'], ['cut', 'scissors', 'للقصّ'], ['slips', 'slip', 'البونات'],
  ['quality', 'shield', 'الجودة'], ['history', 'calendar', 'طبعت اليوم'], ['machine', 'roll', 'الآلة والرولو'], ['settings', 'sliders', 'إعدادات المحطة'],
];
