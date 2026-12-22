<script>
  // Vitrine animée de la page d'accueil publique : visuels fournis par l'atelier (public/works), décor seul.
  const ITEMS = [['tshirt', 'قمصان', 'طباعة DTF'], ['hoodie', 'هوديز', 'على الصدر أو الظهر'], ['products', 'قبعات · أكواب · حقائب', 'هدايا وقطع بتصميمك'], ['printer', 'فيلم DTF بالمتر', 'عرض 58 سم']];
  let paused = false;
</script>
<section class="showcase" aria-label="ماذا نطبع لك؟">
  <div class="head"><h2>ماذا نطبع لك؟</h2><span>على القماش، الأكواب، القبعات والحقائب</span>
    <button type="button" class="pp" aria-label={paused ? 'تشغيل حركة الصور' : 'إيقاف حركة الصور'} on:click={() => (paused = !paused)}><svg viewBox="0 0 24 24" aria-hidden="true">{#if paused}<path d="M8 5v14l11-7z"/>{:else}<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/>{/if}</svg></button></div>
  <div class="rail" dir="ltr">
    <div class="track" class:paused>
      {#each [0, 1] as copy}{#each ITEMS as [img, title, sub], i}
        <figure class="piece" aria-hidden={copy ? 'true' : undefined} style="--d:{-i * 1.3}s">
          <span class="glow"></span>
          <img src="/works/{img}.webp" alt={copy ? '' : title} loading="eager" decoding="async" draggable="false" />
          <figcaption dir="rtl"><b>{title}</b><small>{sub}</small></figcaption>
        </figure>
      {/each}{/each}
    </div>
  </div>
</section>
<style>
  .showcase { min-width: 0; }
  .head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; margin-bottom: 12px; user-select: none; }
  .head h2 { font-family: var(--display, inherit); font-size: clamp(18px, 2.2vw, 22px); margin: 0; }
  .head span { color: var(--muted); font-size: 13.5px; }
  .rail { overflow: hidden; user-select: none; border-radius: 26px; mask: linear-gradient(90deg, transparent, #000 6%, #000 94%, transparent); -webkit-mask: linear-gradient(90deg, transparent, #000 6%, #000 94%, transparent); }
  .track { display: flex; gap: 14px; width: max-content; animation: slide 46s linear infinite; will-change: transform; }
  .rail:hover .track { animation-play-state: paused; }
  .piece { position: relative; flex: none; width: clamp(200px, 22vw, 272px); height: clamp(230px, 25vw, 300px); margin: 0; padding: 24px 14px 12px; display: flex; flex-direction: column; align-items: center; border-radius: 24px; background: linear-gradient(180deg, #ffffff0d, #ffffff05); border: 1px solid #ffffff1a; overflow: hidden; }
  .glow { position: absolute; left: 12%; right: 12%; bottom: 62px; height: 46px; border-radius: 50%; background: radial-gradient(closest-side, #2FA46366, transparent); filter: blur(6px); animation: pulse 5.2s ease-in-out infinite; animation-delay: var(--d); }
  .piece img { position: relative; flex: 1; min-height: 0; width: 100%; object-fit: contain; filter: drop-shadow(0 18px 22px #000a); animation: float 5.2s ease-in-out infinite; animation-delay: var(--d); will-change: transform; user-select: none; }
  figcaption { position: relative; width: 100%; padding-top: 8px; text-align: center; }
  figcaption b { display: block; font-size: 15px; } figcaption small { color: var(--muted); font-size: 12px; }
  @keyframes slide { to { transform: translate3d(calc(-50% - 7px), 0, 0); } }
  @keyframes float { 0%, 100% { transform: translate3d(0, 0, 0) rotate(-1.2deg); } 50% { transform: translate3d(0, -12px, 0) rotate(1.2deg); } }
  @keyframes pulse { 0%, 100% { opacity: .75; transform: scaleX(1); } 50% { opacity: .4; transform: scaleX(.8); } }
  @media (max-width: 900px) { .piece { width: 176px; height: 206px; padding: 18px 10px 10px; border-radius: 20px; } .head { margin-bottom: 10px; } }
  .pp { margin-inline-start: auto; align-self: center; display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; color: var(--muted); background: #ffffff0a; border: 1px solid #ffffff1a; }
  .pp:hover { color: var(--accent3); } .pp svg { width: 16px; height: 16px; fill: currentColor; }
  .track.paused, .track.paused img, .track.paused .glow { animation-play-state: paused !important; }
  /* Beaucoup de PC Windows ont « Effets d'animation » coupé : la bande avance quand même toute seule, plus lentement
     et sans flottement. Le bouton pause et le survol l'arrêtent. */
  @media (prefers-reduced-motion: reduce) { .track { animation: slide 70s linear infinite !important; } }
</style>
