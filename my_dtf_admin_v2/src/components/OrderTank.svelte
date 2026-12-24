<script>
  // Cuve d'une étape : le liquide monte avec le nombre de commandes, le tuyau coule vers l'étape suivante.
  import { m, da, num } from '../lib/fmt.js';
  import { TANK } from '../lib/orderBoard.js';
  import { lightMotion } from '../lib/lightMotion.js';
  import Icon from './Icon.svelte';
  export let s; export let stat; export let late = 0; export let level = 2; export let slim = false; export let mini = false; export let picked = false; export let alone = false;
  const light = lightMotion();
  $: c = TANK[s.id];
</script>
<button type="button" class="tank" class:slim class:mini class:alone class:picked class:light class:dry={!stat.n} aria-pressed={picked} aria-label={`${s.title}، ${stat.n}`} on:click
  style="--c0:{c.c0};--c1:{c.c1};--c2:{c.c2};--ink:{c.ink};--edge:{c.edge}">
  <span class="lq" style="height:{level}%"><svg class="wv w2" viewBox="0 0 400 20" preserveAspectRatio="none" aria-hidden="true"><path d="M0 10 Q 25 0 50 10 T 100 10 T 150 10 T 200 10 T 250 10 T 300 10 T 350 10 T 400 10 V 40 H 0 Z"/></svg><svg class="wv" viewBox="0 0 400 20" preserveAspectRatio="none" aria-hidden="true"><path d="M0 10 Q 25 0 50 10 T 100 10 T 150 10 T 200 10 T 250 10 T 300 10 T 350 10 T 400 10 V 40 H 0 Z"/><path class="ln" d="M0 10 Q 25 0 50 10 T 100 10 T 150 10 T 200 10 T 250 10 T 300 10 T 350 10 T 400 10"/></svg>{#if stat.n && !mini && !light}<i style="right:18%"></i><i class="b" style="right:41%"></i><i class="c" style="right:63%"></i><i class="d" style="right:82%"></i>{/if}</span>
  <span class="glass"></span><span class="rim"></span>
  {#if mini}<b class="n">{num(stat.n)}</b><span class="ic"><Icon name={s.icon} size={19}/></span>
  {:else if slim}<span class="mid"><Icon name={s.icon} size={20}/><b>{num(stat.n)}</b><small>{s.title}</small></span>
  {:else}<span class="top"><span class="t"><Icon name={s.icon} size={21}/><span>{s.title}</span></span><b>{num(stat.n)}</b></span>
    <span class="bot" class:two={late}><span>{m(stat.m)}<span class="dd">، {da(stat.da)}</span></span>{#if late}<em>{num(late)} متأخرة</em>{/if}</span>{/if}
</button>
<style>
  .tank { position: relative; display: block; width: 100%; height: 128px; overflow: hidden; border-radius: 21px 21px 0 0; background: linear-gradient(180deg, #0A1510, color-mix(in srgb, var(--c2) 34%, #0A1510)); color: #fff; text-align: right; transition: filter .15s; isolation: isolate; }
  .tank:hover { filter: brightness(1.1); } .alone { border-radius: 21px; }
  .lq { position: absolute; left: 0; right: 0; bottom: 0; background: radial-gradient(120% 90% at 50% 0, var(--c0), var(--c1) 45%, var(--c2)); box-shadow: inset 26px 0 26px -20px #0009, inset -26px 0 26px -20px #0009; transform-origin: 50% 100%; transition: height .9s cubic-bezier(.3, 1.35, .5, 1); }
  .wv { position: absolute; left: 0; width: 200%; height: 12px; top: -11px; fill: var(--c0); animation: drift 9s linear infinite; } .w2 { height: 17px; top: -16px; fill: var(--c1); opacity: .6; animation: drift 14s linear infinite reverse; }
  .ln { fill: none; stroke: #ffffff80; stroke-width: 1.6; vector-effect: non-scaling-stroke; }
  .light .wv, .light .w2 { animation: none; }
  i { position: absolute; bottom: 4px; width: 7px; height: 7px; border-radius: 50%; background: #ffffff38; animation: bub 5s ease-in infinite; } i.b { width: 5px; height: 5px; animation-delay: 1.7s; } i.c { width: 9px; height: 9px; animation-delay: 3.1s; } i.d { width: 5px; height: 5px; animation: bub 3.8s 2.4s ease-in infinite; }
  .glass { position: absolute; top: 12px; bottom: 12px; right: 6px; width: 5px; border-radius: 5px; background: linear-gradient(180deg, #ffffff4d, #ffffff12); }
  .rim { position: absolute; inset: 0; border-radius: inherit; box-shadow: inset 0 9px 12px -9px #ffffff52; } .picked .rim { box-shadow: inset 0 0 0 3px var(--ink), inset 0 9px 12px -9px #ffffff52; }
  .top { position: absolute; top: 13px; right: 18px; left: 16px; display: flex; align-items: flex-start; gap: 8px; text-shadow: 0 1px 5px #000c; } .t { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; font-size: 16px; font-weight: 700; line-height: 1.25; } .t :global(svg) { flex: none; color: var(--ink); } .top > b { font-size: 46px; font-weight: 600; line-height: .95; }
  .bot { position: absolute; right: 18px; left: 16px; bottom: 11px; display: flex; align-items: center; gap: 8px; text-shadow: 0 1px 4px #000c; } .bot > span { flex: 1; min-width: 0; font-size: 14px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } em { flex: none; font-style: normal; font-size: 13px; font-weight: 600; padding: 2px 11px; border-radius: 12px; background: #B92C2C; text-shadow: none; white-space: nowrap; }
  .tank { container-type: inline-size; } @container (max-width: 245px) { .two .dd { display: none; } }
  .mid { position: absolute; top: 13px; left: 4px; right: 4px; display: flex; flex-direction: column; align-items: center; gap: 3px; text-align: center; text-shadow: 0 1px 4px #000d; } .mid b { font-size: 28px; font-weight: 600; line-height: 1.1; } .mid small { font-size: 13px; font-weight: 600; line-height: 1.25; } .dry .mid { color: var(--ink); }
  .mini { height: 96px; border-radius: 18px; border: 1px solid var(--edge); } .mini .wv { height: 7px; top: -6px; } .mini .n { position: absolute; left: 0; right: 0; top: 10px; text-align: center; font-size: 27px; font-weight: 600; line-height: 1; text-shadow: 0 1px 4px #000c; } .mini .ic { position: absolute; left: 0; right: 0; bottom: 8px; display: grid; place-items: center; } .mini .glass { top: 10px; bottom: 10px; right: 5px; width: 4px; }
  @keyframes drift { to { transform: translateX(-50%); } } @keyframes bub { to { transform: translateY(-62px); opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .wv, .w2, i { animation: none; } .lq { transition: none; } }
</style>
