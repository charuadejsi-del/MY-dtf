<script>
  // Un seul bon pour plusieurs commandes prêtes du même client (comptoir ou boîte) : choisir, imprimer, réimprimer, défaire.
  import { onMount } from 'svelte';
  import { rpc, errMsg } from '../lib/sb.js';
  import { settings, workshopTick, toast, closeModal } from '../lib/store.js';
  import { bagSlipHtml, printerSlipPreview } from '../lib/print.js';
  import { thermalPrinter, sendThermal } from '../lib/thermal.js';
  import { getSlipPrinter } from '../lib/slips.js';
  import { liquidConfirm } from '../lib/liquidAsk.js';
  import { bagGroups, openBags, picked, codesText, timesText } from '../lib/bagSlips.js';
  import { ordersText } from '../lib/orderBoard.js';
  import Icon from './Icon.svelte';
  export let ids = null; export let onChange = () => {};
  // Commandes déjà dans un sac ouvert : leur bon individuel est remplacé par le bon du sac (masqué dans la liste des bons).
  export let bagged = new Set();
  const PLACE = { counter: 'يُستلم من الكونتوار', box: 'يُستلم من الصندوق' };
  let board = null, error = '', busy = false, off = {}, confirming = null, pendingLog = null, seq = 0;
  async function load() { const n = ++seq; try { const r = await rpc('dtf_pickup_bags_board'); if (n === seq) { board = r; error = ''; } } catch (e) { if (n === seq) error = errMsg(e); } }
  $: $workshopTick, load();
  $: bags = openBags(board?.bags, ids); $: groups = bagGroups(board?.ready, ids);
  $: bagged = new Set(openBags(board?.bags).flatMap(b => b.orders.map(o => o.order_id)));
  $: todoBags = bags.filter(b => !b.slip_count); $: doneBags = bags.filter(b => b.slip_count > 0);
  const device = c => thermalPrinter() || getSlipPrinter(c.machine_id);
  async function log(c, result) { pendingLog = { p_bag: c.bag_id, p_request: crypto.randomUUID(), p_result: result }; await retryLog(); }
  async function retryLog() { if (!pendingLog) return; try { await rpc('dtf_pickup_bag_log', pendingLog); pendingLog = null; confirming = null; toast('سُجّل الوصل الواحد'); await load(); onChange(); } catch (e) { error = errMsg(e); } }
  async function print(c) {
    const html = await bagSlipHtml(c, $settings);
    if (window.mydtfSlips?.printLabel) { const d = device(c); if (!d || d === '*') throw Error('اختر طابعة 100 × 150 مم من إعدادات الطباعة'); const ok = await sendThermal(html, d); if (ok !== true) throw Error('تعذر إرسال الوصل: ' + ok); await log(c, 'submitted'); }
    else { await printerSlipPreview(html); confirming = c; }
  }
  async function run(fn) { if (busy || pendingLog) return; busy = true; error = ''; try { await fn(); } catch (e) { const m = errMsg(e); await load(); error = m; } finally { busy = false; } }
  const make = g => run(async () => { const list = picked(g, off); if (list.length < 2) return; const c = await rpc('dtf_pickup_bag_create', { p_orders: list }); await load(); onChange(); await print(c); });
  const again = b => run(async () => print(await rpc('dtf_pickup_bag_card', { p_bag: b.bag_id })));
  const preview = b => run(async () => printerSlipPreview(await bagSlipHtml(await rpc('dtf_pickup_bag_card', { p_bag: b.bag_id }), $settings)));
  const undo = async b => { if (!await liquidConfirm('فكّ الوصل الواحد؟ ترجع كل طلبية إلى وصلها الخاص.')) return; run(async () => { await rpc('dtf_pickup_bag_undo', { p_bag: b.bag_id }); await load(); onChange(); toast('فُكّ الوصل الواحد'); }); };
  onMount(load);
</script>
{#if ids || todoBags.length || doneBags.length || groups.length || error}
<section class="bs" class:win={ids} dir="rtl" aria-label="وصل واحد لعدة طلبيات">
  {#if ids}<header><div><b>وصل واحد لكيس واحد</b><small>طلبيات الزبون الجاهزة تخرج بوصل واحد، يُمسح مرة واحدة</small></div><button type="button" class="x" aria-label="إغلاق" on:click={closeModal}><Icon name="x"/></button></header>{/if}
  {#if error}<p class="msg bad" role="alert">{error}</p>{/if}
  {#if pendingLog}<button type="button" class="soft wide" on:click={retryLog}>أعد تسجيل العملية، دون إعادة الطباعة</button>{/if}
  {#if confirming && !pendingLog}<div class="msg ask" role="status"><b>هل خرج الوصل الواحد ({codesText(confirming.orders)}) من الطابعة؟</b><div class="two"><button type="button" class="big sm" on:click={() => log(confirming, 'confirmed')}>نعم، طُبع</button><button type="button" class="soft" on:click={() => (confirming = null)}>لا</button></div></div>{/if}
  {#each todoBags as b (b.bag_id)}<article class="bag done"><div class="tp"><span class="pp" aria-hidden="true"><b>{b.orders.length}</b><i></i><i></i></span><div class="tx"><b dir="auto">{b.client_name}</b><span dir="ltr">{codesText(b.orders)}</span><small>وصل واحد لـ {ordersText(b.orders.length)}، {PLACE[b.kind]}، {timesText(b.slip_count)}</small></div></div>
    <div class="two"><button type="button" class="big" disabled={busy || !!pendingLog || !!confirming} on:click={() => again(b)}>{busy ? 'لحظة…' : b.slip_count ? 'أعد الطباعة' : 'اطبع الوصل الواحد'}</button><button type="button" class="soft" disabled={busy} on:click={() => preview(b)}>معاينة</button><button type="button" class="soft" disabled={busy} on:click={() => undo(b)}>فكّه</button></div></article>{/each}
  {#each doneBags as b (b.bag_id)}<div class="mini"><span class="ok" aria-hidden="true"><Icon name="check" size={16} stroke={3}/></span><div class="tx"><b dir="auto">{b.client_name}</b><span dir="ltr">{codesText(b.orders)}</span><small>وصل واحد مطبوع، {PLACE[b.kind]}، {timesText(b.slip_count)}</small></div><button type="button" class="soft" disabled={busy || !!pendingLog || !!confirming} on:click={() => again(b)}>أعد الطباعة</button><button type="button" class="soft" disabled={busy} on:click={() => undo(b)}>فكّه</button></div>{/each}
  {#each groups as g (g.key)}{@const list = picked(g, off)}<article class="bag"><div class="tp"><span class="pp" aria-hidden="true"><b>{list.length}</b><i></i><i></i></span><div class="tx"><b dir="auto">{g.name}</b><small>{ordersText(g.orders.length)} جاهزة للاستلام. اختر ما وضعته في الكيس.</small></div></div>
    <div class="ch" role="group" aria-label="طلبيات الكيس">{#each g.orders as o (o.order_id)}<button type="button" class:on={!off[o.order_id]} aria-pressed={!off[o.order_id]} disabled={busy} on:click={() => (off = { ...off, [o.order_id]: !off[o.order_id] })}><i>{#if !off[o.order_id]}<Icon name="check" size={14} stroke={3}/>{/if}</i><span dir="ltr">MD{o.code}</span></button>{/each}</div>
    <button type="button" class="big" disabled={busy || !!pendingLog || !!confirming || list.length < 2} on:click={() => make(g)}>{busy ? 'لحظة…' : list.length < 2 ? 'اختر طلبيتين على الأقل' : `اطبع وصلاً واحداً لـ ${ordersText(list.length)}`}</button></article>{/each}
  {#if ids && board && !todoBags.length && !doneBags.length && !groups.length && !error}<p class="msg">لا توجد طلبيتان جاهزتان للاستلام من الورشة لهذا الزبون.</p>{/if}
  {#if ids && !board && !error}<div class="spinner"></div>{/if}
</section>{/if}
<style>
  .bs { display: flex; flex-direction: column; gap: 12px; } .win { padding: 2px; } small { display: block; font-size: 14px; color: #A6B7AD; } button:disabled { opacity: .5; cursor: not-allowed; } button:focus-visible { outline: 2px solid #A8E2BF; outline-offset: 2px; }
  header { display: flex; align-items: center; gap: 12px; } header > div { flex: 1; min-width: 0; } header b { font-size: 20px; } .x { flex: none; width: 46px; height: 46px; border: 1px solid #2A3D32; border-radius: 50%; background: #18241D; display: grid; place-items: center; }
  .bag { display: flex; flex-direction: column; gap: 12px; padding: 14px 16px; border: 1px solid #38634C; border-radius: 22px; background: linear-gradient(180deg, #16301F, #111C16); } .bag.done { border-color: #6B5420; background: linear-gradient(180deg, #2A210B, #131F18); }
  .tp { display: flex; align-items: center; gap: 14px; } .pp { flex: none; width: 50px; height: 66px; padding: 7px; border-radius: 6px; background: #fff; color: #111; box-shadow: 0 8px 20px #000a; display: flex; flex-direction: column; align-items: center; gap: 5px; } .pp b { font-size: 24px; line-height: 1; } .pp i { width: 100%; height: 4px; background: #c4c4c4; } .pp i + i { width: 66%; }
  .tx { flex: 1; min-width: 0; } .tx b { display: block; font-size: 17px; text-align: right; overflow-wrap: anywhere; } .tx span { display: block; text-align: right; font-weight: 600; color: #FFE0A0; overflow-wrap: anywhere; }
  .ch { display: flex; flex-wrap: wrap; gap: 7px; } .ch button { display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 14px 0 12px; border: 1px solid #2A3D32; border-radius: 22px; background: #18241D; font-weight: 700; color: #C3D1C9; } .ch i { width: 20px; height: 20px; border: 2px solid #6B7A72; border-radius: 7px; color: #04140B; display: grid; place-items: center; } .ch .on { border-color: #5CC98A; background: #143A26; color: #EEF4F0; } .ch .on i { background: #5CC98A; border-color: #5CC98A; }
  .big { flex: 2 1 0; width: 100%; min-height: 50px; padding: 6px 14px; border-radius: 25px; background: #5CC98A; color: #04140B; font-size: 16px; font-weight: 700; text-align: center; } .big:hover:not(:disabled) { filter: brightness(1.1); } .big.sm { min-height: 44px; }
  .soft { flex: 1 1 0; min-height: 44px; padding: 4px 14px; border: 1px solid #2A3D32; border-radius: 22px; background: #18241D; font-size: 14px; font-weight: 600; text-align: center; } .soft:hover:not(:disabled) { border-color: var(--accent2); } .wide { width: 100%; } .two { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; } .two > button { min-width: 0; }
  .mini { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 9px 14px; border: 1px solid #2A3D32; border-radius: 20px; background: #111C16; } .mini .tx { flex: 1 1 200px; } .mini .tx b { font-size: 15px; } .mini .tx span { color: #A8E2BF; font-size: 14px; } .mini .soft { flex: 0 0 auto; min-height: 40px; } .ok { flex: none; width: 34px; height: 34px; border-radius: 50%; background: #1F6B42; color: #fff; display: grid; place-items: center; }
  .msg { padding: 11px 14px; border-radius: 14px; background: #0F2B27; font-size: 14px; } .msg.bad { background: #3A1614; color: #FFC9C2; } .ask { display: flex; flex-direction: column; gap: 9px; background: #3A2D0C; color: #FFE9B0; }
</style>
