<script>
  import { shortName } from '../lib/serviceName.js';
  import { t as _t } from '../lib/i18n.js';
  import { orders, services } from '../lib/store.js';
  import { cachedOrders } from '../lib/api.js';
  import { da, m, num, chain } from '../lib/fmt.js';
  import { stateOf, dueOf, DONE } from '../lib/state.js';
  import { pics, wantPics } from '../lib/pics.js';
  import { printing } from '../lib/shell.js';
  import { view } from '../lib/view.js';
  import { normalizeNumericText } from '../lib/numericInput.js';
  import FilmStrip from '../components/FilmStrip.svelte';
  import ObjectRequests from '../components/ObjectRequests.svelte';
  import MissingFiles from '../components/MissingFiles.svelte';
  export let param = '';
  const F = [['all', _t('الكل')], ['open', _t('الجارية')], ['ready', _t('جاهزة')], ['past', _t('السابقة')]];
  let f = 'all', term = '', shown = 14;
  $: source = $orders.length ? $orders : cachedOrders();
  $: weight = o => (o.status === 'printing' ? 0 : o.status === 'ready_pickup' ? 1 : DONE.includes(o.status) ? 3 : 2);
  $: found = source.filter(o => (f === 'all' || (f === 'open' ? !DONE.includes(o.status) && o.status !== 'ready_pickup' : f === 'ready' ? o.status === 'ready_pickup' : DONE.includes(o.status))) && (!term || String(o.code).includes(term)));
  $: list = [...found].sort((a, b) => weight(a) - weight(b) || (b.created_at > a.created_at ? 1 : -1)).slice(0, shown);
  $: wantPics(list);
  $: due = source.filter(o => o.status !== 'rejected').reduce((s, o) => s + dueOf(o), 0);
  $: svcName = o => shortName($services.find(v => v.id === (o.service_id || 'dtf')));
  $: act = o => (o.status === 'ready_pickup' ? _t('كود الاستلام') : o.status === 'printing' ? _t('شاهدها تُطبع') : _t('التفاصيل'));
  const more = e => { const b = e.currentTarget; if (b.scrollTop + b.clientHeight > b.scrollHeight - 500 && shown < found.length) shown += 12; };
</script>
<div class="vs page" class:wide={$view.wide} on:scroll={more}>
  <div class="top"><h1>{_t`طلبياتي`}</h1>
    <div class="mid"><div class="fil" role="group" aria-label={_t`تصفية`}>{#each F as [id, t]}<button class="b tag" class:on={f === id} aria-pressed={f === id} on:click={() => { f = id; shown = 14; }}>{t}</button>{/each}</div>
      <input class="fld" aria-label={_t`ابحث برقم الطلبية`} placeholder={_t`ابحث برقم الطلبية`} inputmode="numeric" value={term} on:input={e => (term = normalizeNumericText(e.currentTarget.value).replace(/\D/g, '').slice(0, 6))} /></div>
    <p class="due">{_t`الباقي عليك`}<b>{da(due)}</b></p></div>
  <MissingFiles />
  <div class="grid0">{#each list as o, i (o.id)}{@const s = stateOf(o)}{@const live = o.status === 'printing'}
    <a class="strip in" class:big={live && $view.wide} style="--h:{(live && $view.wide ? 236 : $view.wide ? 184 : 138) / 16}rem;animation-delay:{Math.min(i, 8) * .04}s" href={'#/order/' + o.id}>
      <span class="ph"><FilmStrip pics={$pics[o.id] || []} service={o.service_id || 'dtf'} {live} /><i class="scrim" aria-hidden="true"></i></span>
      <span class="tx"><b dir="ltr">MD {o.code}</b><em style="color:{s.c}">{s.t}{live && $printing?.id === o.id && $printing.pct != null ? _t('، ') + num(Math.round($printing.pct) + '%') : ''}</em><small>{o.order_type === 'products' ? chain(_t('منتجات'), da(+o.print_amount + +o.delivery_fee)) : chain(svcName(o), m(o.billed_meters), da(+o.print_amount + +o.delivery_fee))}</small></span>
      <span class="act" class:green={o.status === 'ready_pickup'}>{act(o)}</span></a>
  {:else}<p class="none">{source.length ? _t('لا توجد طلبية هنا.') : _t('أول طلبية لك تبدأ بملف واحد.')}<a class="b go" href="#/">{_t`اطبع الآن`}</a></p>{/each}</div>
  <ObjectRequests />
</div>
<style>
  .page { position: absolute; inset: 0; padding: 7rem 4.5rem 3rem; } .top { display: flex; align-items: flex-end; justify-content: space-between; gap: 1.25rem; } h1 { margin: 0; font-size: 4rem; font-weight: 800; line-height: 1.2; }
  .mid { display: flex; align-items: center; gap: .875rem; margin-bottom: .625rem; } .fil { display: flex; gap: .375rem; } .fil .tag { height: 3.25rem; padding: 0 1.5rem; border-radius: 1.625rem; font-size: 1.0625rem; } .mid .fld { width: 15.625rem; height: 3.25rem; }
  .due { margin: 0 0 .5rem; font-size: 1.0625rem; line-height: 1.3; color: #D2E6D7; text-align: end; } .due b { display: block; font-size: 2rem; font-weight: 800; color: #FFD24D; white-space: nowrap; }
  .grid0 { display: grid; grid-template-columns: 1fr 1fr; gap: 1.125rem; margin: 1.625rem 0; } .strip { position: relative; display: block; height: var(--h); border-radius: 3.25rem; overflow: hidden; background: #0A2414; color: #fff; } .big { grid-column: 1 / -1; }
  .ph { position: absolute; inset: 0; } .strip:hover .ph :global(.row) { transform: translateX(14px) scale(1.03); }
  .scrim { position: absolute; inset: 0; border-radius: 3.25rem; background: linear-gradient(to left, #04140A 34%, rgba(4,20,10,.72) 48%, transparent 68%); box-shadow: inset 1.5px 1.5px 1px -1px rgba(255,255,255,.7), inset -1.5px -1.5px 1px -1px rgba(255,255,255,.4); } .big .scrim { background: linear-gradient(to left, #04140A 52%, rgba(4,20,10,.6) 60%, transparent 72%); }
  .tx { position: absolute; right: 2.5rem; top: 50%; max-width: 52%; transform: translateY(-50%); line-height: 1.45; } .tx b { display: block; font-size: 2rem; font-weight: 800; line-height: 1.25; } :global([dir=rtl]) .tx b { text-align: right; } .big .tx b { font-size: 2.625rem; } .tx em { display: block; font-style: normal; font-size: 1.25rem; font-weight: 700; } .tx small { display: block; font-size: 1.0625rem; color: #D2E6D7; }
  .act { position: absolute; left: 1.875rem; bottom: 1.625rem; height: 3.25rem; padding: 0 1.5rem; border-radius: 1.625rem; background: #fff; color: #04331A; font-size: 1.0625rem; font-weight: 700; line-height: 3.25rem; box-shadow: 0 8px 24px rgba(0,0,0,.35); } .act.green { background: #0B7F17; color: #fff; }
  .none { grid-column: 1 / -1; display: grid; justify-items: center; gap: 1.25rem; margin: 6.25rem 0; font-size: 1.25rem; color: #D2E6D7; } .none .go { display: grid; place-items: center; height: 4.125rem; padding: 0 2.75rem; border-radius: 2.0625rem; font-size: 1.25rem; font-weight: 700; }
  .page:not(.wide) { padding: calc(1.625rem + env(safe-area-inset-top)) 1rem calc(6.875rem + env(safe-area-inset-bottom)); } .page:not(.wide) > :global(*) { max-width: 35rem; margin-inline: auto; }
  .page:not(.wide) .top { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: .75rem; } .page:not(.wide) h1 { font-size: 2.25rem; } .page:not(.wide) .due { grid-area: 1 / 2; font-size: .875rem; margin: 0; } .page:not(.wide) .due b { font-size: 1.25rem; } .page:not(.wide) .mid { grid-column: 1 / -1; display: grid; gap: .5rem; margin: 0; } .page:not(.wide) .fil { display: grid; grid-template-columns: repeat(4, 1fr); } .page:not(.wide) .fil .tag { justify-content: center; height: 2.875rem; padding: 0; font-size: .9375rem; } .page:not(.wide) .mid .fld { width: 100%; height: 2.875rem; font-size: .9375rem; }
  .page:not(.wide) .grid0 { grid-template-columns: 1fr; gap: 1.25rem; margin: 1.125rem auto; } .page:not(.wide) .strip { --h: max(8.625rem, min(30vw, 11rem)) !important; height: auto; border-radius: 0; background: none; overflow: visible; } .page:not(.wide) .ph { position: relative; display: block; height: var(--h); border-radius: 2.375rem; overflow: hidden; } .page:not(.wide) .scrim { border-radius: 2.375rem; background: linear-gradient(to left, rgba(4,20,10,.55), transparent 40%); }
  .page:not(.wide) .tx { position: static; display: grid; grid-template-columns: 1fr auto; max-width: none; margin: .625rem .625rem 0; transform: none; } .page:not(.wide) .tx b { font-size: 1.3125rem; } .page:not(.wide) .tx em { font-size: 1rem; } .page:not(.wide) .tx small { grid-row: 1 / 3; grid-column: 2; align-self: center; font-size: .9375rem; } .page:not(.wide) .act { bottom: auto; top: calc(var(--h) - 3.375rem); left: .875rem; height: 2.625rem; padding: 0 1.125rem; font-size: .9375rem; line-height: 2.625rem; }
</style>
