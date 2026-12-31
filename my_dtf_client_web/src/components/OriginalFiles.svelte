<script>
  import { t as _t } from '../lib/i18n.js';
  // « ملفك الأصلي » : fichiers d'origine du client, envoyés vers R2 dès qu'ils sont choisis. Ceux du studio partent seuls.
  import { onDestroy, onMount } from 'svelte';
  import { rpc, errMsg } from '../lib/sb.js';
  import { uploadReady } from '../lib/files.js';
  import { READY_ACCEPT, validateFile, extOf } from '../lib/fileFormats.js';
  import Icon from './Icon.svelte';
  export let id, studio = [], need = false, locked = false;
  /** Sorties lues par la page : fichiers arrivés, envoi en cours, choix obligatoire manquant. */
  export let files = [], uploading = false, missing = false;
  const MAX = 10, COLORS = { pdf: '#C53434', ai: '#A65B12', psd: '#2A5FAA', tif: '#6B4BB0', tiff: '#6B4BB0', svg: '#A65B12' };
  let list = [], seq = 0, input, err = '', drag = false, chain = Promise.resolve(), gone = false, ready = false;
  onDestroy(() => (gone = true));
  $: files = list.filter(x => x.key); $: uploading = list.some(x => !x.key && !x.err); $: missing = need && ready && !list.length;
  const mb = n => (n >= 1048576 ? _t`${Math.round(n / 1048576)} ميغا` : _t`${Math.max(1, Math.round(n / 1024))} كيلو`);
  const patch = (k, v) => (list = list.map(x => (x.k === k ? { ...x, ...v } : x)));
  const begin = () => rpc('dtf_object_begin', { p_id: id });
  async function open() {
    err = '';
    try {
      const old = await begin(); if (gone) return; const left = [...old];
      const from = studio.map(f => { const i = left.findIndex(o => o.name === f.name && +o.size === f.blob.size), hit = i >= 0 ? left.splice(i, 1)[0] : null; return { k: ++seq, name: f.name, size: f.blob.size, blob: f.blob, studio: true, p: hit ? 100 : 0, key: hit?.key }; });
      list = [...from, ...left.map(o => ({ k: ++seq, name: o.name, size: +o.size, p: 100, key: o.key }))]; ready = true; from.filter(x => !x.key).forEach(send);
    } catch (e) { err = errMsg(e); }
  }
  onMount(open);
  function send(x) {
    chain = chain.then(async () => {
      if (gone || !list.some(y => y.k === x.k)) return; patch(x.k, { err: '', p: 0 });
      try {
        const f = x.blob instanceof File && x.blob.name === x.name ? x.blob : new File([x.blob], x.name, { type: x.blob.type });
        const key = await uploadReady(f, id, b => patch(x.k, { p: Math.min(99, Math.round(b / x.size * 100)) }), { manual: true });
        if (list.some(y => y.k === x.k)) patch(x.k, { key, p: 100 }); else await rpc('dtf_object_file_drop', { p_key: key });
      } catch (e) { patch(x.k, { err: errMsg(e) }); }
    });
  }
  function add(fs) {
    err = ''; drag = false; if (locked || !ready) return;
    for (const f of fs) {
      const bad = validateFile(f, 'ready'); if (bad) { err = `${f.name}: ${bad}`; continue; }
      if (list.length >= MAX) { err = _t`الحد الأقصى ${MAX} ملفات`; break; }
      if (list.some(x => x.name === f.name && x.size === f.size)) continue;
      const x = { k: ++seq, name: f.name, size: f.size, blob: f, p: 0 }; list = [...list, x]; send(x);
    }
    if (input) input.value = '';
  }
  function drop(x) { if (locked) return; list = list.filter(y => y.k !== x.k); if (x.key) rpc('dtf_object_file_drop', { p_key: x.key }).catch(() => {}); }
  $: count = !list.length ? '' : list.length === 1 ? _t('ملف واحد') : list.length === 2 ? _t('ملفان') : _t`${list.length} ملفات`;
</script>
<section class="card"><div class="section-title">{_t`ملفك الأصلي`}<span class="end muted small">{count}</span></div>
  <label class="dz" class:drag class:off={locked || !ready} on:dragover|preventDefault={() => (drag = true)} on:dragleave={() => (drag = false)} on:drop|preventDefault={e => add(e.dataTransfer.files)}>
    <input bind:this={input} type="file" multiple accept={READY_ACCEPT} disabled={locked || !ready} on:change={e => add(e.currentTarget.files)}/>
    <i style="height:{Math.min(38, 10 + list.length * 7)}%"><svg viewBox="0 0 400 20" preserveAspectRatio="none" aria-hidden="true"><path d="M0 10Q25 0 50 10T100 10T150 10T200 10T250 10T300 10T350 10T400 10V40H0z"/></svg></i>
    <span class="o"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M5 20h14"/></svg></span><b>{list.length ? _t('أضف ملفاً آخر') : _t('اختر ملفك من الجهاز')}</b><span class="s">{_t`PDF أو AI أو PSD أو PNG أو TIF أو JPG`}</span></label>
  {#if err}<p class="er" role="alert">{err}{#if !ready} <button type="button" class="btn quiet sm" on:click={open}>{_t`إعادة المحاولة`}</button>{/if}</p>{/if}
  {#if list.length}<div class="fl">{#each list as x (x.k)}<div class="pg" class:bad={x.err}><i style="width:{x.p}%"></i><span class="x" style="background:{COLORS[extOf(x.name)] || '#2A5FAA'}">{extOf(x.name).slice(0, 4).toUpperCase() || '?'}</span>
    <span class="t"><b dir="ltr">{x.name}</b><span>{x.err || (x.key ? `${mb(x.size)}، ${x.studio ? _t('جاء من الاستوديو') : _t('اكتمل الرفع')}` : _t`يُرفع الآن، ${x.p}%`)}</span></span>
    {#if x.err}<button type="button" class="btn quiet sm" disabled={locked} on:click={() => send(x)}>{_t`أعد الرفع`}</button>{/if}<button type="button" class="del" aria-label={_t`احذف الملف`} disabled={locked} on:click={() => drop(x)}><Icon name="x" size={20}/></button></div>{/each}</div>{/if}
</section>
<style>
  .dz { position: relative; overflow: hidden; display: grid; justify-items: center; gap: 6px; margin: 0; padding: 26px 16px 34px; border: 1.5px dashed #3A7554; border-radius: 20px; background: #0D1711; color: var(--text); text-align: center; cursor: pointer; transition: transform .35s cubic-bezier(.34, 1.56, .64, 1), border-color .2s; } .dz:hover, .dz.drag, .dz:focus-within { border-color: #7FE3AB; } .dz:active { transform: scale(.98); } .dz.off { cursor: default; } input { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; cursor: inherit; z-index: 2; }
  i { position: absolute; background: #1C5B3A; } .dz > i { inset: auto 0 0 0; transition: height .7s cubic-bezier(.3, 1.3, .5, 1); } i svg { position: absolute; left: 0; top: -9px; width: 200%; height: 10px; fill: #267A4E; animation: dr 7s linear infinite; } @keyframes dr { to { transform: translateX(-50%); } } .dz > :not(i):not(input) { position: relative; } .dz b { font-size: 17px; } .s { font-size: 14px; color: #D3DFD8; }
  .o { display: grid; place-items: center; width: 58px; height: 58px; border-radius: 50%; background: linear-gradient(180deg, #6FD39A, #2B9A5C); color: #04140B; } .o svg { width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; } .er { margin-top: 10px; color: #FCA5A5; }
  .fl { display: grid; gap: 8px; margin-top: 10px; } .pg { position: relative; overflow: hidden; display: flex; align-items: center; gap: 12px; min-height: 64px; padding: 9px 12px; border: 1px solid #2A3D32; border-radius: 16px; background: #0D1711; animation: in .45s cubic-bezier(.2, 1.2, .3, 1); } .pg.bad { border-color: #F05A5A88; } .pg.bad .t span { color: #FCA5A5; } @keyframes in { from { transform: translateY(14px); opacity: 0; } } .pg > i { top: 0; bottom: 0; inset-inline-start: 0; background: #1C5B3A88; transition: width .5s; } .pg > :global(:not(i)) { position: relative; }
  .x { flex: none; min-width: 46px; padding: 6px; border-radius: 10px; text-align: center; font-size: 12.5px; font-weight: 700; color: #fff; } .t { flex: 1; min-width: 0; } .t b { display: block; font-weight: 600; text-align: start; overflow-wrap: anywhere; } :global([dir=rtl]) .t b { text-align: right; } .t span { font-size: 13.5px; color: #C3D1C9; } .del { flex: none; width: 44px; height: 44px; border-radius: 50%; background: #18241D; display: grid; place-items: center; } .del:focus-visible { outline: 2px solid #7FE3AB; }
  @media (prefers-reduced-motion: reduce) { i svg, .pg { animation: none; } }
</style>
