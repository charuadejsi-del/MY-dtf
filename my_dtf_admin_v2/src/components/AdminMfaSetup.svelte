<script>
 import {onMount,onDestroy} from 'svelte';
 import QRCode from 'qrcode';
 import {sb,errMsg} from '../lib/sb.js';
 import {readMfaStatus,enrollAdminMfa,verifyAdminMfa,cancelPendingMfa} from '../lib/adminMfa.js';
 export let ownerId;
 let status=null,pending=null,qr='',code='',busy=false,error='',closed=false;
 async function refresh(){if(busy||closed)return;busy=true;error='';try{const s=await readMfaStatus(sb,ownerId);if(!closed)status=s;}catch(e){if(!closed)error=errMsg(e);}finally{busy=false;}}
 async function start(){
  if(busy||closed||pending||!status)return;busy=true;error='';
  try{
   const p=await enrollAdminMfa(sb,ownerId);
   if(closed){await cancelPendingMfa(sb,ownerId,p.id).catch(()=>{});return;}
   pending=p;qr=await QRCode.toDataURL(p.uri,{width:200,margin:2});
  }catch(e){if(!closed)error=errMsg(e);}finally{busy=false;}
 }
 async function confirm(){
  if(busy||!pending)return;busy=true;error='';
  try{const s=await verifyAdminMfa(sb,ownerId,pending.id,code,{enrollment:true});if(!closed){status=s;pending=null;qr='';code='';}}
  catch(e){if(!closed){error=errMsg(e);code='';}}finally{busy=false;}
 }
 async function cancel(){
  if(busy||!pending)return;busy=true;error='';
  try{await cancelPendingMfa(sb,ownerId,pending.id);pending=null;qr='';code='';}
  catch(e){error=errMsg(e);}finally{busy=false;}
 }
 onMount(()=>{void refresh();});
 onDestroy(()=>{closed=true;pending=null;qr='';code='';});
</script>
<div class="card" dir="rtl" style="margin-top:16px">
 <div class="section-title">التحقق بخطوتين — MFA</div>
 <p class="muted small">إعداد اختياري للمديرين. لا يُفرض بعد على جميع التطبيقات أو عمليات الخادم. احتفظ بجهاز مصادقة احتياطي موثوق قبل الاعتماد عليه.</p>
 {#if error}<p class="red small" role="alert">{error}</p>{/if}
 {#if status}<p>عوامل موثقة: <b>{status.factors.length}</b> · الجلسة: <b>{status.aal==='aal2'?'موثّقة بخطوتين':'كلمة مرور فقط'}</b></p>{/if}
 {#if pending}
  <p>امسح الرمز باستخدام تطبيق المصادقة. لا تشارك المفتاح ولا تحفظه في مكان عام.</p>
  {#if qr}<img src={qr} alt="رمز إعداد المصادقة" width="200" height="200"/>{/if}
  <p dir="ltr" style="overflow-wrap:anywhere">{pending.secret}</p>
  <label for="setup-mfa-code">رمز التحقق من التطبيق</label><input id="setup-mfa-code" dir="ltr" inputmode="numeric" autocomplete="one-time-code" type="password" maxlength="6" bind:value={code} disabled={busy}/>
  <button class="btn" disabled={busy||!/^[0-9]{6}$/.test(code)} on:click={confirm}>تأكيد التفعيل</button>
  <button class="btn quiet" disabled={busy} on:click={cancel}>إلغاء الإعداد</button>
 {:else}
  <button class="btn" disabled={busy||!status||status.required} on:click={start}>{status?.factors.length?'إضافة عامل احتياطي':'إعداد تطبيق المصادقة'}</button>
  <button class="btn quiet" disabled={busy} on:click={refresh}>تحديث الحالة</button>
 {/if}
</div>
