<script>
  // Panneau : à côté sur ordinateur, en bas sur téléphone. Échap ou clic dehors = fermer.
  import { createEventDispatcher, onMount } from 'svelte';
  import { t as _t } from '../lib/i18n.js';
  import Ic from './Ic.svelte';
  export let title = ''; export let label = title; export let locked = false;
  const dispatch = createEventDispatcher(); let box;
  const close = () => { if (!locked) dispatch('close'); };
  onMount(() => { const back = document.activeElement; box?.focus({ preventScroll: true }); return () => back?.focus?.({ preventScroll: true }); });
</script>
<svelte:window on:keydown={e => { if (e.key === 'Escape' && !e.defaultPrevented) close(); }} />
<div class="veil" role="presentation" on:click={close}></div>
<div class="side" role="dialog" aria-modal="true" aria-label={label} tabindex="-1" bind:this={box}>
  {#if !locked}<button class="b x" aria-label={_t`إغلاق`} on:click={close}><Ic n="x" size={22} w={2.6} /></button>{/if}
  {#if title}<h2>{title}</h2>{/if}
  <slot />
</div>
<style>
  .side { outline: 0; }
  .x { position: absolute; z-index: 2; top: 1.5rem; inset-inline-end: 1.5rem; width: 3rem; height: 3rem; display: grid; place-items: center; border-radius: 1.5rem; background: rgba(255,255,255,.12); }
  :global([data-view=tall]) .x { top: 1.125rem; inset-inline-end: 1rem; }
</style>
