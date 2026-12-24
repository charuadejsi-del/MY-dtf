<script>
  // Début d'impression : choix de la machine, une ou plusieurs commandes. Mêmes conditions que la fiche complète.
  import { onMount } from 'svelte';
  import { rpc, errMsg } from '../lib/sb.js';
  import { board, loadBoard, machineSvcs, machineCan, myMachine, toast, closeModal, openSheet, isMgr } from '../lib/store.js';
  import { m, num } from '../lib/fmt.js';
  import { eachOrder } from '../lib/orderSteps.js';
  import { ordersText } from '../lib/orderBoard.js';
  import LiquidBar from '../components/LiquidBar.svelte';
  import OrderSheet from './OrderSheet.svelte';
  export let orders = []; export let embedded = false; export let onDone = () => {}; export let given = null;
  let flow = {}, errs = {}, sel = '', busy = false;
  $: if (given) flow = { ...flow, [orders[0].id]: given };
  $: key = orders.map(o => o.id).join();
  $: key, check();
  async function check() { for (const o of orders) if (!flow[o.id]) { try { const f = await rpc('dtf_design_workflow', { p_order: o.id }); flow = { ...flow, [o.id]: f || {} }; } catch (e) { errs = { ...errs, [o.id]: errMsg(e) }; } } }
  // Fichier préparé par le designer : il doit être téléchargé avant l'impression (règle de la fiche complète).
  $: ready = o => { const f = flow[o.id]; return !!f && !(f.active && !(f.files || []).some(x => x.kind === 'prepared' && x.state === 'published' && x.downloaded && x.canDownload && (x.downloadedByMe || isMgr()))); };
  $: can = orders.filter(ready); $: held = orders.filter(o => errs[o.id] || (flow[o.id] && !ready(o))); $: waiting = orders.some(o => !flow[o.id] && !errs[o.id]);
  $: machines = ($board || []).filter(x => x.active && !['down', 'maintenance'].includes(x.status) && orders.every(o => machineCan($machineSvcs, x.id, o.service_id) && (!o.machine_id || o.machine_id === x.id)));
  $: if (machines.length && !machines.some(x => x.id === sel)) sel = (machines.find(x => x.id === $myMachine) || machines[0]).id; else if (!machines.length) sel = '';
  $: need = can.reduce((a, o) => a + (+o.billed_meters || 0), 0); $: cur = machines.find(x => x.id === sel);
  $: name = can.length > 1 ? ordersText(can.length) : 'MD' + (can[0] || orders[0]).code;
  onMount(() => { loadBoard(true); });
  const details = o => { if (!embedded) closeModal(); openSheet(OrderSheet, { id: o.id }); };
  async function start() {
    if (busy || !sel || !can.length) return; busy = true;
    const r = await eachOrder(can, o => rpc('dtf_start_printing', { p_order: o.id, p_machine: sel })); busy = false; loadBoard();
    if (r.bad.length) { toast(r.bad.map(b => `MD${b.o.code}: ${b.msg}`).join(' · '), true); if (r.bad.some(b => b.msg.includes('طول الطباعة الفعلي'))) return details(r.bad[0].o); }
    else { toast(`سُجّل بدء طباعة ${name} على ${cur?.name || 'الآلة'}`); if (!embedded) closeModal(); }
    onDone();
  }
</script>
{#if !embedded}<div class="row between" style="margin-bottom:12px"><h2>{orders.length > 1 ? `طباعة ${ordersText(orders.length)}` : `طباعة MD${orders[0].code}`}</h2><button class="btn quiet sm" on:click={closeModal}>إغلاق</button></div>{/if}
<div class="ms" role="radiogroup" aria-label="اختر الآلة">
  {#each machines as x (x.id)}{@const len = +x.roll_length || 100}
    <button type="button" role="radio" aria-checked={sel === x.id} class:on={sel === x.id} on:click={() => (sel = x.id)}><LiquidBar value={x.roll_code ? Math.min(100, +x.roll_remaining / len * 100) : 0} h={50} label={'الفيلم الباقي على ' + x.name}><span class="in"><b dir="auto">{x.name}</b><span>{x.roll_code ? 'بقي ' + m(x.roll_remaining, 1) : 'بلا رولو'}</span></span></LiquidBar></button>
  {:else}<p class="notice warn small">{$board ? 'لا توجد آلة جاهزة لهذه الخدمة الآن.' : 'جارٍ قراءة الآلات…'}</p>{/each}
</div>
{#if cur?.roll_code && need > +cur.roll_remaining}<p class="small amber" style="margin-top:8px">المطلوب {m(need)} والرولو بقي فيه {m(cur.roll_remaining, 1)}.</p>{/if}
{#each held as o (o.id)}<div class="held"><span><b dir="ltr">MD{o.code}</b> {errs[o.id] || 'نزّل الملف الجاهز من المصمّم أولاً'}</span><button type="button" class="btn quiet sm" on:click={() => details(o)}>افتحها</button></div>{/each}
<button type="button" class="big" disabled={busy || waiting || !sel || !can.length} on:click={start}>{waiting ? 'جارٍ التحقق من الملفات…' : busy ? 'جارٍ التسجيل…' : `ابدأ طباعة ${name}`}</button>
<style>
  .ms { display: flex; flex-direction: column; gap: 8px; } .ms button { display: block; width: 100%; border-radius: 26px; box-shadow: 0 0 0 1px #2A3D32; transition: box-shadow .15s; } .ms button.on { box-shadow: 0 0 0 2px #8FF0BC; } .ms button:focus-visible { outline: 2px solid #A8E2BF; outline-offset: 3px; }
  .in { position: absolute; inset: 0; display: flex; align-items: center; gap: 10px; padding: 0 18px; font-size: 14px; text-shadow: 0 1px 4px #000c; } .in b { flex: 1; min-width: 0; font-size: 15px; text-align: right; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .held { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 10px; padding: 8px 12px; border-radius: 14px; background: #3A2D0B; font-size: 14px; }
  .big { width: 100%; min-height: 56px; margin-top: 14px; border-radius: 28px; background: #5CC98A; color: #04140B; font-size: 17px; font-weight: 700; transition: filter .15s; } .big:hover { filter: brightness(1.1); } .big:disabled { opacity: .5; cursor: not-allowed; }
</style>
