<script>
  // Passes PrintExp en cours dont le nom ne contient pas « MD<numéro> » : on les lie à une commande en un clic.
  import { onDestroy } from 'svelte';
  import { every } from '../lib/quiet.js';
  import { rpc, errMsg } from '../lib/sb.js';
  import { productionTick, liveTick, toast } from '../lib/store.js';
  let jobs = [], orders = [], pick = {}, busy = false;
  async function load() {
    try {
      jobs = await rpc('dtf_printexp_unlinked');
      if (jobs.length) orders = ((await rpc('dtf_work_orders')) || []).filter(o => o.status === 'ready_to_print');
    } catch (_) { jobs = []; }
  }
  $: $productionTick, load();
  onDestroy(every(60000, load, { machines: true }));
  async function link(j) {
    const id = pick[j.printer_key + '|' + j.job_name];
    if (!id) return;
    busy = true;
    try { await rpc('dtf_printexp_link', { p_printer: j.printer_key, p_job: j.job_name, p_order: id }); toast('رُبطت الطبعة بالطلبية'); await load(); liveTick.update(n => n + 1); }
    catch (e) { toast(errMsg(e), true); }
    busy = false;
  }
</script>

{#if jobs.length}
  <div class="card warn-card">
    <div class="section-title">طبعة غير مربوطة في PrintExp</div>
    <p class="small muted">اسم الملف لا يحتوي على رقم الطلبية (MD…). اختر الطلبية لتُتابَع تلقائياً.</p>
    {#each jobs as j (j.printer_key + j.job_name)}
      <div class="row wrap" style="margin-top:8px;gap:8px">
        <span class="grow"><b>{j.machine}</b> · <span dir="ltr">{j.job_name}</span></span>
        <select bind:value={pick[j.printer_key + '|' + j.job_name]} style="width:auto;min-width:180px">
          <option value="">اختر الطلبية…</option>
          {#each orders as o}<option value={o.id}>#{o.code} · {o.client_name || ''}</option>{/each}
        </select>
        <button class="btn sm" disabled={busy || !pick[j.printer_key + '|' + j.job_name]} on:click={() => link(j)}>ربط</button>
      </div>
    {/each}
  </div>
{/if}

<style>
  .warn-card { border-color: #f59e0b88; margin-bottom: 12px; }
</style>
