<script>
 import {sb} from '../lib/sb.js';
 import {CONFIG} from '../config.js';
 let serial='',passphrase='',busy=false,info=null,error='',review=null,day=new Date(Date.now()+3600000).toISOString().slice(0,10);
 const labels={same_time_conflict:'سجلّان في نفس الوقت',rapid_punch:'تسجيلات متقاربة',unpaired_punch:'دخول أو خروج ناقص'};
 const localTime=iso=>new Date(Date.parse(iso)+3600000).toISOString().slice(11,19);
 async function action(kind){
  if(busy)return;busy=true;error='';
  try{const {data}=await sb.auth.getSession();if(!data.session?.access_token)throw Error('Session required');
   const auth={token:data.session.access_token,key:CONFIG.supabaseAnonKey};
   if(kind==='review'){review=null;review=await window.mydtfAttendance.review(auth,day);return;}
   review=null;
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
 {#if typeof window.mydtfAttendance.review==='function'}
 <div class="row" style="margin-top:12px"><label>تاريخ الحضور <input type="date" bind:value={day} on:change={()=>review=null}/></label><button class="btn quiet" disabled={busy||info?.listening||!day} on:click={()=>action('review')}>مراجعة التسجيلات</button></div>
 <p class="faint">يجب إيقاف الاستقبال مؤقتاً للمراجعة. الحساب تقديري ويتطلب اعتماد المدير. لا يُحفظ في الأجور.</p>
 {#if review!==null}
  {#each review as r}
   <div class="card" style="margin-top:8px">
    <b>رقم الموظف على الجهاز: <span dir="ltr">{r.pin}</span></b> · {r.count} تسجيل
    <p dir="ltr">{r.events.map(localTime).join(' · ')}</p>
    {#if r.issues.length}<p class="red">{r.issues.map(x=>labels[x]||x).join(' · ')}</p>
    {:else}<p>{r.minutes} دقيقة (تقديري) · {r.pairs.length} فترات</p>{/if}
    <p class="faint">يتطلب ربط الموظف ومراجعة المدير</p>
   </div>
  {:else}<p>لا توجد تسجيلات لهذا اليوم</p>{/each}
 {/if}
 {/if}
 {#if error}<p class="red">{error}</p>{/if}
 <p class="faint">لا تُغيّر إعدادات HTTPS ولا تفتح أي منفذ على الإنترنت. لا تتم مزامنة السجلات مع الرواتب في هذه النسخة.</p>
</section>
