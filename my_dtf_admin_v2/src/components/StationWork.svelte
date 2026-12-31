<script>
  // Liste du travail : « عندي » (réservées par l'opérateur) puis la file commune, et le détail de la commande choisie.
  // Aucune règle ici : les actions sont celles de Printer.svelte (mêmes RPC, mêmes confirmations).
  import { fade } from 'svelte/transition';
  import { flip } from 'svelte/animate';
  import { me, svcName, machineSvcs, machineCan } from '../lib/store.js';
  import { m, dur, minsSince, MODE } from '../lib/fmt.js';
  import { primaryAction } from '../lib/stationStage.js';
  import Icon from './Icon.svelte';
  import StationArt from './StationArt.svelte';
  import BinStatus from './BinStatus.svelte';
  import ConfirmationPanel from './ConfirmationPanel.svelte';
  import { openOrder } from '../lib/openOrder.js';
  export let cur, stageOrder = null, mine = [], claimed = [], queue = [], th = {}, recovery = {}, busy = '', blocked = false;
  export let claim, unclaim, start, finish, physicalFinish, saveLength, needOf, reload, go;
  let search = '', selId = null, sheet = false, lenOpen = false, len = '';
  const calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // « عندي » se remplit comme un liquide : la ligne monte puis se pose.
  const pour = () => ({ duration: calm ? 0 : 480, css: (t, u) => `transform:translateY(${u * 24}px) scaleY(${1 - .14 * u + .05 * Math.sin(t * Math.PI)});transform-origin:bottom;opacity:${Math.min(1, t * 2.2)}` });

  $: others = queue.filter(o => o.printer_id !== $me.id);
  $: found = others.filter(o => !search.trim() || ('MD' + o.code + ' ' + (o.client_name || '') + ' ' + (o.client_note || '')).toLowerCase().includes(search.trim().toLowerCase()));
  $: owned = [...mine.filter(o => o.id !== stageOrder?.id), ...claimed];
  $: all = [...mine, ...claimed, ...others];
  $: sel = all.find(o => o.id === selId) || owned[0] || others[0] || stageOrder || null;
  $: if (selId && !all.some(o => o.id === selId)) { selId = null; sheet = false; }
  $: act = Object.fromEntries(all.map(o => [o.id, primaryAction(o, { me: $me.id, rec: recovery[o.id], blocked })]));
  $: pr = sel?.production?.enabled ? sel.production : null;
  $: rec = sel ? recovery[sel.id] : null;
  $: isMine = sel && sel.printer_id === $me.id;

  function select(o, open = true) { if (selId !== o.id) lenOpen = false; selId = o.id; sheet = open; }
  function run(o) {
    const a = act[o.id]; select(o, a.kind === 'confirm');
    if (a.off || a.kind === 'confirm') return;
    if (a.kind === 'claim') return claim(o);
    if (a.kind === 'start') return start(o);
    return finish(o);
  }
  const meters = o => o.production?.enabled ? m(o.production.remaining_m) : +o.billed_meters > 0 ? m(o.billed_meters) : 'حسب الطباعة';
  function editLength() { lenOpen = true; len = +sel.billed_meters > 0 ? String(+sel.billed_meters) : ''; }
  async function save() { if (await saveLength(sel, len)) lenOpen = false; }
  const waitMin = o => Math.max(0, Math.floor(minsSince(o.updated_at) || 0));
  const ageT = o => { const x = waitMin(o); return x < 60 ? x + ' د' : Math.floor(x / 60) + ' سا'; };
  const ageC = o => { const x = waitMin(o); return x < 30 ? '#5CC98A' : x < 90 ? '#F0B84A' : '#E5776D'; };
  const ageP = o => Math.min(100, waitMin(o) / 1.8);
  const state = o => o.status === 'printing' ? ['قيد الطباعة', 'g'] : o.needs_confirmation ? ['تحتاج تأكيداً', 'a'] : o.printer_id === $me.id ? ['عندك', 'g'] : ['في الطابور', ''];
</script>

<div class="sw" class:alone={!sel}>
  <div class="lists">
    <div class="stage"><slot/></div>
    <div class="hd"><h3 class="mineT">عندي</h3><span>{owned.length}</span></div>
    {#each owned as o (o.id)}
      <div class="row1 own" class:sel={sel?.id === o.id} in:pour animate:flip={{ duration: calm ? 0 : 320 }}>
        <button class="open" on:click={() => select(o)}><span class="age" style="--c:{ageC(o)};--p:{ageP(o)}%" title="مدة الانتظار"><b>{ageT(o)}</b></span><bdi class="code">MD {o.code}</bdi><span class="cl"><b>{o.client_name || '—'}</b><em>{o.status === 'printing' ? 'تُطبع' : 'لك'}</em></span><span class="mt">{meters(o)}</span></button>
        <button class="act solid" disabled={busy === o.id || act[o.id].off} on:click={() => run(o)}>{act[o.id].text}</button>
      </div>
    {:else}<p class="none">{stageOrder ? 'لا توجد طلبية أخرى عندك.' : 'لا توجد طلبية عندك. خذ واحدة من الطابور.'}</p>{/each}

    <div class="hd"><h3>الطابور</h3><span>{others.length}</span>{#if others.length > 5}<input aria-label="بحث في الطابور" placeholder="رقم الطلبية أو الزبون" bind:value={search}/>{/if}</div>
    {#each found as o (o.id)}
      <div class="row1" class:sel={sel?.id === o.id} animate:flip={{ duration: calm ? 0 : 320 }} out:fade={{ duration: calm ? 0 : 140 }}>
        <button class="open" on:click={() => select(o)}><span class="age" style="--c:{ageC(o)};--p:{ageP(o)}%" title="مدة الانتظار"><b>{ageT(o)}</b></span><bdi class="code">MD {o.code}</bdi><span class="cl"><b>{o.trusted ? '⭐ ' : ''}{o.client_name || '—'}</b><small class:warn={o.needs_confirmation}>{o.needs_confirmation ? 'اتصل بالزبون للتأكيد' : 'تنتظر منذ ' + dur(minsSince(o.updated_at))}</small></span><span class="mt">{meters(o)}</span></button>
        <button class="act fill" class:amber={act[o.id].kind === 'confirm'} class:pouring={busy === o.id} disabled={busy === o.id || act[o.id].off} on:click={() => run(o)}><i></i><span>{act[o.id].text}</span></button>
      </div>
    {:else}<p class="none">{search.trim() ? 'لا نتيجة لهذا البحث.' : 'الطابور فارغ.'}</p>{/each}
  </div>

  {#if sel}{@const st = state(sel)}
    {#if sheet}<button class="veil" aria-label="إغلاق التفاصيل" on:click={() => sheet = false}></button>{/if}
    <aside class="info" class:show={sheet} aria-label="تفاصيل الطلبية">
      <button class="close" aria-label="إغلاق" on:click={() => sheet = false}><Icon name="x" size={18}/></button>
      {#if (th[sel.id] || []).length}<button class="big" aria-label="فتح الملفات" on:click={() => openOrder(sel.id, { work: true })}>{#each th[sel.id].slice(0, 4) as f (f.storage_path)}<StationArt list={[f]} size={th[sel.id].length > 1 ? 84 : 148}/>{/each}{#if th[sel.id].length > 4}<span class="muted">و{th[sel.id].length - 4} ملفات أخرى</span>{/if}</button>{/if}
      <div class="id"><div><h3><bdi>MD {sel.code}</bdi></h3><b>{sel.client_name || '—'}</b></div>{#if sel.client_phone}<a class="round" href="tel:{sel.client_phone}" aria-label="اتصال بالزبون"><Icon name="phone" size={19}/></a>{/if}</div>
      <BinStatus bins={sel.bins}/>
      {#if sel.needs_confirmation}<ConfirmationPanel o={sel} onDone={reload}/>{/if}
      <dl>
        <dt>الحالة</dt><dd class={st[1]}>{st[0]}</dd>
        <dt>الخدمة</dt><dd class:r={!machineCan($machineSvcs, cur.id, sel.service_id)}>{svcName(sel.service_id || 'dtf')}</dd>
        {#if sel.opt_label}<dt>الخيارات</dt><dd>{sel.opt_label}</dd>{/if}
        <dt>الطول</dt><dd>{+sel.billed_meters > 0 ? m(sel.billed_meters) : 'حسب الطباعة'}</dd>
        {#if pr}<dt>المطبوع الصالح</dt><dd>{m(pr.accepted_m)} من {m(pr.target_m)}</dd>{/if}
        {#if sel.delivery_mode}<dt>الاستلام</dt><dd>{MODE[sel.delivery_mode] || sel.delivery_mode}</dd>{/if}
      </dl>
      {#if sel.client_note}<p class="msg pre">{sel.client_note}</p>{/if}
      {#if cur.roll_code && sel.status !== 'printing' && needOf(sel) > 0}{@const nd = needOf(sel)}{@const rl = +cur.roll_remaining}{@const ok = nd <= rl}<div class="rollbar" class:bad={!ok}><div><span>الطول المطلوب</span><b dir="ltr">{m(nd, 1)}</b></div><i><u style="width:{Math.min(100, nd / Math.max(1, rl, nd) * 100)}%"></u></i><small>{ok ? 'الرولو يكفي، يبقى ' + m(rl - nd, 1) : 'الرولو فيه ' + m(rl, 1) + ' والطلبية تحتاج ' + m(nd, 1) + '.'}</small></div>{/if}
      {#if sel.design_handoff?.required}<p class="msg" class:warn={!sel.design_handoff.downloaded_by_me}>{sel.design_handoff.downloaded_by_me ? 'ملف المصمم محفوظ في هذا الحاسوب.' : 'نزّل ملف المصمم قبل البدء.'}</p>{/if}
      {#if pr && +pr.pending > 0}<button class="msg warn link" on:click={() => go('quality')}>طبعات تنتظر تقييم الجودة: {pr.pending}</button>{/if}
      {#if rec}<div class="msg warn"><b>استرجاع:</b> {rec.all_ready ? 'كل الملفات جاهزة للتأكيد.' : 'المتبقي ' + (rec.remaining_m == null ? 'غير محدد' : m(rec.remaining_m, 3))}
        {#each rec.jobs || [] as j}<div dir="auto">{j.job_key} — {j.remaining_m == null ? 'حدد الطول' : m(j.remaining_m, 3)}</div>{/each}
        {#if rec.other_files > 0}<div>ملفات أخرى لم تكتمل: {rec.other_files}</div>{/if}
        {#if rec.pending > 0 || rec.unknown_targets > 0}<button class="link" on:click={() => go('quality')}>راجع التقييم أو الطول في «الجودة»</button>{/if}
        {#if !rec.auto_stock && !rec.all_ready}<div>راجع المدير: الخصم التلقائي غير مفعّل.</div>{/if}</div>{/if}
      <div class="acts">
        {#if act[sel.id].kind !== 'confirm' && sel.id !== stageOrder?.id}<button class="go" disabled={busy === sel.id || act[sel.id].off} on:click={() => run(sel)}>{act[sel.id].text}</button>{/if}
        <button on:click={() => openOrder(sel.id, { work: true })}>{sel.design_handoff?.required ? 'فتح ملف المصمم' : 'فتح الملفات'}، رفض أو إلغاء</button>
        {#if sel.status !== 'printing' && sel.order_type !== 'products' && !rec}
          {#if lenOpen}<form class="len" on:submit|preventDefault={save}><input aria-label="الطول بالمتر" inputmode="decimal" placeholder="الطول بالمتر" bind:value={len}/><button class="go" disabled={busy === sel.id}>حفظ</button><button type="button" on:click={() => lenOpen = false}>إلغاء</button></form>
          {:else}<button disabled={busy === sel.id} on:click={editLength}>تعديل الطول بعد فحص PrintExp</button>{/if}
        {/if}
        {#if sel.status === 'printing' && pr && !pr.ready && +pr.pending === 0 && +pr.remaining_m > 0}<button disabled={busy === sel.id} on:click={() => physicalFinish(sel)}>تأكيد الانتهاء يدوياً</button>{/if}
        {#if isMine && sel.status === 'ready_to_print'}<button class="back" disabled={busy === sel.id} on:click={() => unclaim(sel)}>إرجاعها إلى الطابور</button>{/if}
      </div>
    </aside>
  {/if}
</div>

<style>
  .sw { display: grid; grid-template-columns: minmax(0, 1fr) 372px; gap: 20px; align-items: start; }
  .sw.alone { grid-template-columns: minmax(0, 1fr); }
  .lists { min-width: 0; } .stage { display: grid; gap: 14px; margin-bottom: 14px; }
  .hd { display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 0 14px; color: var(--muted); } .hd h3 { font-size: 17px; font-weight: 700; color: var(--text); } .hd h3.mineT { color: var(--accent2); } .hd:not(:first-child) { margin-top: 12px; }
  .hd input { margin-inline-start: auto; width: 230px; padding: 7px 14px; border-radius: 18px; font-size: 14px; }
  .none { padding: 12px 14px; color: var(--muted); }
  .row1 { display: flex; align-items: center; padding-inline-end: 12px; border-radius: 26px; border: 1px solid #ffffff10; background: #111C16; margin-bottom: 8px; transition: transform .18s cubic-bezier(.3,1.5,.5,1), border-color .15s; } .row1:hover { transform: translateY(-2px); }
  .age { flex: none; width: 52px; height: 52px; border-radius: 50%; display: grid; place-items: center; background: conic-gradient(var(--c) var(--p), #22332A 0); } .age b { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 50%; background: #0B1610; font-size: 12px; line-height: 1.1; text-align: center; font-variant-numeric: tabular-nums; }
  .rollbar { padding: 12px 14px; border-radius: 22px; background: #0B1610; box-shadow: inset 0 0 0 1px #24372B; display: grid; gap: 8px; } .rollbar div { display: flex; align-items: baseline; justify-content: space-between; } .rollbar span, .rollbar small { color: var(--muted); font-size: 14px; } .rollbar b { font-size: 26px; } .rollbar i { position: relative; display: block; height: 14px; border-radius: 7px; background: #07100B; box-shadow: inset 0 2px 5px #000; overflow: hidden; } .rollbar u { position: absolute; inset-block: 0; inset-inline-start: 0; border-radius: 7px; background: linear-gradient(90deg, #1B6E44, #2C8F5A); transition: width .6s; } .rollbar.bad { background: #2A1E08; box-shadow: inset 0 0 0 1px #8A5A1E; } .rollbar.bad u { background: linear-gradient(90deg, #85590B, #F0B84A); } .rollbar.bad small { color: #FFE0A0; } 
  .own { background: #143022; border-color: #2FA46366; box-shadow: inset 0 1px 0 #ffffff24; } .own:hover { background: #1F432F; }
  .row1.sel { border-color: var(--accent2); box-shadow: 0 0 0 1px var(--accent2); }
  .open { flex: 1; min-width: 0; min-height: 72px; padding: 0 14px; display: grid; grid-template-columns: 54px 100px minmax(0, 1fr) auto; align-items: center; gap: 14px; text-align: start; border-radius: 18px; }
  .code { font-size: 21px; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; } .cl { min-width: 0; } .cl b { font-weight: 600; font-size: 16px; overflow-wrap: anywhere; } .cl small { display: block; font-size: 13.5px; color: var(--muted); } .cl small.warn { color: var(--amber); }
  .cl em { display: inline-block; margin-inline-start: 10px; padding: 1px 11px; border-radius: 10px; font-style: normal; font-size: 13px; font-weight: 700; background: var(--accent2); color: var(--accent-ink); }
  .mt { font-variant-numeric: tabular-nums; white-space: nowrap; }
  .act { flex: none; position: relative; overflow: hidden; width: 138px; min-height: 50px; padding: 0 8px; border-radius: 25px; font-weight: 700; } .act:disabled:not(.pouring) { opacity: .5; cursor: not-allowed; } .act:active:not(:disabled) { transform: scale(.97); }
  .solid { background: var(--accent2); color: var(--accent-ink); }
  .fill { background: #1F2D25; box-shadow: inset 0 1px 0 #ffffff24; color: var(--accent3); } .fill.amber { color: var(--amber); }
  .fill i { position: absolute; inset: 0; background: var(--accent2); transform: translateY(105%); transition: transform .45s cubic-bezier(.4,0,.2,1); } .fill.amber i { background: var(--amber); } .fill span { position: relative; }
  .fill:hover:not(:disabled) i { transform: translateY(86%); } .fill.pouring i { transform: none; } .fill.pouring { color: var(--accent-ink); }
  .info { position: sticky; top: 84px; max-height: calc(100vh - 100px); overflow-y: auto; display: flex; flex-direction: column; gap: 14px; padding: 20px; border-radius: 30px; background: #0E1813; box-shadow: inset 0 0 0 1px #38634C; }
  .big { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px; min-height: 168px; padding: 10px; border-radius: 18px; background: #121B16; box-shadow: inset 0 0 0 1px #ffffff12; }
  .id { display: flex; align-items: center; gap: 10px; } .id > div { flex: 1; min-width: 0; } .id h3 { font-size: 28px; font-weight: 700; line-height: 1.2; font-variant-numeric: tabular-nums; } .id b { font-size: 17px; font-weight: 600; color: var(--accent3); }
  .round { flex: none; width: 46px; height: 46px; border-radius: 50%; display: grid; place-items: center; background: #1F2D25; color: var(--text); box-shadow: inset 0 1px 0 #ffffff24; }
  dl { display: grid; grid-template-columns: auto 1fr; } dt, dd { padding: 7px 0; border-bottom: 1px solid #ffffff12; } dt { color: var(--muted); } dd { text-align: end; font-weight: 600; } dd.g { color: var(--accent2); } dd.a { color: var(--amber); } dd.r { color: #FF9C9C; }
  .msg { padding: 10px 12px; border-radius: 14px; background: #ffffff0a; font-size: 14px; text-align: start; } .pre { white-space: pre-wrap; overflow-wrap: anywhere; } .msg.warn { background: #FBBF2414; color: #FFDF8F; } .link { text-decoration: underline; text-underline-offset: 3px; }
  .acts { display: grid; gap: 8px; } .acts button { min-height: 44px; padding: 0 12px; border-radius: 22px; font-weight: 600; background: #1F2D25; box-shadow: inset 0 1px 0 #ffffff24; } .acts button:hover { background: #26382E; } .acts button:disabled { opacity: .5; }
  .acts .go { min-height: 58px; font-size: 17px; border-radius: 29px; background: var(--accent2); color: var(--accent-ink); font-weight: 700; box-shadow: 0 12px 28px -14px var(--accent2); } .acts .go:hover { background: #74D69D; } .acts .back { background: none; box-shadow: none; color: #FF9C9C; }
  .len { display: flex; gap: 6px; } .len input { min-width: 0; border-radius: 22px; }
  .close, .veil { display: none; }
  .sw button:focus-visible, .sw a:focus-visible { outline: 2px solid var(--accent3); outline-offset: 2px; }
  @media (max-width: 1240px) {
    .sw { grid-template-columns: minmax(0, 1fr); }
    .info { display: none; position: fixed; z-index: 120; top: auto; inset-inline: 12px; bottom: 12px; max-height: 84vh; box-shadow: 0 0 0 1px #ffffff1f, 0 24px 80px #000c; } .info.show { display: flex; }
    .veil.veil { display: block; position: fixed; inset: 0; z-index: 119; background: #05080699; }
    .close { display: grid; place-items: center; align-self: flex-end; width: 40px; height: 40px; border-radius: 50%; background: #1F2D25; margin-bottom: -8px; }
  }
  @media (max-width: 700px) { .open { grid-template-columns: 46px minmax(0, 1fr) auto; column-gap: 12px; padding: 8px 10px; } .cl { grid-column: 2; grid-row: 2; } .age { grid-row: 1 / 3; } .mt { grid-row: 1; grid-column: 3; } .act { width: 104px; font-size: 14px; } .code { font-size: 18px; } .row1 { padding-inline-end: 8px; } .hd input { width: 150px; } }
  @media (prefers-reduced-motion: reduce) { .fill i { transition: none; } }
</style>
