<script>
  // Récompenses, fautes et demandes d'avance sur une balance (site admin, ordinateur). Mêmes RPC auditées que WorkforceDiscipline.
  import '../stage3d.css';
  import { createEventDispatcher, onDestroy, onMount } from 'svelte';
  import { rpc, errMsg } from '../lib/sb.js';
  import { toast } from '../lib/store.js';
  import { ROLE } from '../lib/fmt.js';
  import { confirmAction } from '../lib/smartInput.js';
  import { avatarColor } from '../lib/payrollDisplay.js';
  import { initials } from '../lib/attendanceDay.js';
  import { MoneyScene } from '../lib/moneyScene.js';
  import { addDays, balanceOf, counts, dayShort, eventValue, hm, money, monthName, monthStart, rateOnDay, signed, waiting } from '../lib/payrollStage.js';
  export let today, view = 'scale';
  const out = createEventDispatcher();
  const MINUTES = [15, 30, 60, 90, 120, 180], FUNDS = [['reception', 'Réception'], ['vault1', 'Coffre 01'], ['vault2', 'Coffre 02']], METHODS = [['cash', 'نقداً'], ['transfer', 'تحويل'], ['other', 'أخرى']];
  const STATUS = { pending: 'ينتظر قرارك', approved: 'معتمد', rejected: 'مرفوض', paid: 'سُلّم المال', resolved: 'تمت المعالجة', cancelled: 'ملغى' };
  let root, canvas, scene, data = null, rates = {}, treasury = true, err = '', busy = false, alive = true;
  async function load() { try { const v = await rpc('chronos_discipline_board'); if (alive) data = v; } catch (e) { err = errMsg(e); } }
  async function loadRates() { const [d, t] = await Promise.allSettled([rpc('chronos_personnel_directory'), rpc('dtf_treasury_report')]); if (d.status === 'fulfilled') rates = Object.fromEntries((d.value || []).map(x => [x.id, x.rates || []])); if (t.status === 'fulfilled') treasury = t.value?.configured === true; }
  const refresh = () => { if (!busy) void load(); };
  onMount(() => { canvas = document.createElement('canvas'); canvas.setAttribute('aria-hidden', 'true'); canvas.style.cssText = 'position:fixed;inset:0;z-index:-1;width:100vw;height:100vh;pointer-events:none'; (document.querySelector('.shell') || document.body).append(canvas); scene = new MoneyScene(canvas, root, snapshot); void load(); void loadRates(); window.addEventListener('dtf-workforce-notice', refresh); });
  onDestroy(() => { alive = false; window.removeEventListener('dtf-workforce-notice', refresh); scene?.destroy(); canvas?.remove(); });

  // --- Équipe et solde du mois
  $: first = monthStart(today); $: events = data?.events || [];
  $: team = (data?.workers || []).map(w => ({ ...w, bal: balanceOf(events, w.id, first, today, rates[w.id]), rate: rateOnDay(rates[w.id], today) }));
  $: queue = waiting(data);
  let sel = ''; $: if (team.length && !team.some(w => w.id === sel)) sel = team.find(w => w.id === queue.find(x => x.type === 'event')?.row.worker_id)?.id || team[0].id;
  $: who = team.find(w => w.id === sel) || null;

  // --- Nouvelle opération
  let side = 'reward', minutes = 0, code = '', day = '', note = '', all = false, request = crypto.randomUUID();
  $: day = day || today; $: reasons = (data?.reasons || []).filter(r => r.kind === side); $: shown = all ? reasons : reasons.slice(0, low ? 3 : 4); $: bad = side === 'penalty';
  function turn(k) { if (side === k) return; side = k; code = ''; all = false; }
  const put = m => { minutes = minutes === m ? 0 : m; decide = null; };
  $: draftValue = who && minutes ? eventValue({ kind: side, minutes, day }, rates[who.id]) : null;
  $: okDraft = !!who && minutes >= 1 && minutes <= 480 && !!code && !!day && day <= today;
  async function run(work, msg) { if (busy) return false; busy = true; err = ''; let ok = false; try { await work(); ok = true; } catch (e) { err = errMsg(e); } await load(); busy = false; if (ok && msg) toast(msg); return ok; }
  async function save() { if (!okDraft) return; const args = { p_id: request, p_worker: sel, p_day: day, p_code: code, p_minutes: minutes, p_note: note.trim() }; if (await run(() => rpc('chronos_discipline_add', args), bad ? 'سُجّلت المخالفة وتنتظر قرارك' : 'سُجّلت المكافأة وتنتظر قرارك')) { request = crypto.randomUUID(); minutes = 0; code = ''; note = ''; all = false; } }

  // --- Décisions
  let decide = null, why = '', method = 'cash', source = '';
  const name = id => team.find(w => w.id === id)?.name || '';
  function ask(x, to) { decide = { id: x.row.id, type: x.type, to, row: x.row }; why = ''; minutes = 0; if (x.type === 'event') { sel = x.row.worker_id; turn(x.row.kind); } else if (team.some(w => w.id === x.row.worker_id)) sel = x.row.worker_id; }
  $: quick = !decide ? [] : decide.to === 'rejected' ? ['سُجّلت بالخطأ', 'غير صحيح'] : decide.to === 'cancelled' ? ['سُجّلت بالخطأ', 'تسامح'] : decide.to === 'paid' ? ['سُلّم المال'] : ['نعم', 'صحيح'];
  $: needFund = decide?.to === 'paid' && method === 'cash' && treasury; $: okDecide = !!decide && !!why.trim() && !(needFund && !source);
  const ASK = { approved: 'سبب القرار', rejected: 'لماذا ترفض؟', cancelled: 'لماذا تلغي؟', paid: 'كيف سلّمت المال؟', resolved: 'ماذا فعلت؟' }, SEND = { approved: 'أكّد الاعتماد', rejected: 'أكّد الرفض', cancelled: 'أكّد الإلغاء', paid: 'أكّد التسليم', resolved: 'أكّد' };
  async function confirm() {
    if (!okDecide) return; const d = decide, args = { p_id: d.id, p_status: d.to, p_note: why.trim() };
    if (d.to === 'paid' && !await confirmAction('هل سلّمت فعلاً ' + money(d.row.amount) + ' دج إلى ' + (d.row.worker_name || name(d.row.worker_id)) + (needFund ? ' من ' + FUNDS.find(f => f[0] === source)[1] : '') + '؟ سيُسجَّل التسبيق ويُخصم من أجره.')) return;
    if (d.type === 'request') { args.p_method = d.to === 'paid' ? method : null; args.p_source = needFund ? source : null; }
    if (await run(() => rpc(d.type === 'request' ? 'chronos_workforce_decide' : 'chronos_discipline_decide', args), 'حُفظ القرار')) { decide = null; why = ''; }
  }

  // --- Registre
  let filter = 'all';
  const KIND = { reward: 'مكافأة', penalty: 'مخالفة', advance: 'طلب تسبيق', review: 'طلب مراجعة' };
  const stamp = r => r.day || new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Algiers' }).format(new Date(r.created_at));
  $: rows = [...events.map(e => ({ type: 'event', row: e, kind: e.kind })), ...(data?.requests || []).map(r => ({ type: 'request', row: r, kind: r.kind }))].filter(x => filter === 'all' || x.kind === filter || (filter === 'request' && x.type === 'request')).map(x => ({ ...x, at: stamp(x.row), key: x.type + x.row.id })).map(x => ({ ...x, value: x.type === 'event' && counts(x.row) && x.at >= '2026-12-01' ? eventValue(x.row, rates[x.row.worker_id]) : null })).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : String(b.row.created_at).localeCompare(String(a.row.created_at))));
  $: month = events.filter(e => counts(e) && e.day >= first && e.day <= today);
  const tone = k => (k === 'reward' ? 's3-lime' : k === 'penalty' ? 's3-red' : '');

  // --- Mise en page
  let winW = innerWidth, winH = innerHeight; $: low = winH < 760; $: tall = winH >= 850;
  function snapshot() {
    if (view !== 'scale' || !who) return { kind: 'plain' };
    const L = { reward: who.bal.reward.map(e => ({ m: e.minutes })), penalty: who.bal.penalty.map(e => ({ m: e.minutes })) }; if (minutes) L[side].push({ m: minutes, draft: true });
    const v = who.bal.value + (draftValue || 0);
    return { kind: 'scale', side: L, active: side, draft: minutes, dk: [sel, side, minutes].join(), weights: MINUTES, fmt: hm, caption: who.rate == null ? 'بلا سعر ساعة' : '\u2066' + signed(v, money(v)) + '\u2069 دج' };
  }
  function key(e) { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { decide = null; minutes = 0; } }
</script>
<svelte:window bind:innerWidth={winW} bind:innerHeight={winH} on:keydown={key}/>
<div class="s3 rew3" class:s3-low={low} bind:this={root}>
  {#if err}<p class="s3-msg" role="alert">{err}<span class="s3-sp"></span><button type="button" class="s3-btn" on:click={() => { err = ''; void load(); }}>أعد المحاولة</button></p>{/if}
  {#if !data}<p class="w-void">{err ? '' : 'جارٍ تحميل المكافآت…'}</p>
  {:else if view === 'scale'}
    <div class="w-team s3-scroll" role="group" aria-label="اختر عاملاً">{#each team as w (w.id)}<button type="button" aria-pressed={w.id === sel} title={w.name} aria-label="{w.name}، {hm(w.bal.net)}" on:click={() => { sel = w.id; decide = null; }}><span class="s3-ball" style="--c:{avatarColor(w.id)};{w.id === sel ? '--rw:3px;--ring:#8CFFA6' : ''}">{initials(w.name)}</span><b dir="ltr" class:s3-lime={w.bal.net > 0} class:s3-red={w.bal.net < 0}>{w.bal.net ? signed(w.bal.net, hm(w.bal.net)) : '0'}</b></button>{/each}</div>
    <div class="w-body">
      <section class="w-queue s3-glass" aria-label="بانتظار قرارك"><h2><b>{queue.length}</b>بانتظار قرارك</h2>
        <div class="s3-scroll">{#each queue as x (x.type + x.row.id)}{@const r = x.row}{@const on = decide?.id === r.id}{@const v = x.type === 'event' ? eventValue(r, rates[r.worker_id]) : null}<article class:w-on={on}>
          <button type="button" class="w-who" on:click={() => { if (team.some(w => w.id === r.worker_id)) sel = r.worker_id; }}><span class="s3-ball" style="--c:{avatarColor(r.worker_id)}">{initials(r.worker_name)}</span><span class="w-tx"><b dir="auto">{r.worker_name || '؟'}</b><strong class={tone(r.kind)}>{x.type === 'event' ? KIND[r.kind] + ' ' + r.minutes + ' دقيقة' : r.kind === 'advance' ? 'تسبيق ' + money(r.amount) + ' دج' + (r.status === 'approved' ? ' لم يُسلَّم' : '') : KIND.review}</strong></span><span class="w-when">{dayShort(stamp(r))}{#if v != null}<b><bdi dir="ltr">{signed(v, money(v))}</bdi> دج</b>{/if}</span></button>
          {#if r.reason_label || r.note}<p>{[r.reason_label, r.note].filter(Boolean).join('، ')}</p>{/if}
          {#if on}
            <div class="w-ask"><h3>{ASK[decide.to]}</h3>
              {#if decide.to === 'paid'}<div class="s3-well" role="group" aria-label="طريقة الدفع">{#each METHODS as [k, t]}<button type="button" class:s3-on={method === k} aria-pressed={method === k} on:click={() => (method = k)}>{t}</button>{/each}</div>{#if needFund}<div class="s3-pick w-funds">{#each FUNDS as [k, t]}<button type="button" class:s3-on={source === k} aria-pressed={source === k} on:click={() => (source = k)}>{t}</button>{/each}</div>{/if}{/if}
              <input class="s3-in" aria-label="سبب القرار" placeholder="اكتب السبب" maxlength="200" bind:value={why}/><div class="s3-pick">{#each quick as t}<button type="button" class:s3-on={why === t} on:click={() => (why = t)}>{t}</button>{/each}</div>
              <div class="s3-pick w-two"><button type="button" class="s3-btn s3-go" disabled={busy || !okDecide} on:click={confirm}>{needFund && !source ? 'اختر من أين المال' : SEND[decide.to]}</button><button type="button" class="w-back" on:click={() => (decide = null)}>رجوع</button></div></div>
          {:else}<div class="s3-pick w-two"><button type="button" class="w-yes" disabled={busy} on:click={() => ask(x, x.type === 'event' ? 'approved' : r.kind !== 'advance' ? 'resolved' : r.status === 'approved' ? 'paid' : 'approved')}>{x.type === 'event' ? 'اعتمد' : r.kind !== 'advance' ? 'تمت المعالجة' : r.status === 'approved' ? 'سلّمت المال' : 'وافق'}</button><button type="button" disabled={busy} on:click={() => ask(x, 'rejected')}>ارفض</button></div>{/if}
        </article>{:else}<p class="w-calm">لا شيء ينتظرك الآن</p>{/each}</div>
      </section>
      <div class="w-mid">
        <section class="w-scale" data-scale aria-label="ميزان {who?.name || ''}">{#if who}<div class="w-nm"><h1 dir="auto">{who.name}</h1><small class="s3-soft">{[ROLE[who.job] || who.job, who.rate == null ? 'بلا سعر ساعة' : money(who.rate) + ' دج للساعة', monthName(today)].filter(Boolean).map(x => '\u2068' + x + '\u2069').join(' · ')}</small></div>{/if}
          <button type="button" class="w-pan w-pr" aria-label="كفّة المكافآت" aria-pressed={!bad} on:click={() => turn('reward')}></button><button type="button" class="w-pan w-pl" aria-label="كفّة المخالفات" aria-pressed={bad} on:click={() => turn('penalty')}></button></section>
        <section class="w-weights s3-glass" aria-label="أوزان الدقائق"><canvas data-tray aria-hidden="true"></canvas><div>{#each MINUTES as m}<button type="button" data-w aria-label="{m} دقيقة" aria-pressed={minutes === m} on:click={() => put(m)}></button>{/each}</div></section>
      </div>
      <aside class="w-panel s3-glass" aria-label="عملية جديدة">
        <div class="s3-well" role="group" aria-label="نوع العملية"><button type="button" class:s3-on={!bad} aria-pressed={!bad} on:click={() => turn('reward')}>مكافأة</button><button type="button" class:s3-on={bad} class:s3-bad={bad} aria-pressed={bad} on:click={() => turn('penalty')}>مخالفة</button></div>
        <div class="w-step"><button type="button" class="s3-btn s3-round" aria-label="أنقص ربع ساعة" disabled={!minutes} on:click={() => (minutes = Math.max(0, minutes - 15))}><span dir="ltr">–15</span></button><b class:s3-soft={!minutes}>{minutes ? minutes + ' دقيقة' : 'لا وزن بعد'}</b><button type="button" class="s3-btn s3-round" aria-label="زد ربع ساعة" disabled={minutes >= 480} on:click={() => (minutes = Math.min(480, minutes + 15))}><span dir="ltr">+15</span></button></div>
        <h3>السبب{#if reasons.length > shown.length}<button type="button" on:click={() => (all = true)}>كل الأسباب {reasons.length}</button>{:else if all}<button type="button" on:click={() => (all = false)}>أقل</button>{/if}</h3>
        <div class="w-why s3-scroll" class:w-all={all}>{#each shown as r (r.code)}<button type="button" class:w-on={code === r.code} class:w-bad={bad} aria-pressed={code === r.code} on:click={() => (code = r.code)}>{r.label}</button>{:else}<p class="s3-soft">لا أسباب مسجّلة</p>{/each}</div>
        {#if !all}<div class="s3-pick w-dates"><button type="button" class:s3-on={day === today} on:click={() => (day = today)}>اليوم</button><button type="button" class:s3-on={day === addDays(today, -1)} on:click={() => (day = addDays(today, -1))}>أمس</button><input class="s3-in" type="date" aria-label="تاريخ العملية" bind:value={day} max={today}/></div>
          {#if tall}<input class="s3-in w-gap" aria-label="ملاحظة" placeholder="ملاحظة، اختيارية" maxlength="500" bind:value={note}/>{/if}{/if}
        <span class="s3-sp"></span><p class="w-note" class:s3-soft={!minutes} class:s3-lime={minutes && !bad} class:s3-red={minutes && bad}>{!minutes ? 'ضع وزناً من الدقائق في الكفّة' : draftValue == null ? 'لا سعر ساعة له في هذا اليوم، لن تُحسب القيمة' : bad ? 'تنقص ' + money(-draftValue) + ' دج من أجره' : 'تزيد ' + money(draftValue) + ' دج في أجره'}</p>
        <button type="button" class="s3-btn s3-go" disabled={busy || !okDraft} on:click={save}>{busy ? 'جارٍ التسجيل…' : !minutes ? 'اختر الدقائق' : !code ? 'اختر السبب' : bad ? 'سجّل المخالفة' : 'سجّل المكافأة'}</button>{#if !low}<small class="s3-soft w-fine">تُحسب في الأجر من الآن، وتخرج منه إذا رفضتها. <button type="button" on:click={() => out('classic')}>الشكل القديم</button></small>{/if}
      </aside>
    </div>
  {:else}
    <section class="w-log s3-glass" aria-label="سجل المكافآت والمخالفات">
      <div class="w-lh"><div class="s3-well" role="group" aria-label="تصفية السجل">{#each [['all', 'الكل'], ['reward', 'مكافآت'], ['penalty', 'مخالفات'], ['request', 'طلبات العمال']] as [k, t]}<button type="button" class:s3-on={filter === k} aria-pressed={filter === k} on:click={() => (filter = k)}>{t}</button>{/each}</div><span class="s3-soft">في {monthName(today)}: مكافآت {month.filter(e => e.kind === 'reward').length}، مخالفات {month.filter(e => e.kind === 'penalty').length}</span></div>
      <div class="s3-scroll">{#each rows as x (x.key)}{@const r = x.row}<div class="w-r"><span class="s3-soft">{dayShort(x.at)}</span><span class="w-p"><i class="s3-ball" style="--c:{avatarColor(r.worker_id)}">{initials(r.worker_name)}</i><b dir="auto">{r.worker_name || '؟'}</b></span><b class={tone(x.kind)}>{KIND[x.kind] || x.kind}</b><span class="w-t" title={[r.reason_label, r.note].filter(Boolean).join('، ')}>{[r.reason_label, r.note].filter(Boolean).join('، ') || 'بلا ملاحظة'}</span><b>{x.type === 'event' ? r.minutes + ' د' : r.amount ? money(r.amount) + ' دج' : ''}</b><b class={tone(x.kind)}>{#if x.value != null}<bdi dir="ltr">{signed(x.value, money(x.value))}</bdi> دج{/if}</b><b class={r.status === 'pending' || (r.kind === 'advance' && r.status === 'approved') ? 's3-amber' : r.status === 'approved' || r.status === 'paid' || r.status === 'resolved' ? 's3-lime' : 's3-soft'}>{r.kind === 'advance' && r.status === 'approved' ? 'وافقت، لم يُسلَّم' : STATUS[r.status] || r.status}</b><span class="w-t s3-soft" title={[r.actor_name, r.decision_note].filter(Boolean).join('، ')}>{r.decision_note || r.actor_name || ''}</span>
        <span>{#if r.status === 'pending' || (r.kind === 'advance' && r.status === 'approved')}<button type="button" class="s3-btn s3-warn" on:click={() => { out('view', 'scale'); if (team.some(w => w.id === r.worker_id)) sel = r.worker_id; }}>{r.status === 'approved' ? 'سلّم' : 'قرّر'}</button>{:else if x.type === 'event' && r.status === 'approved'}<button type="button" class="s3-btn" on:click={() => ask(x, 'cancelled')}>إلغاء</button>{/if}</span>
        {#if decide?.id === r.id && decide.to === 'cancelled'}<div class="w-cancel"><b>{ASK.cancelled}</b><input class="s3-in" aria-label="سبب الإلغاء" placeholder="اكتب السبب" maxlength="200" bind:value={why}/><div class="s3-pick">{#each quick as t}<button type="button" class:s3-on={why === t} on:click={() => (why = t)}>{t}</button>{/each}</div><button type="button" class="s3-btn s3-warn" disabled={busy || !okDecide} on:click={confirm}>{SEND.cancelled}</button><button type="button" class="s3-btn" on:click={() => (decide = null)}>رجوع</button></div>{/if}
      </div>{:else}<p class="w-calm">لا توجد عمليات</p>{/each}</div>
    </section>
  {/if}
</div>
<style>
  .w-void, .w-calm { margin: auto !important; padding: 24px; text-align: center; font-size: 15px; color: #C4D8CA !important; }
  .w-team { flex: none; display: flex; justify-content: space-between; gap: 6px; height: 74px; padding: 4px 6px 0; overflow: auto hidden; } .w-team button { flex: 1 0 58px; max-width: 110px; display: flex; flex-direction: column; align-items: center; gap: 3px; border-radius: 22px; } .w-team b { font-size: 13px; font-weight: 800; line-height: 18px; color: #A9BFB1; } .w-team b.s3-lime { color: #8CFFA6; } .w-team b.s3-red { color: #FF9C8C; }
  .w-body { flex: 1; min-height: 0; display: flex; gap: 12px; } .w-queue { width: clamp(292px, 21vw, 372px); flex: none; display: flex; flex-direction: column; padding: 18px 14px 12px; } .w-queue h2 { display: flex; align-items: center; gap: 10px; margin: 0 6px 10px; font-size: 17px; font-weight: 800; } .w-queue h2 b { font-size: 30px; line-height: 1; color: #FFC93C; } .w-queue > div { flex: 1; display: flex; flex-direction: column; gap: 8px; }
  article { flex: none; padding: 12px; border-radius: 22px; background: #ffffff0f; } article.w-on { background: #ffffff21; } .w-who { display: flex; align-items: center; gap: 10px; width: 100%; border-radius: 14px; text-align: start; } .w-who .s3-ball { width: 40px; height: 40px; font-size: 13px; } .w-tx { flex: 1; min-width: 0; } .w-tx b, .w-tx strong { display: block; font-size: 14px; font-weight: 700; line-height: 1.3; } .w-tx b { text-align: right; overflow-wrap: anywhere; } .w-tx strong { font-size: 13.5px; } .w-when { text-align: left; font-size: 12.5px; color: #C4D8CA; white-space: nowrap; } .w-when b { display: block; font-weight: 700; } article p { margin: 6px 2px 0 !important; font-size: 13px; line-height: 1.45; color: #DCE8E0; } .w-two { margin-top: 9px; } .w-two button { height: 40px; font-size: 14px; font-weight: 700; } .w-two .w-yes { flex: 1; background: linear-gradient(170deg, #34CC55, #0E7A26); box-shadow: inset 0 1px 1px #ffffff80; } .w-two .w-yes:hover:not(:disabled) { background: linear-gradient(170deg, #3FDB61, #118A2D); } .w-two .s3-go { flex: 1; min-height: 44px; padding: 0 10px; font-size: 14.5px; } .w-two .w-back { flex: none; height: 44px; padding: 0 16px; }
  .w-ask { display: flex; flex-direction: column; gap: 6px; margin-top: 10px; } .w-ask h3 { font-size: 13.5px; font-weight: 700; } .w-ask .s3-in { height: 42px; } .w-ask .s3-pick:not(.w-two) button { height: 36px; font-size: 13px; } .w-funds button { padding: 0 4px; }
  .w-mid { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 10px; } .w-scale { position: relative; flex: 1; min-height: 0; } .w-nm { position: absolute; inset: 0 0 auto; text-align: center; pointer-events: none; } .w-nm h1 { font-size: 24px; font-weight: 800; line-height: 1.25; } .s3-low .w-nm h1 { font-size: 19px; } .w-nm small { font-size: 13.5px; font-weight: 600; } .w-pan { position: absolute; top: 14%; width: 36%; height: 52%; border-radius: 28px; } .w-pan.w-pr { right: 0; } .w-pan.w-pl { left: 0; }
  .w-weights { position: relative; flex: none; height: 132px; } .s3-low .w-weights { height: 92px; } .w-weights canvas { position: absolute; left: 0; top: 0; width: 100%; height: 100%; pointer-events: none; } .w-weights div { position: absolute; inset: 4px 18px; display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); } .w-weights button { border-radius: 26px; } .w-weights button:hover { background: #ffffff0f; }
  .w-panel { width: clamp(308px, 23vw, 384px); flex: none; display: flex; flex-direction: column; padding: 18px; } .w-panel .s3-well { flex: none; } .w-panel .s3-well button { height: 46px; border-radius: 23px; font-size: 16px; } .w-panel .s3-well { border-radius: 27px; } .w-step { flex: none; display: flex; align-items: center; justify-content: space-between; height: 54px; margin-top: 14px; padding: 0 5px; border-radius: 27px; background: #0000005c; box-shadow: inset 0 1px 3px #0009, 0 1px 0 #ffffff1a; } .w-step b { font-size: 19px; font-weight: 800; } .w-panel h3 { flex: none; display: flex; justify-content: space-between; margin: 14px 4px 6px; font-size: 14.5px; font-weight: 700; } .w-panel h3 button { font-size: 13px; font-weight: 700; color: #8CFFA6; }
  .w-why { flex: 0 1 auto; display: flex; flex-direction: column; gap: 6px; } .w-why button { flex: none; min-height: 44px; padding: 5px 16px; border-radius: 22px; text-align: start; font-size: 13.5px; font-weight: 600; line-height: 1.35; background: #ffffff12; transition: background .15s; } .w-why button:hover { background: #ffffff24; } .w-why .w-on, .w-why .w-on:hover { background: #3BE06252; } .w-why .w-on.w-bad, .w-why .w-on.w-bad:hover { background: #FF6B5757; } .w-dates { flex: none; margin-top: 12px; } .w-dates .s3-in { flex: 1 1 130px; width: 130px; height: 42px; padding: 0 12px; } .w-gap { margin-top: 10px; } .w-note { margin: 8px 4px !important; font-size: 15px; font-weight: 700; } .w-note.s3-lime { color: #8CFFA6; } .w-note.s3-red { color: #FF9C8C; } .w-note.s3-soft { color: #C4D8CA; } .w-fine { margin: 9px 4px 0; font-size: 12.5px; } .w-fine button { font-size: 12.5px; font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }
  .s3-low .w-queue, .s3-low .w-panel { padding-top: 12px; padding-bottom: 12px; } .s3-low .w-panel .s3-well button { height: 38px; font-size: 14.5px; } .s3-low .w-step { height: 48px; margin-top: 7px; } .s3-low .w-step .s3-round { height: 40px; } .s3-low .w-panel h3 { margin: 7px 4px 4px; } .s3-low .w-why button { min-height: 36px; font-size: 13px; } .s3-low .w-dates { margin-top: 7px; } .s3-low .w-dates button, .s3-low .w-dates .s3-in { height: 36px; } .s3-low .w-note { margin: 5px 4px !important; font-size: 14px; } .s3-low .w-panel > .s3-go { min-height: 46px; } .s3-low .w-team { height: 70px; }
  .w-log { flex: 1; min-height: 0; display: flex; flex-direction: column; padding: 16px 22px 14px; } .w-lh { flex: none; display: flex; align-items: center; gap: 18px; margin-bottom: 8px; font-size: 14.5px; font-weight: 600; } .w-log > .s3-scroll { flex: 1; display: flex; flex-direction: column; } .w-r { flex: none; display: grid; grid-template-columns: 92px minmax(170px, 1.1fr) 96px minmax(0, 2.4fr) 82px 112px 132px minmax(0, 1fr) 84px; align-items: center; gap: 14px; min-height: 58px; border-bottom: 1px solid #ffffff1a; font-size: 14px; } .s3-low .w-r { min-height: 46px; } .w-r > b { font-weight: 700; white-space: nowrap; } .w-p { display: flex; align-items: center; gap: 10px; min-width: 0; } .w-p b { overflow: hidden; text-overflow: ellipsis; font-weight: 700; white-space: nowrap; } .w-p .s3-ball { width: 34px; height: 34px; font-size: 12px; font-style: normal; } .w-t { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .w-r .s3-btn { height: 36px; border-radius: 18px; font-size: 13.5px; } .w-cancel { grid-column: 1 / -1; display: flex; align-items: center; gap: 10px; padding: 4px 0 12px; } .w-cancel .s3-in { flex: 1; } .w-cancel .s3-pick button { height: 38px; }
  @media (max-width: 1239px) { .w-queue { width: 270px; } .w-panel { width: 290px; padding: 16px 14px; } .w-r { grid-template-columns: 80px minmax(130px, 1fr) 84px minmax(0, 1.6fr) 70px 100px 116px 78px; gap: 10px; } .w-r > :nth-child(8) { display: none; } }
</style>
