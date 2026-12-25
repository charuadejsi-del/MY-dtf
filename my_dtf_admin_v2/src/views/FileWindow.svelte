<script>
  // Fenêtre des fichiers d'une commande : le film à l'échelle à côté de la liste des fichiers.
  import { sb, q, rpc, signedUrls, errMsg } from '../lib/sb.js';
  import { closeModal, settings, svcName, liveTick, toast, me } from '../lib/store.js';
  import { m, da, num, size, STATUS } from '../lib/fmt.js';
  import { TANK, stageIndex } from '../lib/orderBoard.js';
  import { STAGES } from '../lib/adminViews.js';
  import { extOf, printPrefix } from '../lib/files.js';
  import { downloadOrderFiles, copyPrintName, onWindows, fileName } from '../lib/orderFiles.js';
  import { filmLayout, picturePath, knownSize, savedOnPc, mega } from '../lib/orderView.js';
  import { canPreview, whyNoPreview, pdfPreview } from '../lib/pdfPreview.js';
  import { copiesInName } from '../lib/copies.js';
  import Icon from '../components/Icon.svelte';
  import FilmView from '../components/FilmView.svelte';
  export let o; export let imgs = []; export let stage = true; void stage;
  let urls = {}, sel = null, mode = '', zoom = 1, busy = false, errors = [], message = '', copied = false, pw = 0, ph = 0, top = 0, box;
  const win = onWindows();
  $: signedUrls(imgs.map(picturePath)).then(u => (urls = u || {})).catch(() => {});
  $: files = Object.fromEntries(imgs.map((im, k) => [im.id, { k, url: urls[picturePath(im)] || made[im.id]?.url }]));
  $: film = filmLayout(imgs, +$settings?.film_width_cm || 58, +$settings?.gap_cm || .3, $settings?.allow_rotation !== false);
  // PDF sans miniature : lu et dessiné ici (administration seulement).
  let made = {}, reading = 0;
  $: boss = $me?.role === 'admin';
  function drawPdfs(list) { for (const im of list) if (canPreview(im) && !made[im.id]) { made[im.id] = {}; reading++; pdfPreview(im).then(v => (made = { ...made, [im.id]: v }), e => (made = { ...made, [im.id]: { err: errMsg(e) } })).finally(() => reading--); } }
  $: if (['admin', 'manager'].includes($me?.role)) drawPdfs(imgs);
  $: why = chosen.map(im => made[im.id]?.err || whyNoPreview(im)).find(Boolean) || ''; $: pages = one && made[one.id]?.pages > 1 ? made[one.id].pages : 0;
  // Correction du nombre de copies.
  let edit = null, count2 = '', calc = null, calcErr = '', saving = false, turn = 0;
  const cfg = () => [+$settings?.film_width_cm || 58, +$settings?.gap_cm || .3, $settings?.allow_rotation !== false];
  const lengthFor = (id, n) => filmLayout(imgs.map(x => (x.id === id ? { ...x, quantity: n } : x)), ...cfg())?.length;
  const args = apply => ({ p_image: edit, p_quantity: +count2, p_length_cm: +(lengthFor(edit, +count2) || 0).toFixed(2), p_apply: apply });
  const okCount = v => Number.isInteger(+v) && +v >= 1 && +v <= 10000;
  function openEdit(im, n = im.quantity) { if (edit === im.id && n === im.quantity) { edit = null; return; } edit = im.id; count2 = String(n); compute(); }
  async function compute() {
    const t = ++turn; calc = null; calcErr = ''; if (!okCount(count2)) { calcErr = 'اكتب عدداً بين 1 و10000'; return; }
    try { const v = await rpc('dtf_admin_set_copies', args(false)); if (t === turn) calc = v; } catch (e) { if (t === turn) calcErr = errMsg(e); }
  }
  let wait; const typed = () => { calc = null; calcErr = ''; clearTimeout(wait); wait = setTimeout(compute, 350); };
  const bump = d => { count2 = String(Math.max(1, (+count2 || 1) + d)); typed(); };
  async function saveCount() {
    if (saving || !calc || calc.quantity !== +count2) return; saving = true; calcErr = '';
    try {
      const id = edit, v = await rpc('dtf_admin_set_copies', args(true));
      imgs = imgs.map(x => (x.id === id ? { ...x, quantity: v.quantity } : x)); o = { ...o, billed_meters: v.billed_meters, print_amount: v.print_amount };
      edit = null; calc = null; toast(`العدد الجديد ×${v.quantity}، السعر ${da(v.print_amount)}`); liveTick.update(n => n + 1);
    } catch (e) { calcErr = errMsg(e); }
    saving = false;
  }
  $: hasPic = imgs.some(im => files[im.id]?.url); $: view = mode || (hasPic ? 'pic' : 'size');
  $: one = imgs.length === 1 ? imgs[0] : imgs.find(x => x.id === sel); $: chosen = one ? [one] : imgs;
  $: fitW = film ? Math.max(3, (pw - 100) / film.width) : 10; $: fitH = film ? Math.max(1, (ph - 74) / film.length) : 10;
  $: base = Math.min(16, fitW, Math.max(fitH, Math.min(fitW, 9))); $: s = base * zoom;
  $: from = (top - 40) / s - 30; $: to = (top + ph) / s + 30;
  $: c = TANK[STAGES[stageIndex(o.status)]?.id] || TANK.shipped;
  $: allSaved = chosen.length > 0 && chosen.every(savedOnPc); $: cloudOnly = chosen.every(x => x.storage === 'r2');
  const count = n => (!n ? 'لا يوجد ملف' : n === 1 ? 'ملف واحد' : n === 2 ? 'ملفان' : n <= 10 ? `${n} ملفات` : `${n} ملفاً`);
  function pick(id) { sel = sel === id ? null : id; const p = sel && film?.placements.find(x => x.id === sel); if (p && box) box.scrollTo({ top: Math.max(0, p.y * s - 60), behavior: 'smooth' }); }
  async function get() {
    if (busy) return; busy = true; errors = []; message = '';
    try { const r = await downloadOrderFiles(o, imgs, chosen); errors = r.errors; message = r.message; if (r.changed) { imgs = await q(sb.from('dtf_order_images').select('*').eq('order_id', o.id)); liveTick.update(n => n + 1); } } catch (e) { errors = [errMsg(e)]; }
    busy = false;
  }
  async function copy() { if (await copyPrintName(o)) { copied = true; setTimeout(() => (copied = false), 1800); } }
  const copyPath = () => navigator.clipboard?.writeText(chosen.map(x => x.pc_path).filter(Boolean).join('\n')).then(() => toast('نُسخ مكان الملف'), () => {});
</script>
<div class="fw">
  <aside>
    <header><div><span class="h"><b dir="ltr">MD{o.code}</b><em style="background:{c.c2};color:{c.ink}">{STATUS[o.status]?.[0] || ''}</em></span><small dir="auto">{svcName(o.service_id || 'dtf')}{o.trusted ? '، زبون مميّز' : ''}</small></div><button type="button" class="x" aria-label="إغلاق" on:click={closeModal}><Icon name="x"/></button></header>
    <div class="t"><b>الملفات</b><span>{count(imgs.length)}{+o.billed_meters > 0 ? '، ' + m(o.billed_meters) : ''}</span></div>
    <div class="fl">
      {#each imgs as im (im.id)}{@const on = imgs.length === 1 || sel === im.id}
        <div class="fb"><button type="button" class="f" class:on aria-pressed={on} on:click={() => imgs.length > 1 && pick(im.id)}>
          <span class="r"><span class="e" class:pdf={extOf(fileName(im)) === 'PDF'}>{extOf(fileName(im)).slice(0, 4) || '؟'}</span><span class="g"><b dir="auto" title={fileName(im)}>{fileName(im)}</b><small>{[imgs.length > 1 ? (knownSize(im) ? size(im.width_cm, im.height_cm) : 'المقاس غير مسجّل') : '', mega(im.file_size) ? mega(im.file_size) + ' ميغا' : ''].filter(Boolean).join('، ')}</small></span>{#if boss}<i class="hole"></i>{:else}<strong dir="ltr">×{im.quantity}</strong>{/if}</span>
          {#if imgs.length === 1}<span class="k">{#if knownSize(im)}<span><small>العرض</small><b>{num(+im.width_cm)} سم</b></span><span><small>الطول</small><b>{num(+im.height_cm)} سم</b></span>{:else}<span class="w2"><small>المقاس</small><b>غير مسجّل</b></span>{/if}<span><small>المتراج</small><b>{+o.billed_meters > 0 ? m(o.billed_meters) : 'لم يُحسب'}</b></span></span>{/if}
        </button>
        {#if boss}<button type="button" class="q" class:on={edit === im.id} aria-expanded={edit === im.id} aria-label="تعديل عدد النسخ" title="تعديل عدد النسخ" on:click={() => openEdit(im)}><b dir="ltr">×{im.quantity}</b><Icon name="sliders" size={15}/></button>{/if}</div>
        {#if boss && copiesInName(fileName(im)) && copiesInName(fileName(im)) !== +im.quantity && edit !== im.id}{@const n = copiesInName(fileName(im))}
          <div class="hint"><span>اسم الملف فيه <b dir="ltr">×{n}</b> والعدد المسجّل <b dir="ltr">×{im.quantity}</b>. تأكد من المعاينة: قد تكون النسخ موجودة داخل الملف.</span><button type="button" on:click={() => openEdit(im, n)}>احسب ×{n}</button></div>{/if}
        {#if boss && edit === im.id}
          <form class="ed" on:submit|preventDefault={saveCount}>
            <div class="eh"><label for="cp">عدد النسخ</label><div class="stp"><button type="button" aria-label="زيادة" on:click={() => bump(1)}><Icon name="plus" size={18}/></button><input id="cp" inputmode="numeric" dir="ltr" autocomplete="off" bind:value={count2} on:input={typed}/><button type="button" aria-label="إنقاص" disabled={+count2 <= 1} on:click={() => bump(-1)}><Icon name="minus" size={18}/></button></div></div>
            {#if calcErr}<p class="note warn" role="alert">{calcErr}</p>
            {:else if calc}<div class="cmp"><span><small>المتراج</small><em>{m(calc.old_meters, 3)}</em><b>{m(calc.billed_meters, 3)}</b></span><span><small>السعر</small><em>{da(calc.old_amount)}</em><b>{da(calc.print_amount)}</b></span></div>
              {#if calc.billed_meters * calc.price_per_meter < calc.minimum}<p class="tip">السعر هو الحد الأدنى للطلبية.</p>{/if}
            {:else}<p class="tip">جارٍ حساب السعر…</p>{/if}
            <div class="two"><button type="submit" class="sv" disabled={saving || !calc || +count2 === +im.quantity}>{saving ? 'جارٍ الحفظ…' : 'حفظ العدد والسعر'}</button><button type="button" on:click={() => (edit = null)}>إلغاء</button></div>
            {#if savedOnPc(im)}<p class="tip">الملف منزّل من قبل باسم فيه العدد القديم، أخبر عامل الطباعة.</p>{/if}
          </form>{/if}
      {:else}<p class="note">لا يوجد ملف في هذه الطلبية.</p>{/each}
    </div>
    {#if imgs.length}
      <div class="pl" class:cloud={!allSaved}><b><Icon name={allSaved ? 'check' : 'inbox'} size={17}/>{allSaved ? (chosen.length > 1 ? 'كل الملفات محفوظة على حاسوب الورشة' : 'محفوظ على حاسوب الورشة') : chosen.some(savedOnPc) ? 'بعض الملفات لم تُحفظ بعد على حاسوب الورشة' : chosen.length > 1 ? 'الملفات في السحابة، لم تُنزَّل بعد' : 'الملف في السحابة، لم يُنزَّل بعد'}</b>
        {#if one?.pc_path}<span dir="ltr">{one.pc_path}</span>{/if}{#if one?.pc_host}<small dir="auto">الحاسوب: {one.pc_host}</small>{/if}</div>
    {/if}
    {#if message}<p class="green small" role="status">{message}</p>{/if}{#each errors as e}<p class="note warn" role="alert">{e}</p>{/each}
    <span class="sp"></span>
    {#if imgs.length}
      {#if win || !cloudOnly}<button type="button" class="big" disabled={busy} on:click={get}><Icon name={allSaved ? 'folder' : 'download'} stroke={2}/>{busy ? 'جارٍ العمل…' : allSaved ? (chosen.length > 1 ? 'افتح ملفات الطلبية' : 'افتح الملف على الحاسوب') : chosen.length > 1 ? 'نزّل كل الملفات' : 'نزّل الملف'}</button>
      {:else}<p class="note">فتح الملف وتنزيله من برنامج Windows في الورشة.</p>{/if}
      <div class="two"><button type="button" on:click={copy}><Icon name="copy" size={18}/>{copied ? 'نُسخ الاسم' : 'اسم PrintExp'}</button>{#if chosen.some(x => x.pc_path)}<button type="button" on:click={copyPath}><Icon name="folder" size={18}/>انسخ المكان</button>{/if}</div>
      <p class="tip">الاسم يبدأ بـ <b dir="ltr">{printPrefix(o)}</b>، اتركه كما هو ليعرف PrintExp الطلبية.</p>
    {/if}
  </aside>
  <section aria-label="الملف على الفيلم">
    <div class="tb"><div role="group" aria-label="طريقة العرض"><button type="button" class:on={view === 'pic'} aria-pressed={view === 'pic'} disabled={!hasPic} on:click={() => (mode = 'pic')}><Icon name="eye" size={18}/>المعاينة</button><button type="button" class:on={view === 'size'} aria-pressed={view === 'size'} on:click={() => (mode = 'size')}><Icon name="ruler" size={18}/>القياس</button></div>
      <div><button type="button" class="z" aria-label="تصغير" disabled={zoom <= .5} on:click={() => (zoom = Math.max(.5, +(zoom - .25).toFixed(2)))}><Icon name="minus" size={18}/></button><b dir="ltr">{Math.round(zoom * 100)}%</b><button type="button" class="z" aria-label="تكبير" disabled={zoom >= 3} on:click={() => (zoom = Math.min(3, +(zoom + .25).toFixed(2)))}><Icon name="plus" size={18}/></button></div></div>
    <div class="st" bind:this={box} bind:clientWidth={pw} bind:clientHeight={ph} on:scroll={() => (top = box.scrollTop)}>
      {#if film}{#if pw}<div class="ct"><FilmView {film} {files} mode={view} {sel} {s} {from} {to}/></div>{/if}{:else}<p class="none" dir="rtl">{imgs.length ? 'مقاس الملف غير مسجّل، لا يمكن رسمه على الفيلم.' : 'لا يوجد ملف.'}</p>{/if}
    </div>
    {#if film}<p class="cap">{film.wide ? 'الملف أعرض من الفيلم. ' : ''}{reading > 0 ? 'جارٍ قراءة ملف PDF… ' : why ? why + ' ' : !hasPic ? 'لا توجد صورة محفوظة لهذا الملف، هذا مقاسه الحقيقي. ' : ''}{pages ? `الملف فيه ${pages} صفحات، تظهر الأولى. ` : ''}ترتيب مقترح على فيلم عرضه {num(film.width)} سم.</p>{/if}
  </section>
</div>
<style>
  .fw { display: flex; height: 100%; } aside { flex: 0 0 min(430px, 38%); min-width: 320px; padding: 22px; display: flex; flex-direction: column; gap: 14px; border-inline-end: 1px solid #1F2E25; overflow-y: auto; }
  header { display: flex; align-items: center; gap: 12px; } header > div { flex: 1; min-width: 0; } .h { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; } .h b { font-size: 28px; line-height: 1.15; } em { font-style: normal; font-size: 14px; font-weight: 600; padding: 3px 12px; border-radius: 13px; } header small { display: block; font-size: 14px; color: #B8C7BE; text-align: right; }
  .x { flex: none; width: 46px; height: 46px; border-radius: 50%; border: 1px solid #2A3D32; background: #18241D; display: grid; place-items: center; }
  .t { display: flex; justify-content: space-between; align-items: center; } .t b { font-size: 17px; } .t span { color: #A6B7AD; font-size: 15px; } .fl { display: flex; flex-direction: column; gap: 10px; }
  .f { width: 100%; padding: 13px 15px; border: 1px solid #24372B; border-radius: 20px; background: #131F18; text-align: right; } .f.on { border-color: #5CC98A; background: linear-gradient(180deg, #1B3226, #111C16); } .f:hover { border-color: #5CC98A; }
  .r { display: flex; align-items: center; gap: 12px; } .e { flex: none; min-width: 50px; height: 50px; border-radius: 15px; background: #2A5FAA; display: grid; place-items: center; font-weight: 700; font-size: 14px; } .e.pdf { background: #C53434; } .g { flex: 1; min-width: 0; } .g b { display: block; font-size: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .g small { font-size: 14px; color: #B8C7BE; } .r strong { flex: none; font-size: 21px; }
  .fb { position: relative; } .hole { flex: none; width: 74px; } .q { position: absolute; top: 18px; inset-inline-end: 12px; display: flex; align-items: center; gap: 7px; min-width: 66px; height: 42px; padding: 0 12px; justify-content: center; border-radius: 21px; border: 1px solid #5CC98A; background: #0B1610; color: #8FF0BC; } .q b { font-size: 18px; } .q:hover, .q.on { background: #1F6B42; color: #fff; }
  .hint { display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-radius: 18px; background: #3A2A0C; border: 1px solid #8A6A22; color: #FFE3AE; font-size: 14px; } .hint span { flex: 1; } .hint button { flex: none; min-height: 40px; padding: 0 14px; border-radius: 20px; background: #FFD58A; color: #2A1B00; font-weight: 700; }
  .ed { display: flex; flex-direction: column; gap: 12px; padding: 15px; border-radius: 20px; border: 1px solid #2F6E4B; background: linear-gradient(180deg, #16281E, #0E1912); } .eh { display: flex; align-items: center; justify-content: space-between; gap: 10px; } .eh label { margin: 0; font-weight: 700; font-size: 16px; }
  .stp { display: flex; align-items: center; gap: 6px; padding: 4px; border-radius: 26px; border: 1px solid #2A3D32; background: #0B1610; } .stp button { width: 42px; height: 42px; border-radius: 50%; background: #18241D; display: grid; place-items: center; } .stp button:disabled { opacity: .4; } .stp input { width: 78px; min-height: 42px; padding: 0; border: 0; background: transparent; text-align: center; font-size: 20px; font-weight: 700; }
  .cmp { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } .cmp span { padding: 10px; border-radius: 14px; background: #0B1610; text-align: center; } .cmp small { display: block; font-size: 13px; color: #A6B7AD; } .cmp em { font-size: 14px; font-weight: 400; padding: 0; color: #A6B7AD; text-decoration: line-through; margin-inline-end: 8px; } .cmp b { font-size: 18px; color: #8FF0BC; } .two .sv { background: #5CC98A; color: #04140B; border-color: #5CC98A; font-weight: 700; } .two button:disabled { opacity: .45; }
  .k { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 12px; } .k > span { padding: 8px 4px; border-radius: 12px; background: #0B1610; text-align: center; } .k .w2 { grid-column: span 2; } .k small { display: block; font-size: 13px; color: #A6B7AD; }
  .pl { padding: 13px 16px; border-radius: 18px; background: #0F2B27; border: 1px solid #23605A; } .pl b { display: flex; align-items: center; gap: 9px; font-weight: 600; color: #7FEBDC; } .pl span { display: block; margin-top: 4px; font-size: 13px; color: #C3D1C9; text-align: right; overflow-wrap: anywhere; } .pl small { font-size: 13px; color: #A6B7AD; } .pl.cloud { background: #14233A; border-color: #2F4E78; } .pl.cloud b { color: #A9CCFF; }
  .note { padding: 10px 14px; border-radius: 14px; background: #131F18; font-size: 14px; color: #C3D1C9; } .note.warn { background: #3A220C; color: #FFE0C4; } .sp { flex: 1; } .tip { font-size: 13px; color: #A6B7AD; }
  .big { min-height: 58px; border-radius: 29px; background: #5CC98A; color: #04140B; font-size: 18px; font-weight: 700; display: flex; align-items: center; justify-content: center; gap: 10px; flex: none; } .big:hover { filter: brightness(1.1); } .big:disabled { opacity: .5; }
  .two { display: flex; gap: 8px; } .two button { flex: 1; min-height: 50px; border: 1px solid #2A3D32; border-radius: 25px; background: #18241D; font-weight: 600; display: flex; align-items: center; justify-content: center; gap: 8px; }
  section { flex: 1; min-width: 0; display: flex; flex-direction: column; background: radial-gradient(900px 600px at 50% 40%, #16281E, #0A130E); } .tb { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; padding: 18px 16px 6px; } .tb > div { display: flex; align-items: center; padding: 4px; border: 1px solid #24372B; border-radius: 27px; background: #0B1610; }
  .tb button { min-height: 44px; padding: 0 18px; border-radius: 22px; background: transparent; color: #C3D1C9; font-weight: 600; display: flex; align-items: center; gap: 8px; } .tb button.on { background: #1F6B42; color: #fff; } .tb button:disabled { opacity: .4; cursor: not-allowed; } .tb .z { width: 44px; padding: 0; justify-content: center; } .tb b { min-width: 54px; text-align: center; }
  .st { flex: 1; min-height: 0; overflow: auto; direction: ltr; display: flex; } .ct { margin: auto; padding: 14px 46px 26px 14px; } .none { margin: auto; color: #A6B7AD; } .cap { padding: 8px 20px 16px; text-align: center; font-size: 14px; color: #A6B7AD; }
  @media (max-width: 820px) { .fw { flex-direction: column-reverse; overflow-y: auto; justify-content: flex-end; } aside { flex: none; min-width: 0; border: 0; padding: 16px; overflow: visible; order: 1; } section { flex: none; order: 2; height: 62vh; } .fw { flex-direction: column; justify-content: flex-start; } .ct { padding: 10px 24px 18px 4px; } }
</style>
