<script>
  import { rpc, errMsg } from '../lib/sb.js';
  import { shift, closeModal } from '../lib/store.js';
  import { time } from '../lib/fmt.js';
  import PinPad from '../components/PinPad.svelte';
  export let onDone = () => {};
  let pad,busy=false;
  async function go(e) {
    if(busy)return;busy=true;
    try {
      const a = await rpc('dtf_clock_out', { p_pin: e.detail });
      shift.set(null); closeModal(); onDone({ detail: a });
    } catch (err) { pad?.reset(errMsg(err)); }finally{busy=false;}
  }
</script>
<PinPad bind:this={pad} title="إغلاق صلاحية العمل" subtitle="أدخل الرمز لإغلاق صلاحية الدخول. سجّل الانصراف على جهاز ZKTeco." initial="⏏" disabled={busy} on:submit={go}>
  <button disabled={busy} class="btn quiet sm" style="margin-top:16px" on:click={closeModal}>إلغاء</button>
</PinPad>
