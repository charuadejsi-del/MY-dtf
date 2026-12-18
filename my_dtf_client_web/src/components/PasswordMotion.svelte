<script>
  import { onDestroy } from 'svelte';
  import { drawFrame } from '../lib/passwordMotion.js';
  let root, field, active = false, cleanup, destroyed = false;
  onDestroy(() => { destroyed = true; cleanup?.(); });
  export function play(kind) {
    if (destroyed || !root || !field || document.hidden ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;
    cleanup?.();
    const card = root.closest('.auth'), input = field.querySelector('input');
    if (!card || !input) return;
    const r = input.getBoundingClientRect(), b = card.getBoundingClientRect();
    if (r.width < 20 || r.height < 10 || b.width < 20) return;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const width = window.innerWidth, height = window.innerHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.ceil(width * dpr); canvas.height = Math.ceil(height * dpr);
    Object.assign(canvas.style, { position:'fixed', inset:'0', width:width+'px', height:height+'px',
      pointerEvents:'none', zIndex:'1000', display:'block' });
    canvas.setAttribute('aria-hidden','true');
    const cardStyle = getComputedStyle(card), fieldStyle = getComputedStyle(input);
    const palette = {
      card: cardStyle.backgroundColor === 'rgba(0, 0, 0, 0)' ? '#111c15' : cardStyle.backgroundColor,
      field: fieldStyle.backgroundColor === 'rgba(0, 0, 0, 0)' ? '#0b120e' : fieldStyle.backgroundColor,
      accent: cardStyle.getPropertyValue('--accent2').trim() || '#2FA463',
      radius: parseFloat(cardStyle.borderTopLeftRadius) || 16,
      inputRadius: parseFloat(fieldStyle.borderTopLeftRadius) || 10
    };
    // Pure decoration: never access the password value, session or credentials.
    const bounds = { x:r.left, y:r.top, w:r.width, h:r.height,
      cardX:b.left, cardY:b.top, cardW:b.width, cardH:b.height, width, height };
    ctx.setTransform(dpr,0,0,dpr,0,0);
    document.body.appendChild(canvas);
    active = true;
    input.blur();
    const duration = kind === 'success' ? 1580 : 1180;
    return new Promise(resolve => {
      let raf, deadline, done = false;
      const start = performance.now();
      const stop = () => {
        if (done) return;
        done = true; cancelAnimationFrame(raf); clearTimeout(deadline);
        document.removeEventListener('visibilitychange', onVisibility);
        window.removeEventListener('resize', stop);
        canvas.remove(); active = false; cleanup = undefined; resolve();
      };
      const onVisibility = () => { if(document.hidden) stop(); };
      const frame = now => {
        try {
          const p = Math.min(1,(now-start)/duration);
          ctx.clearRect(0,0,width,height);
          drawFrame(ctx, kind, p, bounds, palette);
          if(p < 1) raf = requestAnimationFrame(frame); else stop();
        } catch { stop(); }
      };
      cleanup = stop;
      document.addEventListener('visibilitychange', onVisibility);
      window.addEventListener('resize', stop, {once:true});
      deadline = setTimeout(stop,duration+250);
      frame(start);
    });
  }
</script>

<div class="password-motion" bind:this={root} class:active>
  <div class="field" bind:this={field}><slot /></div>
</div>
<style>
  .password-motion { position: relative; }
  .field { width:100%; }
  .active .field { opacity:0; pointer-events:none; }
  @media (prefers-reduced-motion: reduce) { .active .field {opacity:1;pointer-events:auto} }
</style>
