<script>
  // Fiche d'une commande d'objet : contrôle du fichier, provenance, prix, accord du client, puis envoi automatique au bon poste.
  import { createEventDispatcher, onMount } from 'svelte';
  import { rpc, viewRpc, errMsg } from '../lib/sb.js';
  import { liveTick, toast, svcName } from '../lib/store.js';
  import { da, num, dt } from '../lib/fmt.js';
  import { normalizeNumericText } from '../lib/numericInput.js';
  import { STAGES, NEXT, stageOf, variantsFor, autoPick, stockLines, money, waNumber, dayIn } from '../lib/objectBoard.js';
  import { openOrder } from '../lib/openOrder.js';
  import Icon from './Icon.svelte';
  import ObjectFiles from './ObjectFiles.svelte';
  import { purgeCancelledR2 } from '../lib/r2Cancelled.js';
  export let o, urls = {};
  const send = createEventDispatcher(), WHY = ['الزبون ألغى', 'لا يرد', 'الملف غير صالح', 'المنتج غير متوفر'];
  let supply = o.supply, unit = '', ship = o.fee_hint > 0 ? String(+o.fee_hint) : '', agree = false, day = dayIn(3), catalog = null, picks = [], busy = false, rej = false, why = '', here = o.goods_here, node, stockErr = '';
  $: st = stageOf(o); $: list = variantsFor(o, catalog); $: lines = stockLines(o, picks, list);
  $: price = money(normalizeNumericText(unit)); $: fee = o.delivery_mode === 'pickup' ? 0 : String(ship).trim() === '' ? 0 : money(normalizeNumericText(ship)); $: total = price > 0 && fee >= 0 ? Math.round((price * o.quantity + fee) * 100) / 100 : 0;
  $: stockOk = supply === 'customer' || (!!catalog && lines.every(x => x.ok)); $: lack = !(price > 0) ? 'اكتب سعر القطعة أولاً' : !(fee >= 0) ? 'صحّح سعر التوصيل' : !stockOk ? 'اختر المنتج من المخزون أولاً' : !day ? 'حدد موعد التسليم' : !agree ? 'فعّل موافقة الزبون أولاً' : '';
  $: place = { pickup: 'استلام من الورشة', home: 'توصيل إلى المنزل', stopdesk: 'مكتب شركة التوصيل' }[o.delivery_mode] + (o.delivery_mode === 'pickup' ? '' : '، ' + [o.ship_wilaya, o.ship_commune, o.ship_address].filter(Boolean).join('، '));
  onMount(() => {
    const back = document.activeElement; node.querySelector('.x').focus();
    if (st === 0) viewRpc('dtf_manual_catalog').then(c => { catalog = c; const l = variantsFor(o, c); picks = o.sizes.map(z => autoPick(o, z, l)); }).catch(e => (stockErr = errMsg(e)));
    return () => back?.focus?.();
  });
  // Le tableau de bord est un conteneur : la fiche se place directement dans la page pour couvrir tout l'écran.
  const portal = n => { document.body.appendChild(n); return { destroy: () => n.remove() }; };
  const close = () => { if (!busy) send('close'); };
  async function confirm() {
    if (busy || lack) return; busy = true;
    try { const r = await rpc('dtf_object_confirm', { p_id: o.id, p_price: price, p_delivery: fee, p_supply: supply, p_lines: supply === 'workshop' ? picks.map(v => ({ variant_id: v })) : null, p_promised: new Date(day + 'T18:00:00').toISOString(), p_agreed: true });
      toast(`MD ${r.code} ${r.status === 'in_design' ? 'وصلت إلى المصمم' : 'وصلت إلى الطباعة'}`); liveTick.update(n => n + 1); busy = false; send('done', r.status === 'in_design' ? 1 : 2);
    } catch (e) { toast(errMsg(e), true); busy = false; send('change'); }
  }
  async function reject() {
    if (busy || !why) return; busy = true;
    try { await rpc('dtf_object_reject', { p_id: o.id, p_reason: why }); purgeCancelledR2({ force: true }); toast(`رُفضت MD ${o.code} ووصل السبب إلى الزبون`); busy = false; send('done', 0); } catch (e) { toast(errMsg(e), true); busy = false; send('change'); }
  }
  async function flip() { if (busy) return; busy = true; try { await rpc('dtf_object_here', { p_id: o.id, p_here: !here }); here = !here; send('change'); } catch (e) { toast(errMsg(e), true); } busy = false; }
</script>
<svelte:window on:keydown={e => e.key === 'Escape' && close()}/>
<!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
<div class="ov" dir="rtl" use:portal bind:this={node} on:click|self={close}><div class="sx" role="dialog" aria-modal="true" aria-label="طلبية MD {o.code}">
  <div class="rw"><b class="md" dir="ltr">MD {o.code}</b><span class="mu" dir="auto">{o.client_name || ''}</span><button type="button" class="x" aria-label="أغلق" on:click={close}><Icon name="x" size={20}/></button></div>
  <div class="ph" class:one={o.mockups.length < 2}>{#each o.mockups as p, i}{#if urls[p]}<a href={urls[p]} target="_blank" rel="noopener"><img src={urls[p]} alt="{o.product_name}، صورة {i + 1}"/></a>{:else}<i></i>{/if}{/each}</div>
  <div class="bx"><h3>{o.product_name} {o.color_name} × {num(o.quantity)}</h3>{#if o.sizes.some(z => z.size)}<div class="zs">{#each o.sizes as z}<span dir="ltr">{z.size} · {z.qty}</span>{/each}</div>{/if}
    {#each o.places as p}<div class="rw li"><span>{p.name}</span><b>{num(p.w)} سم</b></div>{/each}<div class="rw li"><span>الطباعة</span><b>{svcName(o.service_id)}</b></div><div class="rw li"><span>الاستلام</span><b dir="auto">{place}</b></div>{#if o.note}<p class="no" dir="auto">ملاحظة الزبون: {o.note}</p>{/if}</div>
  <ObjectFiles originals={o.originals || []} files={o.files || []} code={o.code}/>
  <div class="bx ck" class:bad={!o.ready}><h3>فحص الملف: {o.ready ? 'جاهز للطباعة' : 'يحتاج تصميماً'}</h3>{#each o.checks as c}<div class="c" class:w={!c.ok}><Icon name={c.ok ? 'check' : 'alert'} size={18}/>{c.t}</div>{/each}</div>
  {#if st === 0}
    <div class="bx"><h3>من يوفّر المنتج؟</h3><div class="sg" role="group"><button type="button" aria-pressed={supply === 'workshop'} disabled={busy} on:click={() => (supply = 'workshop')}>من مخزون الورشة</button><button type="button" aria-pressed={supply === 'customer'} disabled={busy} on:click={() => (supply = 'customer')}>الزبون يحضره</button></div>
      {#if supply === 'workshop'}{#if stockErr}<p class="w">{stockErr}</p>{:else if !catalog}<p class="mu">نقرأ المخزون…</p>{:else}{#each o.sizes as z, i}<label class="pk">{z.size ? `المقاس ${z.size}، ` : ''}{num(z.qty)} قطعة<select bind:value={picks[i]} disabled={busy}><option value="">اختر من المخزون</option>{#each list as v}<option value={v.id}>{v.name} ({v.stock})</option>{/each}</select><small class:w={!lines[i]?.ok}>{lines[i]?.t || ''}</small></label>{/each}{#if !list.some(v => v.same)}<p class="w">هذا المنتج غير مسجّل في المخزون. أضفه أولاً من <a href="#stock" on:click={close}>المخزون</a>.</p>{/if}{/if}
      {:else}<button type="button" class="sw" aria-pressed={here} disabled={busy} on:click={flip}><i></i><span>وصلت المنتجات إلى الورشة<small>{here ? 'جاهزة للتركيب بعد الطباعة' : 'نطبع الآن، والتركيب ينتظر وصولها'}</small></span></button>{/if}</div>
    <div class="bx"><h3>السعر</h3><div class="fd"><label>سعر القطعة، دج<input inputmode="decimal" dir="ltr" placeholder="0" bind:value={unit} disabled={busy}/></label>{#if o.delivery_mode !== 'pickup'}<label>التوصيل، دج<input inputmode="decimal" dir="ltr" placeholder="0" bind:value={ship} disabled={busy}/></label>{/if}<label>موعد التسليم<input type="date" min={dayIn(1)} bind:value={day} disabled={busy}/></label></div>
      {#if o.delivery_mode !== 'pickup' && !(o.fee_hint > 0)}<p class="mu sm">اترك التوصيل فارغاً إذا كان الزبون يدفعه مباشرة لشركة التوصيل.</p>{/if}
      <div class="rw tt"><span>{price > 0 ? `${num(o.quantity)} × ${num(price)}${fee > 0 ? ' + توصيل ' + num(fee) : ''}` : 'اكتب سعر القطعة'}</span><b>{da(total)}</b></div></div>
    <div class="bx"><div class="fd">{#if o.client_phone}<a class="bt q" href="tel:{o.client_phone}"><Icon name="phone" size={18}/>اتصل بالزبون</a><a class="bt q" href="https://wa.me/{waNumber(o.client_phone)}" target="_blank" rel="noopener">واتساب</a>{:else}<p class="w">لا يوجد رقم هاتف مسجّل.</p>{/if}</div>
      <button type="button" class="sw" aria-pressed={agree} disabled={busy} on:click={() => (agree = !agree)}><i></i><span>الزبون موافق على السعر والتصميم</span></button></div>
    <button type="button" class="bt go" disabled={busy || !!lack} on:click={confirm}>{busy ? 'لحظة…' : lack || (o.ready ? 'أكّد، وأرسلها إلى الطباعة' : 'أكّد، وأرسلها إلى المصمم')}</button>
    {#if rej}<div class="bx"><h3>سبب الرفض، يصل إلى الزبون</h3><div class="wy">{#each WHY as t}<button type="button" aria-pressed={why === t} disabled={busy} on:click={() => (why = t)}>{t}</button>{/each}</div><button type="button" class="bt r" disabled={busy || !why} on:click={reject}>تأكيد الرفض</button></div>
    {:else}<button type="button" class="bt r" disabled={busy} on:click={() => (rej = true)}>رفض الطلبية</button>{/if}
  {:else}
    <div class="bx"><h3>أين وصلت؟</h3><ol>{#each STAGES as a, i}<li class:ok={i < st} class:on={i === st}><i></i>{i === 0 ? 'أكّدتها الورشة' : i === 1 && st > 1 && o.ready ? 'المصمم، لم يكن لازماً' : a.t}</li>{/each}</ol><p class="mu">{NEXT[st]}</p></div>
    {#if o.supply === 'customer'}<div class="bx"><button type="button" class="sw" aria-pressed={here} disabled={busy} on:click={flip}><i></i><span>وصلت المنتجات إلى الورشة<small>{here ? 'جاهزة للتركيب بعد الطباعة' : 'التركيب ينتظر وصولها'}</small></span></button></div>{/if}
    <div class="bx"><div class="rw li"><span>المجموع</span><b>{da(+o.amount + +o.fee)}</b></div><div class="rw li"><span>المدفوع</span><b>{da(+o.paid || 0)}</b></div>{#if o.promised_at}<div class="rw li"><span>موعد التسليم</span><b>{dt(o.promised_at)}</b></div>{/if}{#if o.designer && st === 1}<div class="rw li"><span>المصمم</span><b>{o.designer}</b></div>{/if}</div>
    <button type="button" class="bt go" on:click={() => { const id = o.order_id; send('close'); openOrder(id); }}>افتح الطلبية</button>
  {/if}
</div></div>
<style>
  .ov { position: fixed; inset: 0; z-index: 90; background: #050A07B8; display: flex; justify-content: flex-end; color: var(--text); } .sx { width: 640px; max-width: 100%; height: 100%; overflow: auto; overscroll-behavior: contain; background: #0E1612; border-inline-start: 1px solid var(--line2, #2A3D32); padding: 18px 22px max(24px, env(safe-area-inset-bottom)); display: flex; flex-direction: column; gap: 14px; animation: sl .45s cubic-bezier(.2, 1.1, .3, 1); } .sx > :global(*) { flex: none; } @keyframes sl { from { transform: translateX(-60px); opacity: 0; } }
  button:focus-visible, a:focus-visible { outline: 2px solid #7FE3AB; outline-offset: 2px; } .rw { display: flex; align-items: center; gap: 10px; } .rw > :last-child { margin-inline-start: auto; } .md { font-size: 20px; } .mu { color: var(--muted); } .sm { font-size: 13.5px; } .x { width: 44px; height: 44px; border-radius: 50%; background: #18241D; border: 1px solid #2A3D32; display: grid; place-items: center; }
  .ph { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; } .ph.one { grid-template-columns: 1fr; } .ph img, .ph i { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 18px; background: #1D3328; } .one img, .one i { aspect-ratio: 1.75; }
  .bx { border: 1px solid var(--line); border-radius: 16px; background: #121B16; padding: 14px 16px; } h3 { margin-bottom: 8px; font-size: 15px; font-weight: 600; } .bx p { margin-top: 10px; } .zs { display: flex; flex-wrap: wrap; gap: 7px; margin-bottom: 8px; } .zs span { padding: 4px 12px; border-radius: 10px; background: #1F2D25; font-weight: 600; } .li { padding: 3px 0; color: #C9D6CE; } .li b { font-weight: 600; text-align: left; color: var(--text); overflow-wrap: anywhere; } .no { padding: 9px 13px; border-radius: 12px; background: #14233A; color: #D5E4FF; }
  .ck { border-color: #2F6B4C; } .ck h3 { color: #7CE8BB; } .ck.bad { border-color: #5B4C92; } .bad h3 { color: #CDBDFF; } .c { display: flex; align-items: center; gap: 9px; padding: 3px 0; } .c :global(svg) { flex: none; color: var(--accent2); } .c.w { color: var(--text); } .c.w :global(svg), .w { color: #FBBF24; }
  .sg { display: grid; grid-template-columns: 1fr 1fr; padding: 4px; border: 1px solid var(--line); border-radius: 14px; background: #0B120E; } .sg button { min-height: 44px; border-radius: 11px; text-align: center; font-weight: 500; color: var(--muted); } .sg [aria-pressed=true] { background: #24563C; color: #fff; font-weight: 600; } .pk { display: block; margin: 12px 0 0; font-size: 14px; color: #C9D6CE; } select, input { display: block; width: 100%; min-width: 0; min-height: 48px; margin-top: 5px; padding: 0 14px; border: 1px solid #2A3D32; border-radius: 12px; background: #0B120E; font-size: 16px; font-weight: 600; } .pk small { display: block; margin-top: 4px; font-size: 13.5px; } .w a { color: #7FE3AB; text-decoration: underline; }
  .fd { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; } .fd label { margin: 0; font-size: 13.5px; color: var(--muted); } .tt { margin-top: 12px; } .tt b { font-size: 24px; color: #7FE3AB; white-space: nowrap; }
  .sw { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 48px; margin-top: 8px; font-weight: 500; text-align: right; } .sw i { position: relative; flex: none; width: 52px; height: 30px; border-radius: 15px; background: #2A3D32; transition: background .3s; } .sw i::after { content: ''; position: absolute; top: 3px; right: 3px; width: 28px; height: 24px; border-radius: 12px; background: #fff; transition: transform .45s cubic-bezier(.3, 1.6, .5, 1); } .sw[aria-pressed=true] i { background: var(--accent); } .sw[aria-pressed=true] i::after { transform: translateX(-18px); } .sw small { display: block; font-size: 13.5px; color: var(--muted); }
  .bt { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 48px; padding: 0 18px; border-radius: 14px; background: linear-gradient(180deg, #6FD39A, #2B9A5C); color: #04140B; font-weight: 700; text-align: center; transition: transform .35s cubic-bezier(.34, 1.56, .64, 1); } .bt:active { transform: scale(.97); } .bt.go { min-height: 56px; font-size: 17px; } .bt.q { background: #18241D; color: var(--text); border: 1px solid #2A3D32; font-weight: 600; } .bt:disabled { background: #1F2D25; color: #A3B4AA; cursor: not-allowed; } .bt.r { background: none; color: #FF8A8A; border: 1px solid #F05A5A66; } .bt.r:disabled { opacity: .5; } .wy { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; } .wy button { min-height: 44px; padding: 0 15px; border: 1px solid #5A2F2C; border-radius: 22px; background: #241413; font-weight: 600; } .wy [aria-pressed=true] { background: #8E2F2A; border-color: #FF9C94; }
  ol { list-style: none; display: grid; gap: 9px; margin: 0; padding: 0; } li { display: flex; align-items: center; gap: 11px; color: #93A59A; } li i { width: 14px; height: 14px; border-radius: 50%; box-shadow: 0 0 0 2px currentColor; } li.ok { color: var(--accent2); } li.ok i { background: currentColor; } li.on { color: #fff; font-weight: 700; }
  @media (max-width: 700px) { .sx { padding: 12px 14px max(24px, env(safe-area-inset-bottom)); border: 0; } } @media (prefers-reduced-motion: reduce) { .sx { animation: none; } }
</style>
