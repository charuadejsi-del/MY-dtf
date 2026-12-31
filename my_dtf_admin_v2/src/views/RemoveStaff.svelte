<script>
  import { rpc, errMsg } from '../lib/sb.js';
  import { closeModal, toast } from '../lib/store.js';
  import Icon from '../components/Icon.svelte';
  export let worker;
  export let onDone = () => {};
  let typed = '', busy = false, error = '';
  $: match = typed.trim() === String(worker.full_name || '').trim() && typed.trim().length > 0;
  async function confirmDelete() {
    if (busy || !match) return;
    busy = true; error = '';
    try {
      await rpc('dtf_staff_delete', { p_user: worker.id, p_confirm_name: typed.trim() });
      toast('حُذف الحساب نهائياً');
      onDone(worker.id);
      closeModal();
    } catch (e) { error = errMsg(e); }
    finally { busy = false; }
  }
</script>
<div class="nx rm" dir="rtl">
  <div class="rm-head">
    <span class="rm-ic"><Icon name="trash" size={22}/></span>
    <div class="grow"><h2>حذف {worker.full_name} نهائياً</h2><p class="muted small">لا يمكن التراجع عن هذه الخطوة</p></div>
    <button class="btn quiet sm" disabled={busy} on:click={closeModal}>إغلاق</button>
  </div>
  <ul class="rm-facts">
    <li><Icon name="x" size={15}/> لن يستطيع الدخول إلى التطبيق أبداً بعد الآن</li>
    <li><Icon name="check" size={15}/> سجل عمله يبقى محفوظاً (الطلبيات، الحضور، الأجور)</li>
  </ul>
  <label>للتأكيد، اكتب اسمه كما هو بالضبط
    <div class="rm-name-ref" dir="auto">{worker.full_name}</div>
    <input dir="auto" bind:value={typed} disabled={busy} autocomplete="off" placeholder="اكتب الاسم هنا"/>
  </label>
  {#if error}<p class="notice bad small" role="alert">{error}</p>{/if}
  <div class="row" style="margin-top:4px">
    <button class="btn quiet block" disabled={busy} on:click={closeModal}>تراجع</button>
    <button class="btn danger-solid block" disabled={!match || busy} on:click={confirmDelete}><Icon name="trash" size={17}/> {busy ? 'جارٍ الحذف…' : 'حذف نهائياً'}</button>
  </div>
</div>
<style>
  .rm { display: grid; gap: 14px; width: min(440px, 100%); }
  .rm-head { display: flex; align-items: center; gap: 12px; }
  .rm-head h2 { font-size: 17px; }
  .rm-ic { flex: none; width: 46px; height: 46px; display: grid; place-items: center; border-radius: 15px; background: #F05A5A1F; color: var(--red); }
  .rm-facts { list-style: none; display: grid; gap: 8px; padding: 12px 14px; border-radius: 14px; background: var(--card2); }
  .rm-facts li { display: flex; align-items: center; gap: 8px; font-size: 13.5px; color: var(--muted); }
  .rm-facts li :global(svg) { flex: none; color: var(--faint); }
  .rm-name-ref { font-weight: 700; font-size: 16px; padding: 8px 0 2px; color: var(--accent2); }
  .btn.danger-solid { background: linear-gradient(180deg, #F0807A, #D2403A); color: #fff; box-shadow: 0 6px 18px #D2403A40, 0 1px 0 #ffffff40 inset; }
</style>
