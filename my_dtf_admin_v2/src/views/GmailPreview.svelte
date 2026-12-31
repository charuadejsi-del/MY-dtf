<script>
  import {liquidConfirm} from '../lib/liquidAsk.js';
 import {onMount,onDestroy} from 'svelte';
 import {me} from '../lib/store.js';
 import {invokeAdmin} from '../lib/sb.js';
 import {beginGmail,takeGmailCallback,gmailWebEnabled} from '../lib/gmailPilot.js';
 import {gmailTick} from '../lib/operationSync.js';
 let busy=false,connected=false,error='',notice='',result=null,owner=null,closed=false,selected=null,confirmed=false,push=null,ready=false,pending=false;
 const invoke=body=>invokeAdmin(body,'dtf-gmail-preview');
 let auto=null,autoBusy=false;
 async function setAuto(enabled){autoBusy=true;try{const d=await invoke(enabled===undefined?{action:'auto'}:{action:'auto',enabled});if(!closed&&$me?.id===owner)auto=d;}catch(e){error=e.message;}finally{autoBusy=false;}}
 $: messages=result?.messages||[];
 $: history=result?.history||[];
 $: if(owner&&($me?.id!==owner||$me?.role!=='admin')){result=null;selected=null;connected=false;}
 // Messages are classified automatically on arrival (Gmail Push -> intake). This view only reads them.
 async function loadInbox(){
  if(closed||$me?.role!=='admin'||!gmailWebEnabled())return;
  if(busy){pending=true;return;}
  busy=true;error='';
  try{const data=await invoke({action:'inbox'});if(closed||$me?.id!==owner)return;connected=!!data.connected;result=data;push=data.push||null;}
  catch(e){if(!closed)error=e.message;}finally{busy=false;}
  if(pending&&!closed){pending=false;await loadInbox();}
 }
 async function connect(){if(busy||!owner)return;busy=true;error='';try{await beginGmail(owner,invoke);}catch(e){error=e.message;}finally{busy=false;}}
 // Live refresh when the intake stores a new message (admin-only section event).
 $: if(ready&&$gmailTick)void loadInbox();
 async function enablePush(){
  if(busy||!connected||$me?.id!==owner)return;
  busy=true;error='';notice='';
  try{const d=await invoke({action:'watch'});if(closed||$me?.id!==owner)return;connected=!!d.connected;push=d.push||null;notice=d.requiresConnection?'أعد ربط Gmail لتفعيل الإشعارات.':'تم طلب تفعيل إشعارات Gmail. تحقق من وصول أول إشعار.';}catch(e){error=e.message;}finally{busy=false;}
 }
 async function refreshStatus(){
  if(busy||$me?.id!==owner)return;
  busy=true;error='';
  try{const d=await invoke({action:'status'});if(closed||$me?.id!==owner)return;connected=!!d.connected;push=d.push||null;}catch(e){error=e.message;}finally{busy=false;}
 }
 async function approve(){
  if(busy||!selected||!confirmed||$me?.id!==owner)return;
  busy=true;error='';notice='';
  try{const data=await invoke({action:'sync',onboard:{id:selected.id,confirmed:true}});if(closed||$me?.id!==owner)return;
   if(data.requiresConnection){connected=false;error='أعد ربط Gmail ثم اختر الرسالة من جديد.';return;}
   notice=data.onboarded?(data.duplicate?'تم إرسال الرسالة سابقاً.':data.newClient?'تم إنشاء الحساب وإرسال رابط التفعيل.':'تم إرسال التوجيه للزبون المسجل.'):'الملف يحتاج مراجعة، لم تتم إعادة الإرسال.';
   selected=null;confirmed=false;
  }catch(e){if(!closed)error=e.message;}finally{busy=false;}
  if(!selected&&!closed)await loadInbox();
 }
 const RESEND_LOCK=24*3600000;
 const resendWait=h=>{const t=Date.parse(h.lastSentAt);return Number.isFinite(t)?Math.max(0,t+RESEND_LOCK-Date.now()):0;};
 async function resend(h){
  if(busy||closed||$me?.id!==owner||!await liquidConfirm('إعادة إرسال رابط التفعيل الجديد (صالح 24 ساعة) إلى '+h.sender+'؟'))return;
  busy=true;error='';notice='';
  try{const d=await invoke({action:'resend',resend:{sender:h.sender,confirmed:true}});if(closed||$me?.id!==owner)return;
   notice=d.resent?'تم إرسال رابط تفعيل جديد صالح 24 ساعة.':d.activated?'هذا الزبون فعّل حسابه بالفعل.':'لم يتم الإرسال.';
  }catch(e){if(!closed)error=e.message;}finally{busy=false;}
  if(!closed)await loadInbox();
 }
 async function disconnect(){if(busy||!await liquidConfirm('قطع اتصال Gmail؟',{danger:true}))return;busy=true;try{const d=await invoke({action:'disconnect'});connected=false;result=null;selected=null;notice=d.revoked?'تم قطع الاتصال.':'تم حذف الاتصال محلياً. تحقق من أذونات Google.';}catch(e){error=e.message;}finally{busy=false;}}
 onMount(async()=>{if(!gmailWebEnabled()||$me?.role!=='admin')return;owner=$me.id;try{const req=takeGmailCallback(owner);if(req){busy=true;const d=await invoke(req);if(!closed){connected=!!d.connected;push=d.push||null;}busy=false;}}catch(e){error=e.message;busy=false;}if(!closed){await loadInbox();await setAuto();ready=true;}});
 onDestroy(()=>{closed=true;result=null;});
 const label=s=>({dtf:'DTF',uvdtf:'UV DTF',uvtpu:'UV TPU',autocollant:'Autocollant',sublimation:'Sublimation'})[s]||s;
 const status=s=>s==='sent'?'تم الإرسال':s==='processing'?'قيد المعالجة':s==='review'?'تحتاج مراجعة':'بانتظار قبول الطلب';
</script>
{#if gmailWebEnabled()&&$me?.role==='admin'}
<section class="onboarding" dir="rtl">
 <header><div><small>DEBIEB GRAPHIC · NEXUS SMART EMAIL</small><h1>مركز تسجيل الزبائن الذكي</h1><p>Gmail → حساب الزبون → تفعيل الحساب</p></div><button disabled={busy} on:click={()=>connected?loadInbox():connect()}>{busy?'جارٍ المعالجة…':connected?'تحديث القائمة':'ربط Gmail'}</button></header>
 <div class="notice"><b>{connected?'Gmail متصل':'Gmail غير متصل'}</b><p>تصل رسائل الطباعة تلقائياً بعد وصولها إلى Gmail: يُقرأ الموضوع والنص وأسماء الملفات (DTF، UV DTF، sublimation، autocollant، المقاسات، الكمية). لا يتم إنشاء أي طلبية أو تنزيل أي ملف. بعد قبول الطلبية يدوياً، وافق على إرسال رسالة التسجيل.</p>{#if connected}<button class="secondary" disabled={busy} on:click={disconnect}>قطع الاتصال</button>{/if}</div>
 <article class="push-panel"><div class="head"><div><small>GOOGLE CLOUD · EVENT DRIVEN</small><h2>الإشعارات المباشرة Gmail Push</h2></div><span>{push?.active?'مفعلة لدى Google':'غير مفعلة'}</span></div><p>آخر إشعار: {push?.lastEvent?new Date(push.lastEvent).toLocaleString('ar-DZ'):'لم يصل بعد'}</p>{#if push?.expiresAt}<small>انتهاء الاشتراك: {new Date(push.expiresAt).toLocaleString('ar-DZ')}</small>{/if}<p>استقبال وتصنيف تلقائي للرسائل؛ إرسال الدعوات يبقى يدوياً.</p><div class="actions"><button disabled={busy||!connected} on:click={enablePush}>{push?.active?'تجديد Gmail Push':'تفعيل Gmail Push'}</button><button class="secondary" disabled={busy} on:click={refreshStatus}>فحص الاتصال</button></div></article>
 {#if auto}<article class="push-panel"><div class="head"><h2>الإرسال التلقائي للزبائن الجدد</h2><span>{auto.enabled?'مفعّل':'متوقف'}</span></div><p>لكل مرسل جديد لطلبية طباعة وليس له حساب: يُفتح حساب وتُرسل له دعوة التفعيل تلقائياً. مرة واحدة لكل إيميل، وبحد أقصى {auto.dailyCap} في اليوم.</p><button disabled={autoBusy} on:click={()=>setAuto(!auto.enabled)}>{auto.enabled?'إيقاف الإرسال التلقائي':'تشغيل الإرسال التلقائي'}</button></article>{/if}
 {#if error}<p class="warn" role="alert">{error}</p>{/if}{#if notice}<p class="notice">{notice}</p>{/if}
 <div class="metrics"><div>الرسائل<strong>{messages.length}</strong></div><div>الدعوات المرسلة<strong>{history.filter(h=>h.state==='sent').length}</strong></div><div>حسابات جديدة<strong>{history.filter(h=>h.newClient).length}</strong></div><div>حسابات مفعلة<strong>{history.filter(h=>h.newClient&&h.activated).length}</strong></div></div>
 <h2>طلبات البريد</h2>
 {#if !messages.length}<p class="notice">لا توجد رسائل مرشحة حالياً.</p>{/if}
 {#each messages as m (m.id)}
 <article><div class="head"><b dir="auto">{m.from}</b><span>{status(m.state)}</span></div><small>{new Date(m.date).toLocaleString('ar-DZ')}</small><h3 dir="auto">{m.subject||'بدون عنوان'}</h3>{#if m.services?.length||m.width||m.quantity||m.files?.length}<p class="tags">{#each m.services||[] as s}<span>{label(s)}</span>{/each}{#if m.width&&m.height}<span dir="ltr">{m.width}×{m.height} cm</span>{/if}{#if m.quantity}<span>الكمية {m.quantity}</span>{/if}{#each m.files||[] as f}<span class="file" dir="ltr">{f}</span>{/each}</p>{/if}<details><summary>معاينة نص الرسالة</summary><p dir="auto" style="white-space:pre-wrap">{m.textPreview}</p></details>{#if m.state==='new'}<button disabled={busy} on:click={()=>{selected=m;confirmed=false;}}>قبول وإرسال رسالة التسجيل</button>{/if}</article>
 {/each}
 {#if selected}<article class="review"><h2>تأكيد إرسال رسالة التسجيل</h2><p dir="auto">{selected.from}</p><p>سيتم إنشاء حساب جديد عند الحاجة وإرسال رابط تفعيل شخصي، أو توجيه الزبون المسجل إلى الموقع. لن يتم إنشاء طلبية في البرنامج.</p><label><input type="checkbox" bind:checked={confirmed}/> أؤكد أنني قبلت طلب الطباعة يدوياً.</label><div class="actions"><button disabled={busy||!confirmed} on:click={approve}>تأكيد وإرسال</button><button class="secondary" disabled={busy} on:click={()=>{selected=null;confirmed=false;}}>إلغاء</button></div></article>{/if}
 <h2>سجل التسجيلات الأخيرة</h2>{#if !history.length}<p class="notice">لا توجد تسجيلات بعد.</p>{/if}
 {#each history as h}<article><div class="head"><b dir="ltr">{h.sender}</b><span>{status(h.state)}</span></div><small>{new Date(h.createdAt).toLocaleString('ar-DZ')} · {h.newClient?(h.activated?'حساب مفعل':'حساب جديد'):'زبون مسجل'}</small>{#if h.errorStage}<p class="warn">{h.errorStage}</p>{/if}{#if h.state==='sent'&&h.newClient&&!h.activated}<button disabled={busy||resendWait(h)>0} on:click={()=>resend(h)}>{resendWait(h)>0?'متاح بعد '+Math.ceil(resendWait(h)/3600000)+' ساعة (الرابط ما زال صالحاً)':'إعادة إرسال رابط التفعيل'}</button>{/if}</article>{/each}
</section>
{/if}
<style>
 .onboarding{max-width:980px;margin:auto;padding:16px;color:#e9f4ed;background:#101713;border-radius:18px;display:grid;gap:14px}
 header,.head,.actions{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
 header,article,.notice,.metrics>div{border:1px solid #284535;border-radius:14px;background:#17241c;padding:16px}
 h1,h2,h3,p{margin:0 0 8px}h1{font-size:24px}h2{font-size:19px}h3{font-size:17px}small{color:#a3c6b1}button{border:0;background:#168044;color:#fff;font-weight:700;padding:12px 16px;border-radius:10px;cursor:pointer}button:disabled{opacity:.5;cursor:default}.secondary{background:#304239}.metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.metrics strong{display:block;font-size:28px;color:#79df9c;margin-top:8px}.head b{overflow-wrap:anywhere}.head span{color:#83dda0}.warn{color:#ffc788;background:#38291c;padding:10px;border-radius:8px}.review{border-color:#168044}.review label{display:block;margin:12px 0}details{margin:10px 0}details p{overflow-wrap:anywhere}.actions{justify-content:flex-start}.tags{display:flex;flex-wrap:wrap;gap:6px}.tags span{background:#20372a;color:#9ee6b5;border-radius:999px;padding:3px 10px;font-size:13px}.tags .file{color:#d6e7dc;background:#2a3a31;overflow-wrap:anywhere}
 @media(min-width:760px){.metrics{grid-template-columns:repeat(4,minmax(0,1fr))}}
</style>
