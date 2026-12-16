<script>
 import {onMount,onDestroy} from 'svelte';
 import {me} from '../lib/store.js';
 import {invokeAdmin} from '../lib/sb.js';
 import {beginGmail,takeGmailCallback,gmailWebEnabled} from '../lib/gmailPilot.js';
 import {estimateGmail} from '../lib/gmailEstimate.js';
 let busy=false,error='',result=null,closed=false,owner=null,selected=null,service='',length='',width='',height='',quantity='',confirmed=false,deliveryMode='pickup',recipient='',phone='',wilayaCode='',commune='',address='',filter='all',search='',lengthManual=false,connected=false,poll=null,lastScan=0;
 $: messages=result?.messages||[];
 $: importedCount=messages.filter(m=>m.importStatus==='committed').length;
 $: attentionCount=messages.filter(m=>m.importStatus==='failed'||m.importStatus==='processing'||!m.importable).length;
 $: visible=messages.filter(m=>(filter==='all'||(filter==='committed'?m.importStatus==='committed':filter==='attention'?m.importStatus==='failed'||m.importStatus==='processing'||!m.importable:m.importStatus==='new'&&m.importable))&&(!search.trim()||[m.from,m.subject,m.code?'MD'+m.code:'',m.textPreview].join(' ').toLowerCase().includes(search.trim().toLowerCase())));
 $: estimate=selected?estimateGmail(width,height,quantity,result?.settings):null;
 $: if(selected&&!lengthManual)length=estimate?.length??selected.suggestion?.length??'';
 $: communes=(result?.shipping?.communes||[]).filter(c=>String(c.wilaya_code)===String(wilayaCode));
 $: chosen=communes.find(c=>c.name===commune);
 $: rate=(result?.shipping?.rates||[]).find(r=>String(r.wilaya_code)===String(wilayaCode));
 $: fee=deliveryMode==='home'?Number(chosen?.home??rate?.home):deliveryMode==='stopdesk'?Number(chosen?.desk??rate?.desk):0;
 $: deliveryOk=deliveryMode==='pickup'||(['home','stopdesk'].includes(deliveryMode)&&recipient.trim().length>=2&&/^0[567][0-9]{8}$/.test(phone)&&!!chosen&&fee>0&&(deliveryMode==='home'?!!address.trim():!!chosen.has_desk));
 const invoke=body=>invokeAdmin(body,'dtf-gmail-preview');
 $: if(owner&&($me?.id!==owner||$me?.role!=='admin'))result=null;
 async function refreshGmail(interactive=false){
  if(busy||closed||!gmailWebEnabled()||$me?.role!=='admin'||(!interactive&&selected))return;
  busy=true;if(interactive){error='';selected=null;}
  try{
   const data=await invoke({action:'sync'});
   if(closed||$me?.id!==owner)return;
   connected=!!data.connected;
   if(data.requiresConnection){result=null;if(interactive)await beginGmail($me.id,invoke);else error='Gmail : autorisation requise.';return;}
   result=data;lastScan=Date.now();error='';
  }catch(e){if(!closed)error=e.message;}finally{busy=false;}
 }
 async function connect(){await refreshGmail(true);}
 async function disconnect(){
  if(busy||!confirm('Déconnecter Gmail et supprimer son autorisation enregistrée ?'))return;
  busy=true;try{const data=await invoke({action:'disconnect'});if(closed)return;connected=false;result=null;selected=null;error=data.revoked?'':'Connexion locale supprimée. Révoquez aussi l’accès dans votre compte Google.';}catch(e){error=e.message;}finally{busy=false;}
 }
 function select(message){if(message.importStatus==='committed'||message.importStatus==='processing'||(message.importStatus==='failed'&&!message.retryable))return;lengthManual=false;selected=message;service=(result.services||[]).some(s=>s.id===message.suggestion?.service)?message.suggestion.service:'';width=message.suggestion?.width||'';height=message.suggestion?.height||'';quantity=message.suggestion?.quantity||'';length=message.suggestion?.length||'';const d=message.delivery||{};deliveryMode=d.requested?(d.mode||''):'pickup';recipient=d.name||(d.requested?'':((message.from||'').match(/^([^<>]+)\s*</)?.[1]||'').replace(/^\s*"|"\s*$/g,'').trim());phone=d.phone||'';wilayaCode=d.wilayaCode??'';commune=d.commune||'';address=d.address||'';confirmed=false;error='';requestAnimationFrame(()=>document.getElementById('gmail-review-panel')?.scrollIntoView({behavior:'smooth',block:'start'}));}
 async function importSelected(){
  if(busy||!selected||!confirmed||!deliveryOk||!service||!(Number(length)>0)||!(Number(width)>0)||!(Number(height)>0)||!(Number(quantity)>0))return;
  busy=true;error='';
  try{const data=await invoke({action:'sync',import:{id:selected.id,account:result.account,from:selected.from,service,length,width,height,quantity,confirmed,delivery:{mode:deliveryMode,name:recipient,phone,wilayaCode,commune,address}}});if(closed||$me?.id!==owner)return;if(data.requiresConnection){connected=false;error='Gmail : autorisation expirée. Reconnectez puis sélectionnez la commande.';return;}connected=!!data.connected;result=data;selected=null;}catch(e){error=e.message;}finally{busy=false;}
 }
 onMount(async()=>{
  if(!gmailWebEnabled()||$me?.role!=='admin')return;
  owner=$me.id;
  try{
   const request=takeGmailCallback(owner);
   if(request){busy=true;const data=await invoke(request);if(!closed&&$me?.id===owner&&$me?.role==='admin'){result=data;connected=!!data.connected;lastScan=Date.now();}}
   else await refreshGmail(false);
  }catch(e){if(!closed)error=e.message;}finally{busy=false;}
  if(!closed)poll=setInterval(()=>{if(connected&&!document.hidden&&!selected&&!result?.imported&&Date.now()-lastScan>=300000)void refreshGmail(false);},60000);
 });
 onDestroy(()=>{closed=true;result=null;if(poll)clearInterval(poll);});
</script>
{#if gmailWebEnabled()&&$me?.role==='admin'}
<section class="gmail-preview" dir="rtl">
 <header class="hero"><div><small>DEBIEB GRAPHIC · NEXUS SMART EMAIL</small><h1>مركز طلبات البريد</h1><p>قراءة الطلبات، حساب الأمتار ومتابعة الاستيراد في مكان واحد.</p></div><button class="btn scan" disabled={busy} on:click={connect}>{busy?'جارٍ البحث…':connected?'فحص Gmail الآن':'ربط Gmail مرة واحدة'}</button></header>
 <div class="notice-line"><span class="dot"></span><div><b>بحث مباشر في البريد الوارد</b><p>لا حاجة لنقل الرسائل إلى التصنيف. يتم حفظ التفويض على الخادم وتحديث البحث كل 5 دقائق أثناء فتح هذه الصفحة. آخر 7 أيام، حتى 20 رسالة مرشحة. استيراد ملف JPG أو PNG واحد حتى 10 MB بعد موافقة المسؤول.</p></div></div>
 {#if connected}<button class="reset" disabled={busy} on:click={disconnect}>قطع اتصال Gmail</button>{/if}
 {#if error}<p role="alert" class="notice warn">{error}</p>{/if}
 {#if result&&owner===$me?.id&&result.imported}
 <article><h3>تم تسجيل الطلبية {result.code?'MD'+result.code:''}</h3><p>بانتظار تأكيد الورشة. {result.duplicate?'تم منع التكرار.':''}</p><p>{result.invite==='sent'?'تم قبول رسالة تفعيل الحساب للإرسال.':result.invite==='failed'?'تعذر إرسال رابط التفعيل — يمكن استعادة كلمة السر من موقع الزبون.':result.invite==='unknown'?'تحقق من حالة دعوة الحساب.':'الحساب موجود — لم تتغير كلمة السر.'}</p></article>
 {:else if result&&owner===$me?.id}
 <div class="account"><span class="dot"></span><b>Gmail متصل</b><span dir="ltr">{result.account}</span></div>
 <div class="metrics"><div><small>الرسائل</small><strong>{messages.length}</strong></div><div><small>تم الاستيراد</small><strong>{importedCount}</strong></div><div><small>تحتاج متابعة</small><strong>{attentionCount}</strong></div></div>
 <div class="filters"><input aria-label="بحث" placeholder="بحث بالاسم أو رقم الطلبية…" bind:value={search}/><div class="tabs">{#each [{id:"all",name:"الكل"},{id:"new",name:"جديد"},{id:"committed",name:"مستوردة"},{id:"attention",name:"متابعة"}] as tab}<button class:active={filter===tab.id} on:click={()=>filter=tab.id}>{tab.name}</button>{/each}</div></div>
 {#if !visible.length}<article class="empty">لا توجد رسائل مطابقة.</article>{/if}
 {#each visible as message}
 <article class="mail-card">
 <div class="mail-head"><div class="avatar">{(message.from||'?').slice(0,1).toUpperCase()}</div><div class="mail-title"><h3 dir="auto">{message.from}</h3><small>{new Date(message.date).toLocaleString('ar-DZ')}</small></div><span class="status" class:done={message.importStatus==='committed'}>{message.importStatus==='committed'?(message.code?'MD'+message.code:'مستوردة'):message.importStatus==='failed'?'تحتاج مراجعة':message.importStatus==='processing'?'قيد الاستيراد':'جديدة'}</span></div>
 <h4 dir="auto">{message.subject||'بدون عنوان'}</h4>
 <div class="chips">{#if message.suggestion?.service}<span>{(result.services||[]).find(s=>s.id===message.suggestion.service)?.name||message.suggestion.service}</span>{:else}<span>الخدمة غير محددة</span>{/if}{#if message.suggestion?.width&&message.suggestion?.height}<span dir="ltr">{message.suggestion.width} × {message.suggestion.height} cm</span>{/if}{#if message.suggestion?.quantity}<span>{message.suggestion.quantity} قطعة</span>{/if}{#if message.delivery?.requested}<span>Yalidine · {message.delivery.commune||'الوجهة غير محددة'}</span>{/if}</div>
 {#each message.files as file}<div class="attachment"><span>▧</span><span dir="auto">{file.name}</span><small>{Math.round(file.size/1024)} KB</small></div>{/each}
 {#if message.textPreview}<details><summary>عرض نص الرسالة</summary><p dir="auto" style="white-space:pre-wrap">{message.textPreview}</p></details>{/if}
 {#if message.importStatus==='committed'}<p class="success-note">✓ تم تسجيل الطلبية — {message.inviteStatus==='sent'?'أُرسلت دعوة الحساب':'لا تتطلب دعوة جديدة'}.</p>
 {:else if message.importStatus==='failed'&&!message.retryable}<p class="notice warn">توقف الاستيراد سابقاً. يلزم التحقق قبل أي محاولة جديدة.</p>
 {:else if message.importStatus==='processing'}<p>الاستيراد قيد المعالجة.</p>
 {:else if message.importable}<button class="btn review" disabled={busy} on:click={()=>select(message)}>{message.retryable?'إعادة المحاولة':'مراجعة واستيراد'}</button>
 {:else}<p>معاينة فقط — أرفق ملف JPG أو PNG صالحاً إذا لم يظهر ملف قابل للاستيراد.</p>{/if}
 </article>
 {/each}
 {#if selected}
 <article class="review-panel" id="gmail-review-panel"><h3>تأكيد بيانات الطلبية</h3><p dir="auto">{selected.from} · {selected.subject}</p><p>الاقتراحات مستخرجة تلقائياً من عنوان الرسالة ونصها. المقاسات بدون وحدة تُفهم بالسنتيمتر؛ تحقق من المقاسات والكمية والمتر الطولي. يُقترح الطول من إعدادات الورشة ويمكن تعديله قبل الاستيراد. تحقق من طريقة الاستلام وعنوان التوصيل.</p>
 <label>الخدمة{#key selected.id}<select value={service} on:change={e=>{service=e.currentTarget.value;confirmed=false;}}><option value="" selected={service===""}>اختر الخدمة</option>{#each result.services||[] as s (s.id)}<option value={s.id} selected={service===s.id}>{s.name}</option>{/each}</select>{/key}</label>{#if !selected.suggestion?.service}<p class="notice warn">لم يحدد الزبون نوع الطباعة — اختر الخدمة قبل التأكيد.</p>{/if}
 <div class="estimate"><small>الطول المقترح حسب توزيع الرسومات</small><strong dir="ltr">{estimate?(estimate.length/100).toFixed(3)+" m":"—"}</strong>{#if estimate}<small>عرض الفيلم {estimate.width} cm · المسافة {estimate.gap} cm · {estimate.rotation?"الدوران متاح":"بدون دوران"}</small><button class="reset" on:click={()=>{lengthManual=false;length=estimate.length;}}>استخدام الحساب التلقائي</button>{:else}<small>أدخل بيانات صحيحة أو راجع الطول يدوياً.</small>{/if}</div>
 <label>الطول الإجمالي المطلوب (cm)<input type="number" min="0.01" step="any" bind:value={length} on:input={()=>lengthManual=true}/></label>
 <label>العرض (cm)<input type="number" min="0.01" step="any" bind:value={width}/></label>
 <label>الارتفاع (cm)<input type="number" min="0.01" step="any" bind:value={height}/></label>
 <label>الكمية<input type="number" min="1" step="1" bind:value={quantity}/></label>{#if !selected.suggestion?.quantity&&!(Number(quantity)>0)}<p class="notice warn">لم يحدد الزبون الكمية. أدخل الكمية المؤكدة لحساب الأمتار.</p>{/if}
 <label>اسم الزبون<input maxlength="160" bind:value={recipient}/></label>{#if selected.delivery?.requested&&!selected.delivery?.name}<p class="notice warn">لم يتم تحديد اسم المستلم من نص الرسالة — تحقق من الاسم، لا تعتمد على اسم حساب Gmail.</p>{/if}
 <label>رقم الهاتف<input dir="ltr" type="tel" maxlength="10" bind:value={phone}/></label>
 <label>طريقة الاستلام<select bind:value={deliveryMode}><option value="">اختر طريقة التوصيل</option>{#if !selected.delivery?.requested}<option value="pickup">استلام من الورشة</option>{/if}<option value="home">Yalidine — المنزل</option><option value="stopdesk">Yalidine — المكتب</option></select></label>
 {#if deliveryMode!=="pickup"}
 <label>الولاية<select bind:value={wilayaCode} on:change={()=>commune=""}><option value="">اختر الولاية</option>{#each result.shipping?.rates||[] as r}<option value={r.wilaya_code}>{r.name}</option>{/each}</select></label>
 <label>البلدية<select bind:value={commune}><option value="">اختر البلدية</option>{#each communes as c}<option value={c.name}>{c.name}</option>{/each}</select></label>{#if selected.delivery?.communeHint&&!commune&&Number(wilayaCode)===16}<p class="notice warn">اقتراح: Alger Centre — تأكد من البلدية المطلوبة قبل الاستيراد.</p><button class="reset" on:click={()=>{commune=selected.delivery.communeHint;confirmed=false;}}>اختيار Alger Centre</button>{/if}
 {#if deliveryMode==="home"}<label>عنوان التوصيل الكامل<input maxlength="500" bind:value={address}/></label>{/if}
 {#if deliveryMode==="stopdesk"&&chosen&&!chosen.has_desk}<p class="notice warn">لا يوجد مكتب Yalidine في هذه البلدية.</p>{/if}
 {#if chosen&&fee>0}<p>سعر التوصيل التقديري: {fee} DA — يدفع مباشرة لشركة التوصيل.</p>{/if}
 {/if}
 <label><input type="checkbox" bind:checked={confirmed}/> تحققت من هوية المرسل وبيانات الطلبية. أوافق على إنشاء طلبية حقيقية وحساب زبون جديد وإرسال الدعوة إن لزم.</label>
 <button class="btn" disabled={busy||!confirmed||!deliveryOk||!service||!(Number(length)>0)||!(Number(width)>0)||!(Number(height)>0)||!(Number(quantity)>0)} on:click={importSelected}>تأكيد الاستيراد</button></article>
 {/if}
 {/if}
</section>
{/if}
<style>
.gmail-preview{display:grid;gap:16px;max-width:1050px;margin:auto;padding:12px}.gmail-preview header{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.gmail-preview small{color:#71ce9f;font-weight:700;letter-spacing:1px}.gmail-preview h1{font-size:1.7rem;margin:.35rem 0}.gmail-preview article{border:1px solid #426352;border-radius:14px;padding:16px;overflow-wrap:anywhere}.gmail-preview article p{margin:.5rem 0}
 .hero{background:linear-gradient(125deg,#15382a,#101b16);border:1px solid #315b43;border-radius:20px;padding:20px}.hero p,.notice-line p{color:#a7bbb0;margin:5px 0;font-size:.85rem}.scan{min-width:130px}.notice-line{display:flex;gap:12px;align-items:flex-start;border:1px solid #2e4839;padding:14px;border-radius:12px}.dot{display:inline-block;width:9px;height:9px;border-radius:50%;background:#72d99e;flex:none;margin-top:5px}.account{display:flex;align-items:center;gap:9px;flex-wrap:wrap;color:#a9c9b6;font-size:.85rem}.metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}.metrics>div{background:#15251c;border:1px solid #2e4839;border-radius:14px;padding:14px;display:grid;gap:7px}.metrics strong{font-size:1.6rem;color:#a5e8ba}.metrics small{font-size:.72rem;letter-spacing:0;color:#a8bcb0}.filters{display:grid;gap:10px}.filters input{width:100%}.tabs{display:flex;gap:6px;flex-wrap:wrap}.tabs button,.reset{background:transparent;color:inherit;border:1px solid #3b5848;border-radius:9px;padding:7px 12px;cursor:pointer}.tabs .active{background:#245c3b;border-color:#68c88c;color:#e7f9ec}.mail-card{background:#121d17;display:grid;gap:10px}.mail-head{display:flex;gap:10px;align-items:center}.avatar{background:#24543a;color:#a8e8b8;width:36px;height:36px;border-radius:12px;display:grid;place-items:center;font-weight:bold;flex:none}.mail-title{min-width:0;flex:1}.mail-title h3{font-size:.92rem;overflow-wrap:anywhere;margin:0}.mail-title small{font-size:.7rem;color:#97aaa0;letter-spacing:0}.status{font-size:.72rem;border:1px solid #486252;border-radius:20px;padding:5px 9px;flex:none}.status.done{color:#9ce9b3;border-color:#4d9e68}.mail-card h4{margin:0;font-size:.95rem}.chips{display:flex;gap:6px;flex-wrap:wrap}.chips span{border-radius:7px;padding:5px 8px;background:#20362a;color:#b4dec3;font-size:.8rem}.attachment{display:flex;gap:8px;align-items:center;background:#0d1711;padding:9px;border-radius:8px;font-size:.8rem;overflow-wrap:anywhere}.attachment span:nth-child(2){flex:1;min-width:0}.attachment small{font-size:.7rem;letter-spacing:0;color:#a8bcb0;white-space:nowrap}.mail-card details{font-size:.8rem;color:#afc3b6}.mail-card summary{cursor:pointer}.success-note{color:#9ce9b3}.review{justify-self:start}.review-panel{background:#16251d;display:grid;gap:12px}.review-panel label{display:grid;gap:5px}.review-panel input[type=checkbox]{width:auto;justify-self:start}.estimate{border:1px solid #4c8c65;background:#1b3826;border-radius:12px;padding:12px;display:grid;gap:7px}.estimate strong{font-size:1.6rem;color:#a4e6b6}.estimate small{letter-spacing:0}.reset{justify-self:start;font-size:.8rem}.empty{text-align:center;color:#9aafa3}
 @media(max-width:480px){.gmail-preview{padding:8px;gap:12px}.hero{padding:15px}.metrics>div{padding:9px}.mail-head{flex-wrap:wrap}.mail-title h3{font-size:.85rem}}
</style>
