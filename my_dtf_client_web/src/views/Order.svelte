<script>
  // Une commande : sur le banc pendant le travail, dans sa boîte avec le code quand elle attend le client.
  import { onMount } from 'svelte';
  import QRCode from 'qrcode';
  import { shortName, filmWidth } from '../lib/serviceName.js';
  import { t as _t } from '../lib/i18n.js';
  import { sb, q, rpc, errMsg } from '../lib/sb.js';
  import { settings, services, orders, liveTick, toast } from '../lib/store.js';
  import { detailsTick, detailsChanged, readDetail } from '../lib/catalogSync.js';
  import { signedUrls, loadSections } from '../lib/api.js';
  import { nestBest } from '../lib/nestBest.js';
  import { da, m, num, chain, dt, date, time, MODE } from '../lib/fmt.js';
  import { stateOf, dueOf, DONE } from '../lib/state.js';
  import { view, quad } from '../lib/view.js';
  import { BENCH, FLAT, PIC, sceneOf } from '../lib/scene.js';
  import { confetti } from '../lib/motion.js';
  import { liquidConfirm } from '../lib/liquidAsk.js';
  import Sheet from '../components/Sheet.svelte';
  import Cut from '../components/Cut.svelte';
  import Ic from '../components/Ic.svelte';
  import OrderDesigns from '../components/OrderDesigns.svelte';
  import OrderRecovery from '../components/OrderRecovery.svelte';
  export let param;
  let o = null, ev = [], imgs = [], urls = {}, err = '', rating = null, stars = 0, comment = '', busy = false, report = '', recovering = false, sheet = '';
  let loadSeq = 0, urlKey = '', urlAt = 0;
  async function load(id) {
    const seq = ++loadSeq; if (o?.id !== id) { o = $orders.find(x => x.id === id) || null; ev = []; imgs = []; }
    try {
      const d = await readDetail('order:' + id, async () => {
        const [row, events, images, rating] = await Promise.all([q(sb.from('dtf_orders').select('*').eq('id', id).maybeSingle()), q(sb.from('dtf_order_events').select('*').eq('order_id', id).order('created_at')), q(sb.from('dtf_order_images').select('*').eq('order_id', id)), q(sb.from('dtf_ratings').select('*').eq('order_id', id).maybeSingle()).catch(() => null)]);
        return { row, events, images, rating };
      });
      if (seq !== loadSeq || id !== param) return; o = d.row || $orders.find(x => x.id === id); if (!o) { err = _t('الطلبية غير موجودة'); return; }
      ev = d.events; imgs = d.images; rating = d.rating; if (rating && !stars) { stars = rating.stars; comment = rating.comment || ''; } err = '';
      const path = i => (i.storage !== 'r2' && (!i.thumb_path || (+i.file_size || 0) < 8e6) ? i.storage_path : i.thumb_path), key = id + ':' + imgs.map(i => i.id + path(i)).join('|');
      if (key !== urlKey || Date.now() - urlAt >= 2700000) { const got = await signedUrls(imgs.map(path)); if (seq !== loadSeq || id !== param) return; urls = Object.fromEntries(imgs.map(i => [i.id, got[path(i)] || ''])); urlKey = key; urlAt = Date.now(); }
    } catch (e) { if (seq === loadSeq) err = errMsg(e); }
  }
  $: param, $liveTick, $detailsTick, load(param);
  let ins = null, insSeq = 0;
  async function insights(id, now) { const seq = ++insSeq; try { const v = now ? await rpc('dtf_client_order_insights', { p_order: id }) : await readDetail('insights:' + id, () => rpc('dtf_client_order_insights', { p_order: id })); if (seq === insSeq && id === param) ins = v; } catch (_) {} }
  $: param, $detailsTick, $liveTick, o?.status, insights(param, o?.status === 'printing');
  onMount(() => { const t = setInterval(() => { if (!document.hidden && o?.status === 'printing') insights(param, true); }, 12000); return () => clearInterval(t); });
  let group = null, groupSeq = 0, groupQr = '';
  async function loadGroup(id) { const s = ++groupSeq; try { const g = await readDetail('group:' + id, () => rpc('dtf_group_for_order', { p_order: id })); if (s === groupSeq) group = g; } catch (_) { if (s === groupSeq) group = null; } }
  $: $liveTick, $detailsTick, loadGroup(param);
  $: if (group?.ready) QRCode.toDataURL(group.code, { margin: 1, width: 240 }).then(v => (groupQr = v)).catch(() => (groupQr = '')); else groupQr = '';
  async function cancelGroup() { if (!await liquidConfirm(_t('إلغاء مجموعة الملفات غير المرسلة؟'), { danger: true })) return; try { await rpc('dtf_group_cancel_draft', { p_group: group.id }); detailsChanged(); toast(_t('ألغيت المسودة')); } catch (e) { toast(errMsg(e), true); } }

  $: st = o ? stateOf(o) : null; $: due = o ? dueOf(o) : 0; $: ended = !!o && DONE.includes(o.status); $: dead = !!o && ['rejected', 'cancelled'].includes(o.status);
  $: products = o?.order_type === 'products' || ins?.order_type === 'products';
  $: scene = sceneOf($services.find(v => v.id === (o?.service_id || 'dtf')) || o?.service_id || 'dtf');
  $: svcName = shortName($services.find(v => v.id === (o?.service_id || 'dtf')));
  // Code de retrait : affiché quand la commande attend le client à l'atelier ou arrive avec le livreur.
  $: viaCourier = o?.status === 'shipped' && o?.carrier === 'livreur';
  $: pickup = !!o?.pickup_code && ((o.delivery_mode === 'pickup' && o.status === 'ready_pickup') || viaCourier);
  let qr = '', qrFor = '';
  $: if (pickup && qrFor !== o.pickup_code) { qrFor = o.pickup_code; QRCode.toDataURL(o.pickup_code, { margin: 1, width: 640, errorCorrectionLevel: 'M', color: { dark: '#04331A' } }).then(u => (qr = u)).catch(() => (qr = '')); }
  const showCode = c => String(c || '').replace(/^(\d{5})(\d+)$/, '$1 $2');
  let fired = '';
  $: if (o && ['printed', 'ready_pickup'].includes(o.status) && fired !== o.id + o.status) { fired = o.id + o.status; try { if (!sessionStorage.getItem('c' + fired)) { sessionStorage.setItem('c' + fired, '1'); setTimeout(() => confetti(80), 400); } } catch (_) {} }

  // --- Le film avec les vraies images
  $: W = filmWidth($services.find(v => v.id === (o?.service_id || 'dtf')), $settings?.film_width_cm); $: k = $view.wide ? 440 / W : 580 / W;
  $: lay = imgs.length ? nestBest(imgs.map(i => ({ id: i.id, width_cm: +i.width_cm, height_cm: +i.height_cm, quantity: Math.min(120, +i.quantity || 1) })), W, +$settings?.gap_cm || .3, true, $view.wide) : null;
  $: running = o?.status === 'printing' && !o.stop_requested_at;
  $: tile = lay?.length ? (lay.length + 1) * k : 0; $: from = $view.wide ? Math.min(0, 1760 - $view.w / $view.c) : 0; $: turns = running && tile ? Math.min(40, Math.ceil((1700 - from) / tile) + 1) : 1;
  $: pieces = lay?.placements ? Array.from({ length: turns }).flatMap((_, r) => lay.placements.slice(0, running ? 60 : 400).map((p, z) => {
    const w = ($view.wide ? p.h : p.w) * k, h = ($view.wide ? p.w : p.h) * k, turned = $view.wide ? !p.rot : p.rot, along = p.y * k + r * tile, im = imgs.find(i => i.id === p.id);
    return { key: r + ':' + z, src: urls[p.id], ext: (/\.([a-z0-9]+)$/i.exec(im?.file_name || '')?.[1] || '').toUpperCase(), w, h, x: $view.wide ? (running ? from + along : 1468 - along - w) : p.x * k, y: $view.wide ? p.x * k : along, st: turned ? `position:absolute;left:${(w - h) / 2}px;top:${(h - w) / 2}px;width:${h}px;height:${w}px;max-width:none;transform:rotate(90deg)` : 'display:block;width:100%;height:100%' };
  })) : [];
  $: lift = $view.wide ? 0 : Math.max(0, Math.min(844 * $view.c - $view.h, 110 * $view.c)); $: cc = Math.max($view.w / 1760, $view.h / 900);
  const TRAP = quad(580, 841, [[66.81, 275.81], [323.19, 275.81], [370, 638.19], [20, 638.19]]), LABEL = quad(200, 260, [[591.3, 463.3], [711.7, 468.3], [715.8, 624.7], [597.5, 618.7]]);

  // --- Avancement
  $: live = o?.status === 'printing' ? ins?.live : null;
  $: pct = live?.progress != null && Number.isFinite(+live.progress) ? Math.max(0, Math.min(100, +live.progress)) : null;
  $: ready = o?.kind === 'ready'; $: ship = o && o.delivery_mode !== 'pickup';
  $: STEPS = [[0, _t('أُرسلت')], ...(ready || products ? [] : [[1, _t('المصمم')]]), [2, _t('الطباعة')], [3, _t('التغليف')], [4, ship ? _t('عند التوصيل') : _t('جاهزة')], ...(ship || o?.status === 'delivered' ? [[5, _t('استلمتها')]] : [])];
  $: barW = !o ? 0 : dead ? 100 : pct != null ? pct : [8, 30, o.status === 'printing' ? 55 : 45, 80, 92, 100][Math.max(0, st.step)];
  $: big = pct != null ? Math.round(pct) + '%' : products ? '' : (+o?.billed_meters || 0).toFixed(2);
  $: left = pct != null && live.printed_m != null ? _t`طُبع ${num((+live.printed_m).toFixed(2))} من ${m(live.planned_m ?? o.billed_meters)}` : !o ? '' : o.needs_confirmation && !ended ? _t('نتصل بك لتأكيدها ثم نبدأ') : dead ? (o.cancel_reason || o.reject_reason || '') : o.status === 'new' ? _t('نراجع ملفك ثم نبدأ') : ev.length ? dt(ev[ev.length - 1].created_at) : '';
  $: right = ins?.promised_at && !ended ? _t`تجهز ${date(ins.promised_at)}، ${time(ins.promised_at)}` : pct != null && live.remaining_m != null ? _t`بقي ${m(live.remaining_m)}` : '';

  // --- Annulation : seul si rien n'a commencé, sinon demande à l'atelier
  $: canCut = !!o && !recovering && ((o.status === 'new' && (o.order_source ?? 'app') === 'app' && !group) || ['in_design', 'ready_to_print', 'printing'].includes(o.status)) && !o.stop_requested_at;
  let cutErr = '', cutDone = false, cutAsk = false;
  async function cut(e) {
    busy = true; cutErr = ''; const direct = o.status === 'new';
    try { await rpc(direct ? 'dtf_client_cancel_new' : 'dtf_client_request_stop', { p_order: o.id, p_reason: e.detail }); cutAsk = !direct; cutDone = true; if (!direct) o = { ...o, stop_requested_at: new Date().toISOString() }; detailsChanged(); loadSections(['orders'], { event: true }).catch(() => {}); }
    catch (x) { cutErr = errMsg(x); } busy = false;
  }
  $: cutText = !o ? '' : o.status === 'new' ? _t('لم يبدأ العمل عليها بعد. تُلغى الآن ولا تدفع شيئاً.') : (live?.printed_m > 0 ? _t`طُبع منها ${m(live.printed_m)}. ` : '') + _t('إن كان الخطأ منك تدفع المطبوع فقط. وإن كان منا لا تدفع شيئاً.');
  async function rate() { busy = true; try { await rpc('dtf_rate_order', { p_order: o.id, p_stars: stars, p_comment: comment }); rating = { stars, comment }; detailsChanged(); toast(_t('شكراً على تقييمك')); if (stars >= 4) confetti(60); } catch (e) { toast(errMsg(e), true); } busy = false; }
  async function sendReport() { busy = true; try { await rpc('dtf_report_issue', { p_order: o.id, p_description: report }); toast(_t('وصل بلاغك إلى الورشة')); report = ''; sheet = 'info'; } catch (e) { toast(errMsg(e), true); } busy = false; }
  const chat = () => { try { sessionStorage.setItem('chatOrder', o.id); } catch (_) {} location.hash = '#/chat'; };
  const again = () => (location.hash = '#/new/' + o.id);
  const SHIPT = { created: _t('سُجّل الطرد عند شركة التوصيل'), pending: _t('جاهز للإرسال'), picked: _t('استلمته شركة التوصيل'), transit: _t('في الطريق إليك'), hub: _t('وصل إلى مكتب ولايتك'), out: _t('خرج للتوصيل — ترقّب الاتصال'), attempt: _t('لم نتمكن من الوصول إليك — أجب على الهاتف'), hold: _t('معلّق مؤقتاً'), delivered: _t('سُلّم'), returned: _t('أُرجع إلى الورشة'), cancelled: _t('أُلغي') };
  const TXT = { new: _t('وصلت الورشة'), in_design: _t('عند المصمم'), ready_to_print: _t('تنتظر الطباعة'), printing: _t('دخلت الطباعة'), printed: _t('انتهت الطباعة'), ready_pickup: _t('جاهزة للاستلام'), shipped: _t('خرجت للتوصيل'), delivered: _t('استلمتها'), rejected: _t('مرفوضة'), cancelled: _t('أُلغيت') };
</script>

{#if !o}<div class="wait">{#if err}<p>{err}</p><a class="b go" href="#/archive">{_t`طلبياتي`}</a>{:else}<div class="spinner"></div>{/if}</div>
{:else}
  {#if pickup}
    {#if $view.wide}<div class="stage lft" dir="ltr" style="transform:scale({cc});top:{($view.h - 900 * cc) / 2}px"><img class="cov" src={PIC.parcel} alt="" draggable="false" /><div class="label" style="transform:{LABEL}" aria-hidden="true"><b>MD {o.code}</b>{#if qr}<img src={qr} alt="" />{/if}<span>{showCode(o.pickup_code)}</span></div></div>{/if}
    <section class="pick in" class:tall={!$view.wide}>
      {#if !$view.wide}<div class="pbox" aria-hidden="true"><img src={PIC.parcel} alt="" /></div>{/if}
      <h1>{viaCourier ? (o.courier_state === 'arrived' ? _t('الموزّع أمام بابك') : _t('طلبيتك مع موزّع الورشة')) : _t('طلبيتك جاهزة')}</h1><p class="s"><span dir="ltr">MD {o.code}</span>{_t('، ')}{products ? _t('منتجات') : chain(svcName, m(o.billed_meters))}</p>
      <div class="card0">{#if qr}<img src={qr} alt={_t`رمز QR للاستلام`} />{/if}<div><p>{viaCourier ? _t('أظهر هذا الكود للموزّع عند استلام طلبيتك.') : _t('أظهر هذا الكود في الورشة وخذ علبتك.')}</p><b dir="ltr">{showCode(o.pickup_code)}</b></div></div>
      <p class="d"><span>{_t`تدفع عند الاستلام`}</span><b>{da(due)}</b></p>
      <div class="a"><button class="b go" on:click={() => (sheet = 'info')}>{_t`التفاصيل`}</button><button class="b g half" on:click={chat}>{_t`راسل الورشة`}</button></div>
      {#if !viaCourier}<a class="bx" href="#/box">{_t`تستلمها من صندوق الورشة ليلاً؟ سجّل استلامك هنا`}</a>{/if}
    </section>
  {:else}
    {#if $view.wide}
      <div class="stage" dir="ltr" aria-hidden="true" style="transform:scale({$view.c})">{#if $view.w > 1760 * $view.c}<img class="cov mir" src={BENCH[scene]} alt="" draggable="false" />{/if}<img class="cov" src={BENCH[scene]} alt="" draggable="false" />
        <div class="film" style="opacity:{dead ? .22 : o.status === 'new' || st.step === 1 ? .55 : 1}"><div class="run" class:go1={running} style="--w:{-tile}px;--t:{Math.max(4, tile / 26)}s">{#each pieces as p (p.key)}<span class="pc" style="left:{p.x}px;top:{p.y}px;width:{p.w}px;height:{p.h}px">{#if p.src}<img src={p.src} alt="" draggable="false" style={p.st} />{:else}<i class="blank"><b>{p.ext}</b></i>{/if}</span>{/each}</div></div>
        <div class="head" style="transform:translateY({running ? 0 : -150}px)"><img src={PIC.head} alt="" class:go2={running} /></div></div>
    {:else}
      <div class="stage tall" dir="ltr" aria-hidden="true" style="transform:translate(-50%, {-lift}px) scale({$view.c})"><img class="cov" src={FLAT[scene]} alt="" /><div class="trap" style="transform:{TRAP};opacity:{dead ? .25 : 1}"><div class="run" class:go1v={running} style="--w:{-tile}px;--t:{Math.max(4, tile / 40)}s">{#each pieces as p (p.key)}<span class="pc" style="left:{p.x}px;top:{p.y}px;width:{p.w}px;height:{p.h}px">{#if p.src}<img src={p.src} alt="" style={p.st} />{:else}<i class="blank"><b>{p.ext}</b></i>{/if}</span>{/each}</div></div></div>
    {/if}
    {#if o.status === 'new'}<div class="rec vs" class:side={recovering}>{#key o.id}<OrderRecovery order={o} onAvailable={v => (recovering = v)} onDone={async () => { recovering = false; detailsChanged(); await load(param); toast(_t('تم إرسال نفس الطلبية بنجاح')); }} />{/key}</div>{/if}
    <div class="g dock rise" class:tall={!$view.wide}>
      <div class="n"><b dir="ltr" class:sm={pct == null}>{big}{#if pct == null && !products}<small>{_t` م`}</small>{/if}</b><h1 style="color:{st.c}">{st.t}</h1></div>
      <div class="p"><div class="tank"><i class:dead style="width:{barW}%"></i></div><p><span>{left}</span><span>{right}</span></p>
        {#if !dead}<div class="steps">{#each $view.wide ? STEPS : STEPS.slice(-5) as [i, t]}<span class:off={i > st.step}><i class:now={i === st.step && !ended} class:ok={i < st.step || ended}><Ic n={i < st.step || ended ? 'check' : i === st.step ? 'clock' : 'dot'} size={18} w={3} /></i>{t}</span>{/each}</div>{/if}</div>
      <div class="d2"><div><span>{dead && !due ? _t('لا شيء للدفع') : _t('الباقي عليك')}</span><b>{da(due)}</b></div>
        {#if ended}<button class="b go" on:click={again}>{dead ? _t('أعد الطلبية') : _t('أعد طباعتها')}</button>{:else}<button class="b go" on:click={() => (sheet = 'info')}>{_t`التفاصيل`}</button>{/if}
        <div class="two"><button class="b" on:click={chat}>{_t`راسل الورشة`}</button>{#if ended}<button class="b" on:click={() => (sheet = 'info')}>{_t`التفاصيل`}</button>{:else if o.stop_requested_at}<button class="b red" disabled>{_t`وصل الطلب`}</button>{:else if canCut}<button class="b red" on:click={() => { cutErr = ''; cutDone = false; sheet = 'cut'; }}>{o.status === 'printing' ? _t('أوقف وألغِ') : _t('ألغِ الطلبية')}</button>{/if}</div></div>
    </div>
  {/if}
  <a class="g dim b back in" class:tall={!$view.wide} href="#/archive" aria-label={_t`رجوع إلى طلبياتي`}><Ic n="back" /><span dir="ltr">MD {o.code}</span></a>

  {#if sheet === 'info'}<Sheet title="MD {o.code}" on:close={() => (sheet = '')}><div class="vs info">
    <p class="big1" style="color:{st.c}">{st.t}</p>
    {#if group}<div class="card"><h3>{_t`مجموعة ${group.code}`}</h3><p class="small">{group.state==='draft'?_t('مسودة غير مؤكدة'):group.state==='delivered'?_t('تم الاستلام'):group.state==='cancelled'?_t('ملغاة'):group.ready?_t('كل الخدمات جاهزة للاستلام من الكونتوار'):_t('قيد الإنجاز — انتظر اكتمال كل الخدمات')}</p>{#each group.orders as l}<a class="kv" href={'#/order/' + l.id}><span>{l.service_name || l.service}</span><b dir="ltr">MD {l.code}</b></a>{/each}{#if group.reward_status==='reserved'}<p class="small">{_t`🎁 خصم تقديري ${da(group.reward_estimate)} · سيُثبّت عند جاهزية كل الخدمات.`}</p>{:else if +group.reward_discount_amount>0}<p class="small green">{_t`🎁 خصم المجموعة النهائي: − ${da(group.reward_discount_amount)}`}</p>{/if}<div class="kv"><span>{_t`المجموع`}</span><b>{da(group.total)}</b></div><div class="kv"><span>{_t`الباقي عليك`}</span><b>{da(group.remaining)}</b></div>{#if groupQr}<img class="gq" src={groupQr} alt="QR {group.code}" />{/if}{#if group.state==='draft'}<button class="btn quiet block" on:click={cancelGroup}>{_t`إلغاء المسودة`}</button>{/if}</div>{/if}
    <div class="card">
      <div class="kv"><span>{_t`الخدمة`}</span><b>{svcName}</b></div>
      {#if products && ins?.items?.length}{#each ins.items as i}<div class="kv"><span>{i.product_name}، {i.variant_name}</span><b>{_t`${i.quantity} قطعة`}</b></div>{/each}{#if ins.press_total > 0}<div class="kv"><span>{_t`الضغط`}</span><b>{num(ins.press_done)} / {num(ins.press_total)}</b></div>{/if}{:else}<div class="kv"><span>{o.final_length_cm ? _t('الأمتار النهائية') : _t('الأمتار التقديرية')}</span><b>{m(o.billed_meters)}</b></div>{/if}
      {#if o.opt_label}<div class="kv"><span>{_t`الخيارات`}</span><b>{o.opt_label}</b></div>{/if}
      {#if +o.reward_discount_amount > 0}<div class="kv"><span>{_t`سعر الطباعة قبل الخصم`}</span><b>{da(o.reward_gross_amount)}</b></div><div class="kv"><span>{_t`🎁 خصم المكافأة`}</span><b class="green">− {da(o.reward_discount_amount)}</b></div>{/if}
      <div class="kv"><span>{_t`الطباعة`}</span><b>{da(o.print_amount)}</b></div>
      {#if o.delivery_mode !== 'pickup'}<div class="kv"><span>{!+o.delivery_fee && o.ship_fee != null ? _t('التوصيل (يُدفع للموزّع)') : _t('التوصيل')}</span><b>{!+o.delivery_fee && +($settings?.free_ship_min || 0) > 0 && +(o.reward_gross_amount ?? o.print_amount) > +$settings.free_ship_min ? _t('مجاني') : +o.delivery_fee ? da(o.delivery_fee) : o.ship_fee != null ? da(o.ship_fee) : _t('يُحدَّد لاحقاً')}</b></div>{/if}
      {#if +o.amount_paid}<div class="kv"><span>{_t`المدفوع`}</span><b class="green">{da(o.amount_paid)}</b></div>{/if}
      {#each ins?.payments || [] as p}<div class="kv sub"><span>{dt(p.created_at)}</span><b>{da(p.amount)}</b></div>{/each}
      {#if +o.cancel_fee > 0}<div class="kv"><span>{_t`طُبع قبل الإلغاء ${m(o.cancel_meters)}`}</span><b>{da(o.cancel_fee)}</b></div>{/if}
      <div class="kv tot"><span>{_t`الباقي عليك`}</span><b>{da(due)}</b></div>
      {#if dead && (o.cancel_reason || o.reject_reason)}<p class="small red">{o.cancel_reason || o.reject_reason}</p>{/if}
    </div>
    <OrderDesigns {imgs} {urls} code={o.code} />
    <div class="card"><h3>{MODE[o.delivery_mode]}</h3>{#if ship}<p class="small">{o.ship_name}، <span class="ltr">{o.ship_phone}</span><br />{o.ship_wilaya} / {o.ship_commune} {o.ship_address || ''}</p>{/if}
      {#if o.tracking_number}<div class="kv"><span>{o.carrier}</span><b class="ltr">{o.tracking_number}</b></div>{#if o.ship_status}<div class="kv"><span>{_t`الحالة`}</span><b>{SHIPT[o.ship_status] || o.ship_status_raw || ''}</b></div>{/if}{#if o.ship_cod != null}<div class="kv"><span>{_t`تدفع للموزّع`}</span><b>{da(o.ship_cod)}</b></div>{/if}{#each [...(o.ship_events || [])].reverse().slice(0, 6) as e}<p class="small"><span class="ltr">{e.d}</span>، {e.s}</p>{/each}{/if}
      {#if o.client_note}<p class="small note">{o.client_note}</p>{/if}</div>
    {#if ev.length}<div class="card">{#each ev.filter(e => TXT[e.to_status]) as e}<div class="kv sub"><span>{TXT[e.to_status]}</span><b>{dt(e.created_at)}</b></div>{/each}</div>{/if}
    {#if o.status === 'delivered'}<div class="card"><h3>{rating ? _t('تقييمك') : _t('كيف كانت طلبيتك؟')}</h3><div class="stars">{#each [1, 2, 3, 4, 5] as s}<button class:on={s <= stars} aria-label={num(s)} on:click={() => { stars = s; rating = null; }}>★</button>{/each}</div>{#if !rating}<textarea class="fld" rows="2" bind:value={comment} placeholder={_t`ملاحظة (اختياري)`}></textarea><button class="btn block" disabled={!stars || busy} on:click={rate}>{_t`إرسال التقييم`}</button>{:else if comment}<p class="small">{comment}</p>{/if}</div>{/if}
    <div class="acts">{#if !recovering}<button class="btn quiet" on:click={again}>{_t`أعِد نفس الطلبية`}</button>{/if}<button class="btn quiet" on:click={chat}>{_t`راسل الورشة`}</button>{#if ['printed', 'ready_pickup', 'shipped', 'delivered'].includes(o.status)}<button class="btn quiet" on:click={() => (sheet = 'report')}>{_t`التبليغ عن مشكل في الطباعة`}</button>{/if}</div>
  </div></Sheet>{/if}
  {#if sheet === 'report'}<Sheet title={_t`صف المشكل`} on:close={() => (sheet = '')}><textarea class="fld" rows="5" aria-label={_t`صف المشكل`} bind:value={report}></textarea><button class="b go okb" disabled={busy || report.trim().length < 3} on:click={sendReport}>{_t`إرسال البلاغ`}</button></Sheet>{/if}
  {#if sheet === 'cut'}<Cut title={o.status === 'printing' ? _t`توقف طباعة MD ${o.code}؟` : _t`تلغي MD ${o.code}؟`} text={cutText} pics={imgs.filter(i => urls[i.id]).map(i => ({ url: urls[i.id], q: +i.quantity || 1 }))} {busy} err={cutErr} done={cutDone} doneTitle={cutAsk ? _t('وصل طلبك إلى الورشة') : _t`أُلغيت MD ${o.code}`} doneText={cutAsk ? _t('الورشة توقف العمل الآن، والنتيجة تصلك في إشعار.') : _t('لا تدفع شيئاً. ملفاتك باقية إن أردت إعادتها.')} on:cut={cut} on:close={() => (sheet = '')} />{/if}
{/if}

<style>
  .wait { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 1.25rem; font-size: 1.1875rem; } .wait .go { height: 3.75rem; padding: 0 2.5rem; border-radius: 1.875rem; line-height: 3.75rem; font-weight: 700; }
  .stage { position: absolute; top: 0; right: 0; width: 1760px; height: 900px; transform-origin: 100% 0; } .stage.lft { right: auto; left: 0; transform-origin: 0 0; } .stage.tall { left: 50%; right: auto; width: 390px; height: 844px; transform-origin: 50% 0; overflow: hidden; }
  .mir { left: -1760px; transform: scaleX(-1); }
  .film { position: absolute; left: -1700px; top: 170px; width: 3180px; height: 440px; overflow: hidden; transition: opacity .5s; } .run { position: absolute; inset: 0; } .film .run { left: 1700px; } .go1 { animation: oRun var(--t) linear infinite; } .go1v { animation: oRunV var(--t) linear infinite; } @keyframes oRun { from { transform: translateX(0); } to { transform: translateX(var(--w)); } } @keyframes oRunV { from { transform: translateY(0); } to { transform: translateY(var(--w)); } }
  .pc { position: absolute; } .pc img { filter: drop-shadow(0 3px 3px rgba(0,0,0,.4)); } .blank { position: absolute; inset: 0; display: grid; place-items: center; border-radius: 10px; background: linear-gradient(140deg, #0F5A2A, #0A3A1C); box-shadow: inset 0 0 0 2px rgba(255,255,255,.5); font-style: normal; font-size: 22px; }
  .head { position: absolute; left: 1470px; top: 310px; width: 140px; height: 160px; transition: transform .5s; } .head img { width: 140px; height: 160px; filter: drop-shadow(-8px 14px 12px rgba(0,0,0,.55)); } .go2 { animation: lHead .7s cubic-bezier(.45,0,.55,1) infinite alternate; }
  .trap { position: absolute; top: 0; left: 0; width: 580px; height: 841px; transform-origin: 0 0; overflow: hidden; }
  .label { position: absolute; left: 0; top: 0; width: 200px; height: 260px; transform-origin: 0 0; padding: 12px 14px; background: linear-gradient(120deg, #E6E8E4, #D3D6D1); color: #04140A; text-align: center; font-weight: 800; } .label b { display: block; font-size: 26px; line-height: 1.2; } .label img { display: block; width: 168px; height: 168px; margin: 4px auto 0; mix-blend-mode: multiply; } .label span { font-size: 17px; line-height: 1.3; }
  .back { position: absolute; z-index: 20; top: 6rem; inset-inline-start: 1.75rem; display: flex; align-items: center; gap: .75rem; height: 3.25rem; padding-inline: 1rem 1.625rem; border-radius: 1.625rem; color: #fff; font-size: 1.25rem; font-weight: 700; } :global([dir=ltr]) .back > :global(svg) { transform: scaleX(-1); } .back.tall { top: calc(.875rem + env(safe-area-inset-top)); inset-inline-start: .875rem; }
  .rec:not(.side) { display: none; } .rec.side { z-index: 40; display: block; } .rec :global(.card) { padding: 0; background: none; box-shadow: none; } .rec :global(h2) { margin: 0 0 .5rem; font-size: 1.75rem; font-weight: 800; }

  .dock { position: absolute; z-index: 10; inset-inline: 1.75rem; bottom: 1.5rem; height: 14rem; display: flex; align-items: center; gap: 3.5rem; padding: 0 3rem; border-radius: 3.5rem; } .n { flex: none; max-width: 26.25rem; line-height: 1.1; } .n b { display: block; font-size: 6rem; font-weight: 800; letter-spacing: -.03em; } :global([dir=rtl]) .n b { text-align: right; } .n .sm { font-size: 4.5rem; } .n small { font-size: .5em; letter-spacing: 0; } .n h1 { margin: .75rem 0 0; font-size: 1.6875rem; font-weight: 700; line-height: 1.3; }
  .p { flex: 1; min-width: 0; } .tank { height: 2rem; padding: .25rem; border-radius: 1rem; background: rgba(255,255,255,.16); box-shadow: inset 0 2px 6px rgba(0,0,0,.5), inset 0 -1px 0 rgba(255,255,255,.35); } .tank i { display: block; height: 100%; border-radius: .75rem; background: #18A92C; box-shadow: inset 0 6px 7px -3px rgba(255,255,255,.8); transition: width .8s; } .tank .dead { background: #8A4038; } .p p { display: flex; justify-content: space-between; gap: .875rem; margin: .5rem .375rem 1.125rem; font-size: 1.0625rem; color: #D2E6D7; }
  .steps { display: flex; justify-content: space-between; gap: .625rem; } .steps span { display: flex; align-items: center; gap: .625rem; font-size: 1rem; font-weight: 600; white-space: nowrap; } .steps .off { color: #B9CFC0; } .steps i { display: grid; place-items: center; width: 2.125rem; height: 2.125rem; border-radius: 1.0625rem; background: rgba(255,255,255,.14); } .steps .ok { background: #0B7F17; } .steps .now { background: #18A92C; box-shadow: 0 0 0 .3125rem rgba(92,240,124,.3); }
  .d2 { flex: none; width: 23.125rem; } .d2 > div:first-child { display: flex; justify-content: space-between; align-items: baseline; padding: 0 .5rem; } .d2 span { font-size: 1.0625rem; color: #D2E6D7; } .d2 b { font-size: 1.875rem; font-weight: 800; white-space: nowrap; } .d2 .go { width: 100%; height: 3.875rem; margin-top: .625rem; border-radius: 1.9375rem; font-size: 1.1875rem; font-weight: 700; } .two { display: flex; gap: .5rem; margin-top: .5rem; } .two button { flex: 1; height: 2.875rem; border-radius: 1.4375rem; background: rgba(255,255,255,.14); font-size: 1rem; font-weight: 600; white-space: nowrap; } .two .red { background: rgba(255,120,105,.2); color: #FFC4BD; }
  .dock.tall { inset-inline: .875rem; bottom: calc(.875rem + env(safe-area-inset-bottom)); height: auto; max-width: 35rem; margin-inline: auto; flex-direction: column; align-items: stretch; gap: .875rem; padding: 1.125rem 1.25rem; border-radius: 2.5rem; } .tall .n { display: flex; align-items: center; justify-content: space-between; gap: .875rem; max-width: none; } .tall .n b { order: 2; font-size: 3.125rem; } .tall .n .sm { font-size: 2.125rem; white-space: nowrap; } .tall .n h1 { margin: 0; font-size: 1.5rem; } .tall .tank { height: 1.5rem; } .tall .p p { margin: .375rem .25rem .75rem; font-size: .875rem; } .tall .steps { gap: .125rem; margin-inline: -.625rem; } .tall .steps span { flex: 1 1 0; min-width: 0; flex-direction: column; gap: .375rem; font-size: .75rem; line-height: 1.25; text-align: center; white-space: normal; } .tall .d2 { width: auto; } .tall .d2 .go { height: 3.5rem; } .tall .d2 b { font-size: 1.5rem; }

  .pick { position: absolute; z-index: 5; right: 4.5rem; top: 10.25rem; width: 37.5rem; } .pick h1 { margin: 0; font-size: 3.875rem; font-weight: 800; line-height: 1.2; } .s { margin: .5rem 0 0; font-size: 1.3125rem; color: #D2E6D7; }
  .card0 { display: flex; align-items: center; gap: 1.875rem; margin-top: 1.875rem; padding: 1.625rem; border-radius: 3.25rem; background: #fff; color: #04331A; box-shadow: 0 30px 70px rgba(0,0,0,.5); } .card0 img { flex: none; width: 14.375rem; height: 14.375rem; image-rendering: pixelated; } .card0 p { margin: 0 0 .875rem; font-size: 1.1875rem; } .card0 b { font-size: 1.8125rem; font-weight: 800; letter-spacing: .04em; white-space: nowrap; }
  .d { display: flex; justify-content: space-between; align-items: baseline; margin: 1.625rem .5rem 0; font-size: 1.25rem; color: #D2E6D7; } .d b { font-size: 2.75rem; font-weight: 800; color: #fff; } .a { display: flex; gap: .75rem; margin-top: 1.25rem; } .a button { flex: 1; height: 4.75rem; border-radius: 2.375rem; font-size: 1.25rem; font-weight: 700; } .bx { display: block; margin: 1.125rem .5rem 0; font-size: 1rem; color: #8CFFA6; }
  .pick.tall { inset: 0; width: auto; max-width: 35rem; margin-inline: auto; overflow-y: auto; padding: calc(4.75rem + env(safe-area-inset-top)) 1rem calc(1.5rem + env(safe-area-inset-bottom)); } .pbox { position: relative; height: 11.875rem; margin: 0 -1rem .5rem; overflow: hidden; -webkit-mask: linear-gradient(transparent, #000 18% 72%, transparent); mask: linear-gradient(transparent, #000 18% 72%, transparent); } .pbox img { position: absolute; left: 50%; top: -9.375rem; height: 24.375rem; width: auto; max-width: none; transform: translateX(-32%); } .tall h1 { font-size: 2.125rem; } .tall .s { font-size: 1rem; } .tall .card0 { flex-direction: column; gap: .75rem; margin-top: 1rem; padding: 1.25rem; border-radius: 2.5rem; text-align: center; } .tall .card0 p { margin-bottom: .5rem; font-size: 1rem; } .tall .d { margin-top: 1rem; font-size: 1rem; } .tall .d b { font-size: 1.875rem; } .tall .a button { height: 3.75rem; font-size: 1.0625rem; }

  .info { flex: 1; min-height: 0; margin: 0 -.625rem; padding: 2px .625rem; display: grid; gap: .875rem; align-content: start; } .big1 { margin: 0; font-size: 1.25rem; font-weight: 700; } .info h3 { margin: 0 0 .5rem; font-size: 1.1875rem; font-weight: 700; } .kv { display: flex; justify-content: space-between; gap: .875rem; padding: .4375rem 0; font-size: 1.0625rem; color: #fff; } .kv span { color: #D2E6D7; } .kv.sub { font-size: .9375rem; padding: .25rem 0; } .kv.tot b { font-size: 1.5rem; color: #FFD24D; } .small { margin: .375rem 0; font-size: .9375rem; color: #D2E6D7; } .small.green { color: #8CFFA6; } .small.red { color: #FFC4BD; } .note { white-space: pre-wrap; } .gq { display: block; width: 12.5rem; margin: .625rem auto; border-radius: 1.25rem; }
  .stars { display: flex; justify-content: center; gap: .375rem; } .stars button { font-size: 2.625rem; line-height: 1.2; color: rgba(255,255,255,.3); } .stars .on { color: #FFC93C; } .info .fld { margin: .625rem 0; } .acts { display: grid; gap: .5rem; } .okb { height: 4.125rem; margin-top: 1rem; border-radius: 2.0625rem; font-size: 1.25rem; font-weight: 700; }
</style>
