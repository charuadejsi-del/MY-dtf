<script>
  import { t as _t, placeName } from '../lib/i18n.js';
  // Commande d'un objet imprimé : le design arrive du studio 3D, le client donne les quantités et la livraison. Le prix vient après, par l'atelier.
  import { onDestroy, onMount } from 'svelte';
  import { sb, rpc, errMsg, BUCKET } from '../lib/sb.js';
  import { me, toast } from '../lib/store.js';
  import { loadShip, findPlace } from '../lib/ship.js';
  import { MODE, num } from '../lib/fmt.js';
  import { normalizeNumericText } from '../lib/numericInput.js';
  import { readDesign, dropDesign, requestOf } from '../lib/handoff.js';
  import Picker from '../components/Picker.svelte';
  import Icon from '../components/Icon.svelte';
  import OriginalFiles from '../components/OriginalFiles.svelte';
  import ObjectRequests from '../components/ObjectRequests.svelte';
  export let param = ''; $: param;
  const STUDIO = 'https://pro.debiebgraphicpro.com/#studio', WEAR = ['tee', 'polo', 'hoodie', 'jersey'], ALL = ['S', 'M', 'L', 'XL', '2XL', '3XL'];
  let ready = false, d = null, pics = [], sizes = [], supply = 'workshop', mode = 'pickup', name = '', phone = '', wilaya = null, commune = null, address = '', note = '', dz = null, busy = '', err = '', done = null, tick = 0, up = {}, files = [], uploading = false, noFile = false;
  onMount(async () => {
    name = $me?.full_name || ''; phone = $me?.phone || ''; address = $me?.address || '';
    d = await readDesign();
    if (d) { pics = d.mockups.map(b => URL.createObjectURL(b)); const has = new Map(d.sizes.map(z => [z.size, +z.qty || 0])); sizes = (WEAR.includes(d.product) ? ALL : ['']).map(s => ({ size: s, qty: has.get(s) || 0 })); }
    ready = true;
    dz = await loadShip().catch(() => null); if (dz) ({ wilaya, commune } = findPlace(dz, $me?.wilaya, $me?.commune));
  });
  onDestroy(() => pics.forEach(u => URL.revokeObjectURL(u)));
  $: communes = dz && wilaya ? dz.communes.filter(c => c.w === wilaya.c && (mode !== 'stopdesk' || !dz.live || c.desk)) : [];
  $: if (commune && wilaya && !communes.includes(commune)) commune = null;
  $: total = sizes.reduce((a, z) => a + z.qty, 0);
  $: missing = [noFile && _t('ملفك الأصلي'), !total && _t('الكمية'), name.trim().length < 2 && _t('الاسم'), phone.replace(/\D/g, '').length < 9 && _t('رقم الهاتف'), mode !== 'pickup' && !wilaya && _t('الولاية'), mode !== 'pickup' && !commune && _t('البلدية'), mode === 'home' && !address.trim() && _t('العنوان')].filter(Boolean);
  const set = (i, v) => { const n = Math.max(0, Math.min(99999, Math.floor(+normalizeNumericText(String(v)) || 0))); sizes = sizes.map((z, k) => (k === i ? { ...z, qty: n } : z)); };
  async function send() {
    if (busy || uploading || missing.length || !d) return; err = '';
    const { ups, p } = requestOf(d, $me.id, { supply, note, sizes, mode, name, phone, wilaya: mode === 'pickup' ? '' : wilaya?.fr, commune: mode === 'pickup' ? '' : commune?.fr, address: mode === 'home' ? address : '' }, files);
    try {
      for (const [i, u] of ups.entries()) {
        busy = _t`نرفع التصميم، ${i + 1} من ${ups.length}`; if (up[u.path]) continue;
        const { error } = await sb.storage.from(BUCKET).upload(u.path, u.blob, { contentType: u.type, upsert: false });
        if (error && !/exist|duplicate/i.test(error.message || '')) throw error; up[u.path] = 1;
      }
      busy = _t('نرسل الطلبية…'); const r = await rpc('dtf_object_request_v2', { p_id: d.id, p });
      done = { ...r, n: files.length }; await dropDesign(); d = null; tick++; toast(_t('وصلت طلبيتك إلى الورشة')); window.scrollTo(0, 0);
    } catch (e) { err = errMsg(e); } finally { busy = ''; }
  }
  async function forget() { await dropDesign(); d = null; pics = []; }
</script>

<h1 class="hd">{_t`طلبية على منتج`}</h1>
{#if !ready}<div class="spinner"></div>
{:else if done}
  <div class="card accent ok"><span><Icon name="check" size={34} /></span><h2>{_t`وصلت طلبيتك`} <b dir="ltr" class="num">MD {done.code}</b></h2><p class="muted">{done.n === 1 ? _t('وصل معها ملفك الأصلي.') : done.n === 2 ? _t('وصل معها ملفاك الأصليان.') : done.n ? _t('وصلت معها ملفاتك الأصلية.') : ''} {_t`نتصل بك لتأكيد السعر. لا نطبع شيئاً قبل موافقتك.`}</p><div class="row wrap"><a class="btn" href="#/archive">{_t`طلبياتي`}</a><a class="btn quiet" href={STUDIO}>{_t`صمّم منتجاً آخر`}</a></div></div>
{:else if !d}
  <div class="card ok"><span><Icon name="design" size={34} /></span><h2>{_t`صمّم منتجك أولاً`}</h2><p class="muted">{_t`اختر قميصاً أو كوباً أو قبعة، ضع شعارك عليها، ثم اضغط «اطلب» ويصل التصميم إلى هنا.`}</p><a class="btn lg" href={STUDIO}>{_t`افتح الاستوديو`}</a></div>
{:else}
  <div class="two">
    <section class="card see"><div class="pics" class:one={pics.length < 2}>{#each pics as u}<img src={u} alt={_t`تصميمك على المنتج`} />{/each}</div>
      <h2><i style="background:{d.color}"></i>{d.name} {d.colorName}</h2>
      {#each d.places as x}<div class="kv"><span>{x.name}</span><b dir="ltr" class="num">{x.w} cm</b></div>{/each}
      <button type="button" class="btn quiet sm" disabled={!!busy} on:click={forget}>{_t`احذف هذا التصميم`}</button></section>
    <div class="col">
      {#key d.id}<OriginalFiles id={d.id} studio={d.originals || []} need={!!d.needFile} locked={!!busy} bind:files bind:uploading bind:missing={noFile}/>{/key}
      <section class="card"><div class="section-title">{_t`الكمية`}<span class="end muted small">{_t`${num(total)} قطعة`}</span></div>
        <div class="qs">{#each sizes as z, i}<div class="q"><b>{z.size || _t('العدد')}</b><button type="button" aria-label={_t`أنقص`} disabled={!!busy || !z.qty} on:click={() => set(i, z.qty - 1)}>−</button><input inputmode="numeric" dir="ltr" aria-label={z.size || _t('العدد')} value={z.qty} disabled={!!busy} on:change={e => { set(i, e.currentTarget.value); e.currentTarget.value = sizes[i].qty; }} /><button type="button" aria-label={_t`زد`} disabled={!!busy} on:click={() => set(i, z.qty + 1)}>+</button></div>{/each}</div></section>
      <section class="card"><div class="section-title">{_t`من يوفّر المنتج؟`}</div><div class="seg">{#each [['workshop', _t('الورشة توفّره')], ['customer', _t('أحضره معي')]] as [k, l]}<button type="button" class:on={supply === k} aria-pressed={supply === k} disabled={!!busy} on:click={() => (supply = k)}>{l}</button>{/each}</div></section>
      <section class="card"><div class="section-title">{_t`الاستلام`}</div>
        <div class="seg s3">{#each ['pickup', 'stopdesk', 'home'] as k}<button type="button" class:on={mode === k} aria-pressed={mode === k} disabled={!!busy || (k === 'stopdesk' && dz?.live && wilaya && !wilaya.hasDesk)} on:click={() => (mode = k)}>{MODE[k]}</button>{/each}</div>
        <div class="grid g2"><div><label for="nm">{_t`الاسم`}</label><input id="nm" bind:value={name} maxlength="120" /></div><div><label for="ph">{_t`الهاتف`}</label><input id="ph" dir="ltr" inputmode="tel" bind:value={phone} maxlength="20" /></div></div>
        {#if mode !== 'pickup' && dz}<div class="grid g2"><Picker label={_t`الولاية`} items={dz.wilayas} bind:value={wilaya} /><Picker label={mode === 'stopdesk' ? _t('مكتب الاستلام (البلدية)') : _t('البلدية')} items={communes} bind:value={commune} disabled={!wilaya} /></div>{#if mode === 'home'}<label for="ad">{_t`العنوان`}</label><input id="ad" bind:value={address} maxlength="400" />{/if}{/if}
        <label for="nt">{_t`ملاحظة للورشة (اختياري)`}</label><textarea id="nt" rows="2" maxlength="2000" bind:value={note}></textarea></section>
    </div>
  </div>
  <div class="card go">{#if err}<p class="berr" role="alert">{err}</p>{/if}<p class="grow small" class:amber={missing.length && !uploading}>{busy || (uploading ? _t('انتظر اكتمال رفع الملف') : missing.length ? _t`ناقص: ${missing.join('، ')}` : files.length ? _t('ملفك يصل إلى الورشة مع التصميم. السعر يصلك قبل الطباعة.') : _t('السعر تحدده الورشة وتتصل بك قبل الطباعة.'))}</p><button type="button" class="btn lg" disabled={!!busy || uploading || !!missing.length} on:click={send}>{_t`أرسل الطلبية`}</button></div>
{/if}
<ObjectRequests {tick} />

<style>
  .hd { margin-bottom: 14px; } .ok { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 34px 18px; text-align: center; } .ok > span { display: grid; place-items: center; width: 74px; height: 74px; border-radius: 50%; background: #1F6B42; } .ok p { max-width: 46ch; } .ok .row { justify-content: center; }
  .two { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); gap: 14px; align-items: start; } .pics { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } .pics.one { grid-template-columns: 1fr; } img { display: block; width: 100%; border-radius: 14px; } .see h2 { display: flex; align-items: center; gap: 10px; margin: 14px 0 6px; } .see h2 i { width: 20px; height: 20px; border-radius: 50%; border: 2px solid #ffffff66; } .see .btn { margin-top: 12px; min-height: 44px; }
  .kv { display: flex; justify-content: space-between; gap: 12px; padding: 8px 0; border-top: 1px solid var(--line); font-size: 14px; } .kv span { color: var(--muted); min-width: 0; overflow-wrap: anywhere; }
  .qs { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 8px; } .q { display: flex; align-items: center; gap: 6px; padding: 5px 12px 5px 5px; border: 1px solid var(--line2); border-radius: 26px; background: var(--bg2); } .q b { flex: 1; } .q button { width: 44px; height: 44px; border-radius: 50%; background: var(--card3); font-size: 21px; font-weight: 700; } .q input { width: 66px; height: 44px; padding: 0 4px; text-align: center; font-weight: 700; font-size: 17px; border: 0; background: none; }
  .seg { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 4px; border: 1px solid var(--line2); border-radius: 26px; background: var(--bg2); } .s3 { grid-template-columns: repeat(3, 1fr); } .seg button { min-height: 46px; padding: 4px 8px; border-radius: 22px; font-weight: 600; font-size: 14px; line-height: 1.3; color: var(--muted); } .seg .on { background: #1F6B42; color: #fff; } .seg button:disabled { opacity: .45; } button:focus-visible { outline: 2px solid var(--accent3); outline-offset: 2px; }
  .go { margin-top: 14px; display: flex; flex-wrap: wrap; align-items: center; gap: 10px; border-color: var(--accent-line); } .go .btn { min-height: 50px; } .berr { flex-basis: 100%; padding: 8px 10px; border: 1px solid #F05A5A55; border-radius: 10px; background: #F05A5A14; color: #FCA5A5; }
  @media (max-width: 800px) { .two { grid-template-columns: minmax(0, 1fr); } .go .btn { flex: 1 1 100%; } } @media (max-width: 420px) { .s3 { grid-template-columns: 1fr; border-radius: 24px; } }
</style>
