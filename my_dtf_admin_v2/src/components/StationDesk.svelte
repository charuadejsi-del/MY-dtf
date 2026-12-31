<script>
  // Poste d'impression 2027 : machine, file et table lumineuse sur un seul écran.
  // Aucune règle ici : les actions sont celles de Printer.svelte (mêmes RPC, mêmes confirmations que l'ancienne interface).
  import { me, svcName, machineSvcs, machineCan, settings, openSheet, openModal } from '../lib/store.js';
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
  import ObjectOrderFiles from './ObjectOrderFiles.svelte';
  import StationAdjust from './StationAdjust.svelte';
  import BinStatus from './BinStatus.svelte';
  import ConfirmationPanel from './ConfirmationPanel.svelte';
  import StationLive from './StationLive.svelte';
  import StationReel from './StationReel.svelte';
  import { liveJob, jobFiles, LIVE_LABEL } from '../lib/liveFilm.js';
  import { filmPictures } from '../lib/filmPictures.js';
  import { filmCfg } from '../lib/stationAdjust.js';
  import { whyNoPreview } from '../lib/pdfPreview.js';
  import { isLight } from '../lib/filmTone.js';
  import MachineSheet from '../views/MachineSheet.svelte';
  import Waste from '../views/Waste.svelte';
  export let cur, stage, need = 0, doneN = 0, doneM = 0, mine = [], claimed = [], queue = [], th = {}, recovery = {}, busy = '', blocked = false, lv = null, orders = [], now = Date.now();
  export let claim, unclaim, start, finish, physicalFinish, needOf, reload, go;
  let search = '', selId = null, imgs = [], imgsOf = null, loading = false, imgErr = '', fileId = null, copies = {}, urls = {}, dl = [], cloud = [], allSaved = false, filesUi, seq = 0, desk;
  const win = onWindows();
  $: others = queue.filter(o => o.printer_id !== $me.id);
  $: all = [...mine, ...claimed, ...others];
  $: hit = o => !search.trim() || ('MD' + o.code + ' ' + (o.client_name || '') + ' ' + (o.client_note || '')).toLowerCase().includes(search.trim().toLowerCase());
  // En direct : la commande que la machine imprime a sa propre carte, elle ne se répète pas dans les listes.
  $: job = liveJob({ stage, live: lv, orders, now }); $: jobId = job?.order?.id || null;
  $: waiting = [...mine, ...claimed].filter(o => o.id !== jobId); $: queued = others.filter(o => o.id !== jobId);
  $: groups = [['عندي، أخذتها', waiting.filter(hit), waiting.length], ['الطابور، لم تُؤخذ بعد', queued.filter(hit), queued.length]];
  $: picked = all.find(o => o.id === selId) || null; $: showLive = !!job && !picked;
  $: sel = picked || waiting[0] || queued[0] || null;
  $: if (sel && !showLive && sel.id !== imgsOf) openFiles(sel.id);
  // Une nouvelle impression s'affiche en grand, sauf si l'opérateur prépare une autre commande.
  let jobKey = null, jobRows = [], jobRowsOf = null, jobErr = '', pics = {}, dark = false;
  $: newJob(job ? (jobId || '') + '|' + job.job : null);
  function newJob(k) { if (k === jobKey) return; jobKey = k; if (k && selId === jobId) selId = null; }
  $: if (jobId !== jobRowsOf) loadJob(jobId);
  async function loadJob(id) {
    jobRowsOf = id; jobRows = []; pics = {}; dark = false; jobErr = ''; if (!id) return;
    try { const rows = (await orderRows(id)) || []; if (jobRowsOf !== id) return; jobRows = rows; await filmPictures(rows, (k, url) => { if (jobRowsOf === id) pics = { ...pics, [k]: { k, url } }; }); }
    catch (e) { if (jobRowsOf === id) jobErr = errMsg(e); }
  }
  // Le calcul du film ne se refait que si le travail, sa longueur ou ses fichiers changent (pas à chaque relevé).
  let reel = { imgs: [], film: null, near: false }, reelKey = '';
  $: layJob(job, jobRows, $settings);
  function layJob(j, rows, cfg) { const k = j ? [j.job, (+j.planned || 0).toFixed(2), cfg?.film_width_cm, rows.map(x => x.id + x.quantity).join()].join('|') : ''; if (k === reelKey) return; reelKey = k; reel = j ? jobFiles(j.job, rows, j.planned, filmCfg(cfg)) : { imgs: [], film: null, near: false }; }
  $: tint(reel.imgs.map(x => pics[x.id]?.url).filter(Boolean));
  async function tint(l) { if (!l.length) return; const k = reelKey, v = (await Promise.all(l.slice(0, 4).map(isLight))).some(Boolean); if (k === reelKey) dark = v; }
  $: jobNote = !job?.order ? '' : jobErr ? 'تعذّر فتح ملف الطباعة: ' + jobErr : !jobRows.length ? '' : !reel.imgs.length ? 'لم نتعرّف على الملف الذي تطبعه الآلة، لذلك لا نعرض صورة.' : !reel.film ? 'سجّل مقاس الملف لتظهر صورته على الفيلم.' : reel.imgs.map(x => (pics[x.id] ? '' : whyNoPreview(x))).find(Boolean) || (reel.near ? '' : 'طول الطباعة في الآلة يختلف عن طول الملف، لذلك مكان القطع تقريبي.');
  $: jobAct = job?.order && (job.order.printer_id === $me.id || job.order.status === 'ready_to_print') ? primaryAction(job.order, { me: $me.id, rec: recovery[jobId], blocked }) : null;
  function jobMain() { const o = job.order, k = jobAct.kind; if (k === 'claim') return claim(o); if (k === 'start') return start(o); if (k === 'finish') return finish(o); }
  function toLive() { selId = null; if (typeof innerWidth !== 'undefined' && innerWidth < 1100) desk?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  async function openFiles(id) { const t = ++seq; imgsOf = id; imgs = []; fileId = null; copies = {}; imgErr = ''; loading = true; try { const r = await orderRows(id); if (t === seq) imgs = r || []; } catch (e) { if (t === seq) imgErr = errMsg(e); } if (t === seq) loading = false; }
  async function refresh() { const id = sel?.id, t = seq; if (!id) return imgs; const r = (await orderRows(id)) || []; if (t === seq) imgs = r; return r; }
  function pick(o) { selId = o.id; if (typeof innerWidth !== 'undefined' && innerWidth < 1100) desk?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }

  $: act = sel ? primaryAction(sel, { me: $me.id, rec: recovery[sel.id], blocked }) : null;
  $: pr = sel?.production?.enabled ? sel.production : null; $: rec = sel ? recovery[sel.id] : null;
  $: handoff = !!sel?.design_handoff?.required;
  // Avant l'impression, on propose d'abord d'enregistrer les fichiers encore dans le nuage (Windows seulement).
  $: grab = act?.kind === 'start' && win && !handoff && cloud.length > 0;
  $: label = !act ? '' : grab ? (dl.length ? 'جارٍ التنزيل…' : cloud.length > 1 ? 'تنزيل كل الملفات' : 'تنزيل الملف') : act.kind === 'finish' && toPress(sel) ? 'انتهت الطباعة، أرسلها إلى الضغط' : act.kind === 'finish' && sel.status === 'printing' ? 'انتهت الطباعة' : act.text;
  function main() { if (grab) return filesUi?.get(cloud); return begin(); }
  function begin() { if (act.kind === 'claim') return claim(sel); if (act.kind === 'start') return start(sel); if (act.kind === 'finish') return finish(sel); }
  const meters = o => o.production?.enabled ? m(o.production.remaining_m) : +o.billed_meters > 0 ? m(o.billed_meters) : 'حسب الطباعة';
  const wait = o => Math.max(0, Math.floor(minsSince(o.updated_at) || 0));
  const state = o => o.status === 'printing' ? ['قيد الطباعة', 'b'] : o.needs_confirmation ? ['تحتاج تأكيداً', 'a'] : o.printer_id === $me.id ? ['عندي', 'g'] : ['في الطابور', 'a'];
  // Commande d'articles : l'imprimeur sait qu'elle part au pressage dès qu'il a fini.
  const toPress = o => o?.order_type === 'products' && +o.press_qty_total > 0;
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
      {#if job}<h3>تُطبع الآن<span>1</span></h3>
        <button class="lv" class:on={showLive} aria-pressed={showLive} aria-label="عرض الطباعة الجارية كبيرة" on:click={toLive}>
          <StationReel mini film={reel.film} files={pics} {dark} pct={job.pct} planned={job.planned} run={job.state === 'printing'} key={(jobId || '') + job.job}/>
          <span class="lt"><span><b>{#if job.code}<bdi>MD {job.code}</bdi>{:else}<bdi class="jn" dir="ltr">{job.job}</bdi>{/if}</b><small class={['printing', 'done'].includes(job.state) ? 'g' : 'a'}>{LIVE_LABEL[job.state]}</small></span><strong dir="ltr">{job.pct == null ? '—' : Math.floor(job.pct) + '%'}</strong></span>
          <span class="lb"><u style="transform:scaleX({(job.pct ?? 0) / 100})"></u></span></button>{/if}
      <div class="ls">
      {#each groups as [t, list, total], g}
        {#if total || g === 1}<div class={g ? 'gq' : 'gm'}>
        <h3>{#if !g}<Icon name="user" size={18}/>{/if}<b>{t}</b>{#if g}<hr/>{/if}<span>{total}</span></h3>
        {#each list as o (o.id)}<button class="ro" class:on={!showLive && sel?.id === o.id} aria-pressed={!showLive && sel?.id === o.id} on:click={() => pick(o)}>
          <StationArt list={th[o.id] || []} size={52}/>
          <span class="rt"><b><bdi>MD {o.code}</bdi></b><small dir="auto">{o.trusted ? '⭐ ' : ''}{o.client_name || '—'}</small>{#if toPress(o)}<small class="tp">ثم الضغط {o.press_qty_total}</small>{/if}</span>
          <span class="rm"><b>{meters(o)}</b><small class={o.needs_confirmation ? 'a' : wait(o) > 90 ? 'r' : 'g'}>{o.status === 'printing' ? 'قيد الطباعة' : o.needs_confirmation ? 'اتصل للتأكيد' : 'منذ ' + dur(wait(o))}</small></span></button>{/each}
        {#if !list.length}<p class="em">{search.trim() ? 'لا نتيجة لهذا البحث.' : 'الطابور فارغ.'}</p>{/if}</div>{/if}
      {/each}
      </div>
    </section>

    <section class="gl wk" bind:this={desk} aria-label="الطلبية المختارة">
      {#if showLive}<StationLive {job} film={reel.film} files={pics} {dark} note={jobNote} act={jobAct} busy={busy === jobId} {now} main={jobMain} details={() => jobId && (all.some(o => o.id === jobId) ? (selId = jobId) : openOrder(jobId, { work: true }))} waste={() => openModal(Waste, { machine: cur.id })}/>
      {:else if sel}{@const st = state(sel)}
        {#if job}<button class="gh bk" on:click={toLive}>الرجوع إلى الطباعة الجارية{#if job.pct != null}<b dir="ltr">{Math.floor(job.pct)}%</b>{/if}</button>{/if}
        <header><div><h2><bdi>MD {sel.code}</bdi><em class={st[1]}>{st[0]}</em></h2><p><bdi>{sel.client_name || '—'}</bdi> · <span class:r={!machineCan($machineSvcs, cur.id, sel.service_id)}>{svcName(sel.service_id || 'dtf')}</span>{sel.opt_label ? ' · ' + sel.opt_label : ''}{sel.delivery_mode ? ' · ' + (MODE[sel.delivery_mode] || sel.delivery_mode) : ''}</p></div>
          {#if sel.client_phone}<a class="rn" href="tel:{sel.client_phone}" aria-label="اتصال بالزبون"><Icon name="phone" size={20}/></a>{/if}</header>
        <BinStatus bins={sel.bins}/>
        {#if sel.needs_confirmation}<ConfirmationPanel o={sel} onDone={reload}/>{/if}
        {#if sel.client_note}<p class="ms pre">{sel.client_note}</p>{/if}
        <StationFilm {imgs} {copies} {loading} bind:sel={fileId} bind:urls/>
        {#if imgErr}<p class="ms w">تعذّر فتح الملفات: {imgErr} <button class="lk" on:click={() => openFiles(sel.id)}>إعادة المحاولة</button></p>{/if}
        {#key sel.id}<StationFiles bind:this={filesUi} o={sel} bind:imgs {urls} bind:sel={fileId} bind:busy={dl} bind:cloud bind:allSaved reload={refresh} more={allFiles} locked={handoff ? (sel.design_handoff.downloaded_by_me ? 'ملف المصمم محفوظ في هذا الحاسوب.' : 'نزّل ملف المصمم من «تفاصيل الطلبية» قبل البدء.') : ''}/>{/key}
        <ObjectOrderFiles o={sel}/>
        {#if editable}<StationAdjust o={sel} {imgs} {fileId} bind:copies onSaved={async () => { await reload(); await refresh(); }}/>
        {:else if sel.order_type === 'products'}<div class="ms" class:w={toPress(sel)}><b>{toPress(sel) ? `بعد الطباعة تذهب إلى الضغط، ${sel.press_qty_total} قطعة` : 'طلبية سلع بدون ضغط'}</b>{#each sel.goods || [] as g (g.id)}<div><bdi>{g.name}</bdi>، {g.variant}، العدد {g.quantity}{g.press ? '' : '، بدون ضغط'}</div>{/each}</div>{/if}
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
  .qu { padding: 16px 12px; display: flex; flex-direction: column; gap: 6px; position: sticky; top: 8px; max-height: calc(100vh - 24px); overflow: hidden; } .ls { flex: 1 1 auto; min-height: 120px; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; } .se { min-height: 46px; border-radius: 23px; margin-bottom: 4px; } .qu h3 { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 4px 8px 2px; font-size: 17px; } .qu h3 span { flex: none; color: var(--muted); font-size: 15px; }
  /* Séparation nette : cadre vert pour « عندي », trait jaune pour la file. */
  .gm, .gq { flex: none; display: flex; flex-direction: column; gap: 6px; } .gm { padding: 8px 6px 6px; border-radius: 26px; background: linear-gradient(160deg, #6FE3A026, #6FE3A00a); box-shadow: inset 0 0 0 1.5px #6FE3A06b; } .gm h3 { color: #8FF0BC; justify-content: flex-start; } .gq h3 { color: #FFD58A; margin-top: 6px; } .gm h3 b { flex: 1; } .gq hr { flex: 1; height: 2px; margin: 0; border: 0; border-radius: 2px; background: linear-gradient(270deg, #FFD58A, #FFD58A1f); } .qu .gm h3 span, .qu .gq h3 span { min-width: 26px; height: 26px; line-height: 26px; padding: 0 7px; text-align: center; border-radius: 13px; font-size: 14px; font-weight: 700; color: #04140B; background: #6FE3A0; } .qu .gq h3 span { color: #2A1B00; background: #FFD58A; }
  .lv { flex: none; display: flex; flex-direction: column; gap: 8px; padding: 10px; border-radius: 24px; text-align: start; background: linear-gradient(150deg, #6FE3A03d, #6FE3A00f); box-shadow: inset 0 0 0 1px #6FE3A059; } .lv.on { box-shadow: inset 0 0 0 2px #6FE3A0; } .lt { display: flex; align-items: center; gap: 10px; padding: 0 6px; } .lt > span { flex: 1; min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr); } .lt b { min-width: 0; overflow: hidden; } .lt b { font-size: 18px; } .jn { display: block; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .lt small { font-size: 14px; } .lt strong { flex: none; font-size: 28px; font-variant-numeric: tabular-nums; } .lb { height: 8px; margin: 0 6px 4px; border-radius: 8px; background: #0000006b; overflow: hidden; } .lb u { display: block; height: 100%; border-radius: 8px; background: linear-gradient(270deg, #2FA463, #8FF0BC); transform-origin: right; transition: transform .8s; }
  .bk { align-self: flex-start; } .bk b { color: #8FF0BC; }
  .ro { flex: none; display: flex; align-items: center; gap: 12px; padding: 8px 10px; border-radius: 22px; text-align: start; background: #ffffff09; } .ro:hover { background: #ffffff14; } .ro.on { background: linear-gradient(150deg, #6FE3A042, #6FE3A012); box-shadow: inset 0 0 0 1.5px #6FE3A0; } .rt { flex: 1; min-width: 0; display: grid; } .rt b { font-size: 17px; } .rt small { text-align: right; font-size: 14px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .rt .tp { color: #FFD58A; } .rm { flex: none; display: grid; justify-items: end; } .rm b { font-size: 15px; } .rm small { font-size: 13px; } .em { margin: 8px; color: var(--muted); }
  .wk { padding: 18px 20px; display: flex; flex-direction: column; gap: 14px; min-width: 0; scroll-margin-top: 10px; } header { display: flex; align-items: center; gap: 12px; } header > div { flex: 1; min-width: 0; } header h2 em { font-style: normal; font-size: 13px; padding: 4px 13px; border-radius: 15px; background: #ffffff14; box-shadow: inset 0 0 0 1px currentColor; } header p { margin: 2px 0 0; color: var(--muted); font-size: 15px; } .rn { flex: none; width: 48px; height: 48px; border-radius: 50%; display: grid; place-items: center; background: #ffffff12; box-shadow: inset 0 0 0 1px #ffffff22; }
  .ms { margin: 0; padding: 10px 16px; border-radius: 18px; background: #ffffff0d; font-size: 14px; line-height: 1.7; } .ms.w { background: #3A2A0C; color: #FFE3AE; } .pre { white-space: pre-wrap; } .lk { text-decoration: underline; font-weight: 600; }
  .ac { position: sticky; bottom: 8px; z-index: 5; display: flex; flex-wrap: wrap; gap: 10px; margin: 0 -8px -6px; padding: 8px; border-radius: 38px; background: #101A15f2; box-shadow: 0 -14px 30px -18px #000; } .go { flex: 1 1 260px; min-height: 60px; border-radius: 30px; display: flex; align-items: center; justify-content: center; gap: 10px; font-size: 19px; font-weight: 700; color: #04140B; background: linear-gradient(#6FE3A0, #2FA463); box-shadow: inset 0 1px 0 #ffffff80, 0 12px 28px -10px #2FA463cc; } .ac .gh, .ac .rd { min-height: 60px; border-radius: 30px; } button:disabled { opacity: .45; cursor: not-allowed; }
  .no { padding: 90px 20px; text-align: center; color: var(--muted); display: grid; justify-items: center; gap: 8px; } .no h3 { margin: 0; color: var(--text); font-size: 20px; } .no p { margin: 0; }
  @media (max-width: 700px) { .ac { position: static; } }
  @media (max-width: 1100px) { .mn { grid-template-columns: 1fr; } .qu { position: static; max-height: none; } .ls { max-height: 380px; } }
</style>
