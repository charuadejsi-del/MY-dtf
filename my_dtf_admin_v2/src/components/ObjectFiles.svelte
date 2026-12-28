<script>
  // « ملفات الزبون » : à voir ici, et « تنزيل الطلبية » qui range tout dans un dossier du poste puis vide R2.
  import { onDestroy, onMount, createEventDispatcher } from 'svelte';
  import { errMsg } from '../lib/sb.js';
  import { toast } from '../lib/store.js';
  import { rowsOf, canView, fetchFile, saveBlob, pictureOf } from '../lib/objectFiles.js';
  import { canFolder, saveOrder, thisHost } from '../lib/orderFolder.js';
  import Icon from './Icon.svelte';
  export let o;
  const send = createEventDispatcher(), folder = canFolder();
  let host = '', step = '', kept = ''; onMount(async () => (host = await thisHost()));
  let busy = '', pct = 0, show = null, made = {}, gone = false;
  $: originals = o.originals || []; $: rows = rowsOf(originals, o.files, o.code);
  $: mine = kept || (originals.length && originals.every(f => f.gone && f.host === host && f.path) ? originals[0].path : '');
  async function all() {
    if (busy) return; busy = 'all'; step = '';
    try { const r = await saveOrder(o, (n, t) => (step = `${n} من ${t}`)); if (host) kept = r.path; toast(r.left ? 'حُفظت الطلبية في الحاسوب، وسيُعاد حذف ملفها من السحابة' : r.erased ? 'حُفظت الطلبية في الحاسوب وحُذف ملف الزبون من السحابة' : 'حُفظت الطلبية في الحاسوب'); send('change'); }
    catch (e) { toast(errMsg(e), true); send('change'); } busy = '';
  }
  async function openIt() { if (!(await window.mydtfRelay?.open?.(mine))) { kept = ''; toast('لم نجد المجلد في هذا الحاسوب', true); } }
  onDestroy(() => { gone = true; Object.values(made).forEach(u => URL.revokeObjectURL(u)); });
  const portal = n => { document.body.appendChild(n); return { destroy: () => n.remove() }; };
  async function run(r, what) {
    if (busy) return; busy = what + r.id; pct = 0;
    try {
      if (what === 'get') { saveBlob(await fetchFile(r, p => (pct = p)), r.save); toast('نُزّل ' + r.name); }
      else { const u = made[r.id] || await pictureOf(r, p => (pct = p)); if (gone) return URL.revokeObjectURL(u); made[r.id] = u; show = { u, r }; }
    } catch (e) { toast(errMsg(e), true); } busy = '';
  }
</script>
<svelte:window on:keydown|capture={e => { if (show && e.key === 'Escape') { e.stopImmediatePropagation(); show = null; } }}/>
<div class="bx"><h3>ملفات الزبون</h3>
  {#if folder}<button type="button" class="dl" disabled={!!busy} on:click={all}><Icon name="download" size={20}/>{busy === 'all' ? (step ? `ننزّل ${step}…` : 'لحظة…') : 'تنزيل الطلبية'}</button>{#if mine && busy !== 'all'}<button type="button" class="dl q" on:click={openIt}><Icon name="folder" size={20}/>افتح المجلد</button>{/if}{/if}
  {#if !originals.length}<p>لم يرفع الزبون ملفاً أصلياً مع هذه الطلبية.</p>{/if}
  {#each rows as r (r.id)}<div class="rw"><span class="x" style="background:{r.color}">{r.ext}</span><span class="t"><b dir="ltr">{r.name}</b><small>{r.note}</small></span>
    <span class="ac"><button type="button" class="q" disabled={!!busy || !canView(r, host)} title={canView(r, host) ? '' : r.gone ? 'افتحه من الحاسوب المحفوظ فيه' : 'لا يمكن عرض هذا النوع هنا، نزّل الطلبية'} on:click={() => run(r, 'see')}>{busy === 'see' + r.id ? pct + '%' : 'عرض'}</button>{#if !folder}<button type="button" disabled={!!busy || r.gone} on:click={() => run(r, 'get')}>{busy === 'get' + r.id ? pct + '%' : 'تنزيل'}</button>{/if}</span></div>{/each}</div>
{#if show}<!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
<div class="vw" dir="rtl" use:portal on:click|self={() => (show = null)}><header><b dir="ltr">{show.r.name}</b><button type="button" aria-label="أغلق" on:click={() => (show = null)}><Icon name="x" size={22}/></button></header><img src={show.u} alt={show.r.name}/></div>{/if}
<style>
  .bx { display: grid; gap: 8px; border: 1px solid var(--line); border-radius: 16px; background: #121B16; padding: 14px 16px; } h3 { font-size: 15px; font-weight: 600; } p { color: var(--muted); font-size: 14px; }
  .dl { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 50px; border-radius: 14px; background: linear-gradient(180deg, #6FD39A, #2B9A5C); color: #04140B; font-size: 16px; font-weight: 700; transition: transform .35s cubic-bezier(.34, 1.56, .64, 1); } .dl:active { transform: scale(.98); } .dl:disabled { opacity: .7; cursor: progress; } .dl.q { background: #18241D; color: var(--text); border: 1px solid #2A3D32; }
  .rw { display: flex; align-items: center; gap: 10px; padding: 9px 12px; border-radius: 14px; background: #0B120E; } .x { flex: none; min-width: 46px; padding: 5px 6px; border-radius: 9px; text-align: center; font-size: 12.5px; font-weight: 700; color: #fff; } .t { flex: 1; min-width: 0; } .t b { display: block; font-weight: 600; text-align: right; overflow-wrap: anywhere; } small { display: block; font-size: 13px; color: var(--muted); }
  .ac { flex: none; display: flex; gap: 6px; } .ac button { min-width: 64px; min-height: 44px; padding: 0 14px; border-radius: 14px; background: linear-gradient(180deg, #6FD39A, #2B9A5C); color: #04140B; font-weight: 700; text-align: center; transition: transform .35s cubic-bezier(.34, 1.56, .64, 1); } .ac button:active { transform: scale(.96); } .ac .q { background: #18241D; color: var(--text); border: 1px solid #2A3D32; font-weight: 600; } .ac button:disabled { opacity: .55; cursor: not-allowed; } button:focus-visible { outline: 2px solid #7FE3AB; outline-offset: 2px; }
  .vw { position: fixed; inset: 0; z-index: 260; display: grid; grid-template-rows: auto minmax(0, 1fr); gap: 12px; padding: 14px; background: #050A07F2; color: var(--text); } .vw header { display: flex; align-items: center; gap: 12px; } .vw header b { flex: 1; min-width: 0; text-align: right; overflow-wrap: anywhere; } .vw button { width: 48px; height: 48px; border-radius: 50%; background: #18241D; display: grid; place-items: center; } .vw img { place-self: center; max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 12px; background: repeating-conic-gradient(#E9EEEA 0 25%, #fff 0 50%) 0 / 24px 24px; }
  @media (max-width: 420px) { .rw { flex-wrap: wrap; } .t { flex: 1 1 60%; } .ac { flex: 1 1 100%; } .ac button { flex: 1; } }
</style>
