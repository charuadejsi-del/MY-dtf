// Barre du site admin (ordinateur) : pages épinglées en haut, toutes les pages dans un seul panneau.
// Fonctions pures : le composant TopBar.svelte ne fait que les afficher.

export const MAX_PINS = 6;
/** Cartes du panneau, dans l'ordre. pages : [id, nom, icône, nom court pour la barre]. */
export const SECTIONS = [
  { id: 'prod', t: 'الإنتاج', wide: true, pages: [['work', 'مكتب التصميم', 'design', 'التصميم'], ['confirmations', 'بانتظار التأكيد', 'phone', 'التأكيد'], ['orders', 'الطلبيات', 'orders'], ['objects', 'طباعة المنتجات', 'shirt', 'المنتجات'], ['machines', 'آلات DTF', 'machines', 'الآلات'], ['press', 'الضغط', 'heat'], ['quality', 'الجودة', 'shield']] },
  { id: 'ship', t: 'التسليم', pages: [['counter', 'الكونتوار', 'till'], ['bins', 'الصناديق', 'bins'], ['box', 'صندوق الاستلام', 'scan', 'الاستلام'], ['couriers', 'الموزّعون', 'pin'], ['yalidine', 'ياليدين', 'stock']] },
  { id: 'clients', t: 'الزبائن', pages: [['clients', 'الزبائن', 'user'], ['chat', 'الدردشة', 'chat'], ['quotes', 'عروض المتجر', 'shop', 'العروض'], ['rewards', 'المكافآت', 'trophy']] },
  { id: 'home', t: 'الرئيسية', pages: [['dash', 'مركز التحكّم', 'control', 'التحكّم'], ['assistant', 'مساعد المدير', 'bolt', 'المساعد']] },
  { id: 'money', t: 'المال', pages: [['costs', 'التكاليف والأرباح', 'trend', 'الأرباح'], ['invoices', 'الفواتير', 'invoice'], ['stock', 'المخزون', 'roll'], ['suppliers', 'الموردون', 'handshake']] },
  { id: 'team', t: 'الفريق', pages: [['team', 'أعضاء الفريق', 'team', 'الفريق'], ['chronos', 'الحضور والأجور', 'clock', 'الحضور'], ['attendance', 'الحضور بالبصمة', 'clock', 'الحضور'], ['perf', 'الأداء', 'chart']] },
  { id: 'sys', t: 'النظام', pages: [['settings', 'الإعدادات', 'gear'], ['security', 'الأمن السيبراني', 'lock', 'الأمن'], ['gmail', 'البريد الذكي', 'mail', 'البريد'], ['account', 'حسابي', 'key']] },
];

/** Sections utiles à ce compte. Une page inconnue du menu n'est jamais perdue : elle va dans « النظام ». */
export function sectionsFor(nav) {
  const allowed = new Map((nav || []).map(n => [n.id, n])), known = new Set(SECTIONS.flatMap(s => s.pages.map(p => p[0])));
  const rest = (nav || []).filter(n => !known.has(n.id)).map(n => ({ id: n.id, t: n.t, icon: n.icon, short: n.t }));
  return SECTIONS.map(s => ({ ...s, pages: [...s.pages.filter(p => allowed.has(p[0])).map(([id, t, icon, short]) => ({ id, t, icon, short: short || t })), ...(s.id === 'sys' ? rest : [])] })).filter(s => s.pages.length);
}
export const pagesOf = sections => sections.flatMap(s => s.pages);

const iso = v => '\u2068' + v + '\u2069';
/** Accord arabe : 1, 2, 3 à 10, puis 11 et plus. */
export const many = (n, one, two, few, lot) => (n === 1 ? one : n === 2 ? two : `${iso(n)} ${n <= 10 ? few : lot}`);

/** Résumé des machines : jobs = [{ code, pct }] en cours, down = machines en panne. */
export function printLine(jobs, down = 0) {
  const j = jobs.find(x => x.code != null) || jobs[0];
  if (j) return [j.code != null ? iso('MD ' + j.code) + ' تُطبع' : 'الآلة تطبع الآن', j.pct == null ? '' : iso(Math.round(j.pct) + '%')].filter(Boolean).join('، ');
  return down ? many(down, 'آلة متعطلة', 'آلتان متعطلتان', 'آلات متعطلة', 'آلة متعطلة') : 'لا توجد طباعة الآن';
}

/** Ligne vivante sous le titre de la section. Une donnée pas encore lue laisse la ligne vide : jamais de chiffre inventé. */
export function liveLine(id, d) {
  if (id === 'home') return d.open == null ? '' : d.open ? 'الورشة مفتوحة الآن' : 'الورشة مغلقة الآن';
  if (id === 'prod') return d.jobs ? printLine(d.jobs, d.down) : '';
  if (id === 'ship') return d.pickup == null ? '' : d.pickup ? many(d.pickup, 'طلبية جاهزة للاستلام', 'طلبيتان جاهزتان للاستلام', 'طلبيات جاهزة للاستلام', 'طلبية جاهزة للاستلام') : 'لا طلبية تنتظر الاستلام';
  if (id === 'clients') return d.counts?.chat == null ? '' : d.counts.chat ? many(d.counts.chat, 'رسالة لم تُقرأ', 'رسالتان لم تُقرآ', 'رسائل لم تُقرأ', 'رسالة لم تُقرأ') : 'لا رسائل جديدة';
  if (id === 'money') return d.film == null ? '' : `بقي ${iso(Math.round(d.film))} م من فيلم DTF`;
  if (id === 'team') return d.present == null ? '' : d.present ? many(d.present, 'عامل حاضر الآن', 'عاملان حاضران الآن', 'عمال حاضرون الآن', 'عاملاً حاضرون الآن') : 'لا أحد حاضر الآن';
  return '';
}
const TODO = [['confirmations', 'زبون للتأكيد', 'زبائن للتأكيد'], ['orders', 'طلبية جديدة', 'طلبيات جديدة'], ['objects', 'طلبية منتجات', 'طلبيات منتجات'], ['chat', 'رسالة جديدة', 'رسائل جديدة'], ['box', 'استلام للتأكيد', 'استلام للتأكيد']];
/** « ينتظرك الآن » : seulement ce qui attend vraiment, et seulement les pages permises. */
export const todoList = (sections, counts) => TODO.map(([id, one, some]) => ({ id, t: +counts?.[id] === 1 ? one : some, n: +counts?.[id] || 0, page: sections.flatMap(s => s.pages).find(p => p.id === id) })).filter(x => x.n && x.page);

// --- Pages épinglées
const FIRST = ['dash', 'orders', 'confirmations', 'counter', 'machines', 'chat', 'work', 'press', 'bins', 'stock', 'account'];
/** Choix enregistré, nettoyé : pages permises, sans doublon, six au plus. Sans choix valable, les pages les plus utiles au rôle. */
export function cleanPins(saved, sections) {
  const ok = new Set(pagesOf(sections).map(p => p.id)), list = [...new Set(Array.isArray(saved) ? saved : [])].filter(id => ok.has(id)).slice(0, MAX_PINS);
  return list.length ? list : FIRST.filter(id => ok.has(id)).slice(0, MAX_PINS);
}
/** Épingle ou retire ; au moins une page reste, jamais plus de six. */
export function togglePin(pins, id) {
  if (pins.includes(id)) return pins.length > 1 ? pins.filter(x => x !== id) : pins;
  return pins.length < MAX_PINS ? [...pins, id] : pins;
}
/** La page ouverte est toujours visible dans la barre : non épinglée, elle s'ajoute au bout. */
export const barTabs = (pins, view, sections) => { const all = pagesOf(sections); return (pins.includes(view) || !all.some(p => p.id === view) ? pins : [...pins, view]).map(id => all.find(p => p.id === id)).filter(Boolean); };

const plain = s => String(s || '').normalize('NFKD').replace(/[\u0640\u064B-\u065F\u0670\u0300-\u036f]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase().trim();
/** Recherche tolérante : sans hamza, sans voyelles, sans « ال ». */
export function pageMatches(page, text) {
  const want = plain(text).split(/\s+/).filter(Boolean).map(w => w.replace(/^ال(?=.{3})/, '')), hay = plain(page.t + ' ' + page.short);
  return want.every(w => hay.includes(w));
}
/** Largeur d'un onglet pour que la barre tienne entre les deux blocs latéraux. */
export const tabWidth = (win, n) => Math.max(58, Math.min(98, Math.floor((win - 82 - (win >= 1400 ? 345 : 236) - (win >= 1180 ? 224 : 116)) / Math.max(1, n))));
