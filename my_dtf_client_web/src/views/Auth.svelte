<script>
  import Ic from '../components/Ic.svelte';
  import { view } from '../lib/view.js';
  import { APK } from '../lib/scene.js';
  import { contacts, waLink } from '../lib/support.js';
  import { t as _t, lang, setLang } from '../lib/i18n.js';
  import { createEventDispatcher, onMount } from 'svelte';
  import { sb, rpc, errMsg } from '../lib/sb.js';

  import { loadShip } from '../lib/ship.js';
  import Picker from '../components/Picker.svelte';
  import PasswordMotion from '../components/PasswordMotion.svelte';
  import {playPasswordMotion as animatePassword} from '../lib/passwordMotionController.js';
  export let err = ''; export let kept = false; export let showApk = true;
  let wa = null; onMount(() => { contacts().then(v => (wa = v[0] || null)).catch(() => {}); });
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
<button class="g half b lang0" dir="ltr" on:click={() => setLang(lang === 'fr' ? 'ar' : 'fr')}>{lang === 'fr' ? 'العربية' : 'Français'}</button>
<div class="vs auth" class:wide={$view.wide}><div class="in">
  <img src="/logo.png" alt="debieb Graphic" />
  <h1>{tab === 'signup' ? _t('حساب جديد') : tab === 'forgot' ? _t('نسيت كلمة السر') : _t('اطبع تصميمك من مكانك')}</h1>
  <p class="sub">{tab === 'forgot' ? _t('أدخل بريدك الإلكتروني لإرسال رابط آمن، أو اطلب مساعدة الورشة بالبريد أو الهاتف.') : kept ? _t('تصميمك محفوظ. ادخل إلى حسابك أو أنشئ حساباً لإكمال الطلبية.') : tab === 'signup' ? _t('مرة واحدة فقط، لنتواصل معك ونوصل طلبياتك.') : _t('ترفع ملفك، ترى السعر، وتتابع الطباعة.')}</p>
  {#if tab === 'forgot'}
    <form on:submit|preventDefault={() => forgot(false)}>
      <input class="fld" dir="ltr" aria-label={_t`البريد أو الهاتف`} placeholder={_t`البريد أو الهاتف`} bind:value={contact} required />
      {#if err}<p class="msg bad" role="alert">{err}</p>{/if}{#if info}<p class="msg" role="status">{info}</p>{/if}
      <button class="b go" disabled={busy}>{busy ? _t('جارٍ الإرسال…') : _t('إرسال رابط تغيير كلمة السر')}</button>
      <button type="button" class="b soft" disabled={busy} on:click={() => forgot(true)}>{_t`طلب المساعدة من الورشة`}</button>
      <p class="lk"><button type="button" class="b" on:click={() => { tab = 'login'; err = ''; info = ''; }}>{_t`رجوع للدخول`}</button></p>
    </form>
  {:else}
    <form on:submit|preventDefault={tab === 'login' ? login : signup}>
      {#if tab === 'signup'}
        <div class="two"><input class="fld" aria-label={_t`الاسم الكامل`} placeholder={_t`الاسم الكامل`} bind:value={name} autocomplete="name" required /><input class="fld" dir="ltr" aria-label={_t`رقم الهاتف`} placeholder={_t`رقم الهاتف`} inputmode="tel" bind:value={phone} autocomplete="tel" required /></div>
        {#if dz}<div class="two"><Picker items={dz.wilayas} bind:value={wilaya} placeholder={_t`الولاية`} label="" hint={dz.live ? _t('الولايات التي تصلها شركة التوصيل، مع سعر المكتب والمنزل') : ''} /><Picker items={communes} bind:value={commune} placeholder={_t`البلدية`} disabled={!wilaya} hint={dz.live ? _t('«فيها مكتب»: استلام من مكتب الشركة · «منزل فقط»: توصيل إلى البيت') : ''} /></div>{/if}
        <input class="fld" aria-label={_t`العنوان (اختياري)`} placeholder={_t`العنوان (اختياري)`} bind:value={address} />
      {/if}
      <input class="fld" type="email" dir="ltr" aria-label={_t`البريد الإلكتروني`} placeholder={_t`البريد الإلكتروني`} autocomplete="username" required bind:value={email} />
      <PasswordMotion><input class="fld" type="password" dir="ltr" aria-label={_t`كلمة السر`} placeholder={_t`كلمة السر`} minlength="6" autocomplete={tab === 'login' ? 'current-password' : 'new-password'} required bind:value={password} /></PasswordMotion>
      {#if err}<p class="msg bad" role="alert">{err}</p>{/if}{#if info}<p class="msg" role="status">{info}</p>{/if}
      <button class="b go" disabled={busy}>{busy ? _t('جارٍ الاتصال…') : tab === 'login' ? _t('ادخل') : _t('إنشاء الحساب')}</button>
      <p class="lk"><button type="button" class="b" disabled={busy} on:click={() => { tab = tab === 'login' ? 'signup' : 'login'; err = ''; info = ''; }}>{tab === 'login' ? _t('أنشئ حساباً جديداً') : _t('عندي حساب')}</button>{#if tab === 'login'}<button type="button" class="b dim" disabled={busy} on:click={() => { tab = 'forgot'; err = ''; info = ''; contact = email; }}>{_t`نسيت كلمة السر؟`}</button>{/if}</p>
    </form>
  {/if}
  <p class="ex">{#if wa}<a class="b" href={waLink(wa)} target="_blank" rel="noopener noreferrer"><Ic n="chat" size={20} w={2.1} />{_t`واتساب الورشة`}</a>{/if}{#if showApk}<a class="b" href={APK} download rel="noopener"><Ic n="M12 4v11M7 11l5 5 5-5M5 20h14" size={20} w={2.1} />{_t`حمّل التطبيق`}</a>{/if}</p>
</div></div>
<style>
  .lang0 { position: absolute; z-index: 5; top: 1.25rem; left: 1.75rem; height: 3.75rem; padding: 0 1.75rem; border-radius: 1.875rem; font-size: 1.125rem; font-weight: 600; }
  .auth { position: absolute; inset: 0; } .auth.wide > div { width: 36.25rem; margin: 0; margin-left: auto; padding: 4rem 0 2.5rem; margin-right: 4.5rem; } img { display: block; width: 6.5rem; height: 6.5rem; } h1 { margin: 1.5rem 0 0; font-size: 3.125rem; font-weight: 800; line-height: 1.3; text-wrap: balance; } .sub { margin: .5rem 0 1.5rem; font-size: 1.1875rem; color: #D2E6D7; }
  form { display: grid; gap: .75rem; } .fld { height: 4.5rem; border-radius: 2.25rem; font-size: 1.1875rem; padding: 0 1.75rem; } :global([dir=rtl]) .fld[dir=ltr] { text-align: right; } .two { display: grid; grid-template-columns: 1fr 1fr; gap: .75rem; } .two > :global(*) { min-width: 0; } .two :global(.field) { height: 4.5rem; border-radius: 2.25rem; }
  form > .go, .soft { height: 4.875rem; margin-top: .25rem; border-radius: 2.4375rem; font-size: 1.3125rem; font-weight: 700; } .soft { height: 4rem; font-size: 1.125rem; } .msg { margin: 0 .625rem; font-size: 1.0625rem; color: #8CFFA6; } .bad { color: #FFC4BD; } .lk { display: flex; justify-content: space-between; margin: .5rem .625rem 0; font-size: 1.125rem; font-weight: 600; } .dim { color: #D2E6D7; }
  .ex { display: flex; flex-wrap: wrap; gap: 1.625rem; margin: 2.125rem .625rem 0; } .ex a { display: flex; align-items: center; gap: .625rem; font-size: 1.0625rem; font-weight: 600; color: #8CFFA6; }
  .auth:not(.wide) { padding: calc(9.375rem + env(safe-area-inset-top)) 1.125rem calc(1.625rem + env(safe-area-inset-bottom)); } .auth:not(.wide) > div { max-width: 32.5rem; margin: 0 auto; } .auth:not(.wide) img { width: 5.25rem; height: 5.25rem; } .auth:not(.wide) h1 { margin-top: .875rem; font-size: 2rem; } .auth:not(.wide) .sub { margin-bottom: 1.125rem; font-size: 1rem; } .auth:not(.wide) .fld, .auth:not(.wide) .two :global(.field) { height: 3.75rem; font-size: 16px; padding: 0 1.375rem; } .auth:not(.wide) form > .go { height: 4.125rem; font-size: 1.1875rem; } .auth:not(.wide) .lk, .auth:not(.wide) .ex a { font-size: .9375rem; } .auth:not(.wide) .ex { gap: 1.25rem; margin-top: 1.375rem; }
</style>
