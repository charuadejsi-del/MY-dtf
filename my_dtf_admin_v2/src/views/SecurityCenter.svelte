<script>
  import {onMount,onDestroy} from 'svelte';
  import {rpc,errMsg} from '../lib/sb.js';
  import {me} from '../lib/store.js';
  let data=null,busy=false,error='',closed=false;
  let owner=null;
  $: if(owner!==$me?.id||$me?.role!=='admin')data=null;
  async function load(){
    if(busy||closed||$me?.role!=='admin')return;
    owner=$me.id;busy=true;error='';data=null;
    try{
      const result=await rpc('dtf_security_overview');
      if(!closed&&$me?.id===owner&&$me?.role==='admin')data=result;
    }catch(e){if(!closed&&$me?.id===owner)error=errMsg(e);}
    finally{busy=false;}
  }
  onMount(()=>{void load();});
  onDestroy(()=>{closed=true;data=null;});
  const labels={permission_change:'تغيير الصلاحيات',password_request:'طلب استرجاع كلمة المرور'};
  const alerts={pin_limit:'تجاوز حد محاولات PIN',password_burst:'ارتفاع طلبات استرجاع كلمة المرور',permission_burst:'تغييرات صلاحيات متكررة'};
  const time=x=>x?new Date(x).toLocaleString('ar-DZ',{timeZone:'Africa/Algiers'}):'غير متاح';
  const devices={windows_app:'Windows',android:'Android',ios:'iOS',browser:'متصفح',unknown:'غير محدد'};
</script>
<div class="security-page" dir="rtl">
  <header><div><small>TITANIUM CYBER DEFENSE · V3</small><h1>الأمن السيبراني</h1><p>مركز مراقبة أمان الحسابات والصلاحيات</p></div><button class="btn quiet" disabled={busy} on:click={load}>{busy?'جارٍ القراءة…':'تحديث الآن'}</button></header>
  {#if error}<p class="notice warn" role="alert">{error}</p>{/if}
  {#if data&&$me?.id===owner&&$me?.role==='admin'}
    <p class="muted small">آخر قراءة: {time(data.at)} · تحديث يدوي فقط</p>
    <div class="metrics">
      {#each [{label:'حسابات المديرين المحمية بـ MFA',value:data.admins_mfa+' / '+data.admins,detail:'عوامل موثقة، وليس فرض MFA'},{label:'سجلات جلسات حديثة',value:data.recent_sessions,detail:'آخر 24 ساعة — ليست أجهزة متصلة الآن'},{label:'طلبات استرجاع كلمة المرور',value:data.password_requests,detail:'آخر 24 ساعة'},{label:'تغييرات الصلاحيات',value:data.permission_changes,detail:'آخر 24 ساعة'},{label:'حد محاولات PIN لمحطات العمل',value:data.pin_limited_scopes,detail:'نطاقات تجاوزت الحد — آخر 15 دقيقة'},{label:'سجل Auth',value:data.auth_audit_rows||'غير متاح',detail:'آخر 24 ساعة — غياب السجل لا يعني غياب الحوادث'}] as m}
        <article><p>{m.label}</p><strong>{m.value}</strong><small>{m.detail}</small></article>
      {/each}
    </div>
    <h2>محاولات المصادقة — سجلات الخادم</h2>
    {#if data.auth_token_metrics}
      {@const m=data.auth_token_metrics}
      {#if m.stale}<p class="notice warn">البيانات قديمة — آخر نافذة مسجلة ليست حالة مباشرة.</p>{/if}
      <p class="muted small">من {time(m.window_start)} إلى {time(m.window_end)} · آخر جمع: {time(m.collected_at)}</p>
      <div class="metrics">
        {#each [{label:'دخول ناجح بكلمة المرور',value:m.login_ok},{label:'طلبات دخول مرفوضة',value:m.login_failed},{label:'تجديد جلسة ناجح',value:m.refresh_ok},{label:'تجديد جلسة مرفوض',value:m.refresh_failed},{label:'طلبات رمز الدخول HTTP 429',value:m.rate_limited}] as x}
          <article><p>{x.label}</p><strong>{x.value}</strong><small>إجمالي الطلبات ضمن النافذة المسجلة</small></article>
        {/each}
      </div>
      <p class="muted small">مصدر مستقل: سجلات بوابة Auth. الرفض لا يثبت محاولة اختراق، ولا يساوي عدد أشخاص أو أجهزة. تشمل الإحصائيات طلبات /auth/v1/token فقط، وليس تحديات MFA.</p>
    {:else}<p class="notice warn">لم تصل إحصائيات بوابة Auth بعد. لا تُفسّر البيانات المفقودة على أنها صفر.</p>{/if}
    {#if data.staff_pin_locked!==undefined}
      <h2>حماية رموز PIN العامة</h2>
      <div class="metrics">
        <article><p>حسابات محظورة مؤقتاً</p><strong>{data.staff_pin_locked}</strong><small>ضمن نافذة المحاولات الحالية (15 دقيقة)</small></article>
        <article><p>محاولات PIN غير الناجحة المسجلة</p><strong>{data.staff_pin_failures}</strong><small>العدادات الحالية فقط، وليس إجمالي الأحداث التاريخية</small></article>
      </div>
      <h2>حماية حسابات المديرين</h2>
      {#each data.admin_accounts||[] as a}
        <div class="event"><b>{a.name}</b><span>{a.mfa?'عامل MFA موثّق':'MFA اختياري غير مفعّل'} · {a.sessions} جلسة حديثة · {a.aal2} جلسة AAL2</span></div>
      {:else}<p class="muted">لا توجد حسابات متاحة.</p>{/each}
      <p class="muted small">الاشتراك في MFA اختياري. لا تعني الجلسة الحديثة أن الجهاز متصل الآن، ولا تعني تهيئة عامل MFA فرضه على جميع واجهات الخادم.</p>
      <h2>أنواع الأجهزة — تقدير من بيانات الجلسات</h2>
      <div class="metrics">{#each data.session_devices||[] as d}<article><p>{devices[d.device]||'غير محدد'}</p><strong>{d.count}</strong><small>جلسات خلال 24 ساعة</small></article>{:else}<p class="muted">لا توجد بيانات متاحة.</p>{/each}</div>
      <p class="muted small">النوع تقديري ولا يمثل عدداً فريداً للأجهزة. آخر فحص آلي ناجح: {time(data.last_sample)}</p>
    {/if}
    <h2>تنبيهات آلية — آخر 24 ساعة</h2>
    {#each data.alerts||[] as a}<div class="event"><b>{alerts[a.kind]||'إشارة أمنية'}</b><span>{a.severity==='high'?'عالية':'متوسطة'} · {a.count} · {time(a.at)}</span></div>{:else}<p class="muted">لم تُسجّل إشارات تجاوز الحدود المتاحة.</p>{/each}
    <p class="muted small">فحص كل 15 دقيقة على الخادم؛ التنبيهات مؤشرات وليست إثباتاً على اختراق.</p>
    <h2>آخر الأحداث المسجلة</h2>
    {#each data.events||[] as e}<div class="event"><b>{labels[e.kind]||'حدث أمني'}</b><span>{time(e.at)}</span></div>{:else}<p class="muted">لا توجد أحداث في المصادر المتاحة خلال هذه الفترة.</p>{/each}
    <p class="notice small">هذه اللوحة للقراءة فقط. لا تشمل كل أنواع المصادقة أو عمليات الملفات أو نتائج استرجاع النسخ الاحتياطية.</p>
  {:else if busy}<p>جارٍ قراءة مؤشرات الأمان…</p>{/if}
</div>
<style>
.security-page{max-width:1100px;margin:auto;padding:12px}header{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}header small{color:#42ba78;letter-spacing:1px}h1{margin:8px 0}.metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin:20px 0}article,.event{border:1px solid #35614655;border-radius:12px;padding:16px;background:rgba(48,110,72,.07)}article strong{display:block;font-size:1.8rem;margin:8px 0;color:#42ba78}article small{opacity:.75}.event{display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;margin:8px 0}
</style>
