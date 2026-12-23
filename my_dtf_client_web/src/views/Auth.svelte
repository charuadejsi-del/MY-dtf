<script>
  import LangSwitch from '../components/LangSwitch.svelte';
  import { t as _t } from '../lib/i18n.js';
  import { CONFIG } from '../config.js';
  import { createEventDispatcher, onMount } from 'svelte';
  import { sb, rpc, errMsg } from '../lib/sb.js';

  import { loadShip } from '../lib/ship.js';
  import Picker from '../components/Picker.svelte';
  import PasswordMotion from '../components/PasswordMotion.svelte';
  import {playPasswordMotion as animatePassword} from '../lib/passwordMotionController.js';
  export let err = '';
  const dispatch = createEventDispatcher();
  let tab = 'login', email = '', password = '', name = '', phone = '', wilaya = null, commune = null, address = '', busy = false, info = '';
  async function playPasswordMotion(form, kind) { try { await animatePassword(form,kind); } catch { /* presentation must never block authentication */ } }
  let dz = null; onMount(async () => (dz = await loadShip()));
  $: communes = dz && wilaya ? dz.communes.filter(c => c.w === wilaya.c) : [];
  $: if (wilaya && commune && commune.w !== wilaya.c) commune = null;
  async function login(event) {
    const form=event?.currentTarget;
    if(busy)return;busy = true; err = '';
    try{const {data,error}=await sb.auth.signInWithPassword({ email: email.trim(), password });
      if(error)throw error;if(!data.session)throw Error(_t('تعذّر فتح الجلسة'));await playPasswordMotion(form,'success');dispatch('done',data.session);
    }catch(e){err=errMsg(e);if(e?.code==='invalid_credentials')await playPasswordMotion(form,'reject');}finally{busy=false;}
  }
  // « نسيت كلمة السر؟ » : la ورشة est prévenue ; si c'est un e-mail, un lien de réinitialisation est aussi envoyé.
  let contact = '';
  async function forgot(manual=false){
    if(busy)return;err='';info='';const c=contact.trim();
    if(c.length<6||(!manual&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c))){err=manual?_t('اكتب بريدك أو رقم هاتفك'):_t('اكتب بريدك الإلكتروني الصحيح');return;}
    busy=true;
    try{
      if(manual){await rpc('dtf_password_help',{p_contact:c});info=_t('وصل طلب المساعدة إلى الورشة.');}
      else{const {error}=await sb.auth.resetPasswordForEmail(c,{redirectTo:location.origin+'/'});if(error)throw error;info=_t('إذا كان البريد مرتبطاً بحساب، سيصلك رابط تغيير كلمة السر. راجع Spam أيضاً.');}
    }catch(e){err=manual?errMsg(e):_t('تعذّر إرسال الرابط. أعد المحاولة أو اطلب مساعدة الورشة.');}finally{busy=false;}
  }
  async function signup(event) {
    const form=event?.currentTarget;
    if(busy)return;busy = true; err = ''; info = '';
    const miss = [!name.trim() && _t('الاسم'), phone.replace(/\D/g, '').length < 9 && _t('رقم هاتف صحيح'), !wilaya && _t('الولاية'), !commune && _t('البلدية'), !email.includes('@') && _t('بريد إلكتروني صحيح'), password.length < 6 && _t('كلمة سر من 6 أحرف على الأقل')].filter(Boolean);
    if (miss.length) { err = _t('أكمل: ') + miss.join(_t('، ')); busy = false; return; }
    try{const { data, error } = await sb.auth.signUp({ email: email.trim(), password,
      options: { data: { dtf: { full_name: name.trim(), phone: phone.trim(), wilaya: wilaya?.fr || null, commune: commune?.fr || null, address: address.trim() || null } } } });
      if(error)throw error;
      if(data.session){await playPasswordMotion(form,'success');dispatch('done',data.session);}
      else info=_t('أُنشئ حسابك. افتح بريدك الإلكتروني وأكّد الحساب، ثم ادخل.');
    }catch(e){err=errMsg(e);if(e?.code==='weak_password')await playPasswordMotion(form,'reject');}finally{busy=false;}
  }
</script>
<div class="center">
  <div class="card auth fade-in">
    <img src="/logo.png" alt="" width="76" height="76" class="logo" />
    <h1>{CONFIG.appName}</h1>
    <p class="muted small">{_t`ارفع صورك، احصل على السعر فوراً، وتابع طلبيتك مباشرة`}</p>
    <div class="seg" style="margin:18px auto 4px;display:flex;width:max-content"><button disabled={busy} class:on={tab === 'login'} on:click={() => (tab = 'login')}>{_t`دخول`}</button><button disabled={busy} class:on={tab === 'signup'} on:click={() => (tab = 'signup')}>{_t`حساب جديد`}</button></div>
    {#if tab === 'forgot'}
    <form on:submit|preventDefault={()=>forgot(false)}>
      <p class="small muted" style="margin:12px 0 0">{_t`أدخل بريدك الإلكتروني لإرسال رابط آمن، أو اطلب مساعدة الورشة بالبريد أو الهاتف.`}</p>
      <label for="ct">{_t`البريد أو الهاتف`}</label><input id="ct" dir="ltr" bind:value={contact} required />
      {#if err}<p class="red small msg">{err}</p>{/if}
      {#if info}<p class="green small msg">{info}</p>{/if}
      <button class="btn lg block" style="margin-top:16px" disabled={busy}>{busy ? _t('جارٍ الإرسال…') : _t('إرسال رابط تغيير كلمة السر')}</button>
      <button type="button" class="btn quiet block" disabled={busy} on:click={()=>forgot(true)} style="margin-top:8px">{_t`طلب المساعدة من الورشة`}</button>
      <button type="button" class="btn quiet block" style="margin-top:8px" on:click={() => { tab = 'login'; err = ''; info = ''; }}>{_t`رجوع للدخول`}</button>
    </form>
    {:else}
    <form on:submit|preventDefault={tab === 'login' ? login : signup}>
      {#if tab === 'signup'}
        <label for="nm">{_t`الاسم الكامل`}</label><input id="nm" bind:value={name} autocomplete="name" required />
        <label for="ph">{_t`رقم الهاتف`}</label><input id="ph" dir="ltr" inputmode="tel" bind:value={phone} autocomplete="tel" required />
        {#if dz}<div class="grid g2"><Picker label={_t`الولاية`} items={dz.wilayas} bind:value={wilaya} placeholder={_t`اختر`} hint={dz.live ? _t('الولايات التي تصلها شركة التوصيل، مع سعر المكتب والمنزل') : ''} /><Picker label={_t`البلدية`} items={communes} bind:value={commune} placeholder={_t`اختر`} disabled={!wilaya} hint={dz.live ? _t('«فيها مكتب»: استلام من مكتب الشركة · «منزل فقط»: توصيل إلى البيت') : ''} /></div>{/if}
        <label for="ad">{_t`العنوان (اختياري)`}</label><input id="ad" bind:value={address} />
      {/if}
      <label for="em">{_t`البريد الإلكتروني`}</label><input id="em" type="email" dir="ltr" autocomplete="username" required bind:value={email} />
      <label for="pw">{_t`كلمة السر`}</label><PasswordMotion><input id="pw" type="password" dir="ltr" minlength="6" autocomplete={tab === 'login' ? 'current-password' : 'new-password'} required bind:value={password} /></PasswordMotion>
      {#if err}<p class="red small msg">{err}</p>{/if}
      {#if info}<p class="green small msg">{info}</p>{/if}
      <button class="btn lg block" style="margin-top:16px" disabled={busy}>{busy ? _t('جارٍ الاتصال…') : tab === 'login' ? _t('دخول') : _t('إنشاء الحساب')}</button>
      {#if tab === 'login'}<button type="button" class="link" disabled={busy} on:click={() => { tab = 'forgot'; err = ''; info = ''; contact = email; }}>{_t`نسيت كلمة السر؟`}</button>{/if}
    </form>
    {/if}
    <LangSwitch />
  </div>
</div>
<style>
  .auth { width: min(440px, 100%); padding: 28px; text-align: center; }
  .logo { display: block; width: 76px; height: 76px; margin: 0 auto 12px; border-radius: 50%; filter: drop-shadow(0 8px 22px #2FA46340); }
  form { text-align: start; }
  .msg { margin-top: 10px; }
  .link { display: block; margin: 12px auto 0; background: none; border: 0; color: var(--accent3, #a2eac0); font-weight: 700; text-decoration: underline; cursor: pointer; }
</style>
