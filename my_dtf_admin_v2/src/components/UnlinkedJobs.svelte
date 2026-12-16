<script>
  // Passes PrintExp en cours dont le nom ne contient pas « MD<numéro> » : on les lie à une commande en un clic.
  import { onDestroy } from 'svelte';
  import { every } from '../lib/quiet.js';
  import { rpc, errMsg } from '../lib/sb.js';
  import { productionTick, liveTick, toast, board, machineLive } from '../lib/store.js';
  import {desktopReads,unlinkedMode} from '../lib/desktopReadPolicy.js';
  import {coalescedRead} from '../lib/coalescedRead.js';
  let jobs = [], orders = [], pick = {}, busy = false,lastKey=null;
  $: mode=unlinkedMode(($board||[]).filter(x=>x.active!==false).map(x=>machineLive(x).state));
  $: jobKey=JSON.stringify(($board||[]).filter(x=>['printing','paused'].includes(machineLive(x).state)).map(x=>[x.id,x.live?.job_name,x.live?.live_run_key]));
  async function load() {
    try {
      const next=await rpc('dtf_printexp_unlinked');
      if(desktopReads()&&mode==='idle'){jobs=[];return;}
      jobs=next;
      if (jobs.length) orders = ((await rpc('dtf_work_orders')) || []).filter(o => o.status === 'ready_to_print');
    } catch (_) { if(!desktopReads())jobs = []; }
  }
  const reader=coalescedRead(load);
  $: if(desktopReads()){
    if(mode==='idle'){jobs=[];lastKey=null;}
    else if(mode+'|'+jobKey!==lastKey){lastKey=mode+'|'+jobKey;reader.request();}
  }else{$productionTick;load();}
  onDestroy(every(60000,()=>{if(!desktopReads())load();else if(mode!=='idle')reader.request();},{machines:!desktopReads()}));
  onDestroy(()=>reader.dispose());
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
