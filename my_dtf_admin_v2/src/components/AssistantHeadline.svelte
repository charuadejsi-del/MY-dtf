<script>
  // Grand titre d'une réponse : une heure, un nombre qui monte, ou une phrase courte.
  import { onMount } from 'svelte';
  import { countUp } from '../lib/assistant.js';
  export let s;
  export let live = false;
  export let color = '#26F068';
  const goal = /^[\d\s\u00a0\u202f]+([.,]\d+)?$/.test(s.value) ? Number(s.value.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.')) : null;
  const dec = (s.value.split(/[.,]/)[1] || '').length;
  const fmt = v => v.toFixed(dec).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
  let shown = s.value;
  onMount(() => { if (live && goal !== null && goal >= 13) return countUp(goal, 1200, (v, end) => (shown = end ? s.value : fmt(v))); });
  const wide = Math.max(2, s.value.length), tail = s.unit ? s.unit.length * 15 + 26 : 0;
</script>

{#if s.value}
  {#if s.label}<div class="l">{s.label}</div>{/if}
  <h2 class="v" style="font-size:clamp(44px, calc((100cqi - {tail}px) / {(wide * .62).toFixed(2)}), var(--big, 132px));--glow:{color}80"><bdi dir="ltr">{shown.replace(/ /g, '\u00a0')}</bdi>{#if s.unit}{' '}<small style="color:{color}">{s.unit}</small>{/if}</h2>
{:else}<h2 class="say">{s.label}</h2>{/if}

<style>
  .l { font-size: 25px; line-height: 1.4; font-weight: 500; margin-top: 8px; animation: rise .7s .05s cubic-bezier(.16,1,.3,1) backwards; }
  .v { line-height: 1.04; letter-spacing: -.04em; font-weight: 700; margin: 4px 0 0; white-space: nowrap; font-variant-numeric: tabular-nums; text-shadow: 0 0 44px var(--glow); animation: rise .7s .1s cubic-bezier(.16,1,.3,1) backwards; } .v small { font-size: 26px; letter-spacing: 0; font-weight: 600; }
  .say { font-size: clamp(28px, 11cqi, 46px); line-height: 1.28; font-weight: 700; margin: 8px 0 0; text-wrap: balance; animation: rise .7s .06s cubic-bezier(.16,1,.3,1) backwards; }
  @keyframes rise { from { transform: translateY(22px); opacity: 0; } } @media (prefers-reduced-motion: reduce) { .l, .v, .say { animation: none; } }
</style>
