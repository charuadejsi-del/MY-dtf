<script>
  // Commandes : les six étapes sont des cuves reliées ; chaque carte porte le bouton de son étape suivante.
  import { onMount, onDestroy } from 'svelte';
  import { sb, q, errMsg, rpc } from '../lib/sb.js';
  import { readOperational } from '../lib/operationSync.js';
  import { coalescedRead } from '../lib/coalescedRead.js';
  import { ordersTick, productionTick, openModal, services, board, loadBoard, machineLive, toast } from '../lib/store.js';
  import { STAGES } from '../lib/adminViews.js';
  import { machineCardDisplay } from '../lib/machineCardDisplay.js';
  import { rememberPrint } from '../lib/machineScene.js';
  import { cells, byUrgency, isLate, sums, tankLevel, flowed, ordersText, TANK } from '../lib/orderBoard.js';
  import { runStep } from '../lib/orderSteps.js';
  import { da, m, num, dt } from '../lib/fmt.js';
  import Icon from '../components/Icon.svelte';
  import OrderTank from '../components/OrderTank.svelte';
  import OrderCard from '../components/OrderCard.svelte';
  import BagSlips from '../components/BagSlips.svelte';
  import OrderTable from '../components/OrderTable.svelte';
  import LabelsBatch from './LabelsBatch.svelte';
  import { openOrder } from '../lib/openOrder.js';
  import StageSheet from './StageSheet.svelte';
  import StartPrint from './StartPrint.svelte';
  import ShipForm from './ShipForm.svelte';

  const SEL = 'id,code,status,client_id,billed_meters,print_amount,delivery_fee,delivery_mode,ship_name,ship_wilaya,service_id,carrier,tracking_number,ship_status_raw,ship_attempts,designer_id,printer_id,machine_id,courier_id,print_started_at,created_at,updated_at,amount_paid,order_source,order_type,promised_at,press_qty_done,press_qty_total,needs_confirmation,client:dtf_profiles!dtf_orders_client_id_fkey(full_name,phone,trusted)';
  let list = null, missing = [], archive = [], readError = '', busy = {}, now = Date.now(), before = null, rush = {}, seen = false;
  let tab = 'all', search = '', svcF = '', srcF = '', lateF = false, needF = false, missOpen = false, more = false, showArchive = false, layout = 'board', phone = typeof innerWidth === 'number' && innerWidth < 900, touch = false, root;
  async function load() {
    // Commandes dont l'envoi des fichiers n'est pas fini : hors du tableau jusqu'à ce que le client complète.
    try { missing = await rpc('dtf_missing_file_orders') || []; } catch (_) { missing = []; }
    const out = new Set(missing.map(x => x.id));
    const next = (await readOperational('orders', 'active', () => q(sb.from('dtf_orders').select(SEL).not('status', 'in', '(delivered,rejected,cancelled)').order('created_at')))).filter(o => !out.has(o.id));
    const f = flowed(before, next); before = f.after; list = next; now = Date.now();
    if (f.pipes.size) { rush = Object.fromEntries([...f.pipes].map(i => [i, 1])); clearTimeout(rushT); rushT = setTimeout(() => (rush = {}), 1300); }
    if (!seen) setTimeout(() => (seen = true), 700);
    if (showArchive) archive = await readOperational('orders', 'archive', () => q(sb.from('dtf_orders').select(SEL).in('status', ['delivered', 'rejected', 'cancelled']).order('created_at', { ascending: false }).limit(200)));
    readError = '';
  }
  let rushT = null;
  const ordersRead = coalescedRead(load, { onError: e => { readError = errMsg(e); } });
  $: $ordersTick, showArchive, ordersRead.request();
  // Avancement réel des impressions : seulement s'il y a une commande en cours.
  $: printing = (list || []).filter(o => o.status === 'printing');
  $: if (printing.length) { $productionTick; loadBoard(true); }
  const known = new Map();
  $: live = liveOf(printing, $board, now);
  function liveOf(orders, rows, at) {
    const out = {}; if (!orders.length) return out;
    for (const x of rows || []) {
      const lv = machineLive(x, at), d = machineCardDisplay(x, lv), p = rememberPrint(known.get(x.id), x, d); known.set(x.id, p);
      const o = p?.order != null && orders.find(y => +y.code === +p.order); if (o) out[o.id] = { machine: x.name, pct: d.progress, eta: d.eta };
    }
    for (const o of orders) if (!out[o.id]) { const x = (rows || []).find(y => y.id === o.machine_id); if (x) out[o.id] = { machine: x.name, pct: null, eta: null }; }
    return out;
  }
  onMount(() => {
    const resume = () => { if (!document.hidden) { now = Date.now(); ordersRead.request(); } }; document.addEventListener('visibilitychange', resume);
    const ro = new ResizeObserver(([e]) => (phone = e.contentRect.width < 900)); ro.observe(root); touch = matchMedia('(pointer: coarse)').matches;
    let k = 0; const clock = setInterval(() => { if (!document.hidden && (printing.length || ++k % 6 === 0)) now = Date.now(); }, 5000);
    return () => { document.removeEventListener('visibilitychange', resume); ro.disconnect(); clearInterval(clock); clearTimeout(rushT); };
  });
  onDestroy(() => ordersRead.dispose());

  $: s0 = search.trim().toLowerCase();
  $: hit = o => !s0 || ('md' + o.code).includes(s0) || (o.client?.full_name || '').toLowerCase().includes(s0) || (o.client?.phone || '').includes(s0);
  $: found = (list || []).filter(hit);
  $: rows = found.filter(o => (!svcF || (o.service_id || 'dtf') === svcF) && (!srcF || o.order_source === srcF) && (!lateF || isLate(o, now)) && (!needF || o.needs_confirmation));
  $: lateN = found.filter(o => isLate(o, now)).length; $: needN = found.filter(o => o.needs_confirmation).length;
  $: stages = STAGES.map(s => { const l = rows.filter(o => s.states.includes(o.status)); return { ...s, list: l, stat: sums(l), late: l.filter(o => isLate(o, now)).length }; });
  $: top = Math.max(1, ...stages.map(s => s.stat.n));
  $: focus = phone ? (stages.some(s => s.id === tab) ? tab : (stages.find(s => s.id === 'ready_to_print' && s.stat.n) || stages.find(s => s.stat.n) || stages[0]).id) : tab;
  $: slim = s => layout === 'board' && rows.length > 0 && (!s.stat.n || (focus !== 'all' && focus !== s.id));
  $: cur = stages.find(s => s.id === focus);
  $: lines = [...rows].filter(o => focus === 'all' || cur?.states.includes(o.status)).sort(byUrgency(now));
  $: all = sums(list || []); $: dots = Object.fromEntries($services.map((v, i) => [v.id, i]));
  $: counts = Object.fromEntries($services.map(v => [v.id, found.filter(o => (o.service_id || 'dtf') === v.id).length]));
  $: filtered = !!(s0 || svcF || srcF || lateF || needF);
  const reset = () => { search = ''; svcF = ''; srcF = ''; lateF = false; needF = false; tab = 'all'; };
  const choose = s => (tab = tab === s.id && !phone ? 'all' : s.id);
  const panel = (o, why = '') => openOrder(o.id, { why });
  const views = { panel, StageSheet, StartPrint, ShipForm };
  async function doStep({ detail: { orders, step } }) {
    if (orders.some(o => busy[o.id])) return; const mark = v => { busy = { ...busy, ...Object.fromEntries(orders.map(o => [o.id, v])) }; };
    mark(true); try { await runStep(orders, step, views); } catch (e) { toast(errMsg(e), true); } finally { mark(false); }
  }
</script>

<div class="ob" bind:this={root}>
<section class="hero">
  <div class="sea" aria-hidden="true"><svg viewBox="0 0 400 20" preserveAspectRatio="none"><path d="M0 10 Q 25 0 50 10 T 100 10 T 150 10 T 200 10 T 250 10 T 300 10 T 350 10 T 400 10 V 40 H 0 Z"/></svg></div>
  <div class="hr"><span class="hi"><Icon name="orders" size={25}/></span><div class="ht"><h2>إدارة الطلبات</h2><span>{#if list && !all.n}لا توجد طلبيات مفتوحة{:else if list}{ordersText(all.n)} مفتوحة، {m(all.m)}، {da(all.da)}{:else}من استلام الطلبية حتى تسليمها{/if}</span></div>
    {#if !showArchive && list}<div class="al">
      {#if lateN || lateF}<button type="button" class="bad" class:on={lateF} aria-pressed={lateF} on:click={() => (lateF = !lateF)}><b>{num(lateN)}</b>متأخرة</button>{/if}
      {#if needN || needF}<button type="button" class="ask" class:on={needF} aria-pressed={needF} on:click={() => (needF = !needF)}><b>{num(needN)}</b>تحتاج تأكيد</button>{/if}
      {#if missing.length}<button type="button" class="bad" class:on={missOpen} aria-expanded={missOpen} on:click={() => (missOpen = !missOpen)}><b>{num(missing.length)}</b>بدون ملف</button>{/if}
    </div>{/if}
    <div class="hb"><button type="button" on:click={() => openModal(LabelsBatch)}><Icon name="truck" size={18}/><span>بوردروهات ياليدين</span></button><button type="button" class:on={showArchive} on:click={() => { showArchive = !showArchive; tab = 'all'; }}><Icon name="inbox" size={18}/><span>{showArchive ? 'الطلبيات المفتوحة' : 'الأرشيف'}</span></button></div>
  </div>
  {#if missOpen && missing.length && !showArchive}<div class="mf"><p>لم يكتمل رفع ملفاتها. لا تصل للمصمّم ولا للآلة، وتعود وحدها عندما يكمل الزبون الرفع.</p>{#each missing as x (x.id)}<button type="button" on:click={() => openOrder(x.id)}><b dir="ltr">MD{x.code}</b><span class="mw"><b dir="auto">{x.client_name || 'زبون'}</b>{#if x.client_phone}<small dir="ltr">{x.client_phone}</small>{/if}</span><em>وصل {x.files_uploaded} من {x.files_total}</em><small class="mn" dir="auto">{(x.missing || []).slice(0, 3).join('، ')}{(x.missing || []).length > 3 ? ` +${x.missing.length - 3}` : ''}</small><small>منذ {dt(x.created_at)}{x.last_upload_at ? `، آخر رفع ${dt(x.last_upload_at)}` : ''}</small></button>{/each}</div>{/if}
</section>

<div class="tools">
  <label class="se"><Icon name="search" size={18}/><input aria-label="بحث في الطلبيات" placeholder="رقم الطلبية، الزبون، الهاتف" bind:value={search}/></label>
  {#if $services.length > 1}<div class="sv" role="group" aria-label="الخدمة"><button type="button" class:on={!svcF} aria-pressed={!svcF} on:click={() => (svcF = '')}><i></i>كل الخدمات <small>{found.length}</small></button>{#each $services as v (v.id)}<button type="button" class:on={svcF === v.id} aria-pressed={svcF === v.id} on:click={() => (svcF = svcF === v.id ? '' : v.id)}><i style="background:{['#5CC98A', '#5B9DF9', '#2DD4BF', '#FBBF24', '#F472B6', '#A78BFA', '#FB923C'][dots[v.id] % 7]}"></i>{v.name}{#if counts[v.id]} <small>{counts[v.id]}</small>{/if}</button>{/each}</div>{/if}
  <button type="button" class="fl" class:on={more || srcF} aria-expanded={more} on:click={() => (more = !more)}><Icon name="sliders" size={17}/>تصفية</button>
  {#if !showArchive && !phone}<div class="vw" role="group" aria-label="طريقة العرض">{#each [['board', 'بطاقات', 'control'], ['list', 'قائمة', 'orders']] as [id, t, ic]}<button type="button" class:on={layout === id} aria-pressed={layout === id} on:click={() => (layout = id)}><Icon name={ic} size={16}/>{t}</button>{/each}</div>{/if}
</div>
{#if more}<div class="more"><span>مصدر الطلبية</span>{#each [['', 'الكل'], ['counter', 'الكونتوار'], ['app', 'التطبيق']] as [v, t]}<button type="button" class:on={srcF === v} aria-pressed={srcF === v} on:click={() => (srcF = v)}>{t}</button>{/each}<button type="button" class="rs" on:click={reset}><Icon name="refresh" size={15}/>إعادة ضبط، كل المراحل</button></div>{/if}

{#if readError}<div class="notice bad small" role="alert">{readError} <button class="btn quiet sm" on:click={() => ordersRead.request()}>إعادة المحاولة</button></div>{/if}
{#if !list}{#if !readError}<div class="spinner"></div>{/if}
{:else if showArchive}<OrderTable archive rows={archive.filter(o => hit(o) && (!svcF || (o.service_id || 'dtf') === svcF) && (!srcF || o.order_source === srcF))} on:open={e => openOrder(e.detail.id)}/>
{:else if phone}
  <div class="strip" role="group" aria-label="المراحل">{#each stages as s, i (s.id)}<div class="sc" class:rush={rush[i]} style="--p:{s.stat.n ? TANK[s.id].c0 : '#1D2C24'}"><OrderTank {s} stat={s.stat} level={tankLevel(s.stat.n, top)} mini picked={focus === s.id} on:click={() => choose(s)}/><span class:on={focus === s.id} style="--k:{TANK[s.id].ink}">{TANK[s.id].short}</span>{#if i < 5}<u></u>{/if}</div>{/each}</div>
  <div class="ph"><b>{cur.title}</b><span>{m(cur.stat.m)}، {da(cur.stat.da)}</span></div>
  <div class="q"><div class="cells">{#each cells(cur.list, now) as c (c.key)}<OrderCard orders={c.orders} {now} {dots} swipe={touch} still={!seen} live={live[c.orders[0].id]} busy={c.orders.some(o => busy[o.id])} on:step={doStep} on:open={e => panel(e.detail)} on:bag={e => openModal(BagSlips, { ids: e.detail.map(o => o.id) })}/>{:else}<span class="none tall">{filtered ? 'لا توجد طلبيات بهذه التصفية' : 'لا توجد طلبيات في هذه المرحلة'}</span>{/each}</div></div>
{:else}
  <div class="river" class:flat={layout === 'list'}>
    {#each stages as s, i (s.id)}{@const thin = slim(s)}
      <section class="stage" class:thin class:rush={rush[i] || rush[i - 1]} aria-label={s.title} style="--e:{TANK[s.id].edge};--p:{s.stat.n ? TANK[s.id].c0 : '#1D2C24'};--d:{TANK[s.id].ink}">
        <OrderTank {s} stat={s.stat} late={s.late} level={tankLevel(s.stat.n, top)} slim={thin} picked={focus === s.id} alone={layout === 'list'} on:click={() => choose(s)}/>
        {#if i < 5}<svg class="pipe" class:go={rush[i]} width="24" height="34" viewBox="0 0 24 34" aria-hidden="true"><rect y="3" width="24" height="28" fill="#2C4437"/><rect y="6" width="24" height="22" fill="#08110C"/><rect y="11" width="24" height="14" fill="var(--p)"/><path d="M24 19H0" stroke="#fff" stroke-opacity=".45" stroke-width="3" stroke-linecap="round"/><circle cx="24" cy="17" r="9" fill="var(--d)"/><rect y="8" width="24" height="4" fill="#fff" fill-opacity=".22"/><rect width="5" height="34" rx="2" fill="#3A5546"/><rect x="19" width="5" height="34" rx="2" fill="#3A5546"/></svg>{/if}
        {#if layout === 'board'}<div class="q"><div class="cells">
          {#if thin}<button type="button" class="none" disabled={!s.stat.n} on:click={() => choose(s)}>{s.stat.n ? 'اضغط للعرض' : 'فارغة'}</button>
          {:else}{#each cells(s.list, now) as c (c.key)}<OrderCard orders={c.orders} {now} {dots} still={!seen} live={live[c.orders[0].id]} busy={c.orders.some(o => busy[o.id])} on:step={doStep} on:open={e => panel(e.detail)} on:bag={e => openModal(BagSlips, { ids: e.detail.map(o => o.id) })}/>{:else}<span class="none">فارغة</span>{/each}{/if}
        </div></div>{/if}
      </section>{/each}
  </div>
  {#if layout === 'list'}<OrderTable rows={lines} {now} {busy} on:step={doStep} on:open={e => panel(e.detail)} on:bag={e => openModal(BagSlips, { ids: e.detail.map(o => o.id) })}/>
  {:else if filtered && !rows.length}<div class="nil"><span>لا توجد طلبيات بهذه التصفية</span><button type="button" on:click={reset}>عرض كل الطلبيات</button></div>{/if}
{/if}
</div>
<style>
  .ob { display: flex; flex-direction: column; gap: 12px; max-width: 1900px; margin-inline: auto; min-width: 0; font-variant-numeric: tabular-nums; }
  .hero { position: relative; overflow: hidden; border: 1px solid #2C5A40; border-radius: 24px; background: linear-gradient(265deg, #1C5C3A, #143624 45%, #0F2419); }
  .sea { position: absolute; left: 0; right: 0; bottom: 0; height: 30px; background: #2FA4634d; } .sea svg { position: absolute; left: 0; width: 200%; height: 12px; top: -12px; fill: #2FA4634d; animation: drift 11s linear infinite; } @keyframes drift { to { transform: translateX(-50%); } }
  .hr { position: relative; display: flex; align-items: center; flex-wrap: wrap; gap: 12px 16px; min-height: 88px; padding: 12px 20px; } .hi { flex: none; width: 50px; height: 50px; border-radius: 16px; background: #0B2015; border: 1px solid #3C8D60; color: #8FF0BC; display: grid; place-items: center; } .ht { flex: 1; min-width: 210px; } h2 { font-size: 27px; line-height: 1.2; } .ht span { font-size: 14px; color: #D5E3DB; }
  .al, .hb { display: flex; gap: 10px; flex-wrap: wrap; } .al button { min-height: 46px; padding: 0 17px; border: 1px solid #C45050; border-radius: 23px; background: #5A1D1D; color: #FFDCDC; font-weight: 600; display: flex; align-items: center; gap: 9px; white-space: nowrap; } .al b { font-size: 21px; } .al .ask { border-color: #B87435; background: #4A2A0E; color: #FFE0C4; } .al .on { border-color: #fff; box-shadow: inset 0 0 0 1px #fff; }
  .hb button { min-height: 46px; padding: 0 17px; border: 1px solid #ffffff2b; border-radius: 15px; background: #08120CB3; display: flex; align-items: center; gap: 9px; font-weight: 600; white-space: nowrap; } .hb .on { background: #2FA463; color: #04140B; }
  .hero button, .tools button, .more button { transition: filter .15s; } .hero button:hover, .tools button:hover, .more button:hover { filter: brightness(1.14); } button:focus-visible { outline: 2px solid #A8E2BF; outline-offset: 2px; }
  .mf { position: relative; display: grid; gap: 8px; margin: 0 20px 16px; padding: 12px; border-radius: 18px; background: #3A1515; border: 1px solid #844B48; } .mf p { font-size: 14px; color: #F3CFCF; padding: 0 4px; } .mf button { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 14px; min-height: 50px; padding: 6px 14px; border-radius: 14px; background: #2A0F0F; text-align: right; } .mf button > b { font-size: 17px; } .mw { display: flex; align-items: baseline; gap: 8px; } .mf em { font-style: normal; padding: 3px 12px; border-radius: 12px; background: #C53434; color: #fff; font-size: 13px; font-weight: 600; } .mf small { color: #E9BDBD; font-size: 13px; } .mn { flex: 1; min-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tools { display: flex; align-items: center; gap: 8px; min-width: 0; } .se { flex: 0 1 236px; min-width: 190px; min-height: 44px; margin: 0; padding: 0 16px; border: 1px solid #24372B; border-radius: 22px; background: #0E1612; display: flex; align-items: center; gap: 10px; color: #A6B7AD; } .se:focus-within { border-color: var(--accent2); } .se input { flex: 1; min-width: 0; padding: 0; min-height: 40px; border: 0; background: transparent; box-shadow: none; font-size: 14px; } .se input::placeholder { color: #A6B7AD; opacity: 1; }
  .sv { flex: 1; min-width: 0; display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; } .sv::-webkit-scrollbar { display: none; } .sv button, .fl, .more button { flex: none; min-height: 44px; padding: 0 13px; border: 1px solid #24372B; border-radius: 22px; background: #101914; color: #DCE6E0; font-size: 14px; font-weight: 600; white-space: nowrap; display: flex; align-items: center; gap: 7px; } .sv i { width: 9px; height: 9px; border-radius: 50%; background: #A8E2BF; } .sv small { font-size: 13px; opacity: .85; } .sv .on, .more .on { background: #1F6B42; border-color: #5CC98A; color: #fff; } .fl.on { border-color: #5CC98A; }
  .vw { flex: none; display: flex; padding: 3px; border: 1px solid #24372B; border-radius: 22px; background: #0E1612; } .vw button { min-height: 38px; padding: 0 15px; border-radius: 19px; font-size: 14px; font-weight: 600; color: #C3D1C9; display: flex; align-items: center; gap: 7px; } .vw .on { background: #1F6B42; color: #fff; }
  .more { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding: 8px 14px; border: 1px solid #24372B; border-radius: 22px; background: #101914; font-size: 14px; } .more > span { color: #A6B7AD; } .more .rs { margin-inline-start: auto; background: #18241D; }
  .river { display: flex; align-items: flex-start; gap: 14px; overflow-x: auto; scrollbar-width: thin; padding-bottom: 4px; } .stage { position: relative; flex: 1 1 0px; min-width: 200px; border: 1px solid var(--e); border-radius: 22px; background: #0C1510; transition: flex .7s cubic-bezier(.3, 1.15, .5, 1), min-width .7s cubic-bezier(.3, 1.15, .5, 1); } .thin { flex: 0 0 96px; min-width: 96px; }
  .pipe { position: absolute; left: -20px; top: 78px; z-index: 3; overflow: hidden; } .pipe path { stroke-dasharray: 5 7; animation: flow 1.1s linear infinite; } .pipe circle { opacity: 0; } .go path { animation-duration: .16s; stroke-width: 7; } .go circle { animation: drop .5s ease-in 2; } @keyframes flow { to { stroke-dashoffset: -12; } } @keyframes drop { from { transform: translateX(0); opacity: 1; } to { transform: translateX(-26px); opacity: 1; } }
  .rush :global(.lq) { animation: slosh .9s cubic-bezier(.3, 1.6, .5, 1); } @keyframes slosh { 30% { transform: scaleY(1.22); } 60% { transform: scaleY(.93); } }
  .q { container-type: inline-size; } .stage .q { padding: 8px; } .cells { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); gap: 8px; align-items: start; }
  .none { min-height: 74px; border: 1px dashed #33483C; border-radius: 14px; display: grid; place-items: center; font-size: 13px; color: #A6B7AD; text-align: center; } .none:disabled { cursor: default; } .tall { min-height: 150px; font-size: 15px; }
  .nil { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 34px; color: #A6B7AD; } .nil button { min-height: 44px; padding: 0 20px; border-radius: 22px; background: #1D3A2A; color: #A8E2BF; font-weight: 600; }
  .strip { display: flex; gap: 8px; } .sc { position: relative; flex: 1; min-width: 0; text-align: center; } .sc > span { display: block; margin-top: 5px; font-size: 13px; color: #B8C7BE; white-space: nowrap; } .sc > span.on { color: var(--k); font-weight: 700; } .sc u { position: absolute; left: -9px; top: 62px; width: 10px; height: 16px; background: var(--p); box-shadow: inset 0 3px #3A5546, inset 0 -3px #3A5546; }
  .ph { display: flex; align-items: baseline; gap: 8px; padding: 0 6px; } .ph b { flex: 1; font-size: 17px; } .ph span { font-size: 14px; color: #B8C7BE; }
  @media (max-width: 1500px) { .river { gap: 12px; } .pipe { left: -19px; } }
  @media (max-width: 1180px) { .tools { flex-wrap: wrap; } .sv { order: 3; flex: 1 1 100%; } .se { flex: 1; } }
  @media (max-width: 760px) { .ob { gap: 10px; } .hr { padding: 12px 14px; gap: 10px; } .hi { display: none; } h2 { font-size: 24px; } .al { width: 100%; gap: 7px; } .al button { flex: 1 1 auto; justify-content: center; padding: 0 8px; min-height: 44px; font-size: 14px; gap: 6px; } .al b { font-size: 18px; } .hr { position: relative; } .ht { flex: 1 1 100%; min-width: 0; padding-inline-end: 104px; } .hb { position: absolute; top: 13px; left: 14px; gap: 7px; } .hb button { width: 46px; justify-content: center; padding: 0; border-radius: 50%; } .hb button span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); } .mf { margin: 0 10px 12px; } .se { flex: 1 1 150px; } .se input { font-size: 16px; } .fl { padding: 0 12px; } .more .rs { margin-inline-start: 0; } }
  @media (prefers-reduced-motion: reduce) { .sea svg, .pipe path, .go circle, .rush :global(.lq) { animation: none; } .stage { transition: none; } }
</style>
