<script>
  // Commande ouverte, en quatre volets : la commande, sa remise (colis ou retrait), l'argent, le journal. Le fichier s'ouvre dans sa propre fenêtre.
  import { sb, q, rpc, signedUrls, errMsg, invokeDhd } from '../lib/sb.js';
  import { me, staff, staffName, settings, ordersTick, liveTick, toast, closeSheet, openModal, svcName, board, loadBoard, machineSvcs, machineCan } from '../lib/store.js';
  import { da, m, num, dt, size, MODE, STATUS } from '../lib/fmt.js';
  import { STAGES } from '../lib/adminViews.js';
  import { TANK, stageIndex, nextStep, total, initial } from '../lib/orderBoard.js';
  import { extOf } from '../lib/files.js';
  import { fileName } from '../lib/orderFiles.js';
  import { filmLayout, picturePath, knownSize } from '../lib/orderView.js';
  import { liquidConfirm } from '../lib/liquidAsk.js';
  import Icon from '../components/Icon.svelte';
  import LiquidBar from '../components/LiquidBar.svelte';
  import ConfirmationPanel from '../components/ConfirmationPanel.svelte';
  import DesignWorkflow from '../components/DesignWorkflow.svelte';
  import OrderOptions from '../components/OrderOptions.svelte';
  import FilmView from '../components/FilmView.svelte';
  import OrderParcel from '../components/OrderParcel.svelte';
  import OrderGoods from '../components/OrderGoods.svelte';
  import OrderPay from '../components/OrderPay.svelte';
  import OrderLog from '../components/OrderLog.svelte';
  import { canPreview, pdfPreview } from '../lib/pdfPreview.js';
  import { printOrderBon } from '../lib/manualPrint.js';
  import FileWindow from './FileWindow.svelte';
  import ObjectOrderFiles from '../components/ObjectOrderFiles.svelte';
  import CancelOrder from '../components/CancelOrder.svelte';
  import ShipForm from './ShipForm.svelte';
  import StartPrint from './StartPrint.svelte';
  export let id; export let float = true; export let why = ''; export let tab = 'order'; void float;
  let o = null, imgs = [], thumbs = {}, ev = [], flow = null, err = '', busy = false, to = '', loads = {}, len = '', n = 0, cancel = false, designs = [], items = [], letgo = '', route = null, prio = 0, root;
  async function load() {
    const s = ++n;
    try {
      let x = await q(sb.from('dtf_orders').select('*,client:dtf_profiles!dtf_orders_client_id_fkey(full_name,phone,special_price)').eq('id', id).maybeSingle());
      if (!x) { toast('هذه الطلبية لم تعد موجودة', true); return closeSheet(); }
      const [info, im, events, w] = await Promise.all([rpc('dtf_confirmation_info', { p_order: id }), q(sb.from('dtf_order_images').select('*').eq('order_id', id)), q(sb.from('dtf_order_events').select('*').eq('order_id', id).order('created_at')), rpc('dtf_design_workflow', { p_order: id }).catch(() => null)]);
      if (s !== n) return; x = { ...x, ...info };
      if (o?.status !== x.status) { len = String(+(x.final_length_cm || x.estimated_length_cm) || ''); route = x.machine_id || null; prio = +(x.industrial_priority || 0); cancel = false; if (o) why = ''; }
      o = x; imgs = im; ev = events; flow = w; err = '';
      signedUrls(im.map(picturePath)).then(t => { if (s === n) thumbs = t; }).catch(() => {});
      if (x.status === 'new' && designers.length) {
        const [work, att] = await Promise.all([q(sb.from('dtf_orders').select('designer_id').eq('status', 'in_design')), q(sb.from('dtf_attendance').select('user_id').is('clock_out', null))]);
        loads = Object.fromEntries(designers.map(d => [d.id, { n: work.filter(y => y.designer_id === d.id).length, here: att.some(a => a.user_id === d.id) }]));
        if (!to) to = [...designers].sort((a, b) => loads[b.id].here - loads[a.id].here || loads[a.id].n - loads[b.id].n)[0].id;
      }
      if (x.status === 'printing' || x.status === 'ready_to_print') loadBoard(true);
      rpc('dtf_order_custom_designs', { p_order: id }).then(r => { if (s === n) designs = r || []; }).catch(() => {});
      if (x.order_type === 'products' && x.order_source === 'counter' && x.pickup_code) rpc('dtf_counter_lookup', { p_code: x.pickup_code }).then(r => { if (s === n) items = r?.items || []; }).catch(() => {});
    } catch (e) { if (s === n) err = errMsg(e); }
  }
  $: id, $ordersTick, load();
  $: designers = $staff.filter(s => s.role === 'designer' && s.active);
  $: i = o ? stageIndex(o.status) : -1; $: c = TANK[STAGES[i]?.id] || TANK.shipped; $: step = o ? nextStep(o) : null;
  // PDF sans miniature : même lecture que dans la fenêtre des fichiers.
  let made = {}, asked = new Set();
  $: if (['admin', 'manager'].includes($me?.role)) for (const x of imgs) if (canPreview(x) && !asked.has(x.id)) { asked.add(x.id); pdfPreview(x).then(v => (made = { ...made, [x.id]: v.url }), () => {}); }
  $: first = imgs[0]; $: files = Object.fromEntries(imgs.map((x, k) => [x.id, { k, url: thumbs[picturePath(x)] || made[x.id] }])); $: hasPic = imgs.some(x => files[x.id]?.url);
  $: film = filmLayout(imgs, +$settings?.film_width_cm || 58, +$settings?.gap_cm || .3, $settings?.allow_rotation !== false);
  $: fs = film ? Math.max(170 / film.length, 3.4) > 290 / film.width ? 290 / film.width : Math.max(170 / film.length, 3.4) : 1;
  $: rest = o ? total(o) - (+o.amount_paid || 0) : 0; $: phone = o?.client_phone || o?.client?.phone;
  $: L = +String(len).replace(',', '.'); $: heavy = !!o && (o.order_kind === 'design' || !!o.return_reason || !!flow?.active);
  $: machine = o?.machine_id ? ($board || []).find(x => x.id === o.machine_id) : null;
  const openFiles = () => openModal(FileWindow, { o, imgs, stage: true });
  const go = t => { tab = t; root?.closest('.sheet')?.scrollTo({ top: 0 }); };
  $: gone = ['cancelled', 'rejected'].includes(o?.status); $: way = o?.delivery_mode === 'pickup' && !o?.tracking_number ? ['الاستلام', 'shop'] : ['الطرد', 'truck'];
  $: tabs = [['order', 'الطلبية', 'orders'], ['way', ...way], ['pay', 'الدفع', 'coins'], ['log', 'السجلّ', 'clock']]; $: at = Math.max(0, tabs.findIndex(t => t[0] === tab));
  $: price = (() => { const x = $settings; if (!x || !(L > 0)) return null; const r = +x.meter_rounding_step, mm = L / 100; return r > 0 ? Math.ceil(mm / r - 1e-9) * r : mm; })();
  const ZONES = { front: 'الأمام', heart: 'جهة القلب', back: 'الظهر', right_sleeve: 'الكم الأيمن', left_sleeve: 'الكم الأيسر', neck: 'الرقبة', other: 'مكان آخر' };
  async function openDesign(path) { try { const { data, error } = await sb.storage.from('dtf-images').createSignedUrl(path, 300); if (error) throw error; window.open(data.signedUrl, '_blank', 'noopener'); } catch (e) { toast(errMsg(e), true); } }
  const release = () => { if (letgo.trim().length < 3) { err = 'اكتب سبب التخلي عن الطلبية'; return; } run(() => rpc('dtf_release_order', { p_order: id, p_reason: letgo.trim() }), 'رجعت الطلبية إلى القائمة المتاحة'); };
  const queue = () => run(() => rpc('dtf_industrial_queue', { p_order: id, p_machine: route, p_priority: +prio }), 'حُفظ التوجيه والأولوية');
  async function run(call, ok) { if (busy) return; busy = true; err = ''; try { await call(); if (ok) toast(ok); liveTick.update(x => x + 1); } catch (e) { err = errMsg(e); toast(err, true); } busy = false; }
  const bon = () => run(() => printOrderBon(id), 'أُرسل بون الزبون إلى الطابعة');
  const assign = () => run(() => rpc('dtf_assign_designer', { p_order: id, p_designer: to }), 'أُرسلت إلى المصمّم');
  const design = () => run(() => rpc('dtf_design_done', { p_order: id, p_final_length_cm: L }), 'التصميم جاهز، أُرسل إلى طابور الطباعة');
  const finish = () => run(() => rpc('dtf_finish_printing', { p_order: id }), o?.order_type === 'products' && +o.press_qty_total > 0 ? 'انتهت الطباعة، أُرسلت إلى الضغط' : 'انتهت الطباعة');
  const byHand = async () => { if (await liquidConfirm('هل تأكدت أن كل ملفات هذه الطلبية مطبوعة فعلياً؟ سيتم إنهاء الطلبية رغم فرق قراءة الماكينة، دون تعديل الأمتار أو خصم المخزون مرة أخرى.', { track: false })) run(() => rpc('dtf_confirm_physical_print', { p_order: id, p_confirmed: true }), 'تم تأكيد انتهاء الطباعة يدوياً'); };
  const track = () => run(async () => { const r = await invokeDhd({ action: 'track' }); toast(r?.updated ? `حُدّثت حالة الطرود (${r.updated} تغيير)` : 'لا جديد من شركة التوصيل'); });
  const press = async () => { if (await liquidConfirm('هل انتهت طباعة جميع الملفات؟')) run(() => rpc('dtf_manual_confirm_print', { p_order: id }), 'أُرسلت إلى الضغط'); };
  const chat = () => { sessionStorage.setItem('chatWith', o.client_id); closeSheet(); location.hash = 'chat'; };
</script>
{#if !o}{#if err}<p class="notice bad">{err}</p>{:else}<div class="spinner"></div>{/if}
{:else}
<div class="op" bind:this={root} style="--c1:{c.c1};--c2:{c.c2};--ink:{c.ink}">
  <header><div><span class="h1"><b dir="ltr">MD{o.code}</b><em>{STATUS[o.status]?.[0]}</em></span><small dir="auto">{svcName(o.service_id || 'dtf')}{o.trusted ? '، زبون مميّز' : ''}</small></div>{#if !gone && ['admin', 'manager', 'counter'].includes($me?.role)}<button type="button" class="x" aria-label="اطبع بون الزبون" title="اطبع بون الزبون" disabled={busy} on:click={bon}><Icon name="machine" size={20}/></button>{/if}<button type="button" class="x" aria-label="إغلاق" on:click={closeSheet}><Icon name="x" size={20}/></button></header>
  {#if i >= 0 && tab === 'order'}<div class="path" role="img" aria-label={`المرحلة ${i + 1} من 6: ${STAGES[i].title}`}><span class="fill" style="width:{(i + 0.5) / 6 * 100 + 5}%"></span><span class="st">{#each STAGES as s, k}<span class:on={k <= i}><Icon name={s.icon} size={18}/></span>{/each}</span></div>{/if}
  {#if tab === 'order'}<div class="pane">
  <button type="button" class="file" on:click={openFiles} aria-label="افتح ملفات الطلبية">
    <span class="fz">{#if film}<FilmView {film} {files} mode={hasPic ? 'pic' : 'size'} s={fs} rulers={false} cap={Math.max(8, 176 / fs)}/>{:else}<span class="nf"><Icon name="file" size={34}/>{imgs.length ? 'المقاس غير مسجّل' : 'لا يوجد ملف'}</span>{/if}</span>
    <span class="fb"><span class="e" class:pdf={first && extOf(fileName(first)) === 'PDF'}>{first ? extOf(fileName(first)).slice(0, 4) : '—'}</span><span class="fg"><b dir="auto">{imgs.length > 1 ? (imgs.length === 2 ? 'ملفان' : `${imgs.length} ملفات`) : first ? fileName(first) : 'لا يوجد ملف'}</b><small>{[imgs.length === 1 && knownSize(first) ? size(first.width_cm, first.height_cm) : '', imgs.length === 1 && first.quantity > 1 ? `${num(first.quantity)} نسخة` : '', +o.billed_meters > 0 ? m(o.billed_meters) : 'المتراج لم يُحسب'].filter(Boolean).join('، ')}</small></span><span class="op2"><Icon name="eye" size={18}/>افتح</span></span></button>
  <div class="cl"><span class="av">{initial(o.client_name || o.client?.full_name)}</span><div><b dir="auto">{o.client_name || o.client?.full_name || o.ship_name || '—'}</b><small>{MODE[o.delivery_mode] || ''}{o.delivery_mode !== 'pickup' && o.ship_wilaya ? '، ' + o.ship_wilaya : ''}</small></div>{#if phone}<a href="tel:{phone}"><Icon name="phone" size={17}/><span dir="ltr">{phone}</span></a>{/if}</div>
  {#if o.client_note}<p class="note">{o.client_note}</p>{/if}
  {#if o.return_reason && ['new', 'in_design'].includes(o.status)}<p class="note warn">أرجعه الطابع: {o.return_reason}</p>{/if}
  <div class="mo"><div><span>الطباعة</span><b>{da(o.print_amount)}</b></div><div><span>التوصيل</span><b>{+o.delivery_fee || o.delivery_mode !== 'pickup' ? da(o.delivery_fee) : 'لا يوجد'}</b></div><div><span>المدفوع</span><b>{da(o.amount_paid)}</b></div><div class:due={rest > 0}><span>المتبقي</span><b>{da(rest)}</b></div></div>

  {#if step.kind === 'confirm'}<ConfirmationPanel {o} onDone={load}/>
  {:else if o.status === 'new'}
    {#if designers.length}<div class="ds" role="radiogroup" aria-label="اختر المصمّم">{#each designers as d (d.id)}<button type="button" role="radio" aria-checked={to === d.id} class:on={to === d.id} on:click={() => (to = d.id)}><b dir="auto">{d.full_name}</b><small>{loads[d.id] ? `${loads[d.id].here ? 'حاضر' : 'غائب'}، ${loads[d.id].n} عنده` : ''}</small></button>{/each}</div><button type="button" class="big" disabled={busy || !to} on:click={assign}>إرسال إلى المصمّم</button>
    {:else}<p class="note warn">لا يوجد مصمّم. أضف مصمّماً من صفحة الفريق.</p>{/if}
  {:else if o.status === 'in_design'}
    <p class="who">{o.designer_id ? 'عند المصمّم ' + staffName(o.designer_id) : 'لم يأخذها مصمّم بعد'}</p><label for="op-l">الطول الحقيقي بعد التصميم (سم)</label><input id="op-l" inputmode="decimal" dir="ltr" bind:value={len}/>{#if price}<p class="who">يُحسب {m(price)}، ويصل للزبون إشعار إن تغيّر السعر.</p>{/if}
    {#if heavy}{#if flow}<DesignWorkflow order={o} data={flow} role={$me?.role} canDesign={true} finalLen={len} onDone={load}/>{/if}{:else}<button type="button" class="big" disabled={busy || !(L > 0)} on:click={design}>التصميم جاهز، إلى الطباعة</button>{/if}
    <details><summary>التخلي عن الطلبية</summary><div class="lf"><input aria-label="سبب التخلي" bind:value={letgo} placeholder="السبب، مثال: لا أملك الخط المطلوب"/><button type="button" class="soft" disabled={busy} on:click={release}>إرجاع</button></div></details>
  {:else if o.status === 'ready_to_print'}{#if flow?.active}<DesignWorkflow order={o} data={flow} role={$me?.role} canStart={true} onDone={load}/>{/if}<StartPrint orders={[o]} embedded given={flow} onDone={load}/>
    {#if o.order_source !== 'counter'}<details><summary>توجيه الطلبية والأولوية</summary><div class="rt"><select aria-label="الآلة" bind:value={route}><option value={null}>طابور مشترك</option>{#each ($board || []).filter(x => x.active && machineCan($machineSvcs, x.id, o.service_id)) as x (x.id)}<option value={x.id}>{x.name}، {x.operator_name || 'غير معيّن'}</option>{/each}</select><select aria-label="الأولوية" bind:value={prio}><option value={0}>عادي</option><option value={1}>مهم</option><option value={2}>عاجل</option></select><button type="button" class="soft" disabled={busy} on:click={queue}>حفظ</button></div></details>{/if}
  {:else if o.status === 'printing'}<p class="who">{machine ? `على ${machine.name}` : 'قيد الطباعة'}{o.print_started_at ? `، منذ ${dt(o.print_started_at)}` : ''}{o.printer_id ? `، ${staffName(o.printer_id)}` : ''}</p><button type="button" class="big" disabled={busy} on:click={finish}>انتهت الطباعة</button>
    {#if o.order_type === 'print' && (err || why).includes('الطلبية لم تكتمل')}<button type="button" class="soft" disabled={busy} on:click={byHand}>الطباعة مكتملة فعلياً، أكّد يدوياً</button>{/if}
  {:else if o.status === 'printed' && o.order_type === 'products'}
    <LiquidBar value={+o.press_qty_total ? +o.press_qty_done / +o.press_qty_total * 100 : 0} h={46} label="تقدم الضغط"><span class="pr">الضغط {num(o.press_qty_done || 0)} من {num(o.press_qty_total || 0)}</span></LiquidBar>
    {#if !o.press_released_at}<button type="button" class="big" disabled={busy} on:click={press}>كل الملفات مطبوعة، أرسلها إلى الضغط</button>{:else}<a class="big" href="#press" on:click={closeSheet}>افتح محطة الضغط</a>{/if}
  {:else if step.kind === 'ship'}<button type="button" class="big" on:click={() => openModal(ShipForm, { o })}>إرسال إلى شركة التوصيل</button><button type="button" class="soft" on:click={() => go('way')}>موزّع الورشة أو شركة أخرى</button>
  {:else if ['ready_pickup', 'printed'].includes(o.status) && step.kind === 'deliver'}<button type="button" class="big" on:click={() => go('pay')}>سلّمها للزبون</button><button type="button" class="soft" on:click={() => go('way')}>وصل الزبون</button>
  {:else if o.status === 'shipped'}<button type="button" class="big" disabled={busy} on:click={() => { go('way'); track(); }}>أين الطرد الآن؟</button>
  {:else if o.courier_id && o.status === 'printed'}<p class="who">عند الموزّع {staffName(o.courier_id)}</p><button type="button" class="big" on:click={() => go('pay')}>وصلت للزبون</button><button type="button" class="soft" on:click={() => go('way')}>إدارة التوصيل</button>{/if}
  {#if (err || why) && step.kind !== 'confirm'}<p class="note warn" role="alert">{err || why}</p>{/if}

  <OrderOptions {o} role={$me?.role} meId={$me?.id} onDone={load}/>
  <ObjectOrderFiles {o}/>
  {#if designs.length}<div class="bx"><b>تصميمات المنتجات</b>{#each designs as x}<p class="who">{x.product_name}، {x.variant_name}</p>{#each x.designs || [] as d}<div class="ds2"><span><b>{ZONES[d.zone] || d.zone}، {d.name}</b><small>{[d.width_cm && d.height_cm ? size(d.width_cm, d.height_cm) : '', d.note].filter(Boolean).join('، ')}</small></span><button type="button" class="soft" on:click={() => openDesign(d.path)}>افتح</button></div>{/each}{/each}</div>{/if}
  {#if items.length}<OrderGoods {o} {items} admin={$me?.role === 'admin'} onDone={load}/>{/if}
  {#if o.promised_at}<p class="note">موعد الاستلام: {dt(o.promised_at)}</p>{/if}
  <div class="two"><button type="button" class="soft" on:click={chat}><Icon name="chat" size={18}/>مراسلة</button>{#if ['new', 'in_design', 'ready_to_print', 'printing'].includes(o.status)}<button type="button" class="soft red" aria-expanded={cancel} on:click={() => (cancel = !cancel)}><Icon name="x" size={18}/>رفض أو إلغاء</button>{/if}</div>
  {#if cancel || gone}<CancelOrder {o} role={$me?.role} meId={$me?.id} onDone={load}/>{/if}
  </div>
  {:else if tab === 'way'}<div class="pane"><OrderParcel {o} {phone} onChat={chat}/></div>
  {:else if tab === 'pay'}<div class="pane">{#key id}<OrderPay {o}/>{/key}</div>
  {:else}<div class="pane"><OrderLog {o} events={ev}/></div>{/if}
  <div class="dw"><nav class="dock" aria-label="أقسام الطلبية"><span class="blob" aria-hidden="true" style="inset-inline-start:calc(6px + (100% - 12px) / 4 * {at})"></span>{#each tabs as [k, t, icon] (k)}<button type="button" class:on={tab === k} aria-current={tab === k ? 'page' : undefined} on:click={() => go(k)}><Icon name={icon} size={21}/>{t}</button>{/each}</nav></div>
</div>
{/if}
<style>
  .op { display: flex; flex-direction: column; gap: 14px; } header { display: flex; align-items: center; gap: 12px; } header > div { flex: 1; min-width: 0; } .h1 { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; } .h1 b { font-size: 28px; line-height: 1.15; } em { font-style: normal; font-size: 14px; font-weight: 600; padding: 3px 12px; border-radius: 13px; background: var(--c2); color: var(--ink); } header small { display: block; font-size: 14px; color: #B8C7BE; text-align: right; }
  .x { flex: none; width: 46px; height: 46px; border-radius: 50%; border: 1px solid #2A3D32; background: #18241D; display: grid; place-items: center; }
  .path { position: relative; height: 34px; border-radius: 17px; overflow: hidden; background: #08110C; box-shadow: inset 0 2px 6px #000a, inset 0 0 0 1px #2A3D32; } .fill { position: absolute; top: 0; bottom: 0; right: 0; border-radius: 17px; background: linear-gradient(270deg, #2A5FAA, #5E47B0, var(--c1)); transition: width .9s cubic-bezier(.3, 1.2, .5, 1); } .st { position: absolute; inset: 0; display: flex; align-items: center; } .st span { flex: 1; display: grid; place-items: center; color: #7F9488; } .st .on { color: #fff; }
  .pane { display: flex; flex-direction: column; gap: 14px; animation: pane .3s cubic-bezier(.2, .9, .2, 1); } @keyframes pane { from { transform: translateY(12px); opacity: 0; } }
  .file { position: relative; display: block; width: 100%; border: 1px solid #38634C; border-radius: 22px; overflow: hidden; background: radial-gradient(300px 200px at 50% 38%, #1D3A2A, #0B1610); text-align: right; transition: border-color .15s; } .file:hover { border-color: #5CC98A; } .fz { display: grid; place-items: center; height: 200px; padding: 12px 10px; overflow: hidden; pointer-events: none; } .nf { display: grid; justify-items: center; gap: 8px; color: #A6B7AD; }
  .fb { display: flex; align-items: center; gap: 12px; padding: 11px 14px; background: #0B1610; border-top: 1px solid #24372B; } .e { flex: none; min-width: 44px; height: 40px; padding: 0 4px; border-radius: 12px; background: #2A5FAA; display: grid; place-items: center; font-weight: 700; font-size: 13px; } .e.pdf { background: #C53434; } .fg { flex: 1; min-width: 0; } .fg b { display: block; font-size: 15px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .fg small { font-size: 13px; color: #B8C7BE; } .op2 { flex: none; display: flex; align-items: center; gap: 6px; min-height: 40px; padding: 0 16px; border-radius: 20px; background: #1F6B42; font-weight: 700; }
  .cl { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: 18px; background: #131F18; border: 1px solid #24372B; } .av { flex: none; width: 44px; height: 44px; border-radius: 50%; background: #2FA46333; color: #A8E2BF; display: grid; place-items: center; font-weight: 700; font-size: 18px; } .cl > div { flex: 1; min-width: 0; } .cl > div b { display: block; font-size: 16px; text-align: right; } .cl small { font-size: 14px; color: #A6B7AD; } .cl a { flex: none; min-height: 44px; padding: 0 14px; border-radius: 22px; background: #1D3A2A; color: #A8E2BF; font-weight: 600; display: flex; align-items: center; gap: 8px; }
  .mo { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; } .mo > div { padding: 9px 4px; border-radius: 14px; background: #131F18; border: 1px solid #24372B; text-align: center; } .mo span { display: block; font-size: 13px; color: #B8C7BE; } .mo b { font-size: 15px; font-weight: 600; } .mo .due { background: #3A220C; border-color: #8A5528; } .due b { color: #FFBE8A; }
  .note { padding: 9px 13px; border-radius: 14px; background: #131F18; font-size: 14px; } .note.warn { background: #3A220C; color: #FFE0C4; } .who { font-size: 15px; color: #C3D1C9; } label { margin: 0; font-size: 14px; } label + input { font-size: 17px; }
  .big { display: flex; align-items: center; justify-content: center; width: 100%; min-height: 56px; border-radius: 28px; background: #5CC98A; color: #04140B; font-size: 17px; font-weight: 700; text-align: center; transition: filter .15s; } .big:hover { filter: brightness(1.1); } .big:disabled { opacity: .5; cursor: not-allowed; } .soft { min-height: 46px; border-radius: 23px; background: #1D3A2A; color: #C6F2D8; font-weight: 600; }
  .ds { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 8px; } .ds button { min-height: 54px; padding: 6px 14px; border-radius: 16px; border: 1px solid #24372B; background: #131F18; text-align: right; } .ds button.on { border-color: #8FF0BC; background: #1F4632; } .ds b, .ds small { display: block; } .ds small { font-size: 13px; color: #B8C7BE; }
  .pr { position: absolute; inset: 0; display: grid; place-items: center; font-weight: 600; text-shadow: 0 1px 4px #000c; }
  .soft { display: flex; align-items: center; justify-content: center; gap: 8px; padding: 0 16px; } .soft.red { color: #FF8E8E; background: #18241D; border: 1px solid #2A3D32; } .two { display: flex; gap: 8px; } .two > * { flex: 1; } .bx { padding: 13px 16px; border: 1px solid #24372B; border-radius: 18px; background: #131F18; } .ds2 { display: flex; align-items: center; gap: 10px; padding: 8px 0; } .ds2 > span { flex: 1; min-width: 0; } .ds2 b, .ds2 small { display: block; } .ds2 small { font-size: 13px; color: #A6B7AD; }
  details { border: 1px solid #24372B; border-radius: 18px; background: #131F18; padding: 0 16px; } summary { min-height: 46px; display: flex; align-items: center; cursor: pointer; font-weight: 600; color: #C3D1C9; } .lf, .rt { display: flex; flex-wrap: wrap; gap: 8px; padding-bottom: 14px; } .lf input, .rt select { flex: 1 1 140px; min-width: 0; }
  .dw { --bg0: var(--bg); position: sticky; z-index: 4; bottom: calc(-20px - env(safe-area-inset-bottom)); flex: none; margin: auto -16px calc(-20px - env(safe-area-inset-bottom)); padding: 22px 16px calc(16px + env(safe-area-inset-bottom)); background: linear-gradient(#0000, var(--bg0) 46%); pointer-events: none; }
  .dock { position: relative; height: 72px; padding: 6px; pointer-events: auto; border: 1px solid #2FA46366; border-radius: 36px; background: linear-gradient(155deg, #1D3A2A, #0E1813); box-shadow: 0 8px 24px #0009, inset 0 1px #ffffff24; display: flex; } .dock button { position: relative; flex: 1; min-width: 0; border-radius: 30px; background: transparent; color: #B8C7BE; font-size: 14px; font-weight: 600; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; } .dock .on { color: #fff; }
  .blob { position: absolute; top: 6px; bottom: 6px; width: calc((100% - 12px) / 4); border-radius: 30px; background: radial-gradient(ellipse at 50% 0, #A8E2BF55, #0000 65%), #2A7A4F; box-shadow: inset 0 1px #ffffff55, 0 0 16px #2FA46366; transition: inset-inline-start .42s cubic-bezier(.3, 1.35, .5, 1); }
  @media (min-width: 901px) { .op { min-height: calc(100vh - 64px); } .dw { --bg0: #0E1813; margin-left: -20px; margin-right: -20px; padding-left: 20px; padding-right: 20px; } } @media (prefers-reduced-motion: reduce) { .pane { animation: none; } .blob { transition: none; } }
</style>
