<script>
  import { onMount, tick } from 'svelte';
  import { me, toast } from '../lib/store.js';
  import { assistant } from '../lib/assistantStore.js';
  import { plainAnswer, answerHtml } from '../lib/assistant.js';
  import { printHtml } from '../lib/printHtml.js';
  import AssistantBlock from '../components/AssistantBlock.svelte';
  import Icon from '../components/Icon.svelte';

  const { chat, busy, board, boardBusy, boardError } = assistant;
  const TOPICS = [
    { icon: 'orders', t: 'الطلبات', q: 'اعرض الطلبات المفتوحة حسب الحالة، وما هو المتأخر؟' },
    { icon: 'wallet', t: 'ديون الزبائن', q: 'من عليه دين الآن وكم؟' },
    { icon: 'team', t: 'الحضور', q: 'من حضر اليوم ومن خرج؟' },
    { icon: 'coins', t: 'أجور الشهر', q: 'أجور هذا الشهر لكل عامل' },
    { icon: 'inbox', t: 'الصندوق', q: 'رصيد الصندوق والخزائن وآخر الحركات' },
    { icon: 'truck', t: 'Yalidine', q: 'أين وصلت طرود Yalidine وكم من المال عندهم؟' },
    { icon: 'trend', t: 'الأرباح', q: 'نتيجة هذا الشهر: المبيعات والتكاليف' },
    { icon: 'trophy', t: 'أفضل الزبائن', q: 'أفضل الزبائن حسب الهامش هذا الشهر' },
  ];
  const STEPS = ['يفهم سؤالك', 'يقرأ بيانات الورشة', 'يقارن الأرقام', 'يحضّر الجواب'];
  let text = '', thread, input, step = 0, timer, side = false;

  $: if ($me?.id && $me.role === 'admin') assistant.bind($me.id);
  $: $chat, $busy, scrollDown();
  $: animate($busy);
  function animate(on) { clearInterval(timer); step = 0; if (on) timer = setInterval(() => { step = Math.min(step + 1, STEPS.length - 1); }, 4000); }
  // Montre le début de la nouvelle réponse, pas sa fin : les réponses contiennent plusieurs cartes.
  async function scrollDown() {
    await tick(); if (!thread) return;
    const last = thread.querySelector('.turn:last-of-type');
    if ($busy || !last) thread.scrollTop = thread.scrollHeight; else thread.scrollTop = last.offsetTop - thread.offsetTop - 12;
  }
  onMount(() => { if ($me?.role === 'admin' && !$board) assistant.loadBoard(); return () => clearInterval(timer); });

  function send(t = text) { const v = String(t || '').trim(); if (!v || $busy) return; text = ''; side = false; assistant.ask(v); tick().then(() => input?.focus()); }
  function report() { side = false; assistant.morningReport(); }
  function onKey(e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } }
  async function copy(m) { try { await navigator.clipboard.writeText(plainAnswer(m)); toast('تم نسخ الجواب'); } catch { toast('تعذّر النسخ', true); } }
</script>

{#if $me?.role === 'admin'}
  <div class="as" class:side>
    <div class="main">
      <div class="top">
        <span class="orb"><Icon name="bolt" size={20} /></span>
        <div class="grow"><b>مساعد المدير</b><div class="sub">يقرأ بيانات الورشة ولا يغيّر شيئًا</div></div>
        <button class="btn quiet sm only-m" on:click={() => (side = !side)}>{side ? 'المحادثة' : 'لوحة الورشة'}</button>
        {#if $chat.length}<button class="btn quiet sm" on:click={() => assistant.reset()}>محادثة جديدة</button>{/if}
        <button class="btn sm" disabled={$busy} on:click={report}>تقرير الصباح</button>
      </div>

      <div class="thread" bind:this={thread} aria-live="polite">
        {#if !$chat.length}
          <div class="hello">
            <h2>ماذا تريد أن تعرف اليوم؟</h2>
            <div class="topics">{#each TOPICS as t}<button class="topic" disabled={$busy} on:click={() => send(t.q)}><Icon name={t.icon} size={20} /><span>{t.t}</span></button>{/each}</div>
          </div>
        {/if}
        {#each $chat as m, i (m.id)}
          {#if m.role === 'user'}
            <div class="turn ask"><div class="bub" dir="auto">{m.text}</div></div>
          {:else if m.error}
            <div class="turn"><div class="err"><Icon name="alert" size={18} /><span class="grow">{m.text}</span></div></div>
          {:else}
            <div class="turn ans">
              {#each m.segments as s}<AssistantBlock block={s} />{/each}
              <div class="foot">
                <button class="mini" on:click={() => copy(m)}>نسخ</button>
                <button class="mini" on:click={() => printHtml(answerHtml(m))}>طباعة</button>
                {#if m.usage?.queries}<span class="sub">من بيانات الورشة · {m.time}</span>{/if}
              </div>
              {#if i === $chat.length - 1 && m.suggestions?.length && !$busy}
                <div class="sugg">{#each m.suggestions as s}<button class="btn ghost sm" dir="auto" on:click={() => send(s)}>{s}</button>{/each}</div>
              {/if}
            </div>
          {/if}
        {/each}
        {#if $busy}<div class="turn work" role="status"><span class="dots"><i></i><i></i><i></i></span>{STEPS[step]}…</div>{/if}
      </div>

      <div class="compose">
        <textarea rows="1" dir={text ? 'auto' : 'rtl'} bind:this={input} aria-label="سؤالك للمساعد" placeholder="اسأل بالعربية أو الدارجة أو الفرنسية، مثال: شحال دين B print؟" bind:value={text} on:keydown={onKey}></textarea>
        <button class="btn" disabled={!text.trim() || $busy} on:click={() => send()}>إرسال</button>
      </div>
    </div>

    <aside aria-label="لوحة الورشة">
      <div class="top"><b class="grow">الورشة الآن</b>{#if $board}<span class="sub">{$board.time}</span>{/if}<button class="btn quiet sm" disabled={$boardBusy} on:click={() => assistant.loadBoard()}>{$boardBusy ? 'جارٍ التحديث' : 'تحديث'}</button></div>
      <div class="cards">
        {#if $board}{#each $board.cards as b}<AssistantBlock block={b} />{/each}
        {:else if $boardError}<div class="err"><Icon name="alert" size={18} /><span class="grow">{$boardError}</span></div>
        {:else}<div class="sk"></div><div class="sk"></div><div class="sk"></div>{/if}
      </div>
    </aside>
  </div>
{:else}
  <div class="empty">هذا القسم للمدير فقط</div>
{/if}

<style>
  .as { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 14px; height: calc(100vh - 120px); }
  .main, aside { display: flex; flex-direction: column; min-height: 0; background: var(--bg2); border: 1px solid var(--line); border-radius: var(--radius); overflow: hidden; }
  .top { display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-bottom: 1px solid var(--line); }
  .orb { width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; background: var(--accent); color: var(--accent-ink); flex-shrink: 0; }
  .sub { font-size: 12.5px; color: var(--muted); }
  .thread { flex: 1; overflow-y: auto; padding: 18px 16px; display: flex; flex-direction: column; gap: 16px; }
  .cards { flex: 1; overflow-y: auto; padding: 12px; display: grid; gap: 10px; align-content: start; }
  .hello { margin: auto; width: 100%; max-width: 640px; display: grid; gap: 20px; text-align: center; } .hello h2 { font-size: 24px; font-weight: 700; }
  .topics { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 10px; }
  .topic { display: grid; justify-items: center; gap: 8px; padding: 16px 8px; border-radius: 14px; background: var(--card); border: 1px solid var(--line2); color: var(--accent2); transition: background .15s, border-color .15s; } .topic span { color: var(--text); font-weight: 600; font-size: 14px; }
  .topic:hover:not(:disabled) { background: var(--card2); border-color: var(--accent-line); }
  .ask { display: flex; } .bub { max-width: 78%; background: var(--accent); color: var(--accent-ink); font-weight: 600; padding: 9px 15px; border-radius: 16px; white-space: pre-wrap; overflow-wrap: anywhere; }
  .ans { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; max-width: 820px; width: 100%; }
  .foot { display: flex; align-items: center; gap: 8px; } .mini { font-size: 12.5px; color: var(--muted); padding: 4px 9px; border-radius: 8px; border: 1px solid var(--line2); } .mini:hover { color: var(--text); background: var(--card2); }
  .sugg { display: flex; flex-wrap: wrap; gap: 8px; } .sugg .btn { white-space: normal; text-align: start; }
  .err { display: flex; gap: 10px; align-items: center; color: var(--red); background: #F05A5A1F; border-radius: 12px; padding: 10px 14px; }
  .work { display: flex; align-items: center; gap: 10px; color: var(--muted); }
  .dots { display: inline-flex; gap: 4px; } .dots i { width: 7px; height: 7px; border-radius: 50%; background: var(--accent2); animation: p 1.2s infinite; } .dots i:nth-child(2) { animation-delay: .15s; } .dots i:nth-child(3) { animation-delay: .3s; }
  @keyframes p { 0%, 60%, 100% { opacity: .25; } 30% { opacity: 1; } }
  .compose { display: flex; align-items: flex-end; gap: 8px; padding: 12px 14px; border-top: 1px solid var(--line); } .compose textarea { flex: 1; resize: none; min-width: 0; field-sizing: content; max-height: 140px; }
  .sk { height: 120px; border-radius: 14px; background: var(--card); animation: p 1.6s infinite; }
  .only-m { display: none; }
  @media (max-width: 1100px) {
    .as { grid-template-columns: minmax(0, 1fr); height: calc(100vh - 170px); } aside { display: none; } .only-m { display: inline-flex; }
    .as.side { grid-template-rows: auto minmax(0, 1fr); } .as.side aside { display: flex; } .as.side .thread, .as.side .compose { display: none; }
  }
  @media (max-width: 640px) { .top { gap: 6px; padding: 10px; } .main .top .sub, .orb { display: none; } .top .btn { padding: 6px 8px; font-size: 12.5px; } .topics { grid-template-columns: repeat(2, 1fr); } .bub { max-width: 90%; } }
  @media (prefers-reduced-motion: reduce) { .dots i, .sk { animation: none; opacity: .7; } }
</style>
