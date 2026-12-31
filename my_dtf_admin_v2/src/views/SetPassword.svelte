<script>
  import { invokeAdmin, errMsg } from '../lib/sb.js';
  import { closeModal, toast } from '../lib/store.js';
  import Icon from '../components/Icon.svelte';
  export let worker;
  let pass = '', busy = false, error = '';
  $: valid = pass.length >= 6;
  async function save() {
    if (busy || !valid) return;
    busy = true; error = '';
    try {
      await invokeAdmin({ action: 'set_password', user_id: worker.id, password: pass });
      toast('تم تغيير كلمة السر');
      closeModal();
    } catch (e) { error = errMsg(e); }
    finally { busy = false; }
  }
</script>
<div class="nx" dir="rtl">
  <div class="row between"><h2>كلمة سر جديدة · {worker.full_name}</h2><button class="btn quiet sm" disabled={busy} on:click={closeModal}>إغلاق</button></div>
  <form class="col" on:submit|preventDefault={save} autocomplete="off">
    <label>كلمة السر الجديدة (6 أحرف على الأقل)<input type="password" autocomplete="new-password" bind:value={pass} disabled={busy}/></label>
    {#if error}<p class="notice bad small" role="alert">{error}</p>{/if}
    <button type="submit" class="btn block" disabled={!valid || busy}><Icon name="key" size={17}/> {busy ? 'جارٍ الحفظ…' : 'حفظ كلمة السر'}</button>
  </form>
</div>
