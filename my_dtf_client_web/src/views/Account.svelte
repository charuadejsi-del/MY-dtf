<script>
  import LangSwitch from '../components/LangSwitch.svelte';
  import { t as _t, placeName } from '../lib/i18n.js';
  import { CONFIG } from '../config.js';
  import { onMount, createEventDispatcher } from 'svelte';
  import { sb, q, errMsg, rpc } from '../lib/sb.js';
  import { me, settings, toast, liveTick } from '../lib/store.js';
  import { loadShip, findPlace } from '../lib/ship.js';
  import {profileChanged} from '../lib/api.js';
  import Picker from '../components/Picker.svelte';
  export let param = '';
  const dispatch = createEventDispatcher();
  let editing=false;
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
<div class="profile-hero card"><div class="profile-avatar">♙</div><div class="grow"><span class="accent tiny">CLIENT PROFILE</span><h1>{p.full_name||_t('حسابي')}</h1><p class="muted small">{_t`كود الزبون ·`} <b class="accent ltr">{p.client_code||'—'}</b></p></div></div>
<div class="grid g2 stack">
  <div class="card">
    <div class="section-title">{_t`معلوماتي`}</div>{#if trust}<div class="notice" style="margin-bottom:12px"><b>{trust.trusted?_t('⭐ زبون مميّز'):_t('برنامج الزبون المميّز ⭐')}</b><p>{_t`${trust.delivered} / ${trust.threshold} طلبيات مستلمة`}</p><progress max={trust.threshold} value={Math.min(trust.delivered,trust.threshold)} style="width:100%"></progress><p class="small">{trust.trusted?_t('طلبياتك القادمة لا تحتاج إلى تأكيد الورشة.'):trust.mode==='manual_off'?_t('الترقية التلقائية غير مفعّلة لحسابك حالياً.'):_t('أكمل ')+Math.max(0,trust.threshold-trust.delivered)+_t(' طلبيات مستلمة لتصبح زبوناً مميّزاً.')}</p></div>{/if}
    {#if p.client_code}<div class="notice small" style="margin-bottom:10px">{_t`كود الزبون:`} <b class="ltr" style="font-size:18px;letter-spacing:2px">{p.client_code}</b> {_t`— يظهر على وصل طلبيتك بدل اسمك.`}</div>{/if}
    <div class="row between" style="margin-top:12px"><b>{_t`البيانات الشخصية`}</b><button class="btn quiet sm" on:click={()=>editing=!editing}>{editing?_t('إغلاق'):_t('تعديل')}</button></div>
    {#if editing}<label for="n">{_t`الاسم`}</label><input id="n" bind:value={p.full_name} />
    <label for="ph">{_t`الهاتف`}</label><input id="ph" dir="ltr" bind:value={p.phone} />
    {#if dz}<div class="grid g2"><Picker label={_t`الولاية`} items={dz.wilayas} bind:value={wilaya} /><Picker label={_t`البلدية`} items={communes} bind:value={commune} disabled={!wilaya} /></div>
      {#if wilaya?.sub}<div class="faint tiny" style="margin-top:6px">{_t`التوصيل إلى ${placeName(wilaya)}: ${wilaya.sub}`}</div>{/if}
      {#if p.wilaya && dz.live && !wilaya}<div class="notice warn small" style="margin-top:8px">{_t`ولايتك المسجّلة (${p.wilaya}) غير موجودة عند شركة التوصيل — اختر من القائمة.`}</div>{/if}{/if}
    <label for="a">{_t`العنوان`}</label><input id="a" bind:value={p.address} />
    <button class="btn block" style="margin-top:14px" disabled={busy} on:click={save}>{_t`حفظ التعديلات`}</button>{:else}<div class="profile-summary"><div><span>{_t`الهاتف`}</span><b dir="ltr">{p.phone||'—'}</b></div><div><span>{_t`الولاية والبلدية`}</span><b>{p.wilaya||'—'} · {p.commune||'—'}</b></div><div><span>{_t`العنوان`}</span><b>{p.address||'—'}</b></div></div>{/if}
  </div>
  <div class="card">
    <div class="section-title">{_t`الورشة`}</div>
    <b>{$settings?.workshop_name || CONFIG.appName}</b>
    {#if $settings?.workshop_phone}<div><a class="ltr" href="tel:{$settings.workshop_phone}">{$settings.workshop_phone}</a></div>{/if}
    {#if $settings?.workshop_address}<div class="muted small">{$settings.workshop_address}</div>{/if}
    <div class="faint tiny" style="margin-top:10px">{_t`نفس الحساب يعمل في تطبيق الهاتف وفي هذا الموقع.`}</div>
    <LangSwitch />
    <button class="btn danger block" style="margin-top:16px" on:click={() => dispatch('logout')}>{_t`الخروج من الحساب`}</button>
  </div>
</div>
<style>.profile-hero{display:flex;align-items:center;gap:15px;margin-bottom:14px;background:linear-gradient(130deg,#1c3927,var(--card));border-color:var(--accent-line)}.profile-hero h1,.profile-hero p{margin:3px 0}.profile-avatar{width:64px;height:64px;display:grid;place-items:center;background:var(--accent-soft);color:var(--accent3);font-size:42px;border-radius:18px;border:1px solid var(--accent-line)}.profile-summary{display:grid;gap:7px;margin-top:10px}.profile-summary>div{display:flex;flex-direction:column;gap:4px;padding:10px;background:var(--bg2);border-radius:9px}.profile-summary span{font-size:11px;color:var(--muted)}</style>