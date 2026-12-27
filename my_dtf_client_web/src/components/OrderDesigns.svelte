<script>
  // Les vrais fichiers d'une commande : grand aperçu, liste, et vue plein écran avec zoom et couleur de tissu.
  import { t as _t } from '../lib/i18n.js';
  import { size } from '../lib/fmt.js';
  export let imgs = []; export let urls = {}; export let code = '';
  const TONE = { PDF: '#B4232A', AI: '#A3480B', TIF: '#4F46A5', PSD: '#1F4E8C' };
  const BG = [['clear', _t('بدون خلفية')], ['white', _t('قماش أبيض')], ['black', _t('قماش أسود')], ['grey', _t('قماش رمادي')]];
  let i = 0, dlg, zoom = 1, x = 0, y = 0, bg = 'clear', broken = {};
  const ext = im => { const e = (/\.([a-z0-9]+)$/i.exec(im?.file_name || im?.storage_path || '')?.[1] || '').toUpperCase(); return e === 'TIFF' ? 'TIF' : e === 'JPEG' ? 'JPG' : e; };
  $: if (i >= imgs.length) i = 0;
  $: cur = imgs[i]; $: src = cur && !broken[cur.id] ? urls[cur.id] : '';
  const reset = () => { zoom = 1; x = y = 0; };
  const go = d => { i = (i + d + imgs.length) % imgs.length; reset(); };
  const setZoom = z => { zoom = Math.min(6, Math.max(1, z)); if (zoom === 1) x = y = 0; };
  const open = () => { reset(); dlg?.showModal(); };
  // Un doigt déplace l'image agrandie, deux doigts zooment.
  const pts = new Map(); let gap = 0, base = 1;
  const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  function down(e) { if (e.target.closest('button')) return; e.currentTarget.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 2) { gap = dist(); base = zoom; } }
  function move(e) {
    const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && gap) setZoom(base * dist() / gap); else if (zoom > 1) { x += dx; y += dy; }
  }
  const up = e => { pts.delete(e.pointerId); gap = 0; };
  const fail = im => (broken = { ...broken, [im.id]: true });
</script>
{#if cur}
<section class="ds" aria-label={_t`التصميم`}>
  <div class="hd"><h2>{_t`التصميم`}</h2>{#if imgs.length > 1}<span>{_t`${i + 1} من ${imgs.length}`}</span>{/if}</div>
  <div class="plate">
    {#if src}<button type="button" class="big" on:click={open} aria-label={_t`افتح التصميم بحجم كامل`}><img {src} alt={cur.file_name || _t('التصميم')} on:error={() => fail(cur)}/><i aria-hidden="true"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/></svg>{_t`كبّر`}</i></button>
    {:else}<div class="none"><b class="tag xl" style="background:{TONE[ext(cur)] || '#1D5FBF'}">{ext(cur) || '?'}</b><strong>{_t`لا توجد صورة لهذا الملف`}</strong><p>{cur.r2_deleted_at || cur.storage !== 'r2' ? _t('الملف لم يعد في السيرفر. إذا بقي في الورشة تظهر صورته هنا لاحقاً.') : _t('الورشة تجهّز صورته، تظهر هنا قريباً.')}</p></div>{/if}
    <div class="ft"><b class="tag" style="background:{TONE[ext(cur)] || '#1D5FBF'}">{ext(cur) || '?'}</b><div><strong><bdi>{cur.file_name || ''}</bdi></strong><small>{size(cur.width_cm, cur.height_cm)}</small></div><em dir="ltr">× {cur.quantity}</em></div>
  </div>
  {#if imgs.length > 1}<div class="strip" role="group" aria-label={_t`ملفات الطلبية`}>{#each imgs as im, k (im.id)}<button type="button" class:on={k === i} aria-pressed={k === i} aria-label={im.file_name || ext(im)} on:click={() => { i = k; reset(); }}>{#if urls[im.id] && !broken[im.id]}<img src={urls[im.id]} alt="" loading="lazy" on:error={() => fail(im)}/>{:else}<span></span>{/if}<b>{ext(im)}</b></button>{/each}</div>{/if}
</section>
<dialog bind:this={dlg} class="view" aria-label={_t`التصميم بحجم كامل`} on:close={reset}>
  <header><button type="button" class="rd" aria-label={_t`إغلاق`} on:click={() => dlg.close()}><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button><div><strong>{_t`طلبية #${code}`}</strong>{#if imgs.length > 1}<small>{_t`الملف ${i + 1} من ${imgs.length}`}</small>{/if}</div><b class="tag" style="background:{TONE[ext(cur)] || '#1D5FBF'}">{ext(cur)}</b></header>
  <!-- svelte-ignore a11y-no-static-element-interactions -->
  <div class="stage {bg}" class:drag={zoom > 1} on:pointerdown={down} on:pointermove={move} on:pointerup={up} on:pointercancel={up} on:wheel|preventDefault={e => setZoom(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15))} on:dblclick={() => setZoom(zoom > 1 ? 1 : 2.5)}>
    {#if src}<img {src} alt={cur.file_name || ''} draggable="false" style="transform:translate({x}px,{y}px) scale({zoom})"/>{:else}<p>{_t`لا توجد صورة لهذا الملف`}</p>{/if}
    <div class="ctl">{#if imgs.length > 1}<button type="button" class="rd" aria-label={_t`الملف السابق`} on:click={() => go(-1)}>‹</button>{/if}<div class="zm" dir="ltr"><button type="button" aria-label={_t`تصغير`} on:click={() => setZoom(zoom / 1.5)}>−</button><b>{Math.round(zoom * 100)}%</b><button type="button" aria-label={_t`تكبير`} on:click={() => setZoom(zoom * 1.5)}>+</button></div>{#if imgs.length > 1}<button type="button" class="rd" aria-label={_t`الملف التالي`} on:click={() => go(1)}>›</button>{/if}</div>
  </div>
  <footer><div class="ln"><div><strong><bdi>{cur.file_name || ''}</bdi></strong><small>{size(cur.width_cm, cur.height_cm)}</small></div><em dir="ltr">× {cur.quantity}</em></div>
    <div class="ln" role="group" aria-label={_t`لون الخلفية`}><span>{_t`شاهده على`}</span>{#each BG as [k, t]}<button type="button" class="sw {k}" class:on={bg === k} aria-label={t} aria-pressed={bg === k} on:click={() => (bg = k)}></button>{/each}</div></footer>
</dialog>
{/if}
<style>
  .ds { display: flex; flex-direction: column; gap: 12px; } .hd { display: flex; align-items: baseline; justify-content: space-between; } .hd span { color: var(--muted); font-size: 14px; }
  .plate { border-radius: 24px; overflow: hidden; border: 1px solid var(--line2); background: var(--card); }
  .big { position: relative; display: block; width: 100%; height: min(56vh, 380px); } .big img { width: 100%; height: 100%; object-fit: contain; padding: 16px 16px 60px; }
  .big, .clear, .strip button { background: conic-gradient(#E9EEF3 25%, #fff 0 50%, #E9EEF3 0 75%, #fff 0) 0 0 / 22px 22px; }
  .big i { position: absolute; bottom: 12px; left: 12px; display: flex; align-items: center; gap: 7px; height: 40px; padding: 0 14px; border-radius: 20px; background: #0D1711; color: #fff; font-style: normal; font-size: 14px; font-weight: 700; }
  .none { min-height: 230px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 24px; text-align: center; background: var(--card2); } .none p { color: var(--muted); font-size: 14px; max-width: 34ch; }
  .tag { flex: none; min-width: 46px; padding: 6px 8px; border-radius: 10px; color: #fff; font-size: 13px; text-align: center; } .tag.xl { font-size: 20px; padding: 14px 18px; border-radius: 14px; margin-bottom: 6px; }
  .ft, .ln { display: flex; align-items: center; gap: 12px; } .ft { padding: 13px 16px; border-top: 1px solid var(--line); } .ft > div, .ln > div { flex: 1; min-width: 0; } .ft strong, .ln strong { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 15px; } small { display: block; color: var(--muted); font-size: 14px; } em { font-style: normal; font-weight: 700; font-size: 20px; color: var(--accent2); }
  .strip { display: grid; grid-template-columns: repeat(auto-fill, minmax(76px, 1fr)); gap: 10px; } .strip button { border: 2px solid var(--line2); border-radius: 16px; overflow: hidden; } .strip .on { border-color: var(--accent2); } .strip img, .strip span { display: block; width: 100%; height: 66px; object-fit: contain; padding: 6px; } .strip b { display: block; padding: 4px; background: var(--card); font-size: 13px; }
  .view { width: 100vw; height: 100dvh; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; background: var(--bg); color: var(--text); } .view[open] { display: flex; flex-direction: column; } .view header { display: flex; align-items: center; gap: 12px; padding: 14px 16px; } .view header div { flex: 1; } .view header strong { font-size: 18px; }
  .rd { width: 48px; height: 48px; flex: none; border-radius: 24px; background: var(--card2); border: 1px solid var(--line2); display: grid; place-items: center; font-size: 26px; line-height: 1; }
  .stage { position: relative; flex: 1; min-height: 0; margin: 0 16px; border-radius: 26px; overflow: hidden; touch-action: none; display: grid; place-items: center; } .stage img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; padding: 20px 16px 76px; user-select: none; } .drag { cursor: grab; } .stage p { color: #33443A; }
  .white { background: #fff; } .black { background: #15181C; } .grey { background: #9AA6B2; } .black p { color: #fff; }
  .ctl { position: absolute; inset: auto 14px 14px; display: flex; align-items: center; justify-content: space-between; } .ctl .zm { margin: 0 auto; } .zm { display: flex; align-items: center; height: 48px; border-radius: 24px; background: #0D1711; color: #fff; } .zm button { width: 50px; height: 48px; font-size: 24px; } .zm b { min-width: 56px; text-align: center; font-size: 15px; }
  .view footer { display: flex; flex-direction: column; gap: 14px; padding: 14px 16px max(18px, env(safe-area-inset-bottom)); } .ln > span { flex: 1; font-weight: 600; } .sw { width: 44px; height: 44px; border-radius: 22px; border: 1px solid var(--line2); outline: 3px solid transparent; outline-offset: 2px; } .sw.clear { background-size: 14px 14px; } .sw.on { outline-color: var(--accent2); }
</style>
