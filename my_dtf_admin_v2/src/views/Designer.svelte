<script>
  import BinStatus from '../components/BinStatus.svelte';
  import ConfirmationPanel from '../components/ConfirmationPanel.svelte';
  // Bureau du designer : fichiers avec miniatures, temps d'attente, aperçu du film, envoi à l'impression.
  import { rpc, errMsg } from '../lib/sb.js';
  import { liveTick, openSheet, toast } from '../lib/store.js';
  import { m, cm, num, dur, minsSince } from '../lib/fmt.js';
  import { orderThumbs } from '../lib/thumbs.js';
  import Ring from '../components/Ring.svelte';
  import Thumbs from '../components/Thumbs.svelte';
  import Chip from '../components/Chip.svelte';
  import Icon from '../components/Icon.svelte';
  import OrderSheet from './OrderSheet.svelte';

  let list = null, th = {}, search='',filter='all',selectedId=null;
  const matches=o=>[o.code,o.client_name,o.client_note,o.return_reason].join(' ').toLowerCase();
  async function load() {
    try { list = await rpc('dtf_work_orders_confirmation'); th = await orderThumbs(list.filter(o => ['new', 'in_design'].includes(o.status)).map(o => o.id)); }
    catch (e) { toast(errMsg(e), true); list = list || []; }
  }
  $: $liveTick, load();
  $: pool = (list || []).filter(o => o.status === 'new').sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  $: todo = (list || []).filter(o => o.status === 'in_design').sort((a, b) => new Date(a.updated_at) - new Date(b.updated_at));
  $: today = new Date().toDateString();
  $: sent = (list || []).filter(o => o.status !== 'in_design' && new Date(o.updated_at).toDateString() === today);
  $: sentM = sent.reduce((s, o) => s + +o.billed_meters, 0);
  $: todoM = todo.reduce((s, o) => s + +o.estimated_length_cm / 100, 0);
  $: jobs=[...todo,...pool].filter(o=>(filter==='all'||(filter==='mine'?o.status==='in_design':filter==='returned'?!!o.return_reason:o.status==='new'))&&matches(o).includes(search.toLowerCase()));
  $: selected=jobs.find(o=>o.id===selectedId)||jobs[0]||null;
  const LIMIT = 240;
  const tone = mn => mn > LIMIT ? 'var(--red)' : mn > LIMIT / 2 ? 'var(--amber)' : 'var(--green)';
  const open = o => openSheet(OrderSheet, { id: o.id, work: true });
  let taking = '';
  async function take(o) {
    taking = o.id;
    try { await rpc('dtf_claim_order', { p_order: o.id }); toast(`الطلبية ${o.code} عندك الآن`); await load(); open(o); }
    catch (e) { toast(errMsg(e), true); await load(); }
    taking = '';
  }
</script>

{#if !list}<div class="spinner"></div>{:else}
  <div class="em-kpis">{#each [['متاحة',pool.length],['قيد التصميم',todo.length],['أعيدت للمراجعة',[...pool,...todo].filter(o=>o.return_reason).length],['أُرسلت اليوم',sent.length]] as k}<div class="em-kpi"><span>{k[0]}</span><b>{k[1]}</b></div>{/each}</div>
  <div class="row between wrap" style="margin:14px 0"><div class="seg">{#each [['all','كل الأعمال'],['mine','طلبياتي'],['new','المتاحة'],['returned','المراجعة']] as f}<button class:on={filter===f[0]} on:click={()=>filter=f[0]}>{f[1]}</button>{/each}</div><input class="grow" style="max-width:300px" bind:value={search} placeholder="رقم الطلبية أو الزبون"/></div>
  <div class="em-designer-grid">
    <div class="card"><div class="section-title">طابور التصميم · {jobs.length}</div><div class="em-design-list">{#each jobs as o(o.id)}<button class="em-design-row" class:on={selected?.id===o.id} on:click={()=>selectedId=o.id}><div class="grow"><b>MD{o.code} · {o.client_name}</b><div class="muted tiny">{o.return_reason?'أعيد للمراجعة':o.status==='in_design'?'قيد التصميم':'متاحة'}</div></div><span class="chip c-{o.return_reason?'amber':o.status==='in_design'?'green':'gray'}">{dur(minsSince(o.updated_at||o.created_at))}</span></button>{:else}<div class="empty">لا توجد أعمال مطابقة</div>{/each}</div></div>
    <div class="card em-design-inspector">{#if selected}<div class="row between wrap"><div><span class="em-eyebrow">DESIGN STUDIO</span><h2>MD{selected.code} · {selected.client_name}</h2><BinStatus bins={selected.bins}/></div><Chip status={selected.status}/></div>
      <div class="em-design-preview"><Thumbs list={th[selected.id]} max={8} h={180}/></div>
      <div class="em-kpis"><div class="em-kpi"><span>الطول التقديري</span><b>{cm(selected.estimated_length_cm)}</b></div><div class="em-kpi"><span>مدة الانتظار</span><b>{dur(minsSince(selected.updated_at||selected.created_at))}</b></div></div>
      {#if selected.return_reason}<div class="notice warn"><b>ملاحظات الطابع</b><p>{selected.return_reason}</p></div>{/if}
      {#if selected.client_note}<div class="notice"><b>ملاحظات الزبون</b><p>{selected.client_note}</p></div>{/if}
      {#if selected.needs_confirmation}<ConfirmationPanel o={selected} onDone={load}/>{/if}
      <div class="row wrap">{#if selected.status==='new'}<button class="btn grow" disabled={!!taking||selected.needs_confirmation} on:click={()=>take(selected)}>استلام الطلبية</button>{/if}<button class="btn quiet grow" on:click={()=>open(selected)}>فتح الملفات · تنزيل ورفع وإرسال للطباعة</button></div>
    {:else}<div class="empty">اختر طلبية لمعاينة ملفاتها</div>{/if}</div>
  </div>
  {#if sent.length}
    <div class="section-title" style="margin-top:20px">أرسلتها اليوم</div>
    <div class="card list">{#each sent as o (o.id)}<div class="item row between"><span><b>طلبية {num(o.code)}</b> <span class="faint small">{m(o.billed_meters)}</span></span><Chip status={o.status} /></div>{/each}</div>
  {/if}
{/if}

<style>.jc.pending{border:2px solid #fb923c}
  .top { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; }
  .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 12px; }
  .jc { display: flex; flex-direction: column; gap: 12px; text-align: right; padding: 15px; border-radius: 18px; background: linear-gradient(180deg, #18191F, #131418); border: 1px solid var(--line); transition: border-color .2s, transform .15s; }
  .jc:hover { border-color: var(--accent-line); transform: translateY(-2px); }
.em-designer-grid{display:grid;grid-template-columns:minmax(250px,.85fr) minmax(0,1.4fr);gap:12px;align-items:start}.em-design-list{display:grid;gap:7px;max-height:65vh;overflow:auto}.em-design-row{display:flex;align-items:center;gap:8px;padding:13px;text-align:right;background:var(--bg2);border:1px solid var(--line);border-radius:9px}.em-design-row.on{background:#163a28;border-color:var(--accent)}.em-design-inspector{display:grid;gap:14px}.em-design-preview{min-height:180px;background:#081312;border:1px dashed var(--line2);border-radius:10px;padding:10px;overflow:auto}.em-eyebrow{color:var(--accent2);font-size:10px;letter-spacing:2px}@media(max-width:850px){.em-designer-grid{grid-template-columns:1fr}}</style>
