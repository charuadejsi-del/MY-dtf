<script>
  import { onMount, tick } from 'svelte';
  import { me, toast, openSheet } from '../lib/store.js';
  import { voiceText, assistant } from '../lib/assistantStore.js';
  import { plainAnswer, answerHtml, progressView, textDir, tr, pairs } from '../lib/assistant.js';
  import { ringOf, hasRing, homeOf, homeTiles, answerTone, TONES } from '../lib/assistantScenes.js';
  import { mountRing } from '../lib/assistantRing.js';
  import { mountOrb } from '../lib/assistantOrb.js';
  import { printHtml } from '../lib/printHtml.js';
  import AssistantBlock from '../components/AssistantBlock.svelte';
  import Headline from '../components/AssistantHeadline.svelte';
  import Rows from '../components/AssistantRows.svelte';
  import Action from '../components/AssistantAction.svelte';
  import { listen, voiceSupported, voiceBlocked, voiceRoutes, voiceNext, voiceSum, phoneApp, micCheck } from '../lib/voice.js';
  import Learn from '../components/AssistantLearn.svelte';
  import OrderSheet from './OrderSheet.svelte';

  export let app = false; // application « debieb AI » : plein écran, sans le reste du site
  export let onLogout = () => {};
  const { chat, busy, progress, board, boardError } = assistant;
  const STEPS = ['فهم السؤال', 'قراءة البيانات', 'الحساب', 'مراجعة الأرقام'];
  const RAYS = { g: 'rgba(38,240,104,.13)', a: 'rgba(255,190,60,.13)', r: 'rgba(255,105,95,.12)' };
  let orbbox, glc, fxc, cv, ring, orb, text = '', body, input, stage = false, pickedId = null, act = 0, sel = -1, money = false, learn = false, key = '', wasSearch = false;

  $: if ($me?.id && $me.role === 'admin') assistant.bind($me.id);
  $: mode = $busy ? 'search' : $chat.length && !stage ? 'answer' : 'home';
  $: step = progressView($progress);
  $: list = pairs($chat);
  $: cur = list.find(p => p.id === pickedId) || list.at(-1);
  $: m = mode === 'answer' ? cur?.a : null;
  $: lang = m?.lang || 'ar';
  $: segs = m?.segments || [];
  $: head = segs.find(s => s.type === 'head');
  $: scenes = segs.filter(hasRing);
  $: turn(mode === 'answer' ? 'q' + cur?.id : mode);
  $: view = scenes.length ? ringOf(scenes[act] || scenes[0], { lang, money, sel }) : null;
  $: home = homeOf($board?.facts, String($me?.full_name || '').split(' ')[0], +new Date().toLocaleString('en-GB', { timeZone: 'Africa/Algiers', hour: '2-digit' }));
  $: tone = mode === 'home' ? home.tone : mode === 'search' ? 'g' : answerTone(view, m);
  $: color = TONES[tone];
  // Grand tableau, commande ou rapport : la colonne de lecture s'élargit et l'anneau se resserre.
  $: wide = mode === 'answer' && (segs.some(s => (s.type === 'table' && s.cols.length > 3) || ['alerts', 'order'].includes(s.type)) || segs.filter(s => s.type !== 'head').length > 3);
  $: draw(ring, mode, view, home, key, act, orb);

  function turn(k) { if (k === key) return; key = k; act = 0; sel = -1; learn = false; const h = segs.find(s => s.type === 'head'); money = /دج|DA/.test(h?.unit || ''); tick().then(() => body?.querySelectorAll('.scroll').forEach(e => (e.scrollTop = 0)) );
    tick().then(() => { const n = body?.querySelector('nav'), b = n?.querySelector('.on'); if (b) n.scrollTo({ top: b.offsetTop - n.clientHeight / 2, left: b.offsetLeft - (n.clientWidth - b.offsetWidth) / 2 }); }); }
  // Il pose une question : ses choix restent collés au-dessus de la saisie, même clavier ouvert.
  $: choices = m?.asks && !learn && cur === list.at(-1) ? m.suggestions || [] : [];
  function draw(r, md, v, h, k, a) {
    if (!r) return;
    const q = md === 'search';
    if (!q) { const s = md === 'home' ? h : v || { kind: 'calm', data: {}, pick: -1 }; r.show(s.kind, s.data, k + ':' + a + (s.data.money ? 'm' : '')); r.pick(md === 'home' ? -1 : s.pick); }
    if (q !== wasSearch) { r.seek(q); orb?.set({ slot: 'core', r: 220, energy: q ? 1 : 0, floor: 0, focus: '', burst: wasSearch && !q }); wasSearch = q; }
  }
  onMount(() => {
    if ($me?.role !== 'admin' || !cv) return;
    ring = mountRing(cv, { onCore: talk, onPick: (k, i) => { if (mode === 'answer') sel = i; } });
    orb = mountOrb(orbbox, glc, fxc, '/logo.png'); orb.set({ slot: 'core', r: 220, energy: 0, floor: 0, focus: '' });
    if (!$board?.facts) assistant.loadBoard();
    return () => { hold(); mic?.cancel(); orb.destroy(); ring.destroy(); };
  });
  function send(t = text) { const v = String(t || '').trim(); if (!v || $busy) return; hold(); mic?.cancel(); vs = null; text = ''; stage = false; pickedId = null; const touch = matchMedia('(pointer: coarse)').matches; if (touch) input?.blur(); assistant.ask(v).then(() => { assistant.loadBoard(); if (!touch) tick().then(() => input?.focus({ preventScroll: true })); }); }
  // « ما فهمتنيش » : il comprend autrement tout de suite. Si c'est encore faux, le gérant l'écrit lui-même.
  function notThat() { if (m?.retried) learn = true; else { pickedId = null; stage = false; assistant.again(cur.q.id); } }
  // Voix : la phrase s'écrit, puis part seule après 2,5 s sauf si le gérant touche au texte. Elle ne confirme jamais une opération.
  let mic = null, vlang = 'ar-DZ', heard = 0;
  try { vlang = localStorage.getItem('dtf-voice') === 'fr-FR' ? 'fr-FR' : 'ar-DZ'; } catch { /* stockage indisponible */ }
  function setVoice(l) { vlang = l; try { localStorage.setItem('dtf-voice', l); } catch { /* stockage indisponible */ } }
  function hold() { clearTimeout(heard); heard = 0; }
  // Ce que fait le micro reste affiché : listen, heard, again, quiet, blocked, fail.
  let vs = null, meter, micName = '', tried = [];
  $: ROUTES = voiceRoutes(navigator.userAgent, { server: !!$board?.voice, app: !!phoneApp(window), web: voiceSupported(window) });
  const chromeV = /Chrome\/(\d+)/.exec(navigator.userAgent)?.[1] || '?';
  function bestRoute() { if (ROUTES[0] === 'server') return 'server'; try { const r = localStorage.getItem('dtf-voice-route'); if (ROUTES.includes(r)) return r; } catch { /* stockage indisponible */ } return ROUTES[0]; }
  const serverWhy = c => /server:(.+?)(?: \+| \/)/.exec(c || '')?.[1] || '';
  function talk() {
    if ($busy) return; hold();
    if (mic) { mic.stop(); return; }
    if (voiceBlocked(navigator.userAgent) || !ROUTES.length) { vs = { state: 'blocked', code: 'browser' }; return; }
    tried = []; hear(bestRoute(), vlang);
  }
  function hear(route, lang, again = false) {
    text = ''; micName = ''; vs = { state: again ? 'again' : 'listen' };
    mic = listen({ lang, route, transcribe: voiceText, onWait: () => (vs = { state: 'wait' }), onText: t => (text = t), onLevel: v => { ring?.level(v); if (meter) meter.style.transform = `scaleX(${v})`; }, onMic: n => (micName = n), onHeard: () => (vs = { state: 'heard' }),
      onEnd: (t, code, info) => {
        mic = null;
        if (info.quit) { vs = null; return; }
        if (t) { vs = null; text = t; try { localStorage.setItem('dtf-voice-route', route); } catch { /* stockage indisponible */ } heard = setTimeout(() => { heard = 0; send(); }, 2500); return; }
        if (code === 'language-not-supported' && lang === 'ar-DZ') { hear(route, 'ar-SA', true); return; }
        tried = [...tried, { route, code, heard: info.heard }]; const other = ROUTES.find(x => !tried.some(t => t.route === x)), sum = voiceSum(tried), next = voiceNext(sum.code, sum.heard, !!other);
        const why = [tried.map(t => t.route + ':' + t.code).join(' + '), lang, chromeV].join(' / ');
        if (next === 'again') hear(other, lang, true);
        // Le service vocal du téléphone n'a rien répondu, pas même une erreur : un second essai, puis on cherche où est la panne.
        else if (next !== 'blocked' && ['alone', 'app'].includes(route) && !info.heard) { if (tried.length < 2) hear(route, lang, true); else { vs = { state: 'check' }; micCheck().then(r => { if (vs?.state === 'check') vs = { state: r === 'ok' ? 'service' : r === 'mute' ? 'mute' : 'blocked', code: why }; }); } }
        else vs = { state: next, code: why };
      } });
  }
  async function copyLink() { try { await navigator.clipboard.writeText(location.origin + (app ? '/ai' : '/#assistant')); toast('تم نسخ الرابط. ألصقه في Chrome.'); } catch { toast('تعذّر النسخ', true); } }
  function report() { stage = false; pickedId = null; assistant.morningReport(); }
  function fresh() { stage = false; pickedId = null; assistant.reset(); }
  function onKey(e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } }
  function open(r) { if (r.order) openSheet(OrderSheet, { id: r.order }); else if (r.q) send(r.q); }
  async function copy(a) { try { await navigator.clipboard.writeText(plainAnswer(a)); toast('تم نسخ الجواب'); } catch { toast('تعذّر النسخ', true); } }
</script>

{#if $me?.role === 'admin'}
  <div class="as" class:app class:choose={choices.length > 0} bind:this={body}>
    {#each ['g', 'a', 'r'] as t}<div class="mood {t}" class:lit={tone === t} aria-hidden="true"></div>{/each}
    <div class="ui">
      <header class:chat={$chat.length > 0}>
        <div class="ttl">{#if app}<bdi>debieb AI</bdi>{:else}مساعد <bdi>debieb Graphic</bdi>{/if}</div>
        {#if $busy}<button class="pill" on:click={() => assistant.cancel()}>إيقاف</button>
        {:else}
          {#if $chat.length}<button class="link" on:click={() => (stage = !stage)}>{stage ? 'الرجوع إلى المحادثة' : 'الورشة الآن'}</button><button class="link" on:click={fresh}>محادثة جديدة</button>{/if}
          <button class="pill" on:click={report}>تقرير الصباح</button>
          {#if app && !$chat.length}<button class="out" aria-label="الخروج من الحساب" title="الخروج من الحساب" on:click={onLogout}><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8M10 12h11M18 8.500l3.500 3.500L18 15.500" /></svg></button>{/if}
        {/if}
      </header>

      <div class="grid scroll" class:wide>
        <main class="scroll" class:op={segs.some(s => s.type === 'action')} aria-live="polite">{#key key + (mode === 'search' ? step.title : '')}
          {#if mode === 'home'}
            <div class="q up">{home.hi}</div>
            <Headline s={{ value: '', label: home.say }} />
            <div class="beam" style="--c:{color}"></div>
            {#if $boardError}<div class="err">{$boardError} <button class="lk" on:click={() => assistant.loadBoard()}>إعادة المحاولة</button></div>{/if}
            <Rows view={home} go={open} />
          {:else if mode === 'search'}
            <div class="q up"><bdi>{list.at(-1)?.q.text ?? ''}</bdi></div>
            <Headline s={{ value: '', label: step.title || 'يفهم سؤالك' }} />
            <div class="beam" style="--c:{color}"></div>
            {#if $progress?.understood}<div class="und" dir={textDir($progress.understood)}>{$progress.understood}</div>{/if}
            <Rows view={{ rows: STEPS.map((n, i) => ({ n, v: i < step.step ? '✓' : '', s: '', c: i <= step.step ? 'g' : 'n', on: i === step.step })), notes: [] }} />
          {:else if cur}
            <div class="q up" dir={lang === 'fr' ? 'ltr' : 'rtl'} title={m?.understood || ''}><bdi>{cur.q.text}</bdi></div>
            {#if !m}<div class="err">لم يكتمل هذا السؤال <button class="lk" on:click={() => send(cur.q.text)}>إعادة المحاولة</button></div>
            {:else if m.error}<Headline s={{ value: '', label: 'لم أستطع الإجابة' }} /><div class="beam" style="--c:{color}"></div><div class="err">{m.text}<button class="lk" on:click={() => send(cur.q.text)}>إعادة المحاولة</button></div>
            {:else}
              <div dir={lang === 'fr' ? 'ltr' : 'rtl'}>
                {#if head}<Headline s={head} live={cur === list.at(-1)} {color} /><div class="beam" style="--c:{color}"></div>{/if}
                {#if learn}<div dir="rtl"><Learn question={cur.q.text} close={() => (learn = false)} again={send} /></div>
                {:else}
                  {#each segs as s, j}{#if s.type !== 'head'}
                    <div class="sgm" style="animation-delay:{.12 + j * .08}s">
                      {#if s.type === 'action'}<Action block={s} {lang} />
                      {:else if hasRing(s)}{@const n = scenes.indexOf(s)}
                        {#if s.type === 'order'}<AssistantBlock block={s} {lang} />
                        {:else}<Rows view={n === act ? view : ringOf(s, { lang, money })} {lang} {money} title={scenes.length > 1 || s.type === 'bars' ? s.title : ''} ask={send} setMoney={v => { act = n; money = v; }} pick={i => { act = n; sel = i; }} />{/if}
                      {:else if s.type === 'day' || s.type === 'lanes'}<Rows view={ringOf(s, { lang })} {lang} />
                      {:else}<AssistantBlock block={s} {lang} live={cur === list.at(-1)} headed={!!head?.value} />{/if}
                    </div>
                  {/if}{/each}
                  {#if m.unverified?.length}<div class="chk">{tr(lang, 'راجع هذه الأرقام، لم أجدها في البيانات:', 'Chiffres à vérifier, absents des données :')} {m.unverified.join(' · ')}</div>{/if}
                  <div class="foot">{#each choices.length ? [] : m.suggestions || [] as s}<button class="next" dir="auto" on:click={() => send(s)}>{s}</button>{/each}</div>
                  <div class="foot small"><button class="nope" on:click={notThat}>{tr(lang, 'ما فهمتنيش', 'Pas compris')}</button><button class="link" on:click={() => copy(m)}>{tr(lang, 'نسخ', 'Copier')}</button><button class="link" on:click={() => printHtml(answerHtml(m))}>{tr(lang, 'طباعة', 'Imprimer')}</button><span>{m.time}</span></div>
                {/if}
              </div>
            {/if}
          {/if}
        {/key}</main>

        <div class="ringbox">
          <div class="rays" aria-hidden="true" style="background:repeating-conic-gradient({RAYS[tone]} 0deg, transparent 5deg, transparent 13deg, {RAYS[tone]} 19deg, transparent 23deg, transparent 41deg, {RAYS[tone]} 45deg)"></div>
          <div class="orb" bind:this={orbbox} aria-hidden="true"><canvas bind:this={glc}></canvas><canvas bind:this={fxc}></canvas><div class="core" data-slot="core"></div></div>
          <canvas bind:this={cv} role="img" aria-label={mode === 'home' ? home.alt : mode === 'search' ? 'يبحث' : view?.alt || ''}></canvas>
        </div>

        <nav class="scroll" aria-label={mode !== 'home' && list.length ? 'أسئلة هذه المحادثة' : 'الورشة الآن'}>
          {#if mode !== 'home' && list.length}<small class="nh">أسئلتك</small>{#each list as p (p.id)}<button class:on={p === cur} aria-current={p === cur} on:click={() => (pickedId = p.id)}><small dir={textDir(p.q.text)}>{p.q.text}</small><b><bdi>{p.short}</bdi></b></button>{/each}
          {:else}<small class="nh">الورشة الآن</small>{#each homeTiles($board?.facts) as [t, v, ask]}<button disabled={$busy} on:click={() => send(ask)}><small>{t}</small><b><bdi>{v}</bdi></b></button>{/each}{/if}
        </nav>
      </div>

      {#if vs}<div class="vs {vs.state}" role="status">
        {#if mic}<span class="lvl" aria-hidden="true"><i bind:this={meter}></i></span>{/if}
        <span class="vt">{#if vs.state === 'listen'}<b>أسمعك. تكلّم الآن.</b>
          {:else if vs.state === 'heard'}<b>صوتك يصل.</b> أنتظر النص…
          {:else if vs.state === 'wait'}<b>سمعتك.</b> أكتب ما قلت…
          {:else if vs.state === 'again'}<b>أعد الجملة الآن.</b> {tried.some(t => t.heard) ? 'وصلني صوتك دون نص.' : 'لم يصلني شيء.'} هذه محاولة ثانية.
          {:else if vs.state === 'check'}<b>أفحص الميكروفون…</b>
          {:else if vs.state === 'mute'}<b>الميكروفون مغلق في الهاتف.</b> افتحه من الإعدادات، الأمان والخصوصية، ثم أعد المحاولة.
          {:else if vs.state === 'service'}{#if /google-mic/.test(vs.code || '')}<b>خدمة الصوت في الهاتف ممنوعة من الميكروفون.</b> اسمح لتطبيق Google بالميكروفون، أو تكلّم من ميكروفون لوحة المفاتيح.{:else}<b>الميكروفون يعمل، لكن خدمة الصوت في هذا الهاتف لا ترد.</b> تكلّم من ميكروفون لوحة المفاتيح.{/if}
          {:else if vs.state === 'quiet'}<b>لم أسمع أي صوت.</b> قرّب الهاتف وتكلّم بصوت أعلى.
          {:else if vs.state === 'blocked'}{#if phoneApp(window)}<b>التطبيق ممنوع من الميكروفون.</b> افتح الإعدادات واسمح بالميكروفون.{:else}<b>المتصفح يمنع الميكروفون.</b> {vs.code === 'browser' ? 'افتح هذه الصفحة في Google Chrome.' : 'اضغط الأيقونة بجانب عنوان الموقع، اسمح بالميكروفون، ثم حدّث الصفحة.'}{/if}
          {:else}<b>خدمة الصوت لم ترجع أي نص.</b> {serverWhy(vs.code) || 'اكتب سؤالك الآن'}.{/if}
          {#if micName || vs.code}<small><bdi>{[micName, vs.code].filter(Boolean).join(' · ')}</bdi></small>{/if}</span>
        {#if vs.state === 'blocked' && phoneApp(window)}<button on:click={() => { phoneApp(window).postMessage('{"cmd":"settings"}'); vs = null; }}>الإعدادات</button>{:else if vs.code === 'browser'}<button on:click={copyLink}>نسخ الرابط</button>{/if}
        {#if !mic && !['wait', 'check'].includes(vs.state)}{#if ['service', 'fail'].includes(vs.state)}<button on:click={() => { vs = null; input?.focus(); }}>لوحة المفاتيح</button>{/if}{#if vs.state !== 'blocked'}<button on:click={talk}>أعد المحاولة</button>{/if}<button class="x" aria-label="إغلاق" on:click={() => (vs = null)}>×</button>{/if}
      </div>{/if}

      {#if choices.length}<div class="opts scroll" role="group" aria-label={tr(lang, 'اختر', 'Choisissez')} dir={lang === 'fr' ? 'ltr' : 'rtl'}>{#each choices as s}<button dir="auto" on:click={() => send(s)}>{s}</button>{/each}</div>{/if}

      <div class="asker">
        <textarea rows="1" dir={text ? 'auto' : 'rtl'} bind:this={input} aria-label="سؤالك للمساعد" placeholder={mic ? 'أسمعك…' : mode === 'answer' ? 'كمّل اسأل' : 'اسأل بالدارجة ولا بالفرنسية'} bind:value={text} on:keydown={onKey} on:input={hold} on:pointerdown={hold}></textarea>
        <button class="lg" title="لغة الكلام" aria-label="لغة الكلام: {vlang === 'fr-FR' ? 'فرنسية' : 'عربية'}" disabled={!!mic} on:click={() => setVoice(vlang === 'fr-FR' ? 'ar-DZ' : 'fr-FR')}>{vlang === 'fr-FR' ? 'FR' : 'ع'}</button>
        <button class="mic" class:on={!!mic} aria-pressed={!!mic} aria-label={mic ? 'توقف عن الاستماع' : 'تكلّم'} disabled={$busy} on:click={talk}><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></svg></button>
        <button class="go" class:wait={!!heard} disabled={$busy} on:click={() => send()}>{heard ? 'يُرسَل…' : 'اسأل'}</button>
      </div>
    </div>
  </div>
{:else}
  <div class="empty">هذا القسم للمدير فقط</div>
{/if}

<style>
  .as { position: relative; height: calc(100vh - 110px); min-height: 600px; border-radius: 28px; overflow: hidden; overflow: clip; background: #010503; color: #F0FFF5; container-type: inline-size; }
  .mood { position: absolute; inset: 0; opacity: 0; transition: opacity 1.1s ease; } .mood.lit { opacity: 1; } .mood.g { background: radial-gradient(closest-side at 46% 47%, rgba(18,120,56,.36), rgba(6,46,22,.2) 52%, transparent); } .mood.a { background: radial-gradient(closest-side at 46% 47%, rgba(128,84,10,.34), rgba(50,32,4,.2) 52%, transparent); } .mood.r { background: radial-gradient(closest-side at 46% 47%, rgba(120,28,24,.3), rgba(46,10,10,.18) 52%, transparent); }
  .ui { position: absolute; inset: 0; display: flex; flex-direction: column; gap: 10px; padding: 18px 32px 22px; }
  header { display: flex; align-items: center; gap: 20px; min-height: 44px; } .ttl { flex: 1; font-size: 18px; font-weight: 600; } .link { min-height: 44px; color: #BFE8CD; font-weight: 500; } .link:hover { color: #fff; }
  .pill { min-height: 44px; padding: 0 20px; border-radius: 22px; border: 1px solid #26F068; background: #26F0681A; color: #C9FFDB; font-weight: 600; box-shadow: 0 0 22px #26F06838, inset 0 0 14px #26F06824; } .pill:hover { background: #26F06833; }
  .grid { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(300px, 36cqi) minmax(0, 1fr) minmax(150px, 196px); grid-template-rows: minmax(0, 1fr); gap: 14px; align-items: center; } .grid.wide { grid-template-columns: minmax(0, 1fr) minmax(220px, 32cqi) minmax(150px, 180px); }
  .scroll { scrollbar-width: thin; scrollbar-color: #1C5C36 transparent; } main { max-height: 100%; min-width: 0; overflow-y: auto; overflow-x: hidden; padding: 4px 16px 10px; margin: 0 -16px; container-type: inline-size; }
  main.op { --big: 58px !important; } .q { color: #9FCDB0; font-size: 16px; overflow-wrap: anywhere; } .up { animation: rise .6s cubic-bezier(.16,1,.3,1) backwards; } .beam { height: 2px; margin: 16px 0 14px; background: linear-gradient(270deg, var(--c), transparent); box-shadow: 0 0 16px var(--c); transform-origin: right; animation: beam 1s .25s cubic-bezier(.16,1,.3,1) backwards; } [dir=ltr] .beam { background: linear-gradient(90deg, var(--c), transparent); transform-origin: left; }
  .und { color: #D5F5E0; padding: 0 12px 8px; font-size: 16.5px; } .sgm { animation: rise .55s cubic-bezier(.16,1,.3,1) backwards; } .sgm + .sgm { margin-top: 16px; }
  .ringbox { position: relative; width: min(100%, 780px, calc(100vh - 290px)); aspect-ratio: 1; margin: 0 auto; } canvas, .orb { position: absolute; left: 0; top: 0; width: 100%; height: 100%; } .core { position: absolute; left: 37.6%; top: 37.6%; width: 24.8%; height: 24.8%; }
  .orb { mix-blend-mode: screen; -webkit-mask: radial-gradient(closest-side, #000 62%, transparent 96%); mask: radial-gradient(closest-side, #000 62%, transparent 96%); } .rays { position: absolute; inset: -22%; border-radius: 50%; opacity: .5; pointer-events: none; -webkit-mask: radial-gradient(closest-side, transparent 20%, #000 34%, transparent 96%); mask: radial-gradient(closest-side, transparent 20%, #000 34%, transparent 96%); animation: turn 120s linear infinite; }
  nav { position: relative; display: flex; flex-direction: column; gap: 2px; max-height: 100%; min-width: 0; overflow-y: auto; } .nh { font-size: 14px; color: #9FCDB0; padding: 0 12px 8px; } nav button { flex: none; min-width: 0; text-align: right; border-radius: 14px; padding: 8px 12px; } nav button:hover { background: #26F06817; } nav button.on { background: #26F06824; } nav button.on b { color: #26F068; } nav button small, nav button b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: right; } nav button small { font-size: 13.5px; color: #BFE8CD; } nav button b { font-size: 19px; line-height: 1.35; font-variant-numeric: tabular-nums; }
  .foot { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 18px; margin-top: 12px; padding: 0 12px; } .foot:empty { display: none; } .next { min-height: 40px; color: #9BFFC4; font-weight: 600; text-align: start; } .next:hover { color: #fff; } .foot.small { margin-top: 2px; font-size: 14.5px; color: #9FCDB0; } .foot.small .link { color: #9FCDB0; font-size: 14.5px; } .nope { min-height: 44px; font-size: 15px; color: #9FCDB0; text-decoration: underline; text-underline-offset: 6px; text-decoration-color: #9FCDB066; } .nope:hover { color: #fff; }
  .err { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; border: 1px solid #FF695F80; background: #3A121280; color: #FFD9D5; border-radius: 16px; padding: 10px 16px; margin: 8px 0; } .lk { min-height: 40px; color: #fff; font-weight: 700; text-decoration: underline; } .chk { border: 1px solid #FFC84680; color: #FFE6A6; border-radius: 14px; padding: 9px 15px; margin-top: 14px; font-size: 14.5px; }
  .asker { display: flex; align-items: flex-end; gap: 8px; width: 100%; max-width: 820px; margin: 0 auto; padding: 6px; border-radius: 34px; border: 1px solid #26F06899; background: #04140BD1; box-shadow: 0 0 40px #26F06833, inset 0 0 22px #26F0681A; } .asker:focus-within { border-color: #26F068; box-shadow: 0 0 46px #26F06859, inset 0 0 22px #26F0681A; }
  .asker textarea { flex: 1; min-width: 0; resize: none; border: 0; background: transparent; color: #F0FFF5; font-size: 18px; padding: 12px 22px; field-sizing: content; max-height: 130px; box-shadow: none; outline: none; } .asker textarea::placeholder { color: #8FB59E; } .asker .lg, .asker .mic { flex: none; width: 52px; height: 52px; border-radius: 26px; color: #BFE8CD; font-weight: 700; display: grid; place-items: center; } .asker .lg:hover, .asker .mic:hover { background: #26F0681F; color: #fff; } .asker .mic.on { background: #FF695F; color: #1B0302; animation: pulse 1.2s ease-in-out infinite; } .asker .lg:disabled, .asker .mic:disabled { opacity: .4; }
  .asker .go { position: relative; overflow: hidden; } .asker .go.wait::after { content: ''; position: absolute; inset: 0; background: #0003; transform-origin: right; animation: beam 2.5s linear; } @keyframes pulse { 50% { box-shadow: 0 0 0 9px #FF695F33; } }
  .asker .go { min-height: 52px; padding: 0 32px; border-radius: 26px; background: #26F068; color: #02140A; font-weight: 700; font-size: 17px; } .asker .go:hover { filter: brightness(1.15); } .asker .go:disabled { opacity: .5; }
  .vs { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; width: 100%; max-width: 820px; margin: 0 auto; padding: 9px 18px; border-radius: 20px; border: 1px solid #26F06873; background: #0A2816D9; font-size: 16px; } .vs.quiet, .vs.blocked, .vs.fail, .vs.again, .vs.mute, .vs.service { border-color: #FFC84699; background: #2A2008D9; } .vt { flex: 1; min-width: 200px; } .vs small { display: block; color: #BFE8CD; font-size: 12.5px; overflow-wrap: anywhere; } .vs button { min-height: 44px; padding: 0 16px; border-radius: 22px; border: 1px solid #FFC84699; color: #FFE6A6; font-weight: 700; } .vs .x { width: 44px; padding: 0; border: 0; font-size: 22px; }
  .lvl { flex: none; width: 84px; height: 10px; border-radius: 5px; background: #96F0B926; overflow: hidden; } .lvl i { display: block; height: 100%; border-radius: 5px; background: #26F068; transform: scaleX(0); transform-origin: right; }
  .opts { flex: none; display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; width: 100%; max-width: 820px; max-height: 34vh; margin: 0 auto; overflow-y: auto; animation: rise .4s cubic-bezier(.16,1,.3,1); } .opts button { min-height: 48px; padding: 8px 20px; border-radius: 24px; border: 1px solid #26F068; background: #0A2816; color: #D8FFE6; font-size: 16.5px; font-weight: 700; } .opts button:hover { background: #26F06833; color: #fff; }
  button:focus-visible { outline: 2px solid #B7F3CF; outline-offset: 2px; }
  @keyframes turn { to { transform: rotate(1turn); } } @keyframes beam { from { transform: scaleX(0); } } @keyframes rise { from { transform: translateY(22px); opacity: 0; } }
  @container (max-width: 900px) {
    .ui { padding: 10px 14px 12px; gap: 8px; } header { gap: 14px; } .ttl { font-size: 16px; white-space: nowrap; } header.chat .ttl { font-size: 0; } .link { font-size: 14px; white-space: nowrap; } .rays { inset: 0; } .pill { padding: 0 14px; font-size: 14px; }
    .grid, .grid.wide { display: flex; flex-direction: column; align-items: stretch; gap: 4px; overflow-y: auto; overflow-x: hidden; scrollbar-width: none; } main { order: 2; max-height: none; overflow: visible; flex: none; padding: 0 4px 10px; margin: 0; --big: 92px; }
    .ringbox { order: 1; flex: none; align-self: center; width: min(100%, 42vh, 480px); margin: -14px 0 -18px; overflow: hidden; overflow: clip; } nav { order: 0; flex: none; flex-direction: row; overflow-x: auto; overflow-y: hidden; scrollbar-width: none; } nav button { flex: 0 0 138px; } .nh { display: none; } nav button b { font-size: 17px; }
    .asker { gap: 2px; } .asker .go { padding: 0 18px; } .asker .lg, .asker .mic { width: 44px; } .asker textarea { padding: 12px 14px; font-size: 17px; }
  }
  @container (max-width: 900px) { .choose .ringbox { width: min(100%, 24vh, 260px); margin: 0; } .choose main { --big: 60px; } }
  @media (max-width: 900px) { .as { height: calc(100vh - 160px); border-radius: 20px; } }
  /* Clavier ouvert sur un téléphone : la réponse et les choix passent avant l'anneau. */
  @media (max-width: 900px) and (max-height: 560px) { .as.app .ringbox, .as.app nav, .as.app header { display: none; } .as.app .opts { max-height: 46vh; } }
  .as.app { flex: 1; height: auto; min-height: 0; border-radius: 0; } .out { width: 44px; height: 44px; margin-inline-end: -10px; display: grid; place-items: center; color: #9FCDB0; } .app .ttl { direction: ltr; text-align: right; }
  @media (prefers-reduced-motion: reduce) { .up, .beam, .sgm, .rays, .opts { animation: none; } .mood { transition: none; } }
</style>
