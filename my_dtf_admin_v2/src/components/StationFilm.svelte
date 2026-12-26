<script>
  // Table lumineuse du poste : les fichiers de la commande à l'échelle sur le film, PDF compris.
  import { signedUrls, errMsg } from '../lib/sb.js';
  import { settings } from '../lib/store.js';
  import { filmLayout, picturePath } from '../lib/orderView.js';
  import { filmCfg } from '../lib/stationAdjust.js';
  import { canPreview, whyNoPreview, pdfPreview } from '../lib/pdfPreview.js';
  import { isLight } from '../lib/filmTone.js';
  import FilmView from './FilmView.svelte';
  export let imgs = []; export let copies = {}; export let sel = null; export let urls = {}; export let loading = false;
  let signed = {}, made = {}, err = {}, reading = 0, tone = '', auto = false, box, pw = 0, ph = 0, top = 0, zoom = 1, key = '';
  $: ids = imgs.map(x => x.id + (x.thumb_path || '')).join(',');
  $: if (ids !== key) { key = ids; load(imgs); }
  async function load(list) {
    const k = key; tone = ''; zoom = 1; if (box) box.scrollTop = 0;
    signedUrls(list.map(picturePath)).then(u => { if (k === key) signed = { ...signed, ...(u || {}) }; }).catch(() => {});
    for (const im of list) if (canPreview(im) && !made[im.id]) { reading++; pdfPreview(im).then(v => (made = { ...made, [im.id]: v.url }), e => (err = { ...err, [im.id]: errMsg(e) })).finally(() => reading--); }
  }
  $: urls = Object.fromEntries(imgs.map(x => [x.id, signed[picturePath(x)] || made[x.id]]).filter(x => x[1]));
  $: files = Object.fromEntries(imgs.map((x, k) => [x.id, { k, url: urls[x.id] }]));
  $: shown = imgs.map(x => (Number.isInteger(+copies[x.id]) && +copies[x.id] > 0 && +copies[x.id] <= 10000 ? { ...x, quantity: +copies[x.id] } : x));
  $: film = filmLayout(shown, ...filmCfg($settings));
  $: first = imgs.map(x => urls[x.id]).filter(Boolean);
  $: judge(first);
  async function judge(list) { const k = key; if (!list.length) { auto = false; return; } const v = await Promise.all(list.slice(0, 4).map(isLight)); if (k === key) auto = v.some(Boolean); }
  $: dark = tone ? tone === 'dark' : auto;
  $: s = film ? Math.max(3, (pw - 92) / film.width) * zoom : 10; $: from = (top - 40) / s - 30; $: to = (top + ph) / s + 30;
  $: note = reading > 0 ? 'جارٍ قراءة ملف PDF…' : imgs.map(x => err[x.id] || whyNoPreview(x)).find(Boolean) || '';
  $: if (sel && box && film) { const p = film.placements.find(x => x.id === sel); if (p) box.scrollTo({ top: Math.max(0, p.y * s - 20), behavior: 'smooth' }); }
</script>
<div class="tb"><div role="group" aria-label="لون الفيلم في المعاينة"><button type="button" class:on={dark} aria-pressed={dark} on:click={() => (tone = 'dark')}>فيلم داكن</button><button type="button" class:on={!dark} aria-pressed={!dark} on:click={() => (tone = 'light')}>فيلم أبيض</button></div>
  <div><button type="button" class="z" aria-label="تصغير" disabled={zoom <= .5} on:click={() => (zoom = Math.max(.5, zoom - .25))}>−</button><b dir="ltr">{Math.round(zoom * 100)}%</b><button type="button" class="z" aria-label="تكبير" disabled={zoom >= 4} on:click={() => (zoom = Math.min(4, zoom + .25))}>+</button></div><slot/></div>
<div class="tbl" class:void={!film} bind:this={box} bind:clientWidth={pw} bind:clientHeight={ph} on:scroll={() => (top = box.scrollTop)}>
  {#if film && pw}<div class="in"><FilmView {film} {files} {sel} {s} {from} {to} {dark}/></div>{:else}<p>{loading ? 'جارٍ فتح الملفات…' : imgs.length ? 'سجّل مقاس الملف لرسمه على الفيلم.' : 'لا يوجد ملف في هذه الطلبية.'}</p>{/if}
</div>
{#if note}<p class="nt" role="status">{note}</p>{/if}
<style>
  .tb { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; } .tb > div { display: flex; align-items: center; padding: 4px; border-radius: 24px; background: #0000004d; box-shadow: inset 0 0 0 1px #ffffff14; } .tb button { min-height: 40px; padding: 0 16px; border-radius: 20px; font-size: 14px; font-weight: 700; color: #C3D1C9; } .tb .on { color: #04140B; background: linear-gradient(#6FE3A0, #2FA463); } .tb .z { width: 40px; padding: 0; font-size: 20px; } .tb .z:disabled { opacity: .4; } .tb b { min-width: 50px; text-align: center; font-size: 14px; }
  .tbl { direction: ltr; height: clamp(300px, 50vh, 560px); overflow: auto; display: flex; border-radius: 24px; background: radial-gradient(620px 420px at 50% 40%, #1D3428, #09110D); box-shadow: inset 0 0 0 1px #ffffff12; } .tbl.void { height: 170px; } .in { margin: auto; padding: 14px 30px 24px 12px; } .tbl p { margin: auto; padding: 20px; direction: rtl; color: var(--muted); }
  .nt { margin: 0; padding: 0 6px; font-size: 14px; color: #FFD58A; }
</style>
