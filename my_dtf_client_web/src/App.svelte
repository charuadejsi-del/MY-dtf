<script>
  import { t as _t, lang } from './lib/i18n.js';
  import LiquidIsland from './components/LiquidIsland.svelte';
  import LiquidAskHost from './components/LiquidAskHost.svelte';
  import {setFusionOwner} from './lib/liquidFusion.js';
  $: setFusionOwner(stage==='app' ? $me?.id : null);
  $: setPresence(stage==='app' && !!$me?.id);
  import './liquid.css';
  import { view } from './lib/view.js';
  import { incoming, printing, lens } from './lib/shell.js';
  import { PIC, HERO, ROLL } from './lib/scene.js';
  import { loadDraftInfo } from './lib/draft.js';
  import { resetPics } from './lib/pics.js';
  import { num } from './lib/fmt.js';
  import Lens from './components/Lens.svelte';
  import Ic from './components/Ic.svelte';
  import Sheet from './components/Sheet.svelte';
  import { onMount, tick } from 'svelte';
  import {finishPasswordReveal} from './lib/passwordReveal.js';
  import { sb, errMsg, rpc } from './lib/sb.js';
  import { me, notifs, messages, orders } from './lib/store.js';
  import { myProfile, loadAll, loadColors, loadPricingOnly, loadSettingsOnly, loadSections, live, stopLive, ensureLive, needsClientCatchup, clientTransportHealthy, clientGapVersion, clientCaughtUp, clientOffline, flushClientEvents, primeClientCheckpoint, recoverClientChanges, STAFF_ONLY, resetClientData, profileChanged } from './lib/api.js';
  import Toast from './components/Toast.svelte';
  import Auth from './views/Auth.svelte';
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
  import Studio from './views/Studio.svelte';
  import Order from './views/Order.svelte';
  import Chat from './views/Chat.svelte';
  import Orders from './views/Orders.svelte';
  import Account from './views/Account.svelte';
  import Notifications from './views/Notifications.svelte';
  import Box from './views/Box.svelte';
  import Product from './views/Product.svelte';

  import {catalogChanged,quotesChanged,detailsChanged,flushCatalog} from './lib/catalogSync.js';
  import {deadline,retryDelay} from './lib/network.js';
  let pwDone = false;
  let stage = 'loading', authErr = '',booting=false,bootSession=null,recoveryFailures=0,nextRecovery=0,dataError='';
  let route = '', param = '', base = { route: 'home', param: '' };
  // Le compte et les notifications s'ouvrent par-dessus la page en cours.
  const OVER = ['account', 'notifications'];
  function sync() { const h = location.hash.replace(/^#\/?/, '').split('/'); [route, param] = [h[0] || 'home', h[1] || '']; if (!ROUTES[route]) route = 'home'; if (!OVER.includes(route)) base = { route, param };  }
  const ROUTES = { shop: Shop, home: Home, rewards: Rewards, new: Studio, order: Order, chat: Chat, archive: Orders, account: Account, notifications: Notifications, box: Box, product: Product };
  const FULL = ['home', 'new', 'order', 'archive', 'rewards', 'chat'];
  const leave = () => (location.hash = '#/' + (base.route === 'home' ? '' : base.route + (base.param ? '/' + base.param : '')));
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
      resetClientData();resetPics();me.set(p);profileChanged(p);void loadDraftInfo(p.id);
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
    const liveT = setInterval(() => { if (!document.hidden && follow?.status === 'printing') readLive(follow.id); }, 30000);
    return () => { document.removeEventListener('visibilitychange', resume); clearInterval(recoveryTimer); clearInterval(liveT); stopLive(); };
  });
  async function logout() { if(booting)return;stopLive();try{const {error}=await sb.auth.signOut({scope:'local'});if(error)throw error;bootSession=null;me.set(null);resetClientData();location.hash='';stage='auth';}catch(e){authErr=errMsg(e);dataError=authErr;if(stage==='app')ensureLive();else stage='retry';} }
  $: unread = $notifs.filter(n => !n.read).length;
  $: unreadChat = $messages.filter(m => m.from_staff && !m.read_by_client).length;
  const showApk = typeof navigator === 'undefined' || !/iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  const TABS = [['home', _t('اطبع'), 'print'], ['archive', lang === 'fr' ? 'Commandes' : _t('طلبياتي'), 'orders'], ['rewards', _t('المكافآت'), 'drop'], ['chat', _t('الورشة'), 'chat']];
  $: tab = ({ new: 'home', order: 'archive', box: 'archive', shop: 'home', product: 'home' })[base.route] || base.route;
  $: slot = Math.max(0, TABS.findIndex(t => t[0] === tab));
  // La commande à suivre : celle qui s'imprime, sinon celle qui attend le client, sinon la plus récente en cours.
  const RANK = { printing: 0, ready_pickup: 1, shipped: 2, printed: 3, ready_to_print: 4, in_design: 5, new: 6 };
  const SAY = { printing: _t('تُطبع'), ready_pickup: _t('جاهزة'), shipped: _t('في الطريق'), printed: _t('طُبعت'), ready_to_print: _t('تنتظر الطباعة'), in_design: _t('عند المصمم'), new: _t('وصلت') };
  $: follow = $orders.filter(o => o.status in RANK).sort((a, b) => RANK[a.status] - RANK[b.status] || (b.created_at > a.created_at ? 1 : -1))[0] || null;
  $: if (follow?.status === 'printing') readLive(follow.id); else printing.set(null);
  async function readLive(id) { try { const r = await rpc('dtf_client_order_insights', { p_order: id }), p = +r?.live?.progress; printing.set({ id, pct: Number.isFinite(p) && r?.live?.progress != null ? p : null }); } catch (_) {} }
  $: pctNow = $printing && follow && $printing.id === follow.id ? $printing.pct : null;
  let over = false, overT;
  const canDrop = e => stage === 'app' && ['home', 'new', 'archive', 'rewards', 'chat', 'order'].includes(base.route) && [...(e.dataTransfer?.types || [])].includes('Files');
  function dragOver(e) { if (!canDrop(e)) return; e.preventDefault(); over = true; clearTimeout(overT); overT = setTimeout(() => (over = false), 260); }
  function dropped(e) { if (!canDrop(e)) return; e.preventDefault(); over = false; const files = [...e.dataTransfer.files]; if (!files.length) return; incoming.set({ files, kind: null }); if (base.route !== 'new') location.hash = '#/new'; else if (OVER.includes(route)) leave(); }
</script>

<svelte:window on:hashchange={sync} on:focus={()=>recover()} on:mydtfclientconnected={()=>recover(true)} on:offline={clientOffline} on:online={resume} on:dragover={dragOver} on:drop={dropped} />

<div class="lq" class:lens-ok={lens && $view.wide}>
{#if lens && $view.wide}<Lens />{/if}
{#if stage === 'app'}
  {#if !['home', 'new'].includes(base.route)}<div class="haze" aria-hidden="true"><img src={$view.wide ? HERO.dtf : ROLL.dtf} alt="" /></div>{/if}
  {#key base.route + '/' + (base.route === 'order' ? base.param : '')}
    {#if FULL.includes(base.route)}<main class="full"><svelte:component this={ROUTES[base.route] || Home} param={base.param} on:logout={logout} /></main>
    {:else}<main class="pagein vs in"><svelte:component this={ROUTES[base.route] || Home} param={base.param} on:logout={logout} /></main>{/if}
  {/key}
  {#if $view.wide}
    <header>
      <a href="#/" class="g half b brand lCap"><img src="/logo.png" alt="" width="48" height="48" /><b dir="ltr">debieb Graphic</b></a>
      <div class="end">
        {#if follow}<a class="g half b lCap now" href={'#/order/' + follow.id}><svg viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="10" /><circle class="on" class:spin={follow.status !== 'ready_pickup' && pctNow == null} cx="13" cy="13" r="10" stroke-dasharray="{(follow.status === 'ready_pickup' ? 100 : pctNow ?? 28) * .628} 63" /></svg><span dir="ltr">MD {follow.code}</span><span>{SAY[follow.status]}{pctNow != null ? _t('، ') + num(Math.round(pctNow) + '%') : ''}</span></a>{/if}
        <button class="g b rnd lRnd" aria-label={unread ? _t`الإشعارات، ${unread} جديدة` : _t('الإشعارات')} aria-expanded={route === 'notifications'} on:click={() => (route === 'notifications' ? leave() : (location.hash = '#/notifications'))}><Ic n="bell" size={25} w={2} />{#if unread}<i></i>{/if}</button>
        <button class="g b rnd lRnd" aria-label={_t`حسابي`} on:click={() => (route === 'account' ? leave() : (location.hash = '#/account'))}>{($me?.full_name || 'C').trim()[0].toUpperCase()}</button>
      </div>
    </header>
    <nav class:fr={lang === 'fr'} aria-label={_t`التنقل`}><div class="g lTab"><span class="lensdrop" aria-hidden="true" style="inset-inline-start:{(6 + slot * 134) / 16}rem"></span>{#each TABS as [id, t, ic]}<a class="b" href={'#/' + (id === 'home' ? '' : id)} aria-current={tab === id ? 'page' : undefined}><Ic n={ic} size={21} w={2} />{lang === 'fr' && id === 'rewards' ? 'Cadeaux' : t}{#if id === 'chat' && unreadChat}<em>{unreadChat}</em>{/if}</a>{/each}</div></nav>
  {:else}
    {#if base.route === 'home'}<header class="tall"><button class="g half b rnd" aria-label={_t`حسابي`} on:click={() => (location.hash = '#/account')}>{($me?.full_name || 'C').trim()[0].toUpperCase()}</button>
      {#if follow}<a class="g half b now" href={'#/order/' + follow.id}><svg viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="10" /><circle class="on" class:spin={follow.status !== 'ready_pickup' && pctNow == null} cx="13" cy="13" r="10" stroke-dasharray="{(follow.status === 'ready_pickup' ? 100 : pctNow ?? 28) * .628} 63" /></svg><span dir="ltr">MD {follow.code}</span><span>{SAY[follow.status]}</span></a>{:else}<img class="lg" src="/logo.png" alt="debieb Graphic" />{/if}
      <button class="g half b rnd" aria-label={_t`الإشعارات`} on:click={() => (location.hash = '#/notifications')}><Ic n="bell" size={25} w={2} />{#if unread}<i></i>{/if}</button></header>{/if}
    {#if !['new', 'order', 'chat'].includes(base.route)}<nav class="tall" aria-label={_t`التنقل`}><div class="g dim"><span class="lensdrop" aria-hidden="true" style="inset-inline-start:calc({slot} * 25% + .25rem)"></span>{#each TABS as [id, t, ic]}<a class="b" href={'#/' + (id === 'home' ? '' : id)} aria-current={tab === id ? 'page' : undefined}><Ic n={ic} size={24} w={2} /><span>{lang === 'fr' && id === 'rewards' ? 'Cadeaux' : t}</span>{#if id === 'chat' && unreadChat}<em>{unreadChat}</em>{/if}</a>{/each}</div><a class="b go scan" href="#/box" aria-label={_t`امسح كود الاستلام`}><Ic n="scan" size={28} /></a></nav>{/if}
  {/if}
  {#if dataError}<p class="g dim off" role="status">{_t`${dataError} · البيانات المعروضة من آخر مزامنة ناجحة.`}</p>{/if}
  {#if route === 'account'}<Sheet label={_t`حسابي`} on:close={leave}><Account on:logout={logout} on:refresh={manualRefresh} busyRefresh={manualRefreshing} {showApk} /></Sheet>
  {:else if route === 'notifications'}<Sheet title={_t`الجديد`} on:close={leave}><Notifications /></Sheet>{/if}
  {#if over}<div class="over"><div><img src={PIC.photos} alt="" /><b>{_t`أفلتها هنا`}</b><span>{_t`نرتبها على الفيلم ونحسب السعر`}</span></div></div>{/if}
{:else}
  <div class="haze sharp" class:auth={stage === 'auth'} aria-hidden="true"><img src={$view.wide ? HERO.dtf : ROLL.dtf} alt="" /></div>
  {#if stage === 'loading'}<div class="mid"><img class="lg" src="/logo.png" alt="" /><div class="spinner"></div></div>
  {:else if stage === 'retry'}<div class="mid"><div class="card"><h2>{_t`تعذّر تحميل الحساب`}</h2><p role="alert" class="muted">{authErr}</p><button class="btn block" on:click={()=>boot()}>{_t`إعادة الاتصال`}</button><button class="btn quiet block" on:click={logout}>{_t`العودة إلى تسجيل الدخول`}</button></div></div>
  {:else if stage === 'auth'}<Auth err={authErr} kept={typeof location!=='undefined'&&location.hash.startsWith('#/product')} {showApk} on:done={e=>boot(e.detail)} />
  {:else if stage === 'setpw'}<div class="vs mid"><SetPassword reason={pwReason} on:done={() => { pwDone = true; stage = 'loading'; boot(); }} on:logout={logout} /></div>
  {:else if stage === 'profile'}<div class="vs mid">{#key profileSeed?.id}<CompleteProfile profile={profileSeed} on:done={() => { profileSeed = null; stage = 'loading'; boot(); }} on:logout={logout} />{/key}</div>{/if}
{/if}
</div>
{#if stage==='app'}<LiquidIsland /><LiquidAskHost />{/if}
<Toast />

<style>
  .full { position: absolute; inset: 0; overflow: clip; } .haze { position: absolute; inset: -3.75rem; } .haze img { width: 100%; height: 100%; object-fit: cover; filter: blur(46px) brightness(.4); } .haze.sharp { inset: 0; } .haze.sharp img { filter: brightness(.35) blur(14px); } .haze.auth img { filter: none; object-position: 50% 24%; } .haze.auth::after { content: ''; position: absolute; inset: 0; background: linear-gradient(to left, rgba(2,10,5,.94) 10%, rgba(2,10,5,.75) 36%, transparent 62%); } :global([data-view=tall]) .haze.auth::after { background: linear-gradient(rgba(4,16,10,.1) 8%, rgba(4,16,10,.86) 34%, #04100A 52%); }
  .mid { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; padding: 24px 16px; } .mid.vs { place-content: start center; } .mid .card { width: min(420px, 100%); text-align: center; display: grid; gap: 12px; } .lg { width: 6.5rem; height: 6.5rem; }
  header { position: absolute; z-index: 30; inset: 1.25rem 1.75rem auto; display: flex; align-items: center; justify-content: space-between; pointer-events: none; } header > :global(*) { pointer-events: auto; }
  .brand { display: flex; align-items: center; gap: .8125rem; width: 17rem; height: 4rem; padding: 0 .5rem; border-radius: 2rem; color: #fff; } .brand img { width: 3rem; height: 3rem; } .brand b { flex: 1; font-size: 1.25rem; text-align: center; }
  .end { display: flex; align-items: center; gap: .625rem; } .now { display: flex; align-items: center; justify-content: center; gap: .75rem; min-width: 17rem; height: 4rem; padding: 0 1.25rem; border-radius: 2rem; color: #fff; font-size: 1.125rem; font-weight: 600; white-space: nowrap; } .now svg { flex: none; width: 1.875rem; height: 1.875rem; fill: none; stroke: rgba(255,255,255,.22); stroke-width: 5; transform: rotate(-90deg); } .now .on { stroke: #5CF07C; stroke-linecap: round; transform-origin: 50% 50%; } .now .spin { animation: spin 1.6s linear infinite; }
  .rnd { position: relative; display: grid; place-items: center; width: 3.5rem; height: 3.5rem; border-radius: 1.75rem; font-size: 1.3125rem; font-weight: 700; } .rnd i { position: absolute; top: .625rem; inset-inline-end: .6875rem; width: .8125rem; height: .8125rem; border-radius: .4375rem; background: #FFC93C; }
  nav { position: absolute; z-index: 31; left: 50%; top: 1.25rem; width: 34.25rem; margin-left: -17.125rem; } nav > div { position: relative; display: grid; grid-template-columns: repeat(4, 1fr); height: 4rem; padding: 0 .375rem; border-radius: 2rem; } nav a { position: relative; display: flex; align-items: center; justify-content: center; gap: .625rem; color: #fff; font-size: 1.125rem; font-weight: 600; } nav a[aria-current] { color: #8CFFA6; } :global([dir=ltr]) nav:not(.tall) a { gap: .4375rem; font-size: 1rem; } nav em { flex: none; min-width: 1.375rem; height: 1.375rem; margin-inline-start: -.25rem; padding: 0 .375rem; border-radius: .6875rem; background: #FFC93C; color: #2B1D00; font: 700 .8125rem/1.375rem var(--font); text-align: center; }
  .lensdrop { position: absolute; top: .375rem; width: 8.375rem; height: 3.25rem; border-radius: 1.625rem; transition: inset-inline-start .65s cubic-bezier(.3,1.5,.4,1); }
  header.tall { inset: calc(.875rem + env(safe-area-inset-top)) 1rem auto; } header.tall .rnd { width: 3.25rem; height: 3.25rem; border-radius: 1.625rem; } header.tall .now { width: auto; height: 3.25rem; padding: 0 1.375rem; font-size: 1.0625rem; } header.tall .lg { width: 4rem; height: 4rem; }
  nav.fr a { gap: .4375rem; font-size: 1rem; }
  nav.tall { left: .875rem; right: .875rem; top: auto; bottom: calc(.875rem + env(safe-area-inset-bottom)); width: auto; max-width: 35rem; margin: 0 auto; display: flex; gap: .625rem; } nav.tall > div { flex: 1; height: 4.375rem; padding: 0 .25rem; border-radius: 2.1875rem; } nav.tall > div { grid-template-columns: repeat(4, minmax(0, 1fr)); min-width: 0; } nav.tall a:not(.scan) { flex-direction: column; gap: 0; font-size: .8125rem; } :global([dir=ltr]) nav.tall a:not(.scan) { gap: 0; font-size: .71875rem; } nav.tall .lensdrop { top: .3125rem; width: calc(25% - .125rem); height: 3.75rem; border-radius: 1.875rem; } nav.tall em { position: absolute; top: .25rem; inset-inline-end: .75rem; margin: 0; } .scan { flex: none; width: 4.375rem; height: 4.375rem; border-radius: 2.1875rem; }
  .off { position: absolute; z-index: 40; left: 50%; top: 6.125rem; transform: translateX(-50%); max-width: 92%; padding: .625rem 1.5rem; border-radius: 1.5rem; color: #FFD24D; font-size: .9375rem; }
  .over { position: absolute; inset: 0; z-index: 90; display: grid; place-items: center; text-align: center; background: rgba(2,24,10,.72); box-shadow: inset 0 0 0 .5rem #5CF07C, inset 0 0 10rem rgba(92,240,124,.55); pointer-events: none; } .over img { width: 17.5rem; animation: lFloat 2s ease-in-out infinite; } .over b { display: block; margin-top: .625rem; font-size: 3.75rem; font-weight: 800; line-height: 1.3; } .over span { font-size: 1.375rem; color: #D2E6D7; }
</style>
