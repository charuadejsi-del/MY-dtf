<script>
  // Panneau (bas sur mobile, côté sur ordinateur) et fenêtre modale — sans flou, légers.
  import { sheet, modal, closeSheet, closeModal } from '../lib/store.js';
  function dismiss(){if(!$modal?.props?.required)closeModal();}
  function key(e) { if (e.key === 'Escape') { $modal ? dismiss() : closeSheet(); } }
</script>
<svelte:window on:keydown={key} />
{#if $sheet}
  <div class="scrim" on:click={closeSheet} role="presentation"></div>
  <aside class="sheet" class:float={$sheet?.props?.float} role="dialog" aria-modal="true">
    <div class="grab"></div>
    {#key $sheet.props?.id}<svelte:component this={$sheet.component} {...$sheet.props} />{/key}
  </aside>
{/if}
{#if $modal}
  <div class="scrim top" on:click={dismiss} role="presentation"></div>
  <div class="modal" class:stage={$modal?.props?.stage} role="dialog" aria-modal="true">
    <svelte:component this={$modal.component} {...$modal.props} />
  </div>
{/if}
<style>
  .scrim { position: fixed; inset: 0; background: #0008; z-index: 100; }
  .scrim.top { z-index: 200; }
  .sheet { position: fixed; z-index: 110; background: var(--bg); overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain; overflow-wrap: anywhere;
    left: 0; right: 0; bottom: 0; max-height: 92vh; border-radius: 22px 22px 0 0; border-top: 1px solid var(--line);
    padding: 8px 16px calc(20px + env(safe-area-inset-bottom)); animation: slideUp .22s ease; }
  .grab { width: 44px; height: 5px; border-radius: 9px; background: var(--line2); margin: 4px auto 10px; }
  @keyframes slideUp { from { transform: translateY(40px); opacity: .4; } }
  @media (min-width: 901px) {
    .sheet { top: 0; bottom: 0; left: 0; right: auto; width: 520px; max-height: none; border-radius: 0; border-top: 0;
      border-right: 1px solid var(--line); padding: 20px; animation: slideIn .22s ease; }
    .grab { display: none; }
    @keyframes slideIn { from { transform: translateX(-30px); opacity: .4; } }
    .sheet.float { top: 12px; bottom: 12px; left: 12px; width: 484px; padding: 18px 20px 20px; border: 1px solid var(--line2); border-radius: 28px; background: #0E1813; box-shadow: 0 24px 80px #000c; animation: slideIn .34s cubic-bezier(.2, .9, .2, 1); }
  }
  .modal { position: fixed; z-index: 210; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(440px, calc(100vw - 24px));
    max-height: calc(100vh - 40px); overflow-y: auto; overflow-x: hidden; overflow-wrap: anywhere; background: var(--card); border: 1px solid var(--line); border-radius: 20px; padding: 20px; box-shadow: var(--shadow); }
  .modal.stage { inset: 20px; left: 20px; top: 20px; transform: none; width: auto; max-height: none; padding: 0; overflow: hidden; border-color: #2C4437; border-radius: 30px; background: #0E1813; box-shadow: 0 30px 90px #000c; animation: stageIn .34s cubic-bezier(.2, .9, .2, 1); }
  @keyframes stageIn { from { transform: translateY(18px) scale(.985); opacity: .3; } }
  .sheet :global(input), .sheet :global(select), .modal :global(input), .modal :global(select) { min-width: 0; }
  .sheet :global(.grid > *), .modal :global(.grid > *) { min-width: 0; }
  @media (max-width: 640px) { .modal { top: auto; bottom: 0; transform: translateX(-50%); width: 100vw; max-height: 92vh; border-radius: 20px 20px 0 0; padding-bottom: calc(20px + env(safe-area-inset-bottom)); }
    .modal.stage { inset: 0; top: 0; left: 0; transform: none; border: 0; border-radius: 0; padding: 0; } }
  @media (prefers-reduced-motion: reduce) { .modal.stage { animation: none; } }
</style>
