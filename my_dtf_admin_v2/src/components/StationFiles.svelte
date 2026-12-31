<script>
  // Fichiers d'une commande au poste : où ils sont, téléchargement, taille manquante. « full » : fenêtre complète.
  import { rpc, errMsg } from '../lib/sb.js';
  import { closeModal, toast } from '../lib/store.js';
  import { size } from '../lib/fmt.js';
  import { extOf } from '../lib/files.js';
  import { printName } from '../lib/downloadNames.js';
  import { downloadOrderFiles, copyPrintName, onWindows, fileName } from '../lib/orderFiles.js';
  import { savedOnPc, knownSize, mega } from '../lib/orderView.js';
  import { isPdf, pdfSize } from '../lib/pdfPreview.js';
  import Icon from './Icon.svelte';
  export let o; export let imgs = []; export let urls = {}; export let sel = null; export let full = false; export let locked = ''; export let reload = async () => imgs; export let more = null; export let bad = null;
  export let busy = []; export let allSaved = false; export let cloud = [];
  let errors = [], message = '', copied = false, dim = {}, sizing = '';
  const win = onWindows();
  $: allSaved = imgs.length > 0 && imgs.every(savedOnPc); $: cloud = imgs.filter(x => !savedOnPc(x)); $: some = imgs.some(savedOnPc);
  $: road = busy.length || (some && !allSaved) ? 1 : allSaved ? 2 : 0;
  $: host = imgs.find(x => x.pc_host)?.pc_host || ''; $: path = imgs.find(x => x.pc_path)?.pc_path || '';
  export async function get(list) {
    if (busy.length || !list.length) return false; busy = list.map(x => x.id); errors = []; message = ''; let done = false;
    try { const r = await downloadOrderFiles(o, imgs, list); errors = r.errors; message = r.message; done = !r.errors.length; if (r.changed) imgs = await reload(); } catch (e) { errors = [errMsg(e)]; }
    busy = []; return done;
  }
  async function tap(im) {
    if (savedOnPc(im) && !win) { if (im.pc_path) navigator.clipboard?.writeText(im.pc_path).then(() => toast('نُسخ مكان الملف'), () => {}); return; }
    await get([im]);
  }
  const canGet = im => win || im.storage !== 'r2';
  async function copy() { if (await copyPrintName(o)) { copied = true; setTimeout(() => (copied = false), 1800); } }
  async function saveSize(im, w, h) {
    if (sizing) return; sizing = im.id; errors = [];
    try { await rpc('dtf_station_set_size', { p_image: im.id, p_w: w, p_h: h }); toast('سُجّل المقاس: ' + size(w, h)); imgs = await reload(); } catch (e) { errors = [errMsg(e)]; } sizing = '';
  }
  async function readSize(im) { if (sizing) return; sizing = im.id; errors = []; let v; try { v = await pdfSize(im); } catch (e) { errors = [errMsg(e)]; } sizing = ''; if (v) await saveSize(im, v.w, v.h); }
  const n = v => parseFloat(String(v || '').replace(',', '.'));
  $: state = busy.length ? ['جارٍ التنزيل…', 'a'] : allSaved ? ['محفوظة على الحاسوب', 'g'] : some ? ['بعض الملفات لم تُنزَّل', 'a'] : ['في السحابة، لم تُنزَّل بعد', 'b'];
</script>
<div class="sf" class:full>
  {#if full}<header><div><h2>ملفات الطلبية <bdi>MD {o.code}</bdi></h2><p dir="auto">{o.client_name || ''}</p></div><button type="button" class="x" aria-label="إغلاق" on:click={closeModal}><Icon name="x"/></button></header>
    <ol class="road">{#each [['السحابة', 'أرسله الزبون'], ['الحاسوب', road === 2 ? 'كل الملفات محفوظة' : busy.length ? 'يُنزَّل الآن' : 'ينتظر التنزيل'], ['PrintExp', road === 2 ? 'جاهز للفتح' : 'بعد التنزيل']] as [t, d], k}<li class:on={k <= road}><i>{#if k < road}<Icon name="check" size={22} stroke={2.6}/>{:else}{k + 1}{/if}</i><span><b>{t}</b><small>{d}</small></span></li>{/each}</ol>{/if}
  <div class="cols">
    <div class="list">
      <div class="h"><b>ملفات الطلبية ({imgs.length})</b><span class={state[1]} role="status">{imgs.length ? state[0] : ''}</span>{#if more && imgs.length}<button type="button" class="mo" on:click={more}>التفاصيل</button>{/if}</div>
      {#if locked}<p class="nt">{locked}</p>{/if}
      <div class="it">{#each imgs as im (im.id)}{@const saved = savedOnPc(im)}{@const on = sel === im.id && imgs.length > 1}{@const run = busy.includes(im.id)}
        <article class:on>
          <button type="button" class="pick" aria-pressed={on} aria-label="عرض {fileName(im)}" on:click={() => (sel = sel === im.id ? null : im.id)}>
            <span class="th" class:pdf={extOf(fileName(im)) === 'PDF' && !urls[im.id]}>{#if urls[im.id]}<img src={urls[im.id]} alt="" loading="lazy"/>{:else}{extOf(fileName(im)).slice(0, 4) || '؟'}{/if}</span>
            <span class="tx"><b dir="auto" title={fileName(im)}>{fileName(im)}</b><small>{[knownSize(im) ? size(im.width_cm, im.height_cm) : 'المقاس غير مسجّل', mega(im.file_size) ? mega(im.file_size) + ' ميغا' : '', '×' + im.quantity].filter(Boolean).join(' · ')}</small>
              {#if run}<i class="bar" role="progressbar" aria-label="جارٍ التنزيل"><u></u></i>{:else if saved}<small class="pt" dir="ltr" title={im.pc_path}>{im.pc_path || im.pc_host || ''}</small>{/if}</span></button>
          {#if saved}<button type="button" class="bt" disabled={busy.length > 0 || (!win && !im.pc_path)} on:click={() => tap(im)}><Icon name="folder" size={17}/>{win ? 'فتح المكان' : 'نسخ المكان'}</button>
          {:else if !locked}<button type="button" class="bt go" disabled={busy.length > 0 || !canGet(im)} title={canGet(im) ? '' : 'من برنامج Windows في الورشة'} on:click={() => tap(im)}><Icon name="download" size={17}/>{run ? 'انتظر…' : 'تنزيل'}</button>{/if}
        </article>
        {#if !knownSize(im)}<div class="ms"><span><b>مقاس الملف غير مسجّل</b><small>{isPdf(im) && !saved ? 'اقرأه من الملف أو اكتبه بالسنتيمتر.' : 'اكتبه بالسنتيمتر كما يظهر في PrintExp.'}</small></span>
          {#if isPdf(im) && !saved}<button type="button" class="am" disabled={!!sizing} on:click={() => readSize(im)}>{sizing === im.id ? 'جارٍ القراءة…' : 'قراءة من الملف'}</button>{/if}
          <form on:submit|preventDefault={() => saveSize(im, n(dim[im.id]?.w), n(dim[im.id]?.h))}><input aria-label="العرض بالسنتيمتر" placeholder="العرض" inputmode="decimal" value={dim[im.id]?.w || ''} on:input={e => (dim = { ...dim, [im.id]: { ...dim[im.id], w: e.currentTarget.value } })}/><input aria-label="الطول بالسنتيمتر" placeholder="الطول" inputmode="decimal" value={dim[im.id]?.h || ''} on:input={e => (dim = { ...dim, [im.id]: { ...dim[im.id], h: e.currentTarget.value } })}/><button disabled={!!sizing || !(n(dim[im.id]?.w) > 0 && n(dim[im.id]?.h) > 0)}>حفظ</button></form></div>{/if}
      {:else}<p class="nt">لا يوجد ملف في هذه الطلبية.</p>{/each}</div>
      {#if message}<p class="ok" role="status">{message}</p>{/if}{#each errors as e}<p class="er" role="alert">{e}</p>{/each}
      {#if cloud.length && !win && !locked && cloud.some(x => x.storage === 'r2')}<p class="nt">تنزيل الملفات الأصلية من برنامج Windows في الورشة.</p>{/if}
    </div>
    {#if full}<aside>
      <h3>الحفظ على الحاسوب</h3>
      <div class="bx"><small>الحاسوب</small><b dir="auto">{host || (win ? 'هذا الحاسوب' : 'لم يُنزَّل بعد')}</b><small>المكان</small><b class="lt" dir="ltr">{path || 'MyDTF \\ ' + new Date().toLocaleDateString('fr-FR').replaceAll('/', '-') + ' \\ ' + (o.client_name || '')}</b></div>
      {#if imgs[0]}<div class="bx"><small>اسم الملف في PrintExp</small><b class="lt" dir="ltr">{printName({ code: o.code, client_name: o.client_name }, imgs.find(x => x.id === sel) || imgs[0], 0, imgs.length)}</b><button type="button" class="bt wide" on:click={copy}><Icon name="slip" size={17}/>{copied ? 'نُسخ الاسم' : 'نسخ اسم الطلبية'}</button></div>{/if}
      <p class="nt">أول حاسوب ينزّل الملف يحتفظ به. اترك الاسم كما هو حتى تربط الآلة الطباعة بالطلبية.</p>
      <span class="sp"></span>
      {#if cloud.length && !locked}<button type="button" class="big" disabled={busy.length > 0 || !cloud.some(canGet)} on:click={() => get(cloud.filter(canGet))}><Icon name="download" size={22}/>{busy.length ? 'جارٍ التنزيل…' : cloud.length > 1 ? 'تنزيل كل الملفات' : 'تنزيل الملف'}</button>
      {:else if allSaved && win}<button type="button" class="big" disabled={busy.length > 0} on:click={() => get([imgs[0]])}><Icon name="folder" size={22}/>فتح المجلد</button>{/if}
      {#if bad}<button type="button" class="bt wide" on:click={() => { closeModal(); bad(); }}>الملف غير صالح؟ إرجاعه مع السبب</button>{/if}
    </aside>{/if}
  </div>
</div>
<style>
  .sf { padding: 12px; border-radius: 24px; background: #0000004d; box-shadow: inset 0 0 0 1px #ffffff14; } .list, .it { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  .h { display: flex; align-items: center; gap: 12px; padding: 0 6px; min-height: 36px; } .h > b { flex: 1; font-size: 16px; } .h span { font-size: 14px; } .g { color: #8FF0BC; } .a { color: #FFD58A; } .b { color: #BFD9FF; } .mo { min-height: 36px; padding: 0 14px; border-radius: 18px; background: #ffffff12; font-size: 14px; font-weight: 600; }
  article { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 18px; background: #ffffff0d; } article.on { box-shadow: inset 0 0 0 1.5px #6FE3A0; } .pick { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; text-align: start; }
  .th { flex: none; width: 48px; height: 48px; border-radius: 14px; overflow: hidden; display: grid; place-items: center; font-size: 13px; font-weight: 700; background: repeating-conic-gradient(#2C3B33 0 25%, #1E2B24 0 50%) 0 0 / 12px 12px; } .th.pdf { background: linear-gradient(160deg, #D64B43, #A9302B); color: #fff; } .th img { width: 100%; height: 100%; object-fit: contain; }
  .tx { flex: 1; min-width: 0; display: grid; } .tx b { text-align: right; font-size: 15px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .tx small { font-size: 13px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .pt { text-align: right; }
  .bar { height: 6px; margin-top: 6px; border-radius: 6px; background: #0006; overflow: hidden; } .bar u { display: block; width: 40%; height: 100%; border-radius: 6px; background: linear-gradient(90deg, #2FA463, #8FF0BC); animation: slide 1.3s ease-in-out infinite alternate; } @keyframes slide { to { transform: translateX(-150%); } }
  .bt { flex: none; min-height: 44px; padding: 0 16px; border-radius: 22px; display: inline-flex; align-items: center; justify-content: center; gap: 8px; font-size: 14px; font-weight: 600; background: #ffffff12; box-shadow: inset 0 0 0 1px #ffffff22; } .bt.go { color: #04140B; font-weight: 700; background: linear-gradient(#6FE3A0, #2FA463); } .bt:disabled { opacity: .45; cursor: not-allowed; } .wide { width: 100%; }
  .ms { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 12px 14px; border-radius: 18px; background: #FBBF2421; box-shadow: inset 0 0 0 1px #FBBF246b; } .ms span { flex: 1 1 180px; display: grid; } .ms b { color: #FFD58A; } .ms small { color: var(--muted); font-size: 13px; } .am { min-height: 44px; padding: 0 16px; border-radius: 22px; color: #2A1B00; font-weight: 700; background: linear-gradient(#FFD58A, #E8A93A); }
  .ms form { display: flex; gap: 6px; } .ms input { width: 84px; min-height: 44px; } .ms form button { min-height: 44px; padding: 0 16px; border-radius: 22px; background: #ffffff1f; font-weight: 700; } .ms button:disabled { opacity: .45; }
  .nt { margin: 0; padding: 0 6px; font-size: 14px; line-height: 1.7; color: var(--muted); } .ok { margin: 0; padding: 0 6px; color: #8FF0BC; font-size: 14px; } .er { margin: 0; padding: 10px 14px; border-radius: 16px; background: #3A220C; color: #FFE0C4; font-size: 14px; }
  .full { height: 100%; padding: 26px; border-radius: 0; display: flex; flex-direction: column; gap: 18px; overflow-y: auto; background: radial-gradient(900px 560px at 88% -6%, #2FA46352, transparent 70%), #0B120E; box-shadow: none; } header { display: flex; align-items: center; } header > div { flex: 1; } h2 { font-size: 27px; margin: 0; } header p { text-align: right; margin: 0; color: var(--muted); font-size: 16px; } .x { width: 48px; height: 48px; border-radius: 50%; background: #ffffff12; display: grid; place-items: center; }
  .road { list-style: none; margin: 0; padding: 18px 24px; display: flex; gap: 16px; border-radius: 28px; background: #ffffff0d; box-shadow: inset 0 0 0 1px #ffffff1c; } .road li { flex: 1; display: flex; align-items: center; gap: 14px; } .road i { flex: none; width: 54px; height: 54px; border-radius: 50%; display: grid; place-items: center; font-style: normal; font-size: 20px; font-weight: 700; background: #ffffff1a; } .road .on i { color: #04140B; background: linear-gradient(#6FE3A0, #2FA463); } .road span { display: grid; } .road b { font-size: 17px; } .road small { font-size: 14px; color: var(--muted); }
  .full .cols { flex: 1; display: grid; grid-template-columns: minmax(0, 1fr) 380px; gap: 16px; } .full .list, .full aside { padding: 20px; border-radius: 28px; background: #ffffff0d; box-shadow: inset 0 0 0 1px #ffffff1c; } .full .th { width: 104px; height: 104px; border-radius: 20px; font-size: 18px; } .full .tx b { font-size: 17px; } .full .tx small { font-size: 14px; } .full article { padding: 12px; border-radius: 24px; } .full article .bt { min-height: 52px; min-width: 132px; font-size: 16px; border-radius: 26px; }
  aside { display: flex; flex-direction: column; gap: 14px; } h3 { margin: 0; font-size: 20px; } .bx { display: grid; gap: 4px; padding: 14px 16px; border-radius: 20px; background: #0000004d; } .bx small { color: var(--muted); font-size: 14px; } .bx b { font-size: 16px; overflow-wrap: anywhere; } .lt { text-align: right; } .bx .bt { margin-top: 8px; } .sp { flex: 1; }
  .big { min-height: 60px; border-radius: 30px; display: flex; align-items: center; justify-content: center; gap: 10px; font-size: 18px; font-weight: 700; color: #04140B; background: linear-gradient(#6FE3A0, #2FA463); } .big:disabled { opacity: .45; }
  @media (max-width: 900px) { .full .cols { grid-template-columns: 1fr; } .road { flex-direction: column; } } @media (prefers-reduced-motion: reduce) { .bar u { animation: none; width: 100%; } }
</style>
