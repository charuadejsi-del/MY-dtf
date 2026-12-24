<script>
  // Commandes d'une étape de la chaîne, la plus ancienne d'abord. À l'étape « جديدة » : remise au graphiste.
  import { onMount } from 'svelte';
  import { sb, q, rpc, errMsg } from '../lib/sb.js';
  import { staff, isMgr, toast, closeSheet, openSheet, liveTick } from '../lib/store.js';
  import { m, num, dur, minsSince } from '../lib/fmt.js';
  import { ordersText } from '../lib/orderBoard.js';
  import OrderSheet from './OrderSheet.svelte';
  export let title = ''; export let items = []; export let fresh = false;
  let to = '', busy = false, load = {}, done = [];
  $: list = [...items].filter(o => !done.includes(o.id)).sort((a, b) => new Date(a.updated_at) - new Date(b.updated_at));
  $: designers = $staff.filter(s => s.role === 'designer' && s.active);
  $: free = list.filter(o => !o.needs_confirmation && !o.designer_id);
  const name = id => designers.find(d => d.id === id)?.full_name || '';
  onMount(async () => {
    if (!fresh || !isMgr() || !designers.length) return;
    try {
      const [work, att] = await Promise.all([q(sb.from('dtf_orders').select('designer_id').eq('status', 'in_design')), q(sb.from('dtf_attendance').select('user_id').is('clock_out', null))]);
      load = Object.fromEntries(designers.map(d => [d.id, { n: work.filter(x => x.designer_id === d.id).length, here: att.some(a => a.user_id === d.id) }]));
      to = [...designers].sort((a, b) => load[b.id].here - load[a.id].here || load[a.id].n - load[b.id].n)[0]?.id || '';
    } catch (e) { toast(errMsg(e), true); }
  });
  async function give(orders) {
    if (busy || !to) return; busy = true;
    let ok = 0;
    for (const o of orders) { try { await rpc('dtf_assign_designer', { p_order: o.id, p_designer: to }); done = [...done, o.id]; ok++; } catch (e) { toast('MD' + o.code + ': ' + errMsg(e), true); } }
    busy = false; if (ok) { toast(ok === 1 ? 'حُوّلت الطلبية إلى ' + name(to) : 'حُوّلت ' + ordersText(ok) + ' إلى ' + name(to)); liveTick.update(n => n + 1); if (items.every(o => done.includes(o.id))) closeSheet(); }
  }
</script>
<div class="row between"><h2>{title} <span class="muted">{num(list.length)}</span></h2><button class="btn quiet sm" on:click={closeSheet}>إغلاق</button></div>
{#if fresh && isMgr() && free.length && designers.length}
  <div class="give"><label for="sg-d">حوّلها إلى المصمّم</label><select id="sg-d" bind:value={to}>{#each designers as d}<option value={d.id}>{d.full_name}{load[d.id] ? `، ${load[d.id].here ? 'حاضر' : 'غائب'}، ${load[d.id].n} عنده` : ''}</option>{/each}</select>
    <button class="btn block" disabled={busy || !to} on:click={() => give(free)}>{free.length === 1 ? 'حوّل الطلبية' : 'حوّلها كلها'} ({free.length})</button></div>
{/if}
{#each list as o (o.id)}
  <button type="button" class="o" on:click={() => openSheet(OrderSheet, { id: o.id })}><b dir="ltr">MD {o.code}</b><span class="grow"><span dir="auto">{o.client?.full_name || 'بدون اسم'}</span><small>{m(o.billed_meters, 1)}{o.needs_confirmation ? '، تنتظر تأكيد الزبون' : ''}</small></span><i>{dur(minsSince(o.updated_at))}</i></button>
{:else}<div class="empty">لا توجد طلبيات في هذه المرحلة</div>{/each}
<a class="all" href="#orders" on:click={closeSheet}>صفحة الطلبيات كاملة</a>
<style>
  .give { margin: 14px 0; padding: 14px; border-radius: 18px; background: #13231A; } .give label { margin-top: 0; } .give .btn { margin-top: 10px; }
  .o { display: flex; align-items: center; gap: 14px; width: 100%; min-height: 62px; padding: 8px 4px; border-bottom: 1px solid var(--line); text-align: right; border-radius: 10px; } .o:hover { background: #ffffff0a; } .o > b { flex: none; min-width: 74px; font-size: 16px; } .grow { min-width: 0; } .o small { display: block; color: var(--muted); font-size: 13px; } .o i { font-style: normal; font-size: 14px; color: var(--muted); }
  .all { display: grid; place-items: center; min-height: 48px; margin-top: 14px; border-radius: 14px; background: #1D3A2A; color: var(--accent3); font-weight: 600; }
</style>
