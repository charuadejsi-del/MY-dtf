<script>
 import {onMount,onDestroy} from 'svelte';
 import {me} from '../lib/store.js';
 import {invokeAdmin} from '../lib/sb.js';
 import {beginGmail,takeGmailCallback,gmailWebEnabled} from '../lib/gmailPilot.js';
 let busy=false,error='',result=null,closed=false,owner=null,selected=null,service='',length='',width='',height='',quantity='',confirmed=false,deliveryMode='pickup',recipient='',phone='',wilayaCode='',commune='',address='';
 $: communes=(result?.shipping?.communes||[]).filter(c=>String(c.wilaya_code)===String(wilayaCode));
 $: chosen=communes.find(c=>c.name===commune);
 $: rate=(result?.shipping?.rates||[]).find(r=>String(r.wilaya_code)===String(wilayaCode));
 $: fee=deliveryMode==='home'?Number(chosen?.home??rate?.home):deliveryMode==='stopdesk'?Number(chosen?.desk??rate?.desk):0;
 $: deliveryOk=deliveryMode==='pickup'||(['home','stopdesk'].includes(deliveryMode)&&recipient.trim().length>=2&&/^0[567][0-9]{8}$/.test(phone)&&!!chosen&&fee>0&&(deliveryMode==='home'?!!address.trim():!!chosen.has_desk));
 const invoke=body=>invokeAdmin(body,'dtf-gmail-preview');
 $: if(owner&&($me?.id!==owner||$me?.role!=='admin'))result=null;
 async function connect(){
  if(busy||!gmailWebEnabled()||$me?.role!=='admin')return;
  busy=true;error='';result=null;
  try{await beginGmail($me.id,invoke);}catch(e){error=e.message;busy=false;}
 }
 function select(message){selected=message;service=message.suggestion?.service||'';width=message.suggestion?.width||'';height=message.suggestion?.height||'';quantity=message.suggestion?.quantity||'';length=message.suggestion?.length||'';const d=message.delivery||{};deliveryMode=d.requested?(d.mode||''):'pickup';recipient=d.name||'';phone=d.phone||'';wilayaCode=d.wilayaCode??'';commune=d.commune||'';address=d.address||'';confirmed=false;error='';}
 async function importSelected(){
  if(busy||!selected||!confirmed||!deliveryOk||!service||!(Number(length)>0)||!(Number(width)>0)||!(Number(height)>0)||!(Number(quantity)>0))return;
  busy=true;error='';
  try{await beginGmail($me.id,invoke,{id:selected.id,account:result.account,from:selected.from,service,length,width,height,quantity,confirmed,delivery:{mode:deliveryMode,name:recipient,phone,wilayaCode,commune,address}});}catch(e){error=e.message;busy=false;}
 }
 onMount(async()=>{
  if(!gmailWebEnabled()||$me?.role!=='admin')return;
  owner=$me.id;
  try{
   const request=takeGmailCallback(owner);if(!request)return;
   busy=true;const data=await invoke(request);
   if(!closed&&$me?.id===owner&&$me?.role==='admin')result=data;
  }catch(e){if(!closed)error=e.message;}finally{busy=false;}
 });
 onDestroy(()=>{closed=true;result=null;});
</script>
{#if gmailWebEnabled()&&$me?.role==='admin'}
<section class="gmail-preview" dir="rtl">
 <header><div><small>NEXUS SMART EMAIL · PILOT</small><h1>طلبات Gmail</h1><p>استيراد تجريبي — مراجعة المسؤول قبل تسجيل الطلبية.</p></div><button class="btn" disabled={busy} on:click={connect}>{busy?'جارٍ الاتصال…':'ربط Gmail / اختبار القراءة'}</button></header>
 <article><h3>إعداد الاختبار</h3><p>في Gmail، أنشئ تصنيف <b dir="ltr">DEBIEB_COMMANDES</b> وضعه على رسائل الاختبار فقط. تُعرض حتى 10 رسائل من آخر 7 أيام تحتوي على ملفات PNG / JPG / PSD / AI.</p><p>لا تُقرأ الرسائل خارج التصنيف. الاستيراد التجريبي لملف PNG أو JPG واحد حتى 10 MB؛ لا يُرسل الملف للطباعة تلقائياً. لا تُحفظ رموز Google.</p></article>
 {#if error}<p role="alert" class="notice warn">{error}</p>{/if}
 {#if result&&owner===$me?.id&&result.imported}
 <article><h3>تم تسجيل الطلبية {result.code?'MD'+result.code:''}</h3><p>بانتظار تأكيد الورشة. {result.duplicate?'تم منع التكرار.':''}</p><p>{result.invite==='sent'?'تم قبول رسالة تفعيل الحساب للإرسال.':result.invite==='failed'?'تعذر إرسال رابط التفعيل — يمكن استعادة كلمة السر من موقع الزبون.':result.invite==='unknown'?'تحقق من حالة دعوة الحساب.':'الحساب موجود — لم تتغير كلمة السر.'}</p></article>
 {:else if result&&owner===$me?.id}
 <article><h3>تم الاتصال بنجاح</h3><p dir="ltr">{result.account}</p><p>{result.messages.length} رسالة مطابقة · معاينة فقط</p></article>
 {#each result.messages as message}
 <article><h3 dir="auto">{message.subject||'بدون عنوان'}</h3><p dir="auto">{message.from}</p><p>{new Date(message.date).toLocaleString('ar-DZ')}</p>{#each message.files as file}<p dir="ltr">{file.name} · {Math.round(file.size/1024)} KB</p>{/each}{#if message.textPreview}<p dir="auto" style="white-space:pre-wrap">{message.textPreview}</p>{/if}{#if message.suggestion?.width&&message.suggestion?.height&&message.suggestion?.quantity}<p>المقاس المقترح: {message.suggestion.width} × {message.suggestion.height} cm · الكمية: {message.suggestion.quantity}</p>{/if}<p>بانتظار مراجعة المسؤول — لم تُنشأ طلبية</p>{#if message.importable}<button class="btn" disabled={busy} on:click={()=>select(message)}>استيراد هذه الطلبية</button>{:else}<p>معاينة فقط — الملف خارج حدود الاختبار.</p>{/if}</article>
 {/each}
 {#if selected}
 <article><h3>تأكيد بيانات الطلبية</h3><p dir="auto">{selected.from} · {selected.subject}</p><p>الاقتراحات مستخرجة تلقائياً من عنوان الرسالة ونصها. المقاسات بدون وحدة تُفهم بالسنتيمتر؛ تحقق من المقاسات والكمية والمتر الطولي. إذا لم يذكر الزبون الطول الإجمالي، أدخله بعد حساب توزيع الرسومات. تحقق من طريقة الاستلام وعنوان التوصيل.</p>
 <label>الخدمة<select bind:value={service}><option value="">اختر الخدمة</option>{#each result.services||[] as s}<option value={s.id}>{s.name}</option>{/each}</select></label>
 <label>الطول الإجمالي المطلوب (cm)<input type="number" min="0.01" step="any" bind:value={length}/></label>
 <label>العرض (cm)<input type="number" min="0.01" step="any" bind:value={width}/></label>
 <label>الارتفاع (cm)<input type="number" min="0.01" step="any" bind:value={height}/></label>
 <label>الكمية<input type="number" min="1" step="1" bind:value={quantity}/></label>
 <label>اسم الزبون<input maxlength="160" bind:value={recipient}/></label>
 <label>رقم الهاتف<input dir="ltr" type="tel" maxlength="10" bind:value={phone}/></label>
 <label>طريقة الاستلام<select bind:value={deliveryMode}><option value="">اختر طريقة التوصيل</option>{#if !selected.delivery?.requested}<option value="pickup">استلام من الورشة</option>{/if}<option value="home">Yalidine — المنزل</option><option value="stopdesk">Yalidine — المكتب</option></select></label>
 {#if deliveryMode!=="pickup"}
 <label>الولاية<select bind:value={wilayaCode} on:change={()=>commune=""}><option value="">اختر الولاية</option>{#each result.shipping?.rates||[] as r}<option value={r.wilaya_code}>{r.name}</option>{/each}</select></label>
 <label>البلدية<select bind:value={commune}><option value="">اختر البلدية</option>{#each communes as c}<option value={c.name}>{c.name}</option>{/each}</select></label>
 {#if deliveryMode==="home"}<label>عنوان التوصيل الكامل<input maxlength="500" bind:value={address}/></label>{/if}
 {#if deliveryMode==="stopdesk"&&chosen&&!chosen.has_desk}<p class="notice warn">لا يوجد مكتب Yalidine في هذه البلدية.</p>{/if}
 {#if fee>0}<p>سعر التوصيل التقديري: {fee} DA — يدفع مباشرة لشركة التوصيل.</p>{/if}
 {/if}
 <label><input type="checkbox" bind:checked={confirmed}/> تحققت من هوية المرسل وبيانات الطلبية. أوافق على إنشاء طلبية حقيقية وحساب زبون جديد وإرسال الدعوة إن لزم.</label>
 <button class="btn" disabled={busy||!confirmed||!deliveryOk||!service||!(Number(length)>0)||!(Number(width)>0)||!(Number(height)>0)||!(Number(quantity)>0)} on:click={importSelected}>تأكيد الاستيراد وإعادة ربط Gmail</button></article>
 {/if}
 {/if}
</section>
{/if}
<style>
.gmail-preview{display:grid;gap:16px;max-width:1050px;margin:auto;padding:12px}.gmail-preview header{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.gmail-preview small{color:#71ce9f;font-weight:700;letter-spacing:1px}.gmail-preview h1{font-size:1.7rem;margin:.35rem 0}.gmail-preview article{border:1px solid #426352;border-radius:14px;padding:16px;overflow-wrap:anywhere}.gmail-preview article p{margin:.5rem 0}
</style>
