<script>
  // Poste d'impression 2027 : machine, file et table lumineuse sur un seul écran.
  // Aucune règle ici : les actions sont celles de Printer.svelte (mêmes RPC, mêmes confirmations que l'ancienne interface).
  import { me, svcName, machineSvcs, machineCan, openSheet, openModal } from '../lib/store.js';
  import { errMsg } from '../lib/sb.js';
  import { m, dur, minsSince, MODE } from '../lib/fmt.js';
  import { primaryAction } from '../lib/stationStage.js';
  import { orderRows } from '../lib/orderRows.js';
  import { openOrder } from '../lib/openOrder.js';
  import { copyPrintName, onWindows } from '../lib/orderFiles.js';
  import Icon from './Icon.svelte';
  import StationArt from './StationArt.svelte';
  import StationFilm from './StationFilm.svelte';
  import StationFiles from './StationFiles.svelte';
  import StationAdjust from './StationAdjust.svelte';
  import BinStatus from './BinStatus.svelte';
  import ConfirmationPanel from './ConfirmationPanel.svelte';
  import MachineSheet from '../views/MachineSheet.svelte';
  import Waste from '../views/Waste.svelte';
  export let cur, stage, need = 0, doneN = 0, doneM = 0, mine = [], claimed = [], queue = [], th = {}, recovery = {}, busy = '', blocked = false;
  export let claim, unclaim, start, finish, physicalFinish, needOf, reload, go;
  let search = '', selId = null, imgs = [], imgsOf = null, loading = false, imgErr = '', fileId = null, copies = {}, urls = {}, dl = [], cloud = [], allSaved = false, filesUi, seq = 0, desk;
  const win = onWindows();
  $: others = queue.filter(o => o.printer_id !== $me.id);
  $: all = [...mine, ...claimed, ...others];
  $: hit = o => !search.trim() || ('MD' + o.code + ' ' + (o.client_name || '') + ' ' + (o.client_note || '')).toLowerCase().includes(search.trim().toLowerCase());
  $: groups = [['عندي', [...mine, ...claimed].filter(hit)], ['الطابور', others.filter(hit)]];
  $: sel = all.find(o => o.id === selId) || mine[0] || claimed[0] || others[0] || null;
  $: if (sel && sel.id !== imgsOf) openFiles(sel.id);
  async function openFiles(id) { const t = ++seq; imgsOf = id; imgs = []; fileId = null; copies = {}; imgErr = ''; loading = true; try { const r = await orderRows(id); if (t === seq) imgs = r || []; } catch (e) { if (t === seq) imgErr = errMsg(e); } if (t === seq) loading = false; }
  async function refresh() { const id = sel?.id, t = seq; if (!id) return imgs; const r = (await orderRows(id)) || []; if (t === seq) imgs = r; return r; }
  function pick(o) { selId = o.id; if (typeof innerWidth !== 'undefined' && innerWidth < 1100) desk?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }

  $: act = sel ? primaryAction(sel, { me: $me.id, rec: recovery[sel.id], blocked }) : null;
  $: pr = sel?.production?.enabled ? sel.production : null; $: rec = sel ? recovery[sel.id] : null;
  $: handoff = !!sel?.design_handoff?.required;
  // Avant l'impression, on propose d'abord d'enregistrer les fichiers encore dans le nuage (Windows seulement).
  $: grab = act?.kind === 'start' && win && !handoff && cloud.length > 0;
  $: label = !act ? '' : grab ? (dl.length ? 'جارٍ التنزيل…' : cloud.length > 1 ? 'تنزيل كل الملفات' : 'تنزيل الملف') : act.kind === 'finish' && sel.status === 'printing' ? 'انتهت الطباعة' : act.text;
  function main() { if (grab) return filesUi?.get(cloud); return begin(); }
  function begin() { if (act.kind === 'claim') return claim(sel); if (act.kind === 'start') return start(sel); if (act.kind === 'finish') return finish(sel); }
  const meters = o => o.production?.enabled ? m(o.production.remaining_m) : +o.billed_meters > 0 ? m(o.billed_meters) : 'حسب الطباعة';
  const wait = o => Math.max(0, Math.floor(minsSince(o.updated_at) || 0));
  const state = o => o.status === 'printing' ? ['قيد الطباعة', 'b'] : o.needs_confirmation ? ['تحتاج تأكيداً', 'a'] : o.printer_id === $me.id ? ['عندي', 'g'] : ['في الطابور', 'a'];
  $: editable = sel && sel.status === 'ready_to_print' && sel.order_type !== 'products' && !rec && !sel.needs_confirmation;
  const work = () => openOrder(sel.id, { work: true });
  const allFiles = () => openModal(StationFiles, { o: sel, imgs, urls, full: true, stage: true, reload: refresh, bad: work, locked: handoff ? 'ملف الطباعة من المصمم، افتحه من تفاصيل الطلبية.' : '' });

  // Machine
  $: rollLen = +cur.roll_length > 0 ? +cur.roll_length : 100; $: rollLv = cur.roll_code ? Math.max(0, Math.min(1, +cur.roll_remaining / rollLen)) : 0;
  $: low = !cur.roll_code || +cur.roll_remaining <= (+cur.alert_m || 10) || need > +cur.roll_remaining;
  $: live = ['printing', 'paused', 'preparing', 'started'].includes(stage.mode);
  $: who = stage.order ? 'MD ' + stage.order.code + ' · ' + (stage.order.client_name || '') : stage.code ? 'MD ' + stage.code : stage.job || '';
  $: say = { printing: 'تطبع الآن', paused: 'متوقفة مؤقتاً', preparing: 'في التحضير', started: 'بدأت الطباعة', down: 'الآلة في عطل', maintenance: 'الآلة في الصيانة', offline: 'لا توجد قراءة حديثة، تأكد أن PrintExp مفتوح', idle: 'جاهزة، خذ أول طلبية من الطابور' }[stage.mode] || '';
  $: tone = ['down', 'maintenance'].includes(stage.mode) ? 'r' : live ? 'g' : 'a';
  const sheet = () => openSheet(MachineSheet, { id: cur.id });
</script>

<div class="dk">
  <section class="gl mc" aria-label="الآلة {cur.name}">
    <div class="nm"><h2 dir="auto"><i class={tone}></i>{cur.name}</h2><p class={tone}>{say}{#if live && who}{' '}<bdi>{who}</bdi>{/if}</p>
      {#if live}<div class="pb" role="progressbar" aria-valuenow={stage.pct == null ? undefined : Math.round(stage.pct)} aria-label="تقدّم الطباعة"><u style="width:{stage.pct ?? 0}%"></u></div><small>{[stage.pct != null ? Math.round(stage.pct) + '%' : '', stage.printed != null ? m(stage.printed) + (stage.planned ? ' من ' + m(stage.planned) : '') : '', stage.remaining != null ? 'يبقى ' + dur(stage.remaining / 60) : ''].filter(Boolean).join(' · ')}</small>{/if}</div>
    <button class="ga" on:click={sheet}><span style="--p:{rollLv * 100}%;--c:{low ? '#FF8E7A' : '#6FE3A0'}"><b>{cur.roll_code ? Math.round(+cur.roll_remaining) : '—'}</b></span><em><strong>الرولو</strong><small>{cur.roll_code ? 'متر من ' + Math.round(rollLen) : 'لا يوجد'}</small></em></button>
    <div class="ga"><span style="--p:{Math.min(100, need / Math.max(1, +cur.roll_remaining || rollLen) * 100)}%;--c:#FFD58A"><b>{need >= 10 ? Math.round(need) : need.toFixed(1)}</b></span><em><strong>الطابور</strong><small>متر في {queue.length} طلبيات</small></em></div>
    <button class="ga" on:click={() => go('history')}><span style="--p:{Math.min(100, doneM / .6)}%;--c:#8DB8FF"><b>{(+doneM || 0).toFixed(1)}</b></span><em><strong>طُبع اليوم</strong><small>متر في {doneN} طلبيات</small></em></button>
    <div class="mb"><button class="gh" on:click={sheet}><Icon name="roll" size={18}/>تبديل الرولو</button><button class="gh" on:click={() => openModal(Waste, { machine: cur.id })}>هدر</button><button class="rd" on:click={sheet}>عطل</button></div>
    {#if cur.roll_code && need > +cur.roll_remaining}<p class="wn">الطابور يحتاج {m(need, 1)} والرولو فيه {m(cur.roll_remaining, 1)}، جهّز الرولو التالي.</p>{/if}
  </section>
  <slot/>

  <div class="mn">
    <section class="gl qu" aria-label="الطلبيات">
      <input class="se" aria-label="بحث في الطلبيات" placeholder="رقم الطلبية أو الزبون" bind:value={search}/>
      {#each groups as [t, list], g}
        {#if list.length || g === 1}<h3>{t}<span>{list.length}</span></h3>{/if}
        {#each list as o (o.id)}<button class="ro" class:on={sel?.id === o.id} aria-pressed={sel?.id === o.id} on:click={() => pick(o)}>
          <StationArt list={th[o.id] || []} size={56}/>
          <span class="rt"><b><bdi>MD {o.code}</bdi></b><small dir="auto">{o.trusted ? '⭐ ' : ''}{o.client_name || '—'}</small></span>
          <span class="rm"><b>{meters(o)}</b><small class={o.needs_confirmation ? 'a' : wait(o) > 90 ? 'r' : 'g'}>{o.status === 'printing' ? 'تُطبع' : o.needs_confirmation ? 'اتصل للتأكيد' : 'منذ ' + dur(wait(o))}</small></span></button>{/each}
        {#if g === 1 && !list.length}<p class="em">{search.trim() ? 'لا نتيجة لهذا البحث.' : 'الطابور فارغ.'}</p>{/if}
      {/each}
    </section>

    <section class="gl wk" bind:this={desk} aria-label="الطلبية المختارة">
      {#if sel}{@const st = state(sel)}
        <header><div><h2><bdi>MD {sel.code}</bdi><em class={st[1]}>{st[0]}</em></h2><p><bdi>{sel.client_name || '—'}</bdi> · <span class:r={!machineCan($machineSvcs, cur.id, sel.service_id)}>{svcName(sel.service_id || 'dtf')}</span>{sel.opt_label ? ' · ' + sel.opt_label : ''}{sel.delivery_mode ? ' · ' + (MODE[sel.delivery_mode] || sel.delivery_mode) : ''}</p></div>
          {#if sel.client_phone}<a class="rn" href="tel:{sel.client_phone}" aria-label="اتصال بالزبون"><Icon name="phone" size={20}/></a>{/if}</header>
        <BinStatus bins={sel.bins}/>
        {#if sel.needs_confirmation}<ConfirmationPanel o={sel} onDone={reload}/>{/if}
        {#if sel.client_note}<p class="ms pre">{sel.client_note}</p>{/if}
        <StationFilm {imgs} {copies} {loading} bind:sel={fileId} bind:urls/>
        {#if imgErr}<p class="ms w">تعذّر فتح الملفات: {imgErr} <button class="lk" on:click={() => openFiles(sel.id)}>إعادة المحاولة</button></p>{/if}
        {#key sel.id}<StationFiles bind:this={filesUi} o={sel} bind:imgs {urls} bind:sel={fileId} bind:busy={dl} bind:cloud bind:allSaved reload={refresh} more={allFiles} locked={handoff ? (sel.design_handoff.downloaded_by_me ? 'ملف المصمم محفوظ في هذا الحاسوب.' : 'نزّل ملف المصمم من «تفاصيل الطلبية» قبل البدء.') : ''}/>{/key}
        {#if editable}<StationAdjust o={sel} {imgs} {fileId} bind:copies onSaved={async () => { await reload(); await refresh(); }}/>
        {:else if sel.order_type === 'products'}<p class="ms">طلبية سلع: السعر ثابت بالقطعة ولا يتبع المتراج.</p>{/if}
        {#if cur.roll_code && sel.status !== 'printing' && needOf(sel) > 0}{@const nd = needOf(sel)}{@const ok = nd <= +cur.roll_remaining}<p class="ms" class:w={!ok}>{ok ? 'الرولو يكفي، يبقى بعدها ' + m(+cur.roll_remaining - nd, 1) + '.' : 'الرولو فيه ' + m(cur.roll_remaining, 1) + ' والطلبية تحتاج ' + m(nd, 1) + '.'}</p>{/if}
        {#if pr}<p class="ms">المطبوع الصالح: {m(pr.accepted_m)} من {m(pr.target_m)}{#if +pr.pending > 0}{' '}<button class="lk" on:click={() => go('quality')}>طبعات تنتظر تقييم الجودة: {pr.pending}</button>{/if}</p>{/if}
        {#if rec}<div class="ms w"><b>استرجاع:</b> {rec.all_ready ? 'كل الملفات جاهزة للتأكيد.' : 'المتبقي ' + (rec.remaining_m == null ? 'غير محدد' : m(rec.remaining_m, 3))}
          {#each rec.jobs || [] as j}<div dir="auto">{j.job_key}: {j.remaining_m == null ? 'حدد الطول' : m(j.remaining_m, 3)}</div>{/each}
          {#if rec.other_files > 0}<div>ملفات أخرى لم تكتمل: {rec.other_files}</div>{/if}
          {#if rec.pending > 0 || rec.unknown_targets > 0}<button class="lk" on:click={() => go('quality')}>راجع التقييم أو الطول في «الجودة»</button>{/if}
          {#if !rec.auto_stock && !rec.all_ready}<div>راجع المدير: الخصم التلقائي غير مفعّل.</div>{/if}</div>{/if}
        <div class="ac">
          {#if act.kind !== 'confirm'}<button class="go" disabled={busy === sel.id || dl.length > 0 || (!grab && act.off)} on:click={main}><Icon name={grab ? 'download' : 'play'} size={22}/>{label}</button>{/if}
          {#if grab}<button class="gh" disabled={busy === sel.id || act.off || dl.length > 0} on:click={begin}>ابدأ دون تنزيل</button>{/if}
          <button class="gh" on:click={() => copyPrintName(sel)}>اسم PrintExp</button>
          <button class="gh" on:click={work}>تفاصيل، إرجاع أو رفض</button>
          {#if sel.printer_id === $me.id && sel.status === 'ready_to_print'}<button class="rd" disabled={busy === sel.id} on:click={() => unclaim(sel)}>إرجاعها إلى الطابور</button>{/if}
          {#if sel.status === 'printing' && pr && !pr.ready && +pr.pending === 0 && +pr.remaining_m > 0}<button class="gh" disabled={busy === sel.id} on:click={() => physicalFinish(sel)}>تأكيد الانتهاء يدوياً</button>{/if}
        </div>
      {:else}<div class="no"><Icon name="check" size={40}/><h3>لا توجد طلبيات تنتظر الطباعة</h3><p>تظهر هنا أول طلبية تصل إلى الطابور.</p></div>{/if}
    </section>
  </div>
</div>
<style>
  .dk { display: grid; gap: 14px; } .gl { border-radius: 30px; border: 1px solid #ffffff1c; background: linear-gradient(160deg, #ffffff16, #ffffff05); box-shadow: inset 0 1px 0 #ffffff29, 0 24px 60px -26px #000d; }
  .g { color: #8FF0BC; } .a { color: #FFD58A; } .r { color: #FFB4A0; } .b { color: #BFD9FF; }
  .mc { display: flex; flex-wrap: wrap; align-items: center; gap: 14px 20px; padding: 16px 22px; } .nm { flex: 1 1 230px; min-width: 0; } h2 { margin: 0; font-size: 26px; font-weight: 700; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; } .nm i { width: 12px; height: 12px; border-radius: 50%; background: currentColor; box-shadow: 0 0 14px currentColor; } .nm p { margin: 2px 0 0; font-size: 15px; } .nm small { font-size: 13px; color: var(--muted); }
  .pb { height: 8px; max-width: 320px; margin: 8px 0 4px; border-radius: 8px; background: #0006; overflow: hidden; } .pb u { display: block; height: 100%; border-radius: 8px; background: linear-gradient(90deg, #6FE3A0, #2FA463); transition: width .8s; }
  .ga { display: flex; align-items: center; gap: 10px; text-align: start; } .ga span { flex: none; width: 68px; height: 68px; border-radius: 50%; display: grid; place-items: center; background: conic-gradient(var(--c) var(--p), #0006 0); } .ga b { width: 55px; height: 55px; border-radius: 50%; display: grid; place-items: center; font-size: 19px; background: #13211A; } .ga em { font-style: normal; display: grid; } .ga strong { font-size: 15px; } .ga small { font-size: 13px; color: var(--muted); }
  .mb { display: flex; gap: 8px; } .gh, .rd { min-height: 48px; padding: 0 17px; border-radius: 24px; display: inline-flex; align-items: center; justify-content: center; gap: 8px; font-size: 15px; font-weight: 600; background: #ffffff12; box-shadow: inset 0 0 0 1px #ffffff22; } .rd { color: #FFB4B4; background: #F05A5A1f; box-shadow: inset 0 0 0 1px #F05A5A5c; } .gh:hover, .rd:hover { filter: brightness(1.2); } .wn { flex-basis: 100%; margin: 0; font-size: 14px; color: #FFD58A; }
  .mn { display: grid; grid-template-columns: 344px minmax(0, 1fr); gap: 14px; align-items: start; }
  .qu { padding: 16px 12px; display: flex; flex-direction: column; gap: 6px; position: sticky; top: 8px; max-height: calc(100vh - 24px); overflow-y: auto; } .se { min-height: 46px; border-radius: 23px; margin-bottom: 4px; } .qu h3 { display: flex; justify-content: space-between; margin: 8px 8px 2px; font-size: 18px; } .qu h3 span { color: var(--muted); font-size: 15px; }
  .ro { flex: none; display: flex; align-items: center; gap: 12px; padding: 8px 10px; border-radius: 22px; text-align: start; background: #ffffff09; } .ro:hover { background: #ffffff14; } .ro.on { background: linear-gradient(150deg, #6FE3A042, #6FE3A012); box-shadow: inset 0 0 0 1.5px #6FE3A0; } .rt { flex: 1; min-width: 0; display: grid; } .rt b { font-size: 17px; } .rt small { text-align: right; font-size: 14px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .rm { flex: none; display: grid; justify-items: end; } .rm b { font-size: 15px; } .rm small { font-size: 13px; } .em { margin: 8px; color: var(--muted); }
  .wk { padding: 18px 20px; display: flex; flex-direction: column; gap: 14px; min-width: 0; scroll-margin-top: 10px; } header { display: flex; align-items: center; gap: 12px; } header > div { flex: 1; min-width: 0; } header h2 em { font-style: normal; font-size: 13px; padding: 4px 13px; border-radius: 15px; background: #ffffff14; box-shadow: inset 0 0 0 1px currentColor; } header p { margin: 2px 0 0; color: var(--muted); font-size: 15px; } .rn { flex: none; width: 48px; height: 48px; border-radius: 50%; display: grid; place-items: center; background: #ffffff12; box-shadow: inset 0 0 0 1px #ffffff22; }
  .ms { margin: 0; padding: 10px 16px; border-radius: 18px; background: #ffffff0d; font-size: 14px; line-height: 1.7; } .ms.w { background: #3A2A0C; color: #FFE3AE; } .pre { white-space: pre-wrap; } .lk { text-decoration: underline; font-weight: 600; }
  .ac { position: sticky; bottom: 8px; z-index: 5; display: flex; flex-wrap: wrap; gap: 10px; margin: 0 -8px -6px; padding: 8px; border-radius: 38px; background: #101A15f2; box-shadow: 0 -14px 30px -18px #000; } .go { flex: 1 1 260px; min-height: 60px; border-radius: 30px; display: flex; align-items: center; justify-content: center; gap: 10px; font-size: 19px; font-weight: 700; color: #04140B; background: linear-gradient(#6FE3A0, #2FA463); box-shadow: inset 0 1px 0 #ffffff80, 0 12px 28px -10px #2FA463cc; } .ac .gh, .ac .rd { min-height: 60px; border-radius: 30px; } button:disabled { opacity: .45; cursor: not-allowed; }
  .no { padding: 90px 20px; text-align: center; color: var(--muted); display: grid; justify-items: center; gap: 8px; } .no h3 { margin: 0; color: var(--text); font-size: 20px; } .no p { margin: 0; }
  @media (max-width: 700px) { .ac { position: static; } }
  @media (max-width: 1100px) { .mn { grid-template-columns: 1fr; } .qu { position: static; max-height: 380px; } }
</style>
