<script>
  import LiquidIsland from './components/LiquidIsland.svelte';
  import LiquidAskHost from './components/LiquidAskHost.svelte';
  import {setFusionOwner} from './lib/liquidFusion.js';
  $: setFusionOwner(stage==='app' ? $me?.id : null);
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
  import TopBar from './components/TopBar.svelte';
  import Auth from './views/Auth.svelte';
  import SupportWhatsApp from './components/SupportWhatsApp.svelte';
  import CompleteProfile from './views/CompleteProfile.svelte';
  import SetPassword from './views/SetPassword.svelte';
  let pwReason = 'temp';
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

  import {catalogChanged,quotesChanged,detailsChanged,flushCatalog} from './lib/catalogSync.js';
  import {deadline,retryDelay} from './lib/network.js';
  let pwDone = false;
  let stage = 'loading', authErr = '',booting=false,bootSession=null,recoveryFailures=0,nextRecovery=0,dataError='';
  let route = '', param = '';
  function sync() { const h = location.hash.replace(/^#\/?/, ''); const [next,detail]=[h.split('/')[0]||'home',h.split('/')[1]||'']; if(next!==route||detail!==param)liquidDirection=routeDirection(route?route+'/'+param:'',next+'/'+detail,NAV.map(n=>n[0])); [route,param]=[next,detail]; window.scrollTo(0,0); }
  const ROUTES = { shop:Shop, home: Home, rewards: Rewards, new: NewOrder, order: OrderDetail, chat: Chat, archive: Archive, account: Account, notifications: Notifications, box: Box };

  async function boot(knownSession=null) {
    if(booting)return;booting=true;stage='loading';authErr='';dataError='';
    try {
      const session=knownSession||await deadline(async()=>{const {data,error}=await sb.auth.getSession();if(error)throw error;return data.session;});
      if (!session) { bootSession=null;me.set(null);resetClientData();stage='auth';return; }
      bootSession=session;
      // A sign-in response already includes a verified user. Restored sessions get a server-side user check.
      const p=await myProfile(knownSession?.user);
      if (p && (p.role !== 'client'||p.active===false)) { await sb.auth.signOut({scope:'local'});bootSession=null;me.set(null);resetClientData();authErr=p.role!=='client'?STAFF_ONLY:'هذا الحساب غير مفعّل';stage='auth';return; }
      if (!p) { stage='profile';return; }
      if ((recoveryLink || recoveryMode) && !pwDone) { pwReason='recovery'; stage='setpw'; return; }
      if (p.must_change_password && !pwDone) { pwReason='temp'; stage='setpw'; return; }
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
  // Ordre des onglets : le suivi des commandes vient juste après l'accueil.
  const NAV = [['home', 'control', 'الرئيسية'], ['archive', 'orders', 'طلبياتي'], ['new', 'plus', 'طلبية جديدة'], ['shop','stock','المتجر'], ['chat', 'chat', 'الدردشة'], ['account', 'user', 'حسابي']];
  const bottomNav=NAV.filter(([id])=>id!=='new');
  $: liquidIndex=tabSlot(route,bottomNav.map(n=>n[0]));
</script>

<svelte:window on:hashchange={sync} on:focus={()=>recover()} on:mydtfclientconnected={()=>recover(true)} on:offline={clientOffline} on:online={resume} />

{#if stage === 'loading'}<div class="center"><div class="spinner"></div></div>
{:else if stage === 'retry'}<div class="center"><div class="card" style="max-width:420px;text-align:center"><h2>تعذّر تحميل الحساب</h2><p role="alert" class="muted">{authErr}</p><button class="btn block" on:click={()=>boot()}>إعادة الاتصال</button><button class="btn quiet block" on:click={logout}>العودة إلى تسجيل الدخول</button></div></div>
{:else if stage === 'auth'}<Auth err={authErr} on:done={e=>boot(e.detail)} />
{:else if stage === 'setpw'}<SetPassword reason={pwReason} on:done={() => { pwDone = true; stage = 'loading'; boot(); }} on:logout={logout} />
{:else if stage === 'profile'}<CompleteProfile on:done={() => { stage = 'loading'; boot(); }} on:logout={logout} />
{:else}
  <div class="shell liquid-web">
    <TopBar nav={NAV} {route} {unread} {unreadChat} refreshing={manualRefreshing} on:refresh={manualRefresh} />
    <main>{#if dataError}<p class="notice warn" role="status">{dataError} · البيانات المعروضة من آخر مزامنة ناجحة.</p>{/if}{#key route + "/" + param}<div class="liquid-page" class:liquid-forward={liquidDirection>0} class:liquid-back={liquidDirection<0}><svelte:component this={ROUTES[route] || Home} {param} on:logout={logout} /></div>{/key}</main>
    <nav class="bottom liquid-glass" class:liquid-nav-ready={liquidIndex>=0}><LiquidDock index={liquidIndex} count={bottomNav.length}/>{#each bottomNav as [id, ic, t]}<a href="#/{id === 'home' ? '' : id}" class="bl" class:on={route === id} aria-current={route===id?"page":undefined} class:fab={id === 'new'}><span class="ic"><Icon name={ic} size={id === 'new' ? 26 : 22} />{#if id === 'chat' && unreadChat}<span class="badge dot">{unreadChat}</span>{/if}</span><span>{t}</span></a>{/each}</nav>
  </div>
{/if}
{#if stage==='auth'||(stage==='app'&&!['new','order','chat'].includes(route))}{#key stage+route}<SupportWhatsApp withNav={stage==='app'}/>{/key}{/if}
{#if stage==='app'}<LiquidIsland /><LiquidAskHost />{/if}
<Toast />

<style>
  .eco-entry{display:block;padding:14px;margin-bottom:12px;border:1px solid #258779;border-radius:14px;background:#12302f;color:#9ff5d9;font-weight:bold}
  :global(.center) { min-height: 100vh; display: grid; place-items: center; padding: 20px; }
  .shell { max-width: 1180px; margin: 0 auto; }
  main { padding: 22px 18px 48px; }
  .bottom { display: none; }
  @media (max-width: 800px) {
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
