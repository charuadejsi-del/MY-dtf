<script>
  import { CONFIG } from '../config.js';
  import { createEventDispatcher, onMount } from 'svelte';
  import { sb, rpc, errMsg } from '../lib/sb.js';

  import { loadShip } from '../lib/ship.js';
  import Picker from '../components/Picker.svelte';
  import PasswordMotion from '../components/PasswordMotion.svelte';
  import LiquidBackdrop from '../components/LiquidBackdrop.svelte';
  import Showcase from '../components/Showcase.svelte';
  import {playPasswordMotion as animatePassword} from '../lib/passwordMotionController.js';
  export let err = '';
  const dispatch = createEventDispatcher();
  let tab = 'login', email = '', password = '', name = '', phone = '', wilaya = null, commune = null, address = '', busy = false, info = '';
  async function playPasswordMotion(form, kind) { try { await animatePassword(form,kind); } catch { /* presentation must never block authentication */ } }
  // Afficher / masquer le mot de passe : présentation seule, la valeur ne change pas.
  let pwInput, showPw = false;
  function setPw(v) { showPw = v; if (pwInput) pwInput.type = v ? 'text' : 'password'; }
  const togglePw = () => setPw(!showPw);
  $: tab, setPw(false);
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
<div class="stage">
  <LiquidBackdrop />
  <div class="landing">
    <section class="pitch">
      <div class="brand"><img src="/logo.png" alt="" width="52" height="52" /><b>{CONFIG.appName}</b></div>
      <span class="eyebrow">PRINT STUDIO · DTF · UV DTF · UV TPU</span>
      <h1>اطبع تصاميمك <em>باحترافية</em>، <br/>والسعر يظهر لك فوراً</h1>
      <p class="lead">ارفع ملفاتك، شاهد الترتيب على الفيلم والأمتار والسعر قبل الإرسال، ثم تابع طلبيتك مرحلة بمرحلة حتى الاستلام.</p>
      <div class="ways">
        <div><b>عندي ملف جاهز للطباعة</b><span>TIFF · PNG · PSD · PDF · AI — يذهب مباشرة إلى الطباعة.</span></div>
        <div><b>عندي صور فقط</b><span>أرسلها مع المقاسات والكميات، ومصمّم الورشة يجهّزها.</span></div>
      </div>
      <ul class="points">{#each ['سعر فوري قبل التأكيد', 'متابعة مباشرة لكل مرحلة', 'استلام أو توصيل إلى ولايتك'] as t}<li><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>{t}</li>{/each}</ul>
    </section>
    <div class="auth-wrap">
      <div class="card auth fade-in">
        <img class="logo" src="/logo.png" alt="" width="64" height="64" />
        <h2 class="auth-title">{tab === 'signup' ? 'أنشئ حسابك' : tab === 'forgot' ? 'استرجاع كلمة السر' : 'ادخل إلى حسابك'}</h2>
        <p class="muted small">نفس الحساب يعمل في الموقع وفي تطبيق الهاتف</p>
        <div class="seg tabs"><button disabled={busy} class:on={tab === 'login'} on:click={() => (tab = 'login')}>دخول</button><button disabled={busy} class:on={tab === 'signup'} on:click={() => (tab = 'signup')}>حساب جديد</button></div>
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
          <label for="em">البريد الإلكتروني</label><div class="fld"><span class="fi"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16v12H4z"/><path d="m4 7 8 6 8-6"/></svg></span><input id="em" type="email" dir="ltr" autocomplete="username" placeholder="name@email.com" required bind:value={email} /></div>
          <label for="pw">كلمة السر</label><PasswordMotion><div class="fld"><span class="fi"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 11h12v9H6z"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"/></svg></span><input id="pw" bind:this={pwInput} type="password" dir="ltr" minlength="6" autocomplete={tab === 'login' ? 'current-password' : 'new-password'} required bind:value={password} /><button type="button" class="eye" aria-label={showPw ? 'إخفاء كلمة السر' : 'إظهار كلمة السر'} aria-pressed={showPw} on:click={togglePw}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>{#if showPw}<path d="M4 4l16 16"/>{/if}</svg></button></div></PasswordMotion>
          {#if err}<p class="red small msg">{err}</p>{/if}
          {#if info}<p class="green small msg">{info}</p>{/if}
          <button class="btn lg block" style="margin-top:16px" disabled={busy}>{busy ? 'جارٍ الاتصال…' : tab === 'login' ? 'دخول' : 'إنشاء الحساب'}</button>
          {#if tab === 'login'}<button type="button" class="link" disabled={busy} on:click={() => { tab = 'forgot'; err = ''; info = ''; contact = email; }}>نسيت كلمة السر؟</button>{/if}
        </form>
        {/if}
      </div>
    </div>
    <div class="works"><Showcase /></div>
  </div>
</div>
<style>
  .stage { position: relative; min-height: 100vh; overflow: hidden; }
  .landing { position: relative; z-index: 1; min-height: 100vh; max-width: 1180px; margin: 0 auto; padding: 28px 20px 96px; display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 440px); grid-template-areas: "pitch auth" "works works"; gap: 34px 40px; align-items: center; align-content: center; }
  .pitch { grid-area: pitch; } .auth-wrap { grid-area: auth; } .works { grid-area: works; min-width: 0; }
  .pitch > * { animation: rise .7s var(--ease) both; }
  .pitch > :nth-child(2) { animation-delay: .06s; } .pitch > :nth-child(3) { animation-delay: .12s; } .pitch > :nth-child(4) { animation-delay: .18s; } .pitch > :nth-child(5) { animation-delay: .24s; } .pitch > :nth-child(6) { animation-delay: .3s; }
  .works { animation: rise .8s .35s var(--ease) both; }
  .brand { display: flex; align-items: center; gap: 12px; font-size: 20px; margin-bottom: 24px; }
  .brand img { border-radius: 50%; filter: drop-shadow(0 8px 22px #2FA46340); }
  .eyebrow { display: inline-block; font-size: 11px; letter-spacing: 1.6px; font-weight: 700; color: var(--accent3); padding: 5px 12px; border-radius: 999px; border: 1px solid var(--accent-line); background: #2FA46314; }
  .pitch h1 { margin: 14px 0; font-family: var(--display); font-weight: 800; font-size: clamp(28px, 4.3vw, 52px); line-height: 1.4; letter-spacing: -.5px; }
  .pitch h1 em { font-style: normal; background: linear-gradient(100deg, #A8E2BF, #5CC98A 35%, #EAFBF1 50%, #5CC98A 65%, #2FA463) 0 0 / 220% 100%; -webkit-background-clip: text; background-clip: text; color: transparent; animation: sheen 6s ease-in-out infinite; }
  .lead { max-width: 560px; color: #c3d3c9; font-size: clamp(15px, 1.6vw, 17.5px); line-height: 1.8; }
  .ways { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin: 22px 0 18px; max-width: 620px; }
  .ways > div { display: grid; gap: 4px; padding: 16px; border-radius: 20px; background: #ffffff0a; border: 1px solid #ffffff1c; -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); transition: transform .3s var(--ease), border-color .2s; }
  .ways > div:hover { transform: translateY(-3px); border-color: var(--accent2); }
  .ways > div:first-child { background: linear-gradient(150deg, #2B9A5C4d, #ffffff0a 70%); border-color: #5CC98A66; }
  .ways b { font-size: 16px; } .ways span { font-size: 13px; color: var(--muted); line-height: 1.6; }
  .points { list-style: none; display: flex; flex-wrap: wrap; gap: 8px 18px; max-width: 620px; }
  .points li { display: flex; align-items: center; gap: 7px; font-size: 13.5px; color: #c3d3c9; }
  .points svg { width: 18px; height: 18px; flex: none; padding: 3px; border-radius: 50%; fill: none; stroke: var(--accent-ink); stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; background: linear-gradient(180deg, #6FD39A, #2B9A5C); }
  /* Carte de connexion : verre + liseré lumineux qui tourne lentement. */
  .auth-wrap { position: relative; border-radius: 28px; padding: 1.5px; background: conic-gradient(from var(--spin, 0deg), #5CC98A00 0deg, #5CC98Acc 70deg, #5CC98A00 140deg, #2FA46300 200deg, #A8E2BF99 280deg, #5CC98A00 340deg), #ffffff1c; animation: spin-border 9s linear infinite, rise .7s .1s var(--ease) both; box-shadow: 0 30px 80px #000a, 0 0 60px #2FA4631f; }
  .auth { width: 100%; padding: 26px 28px 28px; text-align: center; border: 0; border-radius: 26.5px; background: linear-gradient(180deg, #14221AF5, #0d1711F7); box-shadow: 0 1px 0 #ffffff14 inset; }
  .logo { display: block; margin: 0 auto 10px; border-radius: 50%; filter: drop-shadow(0 8px 22px #2FA46355); animation: bob 5s ease-in-out infinite; }
  .auth-title { font-family: var(--display); font-size: 22px; margin-bottom: 4px; }
  .tabs { margin: 16px auto 4px; display: flex; width: max-content; }
  .fld { position: relative; }
  .fld :global(input) { padding-right: 44px; min-height: 50px; }
  .fld :global(#pw) { padding-left: 48px; }
  .fi { position: absolute; top: 50%; right: 13px; transform: translateY(-50%); display: grid; color: var(--faint); pointer-events: none; transition: color .2s; }
  .fld:focus-within .fi { color: var(--accent2); }
  .fi svg, .eye svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
  .eye { position: absolute; top: 50%; left: 4px; transform: translateY(-50%); display: grid; place-items: center; width: 44px; height: 44px; border-radius: 12px; color: var(--muted); }
  .eye:hover, .eye[aria-pressed="true"] { color: var(--accent3); }
  @property --spin { syntax: '<angle>'; inherits: false; initial-value: 0deg; }
  @keyframes spin-border { to { --spin: 360deg; } }
  @keyframes sheen { 0%, 100% { background-position: 0 0; } 50% { background-position: 100% 0; } }
  @keyframes bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-5px); } }
  @media (max-width: 900px) {
    .stage { min-height: 0; }
    .landing { grid-template-columns: 1fr; grid-template-areas: "pitch" "works" "auth"; gap: 22px; min-height: 0; padding: 20px 14px 28px; align-items: start; align-content: start; }
    .brand { margin-bottom: 14px; } .pitch h1 { margin: 10px 0 8px; } .ways { margin: 16px 0 12px; }
    .auth-wrap { width: 100%; max-width: 520px; margin: 0 auto; } .auth { padding: 22px 18px; } .logo { display: none; }
  }
  @media (max-width: 640px) { .ways { display: none; } .points { margin-top: 12px; } .pitch h1 br { display: none; } }
  form { text-align: right; }
  .msg { margin-top: 10px; }
  .link { display: block; margin: 12px auto 0; background: none; border: 0; color: var(--accent3, #a2eac0); font-weight: 700; text-decoration: underline; cursor: pointer; }
</style>
