<script>
  import { lightMotion } from '../lib/lightMotion.js';
  const light = lightMotion();
  // Tube de liquide : avancement de l'impression, bord qui ondule.
  export let value = null; export let old = false; export let h = 30; export let label = 'تقدم الطباعة';
  $: v = value == null ? 0 : Math.max(0, Math.min(100, value));
</script>
<div class="tube" class:light class:old style="height:{h}px" role="progressbar" aria-label={label} aria-valuemin="0" aria-valuemax="100" aria-valuenow={value == null ? undefined : Math.round(v)}>
  {#if v > 0}<div class="fill" style="width:{v}%"><svg viewBox="0 0 14 200" width="14" preserveAspectRatio="none" aria-hidden="true"><path d="M14 0 H8 C8 8 2 16 2 25 S8 42 8 50 S2 66 2 75 S8 92 8 100 S2 116 2 125 S8 142 8 150 S2 166 2 175 S8 192 8 200 H14z"/></svg><i></i></div>{/if}
  <slot/>
</div>
<style>
  .tube { position: relative; border-radius: 99px; overflow: hidden; background: #0A140E; box-shadow: inset 0 2px 6px #0009, inset 0 0 0 1px #2A3D32; }
  .fill { --c: #3FC27E; position: absolute; top: 0; bottom: 0; right: 0; background: linear-gradient(270deg, #1C7A49, var(--c)); transition: width 1s linear; }
  .old .fill { --c: #5A4C22; background: #5A4C22; }
  svg { position: absolute; left: -12px; top: 0; height: 260px; animation: tide 3.4s linear infinite; } path { fill: var(--c); } .old svg, .light svg { animation: none; }
  i { position: absolute; inset: 0 0 55% 0; background: linear-gradient(180deg, #ffffff38, #ffffff00); }
  @keyframes tide { to { transform: translateY(-25%); } }
</style>
