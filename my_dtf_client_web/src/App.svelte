<script>
  import { t as _t } from './lib/i18n.js';
  import LiquidIsland from './components/LiquidIsland.svelte';
  import LiquidAskHost from './components/LiquidAskHost.svelte';
  import {setFusionOwner} from './lib/liquidFusion.js';
  $: setFusionOwner(stage==='app' ? $me?.id : null);
  $: setPresence(stage==='app' && !!$me?.id);
  import {routeDirection, tabSlot} from './lib/liquidMotion.js';
  import LiquidDock from './components/LiquidDock.svelte';
  import './lib/liquidMotion.css';
  let liquidDirection=0;
  import { CONFIG } from './config.js';
  import { onMount, tick } from 'svelte';
  import {finishPasswordReveal} from './lib/passwordReveal.js';
  import { sb, errMsg } from './lib/sb.js';
  import { me, notifs, messages, liveTick, toast } from './lib/store.js';
  import { myProfile, loadAll, loadColors, loadPricingOnly, loadSettingsOnly, loadSections, live, stopLive, ensureLive, needsClientCatchup, clientTransportHealthy, clientGapVersion, clientCaughtUp, clientOffline, flushClientEvents, primeClientCheckpoint, recoverClientChanges, STAFF_ONLY, resetClientData, profileChanged } from './lib/api.js';
  import Toast from './components/Toast.svelte';
  import Icon from './components/Icon.svelte';
  import Auth from './views/Auth.svelte';
  import SupportWhatsApp from './components/SupportWhatsApp.svelte';
  import CompleteProfile from './views/CompleteProfile.svelte';
  import { profileIncomplete } from './lib/profileCheck.js';
  import { setPresence } from './lib/presence.js';
  import SetPassword from './views/SetPassword.svelte';
  let pwReason = 'temp';
  let profileSeed = null;
  const recoveryLink = typeof location !== 'undefined' && /type=recovery/.test(location.hash);
  let recoveryMode = false;
  sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') { recoveryMode = true; pwReason = 'recovery'; if (!pwDone) stage = 'setpw'; } });
  import Shop from './views/Shop.svelte';
  import Home from './views/Home.svelte';
  import Rewards from './views/Rewards.svelte';
  import NewOrder from './views/NewOrder.svelte';
  import OrderDetail from './views/OrderDetail.svelte';
  import Chat from './views/Chat.svelte';
  import Archive from './views/Archive.svelte';
  import Account from './views/Account.svelte';
  import Notifications from './views/Notifications.svelte';
  import Box from './views/Box.svelte';
  import Product from './views/Product.svelte';

  import {catalogChanged,quotesChanged,detailsChanged,flushCatalog} from './lib/catalogSync.js';
  import {deadline,retryDelay} from './lib/network.js';
  let pwDone = false;
  let stage = 'loading', authErr = '',booting=false,bootSession=null,recoveryFailures=0,nextRecovery=0,dataError='';
  let route = '', param = '';
  function sync() { const h = location.hash.replace(/^#\/?/, ''); const [next,detail]=[h.split('/')[0]||'home',h.split('/')[1]||'']; if(next!==route||detail!==param)liquidDirection=routeDirection(route?route+'/'+param:'',next+'/'+detail,NAV.map(n=>n[0])); [route,param]=[next,detail]; window.scrollTo(0,0); }
  const ROUTES = { shop:Shop, home: Home, rewards: Rewards, new: NewOrder, order: OrderDetail, chat: Chat, archive: Archive, account: Account, notifications: Notifications, box: Box, product: Product };

  async function boot(knownSession=null) {
    if(booting)return;booting=true;stage='loading';authErr='';dataError='';
    try {
      const session=knownSession||await deadline(async()=>{const {data,error}=await sb.auth.getSession();if(error)throw error;return data.session;});
      if (!session) { bootSession=null;me.set(null);resetClientData();stage='auth';return; }
      bootSession=session;
      // A sign-in response already includes a verified user. Restored sessions get a server-side user check.
      const p=await myProfile(knownSession?.user);
      if (p && (p.role !== 'client'||p.active===false)) { await sb.auth.signOut({scope:'local'});bootSession=null;me.set(null);resetClientData();authErr=p.role!=='client'?STAFF_ONLY:_t('هذا الحساب غير مفعّل');stage='auth';return; }
      if (!p) { profileSeed=null;stage='profile';return; }
      if ((recoveryLink || recoveryMode) && !pwDone) { pwReason='recovery'; stage='setpw'; return; }
      if (p.must_change_password && !pwDone) { pwReason='temp'; stage='setpw'; return; }
      if (profileIncomplete(p)) { profileSeed=p; stage='profile'; return; }
      resetClientData();me.set(p);profileChanged(p);
      await primeClientCheckpoint();await loadAll();lastStaticCheck=Date.now();live();if(recoveryMode&&!pwDone){stage='setpw';return;}stage='app';bootSession=null;sync();void recover(true);
    } catch(e){stopLive();me.set(null);resetClientData();authErr=errMsg(e);stage='retry';}
    finally{booting=false;void tick().then(finishPasswordReveal);}
  }
  let recovering=false,lastRecovery=0,recoveryTimer,manualRefreshing=false,lastPriceCheck=0,lastStaticCheck=0;
  async function manualRefresh(){if(manualRefreshing||stage!=='app')return;manualRefreshing=true;const owner=$me?.id;try{if(route==='shop'){catalogChanged();quotesChanged();}else if(route==='chat')await loadSections(['messages'],{event:true});else if(route==='notifications')await loadSections(['notifications'],{event:true});else if(['archive','order','box'].includes(route)){if(route==='order')detailsChanged();await loadSections(['orders'],{event:true});}else if(route==='new')await Promise.all([loadSettingsOnly(true),loadPricingOnly(true),loadColors(true)]);else await loadAll();if(stage==='app'&&$me?.id===owner)dataError='';}catch(e){if(stage==='app'&&$me?.id===owner)dataError=errMsg(e);}finally{manualRefreshing=false;}}
  async function recover(force=false){
    if(stage!=='app'||document.hidden||recovering||(!force&&(Date.now()<nextRecovery||Date.now()-lastRecovery<15000)))return;
    recovering=true;lastRecovery=Date.now();const owner=$me?.id;
    try{
      const session=await deadline(async()=>{const {data,error}=await sb.auth.getSession();if(error)throw error;return data.session;});
      if(stage!=='app'||$me?.id!==owner)return;
      if(!session||session.user.id!==owner){stopLive();me.set(null);resetClientData();stage='auth';return;}
      ensureLive();flushClientEvents();flushCatalog();
      if(needsClientCatchup()){
        if(clientTransportHealthy()){const version=clientGapVersion();await recoverClientChanges();clientCaughtUp(version);}
        else if(Date.now()-lastPriceCheck>=60000){await loadSections(['orders','messages','notifications']);lastPriceCheck=Date.now();}
        if(stage==='app'&&$me?.id===owner)dataError='';
      }else if(stage==='app'&&$me?.id===owner){dataError='';}
      if(Date.now()-lastStaticCheck>=300000){await Promise.all([loadSettingsOnly(),loadPricingOnly(),loadColors(false,{onlyUsed:true,strict:true})]);catalogChanged();lastStaticCheck=Date.now();}
      recoveryFailures=0;nextRecovery=Date.now()+15000;
    }catch(e){if(stage==='app'&&$me?.id===owner)dataError=errMsg(e);recoveryFailures++;nextRecovery=Date.now()+retryDelay(recoveryFailures);}
    finally{recovering=false;}
  }
  function resume(){if(!document.hidden){flushClientEvents();flushCatalog();recover();}}
  onMount(() => {
    boot();
    document.addEventListener('visibilitychange', resume);
    recoveryTimer = setInterval(recover, 60000);
    return () => { document.removeEventListener('visibilitychange', resume); clearInterval(recoveryTimer); stopLive(); };
  });
  async function logout() { if(booting)return;stopLive();try{const {error}=await sb.auth.signOut({scope:'local'});if(error)throw error;bootSession=null;me.set(null);resetClientData();location.hash='';stage='auth';}catch(e){authErr=errMsg(e);dataError=authErr;if(stage==='app')ensureLive();else stage='retry';} }
  $: unread = $notifs.filter(n => !n.read).length;
  $: unreadChat = $messages.filter(m => m.from_staff && !m.read_by_client).length;
  // Dernière version de l'application Android des clients (lien stable de la release). Inutile sur iPhone.
  const APK = 'https://github.com/charuadejsi-del/MY-dtf/releases/download/my-dtf-android-latest/My-DTF.apk';
  const showApk = typeof navigator === 'undefined' || !/iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  const NAV = [['home', 'control', _t('الرئيسية')], ['shop','orders',_t('المتجر')], ['new', 'plus', _t('طلبية جديدة')], ['archive', 'orders', _t('طلبياتي')], ['chat', 'chat', _t('الدردشة')], ['account', 'user', _t('حسابي')]];
  const bottomNav=NAV.filter(([id])=>id!=='new');
  $: liquidIndex=tabSlot(route,bottomNav.map(n=>n[0]));
</script>

<svelte:window on:hashchange={sync} on:focus={()=>recover()} on:mydtfclientconnected={()=>recover(true)} on:offline={clientOffline} on:online={resume} />

{#if stage === 'loading'}<div class="center"><div class="spinner"></div></div>
{:else if stage === 'retry'}<div class="center"><div class="card" style="max-width:420px;text-align:center"><h2>{_t`تعذّر تحميل الحساب`}</h2><p role="alert" class="muted">{authErr}</p><button class="btn block" on:click={()=>boot()}>{_t`إعادة الاتصال`}</button><button class="btn quiet block" on:click={logout}>{_t`العودة إلى تسجيل الدخول`}</button></div></div>
{:else if stage === 'auth'}{#if showApk}<a class="apk float" href={APK} download rel="noopener" aria-label={_t`حمّل تطبيق أندرويد`}><Icon name="download" size={18} /><span>{_t`حمّل التطبيق`}</span></a>{/if}{#if typeof location!=='undefined'&&location.hash.startsWith('#/product')}<p class="notice kept" role="status">{_t`تصميمك محفوظ. ادخل إلى حسابك أو أنشئ حساباً لإكمال الطلبية.`}</p>{/if}<Auth err={authErr} on:done={e=>boot(e.detail)} />
{:else if stage === 'setpw'}<SetPassword reason={pwReason} on:done={() => { pwDone = true; stage = 'loading'; boot(); }} on:logout={logout} />
{:else if stage === 'profile'}{#key profileSeed?.id}<CompleteProfile profile={profileSeed} on:done={() => { profileSeed = null; stage = 'loading'; boot(); }} on:logout={logout} />{/key}
{:else}
  <div class="shell liquid-web">
    <header class="top">
      <a href="#/" class="brand"><img src="/logo.png" alt="" width="34" height="34" /><b>{CONFIG.appName}</b></a>
      <nav class="desk">{#each NAV as [id, ic, t]}<a href="#/{id === 'home' ? '' : id}" class:on={route === id} aria-current={route===id?"page":undefined}><Icon name={ic} size={18} />{t}{#if id === 'chat' && unreadChat}<span class="badge">{unreadChat}</span>{/if}</a>{/each}</nav>
      {#if showApk}<a class="apk" href={APK} download rel="noopener" title={_t`حمّل تطبيق أندرويد`} aria-label={_t`حمّل تطبيق أندرويد`}><Icon name="download" size={18} /><span>{_t`حمّل التطبيق`}</span></a>{/if}
      <button class="refresh-display" type="button" aria-label={_t`تحديث البيانات`} title={_t`تحديث البيانات`} on:click={manualRefresh} disabled={manualRefreshing}>↻</button>
      <a class="bell" href="#/notifications" aria-label={_t`الإشعارات`}><Icon name="inbox" size={22} />{#if unread}<span class="badge">{unread}</span>{/if}</a>
    </header>
    <main>{#if dataError}<p class="notice warn" role="status">{_t`${dataError} · البيانات المعروضة من آخر مزامنة ناجحة.`}</p>{/if}{#key route + "/" + param}<div class="liquid-page" class:liquid-forward={liquidDirection>0} class:liquid-back={liquidDirection<0}><svelte:component this={ROUTES[route] || Home} {param} on:logout={logout} /></div>{/key}</main>
    <nav class="bottom liquid-glass" class:liquid-nav-ready={liquidIndex>=0}><LiquidDock index={liquidIndex} count={bottomNav.length}/>{#each bottomNav as [id, ic, t]}<a href="#/{id === 'home' ? '' : id}" class="bl" class:on={route === id} aria-current={route===id?"page":undefined} class:fab={id === 'new'}><span class="ic"><Icon name={ic} size={id === 'new' ? 26 : 22} />{#if id === 'chat' && unreadChat}<span class="badge dot">{unreadChat}</span>{/if}</span><span>{t}</span></a>{/each}</nav>
  </div>
{/if}
{#if stage==='auth'||(stage==='app'&&!['new','order','chat','product'].includes(route))}{#key stage+route}<SupportWhatsApp withNav={stage==='app'}/>{/key}{/if}
{#if stage==='app'}<LiquidIsland /><LiquidAskHost />{/if}
<Toast />

<style>
  .eco-entry{display:block;padding:14px;margin-bottom:12px;border:1px solid #258779;border-radius:14px;background:#12302f;color:#9ff5d9;font-weight:bold}
  :global(.center) { min-height: 100vh; display: grid; place-items: center; padding: 20px; }
  .kept { position: fixed; z-index: 44; inset-inline: 12px; bottom: 12px; max-width: 460px; margin: 0 auto; text-align: center; }
  .shell { max-width: 1080px; margin: 0 auto; }
  .apk { flex: none; display: inline-flex; align-items: center; gap: 8px; min-height: 40px; padding: 0 16px; border-radius: 20px; background: #5CC98A; color: #04140B; font-weight: 700; font-size: 14px; white-space: nowrap; text-decoration: none; transition: filter .15s, transform .15s; }
  .apk:hover { filter: brightness(1.1); } .apk:active { transform: scale(.96); } .apk:focus-visible { outline: 2px solid #A8E2BF; outline-offset: 2px; }
  .apk.float { position: fixed; top: 12px; inset-inline-start: 12px; z-index: 45; box-shadow: 0 6px 18px #0008; }
  @media (max-width: 620px) { .top .apk { width: 36px; min-height: 36px; padding: 0; justify-content: center; } .top .apk span { display: none; } }
  .top { position: sticky; top: 0; z-index: 40; display: flex; align-items: center; gap: 16px; padding: 12px 18px; background: #0B120EE6; backdrop-filter: blur(10px); border-bottom: 1px solid var(--line); }
  .brand { display: flex; align-items: center; gap: 10px; color: var(--text); font-size: 17px; }
  .brand img { border-radius: 50%; filter: drop-shadow(0 3px 10px #2FA46333); }
  .desk { display: flex; gap: 4px; margin-inline-start: auto; }
  .desk a { display: flex; align-items: center; gap: 7px; padding: 8px 12px; border-radius: 10px; color: var(--muted); font-weight: 500; font-size: 14px; }
  .desk a.on { background: var(--accent-soft); color: var(--accent3); }
  .bell { position: relative; color: var(--text); padding: 6px; }
  .bell .badge { position: absolute; top: -2px; inset-inline-end: -4px; }
  .refresh-display { padding:6px; background:none; border:0; color:var(--text); font-size:24px; line-height:1; cursor:pointer; margin-inline-start:0; }
  .refresh-display:disabled { opacity:.5; }
  main { padding: 18px 18px 40px; }
  .bottom { display: none; }
  @media (max-width: 800px) {
    .desk { display: none; } .bell { margin-inline-start: auto; }
    main { padding: 14px 14px calc(84px + env(safe-area-inset-bottom)); }
    .bottom { display: flex; position: fixed; z-index: 80; left: 0; right: 0; bottom: 0; background: var(--bg2); border-top: 1px solid var(--line2); padding: 8px 4px calc(8px + env(safe-area-inset-bottom)); }
    .bl { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 2px; font-size: 11px; color: var(--muted); }
    .bl.on { color: var(--accent2); }
    .ic { position: relative; display: grid; place-items: center; width: 48px; height: 30px; border-radius: 15px; }
    .bl.on .ic { background: var(--accent-soft); }
    .bl.fab .ic { width: 52px; height: 52px; margin-top: -24px; border-radius: 50%; color: var(--accent-ink); background: linear-gradient(180deg, #6FD39A, #2B9A5C); box-shadow: 0 8px 22px #2B9A5C66; }
    .badge.dot { position: absolute; top: -4px; left: 4px; }
  }
</style>
