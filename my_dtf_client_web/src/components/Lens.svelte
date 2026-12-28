<script>
  // Verre bombé : déplace les pixels derrière l'élément (Chromium). La taille suit l'échelle de l'écran.
  import { view } from '../lib/view.js';
  import { GLASS } from '../lib/scene.js';
  $: s = $view.s;
  $: L = [['lTab', 548, 64, 3, 52, GLASS.tab], ['lRnd', 56, 56, 2, 40, GLASS.rnd], ['lCap', 272, 64, 3, 46, GLASS.cap]].map(([id, w, h, b, k, src]) => ({ id, w: w * s, h: h * s, b, k: k * s, src }));
</script>
<svg width="0" height="0" aria-hidden="true" style="position:absolute">{#each L as f (f.id)}<filter id={f.id} x="0" y="0" width={f.w} height={f.h} filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feImage href={f.src} x="0" y="0" width={f.w} height={f.h} preserveAspectRatio="none" result="m" /><feGaussianBlur in="SourceGraphic" stdDeviation={f.b} result="s" /><feDisplacementMap in="s" in2="m" scale={f.k} xChannelSelector="R" yChannelSelector="G" /></filter>{/each}</svg>
