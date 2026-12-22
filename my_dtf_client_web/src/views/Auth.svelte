<script>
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
      if(error)throw error;if(!data.session)throw Error('تعذّر فتح الجلسة');await playPasswordMotion(form,'success');dispatch('done',data.session);
    }catch(e){err=errMsg(e);if(e?.code==='invalid_credentials')await playPasswordMotion(form,'reject');}finally{busy=false;}
  }
  // « نسيت كلمة السر؟ » : la ورشة est prévenue ; si c'est un e-mail, un lien de réinitialisation est aussi envoyé.
  let contact = '';
  async function forgot(manual=false){
    if(busy)return;err='';info='';const c=contact.trim();
    if(c.length<6||(!manual&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c))){err=manual?'اكتب بريدك أو رقم هاتفك':'اكتب بريدك الإلكتروني الصحيح';return;}
    busy=true;
    try{
      if(manual){await rpc('dtf_password_help',{p_contact:c});info='وصل طلب المساعدة إلى الورشة.';}
      else{const {error}=await sb.auth.resetPasswordForEmail(c,{redirectTo:location.origin+'/'});if(error)throw error;info='إذا كان البريد مرتبطاً بحساب، سيصلك رابط تغيير كلمة السر. راجع Spam أيضاً.';}
    }catch(e){err=manual?errMsg(e):'تعذّر إرسال الرابط. أعد المحاولة أو اطلب مساعدة الورشة.';}finally{busy=false;}
  }
  async function signup(event) {
    const form=event?.currentTarget;
    if(busy)return;busy = true; err = ''; info = '';
    const miss = [!name.trim() && 'الاسم', phone.replace(/\D/g, '').length < 9 && 'رقم هاتف صحيح', !wilaya && 'الولاية', !commune && 'البلدية', !email.includes('@') && 'بريد إلكتروني صحيح', password.length < 6 && 'كلمة سر من 6 أحرف على الأقل'].filter(Boolean);
    if (miss.length) { err = 'أكمل: ' + miss.join('، '); busy = false; return; }
    try{const { data, error } = await sb.auth.signUp({ email: email.trim(), password,
      options: { data: { dtf: { full_name: name.trim(), phone: phone.trim(), wilaya: wilaya?.fr || null, commune: commune?.fr || null, address: address.trim() || null } } } });
      if(error)throw error;
      if(data.session){await playPasswordMotion(form,'success');dispatch('done',data.session);}
      else info='أُنشئ حسابك. افتح بريدك الإلكتروني وأكّد الحساب، ثم ادخل.';
    }catch(e){err=errMsg(e);if(e?.code==='weak_password')await playPasswordMotion(form,'reject');}finally{busy=false;}
  }
</script>
<div class="landing">
  <section class="pitch">
    <div class="brand"><img src="/logo.png" alt="" width="52" height="52" /><b>{CONFIG.appName}</b></div>
    <span class="eyebrow">PRINT STUDIO · DTF · UV DTF · UV TPU</span>
    <h1>اطبع تصاميمك باحترافية،<br/>والسعر يظهر لك فوراً</h1>
    <p class="lead">ارفع ملفاتك، شاهد الترتيب على الفيلم والأمتار والسعر قبل الإرسال، ثم تابع طلبيتك مرحلة بمرحلة حتى الاستلام.</p>
    <div class="ways">
      <div><b>عندي ملف جاهز للطباعة</b><span>TIFF · PNG · PSD · PDF · AI — يذهب مباشرة إلى الطباعة.</span></div>
      <div><b>عندي صور فقط</b><span>أرسلها مع المقاسات والكميات، ومصمّم الورشة يجهّزها.</span></div>
    </div>
    <ol class="how">{#each [['حساب واحد', 'للموقع ولتطبيق الهاتف'], ['سعر فوري', 'قبل تأكيد الطلبية'], ['متابعة مباشرة', 'التصميم ثم الطباعة ثم الجاهزية'], ['استلام أو توصيل', 'من الورشة أو إلى ولايتك']] as [t, d], i}<li><span>{i + 1}</span><div><b>{t}</b><small>{d}</small></div></li>{/each}</ol>
  </section>
  <div class="card auth fade-in">
    <h2 class="auth-title">{tab === 'signup' ? 'أنشئ حسابك' : tab === 'forgot' ? 'استرجاع كلمة السر' : 'ادخل إلى حسابك'}</h2>
    <p class="muted small">نفس الحساب يعمل في الموقع وفي تطبيق الهاتف</p>
    <div class="seg" style="margin:18px auto 4px;display:flex;width:max-content"><button disabled={busy} class:on={tab === 'login'} on:click={() => (tab = 'login')}>دخول</button><button disabled={busy} class:on={tab === 'signup'} on:click={() => (tab = 'signup')}>حساب جديد</button></div>
    {#if tab === 'forgot'}
    <form on:submit|preventDefault={()=>forgot(false)}>
      <p class="small muted" style="margin:12px 0 0">أدخل بريدك الإلكتروني لإرسال رابط آمن، أو اطلب مساعدة الورشة بالبريد أو الهاتف.</p>
      <label for="ct">البريد أو الهاتف</label><input id="ct" dir="ltr" bind:value={contact} required />
      {#if err}<p class="red small msg">{err}</p>{/if}
      {#if info}<p class="green small msg">{info}</p>{/if}
      <button class="btn lg block" style="margin-top:16px" disabled={busy}>{busy ? 'جارٍ الإرسال…' : 'إرسال رابط تغيير كلمة السر'}</button>
      <button type="button" class="btn quiet block" disabled={busy} on:click={()=>forgot(true)} style="margin-top:8px">طلب المساعدة من الورشة</button>
      <button type="button" class="btn quiet block" style="margin-top:8px" on:click={() => { tab = 'login'; err = ''; info = ''; }}>رجوع للدخول</button>
    </form>
    {:else}
    <form on:submit|preventDefault={tab === 'login' ? login : signup}>
      {#if tab === 'signup'}
        <label for="nm">الاسم الكامل</label><input id="nm" bind:value={name} autocomplete="name" required />
        <label for="ph">رقم الهاتف</label><input id="ph" dir="ltr" inputmode="tel" bind:value={phone} autocomplete="tel" required />
        {#if dz}<div class="grid g2"><Picker label="الولاية" items={dz.wilayas} bind:value={wilaya} placeholder="اختر" hint={dz.live ? 'الولايات التي تصلها شركة التوصيل، مع سعر المكتب والمنزل' : ''} /><Picker label="البلدية" items={communes} bind:value={commune} placeholder="اختر" disabled={!wilaya} hint={dz.live ? '«فيها مكتب»: استلام من مكتب الشركة · «منزل فقط»: توصيل إلى البيت' : ''} /></div>{/if}
        <label for="ad">العنوان (اختياري)</label><input id="ad" bind:value={address} />
      {/if}
      <label for="em">البريد الإلكتروني</label><input id="em" type="email" dir="ltr" autocomplete="username" required bind:value={email} />
      <label for="pw">كلمة السر</label><PasswordMotion><input id="pw" type="password" dir="ltr" minlength="6" autocomplete={tab === 'login' ? 'current-password' : 'new-password'} required bind:value={password} /></PasswordMotion>
      {#if err}<p class="red small msg">{err}</p>{/if}
      {#if info}<p class="green small msg">{info}</p>{/if}
      <button class="btn lg block" style="margin-top:16px" disabled={busy}>{busy ? 'جارٍ الاتصال…' : tab === 'login' ? 'دخول' : 'إنشاء الحساب'}</button>
      {#if tab === 'login'}<button type="button" class="link" disabled={busy} on:click={() => { tab = 'forgot'; err = ''; info = ''; contact = email; }}>نسيت كلمة السر؟</button>{/if}
    </form>
    {/if}
  </div>
</div>
<style>
  .landing { min-height: 100vh; max-width: 1180px; margin: 0 auto; padding: 32px 20px; display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 440px); gap: 40px; align-items: center; }
  .brand { display: flex; align-items: center; gap: 12px; font-size: 20px; margin-bottom: 26px; }
  .brand img { border-radius: 50%; filter: drop-shadow(0 8px 22px #2FA46340); }
  .eyebrow { font-size: 11px; letter-spacing: 1.6px; font-weight: 700; color: var(--accent2); }
  .pitch h1 { margin: 10px 0 14px; font-size: clamp(28px, 4.4vw, 50px); line-height: 1.35; letter-spacing: -.5px; }
  .lead { max-width: 560px; color: #c3d3c9; font-size: clamp(15px, 1.6vw, 17.5px); line-height: 1.8; }
  .ways { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin: 24px 0; max-width: 620px; }
  .ways > div { display: grid; gap: 4px; padding: 16px; border-radius: 20px; background: #ffffff0a; border: 1px solid #ffffff1c; }
  .ways > div:first-child { background: linear-gradient(150deg, #2B9A5C4d, #ffffff0a 70%); border-color: #5CC98A66; }
  .ways b { font-size: 16px; } .ways span { font-size: 13px; color: var(--muted); line-height: 1.6; }
  .how { list-style: none; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 18px; max-width: 620px; }
  .how li { display: flex; align-items: center; gap: 12px; }
  .how li > span { display: grid; place-items: center; width: 34px; height: 34px; flex: none; border-radius: 50%; font-weight: 800; color: var(--accent-ink); background: linear-gradient(180deg, #6FD39A, #2B9A5C); }
  .how b { display: block; font-size: 14.5px; } .how small { color: var(--muted); font-size: 12.5px; }
  .auth { width: 100%; padding: 28px; text-align: center; border-radius: 26px; border-color: var(--line2); background: linear-gradient(180deg, #16241cF2, #0f1813F2); box-shadow: 0 30px 70px #0009, 0 1px 0 #ffffff12 inset; }
  .auth-title { font-size: 22px; margin-bottom: 4px; }
  @media (max-width: 900px) {
    .landing { grid-template-columns: 1fr; gap: 22px; padding: 20px 14px 90px; align-items: start; align-content: start; }
    .brand { margin-bottom: 14px; } .pitch h1 { margin: 6px 0 8px; } .ways { margin: 16px 0 0; } .how { display: none; }
    .auth { max-width: 520px; margin: 0 auto; padding: 22px 18px; }
  }
  @media (max-width: 640px) { .ways { display: none; } .pitch h1 br { display: none; } }
  form { text-align: right; }
  .msg { margin-top: 10px; }
  .link { display: block; margin: 12px auto 0; background: none; border: 0; color: var(--accent3, #a2eac0); font-weight: 700; text-decoration: underline; cursor: pointer; }
</style>
