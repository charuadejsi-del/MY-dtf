// Menu « machine DTF » du site admin : sept réservoirs d'encre (les sections), les pages imprimées sur le film.
// Fonctions pures : le composant MachineNav.svelte ne fait que les afficher.

/** Sections dans l'ordre des réservoirs. b : encre vive (film), k : encre dans le réservoir. pages : [id, nom court, icône]. */
export const SECTIONS = [
  { id: 'home', t: 'الرئيسية', icon: 'home', b: '#4BE077', k: '#0E7A2A', pages: [['dash', 'مركز التحكّم', 'control'], ['assistant', 'مساعد المدير', 'bolt']] },
  { id: 'prod', t: 'الإنتاج', icon: 'machine', b: '#3FCBF5', k: '#0572A8', pages: [['work', 'مكتب التصميم', 'design'], ['confirmations', 'بانتظار التأكيد', 'phone'], ['orders', 'الطلبيات', 'orders'], ['objects', 'طباعة المنتجات', 'shirt'], ['machines', 'آلات DTF', 'machines'], ['press', 'الضغط', 'heat'], ['quality', 'الجودة', 'shield']] },
  { id: 'ship', t: 'التسليم', icon: 'truck', b: '#FFC63A', k: '#A86400', pages: [['counter', 'الكونتوار', 'till'], ['bins', 'الصناديق', 'bins'], ['box', 'صندوق الاستلام', 'scan'], ['couriers', 'الموزّعون', 'pin'], ['yalidine', 'ياليدين', 'stock']] },
  { id: 'clients', t: 'الزبائن', icon: 'user', b: '#FF8CC0', k: '#B01E66', pages: [['clients', 'قائمة الزبائن', 'user'], ['chat', 'الدردشة', 'chat'], ['quotes', 'عروض المتجر', 'shop'], ['rewards', 'المكافآت', 'trophy']] },
  { id: 'money', t: 'المال', icon: 'coins', b: '#C2E957', k: '#557A00', pages: [['costs', 'التكاليف والأرباح', 'trend'], ['invoices', 'الفواتير', 'invoice'], ['stock', 'المخزون', 'roll'], ['suppliers', 'الموردون', 'handshake']] },
  { id: 'team', t: 'الفريق', icon: 'team', b: '#BDB1FF', k: '#5A45C2', pages: [['team', 'أعضاء الفريق', 'team'], ['chronos', 'الحضور والأجور', 'clock'], ['attendance', 'الحضور بالبصمة', 'clock'], ['perf', 'الأداء', 'chart']] },
  { id: 'sys', t: 'النظام', icon: 'sliders', b: '#E6EEE9', k: '#66776E', pages: [['settings', 'الإعدادات', 'gear'], ['security', 'الأمن السيبراني', 'lock'], ['gmail', 'البريد الذكي', 'mail'], ['account', 'حسابي', 'key']] },
];

/** Sections utiles à ce compte. Une page inconnue du menu n'est jamais perdue : elle va dans « النظام ». */
export function sectionsFor(nav) {
  const allowed = new Map((nav || []).map(n => [n.id, n])), known = new Set(SECTIONS.flatMap(s => s.pages.map(p => p[0])));
  const rest = (nav || []).filter(n => !known.has(n.id)).map(n => ({ id: n.id, t: n.t, icon: n.icon }));
  return SECTIONS.map(s => ({ ...s, pages: [...s.pages.filter(p => allowed.has(p[0])).map(([id, t, icon]) => ({ id, t, icon })), ...(s.id === 'sys' ? rest : [])] })).filter(s => s.pages.length);
}
export const sectionOf = (sections, page) => Math.max(0, sections.findIndex(s => s.pages.some(p => p.id === page)));
export const sectionCount = (section, counts) => section.pages.reduce((n, p) => n + (+counts?.[p.id] || 0), 0);

/** Descente du liquide (px, 0 = plein) : plus il y a de travail en attente, plus le réservoir est plein. */
export const liquidDrop = (n, active) => (active ? 1 : Math.round(30 - Math.min(Math.max(0, n), 6) * 3.5));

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
/** Petite ligne sous une page du film. */
export function pageLine(id, d) {
  if (id === 'orders' && d.counts?.orders) return many(d.counts.orders, 'واحدة جديدة', 'اثنتان جديدتان', 'جديدة', 'جديدة');
  if (id === 'machines' && d.jobs?.length) return many(d.jobs.length, 'آلة تطبع الآن', 'آلتان تطبعان الآن', 'آلات تطبع الآن', 'آلة تطبع الآن');
  if (id === 'box' && d.counts?.box) return 'للتأكيد';
  if (id === 'yalidine' && d.parcels) return many(d.parcels, 'طرد في الطريق', 'طردان في الطريق', 'طرود في الطريق', 'طرداً في الطريق');
  return '';
}
const TODO = [['confirmations', 'زبون للتأكيد', 'زبائن للتأكيد'], ['orders', 'طلبية جديدة', 'طلبيات جديدة'], ['objects', 'طلبية منتجات', 'طلبيات منتجات'], ['chat', 'رسالة جديدة', 'رسائل جديدة'], ['box', 'استلام للتأكيد', 'استلام للتأكيد']];
/** « ينتظرك الآن » : seulement ce qui attend vraiment, et seulement les pages permises. */
export const todoList = (sections, counts) => TODO.map(([id, one, some]) => ({ id, t: +counts?.[id] === 1 ? one : some, n: +counts?.[id] || 0, s: sections.findIndex(s => s.pages.some(p => p.id === id)) })).filter(x => x.n && x.s >= 0);

/** Dernières pages ouvertes : la plus récente d'abord, sans doublon. */
export const remember = (list, page) => [page, ...(list || []).filter(x => x !== page)].slice(0, 7);
export function lastPages(list, sections, page, shown, room) {
  const out = (list || []).filter(x => x !== page).map(id => ({ id, s: sections.findIndex(s => s.pages.some(p => p.id === id)) })).filter(x => x.s >= 0 && x.s !== shown).slice(0, Math.max(0, Math.min(3, room)));
  return out.length > 1 ? out.map(x => ({ ...x, ...sections[x.s].pages.find(p => p.id === x.id), b: sections[x.s].b })) : [];
}
/** Échelle de la machine : dessinée pour 640 à 1100 px de haut, elle rétrécit ou grandit au-delà. */
export const machineScale = h => (h < 640 ? h / 640 : h > 1100 ? h / 1100 : 1);
