// Commandes d'objets imprimés : étapes, chemin automatique et choix du produit en stock.
export const STAGES = [
  { t: 'تنتظر التأكيد', s: 'لا شيء يُطبع قبل تأكيدك', none: 'لا توجد طلبيات تنتظر تأكيدك' },
  { t: 'عند المصمم', s: 'ملفات تحتاج تجهيزاً', none: 'لا توجد طلبيات عند المصمم' },
  { t: 'الطباعة', s: 'في قائمة الطابع', none: 'لا توجد طلبيات في الطباعة' },
  { t: 'التركيب', s: 'كبس أو لصق UV', none: 'لا توجد طلبيات في التركيب' },
  { t: 'جاهزة', s: 'تسليم أو توصيل', none: 'لا توجد طلبيات جاهزة' },
];
const AT = { new: 1, in_design: 1, ready_to_print: 2, printing: 2, printed: 3, ready_pickup: 4, shipped: 4 };
export const stageOf = o => (o.state === 'waiting' ? 0 : AT[o.status] ?? -1);
export const counts = rows => STAGES.map((_, i) => rows.filter(o => stageOf(o) === i).length);
export const firstStage = rows => Math.max(0, counts(rows).findIndex(n => n > 0));
export const level = n => (n ? Math.min(60, 26 + n * 8) : 6);

/** Où va la commande, dit par le contrôle automatique du fichier. */
export function route(o) {
  const st = stageOf(o);
  if (st === 0) return o.ready ? { icon: 'machine', t: 'الملف جاهز، يمر إلى الطباعة' } : { icon: 'design', d: true, t: 'يحتاج تصميماً، يمر إلى المصمم' };
  if (st === 1) return { icon: 'design', d: true, t: o.return_reason ? 'أرجعه الطابع إلى المصمم' : 'المصمم يجهّز الملف' };
  if (st === 2) return { icon: 'machine', t: o.status === 'printing' ? 'تُطبع الآن' : 'تنتظر الطباعة' };
  if (st === 3) return { icon: 'heat', t: o.press_done > 0 ? `رُكّبت ${o.press_done} من ${o.press_total}` : 'تنتظر التركيب' };
  return { icon: 'check', t: o.status === 'shipped' ? 'عند التوصيل' : 'جاهزة للزبون' };
}
export const NEXT = ['', 'عندما يسلّم المصمم الملف، تمر الطلبية وحدها إلى الطباعة.', 'عندما تنتهي الطباعة، تمر إلى التركيب.', 'بعد التركيب تصبح جاهزة ويصل إشعار إلى الزبون.', 'في انتظار الاستلام أو التوصيل.'];

const WORDS = { mug: ['mug', 'كوب', 'tasse'], tote: ['tote', 'totbag', 'حقيبة', 'sac'], tee: ['tee', 't-shirt', 'tshirt', 'tshert', 'قميص'], polo: ['polo', 'بولو'], hoodie: ['hoodie', 'هودي'], cap: ['cap', 'casquette', 'قبعة'], jersey: ['jersey', 'maillot', 'رياضي'], apron: ['apron', 'tablier', 'مئزر'], bottle: ['bottle', 'gourde', 'قارورة'], box: ['box', 'boite', 'علبة'], book: ['book', 'cahier', 'دفتر'] };
const low = s => String(s || '').trim().toLowerCase();
/** Toutes les variantes actives, celles du même produit en premier. */
export function variantsFor(o, catalog) {
  const words = WORDS[o.product] || [low(o.product_name)];
  return (catalog || []).filter(p => p.active !== false).flatMap(p => { const same = words.some(w => low(p.name).includes(w)); return (p.variants || []).filter(v => v.active !== false).map(v => ({ id: v.id, stock: +v.stock || 0, same, size: low(v.label), color: low(v.color), name: [p.name, v.label, v.color].filter(Boolean).join('، ') })); })
    .sort((a, b) => b.same - a.same || (b.color === low(o.color_name)) - (a.color === low(o.color_name)) || (b.stock > 0) - (a.stock > 0));
}
/** Choix automatique : seulement s'il n'y a qu'une variante possible et assez de stock. */
export function autoPick(o, line, list) {
  const color = low(o.color_name), size = low(line.size);
  const fit = list.filter(v => v.same && (!color || v.color === color) && (!size || v.size === size));
  return fit.length === 1 && fit[0].stock >= line.qty ? fit[0].id : '';
}
/** Manque de stock : deux tailles peuvent tomber sur la même variante. */
export function stockLines(o, picks, list) {
  const need = {}; o.sizes.forEach((z, i) => { if (picks[i]) need[picks[i]] = (need[picks[i]] || 0) + z.qty; });
  return o.sizes.map((z, i) => { const v = list.find(x => x.id === picks[i]); if (!v) return { ok: false, t: 'اختر المنتج من المخزون' }; const left = v.stock - need[v.id]; return left >= 0 ? { ok: true, t: `متوفر ${v.stock}، يبقى ${left} بعد الطلبية` } : { ok: false, t: `متوفر ${v.stock} فقط، ينقص ${-left}` }; });
}
export const money = s => { const t = String(s ?? '').replace(',', '.').trim(); return /^\d+(\.\d{1,2})?$/.test(t) ? +t : NaN; };
export const waNumber = p => { const d = String(p || '').replace(/\D/g, ''); return d.startsWith('00') ? d.slice(2) : d.startsWith('213') ? d : '213' + d.replace(/^0/, ''); };
export const dayIn = (n, now = new Date()) => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
