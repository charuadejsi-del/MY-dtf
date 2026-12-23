<script>
  import { t as _t, placeName } from '../lib/i18n.js';
  // « أكمل معلوماتك » : nouveau compte, ou compte existant incomplet (ex. créé depuis un e-mail) juste après le mot de passe.
  import { createEventDispatcher, onMount } from 'svelte';
  import { errMsg } from '../lib/sb.js';
  import { createProfile, saveMyProfile } from '../lib/api.js';
  import { loadShip } from '../lib/ship.js';
  import { normPhone, phoneOk } from '../lib/profileCheck.js';
  import Picker from '../components/Picker.svelte';
  export let profile = null;
  const dispatch = createEventDispatcher();
  const parts = String(profile?.full_name || '').trim().split(/\s+/).filter(Boolean);
  let first = parts[0] || '', last = parts.slice(1).join(' ');
  let phone = phoneOk(profile?.phone) ? normPhone(profile.phone) : (profile?.phone || '');
  let wilaya = null, commune = null, address = profile?.address || '', err = '', busy = false, dz = null;
  const norm = s => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\u0600-\u06ff]/g, '');
  onMount(async () => {
    dz = await loadShip();
    if (profile?.wilaya) {
      const w = norm(profile.wilaya);
      wilaya = dz.wilayas.find(x => norm(x.fr) === w || norm(x.ar) === w || String(x.c) === String(profile.wilaya)) || null;
      if (wilaya && profile.commune) { const c = norm(profile.commune); commune = dz.communes.find(x => x.w === wilaya.c && (norm(x.fr) === c || norm(x.ar) === c)) || null; }
    }
  });
  $: communes = dz && wilaya ? dz.communes.filter(c => c.w === wilaya.c) : [];
  $: if (wilaya && commune && commune.w !== wilaya.c) commune = null;
  async function save() {
    busy = true; err = '';
    try {
      if (!first.trim()) throw new Error(_t('اكتب اسمك'));
      if (!last.trim()) throw new Error(_t('اكتب لقبك'));
      if (!phoneOk(phone)) throw new Error(_t('رقم الهاتف غير صحيح — 10 أرقام يبدأ بـ 05 أو 06 أو 07'));
      if (!wilaya) throw new Error(_t('اختر الولاية'));
      if (!commune) throw new Error(_t('اختر البلدية'));
      const f = { full_name: first.trim().replace(/\s+/g, ' ') + ' ' + last.trim().replace(/\s+/g, ' '), phone: normPhone(phone), wilaya: wilaya.fr, commune: commune.fr, address: address.trim() || null };
      if (profile) await saveMyProfile(profile.id, f); else await createProfile(f);
      dispatch('done');
    } catch (e) { err = errMsg(e); }
    busy = false;
  }
</script>
<div class="center"><form class="card" style="width:min(440px,100%);padding:26px" on:submit|preventDefault={save}>
  <h2>{_t`أكمل معلوماتك`}</h2><p class="muted small">{profile ? _t('تم تفعيل حسابك ✓ — بقيت خطوة أخيرة: معلوماتك للتواصل والتوصيل.') : _t('مرة واحدة فقط، لنتواصل معك ونوصل طلبياتك.')}</p>
  <div class="grid g2">
    <div><label for="fn">{_t`الاسم`}</label><input id="fn" autocomplete="given-name" bind:value={first} /></div>
    <div><label for="ln">{_t`اللقب`}</label><input id="ln" autocomplete="family-name" bind:value={last} /></div>
  </div>
  <label for="p">{_t`رقم الهاتف`}</label><input id="p" dir="ltr" inputmode="tel" autocomplete="tel" placeholder="0555123456" bind:value={phone} />
  {#if dz}<div class="grid g2"><Picker label={_t`الولاية`} items={dz.wilayas} bind:value={wilaya} hint={dz.live ? _t('الولايات التي تصلها شركة التوصيل، مع سعر المكتب والمنزل') : ''} /><Picker label={_t`البلدية`} items={communes} bind:value={commune} disabled={!wilaya} hint={dz.live ? _t('«فيها مكتب»: يمكنك الاستلام من مكتب الشركة · «منزل فقط»: التوصيل إلى البيت') : ''} /></div>
    {#if wilaya?.sub}<div class="faint tiny" style="margin-top:6px">{_t`التوصيل إلى ${placeName(wilaya)}: ${wilaya.sub}${wilaya.hasDesk ? '' : _t(' — لا يوجد مكتب في هذه الولاية')}`}</div>{/if}
  {:else}<div class="center" style="padding:14px"><div class="spinner"></div></div>{/if}
  <label for="a">{_t`العنوان (اختياري)`}</label><input id="a" autocomplete="street-address" bind:value={address} />
  {#if err}<p class="red small" role="alert" style="margin-top:8px">{err}</p>{/if}
  <button class="btn lg block" style="margin-top:16px" disabled={busy || !dz}>{busy ? _t('جارٍ الحفظ…') : _t('حفظ والدخول')}</button>
  <button type="button" class="btn quiet sm block" style="margin-top:8px" on:click={() => dispatch('logout')}>{_t`الخروج`}</button>
</form></div>
