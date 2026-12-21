<script>
  // Couleurs proposées au client pour la matière « مات » / « بريون » (autocollant).
  import { rpc, errMsg } from '../lib/sb.js';
  import { toast, svcColors, loadServices } from '../lib/store.js';
  let list = $svcColors.map(c=>({...c})), busy = false, name = '', hex = '#000000';
  async function load(force=true) { await loadServices(!force,['colors']); list = $svcColors.map(c=>({...c})); }
  load(false);
  async function save(c) { busy = true; try { await rpc('dtf_option_color_save', { p_id: c.id, p_name: c.name, p_hex: c.hex, p_active: c.active, p_sort: c.sort }); await load(); toast('حُفظ اللون'); } catch (e) { toast(errMsg(e), true); } busy = false; }
  async function add() { if (!name.trim()) return toast('اكتب اسم اللون', true); busy = true; try { await rpc('dtf_option_color_save', { p_id: null, p_name: name, p_hex: hex, p_active: true, p_sort: list.length + 1 }); name = ''; await load(); toast('أُضيف اللون'); } catch (e) { toast(errMsg(e), true); } busy = false; }
</script>

<div class="card" style="margin-top:12px">
  <div class="section-title"><div>ألوان الأوتوكولون<span class="sub">يختار منها الزبون عند «مات» أو «بريون» — أوقف اللون إذا نفدت مادته</span></div></div>
  {#each list as c (c.id)}
    <div class="row wrap" style="gap:8px;margin-bottom:6px">
      <input type="color" bind:value={c.hex} style="width:44px;padding:2px" />
      <input class="grow" bind:value={c.name} />
      <label class="row" style="gap:6px;margin:0"><input type="checkbox" bind:checked={c.active} style="width:auto" /> متوفر</label>
      <button class="btn quiet sm" disabled={busy} on:click={() => save(c)}>حفظ</button>
    </div>
  {/each}
  <div class="row wrap" style="gap:8px;margin-top:8px"><input type="color" bind:value={hex} style="width:44px;padding:2px" /><input class="grow" bind:value={name} placeholder="لون جديد" /><button class="btn sm" disabled={busy} on:click={add}>+ إضافة</button></div>
</div>
