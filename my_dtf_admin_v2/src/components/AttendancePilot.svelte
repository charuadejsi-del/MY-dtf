<script>
 import {sb} from '../lib/sb.js';
 import {CONFIG} from '../config.js';
 let serial='',passphrase='',busy=false,info=null,error='';
 async function action(kind){
  if(busy)return;busy=true;error='';
  try{const {data}=await sb.auth.getSession();if(!data.session?.access_token)throw Error('Session required');
   const auth={token:data.session.access_token,key:CONFIG.supabaseAnonKey};
   info=kind==='start'?await window.mydtfAttendance.start(auth,serial.trim(),passphrase):await window.mydtfAttendance[kind](auth);
  }catch(e){error=e.message||'تعذر الاتصال';}finally{passphrase='';busy=false;}
 }
</script>
<section class="card" dir="rtl" style="margin-bottom:12px">
 <div class="row between"><h3>NEXUS ATTENDANCE · ZKTeco</h3><span class="chip">تجريبي محلي</span></div>
 <p>استقبال سجلات الحضور فقط عبر الاتصال المحلي. لا يؤثر على الأجور أو نظام الطباعة.</p>
 <label>الرقم التسلسلي للجهاز <input dir="ltr" bind:value={serial} placeholder="SN" maxlength="32"/></label>
 <label>كلمة مرور شهادة الخادم <input type="password" bind:value={passphrase} autocomplete="off" maxlength="256"/></label>
 <div class="row"><button class="btn ok" disabled={busy||!passphrase||info?.listening||!/^[A-Za-z0-9]{6,32}$/.test(serial.trim())} on:click={()=>action('start')}>بدء الاختبار</button><button class="btn quiet" disabled={busy} on:click={()=>action('status')}>تحديث الحالة</button><button class="btn quiet" disabled={busy} on:click={()=>action('stop')}>إيقاف</button></div>
 {#if info}<p>الخادم: {info.listening?'يعمل':'متوقف'} · السجلات المشفرة: {info.total} · آخر اتصال: {info.lastContact||'—'} · آخر تسجيل: {info.lastAttendance||'—'} · TLS: {info.lastTls||'—'} · أخطاء TLS: {info.tlsFailures||0}</p>{/if}
 {#if error}<p class="red">{error}</p>{/if}
 <p class="faint">لا تُغيّر إعدادات HTTPS ولا تفتح أي منفذ على الإنترنت. لا تتم مزامنة السجلات مع الرواتب في هذه النسخة.</p>
</section>
