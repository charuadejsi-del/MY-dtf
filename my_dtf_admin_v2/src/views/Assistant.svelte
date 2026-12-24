<script>
  import { tick } from 'svelte';
  import { me } from '../lib/store.js';
  import { assistant } from '../lib/assistantStore.js';
  import { renderText } from '../lib/assistant.js';

  const { chat, busy } = assistant;
  const SUGGESTIONS = ['الطلبات المتأخرة والعالقة', 'حالة الآلات الآن', 'من حضر اليوم؟', 'أجور هذا الشهر لكل عامل', 'أكبر متبقيات الزبائن', 'أفضل الزبائن ربحًا هذا الشهر', 'رصيد الصندوق', 'طرود Yalidine'];
  let text = '', thread;

  // La discussion appartient à l'utilisateur connecté : un autre compte repart d'une page vide.
  $: if ($me?.id) assistant.bind($me.id);
  $: $chat, scrollDown();
  async function scrollDown() { await tick(); if (thread) thread.scrollTop = thread.scrollHeight; }

  function send(t = text) {
    const v = String(t || '').trim();
    if (!v || $busy) return;
    text = '';
    assistant.ask(v);
  }
  function onKey(e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } }
</script>

{#if $me?.role === 'admin'}
  <div class="assistant">
    <div class="top row">
      <div class="grow">
        <div class="section-title">مساعد المدير<span class="sub">يقرأ بيانات الورشة ويجيب عن أسئلتك. للقراءة فقط: لا ينفّذ أي إجراء.</span></div>
      </div>
      <button class="btn" disabled={$busy} on:click={() => assistant.morningReport()}>تقرير الصباح</button>
      <button class="btn quiet" disabled={!$chat.length} on:click={() => assistant.reset()}>مسح المحادثة</button>
    </div>

    <div class="card flat pane">
      <div class="thread" bind:this={thread} aria-live="polite">
        {#if !$chat.length}
          <div class="intro">
            <div class="strong">اسألني عن الطلبات والآلات والمخزون والحضور والأجور.</div>
            <div class="faint tiny">ويعرف أيضًا طرود Yalidine والصندوق وديون الموردين والأرباح.</div>
            <div class="chips">
              {#each SUGGESTIONS as s}<button class="btn ghost sm" disabled={$busy} on:click={() => send(s)}>{s}</button>{/each}
            </div>
          </div>
        {/if}
        {#each $chat as m (m.id)}
          {#if m.role === 'user'}
            <div class="bub me">{m.text}</div>
          {:else}
            <div class="bub amsg" class:err={m.error}>
              {#if m.error}{m.text}{:else}{@html renderText(m.text)}{/if}
              {#if m.usage?.queries}<div class="meta">{m.usage.queries} استعلام على البيانات</div>{/if}
            </div>
          {/if}
        {/each}
        {#if $busy}<div class="bub wait">المساعد يحلّل البيانات… قد يستغرق حتى دقيقة</div>{/if}
      </div>
      <div class="compose row">
        <textarea rows="1" aria-label="سؤالك للمساعد" placeholder="اكتب سؤالك..." bind:value={text} on:keydown={onKey} disabled={$busy}></textarea>
        <button class="btn" disabled={!text.trim() || $busy} on:click={() => send()}>إرسال</button>
      </div>
    </div>
  </div>
{:else}
  <div class="empty">هذا القسم للمدير فقط</div>
{/if}

<style>
  .assistant { display: flex; flex-direction: column; gap: 12px; height: calc(100vh - 120px); }
  .top { gap: 8px; align-items: center; }
  .pane { flex: 1; display: flex; flex-direction: column; padding: 12px; min-height: 0; }
  .thread { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; padding: 6px 2px 12px; }
  .intro { margin: auto; text-align: center; display: flex; flex-direction: column; gap: 10px; max-width: 560px; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; }
  .strong { font-weight: 700; }
  .bub { max-width: 82%; padding: 9px 13px; border-radius: 16px; word-break: break-word; line-height: 1.7; }
  .bub.me { align-self: flex-start; background: var(--gold); color: var(--gold-ink); border-radius: 16px 16px 4px 16px; white-space: pre-wrap; }
  .bub.amsg { align-self: flex-end; background: var(--card2); border-radius: 16px 16px 16px 4px; }
  .bub.err { color: var(--red); background: #F05A5A1F; }
  .bub.wait { align-self: flex-end; background: var(--card2); color: var(--muted); }
  .meta { font-size: 11px; opacity: .6; margin-top: 4px; }
  .amsg :global(p) { margin: 0 0 6px; }
  .amsg :global(p:last-child) { margin-bottom: 0; }
  .amsg :global(ul), .amsg :global(ol) { margin: 4px 0 8px; padding-inline-start: 22px; }
  .amsg :global(li) { margin: 2px 0; }
  .amsg :global(table) { border-collapse: collapse; margin: 6px 0; font-size: 13px; }
  .amsg :global(th), .amsg :global(td) { border: 1px solid var(--line2); padding: 4px 8px; text-align: start; }
  .amsg :global(th) { background: var(--card3); }
  .compose { border-top: 1px solid var(--line); padding-top: 10px; gap: 8px; }
  .compose textarea { resize: none; flex: 1; }
  @media (max-width: 900px) { .assistant { height: calc(100vh - 170px); } .bub { max-width: 94%; } }
</style>
