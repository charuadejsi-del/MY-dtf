<script>
  // Passes PrintExp en cours dont le nom ne contient pas « MD<numéro> » : on les lie à une commande en un clic.
  import { onDestroy } from 'svelte';
  import { every } from '../lib/quiet.js';
  import { rpc, errMsg } from '../lib/sb.js';
  import { productionTick, liveTick, toast, board, machineLive, machineCan, machineSvcs } from '../lib/store.js';
  import {desktopReads,unlinkedMode} from '../lib/desktopReadPolicy.js';
  import {coalescedRead} from '../lib/coalescedRead.js';
  // Poste d'impression : propose les commandes en boutons (celles de l'opérateur d'abord) au lieu d'une liste.
  export let station = false;
  export let candidates = null;
  export let jobs = [];
  export let ready = false;      // vrai quand la liste a été relue pour le fichier en cours
  let orders = [], pick = {}, busy = false,lastKey=null,seenKey=null;
  $: if(jobKey!==seenKey){seenKey=jobKey;ready=false;if(!desktopReads()&&seenKey!=='[]')load();}
  $: mode=unlinkedMode(($board||[]).filter(x=>x.active!==false).map(x=>machineLive(x).state));
  $: jobKey=JSON.stringify(($board||[]).filter(x=>['printing','paused'].includes(machineLive(x).state)).map(x=>[x.id,x.live?.job_name,x.live?.live_run_key]));
  async function load() {
    try {
      const next=await rpc('dtf_printexp_unlinked');
      if(desktopReads()&&mode==='idle'){jobs=[];return;}
      jobs=next||[];ready=true;
      if (jobs.length && !candidates) orders = ((await rpc('dtf_work_orders')) || []).filter(o => o.status === 'ready_to_print');
    } catch (_) { if(!desktopReads())jobs = []; }
  }
  const reader=coalescedRead(load);
  $: if(desktopReads()){
    if(mode==='idle'){jobs=[];lastKey=null;}
    else if(mode+'|'+jobKey!==lastKey){lastKey=mode+'|'+jobKey;reader.request();}
  }else{$productionTick;load();}
  onDestroy(every(60000,()=>{if(!desktopReads())load();else if(mode!=='idle')reader.request();},{machines:!desktopReads()}));
  onDestroy(()=>reader.dispose());
  const offered = j => (candidates || []).filter(o => (o.status === 'ready_to_print' && (!o.machine_id || o.machine_id === j.machine_id) && machineCan($machineSvcs, j.machine_id, o.service_id)) || (o.status === 'printing' && o.machine_id === j.machine_id));
  async function link(j, chosen) {
    const id = chosen || pick[j.printer_key + '|' + j.job_name];
    if (!id) return;
    busy = true;
    try { await rpc('dtf_printexp_link', { p_printer: j.printer_key, p_job: j.job_name, p_order: id }); toast('رُبطت الطبعة بالطلبية'); await load(); liveTick.update(n => n + 1); }
    catch (e) { toast(errMsg(e), true); }
    busy = false;
  }
</script>

{#if station}
  {#each jobs as j (j.printer_key + j.job_name)}
    {@const list = offered(j)}
    <section class="who" aria-label="ملف بلا طلبية">
      <div class="who-h"><span>الآلة {j.machine} تطبع ملفاً بلا رقم طلبية</span><h3>لمن هذا الملف؟</h3><bdi dir="ltr">{j.job_name}</bdi></div>
      <div class="who-l">
        {#each list.slice(0, 5) as o (o.id)}<button disabled={busy} on:click={() => link(j, o.id)}><b><bdi>MD {o.code}</bdi></b><span class="grow">{o.client_name || '—'}</span>{#if +o.billed_meters > 0}<bdi class="muted">{(+o.billed_meters).toFixed(2)} م</bdi>{/if}<em>هذه</em></button>
        {:else}<p class="muted">لا توجد طلبية مناسبة في الطابور.</p>{/each}
        {#if list.length > 5}<div class="row"><select aria-label="طلبية أخرى" bind:value={pick[j.printer_key + '|' + j.job_name]}><option value="">طلبية أخرى…</option>{#each list.slice(5) as o}<option value={o.id}>MD {o.code} · {o.client_name || ''}</option>{/each}</select><button class="btn sm" disabled={busy || !pick[j.printer_key + '|' + j.job_name]} on:click={() => link(j)}>ربط</button></div>{/if}
      </div>
    </section>
  {/each}
{:else if jobs.length}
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
  .who { display: grid; grid-template-columns: minmax(200px, 1fr) minmax(260px, 1.6fr); gap: 20px; padding: 20px 24px; border-radius: 24px; background: var(--card); box-shadow: inset 0 0 0 1px #FBBF2466; }
  .who-h span { color: var(--amber); font-weight: 600; } .who-h h3 { font-size: 26px; margin: 2px 0 4px; } .who-h bdi { color: var(--muted); overflow-wrap: anywhere; }
  .who-l { display: grid; gap: 6px; align-content: start; }
  .who-l > button { display: flex; align-items: center; gap: 14px; min-height: 52px; padding: 6px 8px 6px 14px; border-radius: 16px; background: #ffffff0a; text-align: start; }
  .who-l > button:hover { background: #ffffff14; } .who-l b { font-size: 18px; } .who-l em { font-style: normal; font-weight: 700; padding: 6px 18px; border-radius: 18px; background: var(--accent2); color: var(--accent-ink); }
  @media (max-width: 760px) { .who { grid-template-columns: 1fr; } }
  .warn-card { border-color: #f59e0b88; margin-bottom: 12px; }
</style>
