<script>
  // Un bout du vrai film de la commande : le film de son service avec ses propres images.
  import { BENCH, sceneOf } from '../lib/scene.js';
  export let pics = []; export let service = 'dtf'; export let live = false;
  $: row = pics.flatMap(p => Array(Math.min(6, p.q)).fill(p)).slice(0, 14);
</script>
<span class="fs" aria-hidden="true"><img class="bg" src={BENCH[sceneOf(service)]} alt="" draggable="false" />
  <span class="row">{#each row as p}<img src={p.url} alt="" loading="lazy" draggable="false" />{/each}</span>{#if live}<i></i>{/if}</span>
<style>
  .fs { position: absolute; inset: 0 auto 0 0; width: calc(var(--h) * 3.25); max-width: 100%; overflow: hidden; }
  .bg { position: absolute; left: 0; top: calc(var(--h) * -.344); height: calc(var(--h) * 1.95); width: auto; max-width: none; }
  .row { position: absolute; left: calc(var(--h) * .12); top: 11%; height: 78%; display: flex; align-items: center; gap: calc(var(--h) * .09); transition: transform 1.1s cubic-bezier(.2,1,.3,1); } .row img { max-height: 100%; max-width: calc(var(--h) * .95); height: 100%; width: auto; object-fit: contain; filter: drop-shadow(0 3px 3px rgba(0,0,0,.45)); }
  i { position: absolute; inset: 0 auto 0 0; width: 26%; background: rgba(2,12,6,.74); border-right: 5px solid #5CF07C; box-shadow: 0 0 34px #5CF07C; }
</style>
