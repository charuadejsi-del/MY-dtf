<script>
  // Atelier de commande sur une seule page : le film se déroule sur le banc, les images s'y rangent, le prix suit.
  import { onMount, onDestroy, tick } from 'svelte';
  import { shortName, filmWidth } from '../lib/serviceName.js';
  import { t as _t, placeName } from '../lib/i18n.js';
  import { sb, q, rpc, errMsg, BUCKET } from '../lib/sb.js';
  import { me, settings, toast, services, orders, myPrices, specialFor, optionColors } from '../lib/store.js';
  import { createOrder, createGroup, loadSections, loadColors } from '../lib/api.js';
  import { readRewards, rewardTick } from '../lib/rewardReads.js';
  import { nestBest } from '../lib/nestBest.js';
  import { quote } from '../lib/pricing.js';
  import { loadShip, findPlace } from '../lib/ship.js';
  import { da, m, cm, num, chain, size as dims } from '../lib/fmt.js';
  import { READY_ACCEPT, LOCKED_EXT, extOf, readDims } from '../lib/files.js';
  import { isRaster, RASTER_MAX, validateFile, hasDimensions, safeRatio } from '../lib/fileFormats.js';
  import { normalizeNumericText } from '../lib/numericInput.js';
  import { view, quad } from '../lib/view.js';
  import { BENCH, FLAT, PIC, sceneOf } from '../lib/scene.js';
  import { service, incoming } from '../lib/shell.js';
  import { saveDraft, readDraft, dropDraft } from '../lib/draft.js';
  import { confetti } from '../lib/motion.js';
  import Picker from '../components/Picker.svelte';
  import Sheet from '../components/Sheet.svelte';
  import Ic from '../components/Ic.svelte';
  export let param = '';

  const uid = $me.id;
  // design = photos à préparer par un designer ; ready = fichier prêt, envoyé directement à l'imprimeur.
  let kind = param === 'ready' ? 'ready' : 'design', images = [], cur = 0, seq = 0, basket = [], note = '', err = '', tried = false, sheet = '', opening = true;
  let sending = false, sent = false, pct = 0, partText = '', out = false, sweep = false, sweepT, input, tw = null, th = null, tq = null;
  let request = null, sentAs = '', started = null;
  const n = v => +normalizeNumericText(v);
  const show = v => String(+(+v || 0).toFixed(1));

  // --- Service, options, prix
  $: list = ($services || []).filter(v => v.active);
  $: svc = list.find(v => v.id === $service) || list[0] || { id: 'dtf', name: 'DTF' };
  $: scene = sceneOf(svc);
  $: svcPricing = $settings && (svc.id === 'dtf' ? $settings : { ...$settings, price_per_meter: +svc.price_per_meter, min_order_amount: +svc.min_order_amount, price_tiers: svc.price_tiers || [] });
  const hasOpts = v => !!(v?.has_material || (v?.cut_mode && v.cut_mode !== 'none'));
  const MAT = [['clear', _t('ترانسبارون')], ['matte', _t('مات')], ['gloss', _t('بريون')]];
  let optMat = '', optCol = '', optCut = false, lastSvc = '';
  $: if (svc.id !== lastSvc) { if (lastSvc) { optMat = ''; optCol = ''; optCut = false; } lastSvc = svc.id; }
  $: cutAllowed = svc.cut_mode === 'paid' || (svc.cut_mode === 'free_single' && images.length === 1);
  $: if (optCut && !cutAllowed && !opening) optCut = false;
  $: cutFee = optCut && svc.cut_mode === 'paid' ? +svc.cut_fee || 0 : 0;
  $: optsOk = !svc.has_material || (optMat && (optMat === 'clear' || optCol));

  // --- Rangement sur le film
  $: items = images.map(it => ({ id: it.id, width_cm: n(it.w), height_cm: n(it.h), quantity: Math.round(n(it.q)) }));
  $: reading = images.some(i => i.reading); $: missing = images.find(i => i.missing);
  $: valid = images.length > 0 && !reading && !missing && items.every(x => x.width_cm > 0 && x.height_cm > 0 && x.quantity >= 1);
  $: W = filmWidth(svc, $settings?.film_width_cm);
  $: drawn = items.filter(x => x.width_cm > 0 && x.height_cm > 0 && x.quantity >= 1);
  $: lay = $settings && drawn.length ? nestBest(drawn, W, +$settings.gap_cm || .3, $settings.allow_rotation !== false, $view.wide) : null;
  $: wideOne = lay?.error ? images.find(i => i.id === lay.error) : null;
  $: res = valid && lay && !lay.error ? lay : null;
  $: Q = res && res.length > 0 && svcPricing ? quote(res.length, svcPricing, specialFor($myPrices, svc.id, $me)) : null;
  $: copies = items.reduce((s, x) => s + (x.quantity || 0), 0);
  $: len = lay?.placements ? lay.length : 0;
  $: sel = images[Math.min(cur, images.length - 1)] || null;
  $: hint = !images.length ? (kind === 'ready' ? _t('أضف ملفاً جاهزاً واحداً على الأقل') : _t('أضف صورة واحدة على الأقل')) : reading ? _t('جارٍ قراءة مقاس الملف...') : missing ? _t`أعد اختيار ${missing.name}` : wideOne ? _t`${wideOne.name} أعرض من الفيلم، صغّر مقاسه` : !valid ? _t('اكتب مقاس كل ملف وعدد نسخه') : !optsOk ? (optMat ? _t('اختر اللون') : _t('اختر نوع المادة')) : !Q ? _t('جارٍ حساب السعر...') : '';

  // --- Film à l'écran : horizontal sur ordinateur (unités du décor 1760 × 900), en perspective sur téléphone (390 × 844)
  const Z = 1468, FILM = 440;
  $: k = $view.wide ? FILM / W : 580 / W;
  $: lift = $view.wide ? 0 : Math.max(0, Math.min(844 * $view.c - $view.h, 110 * $view.c));
  $: left0 = 1760 - $view.w / $view.c;
  $: room = $view.wide ? Z - left0 - 40 : 470;
  let x = 0, fx = null, x0 = 0;
  $: maxX = Math.max(0, len * k - room); $: if (x > maxX) x = maxX;
  $: pieces = place(lay, images, k, $view.wide);
  function place(l, imgs, k, wide) {
    const by = new Map(imgs.map((it, i) => [it.id, { it, i }])), seen = new Set();
    return (l?.placements || []).slice(0, 700).map((p, z) => {
      const { it, i } = by.get(p.id) || {}; if (!it) return null; const first = !seen.has(p.id); seen.add(p.id);
      const w = (wide ? p.h : p.w) * k, h = (wide ? p.w : p.h) * k, turned = wide ? !p.rot : p.rot;
      return { key: p.id + ':' + z, it, i, first, rot: p.rot, w, h, x: wide ? Z - (p.y + p.h) * k : p.x * k, y: wide ? 32 + p.x * k : p.y * k, d: Math.min(.5, p.y / 260),
        st: turned ? `position:absolute;left:${(w - h) / 2}px;top:${(h - w) / 2}px;width:${h}px;height:${w}px;max-width:none;transform:rotate(90deg)` : 'display:block;width:100%;height:100%' };
    }).filter(Boolean);
  }
  $: marks = Array.from({ length: Math.max($view.wide ? 15 : 9, Math.ceil(len / 10) + 2) }, (_, i) => ({ t: (i + 1) * 10, p: $view.wide ? Z - (i + 1) * 10 * k : (i + 1) * 10 * k }));
  $: box = $view.wide && sel && !sel.fixed && !sel.reading && !out ? pieces.find(p => p.first && p.it === sel) : null;
  const TRAP = quad(580, 841, [[66.81, 275.81], [323.19, 275.81], [370, 638.19], [20, 638.19]]);
  let hit = false;
  const filmA = e => { if (hit) { hit = false; return; } if (e.button) return; fx = $view.wide ? e.clientX : e.clientY; x0 = x; };
  const filmM = e => { if (fx == null) return; const d = ($view.wide ? e.clientX - fx : fx - e.clientY) / $view.c; x = Math.max(0, Math.min(maxX, x0 + d)); };
  const filmB = () => { hit = false; fx = null; };
  const filmW = e => { const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? -e.deltaX : e.deltaY; x = Math.max(0, Math.min(maxX, x + d)); };
  function run() { sweep = true; clearTimeout(sweepT); sweepT = setTimeout(() => (sweep = false), 2100); }

  // --- Fichiers
  const mb = b => (b >= 1048576 ? _t`${num((b / 1048576).toFixed(b > 1e8 ? 0 : 1))} ميغا` : _t`${num(Math.max(1, Math.round(b / 1024)))} كيلو`);
  async function preview(it) {
    try {
      if (isRaster(it.name) && it.size <= RASTER_MAX) it.url = URL.createObjectURL(it.file);
      else if (it.size <= 60 * 1024 * 1024) {
        const b = /\.(pdf|ai)$/i.test(it.name) ? await (await import('../lib/pdfThumb.js')).pdfThumb(it.file, n(it.w), n(it.h)) : /\.tiff?$/i.test(it.name) ? await (await import('../lib/tifThumb.js')).tifThumb(it.file) : null;
        if (b && images.includes(it)) it.url = URL.createObjectURL(b);
      }
    } catch (_) { /* pas d'aperçu : le nom du fichier suffit */ }
    images = images;
  }
  async function add(file, w = '', h = '', qty = 1) {
    if (sending || sent) return;
    const back = images.find(i => i.missing && i.name === file.name && i.size === file.size);
    if (back) { back.missing = false; back.file = file; images = images; preview(back); return; }
    const reason = validateFile(file, kind); if (reason) return toast(file.name + ': ' + reason, true);
    const ext = extOf(file.name), it = { id: 'i' + Date.now().toString(36) + ++seq, file, name: file.name, size: file.size, ext, url: null, w: String(w), h: String(h), q: String(qty), ratio: 1, ratioKnown: false, lock: false, fixed: false, reading: true, dpi: 0, known: false, wishes: [], wish: '' };
    images = [...images, it]; cur = images.length - 1;
    const d = await readDims(file); if (!images.includes(it)) return;
    const ratio = safeRatio(d); if (ratio) { it.ratio = ratio; it.ratioKnown = true; it.lock = true; }
    if (!it.w && !it.h && hasDimensions(d)) { it.w = String(d.w); it.h = String(d.h); it.dpi = d.dpi || 0; it.known = true; }
    else if (!it.w && !it.h && ratio) { it.w = '20'; it.h = show(20 * ratio); if (ratio > 1.6) { it.h = '30'; it.w = show(30 / ratio); } }
    it.fixed = kind === 'ready' && it.known && LOCKED_EXT.includes(ext); it.reading = false; images = images; run(); preview(it);
  }
  const pick = files => [...files].forEach(f => add(f));
  function setKind(k) { if (k === kind || sending) return; kind = k; images = images.map(it => Object.assign(it, { fixed: k === 'ready' && it.known && LOCKED_EXT.includes(it.ext) })); }
  function remove(it) { if (it.url) URL.revokeObjectURL(it.url); images = images.filter(y => y !== it); cur = Math.max(0, Math.min(cur, images.length - 1)); clean(); }
  const clean = () => { tw = th = tq = null; };
  const choose = i => { cur = i; clean(); };
  function setW(v) { tw = v; const a = n(v); if (a > 0) { sel.w = String(a); if (sel.lock) sel.h = show(a * sel.ratio); images = images; } }
  function setH(v) { th = v; const a = n(v); if (a > 0) { sel.h = String(a); if (sel.lock) sel.w = show(a / sel.ratio); images = images; } }
  function setQ(v) { tq = v; const a = Math.round(n(v)); if (a >= 1 && a <= 5000) { sel.q = String(a); images = images; } }
  function step(d) { sel.q = String(Math.max(1, Math.round(n(sel.q)) + d)); tq = null; images = images; if (d > 0) run(); }
  function link() { sel.lock = !sel.lock; if (sel.lock && n(sel.w) > 0) sel.ratio = n(sel.h) / n(sel.w); images = images; }
  // Coins : tirer pour agrandir ou réduire (à l'écran, l'image peut être tournée sur le film).
  let dr = null; const CORNERS = [[0, 0, -1, -1, 'nwse-resize'], [1, 0, 1, -1, 'nesw-resize'], [0, 1, -1, 1, 'nesw-resize'], [1, 1, 1, 1, 'nwse-resize']];
  function grab(e, [, , sx, sy]) { e.stopPropagation(); const w = n(sel.w), h = n(sel.h), up = box.rot; dr = { x: e.clientX, y: e.clientY, a: up ? w : h, b: up ? h : w, up, sx, sy }; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {} }
  function pull(e) {
    if (!dr) return; const u = $view.c * k, dx = (e.clientX - dr.x) * dr.sx / u, dy = (e.clientY - dr.y) * dr.sy / u; let a = dr.a + dx, b = dr.b + dy; const half = v => Math.round(v * 2) / 2;
    if (sel.lock) { const f = Math.abs(dx) > Math.abs(dy) ? a / dr.a : b / dr.b; a = dr.a * f; b = dr.b * f; }
    let w = dr.up ? a : b, h = dr.up ? b : a;
    if (sel.lock) { w = Math.max(1, half(w)); h = w * sel.ratio; const over = Math.min(w, h) / W; if (over > 1) { w /= over; h /= over; } } else { w = Math.max(1, half(w)); h = Math.max(1, half(h)); if (Math.min(w, h) > W) return; }
    sel.w = show(w); sel.h = show(h); clean(); images = images;
  }
  // Affichées dans la langue du client, envoyées en arabe : la langue de l'atelier.
  const RAW = ['احذف الخلفية', 'حسّن الصورة', 'غيّر الألوان', 'أضف اسماً أو رقماً', 'رتّبها فقط'];
  const WISHES = [_t('احذف الخلفية'), _t('حسّن الصورة'), _t('غيّر الألوان'), _t('أضف اسماً أو رقماً'), _t('رتّبها فقط')];
  function wish(i) { sel.wishes = sel.wishes.includes(i) ? sel.wishes.filter(z => z !== i) : [...sel.wishes, i].sort(); images = images; }
  const wishOf = (it, names = WISHES) => [...it.wishes.map(i => names[i]), it.wish.trim()].filter(Boolean).join(names === RAW ? '، ' : _t('، '));
  const wishNote = (kd, l) => (kd === 'ready' ? '' : l.filter(it => wishOf(it)).map(it => it.name + ': ' + wishOf(it, RAW)).join('\n'));
  $: fullNote = [note.trim(), ...basket.map(l => l.wish), wishNote(kind, images)].filter(Boolean).join('\n');
  $: status = !sel ? '' : sel.missing ? _t('أعد اختيار هذا الملف') : sel.reading ? _t('نقرأ المقاس من الملف') : wideOne === sel ? _t`أعرض من الفيلم، ${cm(W)}` : !(n(sel.w) > 0 && n(sel.h) > 0) ? _t('اكتب المقاس بالسنتيمتر') : sel.fixed ? _t`المقاس من الملف، ${mb(sel.size)}` : sel.dpi > 0 && sel.dpi < 150 ? _t`الدقة منخفضة، ${num(sel.dpi)} dpi` : sel.lock ? _t('الشكل محفوظ') : _t('العرض والطول منفصلان');
  $: alarm = !!sel && (sel.missing || wideOne === sel || !(n(sel.w) > 0 && n(sel.h) > 0) || (sel.dpi > 0 && sel.dpi < 150)) && !sel.reading;
  $: checks = sel ? [[!!res, _t('يناسب عرض الفيلم')], ...(sel.dpi ? [[sel.dpi >= 150, _t`الدقة ${num(sel.dpi)} dpi`]] : []), [true, _t('يُطبع كما هو، بلا مصمم')]] : [];

  // --- Livraison, récompense, total
  let mode = 'pickup', name = $me?.full_name || '', phone = $me?.phone || '', wilaya = null, commune = null, address = $me?.address || '', dz = null, coupon = '', wallet = [], rewardsOn = false, groupRewards = false;
  $: communes = dz && wilaya ? dz.communes.filter(c => c.w === wilaya.c && (mode !== 'stopdesk' || !dz.live || c.desk)) : [];
  $: if (commune && wilaya && dz && !communes.includes(commune)) commune = null;
  $: cFee = commune ? (mode === 'stopdesk' ? commune.deskFee : commune.homeFee) : null;
  $: fee = mode === 'pickup' ? 0 : cFee != null ? cFee : wilaya ? (mode === 'stopdesk' ? wilaya.desk : wilaya.home) || null : null;
  $: courier = !!dz?.courierPays && mode !== 'pickup';
  $: freeMin = +($settings?.free_ship_min || 0); $: freeShip = mode !== 'pickup' && freeMin > 0 && !!Q && Q.amount > freeMin;
  $: addFee = courier || freeShip ? 0 : fee || 0;
  $: basketTotal = basket.reduce((s, l) => s + l.amount, 0);
  $: total = (Q?.amount || 0) + basketTotal + cutFee;
  const base = (c, lines, id, now) => { const ok = c.services || []; return lines.reduce((s, l) => s + (ok.includes(l.service) ? +l.amount : 0), 0) + (ok.includes(id) ? now : 0); };
  $: eligible = !rewardsOn || (basket.length && !groupRewards) ? [] : wallet.filter(c => { const b = base(c, basket, svc.id, (Q?.amount || 0) + cutFee); return c.status === 'available' && c.opened_at && (!c.expires_at || Date.parse(c.expires_at) > Date.now()) && b > 0 && b >= +(c.minimum_use || 0); });
  $: gift = eligible.find(c => c.id === coupon);
  $: giftBase = gift ? base(gift, basket, svc.id, (Q?.amount || 0) + cutFee) : 0;
  $: discount = gift ? Math.min(giftBase, Math.round(giftBase * +gift.discount_pct) / 100, gift.discount_cap == null ? giftBase : +gift.discount_cap) : 0;
  $: lacks = [!name.trim() && _t('الاسم'), phone.replace(/\D/g, '').length < 9 && _t('رقم الهاتف'), mode !== 'pickup' && !wilaya && _t('الولاية'), mode !== 'pickup' && !commune && _t('البلدية'), mode === 'home' && !address.trim() && _t('العنوان')].filter(Boolean);
  $: MODES = [['pickup', _t('من الورشة'), $settings?.workshop_address || '', _t('مجاناً')], ['home', _t('إلى المنزل'), _t('يصل إلى بابك'), priceOf('home', wilaya, commune, dz)], ['stopdesk', _t('مكتب التوصيل'), dz?.live && wilaya && !wilaya.hasDesk ? _t('لا يوجد مكتب في ولايتك') : _t('تستلمها من مكتب ولايتك'), priceOf('stopdesk', wilaya, commune, dz)]];
  function priceOf(md, w, c, z) { if (!w) return ''; const own = c ? (md === 'stopdesk' ? c.deskFee : c.homeFee) : null, v = own ?? (md === 'stopdesk' ? w.desk : w.home); return v ? (z?.courierPays && !c ? _t('من ') : '') + da(v) : ''; }

  // --- Plusieurs services dans la même commande (retrait à l'atelier seulement)
  const pack = l => l.map(it => ({ file: it.file, w: n(it.w), h: n(it.h), q: Math.round(n(it.q)) }));
  const line = () => ({ service: svc.id, serviceName: shortName(svc), kind, lengthCm: res.length, amount: Q.amount, wish: wishNote(kind, images), images: pack(images), rows: images });
  $: another = !hasOpts(svc) && !started ? list.find(v => v.id !== svc.id && !basket.some(l => l.service === v.id) && !hasOpts(v)) : null;
  function addService() { if (!Q || hint || sending || !another) return; const nx = another; basket = [...basket, line()]; images = []; cur = 0; service.set(nx.id); kind = 'design'; mode = 'pickup'; sheet = ''; tried = false; x = 0; }

  // --- Envoi (le même numéro de demande reprend un envoi coupé, jamais deux commandes)
  const signature = () => JSON.stringify([kind, svc.id, mode, res?.length, name.trim(), phone.trim(), fullNote, mode === 'pickup' ? 0 : [wilaya?.fr, commune?.fr, address.trim()], basket.map(l => [l.service, l.kind, l.lengthCm, l.images.map(i => [i.file.name, i.file.size, i.w, i.h, i.q])]), images.map(i => [i.name, i.size, i.w, i.h, i.q])]);
  function openPay() { tried = true; if (hint) return; err = ''; sheet = 'pay'; }
  async function send() {
    if (sending || sent || hint || !Q) return; if (lacks.length) { err = _t('ناقص: ') + lacks.join(_t('، ')); return; }
    sending = true; err = ''; pct = 0; const sig = signature();
    if (request && sig !== sentAs) { if (started && !basket.length) rpc('dtf_client_cancel_new', { p_order: started, p_reason: 'غيّر الزبون الطلبية قبل اكتمال الإرسال' }).catch(() => {}); request = null; started = null; }
    request ||= crypto.randomUUID(); sentAs = sig; sheet = ''; keep(true);
    try {
      let id;
      if (basket.length) {
        const g = await createGroup({ request, lines: [...basket, line()], name: name.trim(), phone: phone.trim(), note: fullNote, rewardCoupon: gift?.id || null }, (i, c, d, t, f, b, all) => { pct = all ? b / all : 0; partText = _t`${num(i)} من ${num(c)}`; });
        id = g.orders[0].id;
      } else {
        const o = await createOrder({ request, lengthCm: res.length, mode, ship: mode === 'pickup' ? { name: name.trim(), phone: phone.trim() } : { name: name.trim(), phone: phone.trim(), wilaya: wilaya?.fr, commune: commune?.fr, address: address.trim() || null },
          note: fullNote, kind, service: svc.id, rewardCoupon: gift?.id || null, options: hasOpts(svc) ? { material: optMat, color: optMat !== 'clear' ? optCol : null, cut: optCut } : null, images: pack(images), onStarted: v => { started = v; keep(true); } },
          (d, t, f = d / t) => { pct = f; partText = t > 1 ? _t`${num(d)} من ${num(t)}` : ''; });
        id = o.id;
      }
      sent = true; pct = 1; out = true; x = 0; dropDraft(uid); confetti(); navigator.vibrate?.([20, 40, 20]);
      await Promise.all([loadSections(['orders'], { event: true }).catch(() => {}), new Promise(r => setTimeout(r, 950))]);
      location.hash = '#/order/' + id;
    } catch (e) { err = errMsg(e); sheet = 'pay'; }
    finally { sending = false; partText = ''; }
  }

  // --- Commande gardée
  let keepT;
  const row = ({ file, url, ...r }) => r;
  function keep(now = false) {
    if (opening || sent) return; clearTimeout(keepT);
    if (!images.length && !basket.length) { if (had) { had = false; dropDraft(uid); } return; }
    keepT = setTimeout(() => {
      had = true; const all = [...images, ...basket.flatMap(l => l.rows)];
      saveDraft(uid, { v: 1, at: Date.now(), kind, service: svc.id, images: images.map(row), basket: basket.map(l => ({ ...l, images: undefined, rows: l.rows.map(row) })), cur, note, optMat, optCol, optCut, mode, name, phone, wilaya: wilaya?.fr || null, commune: commune?.fr || null, address, request, sentAs, started, count: all.length, total: total || 0 }, all.filter(i => i.file).map(i => ({ id: i.id, file: i.file })));
    }, now ? 0 : 700);
  }
  let had = false;
  $: images, basket, kind, svc.id, note, optMat, optCol, optCut, mode, name, phone, wilaya, commune, address, total, keep();
  async function restore() {
    const { meta: d, files } = await readDraft(uid); if (!d || d.v !== 1) return false;
    const back = r => { const f = files.get(r.id), it = { ...r, reading: false, file: f || null, url: null, missing: !f }; return it; };
    service.set(d.service); lastSvc = d.service; kind = d.kind; note = d.note || ''; optMat = d.optMat; optCol = d.optCol; optCut = d.optCut; mode = d.mode || 'pickup'; name = d.name || name; phone = d.phone || phone; address = d.address || address;
    request = d.request; sentAs = d.sentAs; started = d.started || null; place0 = [d.wilaya, d.commune]; had = true;
    const lines = (d.basket || []).map(l => { const rows = l.rows.map(back); return { ...l, rows, images: pack(rows) }; });
    const lost = lines.filter(l => l.rows.some(r => r.missing)); basket = lines.filter(l => !lost.includes(l));
    if (lost.length) toast(_t`ملفات ${lost.map(l => l.serviceName).join(_t('، '))} لم تعد محفوظة، أضف هذه الخدمة من جديد`, true);
    images = d.images.map(back); cur = Math.min(d.cur || 0, Math.max(0, images.length - 1)); images.filter(i => i.file).forEach(preview); return true;
  }
  async function reorder(orderId) {
    try {
      const prev = $orders.find(o => o.id === orderId); if (prev?.service_id) service.set(prev.service_id); if (prev?.kind) kind = prev.kind === 'ready' ? 'ready' : 'design';
      const imgs = await q(sb.from('dtf_order_images').select('*').eq('order_id', orderId));
      if (imgs.some(im => im.storage === 'r2')) { err = _t('الملفات الأصلية لهذه الطلبية لم تعد في السيرفر. أضفها من جهازك من جديد.'); return; }
      for (const im of imgs) { const { data, error } = await sb.storage.from(BUCKET).download(im.storage_path); if (error) throw error; await add(new File([data], im.file_name || im.storage_path.split('/').pop().replace(/^\d+_/, ''), { type: data.type || 'application/octet-stream' }), +im.width_cm, +im.height_cm, im.quantity); }
    } catch (e) { err = errMsg(e); }
  }
  let place0 = [$me?.wilaya, $me?.commune], alive = true;
  onMount(() => {
    void loadColors();
    const un = rewardTick.subscribe(() => readRewards().then(r => { if (!alive) return; rewardsOn = r?.enabled === true && r?.financial_ready === true; groupRewards = r?.group_ready === true; wallet = rewardsOn ? r.coupons || [] : []; }).catch(() => {}));
    (async () => {
      const files = $incoming, again = /^[0-9a-f-]{32,}$/i.test(param);
      if (files) { kind = files.kind || kind; incoming.set(null); } else if (!again) await restore();
      opening = false; if (files) pick(files.files); if (again) await reorder(param);
      const ship = await loadShip(); if (!alive) return; const at = findPlace(ship, ...place0); dz = ship; wilaya = at.wilaya; await tick(); commune = at.commune;
    })();
    return () => { alive = false; un(); };
  });
  const later = incoming.subscribe(v => { if (v && !opening) { incoming.set(null); if (!images.length && v.kind) kind = v.kind; pick(v.files); } });
  onDestroy(() => { later(); clearTimeout(sweepT); if (!sent && !opening) keep(true); images.forEach(i => i.url && URL.revokeObjectURL(i.url)); });
  const guard = e => { if (sending) { e.preventDefault(); e.returnValue = ''; } };
  const all = e => { const t = e.currentTarget; setTimeout(() => t.select?.(), 0); };
</script>
<svelte:window on:beforeunload={guard} />

{#if $view.wide}
  <div class="stage" dir="ltr" style="transform:scale({$view.c})">
    {#if left0 < 0}<img class="cov mir" src={BENCH[scene]} alt="" draggable="false" />{/if}<img class="cov" src={BENCH[scene]} alt="" draggable="false" />
    <!-- svelte-ignore a11y-no-static-element-interactions -->
    <div class="bench" style="cursor:{maxX ? 'grab' : 'default'}" on:pointerdown={filmA} on:pointermove={filmM} on:pointerup={filmB} on:pointerleave={filmB} on:wheel|passive={filmW}>
      <div class="run" style="transform:translateX({out ? -1850 : x}px);transition:transform {out ? '1s cubic-bezier(.6,0,.9,.5)' : fx == null ? '.5s cubic-bezier(.2,1,.3,1)' : '0s'}">
        {#each marks as z (z.t)}<span class="mark" aria-hidden="true" style="left:{z.p}px">{z.t}<i></i></span>{/each}
        {#if len}<div class="end" aria-hidden="true" style="left:{Z - len * k}px"><b dir="auto">{m(len / 100)}</b></div>{/if}
        {#each pieces as p (p.key)}<button class="piece" class:mv={!dr} aria-label={p.it.name} style="left:{p.x}px;top:{p.y}px;width:{p.w}px;height:{p.h}px;animation-delay:{dr ? 0 : p.d}s" on:pointerdown={() => { hit = true; choose(p.i); }}>{#if p.it.url}<img src={p.it.url} alt="" draggable="false" style={p.st} />{:else}<i class="blank"><b>{p.it.ext.toUpperCase()}</b></i>{/if}</button>{/each}
        {#if box}<div class="sel" class:mv={!dr} style="left:{box.x - 6}px;top:{box.y - 6}px;width:{box.w + 12}px;height:{box.h + 12}px">
          {#each CORNERS as c}<span aria-hidden="true" style="left:{c[0] * 100}%;top:{c[1] * 100}%;cursor:{c[4]}" on:pointerdown={e => grab(e, c)} on:pointermove={pull} on:pointerup={() => (dr = null)} on:pointercancel={() => (dr = null)}><i></i></span>{/each}
          <b dir="auto" style="bottom:{box.y + box.h > 420 ? 18 : -44}px">{dims(show(n(sel.w)), show(n(sel.h)))}</b></div>{/if}
      </div>
    </div>
    <div class="head" aria-hidden="true" style="transform:translateY({sweep || sending ? 0 : -150}px)"><img src={PIC.head} alt="" draggable="false" class:go2={sweep || sending} /></div>
  </div>
{:else}
  <!-- svelte-ignore a11y-no-static-element-interactions -->
  <div class="stage tall" dir="ltr" style="transform:translate(-50%, {-lift}px) scale({$view.c})" on:pointerdown={filmA} on:pointermove={filmM} on:pointerup={filmB} on:pointercancel={filmB} on:pointerleave={filmB}>
    <img class="cov" src={FLAT[scene]} alt="" draggable="false" />
    <div class="trap" style="transform:{TRAP}"><div class="run" style="transform:translateY({out ? 1300 : -x}px);transition:transform {out ? '1s cubic-bezier(.6,0,.9,.5)' : fx == null ? '.5s cubic-bezier(.2,1,.3,1)' : '0s'}">
      {#each pieces as p (p.key)}<button class="piece mv down" class:cur={p.i === cur && images.length > 1} aria-label={p.it.name} style="left:{p.x}px;top:{p.y}px;width:{p.w}px;height:{p.h}px" on:click={() => choose(p.i)}>{#if p.it.url}<img src={p.it.url} alt="" draggable="false" style={p.st} />{:else}<i class="blank"><b>{p.it.ext.toUpperCase()}</b></i>{/if}</button>{/each}
      {#if len}<div class="endv" aria-hidden="true" style="top:{len * k}px"></div>{/if}</div></div>
    <div class="trap ruler" aria-hidden="true" style="transform:{TRAP}"><div class="run" style="transform:translateY({-x}px);transition:transform {fx == null ? '.5s cubic-bezier(.2,1,.3,1)' : '0s'}">{#each marks as z (z.t)}<span style="top:{z.p}px">{z.t}</span>{/each}</div></div>
  </div>
{/if}

<div class="way0 in" class:tall={!$view.wide}>
  <button class="g dim b rd" aria-label={_t`رجوع`} on:click={() => (location.hash = '#/')}><Ic n="back" /></button>
  <div class="g dim kinds" role="group" aria-label={_t`طريقة العمل`}>{#each [['ready', _t('ملف جاهز')], ['design', _t('صور للتصميم')]] as [id, t]}<button class="b" class:on={kind === id} aria-pressed={kind === id} disabled={sending} on:click={() => setKind(id)}>{t}</button>{/each}</div>
  {#if !$view.wide}<button class="g dim b rd" aria-label={_t`أضف ملفاً`} disabled={sending} on:click={() => input.click()}><Ic n="plus" size={26} w={2.6} /></button>{/if}
</div>
{#if list.length > 1}<div class="svcs vs in" class:tall={!$view.wide} role="group" aria-label={_t`نوع الطباعة`}>{#each list as v (v.id)}<button class="b" dir="ltr" class:on={v.id === svc.id} aria-pressed={v.id === svc.id} disabled={sending || basket.some(l => l.service === v.id) || (basket.length > 0 && hasOpts(v))} on:click={() => service.set(v.id)}>{shortName(v)}</button>{/each}</div>{/if}
<input bind:this={input} type="file" multiple hidden accept={READY_ACCEPT} on:change={e => { pick(e.currentTarget.files); e.currentTarget.value = ''; }} />

{#if !images.length && !opening}
  <div class="empty0 in" class:tall={!$view.wide}><button class="b {kind === 'ready' ? 'go' : 'sun'}" on:click={() => input.click()}><Ic n="plus" size={28} w={2.8} />{kind === 'ready' ? _t('اختر ملفك الجاهز') : _t('اختر صورك')}</button><p>{$view.wide ? _t('أو أفلتها هنا على الفيلم') : ''}</p><small dir="ltr">PNG · JPG · PDF · AI · PSD · TIFF · WEBP</small></div>
{/if}

{#if hasOpts(svc) && images.length}
  <div class="g dim opts in" class:tall={!$view.wide}>
    {#if svc.has_material}{#each MAT as [id, t]}<button class="b tag" class:on={optMat === id} aria-pressed={optMat === id} on:click={() => (optMat = id)}>{t}</button>{/each}
      {#if optMat && optMat !== 'clear'}<i class="sep"></i>{#each $optionColors as c (c.id)}<button class="b col" class:on={optCol === c.name} aria-pressed={optCol === c.name} aria-label={c.name} title={c.name} style="background:{c.hex}" on:click={() => (optCol = c.name)}></button>{:else}<span>{_t`لا توجد ألوان متوفرة الآن`}</span>{/each}{/if}{/if}
    {#if svc.cut_mode && svc.cut_mode !== 'none'}<button class="b tag" class:on={optCut} aria-pressed={optCut} disabled={!cutAllowed} title={cutAllowed ? '' : _t('للطلبية ذات الملف الواحد فقط')} on:click={() => (optCut = !optCut)}><Ic n="cut" size={18} />&nbsp;{_t`مع القصّ`}{svc.cut_mode === 'paid' ? ' + ' + da(+svc.cut_fee || 0) : _t('، مجاناً')}</button>{/if}
  </div>
{/if}

{#if (tried && hint) || (err && !sheet)}<p class="g dim warn in" class:tall={!$view.wide} role="alert"><Ic n="warn" size={22} />{err || hint}{#if err}<button class="b" aria-label={_t`إغلاق`} on:click={() => (err = '')}><Ic n="x" size={18} /></button>{/if}</p>{/if}

{#if sending || sent}
  <div class="g dock up rise" class:tall={!$view.wide} role="status"><b class="big" dir="ltr">{Math.floor(pct * 100)}%</b><div><h1>{sent ? _t('وصلت طلبيتك إلى الورشة') : _t('نرفع ملفاتك إلى الورشة')}</h1><i><s style="width:{Math.max(3, pct * 100)}%"></s></i><p><span>{sent ? '' : _t('لا تغلق الصفحة')}</span><span>{partText}</span></p></div></div>
{:else if sel}
  <div class="g dock rise" class:tall={!$view.wide}>
    <div class="files">
      <div class="row1 vs">{#each images as f, i (f.id)}<button class="th b" class:on={f === sel} aria-label={f.name} aria-pressed={f === sel} on:click={() => choose(i)}>{#if f.url}<img src={f.url} alt="" draggable="false" />{:else}<b>{f.ext.slice(0, 4).toUpperCase()}</b>{/if}</button>{/each}
        {#if $view.wide}<button class="b plus" aria-label={_t`أضف ملفاً`} on:click={() => input.click()}><Ic n="plus" size={26} w={2.6} /></button>{/if}</div>
      <div class="nm"><div><b dir="ltr">{sel.name}</b><span role="status" class:amber={alarm}>{status}</span></div><button class="b bin" aria-label={_t`احذف ${sel.name}`} on:click={() => remove(sel)}><Ic n="bin" size={22} w={2.1} /></button></div>
    </div>
    <div class="dims">
      <div class="wh"><label><span>{_t`العرض، سم`}</span><input class="raw" dir="ltr" inputmode="decimal" disabled={sel.fixed || sel.reading} value={tw ?? sel.w} on:input={e => setW(e.currentTarget.value)} on:focus={all} on:blur={clean} /></label>
        <button class="b lk" class:on={sel.lock} aria-label={_t`ربط العرض بالطول`} aria-pressed={sel.lock} disabled={sel.fixed || sel.reading} on:click={link}><Ic n={sel.lock ? 'link' : 'unlink'} /></button>
        <label><span>{_t`الطول، سم`}</span><input class="raw" dir="ltr" inputmode="decimal" disabled={sel.fixed || sel.reading} value={th ?? sel.h} on:input={e => setH(e.currentTarget.value)} on:focus={all} on:blur={clean} /></label></div>
      <div class="qt"><span>{_t`عدد النسخ`}</span><div><button class="b" aria-label={_t`زد نسخة`} on:click={() => step(1)}>+</button><input class="raw" dir="ltr" aria-label={_t`عدد النسخ`} inputmode="numeric" value={tq ?? sel.q} on:input={e => setQ(e.currentTarget.value)} on:focus={all} on:blur={clean} /><button class="b" aria-label={_t`انقص نسخة`} on:click={() => step(-1)}>−</button></div></div>
    </div>
    {#if kind === 'design'}
      {#if $view.wide}<div class="wishes"><b>{_t`ماذا يفعل المصمم؟`}</b><div>{#each WISHES as t, i}<button class="b" class:on={sel.wishes.includes(i)} aria-pressed={sel.wishes.includes(i)} on:click={() => wish(i)}>{t}</button>{/each}</div><input class="fld" aria-label={_t`اكتب للمصمم`} placeholder={_t`اكتب له ما تريد`} maxlength="300" bind:value={sel.wish} on:input={() => (images = images)} /></div>
      {:else}<button class="b wsum" on:click={() => (sheet = 'wish')}><Ic n="pen" size={20} /><span>{wishOf(sel) ? _t`للمصمم: ${wishOf(sel)}` : _t('ماذا يفعل المصمم؟')}</span></button>{/if}
    {:else if $view.wide}<div class="checks">{#each checks as [ok, t]}<span><i class:no={!ok}><Ic n={ok ? 'check' : 'warn'} size={19} w={3} /></i>{t}</span>{/each}</div>{/if}
    <div class="pay"><div><b>{wideOne && !basket.length ? '' : da(total)}</b><span>{len ? m(Q ? Q.meters : len / 100) : ''}{basket.length ? _t` + ${num(basket.length)} خدمات` : ''}</span></div><button class="b go" on:click={openPay}>{kind === 'ready' ? _t('أرسل إلى الآلة') : _t('أرسل للمصمم')}</button></div>
  </div>
{/if}

{#if sheet === 'wish' && sel}
  <Sheet title={_t`ماذا يفعل المصمم؟`} on:close={() => (sheet = '')}><p class="sub"><bdi>{sel.name}</bdi></p><div class="wl">{#each WISHES as t, i}<button class="b" class:on={sel.wishes.includes(i)} aria-pressed={sel.wishes.includes(i)} on:click={() => wish(i)}>{t}</button>{/each}</div><textarea class="fld" rows="3" maxlength="300" aria-label={_t`اكتب للمصمم`} placeholder={_t`اكتب له ما تريد`} bind:value={sel.wish} on:input={() => (images = images)}></textarea><button class="b go okb" on:click={() => (sheet = '')}>{_t`تم`}</button></Sheet>
{/if}

{#if sheet === 'pay' && Q}
  <Sheet title={_t`كيف تستلمها؟`} on:close={() => (sheet = '')}>
    <div class="vs body">
      <div class="modes">{#each MODES as [id, t, p, v]}<button class="b" class:on={mode === id} aria-pressed={mode === id} disabled={(basket.length > 0 && id !== 'pickup') || (id === 'stopdesk' && dz?.live && wilaya && !wilaya.hasDesk)} on:click={() => (mode = id)}><span><b>{t}</b><small>{p}</small></span><em>{v}</em></button>{/each}</div>
      <div class="two"><input class="fld" aria-label={_t`الاسم`} placeholder={_t`الاسم`} autocomplete="name" bind:value={name} /><input class="fld" dir="ltr" aria-label={_t`رقم الهاتف`} placeholder={_t`رقم الهاتف`} inputmode="tel" autocomplete="tel" bind:value={phone} /></div>
      {#if mode !== 'pickup' && dz}<div class="two pk0"><Picker placeholder={_t`الولاية`} items={dz.wilayas} bind:value={wilaya} /><Picker placeholder={mode === 'stopdesk' ? _t('مكتب الاستلام (البلدية)') : _t('البلدية')} items={communes} bind:value={commune} disabled={!wilaya} hint={mode === 'stopdesk' ? _t('تظهر فقط البلديات التي فيها مكتب لشركة التوصيل') : ''} /></div>
        {#if mode === 'home'}<input class="fld" aria-label={_t`العنوان الكامل`} placeholder={_t`العنوان الكامل`} autocomplete="street-address" bind:value={address} />{/if}{/if}
      {#if eligible.length}<div class="gifts" role="group" aria-label={_t`استعمل مكافأة`}>{#each eligible as c (c.id)}<button class="b" class:on={coupon === c.id} aria-pressed={coupon === c.id} on:click={() => (coupon = coupon === c.id ? '' : c.id)}><b dir="ltr">−{num(+c.discount_pct)}%</b><span>{coupon === c.id ? _t`خصم ${da(discount)}` : _t('استعمل مكافأتك')}</span></button>{/each}</div>
      {:else if wallet.some(c => c.status === 'available' && !c.opened_at)}<a class="gl" href="#/rewards">{_t`افتح صندوق المكافأة قبل استعمال القسيمة.`}</a>{/if}
      <textarea class="fld" rows="2" maxlength="600" aria-label={_t`ملاحظة للورشة`} placeholder={_t`ملاحظة للورشة، إن احتجت`} bind:value={note}></textarea>
      {#each basket as l, i}<p class="ln"><span>{chain(l.serviceName, m(l.lengthCm / 100))}</span><b>{da(l.amount)}</b><button class="b" aria-label={_t`احذف ${l.serviceName}`} disabled={!!started} on:click={() => (basket = basket.filter((_, z) => z !== i))}><Ic n="x" size={18} /></button></p>{/each}
      {#if another}<button class="b plus2" on:click={addService}><Ic n="plus" size={20} w={2.6} />{_t`أضف خدمة أخرى لنفس الطلبية`}</button>{/if}
      {#if $settings?.is_open === false}<p class="shut">{_t`الورشة مغلقة الآن، ستُعالَج طلبيتك عند الفتح`}</p>{/if}
    </div>
    <div class="foot">
      <p><span>{chain(shortName(svc), m(Q.meters), _t`${num(copies)} نسخة`)}</span><span>{mode === 'pickup' ? '' : freeShip ? _t('التوصيل مجاني') : fee ? (courier ? _t`+ ${da(fee)} للموزّع` : _t`+ ${da(fee)} توصيل`) : _t('سعر التوصيل لاحقاً')}</span></p>
      {#if cutFee}<p><span>{_t`القصّ`}</span><span>{da(cutFee)}</span></p>{/if}
      {#if mode !== 'pickup' && !freeShip && freeMin > 0}<p class="free"><span>{_t`التوصيل مجاني للطلبيات التي تتجاوز ${da(freeMin)}`}</span></p>{/if}
      <div class="sum"><span>{courier && !freeShip ? _t('مبلغ الطلبية') : _t('المجموع')}</span><b>{da(total - discount + addFee)}</b></div>
      {#if err}<p class="bad" role="alert">{err}</p>{:else if tried && lacks.length}<p class="bad">{_t('ناقص: ') + lacks.join(_t('، '))}</p>{/if}
      <button class="b go" on:click={send}>{started || (err && request) ? _t('أكمل الإرسال') : _t('تأكيد الإرسال')}</button>
    </div>
  </Sheet>
{/if}

<style>
  .stage { position: absolute; top: 0; right: 0; width: 1760px; height: 900px; transform-origin: 100% 0; transition: transform .4s; }
  .stage.tall { left: 50%; right: auto; width: 390px; height: 844px; transform-origin: 50% 0; touch-action: none; overflow: hidden; }
  .mir { left: -1760px; transform: scaleX(-1); }
  .bench { position: absolute; left: -1700px; top: 138px; width: 3180px; height: 504px; overflow: hidden; touch-action: none; } .run { position: absolute; inset: 0; } .bench .run { left: 1700px; }
  .mark { position: absolute; top: 4px; width: 60px; margin-left: -30px; text-align: center; font: 600 14px/16px var(--font); color: #E4F1E8; } .mark i { position: absolute; left: 29px; top: 18px; width: 2px; height: 9px; background: #E4F1E8; }
  .end { position: absolute; top: 32px; height: 440px; border-left: 4px dashed #FFC93C; transition: left .55s cubic-bezier(.2,1.25,.3,1); } .end b { position: absolute; right: 12px; bottom: 12px; padding: 4px 14px; border-radius: 18px; background: #FFC93C; color: #2B1D00; font-size: 16px; line-height: 1.6; white-space: nowrap; }
  .piece { position: absolute; cursor: pointer; animation: lFall .7s cubic-bezier(.3,1.15,.4,1) backwards; } .piece.down { animation-name: lDrop; } .piece.mv, .sel.mv { transition: left .55s cubic-bezier(.2,1.2,.3,1), top .55s cubic-bezier(.2,1.2,.3,1), width .35s, height .35s; }
  .piece img { filter: drop-shadow(0 3px 3px rgba(0,0,0,.45)); } .piece.cur { outline: 5px solid #5CF07C; outline-offset: 5px; border-radius: 6px; }
  .blank { position: absolute; inset: 0; display: grid; place-items: center; border-radius: 10px; background: linear-gradient(140deg, #0F5A2A, #0A3A1C); box-shadow: inset 0 0 0 2px rgba(255,255,255,.5); } .blank b { font-size: 22px; font-style: normal; }
  .sel { position: absolute; border: 2.5px solid #0B7F17; border-radius: 8px; box-shadow: 0 0 0 2px rgba(255,255,255,.85), 0 0 26px rgba(92,240,124,.75); pointer-events: none; } .sel span { position: absolute; width: 40px; height: 40px; margin: -20px; display: grid; place-items: center; pointer-events: auto; touch-action: none; } .sel span i { width: 18px; height: 18px; border-radius: 9px; background: #fff; border: 4px solid #0B7F17; box-shadow: 0 3px 8px rgba(0,0,0,.4); } .sel > b { position: absolute; left: 50%; transform: translateX(-50%); padding: 3px 14px; border-radius: 17px; background: #fff; color: #04331A; font-size: 16px; white-space: nowrap; box-shadow: 0 6px 16px rgba(0,0,0,.35); }
  .head { position: absolute; left: 1470px; top: 310px; width: 140px; height: 160px; pointer-events: none; transition: transform .5s cubic-bezier(.4,0,.2,1); } .head img { display: block; width: 140px; height: 160px; filter: drop-shadow(-8px 14px 12px rgba(0,0,0,.55)); } .go2 { animation: lHead .7s cubic-bezier(.45,0,.55,1) infinite alternate; }
  .trap { position: absolute; top: 0; left: 0; width: 580px; height: 841px; transform-origin: 0 0; overflow: hidden; } .ruler { overflow: visible; clip-path: inset(0 0 0 -40px); pointer-events: none; } .ruler span { position: absolute; left: -36px; width: 34px; padding-left: 2px; border-top: 3px solid; font-size: 20px; font-weight: 700; line-height: 1.3; color: #E4F1E8; } .endv { position: absolute; left: 0; right: 0; border-top: 4px dashed #FFC93C; transition: top .55s cubic-bezier(.2,1.25,.3,1); }

  .way0 { position: absolute; z-index: 20; top: 5.75rem; inset-inline-start: 1.75rem; display: flex; gap: .5rem; } .rd { display: grid; place-items: center; width: 3.125rem; height: 3.125rem; border-radius: 1.5625rem; } :global([dir=ltr]) .way0 > .rd:first-child :global(svg) { transform: scaleX(-1); }
  .kinds { display: flex; padding: .3125rem; border-radius: 1.5625rem; } .kinds button { height: 2.5rem; padding: 0 1.25rem; border-radius: 1.25rem; font-size: 1rem; font-weight: 600; white-space: nowrap; } .kinds .on { background: #fff; color: #04331A; }
  .way0.tall { top: calc(.75rem + env(safe-area-inset-top)); inset-inline: .875rem; justify-content: space-between; align-items: center; } .tall .kinds button { padding: 0 .8125rem; font-size: .9375rem; }
  .svcs { position: absolute; z-index: 20; top: 6rem; inset-inline-end: 1.75rem; display: flex; gap: .375rem; } .svcs button { flex: none; height: 2.5rem; padding: 0 1.125rem; border-radius: 1.25rem; font-size: .9375rem; font-weight: 600; background: rgba(4,24,12,.72); } .svcs .on { background: #fff; color: #04331A; } .svcs button:disabled { opacity: .5; }
  .svcs.tall { top: calc(4.625rem + env(safe-area-inset-top)); inset-inline: 0; padding: 0 .875rem; overflow: auto hidden; } .svcs.tall button { height: 2.375rem; padding: 0 1rem; font-size: .875rem; }
  .empty0 { position: absolute; z-index: 15; left: 0; right: 14%; top: 43%; transform: translateY(-50%); display: grid; justify-items: center; gap: .75rem; color: #04331A; } .empty0 button { display: flex; align-items: center; gap: .875rem; height: 5.75rem; padding: 0 2.75rem; border-radius: 2.875rem; font-size: 1.625rem; font-weight: 700; } .empty0 p { font-size: 1.1875rem; font-weight: 600; } .empty0 small { font-size: .9375rem; }
  .empty0.tall { right: 0; top: 58%; color: #D2E6D7; } .empty0.tall button { height: 4.5rem; padding: 0 2rem; font-size: 1.3125rem; }
  .opts { position: absolute; z-index: 18; inset-inline-start: 1.75rem; bottom: 16.5rem; display: flex; align-items: center; gap: .5rem; padding: .5rem; border-radius: 2rem; } .opts .tag:disabled { opacity: .5; } .sep { width: 1px; height: 1.875rem; background: rgba(255,255,255,.3); } .col { width: 2.5rem; height: 2.5rem; border-radius: 1.25rem; box-shadow: inset 0 0 0 2px rgba(255,255,255,.45); } .col.on { box-shadow: 0 0 0 4px #5CF07C; }
  .opts.tall { inset-inline: .875rem; bottom: calc(24.25rem + env(safe-area-inset-bottom)); flex-wrap: wrap; justify-content: center; } .opts.tall .tag { height: 2.625rem; padding: 0 1rem; font-size: .875rem; }
  .warn { position: absolute; z-index: 25; left: 50%; bottom: 16.75rem; display: flex; align-items: center; gap: .75rem; max-width: min(56.25rem, 92%); margin: 0; padding: .875rem 1.5rem; border-radius: 1.875rem; transform: translateX(-50%); color: #FFD24D; font-size: 1.0625rem; font-weight: 600; } .warn.tall { bottom: calc(24.375rem + env(safe-area-inset-bottom)); width: 92%; font-size: .9375rem; border-radius: 1.625rem; } .warn button { display: grid; place-items: center; width: 2.125rem; height: 2.125rem; color: #fff; }

  .dock { position: absolute; z-index: 10; inset-inline: 1.75rem; bottom: 1.5rem; height: 14rem; display: flex; gap: 2.5rem; padding: 1.375rem 2.25rem; border-radius: 3.5rem; }
  .files { flex: none; width: 21.0625rem; min-width: 0; } .row1 { display: flex; gap: .5rem; margin: -.3125rem; padding: .3125rem; overflow: auto hidden; } .th, .plus { flex: none; display: grid; place-items: center; width: 3.8125rem; height: 3.8125rem; padding: .375rem; border-radius: 1.25rem; background: linear-gradient(120deg, #DCE9E0, #fff 50%, #D5E4DA); color: #04331A; font-size: .9375rem; } .th.on { box-shadow: 0 0 0 4px #5CF07C; } .th img { width: 100%; height: 100%; object-fit: contain; } .plus { background: rgba(255,255,255,.15); color: #fff; }
  .nm { display: flex; align-items: center; gap: .625rem; margin-top: .875rem; } .nm > div { flex: 1; min-width: 0; } .nm b { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 1.1875rem; line-height: 1.4; text-align: start; } :global([dir=rtl]) .nm b { text-align: right; } .nm span { font-size: 1rem; color: #D2E6D7; } .nm .amber { color: #FFD24D; } .bin { flex: none; display: grid; place-items: center; width: 2.875rem; height: 2.875rem; border-radius: 1.4375rem; background: rgba(255,255,255,.12); color: #FFC4BD; }
  .dims { flex: none; width: 23.75rem; } .wh { display: flex; align-items: center; gap: .5rem; } .wh label { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; height: 5.125rem; margin: 0; padding-top: .5625rem; border-radius: 2.125rem; background: #fff; color: #04331A; box-shadow: inset 0 2px 5px rgba(4,40,18,.28); cursor: text; } .wh label span { font-size: .875rem; line-height: 1.4; } .wh input { width: 100%; height: 2.625rem; text-align: center; font-size: 1.875rem; font-weight: 700; } .wh label:focus-within { box-shadow: 0 0 0 4px #5CF07C; } .wh input:focus-visible { outline: 0; } .wh input:disabled { opacity: 1; -webkit-text-fill-color: #04331A; }
  .lk { flex: none; display: grid; place-items: center; width: 3.125rem; height: 3.125rem; border-radius: 1.5625rem; background: rgba(255,255,255,.16); } .lk.on { background: #0B7F17; }
  .qt { display: flex; align-items: center; justify-content: space-between; margin-top: 1rem; } .qt > span { padding-inline-start: .625rem; font-size: 1.125rem; font-weight: 600; } .qt > div { display: flex; align-items: center; height: 3.625rem; border-radius: 1.8125rem; background: rgba(255,255,255,.14); } .qt button { width: 3.625rem; height: 3.625rem; font-size: 1.75rem; line-height: 1; } .qt input { width: 4.125rem; height: 3.625rem; text-align: center; font-size: 1.5625rem; font-weight: 700; }
  .wishes { flex: 1; min-width: 0; } .wishes > b { display: block; font-size: 1.125rem; line-height: 1.4; } .wishes > div { display: flex; flex-wrap: wrap; gap: .4375rem; margin-top: .5rem; } .wishes button { height: 2.625rem; padding: 0 1.125rem; border-radius: 1.3125rem; background: rgba(255,255,255,.14); font-size: 1rem; font-weight: 600; } .wishes button.on, .wl button.on { background: #fff; color: #04331A; } .wishes .fld { height: 2.875rem; margin-top: .5625rem; font-size: 1rem; }
  .checks { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: center; gap: .875rem; } .checks span { display: flex; align-items: center; gap: .875rem; font-size: 1.1875rem; font-weight: 600; } .checks i { flex: none; display: grid; place-items: center; width: 2.25rem; height: 2.25rem; border-radius: 1.125rem; background: #18A92C; } .checks .no { background: #B86A00; }
  .pay { flex: none; width: 18.75rem; display: flex; flex-direction: column; justify-content: space-between; } .pay > div { display: flex; justify-content: space-between; align-items: baseline; gap: .5rem; padding: 0 .5rem; line-height: 1.25; } .pay b { font-size: 2.375rem; font-weight: 800; white-space: nowrap; } .pay span { font-size: 1.125rem; color: #D2E6D7; white-space: nowrap; } .pay .go { height: 5.125rem; border-radius: 2.5625rem; font-size: 1.375rem; font-weight: 700; }

  .dock.tall { inset-inline: .875rem; bottom: calc(.875rem + env(safe-area-inset-bottom)); height: auto; max-width: 35rem; margin-inline: auto; display: grid; gap: .625rem; padding: .875rem 1rem 1rem; border-radius: 2.5rem; } .tall .files, .tall .dims, .tall .pay { width: auto; }
  .tall .row1 { display: none; } .tall .files .row1:has(.th + .th) { display: flex; } .tall .th { width: 2.875rem; height: 2.875rem; border-radius: 1rem; } .tall .nm { margin-top: 0; } .tall .files .row1:has(.th + .th) + .nm { margin-top: .625rem; } .tall .nm b { font-size: 1.0625rem; } .tall .nm span { font-size: .875rem; }
  .tall .wh label { height: 3.875rem; padding-top: .375rem; border-radius: 1.75rem; } .tall .wh label span { font-size: .8125rem; line-height: 1.3; } .tall .wh input { height: 2.125rem; font-size: 1.4375rem; } .tall .lk { width: 2.875rem; height: 2.875rem; } .tall .qt { margin-top: .625rem; } .tall .qt > span { font-size: 1rem; } .tall .qt > div { height: 3rem; } .tall .qt button { width: 3.25rem; height: 3rem; font-size: 1.5625rem; } .tall .qt input { height: 3rem; font-size: 1.3125rem; }
  .wsum { display: flex; align-items: center; gap: .625rem; height: 2.875rem; padding: 0 1.125rem; border-radius: 1.4375rem; background: #fff; color: #04331A; font-size: .9375rem; font-weight: 700; } .wsum span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .tall .pay { flex-direction: row; align-items: center; gap: .75rem; } .tall .pay > div { flex-direction: column; gap: 0; padding: 0 .375rem; } .tall .pay b { font-size: 1.5625rem; } .tall .pay span { font-size: .875rem; } .tall .pay .go { flex: 1; height: 3.875rem; border-radius: 1.9375rem; font-size: 1.125rem; }
  .up { align-items: center; gap: 3.5rem; } .up .big { font-size: 6rem; font-weight: 800; line-height: 1; letter-spacing: -.03em; min-width: 16.25rem; text-align: center; } .up > div { flex: 1; } .up h1 { font-size: 1.875rem; font-weight: 700; color: #8CFFA6; } .up i { display: block; height: 2rem; margin-top: .875rem; padding: .25rem; border-radius: 1rem; background: rgba(255,255,255,.16); box-shadow: inset 0 2px 6px rgba(0,0,0,.5); } .up s { display: block; height: 100%; border-radius: .75rem; background: #18A92C; box-shadow: inset 0 6px 7px -3px rgba(255,255,255,.8); transition: width .4s; } .up p { display: flex; justify-content: space-between; margin: .5rem .375rem 0; font-size: 1.0625rem; color: #D2E6D7; }
  .up.tall { justify-items: center; padding: 1.5rem; } .up.tall .big { font-size: 4rem; } .up.tall > div { width: 100%; } .up.tall h1 { font-size: 1.25rem; text-align: center; }

  .sub { margin: -.625rem 0 1rem; color: #D2E6D7; } .wl { display: flex; flex-wrap: wrap; gap: .5rem; margin-bottom: .875rem; } .wl button { height: 3.125rem; padding: 0 1.25rem; border-radius: 1.5625rem; background: rgba(255,255,255,.14); font-size: 1rem; font-weight: 600; } .okb { height: 3.875rem; margin-top: 1rem; border-radius: 1.9375rem; font-size: 1.1875rem; font-weight: 700; }
  .body { flex: 1; min-height: 0; margin: 0 -.5rem; padding: .25rem .5rem; } .modes { display: grid; gap: .625rem; margin-bottom: .875rem; } .modes button { display: flex; align-items: center; justify-content: space-between; gap: .75rem; min-height: 4.625rem; padding: .5rem 1.75rem; border-radius: 2.3125rem; background: rgba(255,255,255,.12); text-align: start; } .modes .on { background: #fff; color: #04331A; } .modes button:disabled { opacity: .5; } .modes b { display: block; font-size: 1.3125rem; line-height: 1.4; } .modes small { display: block; font-size: .875rem; line-height: 1.4; } .modes em { flex: none; font-style: normal; font-size: 1.125rem; font-weight: 700; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: .625rem; margin-bottom: .625rem; } .two > :global(*) { min-width: 0; } .two :global(.field .tg) { display: none; } .body .fld { margin-bottom: .625rem; } .two .fld { margin: 0; } :global([dir=rtl]) .two .fld[dir=ltr] { text-align: right; }
  .gifts { display: grid; gap: .5rem; margin-bottom: .625rem; } .gifts button { display: flex; align-items: center; gap: .875rem; height: 3.75rem; padding: 0 1.5rem; border-radius: 1.875rem; background: rgba(255,201,60,.18); color: #FFD24D; font-size: 1.0625rem; font-weight: 600; } .gifts b { font-size: 1.5rem; } .gifts .on { background: #FFC93C; color: #2B1D00; } .gl { display: block; margin: .25rem .5rem .75rem; font-size: .9375rem; color: #FFD24D; }
  .ln { display: flex; align-items: center; gap: .75rem; margin: 0 0 .5rem; padding: 0 .5rem; font-size: 1.0625rem; } .ln span { flex: 1; } .ln button { display: grid; place-items: center; width: 2.25rem; height: 2.25rem; border-radius: 1.125rem; background: rgba(255,255,255,.12); } .plus2 { display: flex; align-items: center; justify-content: center; gap: .625rem; width: 100%; height: 3.375rem; border-radius: 1.6875rem; background: rgba(255,255,255,.1); font-size: 1rem; font-weight: 600; } .shut { margin: .75rem .5rem 0; font-size: .9375rem; color: #FFD24D; }
  .foot { padding-top: .75rem; } .foot p { display: flex; justify-content: space-between; gap: .75rem; margin: 0; padding: 0 .5rem; font-size: 1.0625rem; color: #D2E6D7; } .foot .free { font-size: .875rem; color: #8CFFA6; } .foot .bad { margin-bottom: .625rem; color: #FFC4BD; font-weight: 600; } .sum { display: flex; justify-content: space-between; align-items: baseline; margin: 0 0 .625rem; padding: 0 .5rem; font-size: 1.3125rem; font-weight: 600; } .sum b { font-size: 2.375rem; line-height: 1.35; font-weight: 800; } .foot .go { width: 100%; height: 4.625rem; border-radius: 2.3125rem; font-size: 1.4375rem; font-weight: 700; }
  :global([data-view=tall]) .modes button { min-height: 4.125rem; padding: .5rem 1.375rem; border-radius: 2.0625rem; } :global([data-view=tall]) .modes b { font-size: 1.125rem; } :global([data-view=tall]) .sum b { font-size: 2rem; } :global([data-view=tall]) .foot .go { height: 4rem; font-size: 1.25rem; } :global([data-view=tall]) .foot p { font-size: .9375rem; }
</style>
