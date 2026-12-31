<script>
  // Vue « قائمة » et archive : une ligne par commande, la plus urgente d'abord.
  import { createEventDispatcher } from 'svelte';
  import { m, da, dt, dur, STATUS } from '../lib/fmt.js';
  import { svcName } from '../lib/store.js';
  import { STAGES } from '../lib/adminViews.js';
  import { TANK, stageIndex, nextStep, isLate, total } from '../lib/orderBoard.js';
  export let rows = []; export let archive = false; export let now = Date.now(); export let busy = {};
  const go = createEventDispatcher(), tank = o => TANK[STAGES[stageIndex(o.status)]?.id];
</script>
<div class="tw"><table>
  <thead><tr><th scope="col">الطلبية</th><th scope="col">الزبون</th><th scope="col">الخدمة</th><th scope="col">الأمتار</th><th scope="col">المبلغ</th>{#if archive}<th scope="col">المدفوع</th><th scope="col">الحالة</th><th scope="col">التاريخ</th>{:else}<th scope="col">التسليم</th><th scope="col">منذ</th><th scope="col">الخطوة التالية</th>{/if}</tr></thead>
  <tbody>{#each rows as o (o.id)}{@const s = nextStep(o)}
    <tr on:click={() => go('open', o)}><th scope="row"><button type="button" dir="ltr">MD{o.code}</button></th><td class="c"><b dir="auto">{o.client?.full_name || o.ship_name || '—'}</b>{#if archive && o.client?.phone}<small dir="ltr">{o.client.phone}</small>{/if}</td><td class="mut" dir="auto">{svcName(o.service_id || 'dtf')}</td><td>{m(o.billed_meters)}</td><td class="g">{da(total(o))}</td>
      {#if archive}<td>{da(o.amount_paid)}</td><td><span class="st" class:bad={o.status !== 'delivered'}>{STATUS[o.status]?.[0]}{o.client?.trusted ? '، مميّز' : ''}</span></td><td class="mut">{dt(o.created_at)}</td>
      {:else}<td class="mut">{o.delivery_mode === 'pickup' ? 'استلام من الورشة' : o.ship_wilaya || 'توصيل'}</td><td class:late={isLate(o, now)}>{dur(Math.max(0, (now - Date.parse(o.updated_at)) / 60000))}</td><td><div class="nx2"><span class="st" style="background:{tank(o)?.c2};color:{tank(o)?.ink}">{STATUS[o.status]?.[0]}</span><button type="button" class="act {s.tone}" disabled={busy[o.id]} on:click|stopPropagation={() => go('step', { orders: [o], step: s })}>{s.label}</button></div></td>{/if}</tr>
  {/each}</tbody>
</table>{#if !rows.length}<div class="empty">{archive ? 'الأرشيف فارغ' : 'لا توجد طلبيات في هذا العرض'}</div>{/if}</div>
<style>
  .tw { overflow-x: auto; border: 1px solid #24372B; border-radius: 22px; background: #0F1914; } table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 15px; text-align: right; }
  thead th { padding: 12px 10px; border: 0; } th:first-child { padding-right: 18px; } tbody tr { cursor: pointer; transition: background .15s; } tbody tr:hover { background: #ffffff0d; }
  tbody th, td { padding: 6px 10px; border: 0; border-top: 1px solid #1F2E25; font-weight: 600; white-space: nowrap; } tbody th button { min-height: 42px; font-weight: 700; font-size: 16px; color: #C6F2D8; } .c { white-space: normal; min-width: 150px; } .c small { display: block; font-size: 13px; color: #A6B7AD; text-align: right; } .mut { color: #C3D1C9; font-weight: 400; } .g { color: #5CC98A; } .late { color: #FF8E8E; }
  .st { display: inline-block; padding: 4px 13px; border-radius: 13px; background: #14402B; color: #8FF0BC; font-size: 13px; font-weight: 600; } .st.bad { background: #4A1B1B; color: #FFC9C9; } .nx2 { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .act { min-width: 84px; min-height: 40px; padding: 0 12px; border-radius: 14px; background: #5CC98A; color: #04140B; font-size: 14px; font-weight: 700; text-align: center; } .act.soft { background: #1F4632; color: #C6F2D8; } .act.warn { background: #F59A4B; color: #1E0F02; } .act:hover { filter: brightness(1.12); } .act:disabled { opacity: .5; } button:focus-visible { outline: 2px solid #A8E2BF; outline-offset: 2px; }
</style>
