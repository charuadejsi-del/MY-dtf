<script>
  // Jauge ronde à liquide : le niveau monte avec la valeur. Purement visuel, aucune règle métier.
  export let t = '', n = '', s = '', level = 0, tone = 'g', size = 118, title = '';
  $: lv = Math.max(.06, Math.min(1, +level || 0));
</script>

<button class="g {tone}" style="--s:{size}px" {title} aria-label="{t}: {n} {s}" on:click>
  <span class="liq" style="transform:translateY({100 - lv * 100}%)" aria-hidden="true">
    <svg viewBox="0 0 2400 60" preserveAspectRatio="none"><path d="M0 30Q150 2 300 30T600 30T900 30T1200 30T1500 30T1800 30T2100 30T2400 30V60H0z"/></svg><i></i>
  </span>
  <span class="tx"><small>{t}</small><b dir="ltr">{n}</b><em dir="auto">{s}</em></span>
</button>

<style>
  .g { position: relative; flex: none; width: var(--s); height: var(--s); padding: 0; border-radius: 50%; overflow: hidden; isolation: isolate; background: #08110C; box-shadow: inset 0 0 0 2px var(--e, #2FA463), inset 14px 0 22px -14px #ffffff40, inset -14px 0 22px -14px #000; color: #fff; }
  .g.a { --e: #8A5A1E; } .g.r { --e: #8A2A22; } .g.g { --e: #2FA463; }
  .liq { position: absolute; inset: 0; z-index: -1; transition: transform 1.2s cubic-bezier(.3,1.2,.5,1); }
  .liq svg { position: absolute; left: 0; top: -9px; width: 200%; height: 11px; animation: gd 7s linear infinite; } .liq path { fill: #2C8F5A; }
  .liq i { position: absolute; left: 0; right: 0; top: 1px; bottom: 0; background: linear-gradient(#2C8F5A, #1B6E44); }
  .a .liq path { fill: #C08A1C; } .a .liq i { background: linear-gradient(#C08A1C, #85590B); }
  .r .liq path { fill: #D9574D; } .r .liq i { background: linear-gradient(#D9574D, #8A2A22); }
  .tx { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1.15; text-shadow: 0 1px 7px #000, 0 0 3px #000; }
  .tx small { font-size: 13px; } .tx b { font-size: calc(var(--s) * .26); font-weight: 700; font-variant-numeric: tabular-nums; } .tx em { font-style: normal; font-size: 12.5px; }
  .g:focus-visible { outline: 2px solid var(--accent3); outline-offset: 2px; }
  @keyframes gd { to { transform: translateX(-50%); } }
  @media (prefers-reduced-motion: reduce) { .liq svg { animation: none; } .liq { transition: none; } }
</style>
