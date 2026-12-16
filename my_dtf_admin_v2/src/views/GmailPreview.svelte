<script>
 import {onMount,onDestroy} from 'svelte';
 import {me} from '../lib/store.js';
 import {invokeAdmin} from '../lib/sb.js';
 import {beginGmail,takeGmailCallback,gmailWebEnabled} from '../lib/gmailPilot.js';
 let busy=false,error='',result=null,closed=false,owner=null;
 const invoke=body=>invokeAdmin(body,'dtf-gmail-preview');
 $: if(owner&&($me?.id!==owner||$me?.role!=='admin'))result=null;
 async function connect(){
  if(busy||!gmailWebEnabled()||$me?.role!=='admin')return;
  busy=true;error='';result=null;
  try{await beginGmail($me.id,invoke);}catch(e){error=e.message;busy=false;}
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
 <header><div><small>NEXUS SMART EMAIL · PILOT</small><h1>طلبات Gmail</h1><p>اختبار القراءة فقط — لا يتم إنشاء أي طلبية أو تنزيل أي ملف.</p></div><button class="btn" disabled={busy} on:click={connect}>{busy?'جارٍ الاتصال…':'ربط Gmail / اختبار القراءة'}</button></header>
 <article><h3>إعداد الاختبار</h3><p>في Gmail، أنشئ تصنيف <b dir="ltr">DEBIEB_COMMANDES</b> وضعه على رسائل الاختبار فقط. تُعرض حتى 10 رسائل من آخر 7 أيام تحتوي على ملفات PNG / JPG / PSD / AI.</p><p>لا تُقرأ الرسائل خارج التصنيف. لا تُحفظ رموز Google أو الرسائل في قاعدة البيانات.</p></article>
 {#if error}<p role="alert" class="notice warn">{error}</p>{/if}
 {#if result&&owner===$me?.id}
 <article><h3>تم الاتصال بنجاح</h3><p dir="ltr">{result.account}</p><p>{result.messages.length} رسالة مطابقة · معاينة فقط</p></article>
 {#each result.messages as message}
 <article><h3 dir="auto">{message.subject||'بدون عنوان'}</h3><p dir="auto">{message.from}</p><p>{new Date(message.date).toLocaleString('ar-DZ')}</p>{#each message.files as file}<p dir="ltr">{file.name} · {Math.round(file.size/1024)} KB</p>{/each}<p>بانتظار مراجعة المسؤول — لم تُنشأ طلبية</p></article>
 {/each}
 {/if}
</section>
{/if}
<style>
.gmail-preview{display:grid;gap:16px;max-width:1050px;margin:auto;padding:12px}.gmail-preview header{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.gmail-preview small{color:#71ce9f;font-weight:700;letter-spacing:1px}.gmail-preview h1{font-size:1.7rem;margin:.35rem 0}.gmail-preview article{border:1px solid #426352;border-radius:14px;padding:16px;overflow-wrap:anywhere}.gmail-preview article p{margin:.5rem 0}
</style>
