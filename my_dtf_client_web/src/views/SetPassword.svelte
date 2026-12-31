<script>
  import { t as _t } from '../lib/i18n.js';
  // Nouveau mot de passe : après un mot de passe temporaire donné par la ورشة, ou après le lien reçu par e-mail.
  import { createEventDispatcher } from 'svelte';
  import { sb, rpc, errMsg } from '../lib/sb.js';
  import { CONFIG } from '../config.js';
  export let reason = 'temp';
  const dispatch = createEventDispatcher();
  let p1 = '', p2 = '', busy = false, err = '';
  async function save() {
    err = '';
    if (p1.length < 6) return (err = _t('كلمة السر 6 أحرف على الأقل'));
    if (/^DG-\d{6}$/i.test(p1)) return (err = _t('اختر كلمة سر جديدة غير المؤقتة'));
    if (p1 !== p2) return (err = _t('كلمتا السر غير متطابقتين'));
    busy = true;
    try {
      const { error } = await sb.auth.updateUser({ password: p1 });
      if (error) throw error;
      try { await rpc('dtf_password_changed'); } catch (_) {}
      if (location.hash.includes('type=recovery') || location.hash.includes('access_token')) history.replaceState(null, '', location.pathname);
      dispatch('done');
    } catch (e) { err = errMsg(e); }
    busy = false;
  }
</script>
<div class="center">
  <form class="card auth fade-in" on:submit|preventDefault={save}>
    <img src="/logo.png" alt="" width="64" height="64" class="logo" />
    <h2>{CONFIG.appName}</h2>
    <p class="muted small">{reason === 'recovery' ? _t('اكتب كلمة السر الجديدة لحسابك') : _t('دخلت بكلمة سر مؤقتة من الورشة — اختر الآن كلمة سر خاصة بك')}</p>
    <label for="p1">{_t`كلمة السر الجديدة`}</label><input id="p1" type="password" dir="ltr" minlength="6" autocomplete="new-password" bind:value={p1} required />
    <label for="p2">{_t`أعد كتابتها`}</label><input id="p2" type="password" dir="ltr" minlength="6" autocomplete="new-password" bind:value={p2} required />
    {#if err}<p class="red small" style="margin-top:10px">{err}</p>{/if}
    <button class="btn lg block" style="margin-top:16px" disabled={busy}>{busy ? _t('جارٍ الحفظ…') : _t('حفظ والمتابعة')}</button>
    <button type="button" class="btn quiet block" style="margin-top:8px" on:click={() => dispatch('logout')}>{_t`خروج`}</button>
  </form>
</div>
<style>.auth{width:min(420px,100%);padding:26px;text-align:start}.logo{display:block;margin:0 auto 10px;border-radius:50%}h2{text-align:center;margin:0 0 4px}p{text-align:center}</style>
