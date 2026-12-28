// تسليم التصميم إلى موقع الزبائن: نجهّز الصور وملف الطباعة، ونحفظها في متصفح الزائر نفسه
// عبر إطار صغير من debiebgraphicpro.com. لا يمر شيء على أي خادم قبل أن يؤكد الزبون طلبيته.
export const CLIENT = 'https://debiebgraphicpro.com';
const blob = (c, t, q) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(Error('تعذّر تجهيز الصورة'))), t, q));
const r2 = (n) => Math.round(n * 100) / 100;

// هل الخلفية شفافة؟ وهل الحواف نظيفة؟ نقرأ شرائط من الملف لا كل نقطة
export function inspect(k) {
  const x = k.getContext('2d', { willReadFrequently: true }), n = Math.min(60, Math.ceil(k.height / 8)); let clear = 0, half = 0, full = 0;
  for (let i = 0; i < n; i++) {
    const y = Math.min(k.height - 1, Math.floor((i + .5) * k.height / n)), a = x.getImageData(0, y, k.width, Math.min(4, k.height - y)).data;
    for (let p = 3; p < a.length; p += 4) { if (a[p] < 8) clear++; else if (a[p] > 240) full++; else half++; }
  }
  return { alpha: clear / (clear + half + full || 1) > .01, clean: half / (half + full || 1) < .14, empty: !(half + full) };
}

export async function prepare(app, o) {
  const d = app.d, S = app.S, back = d.L.some((l) => l.side === 'B' && !l.hid), front = d.L.some((l) => l.side === 'A' && !l.hid);
  const files = await app.fine(() => ['A', 'B'].map((side) => {
    const f = app.drawPrint(side); if (!f) return null; let dpi = Math.round(f.ppm / 39.37);
    // دقة الصورة الأصلية على المقاس المطلوب
    d.L.forEach((l) => { if (l.type !== 'img' || l.side !== side || l.hid) return; const m = app.src[l.src]; if (m) dpi = Math.min(dpi, Math.round(m.width / (app.inch(l)))); });
    return { ...f, side, dpi, ...inspect(f.k) };
  }).filter((f) => f && !f.empty));
  if (!files.length) throw Error('أضف تصميماً أولاً');
  const shots = app.angles(front, back).map((y) => S.shot(1000, y, 1000));
  // ملف الزبون الأصلي كما رفعه، لكل شعار مستعمل في التصميم
  const used = [...new Set(d.L.filter((l) => l.type === 'img' && !l.hid).map((l) => l.src))]; let room = 200e6;
  const originals = used.map((k) => app.org && app.org[k]).filter((f) => f && f.size > 0 && (room -= f.size) > 0).slice(0, 8).map((f) => ({ name: f.name || 'logo.png', blob: f }));
  return {
    needFile: used.length > 0, originals,
    v: 1, id: crypto.randomUUID(), at: Date.now(), product: d.k, name: o.name, color: d.c.toUpperCase(), colorName: o.colorName, sizes: o.sizes,
    places: d.L.filter((l) => !l.hid).slice(0, 40).map((l) => ({ name: (app.where(l) + '، ' + app.title(l)).slice(0, 60), w: Math.max(.1, r2(Math.min(9999, app.inch(l) * 2.54))) })),
    files: await Promise.all(files.map(async (f) => ({ side: f.side, name: f.name, w: r2(f.w), h: r2(f.h), dpi: Math.min(99999, Math.max(1, f.dpi)), alpha: f.alpha, clean: f.clean, fit: f.fit, blob: await app.png(f) }))),
    mockups: await Promise.all(shots.map((c) => blob(c, 'image/jpeg', .88))),
  };
}

export function handOver(d) {
  return new Promise((ok, no) => {
    const f = document.createElement('iframe'); f.hidden = true; f.title = 'debieb'; f.src = CLIENT + '/bridge';
    const end = (e) => { clearTimeout(t); removeEventListener('message', on); f.remove(); e ? no(e) : ok(); };
    const t = setTimeout(() => end(Error('الاتصال ضعيف، أعد المحاولة')), 45000);
    const on = (e) => {
      if (e.origin !== CLIENT || e.source !== f.contentWindow || !e.data) return;
      if (e.data.dg === 'bridge') f.contentWindow.postMessage({ dg: 'design', d }, CLIENT);
      if (e.data.dg === 'fail') end(Error('تعذّر حفظ التصميم في هذا المتصفح'));
      if (e.data.dg === 'saved' && e.data.id === d.id) { end(); location.href = CLIENT + '/#/product'; }
    };
    addEventListener('message', on); document.body.appendChild(f);
  });
}
