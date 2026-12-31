<script>
  import {rpc,errMsg} from '../lib/sb.js';
  import {closeModal,toast} from '../lib/store.js';
  export let worker;
  export let existing;
  export let onDone=()=>{};
  let pin='',again='',busy=false,error='';
  $: valid=/^[0-9]{4,6}$/.test(pin)&&pin===again;
  async function save(){
    if(busy||!valid)return;
    busy=true;error='';
    try{
      await rpc('dtf_staff_pin_configure',{p_worker:worker.id,p_pin:pin,p_expected_existing:existing});
      pin='';again='';onDone(worker.id);toast('تم حفظ الرمز الجديد — يمكن للعامل الدخول الآن');closeModal();
    }catch(e){error=errMsg(e);}
    finally{busy=false;}
  }
</script>
<div dir="rtl" class="col">
  <div class="row between"><h2>{existing?'تغيير PIN':'تهيئة PIN'} · {worker.full_name}</h2><button class="btn quiet sm" disabled={busy} on:click={closeModal}>إغلاق</button></div>
  <p class="muted">أدخل الرمز الشخصي بحضور العامل. لا يتم حذف الرمز الحالي قبل حفظ البديل بنجاح.</p>
  <form class="col" on:submit|preventDefault={save} autocomplete="off">
    <label>الرمز الجديد (4 إلى 6 أرقام)<input type="password" inputmode="numeric" autocomplete="new-password" maxlength="6" bind:value={pin} disabled={busy}/></label>
    <label>تأكيد الرمز الجديد<input type="password" inputmode="numeric" autocomplete="new-password" maxlength="6" bind:value={again} disabled={busy}/></label>
    {#if again&&again!==pin}<p class="red small">الرمزان غير متطابقين</p>{/if}
    {#if error}<p class="notice red" role="alert">{error}</p>{/if}
    <button type="submit" class="btn block" disabled={!valid||busy}>{busy?'جارٍ الحفظ…':'حفظ الرمز وتفعيل الدخول'}</button>
  </form>
  <p class="muted small">بعد الحفظ: اضغط «تحديث قائمة العمال» على حاسوب الطباعة.</p>
</div>
