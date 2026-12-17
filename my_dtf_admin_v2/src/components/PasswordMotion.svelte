<script>
  import { onDestroy, tick } from 'svelte';
  let phase = 'idle', timer, finish, destroyed = false;
  const flat = 'M8 48 C33 48 59 48 84 48 C109 48 135 48 160 48 C185 48 211 48 236 48 C261 48 287 48 312 48';
  const bend = 'M8 48 C33 48 59 70 84 80 C109 90 135 94 160 94 C185 94 211 90 236 80 C261 70 287 48 312 48';
  const rebound = 'M8 48 C33 48 59 18 84 14 C109 10 135 8 160 8 C185 8 211 10 236 14 C261 18 287 48 312 48';
  const ring = 'M160 12 C180 12 196 28 196 48 C196 68 180 84 160 84 C140 84 124 68 124 48 C124 28 140 12 160 12';
  const particles = Array.from({length: 9}, (_, i) => ({
    x: 112 + i * 12, dx: (i - 4) * 28, dy: -68 - (4 - Math.abs(i - 4)) * 9
  }));
  function settle() {
    clearTimeout(timer);
    const resolve = finish; finish = undefined;
    phase = 'idle'; resolve?.();
  }
  onDestroy(() => { destroyed = true; settle(); });
  export async function play(kind) {
    if (destroyed || typeof window === 'undefined' || document.hidden ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    settle();
    phase = kind;
    await tick();
    if (destroyed || phase !== kind) return;
    await new Promise(resolve => { finish = resolve; timer = setTimeout(settle, kind === 'success' ? 760 : 540); });
  }
</script>

<div class="password-motion" class:active={phase !== 'idle'}>
  <div class="field"><slot /></div>
  {#if phase !== 'idle'}
    <div class="effect" class:success={phase === 'success'} aria-hidden="true">
      <svg viewBox="0 0 320 96" fill="none" focusable="false">
        {#if phase === 'success'}
          <g class="ring-group">
            <path d={flat} class="track" stroke="currentColor" stroke-width="3" stroke-linecap="round">
              <animate attributeName="d" values={flat + ';' + ring} dur=".38s" fill="freeze" calcMode="spline" keyTimes="0;1" keySplines=".2 .8 .2 1" />
            </path>
            <path d={flat} class="dots success-dots" stroke="#f5f5f5" stroke-width="5" stroke-dasharray="0.1 13" stroke-linecap="round">
              <animate attributeName="d" values={flat + ';' + ring} dur=".38s" fill="freeze" calcMode="spline" keyTimes="0;1" keySplines=".2 .8 .2 1" />
            </path>
            <path class="check" d="M145 48 L156 59 L177 36" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" />
          </g>
        {:else}
          <path d={flat} stroke="currentColor" stroke-width="3" stroke-linecap="round">
            <animate attributeName="d" values={flat + ';' + bend + ';' + rebound + ';' + flat} dur=".48s" keyTimes="0;.35;.55;1" fill="freeze" />
          </path>
          <path d={flat} class="reject-dots" stroke="#f5f5f5" stroke-width="5" stroke-dasharray="0.1 13" stroke-linecap="round">
            <animate attributeName="d" values={flat + ';' + bend + ';' + rebound + ';' + flat} dur=".48s" keyTimes="0;.35;.55;1" fill="freeze" />
          </path>
          {#each particles as dot}
            <circle class="particle" cx={dot.x} cy="78" r="3.5" fill="#f5f5f5" style={'--dx:' + dot.dx + 'px;--dy:' + dot.dy + 'px'} />
          {/each}
        {/if}
      </svg>
    </div>
  {/if}
</div>

<style>
  .password-motion { position: relative; isolation: isolate; }
  .field { width: 100%; }
  .active .field { opacity: 0; pointer-events: none; }
  .effect { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; z-index: 2; color: #f87171; }
  .effect.success { color: var(--accent2, #2fa463); }
  .effect svg { width: 100%; height: 96px; overflow: visible; position: absolute; top: 50%; transform: translateY(-50%); }
  .ring-group { transform-origin: 160px 48px; animation: ring-finish .76s ease both; }
  .success-dots { animation: dots-away .42s ease both; }
  .check { stroke-dasharray: 55; stroke-dashoffset: 55; opacity: 0; animation: check-in .25s .32s ease-out forwards; }
  .reject-dots { animation: reject-away .54s linear both; }
  .particle { opacity: 0; animation: eject .34s .18s cubic-bezier(.2,.6,.5,1) both; }
  @keyframes dots-away { 0%,55% {opacity:1} 100% {opacity:0} }
  @keyframes reject-away { 0%,33% {opacity:1} 38%,100% {opacity:0} }
  @keyframes eject { 0% {opacity:1;transform:translate(0,0)} 75% {opacity:1} 100% {opacity:0;transform:translate(var(--dx),var(--dy))} }
  @keyframes check-in { from {opacity:1;stroke-dashoffset:55} to {opacity:1;stroke-dashoffset:0} }
  @keyframes ring-finish { 0%,75% {transform:scale(1);opacity:1} 100% {transform:scale(1.45);opacity:0} }
  @media (prefers-reduced-motion: reduce) { .active .field {opacity:1;pointer-events:auto} .effect {display:none} }
</style>
