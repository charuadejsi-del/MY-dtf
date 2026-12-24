<script>
  import { onMount, tick } from 'svelte';
  import { me, toast, openSheet } from '../lib/store.js';
  import { assistant } from '../lib/assistantStore.js';
  import { plainAnswer, answerHtml, formatValue, progressView, textDir, tr } from '../lib/assistant.js';
  import { mountOrb } from '../lib/assistantOrb.js';
  import { printHtml } from '../lib/printHtml.js';
  import AssistantBlock from '../components/AssistantBlock.svelte';
  import Icon from '../components/Icon.svelte';
  import OrderSheet from './OrderSheet.svelte';

  const { chat, busy, progress, board, boardBusy, boardError } = assistant;
  const TOPICS = [['شكون ما خلصش؟', 'شكون من الزبائن ما خلصش وشحال عليه؟'], ['من حضر اليوم؟', 'من حضر اليوم ومن خرج؟'], ['أجور هذا الشهر', 'أجور هذا الشهر لكل عامل'], ['رصيد الصندوق', 'رصيد الصندوق والخزائن وآخر الحركات'], ['طرود Yalidine', 'وين وصلت طرود Yalidine وشحال من الدراهم عندهم؟'], ['أفضل الزبائن', 'أفضل الزبائن حسب الهامش هذا الشهر']];
  const got = t => textDir(t) === 'ltr' ? 'Compris :' : 'فهمت:';
  const STEPS = ['فهم السؤال', 'قراءة البيانات', 'الحساب', 'مراجعة الأرقام'];
  let root, glc, fxc, orb, text = '', thread, input, was = '', stage = false;

  $: if ($me?.id && $me.role === 'admin') assistant.bind($me.id);
  $: mode = $busy ? 'search' : $chat.length && !stage ? 'answer' : 'home';
  $: view = progressView($progress);
  $: f = $board?.facts;
  $: maxDay = Math.max(1, ...(f?.days || []).map(d => d.m));
  $: move(mode, view.nodes, orb);
  $: $chat, mode, showLast();

  function move(m, nodes, o) {
    if (!o) return;
    if (m === 'search') o.set({ slot: 'home', r: 176, energy: 1, floor: 1, focus: nodes });
    else if (m === 'answer') o.set({ slot: 'dock', r: 29, energy: 0, floor: 0, focus: '', burst: was === 'search' });
    else o.set({ slot: 'home', r: 150, energy: 0, floor: 1, focus: '' });
    was = m;
  }
  // Montre le début de la dernière question, pas la fin : une réponse contient plusieurs cartes.
  async function showLast() { await tick(); const q = thread?.querySelectorAll('.ask'); if (q?.length) thread.scrollTop = q[q.length - 1].offsetTop - 8; }
  onMount(() => {
    if ($me?.role !== 'admin' || !root) return;
    orb = mountOrb(root, glc, fxc, '/logo.png');
    if (!$board?.facts) assistant.loadBoard();
    return () => orb.destroy();
  });
  function send(t = text) { const v = String(t || '').trim(); if (!v || $busy) return; text = ''; stage = false; assistant.ask(v).then(() => { assistant.loadBoard(); tick().then(() => input?.focus()); }); }
  function report() { stage = false; assistant.morningReport(); }
  function fresh() { stage = false; assistant.reset(); }
  function onKey(e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } }
  async function copy(m) { try { await navigator.clipboard.writeText(plainAnswer(m)); toast('تم نسخ الجواب'); } catch { toast('تعذّر النسخ', true); } }
  $: lit = id => mode === 'search' && view.nodes.split(' ').includes(id);
</script>

{#if $me?.role === 'admin'}
  <div class="as" bind:this={root}>
    <canvas bind:this={glc} aria-hidden="true"></canvas><canvas bind:this={fxc} aria-hidden="true"></canvas>
    <div class="ui">
      <header>
        <div class="dock" class:on={mode === 'answer'} data-slot="dock"></div>
        <div class="grow"><b class="ttl">مساعد المدير</b><div class="sub">{mode === 'search' ? 'يبحث الآن في بيانات الورشة' : 'يقرأ بيانات الورشة ولا يغيّر شيئًا'}</div></div>
        {#if $chat.length && !$busy}<button class="pill" on:click={() => (stage = !stage)}>{stage ? 'الرجوع إلى المحادثة' : 'الورشة الآن'}</button><button class="pill" on:click={fresh}>محادثة جديدة</button>{/if}
        {#if $busy}<button class="pill" on:click={() => assistant.cancel()}>إيقاف</button>{:else}<button class="pill main" on:click={report}>تقرير الصباح</button>{/if}
      </header>

      {#if mode !== 'answer'}
        <section class="stage" aria-label="الورشة الآن">
          <div class="side">
            <div class="plate" class:lit={lit('orders')} data-node="orders"><small>الطلبات</small><b>{formatValue(f?.ready, 'n')} <i>للطباعة</i></b><small>{formatValue(f?.pickup, 'n')} جاهزة للاستلام</small></div>
            <div class="plate gold" class:lit={lit('debt')} data-node="debt"><small>ديون الزبائن</small><b>{formatValue(f?.debt, 'n')} <i>دج</i></b><small>عند Yalidine {formatValue(f?.yalidine, 'da')}</small></div>
            {#if f?.late?.length}<button class="plate red" data-node="late" on:click={() => openSheet(OrderSheet, { id: f.late[0].id })}><small>متأخر عن موعده</small><b>{f.late[0].code} <i><bdi>{f.late[0].client}</bdi></i></b>{#if f.late.length > 1}<small>و{f.late.length - 1} غيره</small>{/if}</button>
            {:else}<div class="plate" data-node="late"><small>المواعيد</small><b class="t">{f ? 'لا يوجد تأخر' : '—'}</b></div>{/if}
          </div>
          <div class="slot" data-slot="home"></div>
          <div class="side">
            <div class="plate" class:lit={lit('meters')} data-node="meters"><small>طُبع أمس</small><b>{formatValue(f?.yesterday_m, 'n')} <i>متر</i></b>{#if f?.days?.length}<div class="days" aria-hidden="true">{#each f.days as d, i}<span class:y={i === f.days.length - 2} style="height:{Math.max(6, d.m / maxDay * 100)}%" title="{d.day}: {d.m} م"></span>{/each}</div>{/if}</div>
            <div class="plate" class:gold={f?.roll && f.roll.left < 20} class:lit={lit('roll')} data-node="roll"><small>{f?.roll ? `الرول ${f.roll.code}${f.roll.left < 20 ? ' قارب على النفاد' : ''}` : 'الرولات'}</small><b>{formatValue(f?.roll?.left, 'n')} <i>متر باقية</i></b>{#if f?.roll}<div class="gauge"><span style="width:{Math.min(100, f.roll.left / f.roll.length * 100)}%"></span></div>{/if}</div>
            <div class="plate pair"><div class:lit={lit('cash')} data-node="cash"><small>الصندوق والخزائن</small><b>{formatValue(f?.cash, 'n')} <i>دج</i></b></div><div data-node="team" class:lit={lit('team')}><small>حاضرون</small><b>{formatValue(f?.present, 'n')}</b></div></div>
          </div>
        </section>
      {/if}

      {#if mode === 'home'}
        <section class="ask0">
          {#if $boardError}<div class="err">{$boardError} <button class="lk" on:click={() => assistant.loadBoard()}>إعادة المحاولة</button></div>{/if}
          <h2>واش تحب تعرف على الورشة؟</h2>
          <div class="topics">{#each TOPICS as [t, q]}<button class="pill" on:click={() => send(q)}>{t}</button>{/each}</div>
        </section>
      {:else if mode === 'search'}
        <section class="find" role="status">
          {#if $progress?.understood}<div class="und" dir={textDir($progress.understood)}>{got($progress.understood)} <b>{$progress.understood}</b></div>{/if}
          <h2>{view.title}</h2>
          <div class="steps">{#each STEPS as s, i}<div class:done={i < view.step} class:now={i === view.step}><i></i>{s}</div>{/each}</div>
        </section>
      {:else}
        <div class="thread" bind:this={thread}>
          {#each $chat as m, i (m.id)}
            {#if m.role === 'user'}
              <div class="ask"><span class="bub" dir="auto">{m.text}</span>{#if $chat[i + 1]?.understood}<span class="sub" dir={textDir($chat[i + 1].understood)}>{got($chat[i + 1].understood)} {$chat[i + 1].understood}</span>{/if}</div>
            {:else if m.error}
              <div class="err"><Icon name="alert" size={18} />{m.text}<button class="lk" on:click={() => send($chat[i - 1]?.text)}>إعادة المحاولة</button></div>
            {:else}
              <div class="reply" dir={m.lang === 'fr' ? 'ltr' : 'rtl'}>
                {#each m.segments as s, j}<div class="sgm" class:tb={s.type === 'table' && m.segments[j + 1]?.type === 'message'} class:mg={s.type === 'message' && m.segments[j - 1]?.type === 'table'} class:half={s.type === 'message' && m.segments[j - 1]?.type !== 'table'} style="animation-delay:{i === $chat.length - 1 ? j * .1 : 0}s"><AssistantBlock block={s} lang={m.lang} live={i === $chat.length - 1} /></div>{/each}
                {#if m.unverified?.length}<div class="chk">{tr(m.lang, 'راجع هذه الأرقام، لم أجدها في البيانات:', 'Chiffres à vérifier, absents des données :')} {m.unverified.join(' · ')}</div>{/if}
                <div class="foot"><button class="mini" on:click={() => copy(m)}>{tr(m.lang, 'نسخ', 'Copier')}</button><button class="mini" on:click={() => printHtml(answerHtml(m))}>{tr(m.lang, 'طباعة', 'Imprimer')}</button><span class="sub">{m.usage?.queries ? tr(m.lang, 'قُرئت البيانات الآن · ', 'Données lues à l’instant · ') : ''}{m.time}</span></div>
                {#if i === $chat.length - 1 && m.suggestions?.length}<div class="topics start">{#each m.suggestions as s}<button class="pill" dir="auto" on:click={() => send(s)}>{s}</button>{/each}</div>{/if}
              </div>
            {/if}
          {/each}
        </div>
      {/if}

      {#if mode !== 'search'}
        <div class="asker">
          <textarea rows="1" dir={text ? 'auto' : 'rtl'} bind:this={input} aria-label="سؤالك للمساعد" placeholder={mode === 'answer' ? 'كمّل اسأل…' : 'اسأل: شكون ما خلصش؟'} bind:value={text} on:keydown={onKey}></textarea>
          <button on:click={() => send()}>اسأل</button>
        </div>
      {/if}
    </div>
  </div>
{:else}
  <div class="empty">هذا القسم للمدير فقط</div>
{/if}

<style>
  .as { position: relative; height: calc(100vh - 110px); min-height: 600px; border-radius: 28px; overflow: hidden; background: #06130B; color: #F2FBF5; container-type: inline-size; }
  canvas { position: absolute; left: 0; top: 0; width: 100%; height: 100%; }
  .ui { position: absolute; inset: 0; display: flex; flex-direction: column; padding: 16px 26px 22px; }
  header { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; min-height: 62px; }
  .dock { width: 1px; height: 62px; } .dock.on { width: 62px; }
  .ttl { font-size: 19px; } .sub { font-size: 13.5px; color: #A9C7B4; }
  .pill { min-height: 44px; padding: 0 18px; border-radius: 22px; border: 1px solid #96F0B955; background: #09261599; color: #E9FBF0; font-weight: 600; transition: background .15s; } .pill:hover { background: #17502E; } .pill.main { background: #3BE07C; border-color: #3BE07C; color: #04140A; font-weight: 700; } .pill.main:hover { background: #63EE98; }
  .stage { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(190px, 250px) minmax(0, 1fr) minmax(190px, 250px); gap: 16px; align-items: center; }
  .slot { height: 100%; max-height: 440px; } .side { display: grid; gap: 12px; }
  .plate { display: block; width: 100%; text-align: start; border-radius: 20px; padding: 13px 17px; background: #092214C7; border: 1px solid #82E6AA40; color: inherit; transition: background .35s, border-color .35s, transform .35s; }
  .plate small { display: block; font-size: 13.5px; color: #BFDCCA; } .plate b { font-size: 27px; line-height: 1.3; font-weight: 700; font-variant-numeric: tabular-nums; } .plate b.t { font-size: 19px; } .plate i { font-style: normal; font-size: 15px; font-weight: 500; }
  .plate.gold b { color: #FFD56B; } .plate.red { background: #3A1212D9; border-color: #FF9C9366; } .plate.red b { color: #FFB4AD; } button.plate:hover { border-color: #FFB4AD; }
  .plate.lit { background: #106E34; border-color: #9BFFC4; transform: scale(1.05); }
  .pair { display: grid; grid-template-columns: 1fr auto; padding: 0; overflow: hidden; } .pair > div { padding: 13px 17px; transition: background .35s; } .pair > div + div { border-inline-start: 1px solid #82E6AA40; } .pair .lit { background: #106E34; } .pair b { font-size: 23px; }
  .days { display: flex; align-items: flex-end; gap: 5px; height: 34px; margin-top: 7px; } .days span { flex: 1; border-radius: 3px; background: #96F0B96B; } .days .y { background: #3BE07C; }
  .gauge { height: 7px; border-radius: 4px; background: #0008; margin-top: 7px; } .gauge span { display: block; height: 100%; border-radius: 4px; background: #FFD56B; }
  h2 { font-size: clamp(25px, 3.4cqi, 42px); line-height: 1.25; font-weight: 700; }
  .ask0, .find { display: grid; justify-items: center; gap: 14px; text-align: center; padding: 10px 0 16px; } .find { padding-bottom: 26px; min-height: 178px; align-content: end; }
  .topics { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; } .topics.start { justify-content: flex-start; } .topics .pill { padding: 6px 17px; }
  .und { background: #F4FCF7; color: #06130B; border-radius: 24px; padding: 8px 22px; font-size: 16.5px; animation: up .4s ease-out; }
  .steps { display: flex; gap: 10px; width: 100%; max-width: 700px; } .steps div { flex: 1; font-size: 13.5px; font-weight: 600; color: #BFDCCA; } .steps i { display: block; height: 7px; border-radius: 4px; background: #96F0B940; margin-bottom: 7px; transition: background .3s; } .steps .done i { background: #3BE07C; } .steps .now i { background: #fff; } .steps .done, .steps .now { color: #fff; }
  .thread { flex: 1; min-height: 0; overflow-y: auto; position: relative; display: flex; flex-direction: column; gap: 18px; padding: 8px max(4px, calc((100% - 1120px) / 2)) 20px; }
  .ask { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; } .ask:not(:first-child) { border-top: 1px solid #82E6AA2E; padding-top: 18px; }
  .bub { background: #F4FCF7; color: #06130B; font-weight: 600; padding: 9px 19px; border-radius: 22px; white-space: pre-wrap; overflow-wrap: anywhere; }
  .reply { width: 100%; display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); gap: 14px 18px; align-items: start; } .reply > * { grid-column: 1 / -1; } .reply > .tb { grid-column: 1; } .reply > .mg { grid-column: 2; } .sgm { min-width: 0; } .sgm { animation: up .55s cubic-bezier(.2,.9,.3,1) backwards; } .half { max-width: 620px; }
  .foot { display: flex; align-items: center; gap: 8px; } .mini { min-height: 34px; padding: 0 14px; border-radius: 17px; border: 1px solid #96F0B940; font-size: 13.5px; color: #CFEBDA; } .mini:hover { background: #17502E; }
  .err { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; background: #4A1717; color: #FFD9D5; border-radius: 16px; padding: 10px 16px; } .lk { color: #fff; font-weight: 700; text-decoration: underline; padding: 6px; } .chk { background: #40320B; color: #FFE6A6; border-radius: 14px; padding: 9px 15px; font-size: 14.5px; }
  .asker { display: flex; align-items: flex-end; gap: 8px; width: 100%; max-width: 860px; margin: 0 auto; background: #F4FCF7; border-radius: 32px; padding: 7px; } .asker:focus-within { box-shadow: 0 0 0 3px #3BE07C; }
  .asker textarea { flex: 1; min-width: 0; resize: none; border: 0; background: transparent; color: #06130B; font-size: 17.5px; padding: 11px 18px; field-sizing: content; max-height: 130px; box-shadow: none; outline: none; } .asker textarea::placeholder { color: #4C6B58; } .asker button { min-height: 50px; padding: 0 30px; border-radius: 25px; background: #0B7A2B; color: #fff; font-weight: 700; font-size: 17px; } .asker button:hover { background: #096323; }
  @keyframes up { from { transform: translateY(22px); opacity: 0; } }
  @media (max-height: 800px) { .plate { padding: 9px 15px; } .plate b { font-size: 23px; } .side { gap: 9px; } .days { height: 24px; } .ask0 { gap: 10px; padding: 4px 0 12px; } h2 { font-size: 26px; } }
  @media (max-width: 900px) { .plate b ~ small { display: none !important; } .stage .pair { grid-template-columns: 1fr; } .stage .pair > div + div { display: none; } .ask0 { padding-top: 0; } .reply { grid-template-columns: minmax(0, 1fr); } .reply > .tb, .reply > .mg { grid-column: 1; } header { flex-wrap: nowrap; gap: 6px; } header .pill { white-space: nowrap; } .dock.on + .grow .ttl { display: none; } .as { height: calc(100vh - 160px); border-radius: 20px; } .ui { padding: 10px 12px 12px; } .stage { grid-template-columns: 1fr 1fr; gap: 8px; align-content: center; } .slot { grid-column: 1 / -1; grid-row: 1; height: 176px; } .plate { padding: 7px 12px; } .plate b { font-size: 19px; } .plate i { font-size: 12.5px; } .plate small { font-size: 12px; } .days, .gauge { display: none; } .ask0 .topics { flex-wrap: nowrap; overflow-x: auto; justify-content: flex-start; width: 100%; } .topics .pill { white-space: nowrap; } header .sub { display: none; } .pill { padding: 0 12px; font-size: 13px; } .pair { grid-template-columns: 1fr auto; } .pair > div { padding: 7px 10px; } .pair b { font-size: 17px; } .steps div { font-size: 11.5px; } .asker button { padding: 0 20px; } }
  @media (prefers-reduced-motion: reduce) { .sgm, .und { animation: none; } .plate { transition: none; } }
</style>
