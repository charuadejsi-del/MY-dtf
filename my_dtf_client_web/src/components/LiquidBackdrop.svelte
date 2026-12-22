<!-- Fond décoratif « liquide » : halos verts qui dérivent lentement + vagues fines. Décor seul, aucun événement. -->
<div class="backdrop" aria-hidden="true">
  <i class="halo a"></i><i class="halo b"></i><i class="halo c"></i>
  <svg class="waves" viewBox="0 0 2400 600" preserveAspectRatio="none">
    <defs><linearGradient id="lb-g" x1="0" x2="1"><stop offset="0" stop-color="#2FA463" stop-opacity="0"/><stop offset=".5" stop-color="#5CC98A" stop-opacity=".55"/><stop offset="1" stop-color="#2FA463" stop-opacity="0"/></linearGradient></defs>
    <path class="w1" d="M0 330 C200 250 400 410 600 330 S1000 250 1200 330 S1600 410 1800 330 S2200 250 2400 330" />
    <path class="w2" d="M0 390 C200 450 400 330 600 390 S1000 450 1200 390 S1600 330 1800 390 S2200 450 2400 390" />
    <path class="w3" d="M0 270 C200 220 400 320 600 270 S1000 220 1200 270 S1600 320 1800 270 S2200 220 2400 270" />
  </svg>
  <i class="grain"></i>
</div>
<style>
  .backdrop { mask: linear-gradient(#000 82%, transparent); -webkit-mask: linear-gradient(#000 82%, transparent); position: absolute; inset: 0; z-index: 0; overflow: hidden; pointer-events: none; }
  .halo { position: absolute; border-radius: 50%; will-change: transform; }
  .halo.a { width: 70vmax; height: 70vmax; top: -30vmax; right: -18vmax; background: radial-gradient(closest-side, #2FA46338, #2FA46312 55%, transparent); animation: drift-a 26s ease-in-out infinite alternate; }
  .halo.b { width: 60vmax; height: 60vmax; bottom: -32vmax; left: -20vmax; background: radial-gradient(closest-side, #1f8f6a30, #1f8f6a10 55%, transparent); animation: drift-b 32s ease-in-out infinite alternate; }
  .halo.c { width: 38vmax; height: 38vmax; top: 30%; left: 34%; background: radial-gradient(closest-side, #A8E2BF14, transparent); animation: drift-c 22s ease-in-out infinite alternate; }
  .waves { position: absolute; left: 0; bottom: 0; width: 200%; height: min(70vh, 620px); opacity: .5; animation: flow 48s linear infinite; will-change: transform; }
  .waves path { fill: none; stroke: url(#lb-g); stroke-width: 1.6; vector-effect: non-scaling-stroke; }
  .waves .w2 { opacity: .6; } .waves .w3 { opacity: .35; }
  .grain { position: absolute; inset: 0; opacity: .5; background: radial-gradient(circle, #ffffff12 1px, transparent 1.4px) 0 0 / 26px 26px; mask: radial-gradient(ellipse at 70% 30%, #000, transparent 70%); -webkit-mask: radial-gradient(ellipse at 70% 30%, #000, transparent 70%); }
  @keyframes drift-a { to { transform: translate3d(-8vmax, 6vmax, 0) scale(1.08); } }
  @keyframes drift-b { to { transform: translate3d(9vmax, -5vmax, 0) scale(1.1); } }
  @keyframes drift-c { to { transform: translate3d(-6vmax, -4vmax, 0) scale(1.2); } }
  @keyframes flow { to { transform: translate3d(-50%, 0, 0); } }
</style>
