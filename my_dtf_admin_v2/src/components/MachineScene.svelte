<script context="module">
  import noirOn from '../assets/machines/noir-on.webp'; import noirOff from '../assets/machines/noir-off.webp'; import noirEmpty from '../assets/machines/noir-empty.webp'; import noirHead from '../assets/machines/noir-head.webp';
  import blancOn from '../assets/machines/blanc-on.webp'; import blancOff from '../assets/machines/blanc-off.webp'; import blancEmpty from '../assets/machines/blanc-empty.webp'; import blancHead from '../assets/machines/blanc-head.webp';
  import uvOn from '../assets/machines/uv-on.webp'; import uvOff from '../assets/machines/uv-off.webp'; import uvEmpty from '../assets/machines/uv-empty.webp'; import uvHead from '../assets/machines/uv-head.webp';
  import subOn from '../assets/machines/sub-on.webp'; import subOff from '../assets/machines/sub-off.webp'; import subEmpty from '../assets/machines/sub-empty.webp'; import subHead from '../assets/machines/sub-head.webp';
  export const ART = {
    noir: { on: noirOn, off: noirOff, empty: noirEmpty, head: noirHead }, blanc: { on: blancOn, off: blancOff, empty: blancEmpty, head: blancHead },
    uv: { on: uvOn, off: uvOff, empty: uvEmpty, head: uvHead }, sub: { on: subOn, off: subOff, empty: subEmpty, head: subHead },
  };
  export const sceneImage = (variant, s) => ART[variant][s.lit ? 'on' : s.film ? 'off' : 'empty'];
  // Plans du film dans l'image (projection de la caméra du modèle 3D) : sous la tête, courbe, chute, enroulement.
  const PLANES = [
    { at: 0, h: 202, m: 'matrix3d(0.44604711,-0.0022385548,0,6.570523e-05,0.075116665,0.0035764608,0,-0.00017139292,0,0,1,0,373.3504,262.2744,0,1)' },
    { at: 202, h: 165, m: 'matrix3d(0.46206303,-0.0023112312,0,6.8090864e-05,0.05663357,0.37501172,0,-7.5889257e-05,0,0,1,0,402.4576,272.4287,0,1)' },
    { at: 367, h: 500, m: 'matrix3d(0.46803029,-0.0023203335,0,6.9002769e-05,0.015756238,0.47056361,0,3.2219213e-05,0,0,1,0,417.1776,338.6105,0,1)' },
    { at: 867, h: 85, m: 'matrix3d(0.46087327,-0.0020728658,0,6.829849e-05,-0.018216472,0.40107182,0,0.00010095688,0,0,1,0,418.3168,564.7937,0,1)' },
  ];
</script>
<script>
  // La machine en 3D : lampe selon l'état, tête qui se déplace et film qui avance seulement quand elle imprime.
  import { onDestroy } from 'svelte';
  import { lightMotion } from '../lib/lightMotion.js';
  export let variant = 'noir'; export let state; export let printing = false; export let paused = false;
  export let film = null; export let zoom = 1.045; export let dx = -16; export let fit = false;
  let w = 0, h = 0, node, seen = true, light = lightMotion(), io, bad = {};
  $: k = Math.min((w || 520) * zoom / 1280, fit === 'all' && h ? h / 712 : fit && h ? (h - 30) / 640 : 9);
  $: if (node && !io && typeof IntersectionObserver !== 'undefined') { io = new IntersectionObserver(e => (seen = e[e.length - 1].isIntersecting), { rootMargin: '120px' }); io.observe(node); }
  onDestroy(() => io?.disconnect());
  $: src = sceneImage(variant, state);
</script>
<div class="scene t-{state.tone}" class:still={!seen || paused || light} bind:this={node} bind:clientWidth={w} bind:clientHeight={h} aria-hidden="true">
  <div class="cam" style="transform:translateX({dx}px) scale({k})">
    <img {src} alt="" width="1280" height="730" decoding="async"/>
    {#if (printing || paused) && film}
      <div class="ink">{#each PLANES as p, i}<div class="pl" class:first={i === 0} style="height:{p.h + 2}px;transform:{p.m}">
        <div class="strip" style="top:{-p.at}px;--h:{film.height}px;animation-duration:{(film.height / 19).toFixed(1)}s">
          {#each [0, 1] as copy}{#each film.items as t}
            {#if t.url}{#if !bad[t.url]}<img src={t.url} alt="" on:error={() => (bad = { ...bad, [t.url]: true })} style="left:{t.x}px;top:{t.y + (copy - 1) * film.height}px;width:{t.w}px;height:{t.h}px"/>{/if}
            {:else}<span class="tag n{t.tint}" style="left:{t.x}px;top:{t.y + (copy - 1) * film.height}px;width:{t.w}px;height:{t.h}px"><b dir="auto">{t.text}</b>{#if t.sub}<i dir="auto">{t.sub}</i>{/if}</span>{/if}
          {/each}{/each}
        </div></div>{/each}</div>
    {/if}
    <img class="head" class:run={printing && !paused} src={ART[variant].head} alt="" width="106" height="90" style={state.lit ? '' : 'filter:brightness(.38) saturate(.6)'}/>
    <span class="lamp" class:beat={printing || !state.lit}></span>
  </div>
</div>
<style>
  .scene { --ink: #A6B7AD; --glow: #A6B7AD44; position: absolute; inset: 0; overflow: hidden; direction: ltr; isolation: isolate; }
  .t-green { --ink: #7FE3AB; --glow: #34D39999; } .t-blue { --ink: #8DBBFF; --glow: #5B9DF977; } .t-amber { --ink: #FBBF24; --glow: #FBBF2477; } .t-red { --ink: #FF8E8E; --glow: #F05A5A99; }
  .cam { position: absolute; left: 0; top: 0; width: 1280px; height: 730px; transform-origin: 0 0; }
  .cam > img { position: absolute; left: 0; top: 0; display: block; max-width: none; }
  .ink { position: absolute; inset: 0; mix-blend-mode: multiply; opacity: .96; }
  .pl { position: absolute; left: 0; top: 0; width: 620px; overflow: hidden; transform-origin: 0 0; background: #fff; }
  .pl.first { -webkit-mask-image: linear-gradient(#0000 25%, #000 75%); mask-image: linear-gradient(#0000 25%, #000 75%); }
  .strip { position: absolute; left: 0; width: 620px; animation: feed 60s linear infinite; will-change: transform; }
  .strip img { position: absolute; object-fit: contain; max-width: none; }
  .tag { position: absolute; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; border-radius: 26px; overflow: hidden; line-height: 1.15; padding: 0 20px; }
  .tag b { font-size: 104px; font-weight: 700; white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; } .tag i { font-style: normal; font-size: 40px; font-weight: 600; white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
  .n0 { background: #0F5C38; color: #fff; } .n1 { background: #fff; color: #0F5C38; border: 9px solid #0F5C38; } .n2 { background: #111A15; color: #A8E2BF; } .n3 { background: #C9F0D8; color: #0B3A24; }
  .cam > .head { left: 372px; top: 171px; transform: translate(215.3px, -8.4px); } .still .head.run { transform: translate(60px, -2px); } .cam > .head.run { animation: head 1.7s ease-in-out infinite alternate; }
  .lamp { position: absolute; left: 757px; top: 53px; width: 26px; height: 31px; border-radius: 5px; background: var(--ink); box-shadow: 0 0 26px 10px var(--glow), 0 0 90px 34px var(--glow); }
  .beat { animation: beat 1.8s ease-in-out infinite alternate; }
  .still * { animation-play-state: paused !important; }
  @keyframes feed { to { transform: translateY(var(--h)); } }
  @keyframes head { from { transform: translate(-92.1px, 3.6px); } to { transform: translate(215.3px, -8.4px); } }
  @keyframes beat { from { opacity: .62; } }
</style>
