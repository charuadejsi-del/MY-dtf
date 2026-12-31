// Machine en 3D du centre de contrôle : quelle image montrer, dans quel état, et ce qui sort sur le film.
// Fonctions pures (testées) ; aucune lecture réseau, aucune écriture.
const nn = v => (v === null || v === undefined || v === '' || !Number.isFinite(+v) ? null : +v);

// Modèle affiché : d'après le service de la machine, puis son nom (BLANC / NOIR).
export function machineVariant(name, service = '') {
  if (/uv|auto[ _-]?u?coll?ant/i.test(service)) return 'uv';
  if (/subli?m/i.test(service) || /subli?m/i.test(name || '')) return 'sub';
  if (/blanc|white|أبيض|بيضاء/i.test(name || '')) return 'blanc';
  return 'noir';
}

export const DIAG = { maintenance_cleaning: 'تنظيف رؤوس الماكينة، الطبعة محفوظة', maintenance_pause: 'توقف مؤقت، الطبعة محفوظة', preparing: 'في التحضير، النسبة تبدأ عند أول تمريرة', viewing_other_job: 'الطابع يتصفح ملفاً آخر في PrintExp', finish_pending: 'جارٍ التحقق من نهاية الطبعة', status_missing: 'خانة الحالة غير متاحة', controls_missing: 'خانات التحكم ناقصة', device_disconnected: 'انقطاع اتصال الجهاز', window_fields_missing: 'خانات PrintExp غير ظاهرة', reader_unavailable: 'قارئ Windows غير متاح', meters_ambiguous: 'القراءات غير متسقة', name_missing: 'اسم الملف غير مؤكد', counter_not_moving: 'عداد الأمتار لم يتغير', units_unverified: 'وحدة القياس غير مؤكدة' };

// État affiché : panne et maintenance d'abord, puis la lecture réelle, puis le rouleau.
export function machineState(x, lv, rd, printing) {
  const offline = ['stale', 'unknown', 'unavailable', 'disconnected'].includes(lv.state);
  const diag = lv.reader_diagnostic && lv.reader_diagnostic !== 'ok' ? DIAG[lv.reader_diagnostic] : null;
  if (x.active === false) return { tone: 'gray', chip: 'غير مفعّلة', say: rd.why || '', lit: false, film: !!x.roll_code };
  if (printing) return { tone: lv.preparing ? 'amber' : 'green', chip: lv.preparing ? 'في التحضير' : 'تطبع الآن', say: '', lit: true, film: true };
  if (x.status === 'down') return { tone: 'red', chip: 'معطّلة', say: x.status_note || 'عطل، أصلح الآلة ثم غيّر حالتها', lit: false, film: !!x.roll_code };
  if (x.status === 'maintenance') return { tone: 'amber', chip: 'في الصيانة', say: x.status_note || 'صيانة جارية', lit: false, film: !!x.roll_code };
  if (lv.state === 'paused') return { tone: 'amber', chip: 'متوقفة مؤقتاً', say: diag || 'الطبعة متوقفة مؤقتاً', lit: true, film: true };
  if (lv.state === 'error') return { tone: 'red', chip: 'خطأ في الطابعة', say: diag || 'تحقق من الآلة', lit: true, film: !!x.roll_code };
  if (!x.roll_code) return { tone: 'amber', chip: 'بلا رولو', say: 'ركّب رولو لتبدأ', lit: false, film: false };
  if (offline) return { tone: lv.state === 'disconnected' ? 'red' : 'amber', chip: lv.t || 'قراءة غير حديثة', say: lv.state === 'stale' ? 'حاسوب الآلة لا يرسل قراءات' : diag || 'تحقق من حاسوب الآلة', lit: false, film: true };
  if (lv.state === 'idle') return { tone: 'blue', chip: 'متصلة، لا تطبع', say: 'جاهزة، في انتظار الملف', lit: true, film: true };
  return { tone: rd.c || 'gray', chip: rd.t || '—', say: 'غير مربوطة بـ PrintExp', lit: rd.c === 'green', film: true };
}

// Dernière commande reliée au fichier en cours : le serveur ne la renvoie qu'avec une lecture fraîche,
// elle reste vraie tant que la machine imprime le même fichier.
export function rememberPrint(known, x, display) {
  const l = x.live, key = l?.job_name && ['printing', 'paused'].includes(l.activity) ? l.printer_key + '|' + l.job_name : null;
  if (!key) return null;
  if (display.order != null) return { key, order: display.order, client: display.client };
  return known?.key === key ? known : null;
}

// Mise en place des fichiers sur le film, à l'échelle : 10 unités = 1 cm, laize de 62 cm.
export const FILM_W = 620;
export function layoutFilm(images = [], min = 1000) {
  const list = images.filter(i => i?.url).slice(0, 8).map(i => {
    let w = nn(i.width_cm) > 0 ? i.width_cm * 10 : 280, h = nn(i.height_cm) > 0 ? i.height_cm * 10 : 280;
    const k = Math.min(1, 596 / w); w *= k; h = Math.min(2400, h * k);
    return { url: i.url, w: Math.max(40, w), h: Math.max(40, h), n: Math.min(12, Math.max(1, Math.round(+i.quantity || 1))) };
  });
  if (!list.length) return null;
  const queue = list.flatMap(i => Array(i.n).fill(i)), items = [];
  let x = 12, y = 12, row = 0;
  for (let k = 0; k < 80; k++) {
    const i = queue[k % queue.length];
    if (x > 12 && x + i.w > FILM_W - 11) { y += row + 12; x = 12; row = 0; if (k >= queue.length && y >= min) break; }
    items.push({ url: i.url, x: Math.round(x), y: Math.round(y), w: Math.round(i.w), h: Math.round(i.h) });
    x += i.w + 12; row = Math.max(row, i.h);
    if (k + 1 >= queue.length && y + row >= min && x + queue[(k + 1) % queue.length].w > FILM_W - 11) break;
  }
  return { items, height: Math.round(y + row + 12) };
}
// Sans aperçu lisible (PDF, PSD, TIFF) : le numéro de la commande et le client, jamais une image inventée.
export function labelFilm(title, sub = '') {
  const items = [0, 1, 2, 3, 4].map(k => ({ text: title, sub, tint: k % 4, x: 14, y: 14 + k * 206, w: 592, h: 190 }));
  return { items, height: 14 + 5 * 206 };
}

// Courbe des encaissements du jour, heure par heure (cumul), pour la bannière.
export function dayCurve(orders, now = new Date()) {
  const h = now.getHours() + now.getMinutes() / 60;
  const at = o => { const c = new Date(o.created_at); return c.getHours() + c.getMinutes() / 60; };
  const list = orders.filter(o => +o.print_amount > 0).map(o => ({ h: at(o), v: +o.print_amount })).filter(o => o.h <= h + .02);
  const from = Math.floor(Math.min(8, h, ...list.map(o => o.h))), pts = [];
  for (let t = from; t < h; t++) pts.push([t, list.filter(o => o.h <= t).reduce((s, o) => s + o.v, 0)]);
  pts.push([h, list.reduce((s, o) => s + o.v, 0)]);
  if (pts.length === 1) pts.unshift([from, 0]);
  return pts;
}
export function curvePath(pts, { w = 450, h = 196, base = 26, rise = 105, full = 1000 } = {}) {
  const max = Math.max(1, ...pts.map(p => p[1])), a = pts[0][0], b = Math.max(a + .5, pts[pts.length - 1][0]);
  const q = pts.map(([t, v]) => [+((t - a) / (b - a) * w).toFixed(1), +(h - base - v / max * rise).toFixed(1)]);
  const line = d => q.map((p, i) => i ? `C ${(q[i - 1][0] + p[0]) / 2} ${q[i - 1][1] + d}, ${(q[i - 1][0] + p[0]) / 2} ${p[1] + d}, ${p[0]} ${p[1] + d}` : `M ${p[0]} ${p[1] + d}`).join(' ');
  const [ex, ey] = q[q.length - 1];
  const area = d => line(d) + ` C ${ex + 120} ${Math.min(h, ey + d + 26)}, ${ex + 260} ${Math.min(h, ey + d + 40)}, ${full} ${Math.min(h, ey + d + 30)} L ${full} ${h} L 0 ${h} Z`;
  return { line: line(0), area: area(0), back: area(14), x: ex, y: ey };
}
// Niveau du liquide d'une étape : la moitié à la limite normale, presque plein au double.
export const tankLevel = (n, load) => (n ? Math.round(Math.max(14, Math.min(76, load * 46))) : 6);
