<script>
  // Services de la machine et petite imprimante des bons : mêmes réglages que sur la fiche des machines.
  import { services, machineSvc, machineSvcs, loadServices, isMgr, toast } from '../lib/store.js';
  import { sb, q, errMsg } from '../lib/sb.js';
  import { slipsAvailable, listPrinters, getSlipPrinter, setSlipPrinter } from '../lib/slips.js';
  export let id;
  let printers = null, slip = '', busy = false;
  if (slipsAvailable()) { slip = getSlipPrinter(id); listPrinters().then(l => (printers = l)); }
  $: list = $machineSvcs[id] || [$machineSvc[id] || 'dtf'];
  async function toggle(s) {
    const next = list.includes(s) ? list.filter(v => v !== s) : [...list, s];
    if (!next.length) { toast('اختر خدمة واحدة على الأقل', true); return; }
    busy = true;
    try { await q(sb.rpc('dtf_set_machine_services', { p_machine: id, p_services: next })); await loadServices(); toast('حُفظت خدمات الآلة'); }
    catch (e) { toast(errMsg(e), true); }
    busy = false;
  }
</script>
<div class="box">
  <b>خدمات الآلة</b>
  <div class="opts">{#each $services as s}<button type="button" class:on={list.includes(s.id)} aria-pressed={list.includes(s.id)} disabled={busy || !isMgr()} on:click={() => toggle(s.id)}>{s.name}</button>{/each}</div>
  {#if printers}<label for="ms-slip">طابعة الوصولات</label><select id="ms-slip" bind:value={slip} on:change={() => setSlipPrinter(id, slip)}><option value="">بدون طباعة تلقائية</option><option value="*">الطابعة الافتراضية لـ Windows</option>{#each printers as p}<option value={p.name}>{p.name}{p.isDefault ? ' (افتراضية)' : ''}</option>{/each}</select>
  {:else}<p>طابعة الوصولات تُختار من برنامج Windows على حاسوب الآلة.</p>{/if}
</div>
<style>
  .box { padding: 14px 16px; border-radius: 18px; background: #13231A; } .opts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
  .opts button { min-height: 40px; padding: 0 14px; border-radius: 12px; background: #0F1B14; border: 1px solid #24372B; color: var(--muted); font-size: 14px; font-weight: 600; } .opts .on { background: #1D4A32; border-color: #3CA970; color: #fff; }
  p { margin-top: 12px; font-size: 13px; color: var(--muted); }
</style>
