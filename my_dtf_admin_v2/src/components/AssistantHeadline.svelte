<script>
  // Grand titre d'une réponse : une heure, un nombre qui monte, ou une phrase courte.
  import { onMount } from 'svelte';
  export let s;
  export let live = false;
  const time = /^\d{1,2}:\d{2}$/.test(s.value);
  const goal = /^[\d\s\u00a0\u202f]+([.,]\d+)?$/.test(s.value) ? Number(s.value.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.')) : null;
  const dec = (s.value.split(/[.,]/)[1] || '').length;
  const fmt = v => v.toFixed(dec).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
  let shown = s.value;
  onMount(() => {
    if (!live || goal === null || goal < 13 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t0 = performance.now(); let id;
    const f = t => { const k = Math.min(1, (t - t0) / 1200); shown = k < 1 ? fmt(goal * (1 - (1 - k) ** 4)) : s.value; if (k < 1) id = requestAnimationFrame(f); };
    shown = fmt(0); id = requestAnimationFrame(f); return () => cancelAnimationFrame(id);
  });
</script>

{#if s.value}
  <div class="h" class:time><h2 class="v"><bdi dir="ltr">{shown}</bdi>{#if s.unit}{' '}<small>{s.unit}</small>{/if}</h2>{#if s.label}<div class="l">{s.label}</div>{/if}</div>
{:else}<h2 class="say">{s.label}</h2>{/if}

<style>
  .h { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 0 26px; } .h.time { flex-direction: column-reverse; align-items: flex-start; }
  .v, .say { animation: rise .7s cubic-bezier(.16,1,.3,1) backwards; } .v { font-size: clamp(68px, 13.5cqi, 150px); line-height: 1.08; letter-spacing: -.03em; font-weight: 700; font-variant-numeric: tabular-nums; } .time .v { font-size: clamp(88px, 16cqi, 176px); line-height: 1; } .v small { font-size: .3em; letter-spacing: 0; font-weight: 600; color: #7DFFAE; }
  .l { font-size: clamp(20px, 2.9cqi, 31px); line-height: 1.4; font-weight: 500; padding-bottom: .7em; animation: rise .7s .07s cubic-bezier(.16,1,.3,1) backwards; } .time .l { padding-bottom: 0; }
  .say { font-size: clamp(31px, 5.4cqi, 60px); line-height: 1.3; font-weight: 700; max-width: 21ch; text-wrap: balance; }
  @keyframes rise { from { transform: translateY(30px); opacity: 0; } } @media (prefers-reduced-motion: reduce) { .v, .say, .l { animation: none; } }
</style>
