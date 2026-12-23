// État partagé entre le menu latéral du poste d'impression et sa page (Printer.svelte).
import { writable } from 'svelte/store';
export const stationTab = writable('work');
export const stationPick = writable(null);
export const stationCounts = writable({});
export const STATION_TABS = [
  ['work', 'flow', 'الطلبيات'], ['design', 'brush', 'تحتاج تصميم'], ['cut', 'scissors', 'للقصّ'], ['slips', 'slip', 'البونات'],
  ['quality', 'shield', 'الجودة'], ['history', 'calendar', 'طبعت اليوم'], ['machine', 'roll', 'الآلة والرولو'], ['settings', 'sliders', 'إعدادات المحطة'],
];
