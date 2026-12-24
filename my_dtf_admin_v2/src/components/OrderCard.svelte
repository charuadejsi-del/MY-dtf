<script>
  // Carte d'une commande, ou d'un client qui en a plusieurs au même point : l'essentiel et le bouton de l'étape suivante.
  import { createEventDispatcher } from 'svelte';
  import { m, da, dt, dur, minsSince, num } from '../lib/fmt.js';
  import { svcName, staffName } from '../lib/store.js';
  import { gauge, isLate, nextStep, extraLine, total, sums, ordersText, initial } from '../lib/orderBoard.js';
  import { lightMotion } from '../lib/lightMotion.js';
  import Icon from './Icon.svelte';
  export let orders; export let now = Date.now(); export let live = null; export let busy = false; export let swipe = false; export let still = false;
  const go = createEventDispatcher(), light = lightMotion();
  const DOT = ['#5CC98A', '#5B9DF9', '#2DD4BF', '#FBBF24', '#F472B6', '#A78BFA', '#FB923C'];
  export let dots = {};
  $: o = orders[0]; $: many = orders.length > 1; $: step = nextStep(o, many); $: g = gauge(o, now); $: late = isLate(o, now);
  $: extra = extraLine(o, now, staffName, dt); $: s = sums(orders);
  $: bag = many && orders.every(r => r.status === 'ready_pickup' && r.delivery_mode === 'pickup');
  $: who = o.client?.full_name || o.ship_name || '—'; $: dot = x => DOT[(dots[x.service_id || 'dtf'] ?? 0) % DOT.length];
  const ago = mn => (mn < 1 ? 'الآن' : dur(mn)); $: age = x => ago((now - Date.parse(x.updated_at)) / 60000);
  const started = x => { const mn = minsSince(x.print_started_at || x.updated_at); return mn < 1 ? 'بدأت الآن' : 'منذ ' + dur(mn); };
  $: pct = live?.pct == null ? null : Math.max(0, Math.min(100, live.pct));
  // Téléphone : glisser la carte vers la gauche lance le même bouton, avec la même confirmation.
  let x0 = null, y0 = 0, dx = 0, moved = false;
  const down = e => { if (swipe && !many && !busy) { x0 = e.clientX; y0 = e.clientY; moved = false; } };
  const move = e => { if (x0 === null) return; const d = e.clientX - x0; if (!moved && Math.abs(e.clientY - y0) > Math.abs(d)) { x0 = null; dx = 0; return; } dx = Math.max(-130, Math.min(0, d)); if (dx < -6) moved = true; };
  const up = () => { if (x0 === null) return; x0 = null; const fire = dx < -96; dx = 0; if (fire) go('step', { orders, step }); };
  const openCard = () => { if (moved) { moved = false; return; } go('open', o); };
</script>
<div class="wrap" class:sw={dx < 0} data-tone={step.tone}>
  {#if dx < 0}<span class="under" aria-hidden="true"><Icon name="check" size={24}/>{step.label}</span>{/if}
  <article class="oc" class:run={o.status === 'printing'} class:many class:late class:still={still || light} class:slide={swipe} style={dx ? `transform:translateX(${dx}px)` : ''}
    on:pointerdown={down} on:pointermove={move} on:pointerup={up} on:pointercancel={() => { x0 = null; dx = 0; }}>
    {#if many}
      <div class="gh"><span class="av">{initial(who)}</span><div class="gt"><b dir="auto">{who}</b><span>{ordersText(s.n)}، {m(s.m)}، {da(s.da)}</span>{#if extra}<span class="x-{extra.tone}">{extra.t}</span>{/if}</div>
        <button type="button" class="act" disabled={busy} on:click={() => go('step', { orders, step })}>{step.label}</button></div>
      {#if bag}<button type="button" class="bg" on:click={() => go('bag', orders)}><Icon name="slip" size={16}/>وصل واحد للكيس</button>{/if}
      {#each orders as r (r.id)}<button type="button" class="gr" on:click={() => go('open', r)} title={svcName(r.service_id || 'dtf')}><b dir="ltr">MD{r.code}</b><i style="background:{dot(r)}"></i><span class="gap"></span><span>{m(r.billed_meters)}</span><b class="pr">{da(total(r))}</b><span class="ag" class:late={isLate(r, now)}>{age(r)}</span></button>{/each}
    {:else}
      {#if pct !== null}<span class="liq" style="width:{pct}%" aria-hidden="true"><svg class:light viewBox="0 0 14 200" width="14" height="224" preserveAspectRatio="none"><path d="M14 0 H8 C8 8 2 16 2 25 S8 42 8 50 S2 66 2 75 S8 92 8 100 S2 116 2 125 S8 142 8 150 S2 166 2 175 S8 192 8 200 H14z"/></svg></span>{/if}
      <button type="button" class="hit" aria-label={`فتح MD${o.code}، ${who}`} on:click={openCard}></button>
      <div class="bd">
        <div class="r1"><b dir="ltr">MD{o.code}</b><i style="background:{dot(o)}"></i><span dir="auto">{svcName(o.service_id || 'dtf')}</span></div>
        <b class="who" dir="auto">{who}</b>
        <div class="r3"><b>{m(o.billed_meters)}</b><b class="pr">{da(total(o))}</b><span title={o.delivery_mode === 'pickup' ? 'استلام من الورشة' : o.ship_wilaya || 'توصيل'}><Icon name={o.delivery_mode === 'pickup' ? 'shop' : 'truck'} size={14}/><span>{o.delivery_mode === 'pickup' ? 'من الورشة' : o.ship_wilaya || 'توصيل'}</span></span></div>
        {#if extra}<span class="ex x-{extra.tone}">{extra.t}</span>{/if}
      </div>
      <div class="side">
        {#if o.status === 'printing'}<span class="mc"><b dir="auto">{live?.machine || 'قيد الطباعة'}</b>{pct === null ? started(o) : num(Math.floor(pct) + '%') + (live.eta == null ? '' : '، بقي ' + dur(Math.max(1, live.eta / 60)))}</span>
        {:else}<span class="age">{age(o)}{#if g}<span class="drop d-{g.tone}" aria-hidden="true"><span><span style="height:{g.p}%"></span></span></span>{/if}</span>{/if}
        <button type="button" class="act" disabled={busy} on:click={() => go('step', { orders, step })}>{step.label}</button>
      </div>
    {/if}
  </article>
</div>
<style>
  .bg { display: flex; align-items: center; justify-content: center; gap: 7px; width: calc(100% - 20px); min-height: 38px; margin: 0 10px 8px; border: 1px dashed #5CC98A; border-radius: 19px; background: #143A2680; color: #A8E2BF; font-size: 14px; font-weight: 600; } .bg:hover { background: #1F6B42; color: #fff; }
  .wrap { position: relative; border-radius: 17px; min-width: 0; } .sw { background: #5CC98A; color: #04140B; } .sw[data-tone='warn'] { background: #F59A4B; } .sw[data-tone='soft'] { background: #1F4632; color: #C6F2D8; }
  .under { position: absolute; top: 0; bottom: 0; right: 20px; width: 66px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; font-size: 14px; font-weight: 700; text-align: center; }
  .oc { position: relative; overflow: hidden; display: flex; align-items: center; gap: 9px; min-width: 0; padding: 8px 14px 8px 8px; border: 1px solid #2C4437; border-radius: 17px; background: linear-gradient(180deg, #1A2C22, #111C16); color: var(--text); transition: border-color .2s, transform .22s; animation: land .5s cubic-bezier(.2, 1.2, .4, 1); }
  .oc:hover { border-color: #5CC98A; } .slide { touch-action: pan-y; } .still { animation: none; }
  @keyframes land { from { transform: translateY(-22px) scale(.96); opacity: 0; } }
  .hit { position: absolute; inset: 0; border-radius: 17px; } .hit:focus-visible { outline: 2px solid #A8E2BF; outline-offset: -3px; }
  .bd { position: relative; flex: 1; min-width: 0; pointer-events: none; white-space: nowrap; } i { flex: none; width: 8px; height: 8px; border-radius: 50%; }
  .r1 { display: flex; align-items: center; gap: 7px; } .r1 b { font-size: 17px; color: #C6F2D8; line-height: 1.35; } .r1 > span { flex: 1; min-width: 0; font-size: 13px; color: #C3D1C9; overflow: hidden; text-overflow: ellipsis; text-align: right; }
  .who { display: block; font-size: 15px; font-weight: 600; line-height: 1.5; overflow: hidden; text-overflow: ellipsis; text-align: right; }
  .r3 { display: flex; align-items: center; gap: 9px; font-size: 14px; } .r3 b { font-weight: 600; } .pr { color: #5CC98A; } .r3 > span { display: flex; align-items: center; gap: 4px; min-width: 0; font-size: 13px; color: #C3D1C9; } .r3 > span :global(svg) { flex: none; } .r3 > span > span { overflow: hidden; text-overflow: ellipsis; }
  .ex { display: block; font-size: 13px; overflow: hidden; text-overflow: ellipsis; } .x-red { color: #FF8E8E; } .x-violet { color: #CFC2FF; } .x-teal { color: #7FEBDC; } .x-green { color: #8FF0BC; } .x-muted { color: #B8C7BE; }
  .side { position: relative; flex: none; width: 78px; display: flex; flex-direction: column; gap: 6px; pointer-events: none; } .side .act { pointer-events: auto; }
  .age { display: flex; align-items: center; justify-content: center; gap: 6px; font-size: 13px; font-weight: 600; color: #A6B7AD; white-space: nowrap; } .late .age, .ag.late { color: #FF8E8E; }
  .drop { flex: none; width: 17px; height: 17px; border-radius: 0 50% 50% 50%; transform: rotate(45deg); overflow: hidden; background: #08110C; box-shadow: 0 0 0 1.5px var(--g); --g: #34D399; } .d-amber { --g: #FBBF24; } .d-red { --g: #F05A5A; } .drop > span { position: absolute; inset: -4px; transform: rotate(-45deg); } .drop > span > span { position: absolute; left: 0; right: 0; bottom: 0; background: var(--g); }
  .drop { position: relative; }
  .act { min-height: 44px; padding: 0 6px; border-radius: 15px; background: #5CC98A; color: #04140B; font-size: 14px; font-weight: 700; line-height: 1.2; text-align: center; transition: filter .15s, transform .12s; } .act:hover { filter: brightness(1.12); } .act:active { transform: scale(.97); } .act:disabled { opacity: .5; cursor: progress; } .act:focus-visible { outline: 2px solid #A8E2BF; outline-offset: 2px; }
  [data-tone='soft'] .act { background: #1F4632; color: #C6F2D8; } [data-tone='warn'] .act { background: #F59A4B; color: #1E0F02; }
  .run { flex-wrap: wrap; } .run .side { width: 100%; flex-direction: row; align-items: center; gap: 10px; } .run .act { flex: 1; min-height: 38px; } .mc { flex: none; max-width: 62%; font-size: 13px; line-height: 1.4; color: #FFF1E6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .mc b { display: block; font-weight: 600; overflow: hidden; text-overflow: ellipsis; text-align: right; } .run .pr { color: #FFD9B8; } .run .r1 > span, .run .r3 > span { color: #FFEBDD; }
  .liq { position: absolute; top: 0; bottom: 0; right: 0; background: linear-gradient(270deg, #7A3B0F, #B3570F); transition: width 1s linear; } .liq svg { position: absolute; left: -12px; top: 0; animation: tide 3.4s linear infinite; } .liq svg.light { animation: none; } .liq path { fill: #B3570F; } @keyframes tide { to { transform: translateY(-25%); } }
  .many { display: block; padding: 0; border-color: #38634C; border-radius: 18px; background: linear-gradient(180deg, #1B3226, #111C16 60%); }
  .gh { display: flex; align-items: center; gap: 10px; padding: 8px; } .av { flex: none; width: 34px; height: 34px; border-radius: 50%; background: #2FA46333; color: #A8E2BF; display: grid; place-items: center; font-weight: 700; } .gt { flex: 1; min-width: 0; } .gt b, .gt span { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: right; } .gt b { font-size: 15px; font-weight: 600; } .gt span { font-size: 13px; color: #B8C7BE; } .gt span.x-red { color: #FF8E8E; } .gt span.x-teal { color: #7FEBDC; } .gt span.x-green { color: #8FF0BC; } .gh .act { flex: none; padding: 0 14px; }
  .gr { width: 100%; min-height: 40px; display: flex; align-items: center; gap: 9px; padding: 3px 14px 3px 12px; border-top: 1px solid #24372B; font-size: 14px; white-space: nowrap; transition: background .15s; } .gr:hover { background: #ffffff12; } .gr > b:first-child { color: #C6F2D8; } .gap { flex: 1; } .gr .pr { min-width: 74px; font-weight: 600; text-align: left; } .ag { min-width: 48px; font-size: 13px; color: #A6B7AD; text-align: left; }
  @container (max-width: 300px) { .oc { flex-wrap: wrap; } .many { flex-wrap: nowrap; } .bd { flex: 1 1 100%; } .side { width: 100%; flex-direction: row; align-items: center; gap: 10px; } .act { min-height: 38px; } .side .act { flex: 1; } .gh { flex-wrap: wrap; } .gh .act { flex: 1 1 100%; } .gr { gap: 7px; padding: 3px 10px; font-size: 13px; } .gr .pr { min-width: 0; } .ag { display: none; } .gt span { white-space: normal; } }
  @container (max-width: 215px) { .r3 { gap: 7px; } .r3 > span > span { display: none; } .gr { gap: 5px; padding: 3px 8px; font-size: 12.5px; } .gr i { display: none; } }
  @media (prefers-reduced-motion: reduce) { .oc, .liq svg { animation: none; } .oc, .liq { transition: none; } }
</style>
