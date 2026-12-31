<script>
  // Application « debieb AI » : l'assistant seul, plein écran. Les mises à jour du site arrivent ici sans réinstaller.
  import { onMount } from 'svelte';
  import { sheet, modal, closeSheet, closeModal } from '../lib/store.js';
  import { assistant } from '../lib/assistantStore.js';
  import { buildOf, watchBuild } from '../lib/aiApp.js';
  import Assistant from './Assistant.svelte';
  export let onLogout = () => {};
  const { chat, busy } = assistant;
  let fresh = false;
  $: overlay = !!$sheet || !!$modal;
  // Rien en cours : la nouvelle version s'installe seule. Sinon on la propose, pour ne pas effacer la conversation.
  $: if (fresh && !$busy && !$chat.length && !overlay) location.reload();
  // Bouton Retour du téléphone : ferme la fenêtre ouverte au lieu de quitter l'application.
  let pushed = false;
  $: track(overlay);
  function track(open) {
    if (open && !pushed) { pushed = true; history.pushState({ ov: 1 }, ''); }
    else if (!open && pushed) { pushed = false; if (history.state?.ov) history.back(); }
  }
  function back() { if (!pushed) return; pushed = false; if ($modal) { if ($modal.props?.required) { pushed = true; history.pushState({ ov: 1 }, ''); return; } closeModal(); } if ($sheet) closeSheet(); }
  function leave() { if (confirm('هل تريد الخروج من حسابك في debieb AI؟')) onLogout(); }
  onMount(() => {
    const w = watchBuild({ current: buildOf([...document.scripts].map(s => s.src).join(' ')), onNew: () => (fresh = true) });
    return w.stop;
  });
</script>

<svelte:window on:popstate={back} />
<div class="ai">
  {#if fresh && ($chat.length || $busy)}<div class="new" role="status"><span>وصل تحديث جديد. تُمسح المحادثة عند التحديث.</span><button disabled={$busy} on:click={() => location.reload()}>حدّث الآن</button></div>{/if}
  <Assistant app={true} onLogout={leave} />
</div>

<style>
  .ai { position: fixed; inset: 0; display: flex; flex-direction: column; background: #010503; padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
  .new { display: flex; align-items: center; gap: 12px; padding: 6px 16px; background: #0A2816; color: #D5F5E0; font-size: 15px; } .new span { flex: 1; } .new button { min-height: 44px; padding: 0 18px; border-radius: 22px; background: #26F068; color: #02140A; font-weight: 700; } .new button:disabled { opacity: .5; }
</style>
