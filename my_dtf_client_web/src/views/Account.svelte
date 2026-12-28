<script>
  import QRCode from 'qrcode';
  import Ic from '../components/Ic.svelte';
  import { APK } from '../lib/scene.js';
  import { num } from '../lib/fmt.js';
  import { t as _t, placeName, lang, setLang } from '../lib/i18n.js';
  import { onMount, createEventDispatcher } from 'svelte';
  import { sb, q, errMsg, rpc } from '../lib/sb.js';
  import { me, toast, liveTick } from '../lib/store.js';
  import { loadShip, findPlace } from '../lib/ship.js';
  import {profileChanged} from '../lib/api.js';
  import Picker from '../components/Picker.svelte';
  export let showApk = true; export let busyRefresh = false;
  const dispatch = createEventDispatcher();
  let editing=false, qr='';
  onMount(() => { if (showApk) QRCode.toDataURL(APK, { margin: 0, width: 480, color: { dark: '#04331A' } }).then(v => (qr = v)).catch(() => {}); });
  let p = { ...$me }, dz = null, wilaya = null, commune = null, busy = false;
  let trust=null;async function loadTrust(){try{trust=await rpc('dtf_client_trust_info',{p_client:null})}catch(_){trust=null}}$: $liveTick,loadTrust();
  onMount(async () => { dz = await loadShip(); ({ wilaya, commune } = findPlace(dz, p.wilaya, p.commune)); });
  $: communes = dz && wilaya ? dz.communes.filter(c => c.w === wilaya.c) : [];
  $: if (wilaya && commune && commune.w !== wilaya.c) commune = null;
  async function save() {
    busy = true;
    try {
      const row = await q(sb.from('dtf_profiles').update({ full_name: p.full_name, phone: p.phone, wilaya: wilaya?.fr || null, commune: commune?.fr || null, address: p.address || null }).eq('id', p.id).select().single());
      me.set(row);profileChanged(row); editing=false; toast(_t('حُفظت معلوماتك'));
    } catch (e) { toast(errMsg(e), true); }
    busy = false;
  }
</script>
<div class="vs ac">
  <h2><bdi>{p.full_name || _t('حسابي')}</bdi></h2><p class="code">{_t`كود الزبون`} <b dir="ltr">{p.client_code || ''}</b></p>
  {#if editing}
    <div class="ed"><input class="fld" aria-label={_t`الاسم`} placeholder={_t`الاسم`} autocomplete="name" bind:value={p.full_name} /><input class="fld" dir="ltr" aria-label={_t`رقم الهاتف`} placeholder={_t`رقم الهاتف`} inputmode="tel" bind:value={p.phone} />
      {#if dz}<div class="two"><Picker placeholder={_t`الولاية`} items={dz.wilayas} bind:value={wilaya} /><Picker placeholder={_t`البلدية`} items={communes} bind:value={commune} disabled={!wilaya} /></div>{#if wilaya?.sub}<p class="sm">{_t`التوصيل إلى ${placeName(wilaya)}: ${wilaya.sub}`}</p>{/if}{#if p.wilaya && dz.live && !wilaya}<p class="sm warn">{_t`ولايتك المسجّلة (${p.wilaya}) غير موجودة عند شركة التوصيل — اختر من القائمة.`}</p>{/if}{/if}
      <input class="fld" aria-label={_t`العنوان`} placeholder={_t`العنوان`} bind:value={p.address} /><button class="b go big" disabled={busy} on:click={save}>{_t`حفظ التعديلات`}</button></div>
  {:else}
    {#each [[_t('الهاتف'), p.phone, 'ltr'], [_t('الولاية والبلدية'), [p.wilaya, p.commune].filter(Boolean).join('، '), 'auto'], [_t('العنوان'), p.address || _t('أضف عنوانك'), 'auto']] as [k, v, d]}<button class="b row0" on:click={() => (editing = true)}><span>{k}</span><b><bdi dir={d}>{v || '—'}</bdi></b></button>{/each}
  {/if}
  <div class="row0"><span>{_t`اللغة`}</span><span class="lg" dir="ltr">{#each [['fr', 'Français'], ['ar', 'العربية']] as [id, t]}<button class="b tag" class:on={lang === id} aria-pressed={lang === id} on:click={() => lang !== id && setLang(id)}>{t}</button>{/each}</span></div>
  {#if trust}<div class="tr"><p><b>{trust.trusted ? _t('زبون مميّز') : _t('زبون مميّز قريباً')}</b><span>{num(Math.min(trust.delivered, trust.threshold))} / {num(trust.threshold)}</span></p><i><s style="width:{Math.min(100, trust.delivered * 100 / Math.max(1, trust.threshold))}%"></s></i><p class="sm">{trust.trusted ? _t('طلبياتك تدخل العمل مباشرة، بلا تأكيد.') : trust.mode === 'manual_off' ? _t('الترقية التلقائية غير مفعّلة لحسابك حالياً.') : _t`بعد ${num(Math.max(0, trust.threshold - trust.delivered))} طلبيات مستلمة تدخل طلبياتك العمل مباشرة.`}</p></div>{/if}
  {#if qr}<div class="apk"><img src={qr} alt={_t`رمز QR لتحميل التطبيق`} /><div><b>{_t`التطبيق في هاتفك`}</b><p>{_t`وجّه الكاميرا إلى الكود وحمّله، بنفس حسابك.`}</p><a href={APK} download rel="noopener">{_t`تنزيل مباشر`}</a></div></div>{/if}
  <div class="ft"><button class="b" disabled={busyRefresh} on:click={() => dispatch('refresh')}>{busyRefresh ? _t('جارٍ التحديث…') : _t('تحديث البيانات')}</button><button class="b red" on:click={() => dispatch('logout')}>{_t`تسجيل الخروج`}</button></div>
</div>
<style>
  .ac { flex: 1; min-height: 0; display: flex; flex-direction: column; margin: 0 -.5rem; padding: 2px .5rem; } h2 { margin: 0; padding-inline-end: 3.5rem; font-size: 2.5rem; font-weight: 800; line-height: 1.25; } .code { margin: .25rem 0 1.25rem; font-size: 1.125rem; color: #D2E6D7; } .code b { color: #fff; letter-spacing: .06em; }
  .row0 { flex: none; display: flex; justify-content: space-between; align-items: center; gap: 1.125rem; width: 100%; min-height: 4rem; border-top: 1px solid rgba(255,255,255,.16); font-size: 1.125rem; text-align: start; } .row0 > span:first-child { flex: none; color: #D2E6D7; } .row0 b { font-weight: 600; text-align: end; overflow-wrap: anywhere; } .lg { display: flex; gap: .375rem; }
  .ed { display: grid; gap: .625rem; margin-bottom: .875rem; } .two { display: grid; grid-template-columns: 1fr 1fr; gap: .625rem; } .two > :global(*) { min-width: 0; } .sm { margin: 0 .375rem; font-size: .9375rem; color: #D2E6D7; } .warn { color: #FFD24D; } .big { height: 4rem; border-radius: 2rem; font-size: 1.1875rem; font-weight: 700; } :global([dir=rtl]) .ed .fld[dir=ltr] { text-align: right; }
  .tr { flex: none; margin-top: .5rem; padding: 1.125rem 1.375rem; border-radius: 2.125rem; background: rgba(255,255,255,.08); } .tr p { display: flex; justify-content: space-between; margin: 0; font-size: 1.0625rem; } .tr .sm { font-size: .9375rem; } .tr i { display: block; height: .875rem; margin: .5rem 0; padding: .1875rem; border-radius: .4375rem; background: rgba(255,255,255,.16); } .tr s { display: block; height: 100%; border-radius: .25rem; background: #FFC93C; }
  .apk { flex: none; display: flex; align-items: center; gap: 1.5rem; margin: .875rem 0; padding: 1.375rem; border-radius: 3rem; background: #fff; color: #04331A; } .apk img { flex: none; width: 10.625rem; height: 10.625rem; image-rendering: pixelated; } .apk b { font-size: 1.375rem; line-height: 1.35; } .apk p { margin: .25rem 0 .5rem; font-size: 1rem; line-height: 1.5; } .apk a { font-size: 1rem; font-weight: 700; color: #0B7F17; text-decoration: underline; text-underline-offset: 4px; }
  .ft { flex: none; display: flex; gap: .625rem; margin-top: auto; padding-top: .625rem; } .ft button { flex: 1; height: 3.875rem; border-radius: 1.9375rem; background: rgba(255,255,255,.12); font-size: 1.0625rem; font-weight: 600; } .ft .red { color: #FFB4AC; }
  :global([data-view=tall]) h2 { font-size: 1.75rem; } :global([data-view=tall]) .code { margin-bottom: .75rem; } :global([data-view=tall]) .row0 { min-height: 3.5rem; font-size: 1rem; } :global([data-view=tall]) .apk { padding: 1rem; gap: 1rem; border-radius: 2.25rem; } :global([data-view=tall]) .apk img { width: 6.5rem; height: 6.5rem; } :global([data-view=tall]) .apk b { font-size: 1.125rem; }
</style>
