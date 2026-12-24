<script>
  import { rpc, errMsg } from '../lib/sb.js';
  import { closeModal, toast } from '../lib/store.js';
  export let order, onDone = () => {};
  let amount = String(Math.round(+order.ship_cod || 0)), busy = false, error = '';
  async function confirm() {
    const v = Math.round(+amount);
    if (busy || !(v > 0)) { error = 'أدخل مبلغاً صحيحاً'; return; }
    busy = true; error = '';
    try {
      await rpc('dtf_yalidine_confirm_received', { p_order_id: order.id, p_amount: v });
      toast('سُجّل استلام الدفع وأُضيف المبلغ إلى الصندوق');
      onDone();
      closeModal();
    } catch (e) { error = errMsg(e); busy = false; }
  }
</script>
<div class="nx" dir="rtl">
  <div class="row between"><h2>استلمت الدفع — طلبية #{order.code}</h2><button class="btn quiet sm" on:click={closeModal}>إغلاق</button></div>
  <p class="muted small">أكّد المبلغ الذي استلمته فعلاً من ياليدين. سيُضاف إلى «Caisse Réception» مرة واحدة فقط.</p>
  <label>المبلغ المستلم (دج)<input type="number" min="1" inputmode="numeric" bind:value={amount} on:keydown={e => e.key === 'Enter' && confirm()} /></label>
  {#if error}<p class="red small">{error}</p>{/if}
  <div class="row" style="margin-top:12px"><button class="btn" disabled={busy} on:click={confirm}>تأكيد الاستلام</button><button class="btn quiet" on:click={closeModal}>إلغاء</button></div>
</div>
