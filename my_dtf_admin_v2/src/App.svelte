<script>
  import LiquidIsland from './components/LiquidIsland.svelte';
  import LiquidAskHost from './components/LiquidAskHost.svelte';
  import StopAlert from './components/StopAlert.svelte';
  import {purgeCancelledR2} from './lib/r2Cancelled.js';
  import {setFusionOwner} from './lib/liquidFusion.js';
  $: setFusionOwner(stage==='app' ? $me?.id : null);
  // Fichiers R2 des commandes annulées/refusées : supprimés dès que les commandes changent.
  $: if(stage==='app'&&['admin','manager','designer','printer'].includes($me?.role)){$liveTick;purgeCancelledR2();}
  import {routeDirection, tabSlot} from './lib/liquidMotion.js';
  import LiquidDock from './components/LiquidDock.svelte';
  import './lib/liquidMotion.css';
  let liquidDirection=0;
  import {isEditing} from './lib/smartInput.js';
  import PasswordMotion from './components/PasswordMotion.svelte';
  import {playPasswordMotion as animatePassword} from './lib/passwordMotionController.js';
  import {allowSessionWork,pauseSessionWork} from './lib/sessionWork.js';
  import { CONFIG } from './config.js';
  import { askNotify, notify } from './lib/notify.js';
  import { onMount, tick } from 'svelte';
  import {finishPasswordReveal} from './lib/passwordReveal.js';
  import { sb, rpc, viewRpc, q, errMsg, heal, retryRead, startupSession, startupRead } from './lib/sb.js';
  import { startCollectorRelay } from './lib/collector.js';
  import { claimStation, releaseStation, paired, stationValid, stationDesktop, initStation } from './lib/nexusStation.js';
  import StationSetup from './components/StationSetup.svelte';
  import SmartSwitch from './components/SmartSwitch.svelte';
  import {aiApp} from './lib/aiApp.js';
  import AiApp from './views/AiApp.svelte';
  const AI=aiApp();
  let adminLogin=false;
  let switchBusy=false;
  async function switchUser(release=false){if(switchBusy)return;if(fileRelayBusy()||slipsBusy())return toast('توجد عملية ملفات أو بون جارية — أكملها قبل التبديل',true);switchBusy=true;try{if(release&&paired())await releaseStation();await endSession();}catch(e){toast(errMsg(e),true)}finally{switchBusy=false}}
  function switchClicked(){if(!paired()&&!confirm('هذا الحاسوب يحتاج اعتماد المدير مرة واحدة. هل تريد الانتقال إلى شاشة التفعيل؟'))return;void switchUser();}
  async function switchLogin(e){stationInfo=e.detail.info;stage='loading';await boot(e.detail.session);}
  let stationInfo=null,stationError='',stationBusy=false;
  async function claimLocalStation(){if($me?.role!=='printer'||!paired()||stationBusy)return;stationBusy=true;stationError='';try{stationInfo=await claimStation();if(stationInfo){await loadBoard();toast('أُسندت إليك '+stationInfo.name);}}catch(e){stationError=errMsg(e)}finally{stationBusy=false}}
  import { configureSlips, slipsBusy, wakeSlips, setSlipsLive } from './lib/slips.js';
  import {desktopReads} from './lib/desktopReadPolicy.js';
  import {readDashboard,domains,setOperationalSession,setOperationalLive,invalidateOperational,queueOperational,operationalHealthy,flushOperational} from './lib/operationSync.js';
  import {orderAffectsProduction,createLiveEpoch,liveRetryDelay} from './lib/sectionBatch.js';
  import { startFileRelay, fileRelayBusy } from './lib/relay.js';
  import { me, settings, staff, shift, badges, liveTick, refreshSections, tv, toast, openModal, closeSheet, isMgr, board, loadBoard, loadServices, invalidateServices, applyLiveReading } from './lib/store.js';
  import { quiet } from './lib/quiet.js';
  import { ROLE, time, dur, minsSince } from './lib/fmt.js';
  import Toast from './components/Toast.svelte';
  import UpdateBar from './components/UpdateBar.svelte';
  import Overlays from './components/Overlays.svelte';
  import CancelPrompt from './components/CancelPrompt.svelte';
  import PinPad from './components/PinPad.svelte';
  import ClockOut from './views/ClockOut.svelte';
  import Attendance from './views/Attendance.svelte';
  import Control from './views/Control.svelte';
  import Machines from './views/Machines.svelte';
  import Designer from './views/Designer.svelte';
  import Printer from './views/Printer.svelte';
  import Icon from './components/Icon.svelte';
  import StationNav from './components/StationNav.svelte';
  import TopBar from './components/TopBar.svelte';
  import {stationTab,STATION_TABS} from './lib/stationNav.js';
  import Costs from './views/Costs.svelte';
  import OpenToggle from './components/OpenToggle.svelte';
  import ClientQuotes from './views/ClientQuotes.svelte';
  import Confirmations from './views/Confirmations.svelte';
  import Objects from './views/Objects.svelte';
  import Orders from './views/Orders.svelte';
  import Stock from './views/Stock.svelte';
  import Perf from './views/Perf.svelte';
  import Quality from './views/Quality.svelte';
  import Chronos from './views/Chronos.svelte';
  import Team from './views/Team.svelte';
  import Chat from './views/Chat.svelte';
  import Settings from './views/Settings.svelte';
  import {readMfaStatus,verifyAdminMfa} from './lib/adminMfa.js';
  import SecurityCenter from './views/SecurityCenter.svelte';
  import GmailPreview from './views/GmailPreview.svelte';
  import Assistant from './views/Assistant.svelte';
  import {gmailWebEnabled} from './lib/gmailPilot.js';
  import Account from './views/Account.svelte';
  import Counter from './views/Counter.svelte';
  import Press from './views/Press.svelte';
  import Couriers from './views/Couriers.svelte';
  import Yalidine from './views/Yalidine.svelte';
  import Suppliers from './views/Suppliers.svelte';
  import Clients from './views/Clients.svelte';
  import RewardsControl from './views/RewardsControl.svelte';
  import Invoices from './views/Invoices.svelte';
  import Box from './views/Box.svelte';
  import Bins from './views/Bins.svelte';
  import Palette from './components/Palette.svelte';
  import CompanySelector from './components/CompanySelector.svelte';
  import AuthenticWorkspace from './views/AuthenticWorkspace.svelte';
  import { canAccessMultiCompany, isMachinePc } from './lib/authentic.js';

  // Écrans : login | MFA | companySelect | authentic | pinSetup | pinConfirm | clockIn | app | bye
  let stage = 'loading';
  let loginErr = '';
  let email = '', password = '', busy = false;
  async function playPasswordMotion(form, kind) { if (!stationDesktop()) { try { await animatePassword(form,kind); } catch { /* presentation must never block authentication */ } } }
  let pinErr = '', firstPin = '';
  // AUTHENTIC n'existe pas sur un poste relié à PrintExp / PrinterManager, même pour un administrateur.
  let machinePc = stationDesktop();
  async function detectMachinePc() {
    if (!stationDesktop()) { machinePc = false; return; }
    let status = null, failed = false;
    try { status = await window.mydtfCollector.status(); if (!status) failed = true; } catch (_) { failed = true; }
    machinePc = isMachinePc(true, paired(), status, failed);
  }
  $: multiCompany = canAccessMultiCompany($me) && !machinePc;
  let pad;

  const NAV = [
    { id: 'dash', icon: 'control', t: 'مركز التحكّم', g: 'ws', roles: ['admin', 'manager'] },
    { id: 'quotes', icon: 'orders', t: 'عروض متجر الزبائن', g: 'ws', roles: ['admin', 'manager'] },
    { id: 'confirmations', icon: 'phone', t: 'بانتظار التأكيد', g: 'ws', roles: ['admin', 'manager'] },
    { id: 'objects', icon: 'shirt', t: 'طباعة المنتجات', g: 'ws', roles: ['admin', 'manager'] },
    { id: 'orders', icon: 'orders', t: 'الطلبيات', g: 'ws', roles: ['admin', 'manager'] },
    { id: 'work', icon: 'design', t: 'مكتب التصميم', g: 'ws', roles: ['designer'] },
    { id: 'work', icon: 'flow', t: 'محطة الطباعة', g: 'ws', roles: ['printer'] },
    { id: 'couriers', icon: 'truck', t: 'الموزّعون', g: 'ws', roles: ['admin', 'manager'] },
    { id: 'yalidine', icon: 'wallet', t: 'ياليدين', g: 'ws', roles: ['admin', 'manager'] },
    { id: 'press', icon: 'heat', t: 'الضغط', g: 'ws', roles: ['presser','admin','manager'] },
    { id: 'counter', icon: 'till', t: 'الكونتوار', g: 'ws', roles: ['counter', 'admin', 'manager'] },
    { id: 'bins', icon: 'stock', t: 'الصناديق', g: 'ws', roles: ['admin','manager','counter'] },
    { id: 'box', icon: 'inbox', t: 'صندوق الاستلام', g: 'ws', roles: ['admin', 'manager'] },
    { id: 'machines', icon: 'machines', t: 'آلات DTF', g: 'ws', roles: ['admin', 'manager', 'printer'] },
    { id: 'quality', icon: 'alert', t: 'الجودة', g: 'ws', roles: ['admin', 'manager'] },
    { id: 'rewards', icon: 'trophy', t: 'إدارة المكافآت', g: 'biz', roles: ['admin'] },
    { id: 'clients', icon: 'user', t: 'الزبائن', g: 'biz', roles: ['admin', 'manager'] },
    { id: 'invoices', icon: 'invoice', t: 'الفواتير', g: 'biz', roles: ['admin', 'manager'] },
    { id: 'suppliers', icon: 'truck', t: 'الموردون', g: 'biz', roles: ['admin', 'manager'] },
    { id: 'stock', icon: 'stock', t: 'المخزون', g: 'biz', roles: ['admin', 'manager', 'printer'] },
    { id: 'costs', icon: 'coins', t: 'التكاليف والأرباح', g: 'biz', roles: ['admin'] },
    { id: 'chat', icon: 'chat', t: 'الدردشة', g: 'biz', roles: ['admin', 'manager'] },
    { id: 'perf', icon: 'trophy', t: 'الأداء', g: 'team', roles: ['admin', 'manager'] },
    { id: 'chronos', icon: 'wallet', t: 'الحضور وأجور العمال', g: 'team', roles: ['admin'] },
    { id: 'attendance', icon: 'clock', t: 'الحضور بالبصمة', g: 'team', roles: ['manager'] },
    { id: 'team', icon: 'team', t: 'الفريق', g: 'team', roles: ['admin', 'manager'] },
    { id: 'assistant', icon: 'bolt', t: 'مساعد المدير', g: 'tools', roles: ['admin'], noDesktop: true },
    { id: 'gmail', icon: 'inbox', t: 'NEXUS SMART EMAIL', g: 'tools', roles: ['admin'], webOnly: true },
    { id: 'security', icon: 'alert', t: 'الأمن السيبراني', g: 'tools', roles: ['admin'] },
    { id: 'settings', icon: 'settings', t: 'الإعدادات', g: 'tools', roles: ['admin'] },
    { id: 'account', icon: 'user', t: 'حسابي', g: 'tools', roles: ['admin', 'manager', 'designer', 'printer', 'counter','presser'] },
  ];
  const GROUPS = [['ws', 'الورشة'], ['biz', 'التجارة'], ['team', 'الفريق'], ['tools', 'أدوات']];
  $: VIEWS = { dash: Control, orders: Orders, confirmations: Confirmations, objects: Objects, quotes: ClientQuotes, work: $me?.role === 'printer' ? Printer : Designer, machines: Machines, quality: Quality, costs: Costs, stock: Stock, perf: Perf, chronos: Chronos, attendance: Attendance, team: Team, chat: Chat, settings: Settings, security: SecurityCenter, gmail: GmailPreview, assistant: Assistant, account: Account, counter: Counter, press: Press, couriers: Couriers, yalidine: Yalidine, suppliers: Suppliers, clients: Clients, rewards: RewardsControl, invoices: Invoices, box: Box, bins: Bins };

  $: nav = $me ? NAV.filter(n => n.roles.includes($me.role) && (!n.webOnly || gmailWebEnabled()) && !(n.noDesktop && stationDesktop())) : [];
  // Site admin (navigateur) : barre en haut, sans menu latéral. Programme Windows et poste d'impression : menu latéral.
  $: webBar = !stationDesktop() && !!$me && $me.role !== 'printer';
  let barPages = [];
  $: mobileNav = nav.slice(0, 5);
  $: liquidIndex=tabSlot(view,mobileNav.map(n=>n.id),nav.slice(5).map(n=>n.id));
  $: liquidCount=Math.max(1,mobileNav.length+(nav.length>5?1:0));
  let view = '';
  function syncRoute() {
    const raw = location.hash.slice(1);
    const v = (raw === 'attendance' && $me?.role==='admin') || raw === 'payroll' || raw.startsWith('chronos/payroll') ? 'chronos' : raw;
    const next = nav.find(n => n.id === v) ? v : nav[0]?.id;
    if(next!==view)liquidDirection=routeDirection(view,next,nav.map(n=>n.id));
    view=next;
    closeSheet();
  }
  $: if (nav.length && !view) syncRoute();

  let mfaOwner=null,mfaFactors=[],mfaFactor='',mfaCode='',mfaError='',mfaBusy=false;
  let booting = false;
  async function boot(knownSession) {
    if (booting) return;
    booting = true;pauseSessionWork();
    try {
      const session = knownSession === undefined ? await startupSession() : knownSession;
      if (!session) { stage = 'login'; return; }
      const initial=await startupRead(()=>sb.rpc('dtf_fast_boot'));
      const p=initial.profile;
      if (!p || p.role === 'client' || !p.active) { await sb.auth.signOut(); loginErr = 'هذا الحساب ليس من فريق الورشة'; stage = 'login'; return; }
      if(knownSession===undefined&&p.role==='printer'&&paired()){await sb.auth.signOut({scope:'local'});stage='login';return;}
      // Pilot only: do not change older Windows or any employee/PIN path.
      if(p.role==='admin'&&!window.mydtfCollector){
        const status=await readMfaStatus(sb,p.id);
        if(status.required){
          mfaOwner=p.id;mfaFactors=status.factors;mfaFactor=status.factors[0]?.id||'';mfaCode='';mfaError='';stage='mfa';return;
        }
      }
      me.set(p);
      if(AI&&p.role!=='admin'){stage='aiDenied';return;}
      startCollectorRelay();
      if (['admin', 'manager', 'printer'].includes($me?.role)) startFileRelay();   // existing desktop relays unchanged
      // Independent, read-only startup data. Preserve the existing configuration/PIN checks.
      const {settings:cfg,staff:team,pin}=initial;
      settings.set(cfg);lastSettingsRead=Date.now();
      configureSlips($settings, m => toast(m, true));
      staff.set(team);
      void loadServices(true);
      if (p.role === 'admin') { await detectMachinePc(); if (machinePc || AI) return enter(); stage = 'companySelect'; return; }
      const st = pin;
      if (st.clocked_in) { shift.set({ since: st.since, end: st.work_end }); return enter(); }
      shift.set({ since: null, end: st.work_end });
      stage = st.has_pin ? 'clockIn' : 'pinSetup';
    } catch (e) { pauseSessionWork();me.set(null);shift.set(null);loginErr = errMsg(e);stage = 'login'; }
    finally { booting = false; if (!stationDesktop()) void tick().then(finishPasswordReveal); }
  }

  async function login(event) {
    const form=event?.currentTarget;
    if (busy || booting) return;
    busy = true; loginErr = '';
    try {
      const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw error;
      if (!data.session) throw Error('تعذّر استعادة الجلسة — أعد المحاولة');
      await playPasswordMotion(form,'success');
      stage = 'loading'; await boot(data.session);
    } catch (e) { loginErr = errMsg(e); stage = 'login'; if (e?.code === 'invalid_credentials') await playPasswordMotion(form,'reject'); }
    finally { busy = false; }
  }

  async function confirmAdminMfa(){
    if(mfaBusy||stage!=='mfa')return;
    mfaBusy=true;mfaError='';
    try{
      await verifyAdminMfa(sb,mfaOwner,mfaFactor,mfaCode);
      mfaCode='';mfaOwner=null;mfaFactors=[];stage='loading';await boot();
    }catch(e){mfaCode='';mfaError=errMsg(e);}
    finally{mfaBusy=false;}
  }
  async function cancelAdminMfa(){
    if(mfaBusy)return;
    mfaBusy=true;
    try{const {error}=await sb.auth.signOut({scope:'local'});if(error)throw error;mfaCode='';mfaOwner=null;mfaFactors=[];me.set(null);stage='login';}
    catch(e){mfaError=errMsg(e);}finally{mfaBusy=false;}
  }
  async function onPinSetup(e) { firstPin = e.detail; stage = 'pinConfirm'; pinErr = ''; }
  async function onPinConfirm(e) {
    if (e.detail !== firstPin) { stage = 'pinSetup'; pinErr = 'الرمزان غير متطابقين، أعد المحاولة'; return; }
    try { await rpc('dtf_pin_set', { p_new: e.detail }); toast('تم حفظ رمزك السري'); stage = 'clockIn'; pinErr = ''; }
    catch (err) { pad?.reset(errMsg(err)); }
  }
  let pinBusy=false;
  async function onClockIn(e) {
    if(pinBusy)return;pinBusy=true;
    try {
      const a = await rpc('dtf_clock_in', { p_pin: e.detail });
      shift.update(s => ({ ...s, since: a.clock_in }));
      toast('تم فتح صلاحية العمل؛ الوقت من جهاز البصمة فقط');
      enter();
    } catch (err) { pad?.reset(errMsg(err)); }finally{pinBusy=false;}
  }

  let channel, beat, pxBeat, recoveryBeat, recovering = false, lastRecovery = 0;
  let liveHealthy = false, liveStarted = 0,lastSettingsRead=0,lastBoardBeat=0;
  const liveEpoch=createLiveEpoch();let liveAttempts=0;
  let needsCatchup=true,catchupVersion=0,settingsDirty=false,lastFallback=0;const displayDirty=new Set();
  function markGap(){needsCatchup=true;catchupVersion++;}
  let settingsRequest=null,settingsRevision=0;
  function readSettings(force=false){
    const owner=$me;if(!owner?.id)return Promise.resolve();
    if(force)settingsRevision++;
    if(settingsRequest?.owner===owner)return settingsRequest.pending;
    if(!force&&Date.now()-lastSettingsRead<300000)return Promise.resolve();
    const pending=(async()=>{while(stage==='app'&&$me===owner){const revision=settingsRevision;const latest=await startupRead(()=>sb.from('dtf_settings').select('*').limit(1).maybeSingle());if(stage!=='app'||$me!==owner)return;if(revision!==settingsRevision)continue;settings.set(latest);configureSlips(latest,m=>toast(m,true));lastSettingsRead=Date.now();break;}})().finally(()=>{if(settingsRequest?.pending===pending)settingsRequest=null;});
    settingsRequest={owner,pending};return pending;
  }
  function refreshDisplay(key){invalidateServices(key);if(stage==='app'&&!document.hidden)void loadServices(true,[key]);else displayDirty.add(key);}
  function boardBeat(){if(stage!=='app'||quiet())return;const now=Date.now();if(now-lastBoardBeat<(liveHealthy?120000:30000))return;lastBoardBeat=now;void loadBoard(true);}
  function startLive() {
    const current=liveEpoch.begin($me);const guard=fn=>(...args)=>{if(stage==='app'&&current($me))return fn(...args);};
    liveAttempts++;
    if (channel) void sb.removeChannel(channel);
    setOperationalLive(false);setSlipsLive(false);markGap();
    liveHealthy = false; liveStarted = Date.now();
    const started=liveStarted;
    channel = sb.channel('admin-live-' + liveStarted)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'dtf_orders' }, guard(e => { wakeSlips(e);if (e.eventType === 'INSERT' && isMgr($me)) notify('طلبية جديدة رقم ' + e.new.code, (+e.new.billed_meters).toFixed(2) + ' م', 'o' + e.new.id); queueOperational('orders','counter','ready','confirmations',...(desktopReads()?['activity']:[]));bump('orders');if(orderAffectsProduction(e,$board))bump('production'); }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'dtf_rolls' }, guard(() => {if(desktopReads())queueOperational('stock','activity');else invalidateOperational('stock');bump('production');}))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'dtf_machines' }, guard(() => {if(stage==='app'&&!document.hidden&&!desktopReads())void loadBoard();refreshDisplay('machineMapping');wakeSlips();invalidateOperational('stock');bump('production');}))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'dtf_machine_live' }, guard(e => {if(stage!=='app')return;if(e.eventType==='DELETE')void loadBoard(true);else applyLiveReading(e.new);}))   // relevé PrintExp : seule la carte des machines
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'dtf_print_runs' }, guard(() => {if(desktopReads())queueOperational('stock','activity');else invalidateOperational('stock');bump('production');}))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'dtf_settings' }, guard(async () => { if(document.hidden){settingsDirty=true;return;}try { await readSettings(true); } catch (_) {settingsDirty=true;} if(!current($me)||stage!=='app')return; if(desktopReads()){queueOperational('stock','activity');bump('production');}else bump(); }))
      .on('postgres_changes', {event:'*',schema:'public',table:'dtf_services'},guard(()=>refreshDisplay('services')))
      .on('postgres_changes', {event:'*',schema:'public',table:'dtf_option_colors'},guard(()=>refreshDisplay('colors')))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'dtf_machine_events' }, guard(() => {if(desktopReads())queueOperational('activity');bump('production');}))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'dtf_messages' }, guard(e => { if (e.eventType==='INSERT'&&!e.new.from_staff && isMgr($me)) notify('رسالة جديدة من زبون', e.new.body?.slice(0, 120), 'm' + e.new.client_id); if(desktopReads())queueOperational('chat','activity');else invalidateOperational('chat');bump('chat'); }))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'dtf_notifications', filter: 'user_id=eq.' + $me.id }, guard(e => { if (e.new.user_id === $me?.id) { notify(e.new.title, e.new.body, 'n' + e.new.id); if (['طلب تسبيق من عامل','طلب مراجعة من عامل','عملية انضباط جديدة'].includes(e.new.title)) { toast(e.new.title); window.dispatchEvent(new CustomEvent('dtf-workforce-notice')); } if (String(e.new.title||'').startsWith('⛔')) window.dispatchEvent(new CustomEvent('dtf-stop-request')); } }))
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'dtf_section_events'},guard(e=>{queueOperational(e.new.section);if(e.new.section==='confirmations')bump('confirmations');}))
      .subscribe(guard(status => { if(liveStarted!==started)return;liveHealthy = status === 'SUBSCRIBED';if(liveHealthy)liveAttempts=0;else markGap();setOperationalLive(liveHealthy);setSlipsLive(liveHealthy); }));
  }
  async function recover() {
    if (stage !== 'app' || document.hidden || recovering || Date.now() - lastRecovery < 15000) return;
    recovering = true; lastRecovery = Date.now();
    const owner = $me?.id;
    try {
      if (!await heal()) { window.dispatchEvent(new Event('mydtfsessionlost')); return; }
      if($me?.role==='printer'&&paired()&&stationInfo&&!await stationValid()){await endSession();return;}
      if (stage !== 'app' || $me?.id !== owner) return;
      if(!liveHealthy&&Date.now()-liveStarted>liveRetryDelay(desktopReads(),liveAttempts))startLive();
      if(needsCatchup||!liveHealthy){
        const version=catchupVersion;
        if(!desktopReads()||liveHealthy||Date.now()-lastFallback>=60000){
          lastFallback=Date.now();
          // The initial sync already reads settings and display metadata.
          // After a gap force settings once; static lookups are invalidated only once on recovery.
          await readSettings(!desktopReads()||liveHealthy);
          if(desktopReads()&&liveHealthy){invalidateServices('services','colors','machineMapping');}
          invalidateOperational(...domains);
          await Promise.all([loadBoard(true),loadServices(desktopReads()),refreshBadges()]);
          if(stage==='app'&&$me?.id===owner){liveTick.update(n=>n+1);if(version===catchupVersion)needsCatchup=!liveHealthy;}
        }
      }else{
        if(settingsDirty){await readSettings(true);settingsDirty=false;}
        if(displayDirty.size){const keys=[...displayDirty];displayDirty.clear();await loadServices(true,keys);}
        if(desktopReads()&&Date.now()-lastSettingsRead>=300000){await readSettings();await loadServices(true);}
        flushOperational();scheduleBump();
      }
    } catch (_) { /* Keep the last successful data; recoveryBeat retries. */ }
    finally { recovering = false; }
  }
  $: if(stage==='app'){$liveTick;invalidateOperational('orders','confirmations','chat');}
  function enter() {
    stage = 'app';allowSessionWork($me);setOperationalSession($me);
    if($me?.role==='printer'&&!stationInfo)void claimLocalStation();
    syncRoute();
    refreshBadges();
    if(!AI)askNotify();
    startLive();
    clearInterval(recoveryBeat);
    recoveryBeat = setInterval(() => { if (!quiet()) recover(); }, 60000);
    clearInterval(beat);
    clearInterval(pxBeat);
    loadBoard();
    lastBoardBeat=Date.now();
    pxBeat = setInterval(boardBeat, 15000);
    let dayKey=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Algiers'}).format(new Date());
    beat = setInterval(() => { now = Date.now();const nextDay=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Algiers'}).format(new Date(now));if(nextDay!==dayKey){dayKey=nextDay;invalidateOperational('counter','ready','attendance');}if(!liveHealthy&&!desktopReads())refreshBadges(); }, 60000);
  }
  let bt,lastBump=0;
  const pendingSections = new Set();
  function bump(section = 'all') {
    if(stage!=='app')return;
    pendingSections.add(section);scheduleBump();
  }
  function scheduleBump(){
    if(stage!=='app'||document.hidden||bt||!pendingSections.size)return;
    bt = setTimeout(() => {
      bt = null;
      if(stage!=='app'||document.hidden)return;
      const sections=new Set(pendingSections);pendingSections.clear();
      lastBump = Date.now();
      refreshSections(sections);
      if (sections.has('all') || sections.has('production')) void loadBoard(true);
      if (sections.has('all')) void refreshBadges();
      else {
        if (sections.has('orders') || sections.has('confirmations')) void refreshBadges('orders');
        if (sections.has('chat')) void refreshBadges('chat');
      }
    }, Math.max(500, (quiet() ? 30000 : 4000) - (Date.now() - lastBump)));
  }

  const badgeReads = new Map();
  async function refreshBadges(scope = 'all') {
    if (stage !== 'app' || document.hidden || !$me?.id) return;
    const owner=$me.id;
    const role=$me.role;
    async function read(section, fetchValues) {
      const previous = badgeReads.get(section);
      if(previous?.owner===owner&&previous.pending){previous.trailing=true;return;}
      const request = { owner, pending: true, at: Date.now() };
      badgeReads.set(section, request);
      try {
        const values = await fetchValues();
        if (stage === 'app' && $me?.id === owner && $me?.role === role && badgeReads.get(section) === request) {
          badges.update(current => ({ ...current, ...values }));
        }
      } catch (_) { /* Keep the existing badge while a section is unavailable. */ }
      finally { request.pending = false;if(request.trailing&&stage==='app'&&$me?.id===owner&&badgeReads.get(section)===request)void refreshBadges(section==='chat'?'chat':'orders'); }
    }
    if (role === 'admin' || role === 'manager') {
      const reads = [];
      if (scope !== 'chat') reads.push(read('orders', async () => {
        const [countResult, confirmations, objects] = await Promise.all([
          sb.from('dtf_orders').select('id', { count: 'exact', head: true }).eq('status', 'new'),
          viewRpc('dtf_orders_to_confirm'),
          viewRpc('dtf_object_board').catch(() => []),
        ]);
        if (countResult.error) throw countResult.error;
        return { orders: countResult.count || 0, confirmations: confirmations.length, objects: objects.filter(o => o.state === 'waiting').length };
      }));
      if (scope !== 'orders') reads.push(read('chat', async () => {
        const conversations = await readDashboard('conversations',()=>q(desktopReads()?sb.from('dtf_conversations').select('*').order('last_at',{ascending:false}):sb.from('dtf_conversations').select('unread')));
        return { chat: conversations.reduce((total, row) => total + (+row.unread || 0), 0) };
      }));
      await Promise.all(reads);
    } else if (scope !== 'chat' && role === 'counter') {
      await read('counter', async () => ({ counter: (await rpc('dtf_counter_today')).waiting || 0 }));
    } else if (scope !== 'chat' && role === 'designer') {
      await read('work', async () => ({ work: (await rpc('dtf_work_orders')).filter(o => o.status === 'in_design').length }));
    }
  }

  // Rappel de pointage de sortie
  let now = Date.now();
  $: remind = (() => {
    if (!$shift?.since || !$shift?.end) return false;
    const [h, mn] = $shift.end.split(':').map(Number);
    const d = new Date(now); d.setHours(h, mn - 15, 0, 0);
    return now >= +d;
  })();
  function beforeUnload(e) { if ($shift?.since) { e.preventDefault(); e.returnValue = ''; } }

  function stopUserUpdates(){liveEpoch.stop();liveAttempts=0;liveHealthy=false;lastFallback=0;setSlipsLive(false);setOperationalSession(null);pauseSessionWork();clearInterval(beat);clearInterval(pxBeat);clearInterval(recoveryBeat);clearTimeout(bt);bt=null;pendingSections.clear();badgeReads.clear();badges.set({});if(channel){void sb.removeChannel(channel);channel=null;}}
  async function endSession(){const previous=stage;stage='switching';palOpen=false;bellOpen=false;stopUserUpdates();try{const {error}=await sb.auth.signOut({scope:'local'});if(error)throw error;shift.set(null);location.hash='';location.reload();}catch(e){stage=previous;if(previous==='app')enter();throw e;}}
  async function logout() {
    if(switchBusy)return;
    if(fileRelayBusy()||slipsBusy())return toast('أكمل عملية الملفات أو البون قبل الخروج',true);
    if ($shift?.since && !confirm('لم تسجّل خروجك من العمل بعد. هل تريد الخروج من الحساب دون تسجيل الخروج؟')) return;
    switchBusy=true;try{if($me?.role==='printer'&&paired()){try{await releaseStation()}catch(e){if(!confirm('تعذّر إنهاء إسناد الآلة: '+errMsg(e)+' — هل تريد الخروج؟'))return;}}await endSession();}catch(e){toast(errMsg(e),true)}finally{switchBusy=false;}
  }
  function bye(e) { stopUserUpdates();stage='bye';byeInfo=e.detail; }
  let byeInfo = null;
  let moreOpen = false;
  function selectCompany(company) {
    if(!multiCompany || stage!=='companySelect')return;
    if(company==='debieb'){enter();return;}
    if(company==='authentic'){stage='authentic';return;}
  }
  function openCompanySelector(){
    if(!multiCompany || !['app','authentic'].includes(stage))return;
    if(stage==='app'&&(fileRelayBusy()||slipsBusy()))return toast('أكمل عملية الملفات أو الطباعة قبل تغيير الشركة',true);
    if(stage==='app')stopUserUpdates();
    palOpen=false;bellOpen=false;moreOpen=false;
    location.hash='';stage='companySelect';
  }

  function recoverOperational(){if(document.hidden)return;if(stage==='app'){flushOperational();scheduleBump();}recover();}
  onMount(() => {
    (async()=>{try{await initStation();}catch(e){loginErr=errMsg(e);}startCollectorRelay();await boot();})();
    document.addEventListener('visibilitychange', recoverOperational);
    return () => {
      document.removeEventListener('visibilitychange', recoverOperational);
      liveEpoch.stop();setOperationalSession(null);clearInterval(recoveryBeat); clearInterval(beat); clearInterval(pxBeat);
      if (channel) void sb.removeChannel(channel);
    };
  });
  $: firstName = $me?.full_name?.split(' ')[0] || '';
  $: greeting = new Date().getHours() < 12 ? 'صباح الخير' : 'مساء الخير';
  // Coque « Ghania » : menu groupé repliable, recherche Ctrl+K, cloche, actualisation
  // Menu replié : choix mémorisé ; sans choix, replié automatiquement sur les fenêtres étroites (< 1280 px).
  let collapsed = false;
  try { const v = localStorage.getItem('mydtf.side'); collapsed = v === null ? innerWidth < 1280 : v === '1'; } catch (_) {}
  function toggleSide() { collapsed = !collapsed; try { localStorage.setItem('mydtf.side', collapsed ? '1' : '0'); } catch (_) {} }
  let palOpen = false, bellOpen = false, spin = false;
  $: total = Object.values($badges).reduce((s, v) => s + (+v || 0), 0);
  $: bellItems = [
    $badges.objects && { href: '#objects', icon: 'shirt', t: `${$badges.objects} طلبية منتجات تنتظر تأكيدك` },
    $badges.orders && { href: '#orders', icon: 'inbox', t: `${$badges.orders} طلبية جديدة تنتظر القبول` },
    $badges.chat && { href: '#chat', icon: 'chat', t: `${$badges.chat} رسالة من الزبائن لم تُقرأ` },
    $badges.work && { href: '#work', icon: 'orders', t: `${$badges.work} ملف في انتظارك` },
  ].filter(Boolean);
  function refresh() { const target={bins:['bins'],counter:['counter','treasury','bins','ready'],stock:['stock'],orders:['orders'],press:['ready'],quotes:['quotes_staff'],confirmations:['confirmations'],objects:['confirmations'],attendance:['attendance'],chat:['chat']}[view];if(target){invalidateOperational(...target);if(view==='orders')refreshSections(new Set(['orders']));if(view==='chat')void refreshBadges('chat');if(view==='confirmations')void refreshBadges('orders');return;}if(view==='settings'){void readSettings(true).catch(e=>toast(errMsg(e),true));void loadServices();return;}invalidateOperational(...domains);spin = true; liveTick.update(n => n + 1); refreshBadges(); void loadServices();void readSettings(true).catch(e=>toast(errMsg(e),true));setTimeout(() => (spin = false), 700); }
  $: today = new Date(now).toLocaleDateString('ar-DZ', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  function keys(e) {
    if(e.defaultPrevented||e.isComposing||isEditing(e.target)||document.querySelector('dialog[open]'))return;
    if (e.key === 'Escape') { if ($tv) tv.set(false); bellOpen = false; return; }
    if (stage !== 'app') return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); palOpen = !palOpen; return; }
    const list = webBar && barPages.length ? barPages : nav;
    if ((e.altKey || e.ctrlKey) && /^[1-9]$/.test(e.key) && list[+e.key - 1]) { e.preventDefault(); location.hash = list[+e.key - 1].id; }
  }
</script>

<svelte:window on:focus={recover} on:offline={()=>{markGap();liveHealthy=false;setOperationalLive(false);setSlipsLive(false)}} on:online={recoverOperational} on:mydtfresume={recover} on:mydtfsessionlost={() => { if (['app','authentic','companySelect'].includes(stage)) { loginErr = 'انتهت جلستك — أعد الدخول بحسابك'; stopUserUpdates();shift.set(null);me.set(null);stage = 'login'; } }} on:mydtfhealed={recover} on:hashchange={syncRoute} on:beforeunload={beforeUnload} on:keydown={keys} />

{#if stage === 'switching'}
  <div class="center"><div class="col" style="align-items:center"><div class="spinner"></div><p class="small muted">جارٍ إغلاق الجلسة بأمان…</p></div></div>
{:else if stage === 'loading'}
  <div class="center"><div class="col" style="align-items:center"><div class="spinner"></div><p class="small muted">جارٍ التحقق من الاتصال وتحميل الحساب…</p></div></div>

{:else if stage === 'login' && stationDesktop() && !adminLogin}
  {#if paired()}<SmartSwitch on:login={switchLogin} on:admin={()=>adminLogin=true}/>{:else}<StationSetup on:admin={()=>adminLogin=true}/>{/if}
{:else if stage === 'login'}
  <div class="center">
    <form class="card auth" on:submit|preventDefault={login}>
      <img src="/logo.png" alt="" width="76" height="76" />
      <h1>{AI?'debieb AI':CONFIG.appName}</h1>
      <p class="muted small">{AI?'مساعد المدير':'لوحة إدارة الورشة'}</p>
      <label for="em">البريد الإلكتروني</label>
      <input id="em" type="email" dir="ltr" autocomplete="username" required bind:value={email} />
      <label for="pw">كلمة السر</label>
      {#if stationDesktop()}
        <input id="pw" type="password" dir="ltr" autocomplete="current-password" required bind:value={password} />
      {:else}
        <PasswordMotion><input id="pw" type="password" dir="ltr" autocomplete="current-password" required bind:value={password} /></PasswordMotion>
      {/if}
      <p class="red small err">{loginErr}</p>
      <button class="btn lg block" disabled={busy}>{busy ? 'جارٍ الاتصال…' : 'دخول'}</button>
      {#if stationDesktop()}<button type="button" class="btn quiet block" on:click={()=>adminLogin=false}>العودة إلى SMART SWITCH</button>{/if}
    </form>
  </div>

{:else if stage === 'mfa'}
  <div class="center"><form class="card auth" on:submit|preventDefault={confirmAdminMfa}>
    <h2>التحقق بخطوتين</h2><p class="muted">أدخل الرمز المكوّن من ستة أرقام من تطبيق المصادقة.</p>
    {#if mfaFactors.length>1}<label for="mfa-factor">تطبيق المصادقة</label><select id="mfa-factor" bind:value={mfaFactor} disabled={mfaBusy}>{#each mfaFactors as factor,i}<option value={factor.id}>تطبيق {i+1}</option>{/each}</select>{/if}
    <label for="mfa-code">رمز التحقق</label><input id="mfa-code" dir="ltr" inputmode="numeric" autocomplete="one-time-code" maxlength="6" type="password" bind:value={mfaCode} disabled={mfaBusy}/>
    {#if mfaError}<p class="red small" role="alert">{mfaError}</p>{/if}
    <button class="btn block" disabled={mfaBusy||!/^[0-9]{6}$/.test(mfaCode)||!mfaFactor}>تأكيد</button>
    <button type="button" class="btn quiet block" disabled={mfaBusy} on:click={cancelAdminMfa}>العودة إلى تسجيل الدخول</button>
  </form></div>
{:else if stage === 'pinSetup'}
  <div class="center"><PinPad bind:this={pad} title="اختر رمزك السري" subtitle="من 4 إلى 6 أرقام، تستعمله كل يوم عند الدخول وعند الخروج" error={pinErr} initial={firstName[0]} on:submit={onPinSetup} /></div>
{:else if stage === 'pinConfirm'}
  <div class="center"><PinPad bind:this={pad} title="أعد كتابة الرمز للتأكيد" initial={firstName[0]} on:submit={onPinConfirm} /></div>
{:else if stage === 'clockIn'}
  <div class="center">
    <PinPad bind:this={pad} title="{greeting} {firstName}" subtitle="أدخل رمزك السري لفتح صلاحية العمل (الحضور من البصمة فقط)" initial={firstName[0]} disabled={pinBusy} on:submit={onClockIn}>
      <button class="btn quiet sm" style="margin-top:22px" on:click={logout}>الخروج من الحساب</button>
    </PinPad>
  </div>

{:else if stage === 'aiDenied'}
  <div class="center"><div class="card auth"><img src="/logo.png" alt="" width="76" height="76" /><h2>debieb AI للمدير فقط</h2><p class="muted" style="margin:8px 0 18px">هذا الحساب ليس حساب مدير.</p><button class="btn block" disabled={switchBusy} on:click={logout}>الدخول بحساب آخر</button></div></div>
{:else if stage === 'companySelect'}
  {#if multiCompany}
    <CompanySelector owner={$me.full_name} on:choose={(e)=>selectCompany(e.detail)} on:logout={logout}/>
  {:else}
    <div class="center"><div class="card auth"><p role="alert">Accès non autorisé</p><button class="btn block" on:click={logout}>Déconnexion</button></div></div>
  {/if}
{:else if stage === 'authentic'}
  {#if multiCompany}
    <AuthenticWorkspace owner={$me.full_name} on:switch={openCompanySelector} on:logout={logout}/>
  {:else}
    <div class="center"><div class="card auth"><p role="alert">Accès non autorisé</p><button class="btn block" on:click={logout}>Déconnexion</button></div></div>
  {/if}
{:else if stage === 'bye'}
  <div class="center"><div class="card auth">
    <h2>إلى اللقاء {firstName}</h2>
    <p class="muted" style="margin:8px 0 18px">تم إنهاء صلاحية الدخول. سجّل خروجك على جهاز ZKTeco.</p>
    <button class="btn block" disabled={switchBusy} on:click={()=>switchUser()}>دخول جديد</button>
  </div></div>

{:else if AI}
  <AiApp onLogout={logout}/>
{:else}
  <div class="shell" class:tv={$tv} class:liquid-web={!stationDesktop()} class:barred={webBar}>
    {#if webBar}
      {#if !$tv}<TopBar {nav} {view} {spin} companies={multiCompany} bind:tabs={barPages} on:search={() => (palOpen = true)} on:refresh={refresh} on:company={openCompanySelector} on:logout={logout} on:clockout={() => openModal(ClockOut, { onDone: bye })}/>{/if}
    {:else}<aside class="side" class:mini={collapsed}>
      <div class="brand"><img class="logo-img" src="/logo.png" alt="" width="42" height="42" /><div class="bt"><b>{CONFIG.appName}</b><div class="gold tiny">تسيير الورشة</div></div></div>
      {#if $me?.role==='printer'}<div class="station-nav"><StationNav {view} pages={nav.filter(n=>n.id!=='work')} mini={collapsed}/></div>{:else}
      <nav>
        {#each GROUPS as [g, gt]}
          {#if nav.some(n => n.g === g)}
            <div class="gl">{gt}</div>
            {#each nav.filter(n => n.g === g) as n}
              {@const k = nav.indexOf(n) + 1}
              <a href="#{n.id}" class="nl" class:on={view === n.id} aria-current={view===n.id?"page":undefined} title={n.t}>
                <span class="ni"><Icon name={n.icon} size={19} />{#if $badges[n.id] && collapsed}<span class="badge dot">{$badges[n.id]}</span>{/if}</span>
                <span class="grow lt">{n.t}</span>
                {#if $badges[n.id]}<span class="badge lt">{$badges[n.id]}</span>{:else if k < 10}<kbd class="lt kb">Alt+{k}</kbd>{/if}
              </a>
            {/each}
          {/if}
        {/each}
      </nav>
      {/if}
      <div class="side-foot">
        {#if $shift?.since}
          <div class="card shift lt"><div class="faint tiny">بصمة ZKTeco</div><div class="row between"><b class="gold">{time($shift.since)}</b><span class="faint tiny">{dur(minsSince($shift.since))}</span></div>
            <button class="btn danger sm block" style="margin-top:8px" on:click={() => openModal(ClockOut, { onDone: bye })}>إغلاق صلاحية العمل</button></div>
        {/if}
        <div class="ucard">
          <div class="avatar">{(firstName[0] || '?') + (($me.full_name.split(' ')[1] || '')[0] || '')}</div>
          <div class="grow lt"><b class="un">{$me.full_name}</b><div class="faint tiny">{ROLE[$me.role]}</div></div>
          <button class="ib lt" title="الخروج من الحساب" on:click={logout}><Icon name="logout" size={17} /></button>
          {#if $me.role === 'admin'}<a class="ib lt" href="#settings" title="الإعدادات"><Icon name="settings" size={17} /></a>{/if}
          <button class="ib" title={collapsed ? 'توسيع القائمة' : 'طيّ القائمة'} on:click={toggleSide}><Icon name={collapsed ? 'expand' : 'collapse'} size={17} /></button>
        </div>
      </div>
    </aside>{/if}

    <main>
      <header class="top">
        <div class="ttl grow">
          <span class="ti"><Icon name={nav.find(n => n.id === view)?.icon || 'control'} size={20} /></span>
          <div><h1>{$me?.role==='printer'&&view==='work'&&$stationTab!=='work'?STATION_TABS.find(t=>t[0]===$stationTab)?.[2]:nav.find(n => n.id === view)?.t || ''}</h1><div class="faint tiny">{greeting} {firstName} · {today}</div></div>
        </div>
        <button class="search" on:click={() => (palOpen = true)}><Icon name="search" size={17} /><span class="grow">ابحث، افتح طلبية…</span><kbd>Ctrl K</kbd></button>
        {#if multiCompany}<button class="btn quiet sm" type="button" title="Choisir l'entreprise" on:click={openCompanySelector}>⇄ debieb / AUTHENTIC</button>{/if}
        <OpenToggle compact={false} />
        <div class="bellw">
          <button class="ib big" title="التنبيهات" on:click={() => (bellOpen = !bellOpen)}><Icon name="bell" size={19} />{#if total}<span class="badge dot">{total}</span>{/if}</button>
          {#if bellOpen}
            <div class="drop card" on:click={() => (bellOpen = false)} role="presentation">
              <div class="section-title" style="margin-bottom:8px">التنبيهات</div>
              {#each bellItems as b}<a class="row ml" href={b.href}><Icon name={b.icon} size={18} /><span class="grow">{b.t}</span></a>
              {:else}<div class="empty small">لا يوجد شيء جديد</div>{/each}
            </div>
          {/if}
        </div>
        {#if $me?.role==='printer'&&stationDesktop()}<button class="btn quiet sm" disabled={switchBusy} on:click={switchClicked}>تبديل العامل</button>{/if}
        <button class="ib big" class:spin title="تحديث" on:click={refresh}><Icon name="refresh" size={18} /></button>
        {#if $shift?.since}<button class="btn danger sm mobile-only" on:click={() => openModal(ClockOut, { onDone: bye })}>إغلاق صلاحية العمل</button>{/if}
      </header>
      <UpdateBar />
      {#if $me?.role==='admin'&&stationDesktop()}<StationSetup admin={true} on:ready={()=>switchUser()}/>{/if}
      {#if $me?.role==='printer'&&stationDesktop()&&!paired()}<div class="notice warn row wrap"><span class="grow">محطة غير معتمدة — يجب على المدير ربط هذا الحاسوب مرة واحدة لتفعيل SMART SWITCH والإسناد التلقائي.</span><button class="btn sm" on:click={switchClicked}>تفعيل المحطة / تبديل العامل</button></div>{/if}
      {#if $me?.role==='printer'&&paired()}{#if stationError}<div class="notice row" style="margin-bottom:12px"><span class="grow">تعذّر إسناد الآلة: {stationError}</span><button class="btn quiet sm" disabled={stationBusy} on:click={claimLocalStation}>إعادة المحاولة</button></div>{:else if stationInfo&&view==='work'&&$stationTab==='settings'}<div class="notice small" style="margin-bottom:12px">الآلة المحلية: <b>{stationInfo.name}</b> · يمكنك إدارة آلات أخرى بالتزامن. <button class="btn quiet sm" disabled={switchBusy} on:click={()=>{if(confirm('تحرير مسؤوليتك عن هذه الآلة فقط؟ تستمر الطباعة دون عامل حتى الاستلام.'))switchUser(true)}}>تحرير هذه الآلة</button></div>{/if}{/if}
      {#if remind}
        <div class="notice row" style="margin-bottom:14px"><span class="grow">اقترب وقت نهاية العمل. لا تنسَ تسجيل خروجك بالرمز السري قبل المغادرة.</span>
          <button class="btn sm" on:click={() => openModal(ClockOut, { onDone: bye })}>إغلاق صلاحية العمل</button></div>
      {/if}
      {#key view}<div class={stationDesktop() ? "page-in" : "liquid-page"} class:liquid-forward={!stationDesktop()&&!$tv&&liquidDirection>0} class:liquid-back={!stationDesktop()&&!$tv&&liquidDirection<0}><svelte:component this={VIEWS[view]} /></div>{/key}
    </main>

    <nav class="bottom" class:liquid-glass={!stationDesktop()} class:liquid-nav-ready={!stationDesktop()&&liquidIndex>=0}>
      {#if !stationDesktop()}<LiquidDock index={liquidIndex} count={liquidCount} admin/>{/if}
      {#each mobileNav as n}
        <a href="#{n.id}" class="bl" class:on={view === n.id} aria-current={view===n.id?"page":undefined}>
          <span class="ic"><Icon name={n.icon} size={22} />{#if $badges[n.id]}<span class="badge dot">{$badges[n.id]}</span>{/if}</span>
          <span>{n.t}</span>
        </a>
      {/each}
      {#if nav.length > 5}
        <a href="#{nav[5].id}" class="bl" class:on={nav.slice(5).some(n => n.id === view)} on:click|preventDefault={() => (moreOpen = !moreOpen)}>
          <span class="ic"><Icon name="more" size={22} /></span><span>المزيد</span>
        </a>
      {/if}
    </nav>
    {#if moreOpen}
      <div class="more card" on:click={() => (moreOpen = false)} role="presentation">
        {#each nav.slice(5) as n}<a href="#{n.id}" class="row ml"><Icon name={n.icon} size={20} />{n.t}</a>{/each}
        <button class="row ml" on:click={logout}><Icon name="logout" size={20} />الخروج من الحساب</button>
      </div>
    {/if}
  </div>
{/if}

{#if palOpen}<Palette {nav} on:close={() => (palOpen = false)} />{/if}
{#if stage==='app' && $me?.role==='printer'}{#key $me.id}<CancelPrompt/>{/key}{/if}
<Overlays />
{#if stage==='app'&&!$tv}{#if !AI}<LiquidIsland />{/if}<LiquidAskHost />{/if}
{#if stage==='app'&&!$tv&&!AI}<StopAlert />{/if}
<Toast />


<style>
  .center { min-height: 100vh; display: grid; place-items: center; padding: 20px; }
  .auth { width: min(400px, 100%); padding: 28px; text-align: center; }
  .auth img { width: 76px; height: 76px; margin: 0 auto 12px; display: block; border-radius: 50%; filter: drop-shadow(0 8px 22px #2FA46340); }
  .auth form, .auth label, .auth input { text-align: right; }
  .err { min-height: 22px; margin: 8px 0; }
  .shell { display: flex; min-height: 100vh; }
  .side { width: 250px; flex-shrink: 0; position: sticky; top: 0; height: 100vh; display: flex; flex-direction: column; transition: width .3s var(--ease);
    background: linear-gradient(180deg, #0B130F, #0B120E); border-left: 1px solid var(--line); padding: 16px 12px; }
  .station-nav { flex: 1; overflow-y: auto; overflow-x: hidden; margin: 0 -4px; padding: 0 4px; }
  .side nav { flex: 1; overflow-y: auto; overflow-x: hidden; margin: 0 -4px; padding: 0 4px; }
  .brand { display: flex; align-items: center; gap: 10px; padding: 2px 6px 18px; }
  .logo-img { width: 42px; height: 42px; flex-shrink: 0; border-radius: 50%; filter: drop-shadow(0 4px 12px #2FA46333); }
  .logo { width: 40px; height: 40px; flex-shrink: 0; border-radius: 12px; display: grid; place-items: center; color: var(--accent-ink);
    background: linear-gradient(145deg, #7ED9A5, #27904F); box-shadow: 0 6px 18px #27904F40, 0 1px 0 #ffffff60 inset; }
  .brand b { font-size: 16px; }
  .gl { font-size: 11px; color: var(--faint); padding: 14px 12px 6px; font-weight: 600; }
  .nl { display: flex; align-items: center; gap: 12px; padding: 9px 12px; border-radius: 12px; color: var(--muted); margin-bottom: 2px; font-weight: 500; border: 1px solid transparent; transition: background .2s, color .2s, border-color .2s; }
  .nl:hover { background: var(--card); color: var(--text); }
  .nl.on { background: linear-gradient(270deg, #2FA46322, #2FA46308); color: var(--accent2); border-color: #2FA46366; font-weight: 700; box-shadow: 0 0 22px #2FA46312; }
  .ni { position: relative; display: grid; place-items: center; }
  .kb { opacity: 0; transition: opacity .2s; } .nl:hover .kb, .nl.on .kb { opacity: 1; }
  .shell.tv .side, .shell.tv .top, .shell.tv .bottom { display: none !important; }
  .shell.tv main { padding: 18px; }
  :global(.tv) { font-size: 16.5px; }
  .side-foot { margin-top: 10px; display: flex; flex-direction: column; gap: 8px; }
  .shift { padding: 12px; }
  .ucard { display: flex; align-items: center; gap: 8px; padding: 10px; border-radius: 14px; background: var(--card); border: 1px solid var(--line); }
  .un { display: block; font-size: 13.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ib { width: 32px; height: 32px; flex-shrink: 0; border-radius: 10px; display: grid; place-items: center; color: var(--muted); position: relative; transition: background .2s, color .2s; }
  .ib:hover { background: var(--card2); color: var(--text); }
  .ib.big { width: 40px; height: 40px; }
  .ib.spin :global(svg) { animation: spin .7s var(--ease); }
  .side.mini { width: 78px; }
  /* Fenêtre peu haute : menu plus serré pour éviter le défilement */
  @media (max-height: 820px) {
    .side { padding-top: 10px; padding-bottom: 10px; }
    .brand { padding-bottom: 8px; }
    .gl { padding: 8px 12px 3px; }
    .nl { padding: 7px 12px; margin-bottom: 1px; }
    .shift { display: none; }
  }
  @media (max-height: 680px) { .gl { display: none; } .nl { padding: 6px 12px; } }
  .side.mini .lt, .side.mini .bt, .side.mini .gl { display: none; }
  .side.mini .nl { justify-content: center; padding: 11px 0; }
  .side.mini .gl + .nl, .side.mini nav > .nl:first-child { margin-top: 10px; }
  .side.mini .brand { justify-content: center; padding-inline: 0; }
  .side.mini .ucard { flex-direction: column; padding: 8px 4px; }
  .badge.dot { position: absolute; top: -6px; left: -8px; font-size: 10px; min-width: 16px; line-height: 16px; padding: 0 4px; }
  main { flex: 1; min-width: 0; padding: 0 26px 40px; }
  .top { position: sticky; top: 0; z-index: 50; display: flex; align-items: center; gap: 10px; margin: 0 -26px 18px; padding: 14px 26px; flex-wrap: wrap;
    background: #0B120Ee0; backdrop-filter: blur(12px); border-bottom: 1px solid var(--line); }
  @media (min-width: 901px) and (pointer: fine), (min-width: 1101px) { .shell.barred { --bar-top: 92px; } .shell.barred:not(.tv) main { padding-top: 90px; } .shell.barred .top { display: none; } }
  .ttl { display: flex; align-items: center; gap: 12px; }
  .ti { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center; color: var(--accent2); background: var(--accent-soft); border: 1px solid var(--accent-line); flex-shrink: 0; }
  .top h1 { font-size: 21px; line-height: 1.2; }
  .search { display: flex; align-items: center; gap: 10px; width: 300px; padding: 9px 12px; border-radius: 12px; background: var(--card); border: 1px solid var(--line); color: var(--faint); font-size: 13.5px; text-align: right; transition: border-color .2s; }
  .search:hover { border-color: var(--accent-line); }
  .bellw { position: relative; }
  .drop { position: absolute; top: 46px; left: 0; width: 300px; z-index: 60; padding: 12px; animation: rise .25s var(--spring); }
  .avatar { width: 36px; height: 36px; border-radius: 11px; display: grid; place-items: center; font-weight: 700; font-size: 13px; flex-shrink: 0; color: #fff; background: linear-gradient(145deg, #A99BFF, #6D5DE8); }
  .bottom, .mobile-only { display: none; }
  .more { position: fixed; z-index: 90; bottom: calc(70px + env(safe-area-inset-bottom)); left: 12px; width: 220px; padding: 6px; }
  .ml { padding: 11px 12px; border-radius: 10px; color: var(--text); width: 100%; }
  .ml:hover { background: var(--card2); }
  @media (max-width: 900px), (pointer:coarse) and (max-width:1100px) {
    .side { display: none; }
    main { padding: 0 14px calc(86px + env(safe-area-inset-bottom)); }
    .top { margin: 0 -14px 14px; padding: 10px 14px; }
    .search { width: auto; flex: 0 0 auto; } .search span, .search kbd { display: none; }
    .ttl .ti { display: none; }
    .mobile-only { display: inline-flex; }
    .bottom { display: flex; position: fixed; z-index: 80; left: 0; right: 0; bottom: 0; background: var(--bg2); border-top: 1px solid var(--line);
      padding: 6px 4px calc(6px + env(safe-area-inset-bottom)); }
    .bl { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 2px; font-size: 11.5px; color: var(--muted); padding: 4px 0; }
    .bl.on { color: var(--accent2); }
    .ic { position: relative; display: grid; place-items: center; width: 52px; height: 30px; border-radius: 15px; }
    .bl.on .ic { background: var(--accent-soft); }
    .bl .badge.dot { top: -4px; left: 6px; }
  }
</style>
