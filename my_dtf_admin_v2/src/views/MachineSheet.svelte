<script>
  // Fiche machine : état, rouleau, maintenance, journal, statistiques.
  import { sb, q, rpc, errMsg } from '../lib/sb.js';
  import { me, board, productionTick, liveTick, toast, closeSheet, openModal, loadBoard, MSTATUS, staffName, OUTCOME } from '../lib/store.js';
  import { m, num, dt, dur, minsSince, ACT } from '../lib/fmt.js';
  import MachineCard from '../components/MachineCard.svelte';
  import Icon from '../components/Icon.svelte';
  import MachineForm from './MachineForm.svelte';
  import Waste from './Waste.svelte';
  import IndustrialPanel from '../components/IndustrialPanel.svelte';
  import {materials,primaryRolls} from '../lib/purchaseCatalog.js';
  import MachineProfit from '../components/MachineProfit.svelte';
  import MachineEconomics from '../components/MachineEconomics.svelte';
  let showEconomics=false;

  export let id; export let mode = '';
  export let brief = false; // ouverte depuis la vue 3D : les actions d'abord, sans répéter la carte
  let liveEvents = false, ev = [], days = [], busy = false, err = '', note = '', stockRolls = [], rollSel = '', runs = [];
  $: x = ($board || []).find(b => b.id === id);
  $: admin = $me?.role === 'admin';
  async function load() {
    try {
      const since = new Date(Date.now() - 14 * 864e5).toISOString();
      const machine=await q(sb.from('dtf_machines').select('service_id,live_events').eq('id',id).single());liveEvents=!!machine.live_events;
      const type=primaryRolls[machine.service_id];
      let rollQuery=sb.from('dtf_rolls').select('id,code,length_m,supplier,material_code').eq('status','stock');
      rollQuery=type?rollQuery.or('material_code.is.null,material_code.eq.'+type):rollQuery.is('material_code',null);
      const [e, f, r, pr] = await Promise.all([
        q(sb.from('dtf_machine_events').select('*').eq('machine_id', id).order('created_at', { ascending: false }).limit(40)),
        q(sb.from('dtf_film_moves').select('meters,kind,created_at').eq('machine_id', id).gte('created_at', since)),
        q(rollQuery.order('purchased_at').order('code').limit(50)),
        q(sb.from('dtf_print_runs').select('id,job_name,planned_m,reported_m,outcome,started_at,ended_at,needs_review,review_note,counted_in_stock,deducted_m').eq('machine_id', id).order('ended_at', { ascending: false }).limit(15)),
      ]);
      runs = pr; cm = Object.fromEntries(pr.map(r => [r.id, !r.counted_in_stock && Object.prototype.hasOwnProperty.call(cm, r.id) ? cm[r.id] : (r.reported_m > 0 ? +r.reported_m : (r.planned_m > 0 ? +r.planned_m : ''))])); ev = e; stockRolls = r; if (!r.some(z=>z.id===rollSel)) rollSel = r[0]?.id||'';
      const t0 = new Date(); t0.setHours(0, 0, 0, 0);
      days = [...Array(14)].map((_, i) => { const a = new Date(+t0 - (13 - i) * 864e5), b = new Date(+a + 864e5);
        const inD = f.filter(z => { const c = new Date(z.created_at); return c >= a && c < b; });
        return { d: a.getDate(), p: inD.filter(z => z.kind === 'print').reduce((s, z) => s + +z.meters, 0), w: inD.filter(z => z.kind === 'waste').reduce((s, z) => s + +z.meters, 0) }; });
    } catch (e) { err = errMsg(e); }
  }
  $: id, $productionTick, load();
  $: max = Math.max(1, ...days.map(d => d.p + d.w));
  $: tot = days.reduce((s, d) => s + d.p, 0); $: totW = days.reduce((s, d) => s + d.w, 0);

  async function run(fn, args, ok) {
    busy = true; err = '';
    try { await rpc(fn, args); toast(ok); mode = ''; note = ''; await loadBoard(); liveTick.update(n => n + 1); }
    catch (e) { err = errMsg(e); }
    busy = false;
  }
  const setStatus = s => run('dtf_set_machine_status', { p_machine: id, p_status: s, p_note: note || null }, 'تغيّرت حالة الآلة');
  const mount = () => run('dtf_activate_roll', { p_machine: id, p_roll: rollSel || null }, 'رُكّب الرولو على الآلة');
  const maint = () => run('dtf_log_maintenance', { p_machine: id, p_note: note }, 'سُجّلت الصيانة');
  const KIND = { status: 'الحالة', maintenance: 'صيانة', roll: 'رولو' };
  // Passage « à vérifier » : l'équipe saisit le métrage réel, déduit une seule fois du rouleau (dtf_confirm_print_run).
  let cm = {}, busyRun = null, outcomes = {};
  async function confirmRun(r) {
    if (busyRun || !(+cm[r.id] > 0) || (r.outcome === 'unknown' && !outcomes[r.id])) return;
    busyRun = r.id;
    const completed = r.outcome === 'unknown' ? outcomes[r.id] === 'completed' : r.outcome === 'completed';
    try { await rpc('dtf_confirm_print_run', { p_run: r.id, p_meters: +cm[r.id], p_completed: completed }); toast('تم الخصم من الرولو'); liveTick.update(n => n + 1); }
    catch (e) { toast(errMsg(e), true); }
    busyRun = null;
  }
</script>

{#if !x}<div class="spinner"></div>{:else}
  <div class="row between"><h2>{x.name}</h2>
    <div class="row">{#if admin}<button class="btn quiet sm" on:click={() => openModal(MachineForm, { x })}>تعديل</button>{/if}<button class="btn quiet sm" on:click={closeSheet}>إغلاق</button></div></div>
  {#if admin}<div class="card" style="margin:10px 0"><button class="btn quiet block" on:click={()=>showEconomics=!showEconomics}>{showEconomics?'إخفاء الاستهلاك والتكاليف':'استهلاك الآلة والتكاليف'}</button>{#if showEconomics}{#key id}<MachineProfit machineId={id}/><MachineEconomics machineId={id} mode="consumption"/>{/key}{/if}</div>{/if}
  {#if !brief}<div style="margin-top:12px"><MachineCard {x} big /></div>
  <IndustrialPanel {x} manage={admin} />{/if}
  {#if err}<div class="notice bad small" style="margin-top:10px">{err}</div>{/if}

  <div class="card" style="margin-top:12px">
    <div class="section-title">التحكّم</div>
    <div class="grid g2">
      {#if x.status !== 'idle' && x.status !== 'running'}<button class="btn ok" disabled={busy} on:click={() => setStatus('idle')}><Icon name="check" size={18} />الآلة عادت للعمل</button>{/if}
      {#if x.status !== 'maintenance'}<button class="btn quiet" on:click={() => (mode = mode === 'maintenance' ? '' : 'maintenance')}><Icon name="wrench" size={18} />وضع صيانة</button>{/if}
      {#if x.status !== 'down'}<button class="btn danger" on:click={() => (mode = mode === 'down' ? '' : 'down')}><Icon name="alert" size={18} />الإبلاغ عن عطل</button>{/if}
      <button class="btn quiet" on:click={() => (mode = mode === 'roll' ? '' : 'roll')}><Icon name="roll" size={18} />تركيب رولو</button>
      <button class="btn quiet" on:click={() => openModal(Waste, { machine: id })}><Icon name="scissors" size={18} />تسجيل هدر</button>
      <button class="btn quiet" on:click={() => (mode = mode === 'log' ? '' : 'log')}><Icon name="plus" size={18} />سجلّ صيانة</button>
    </div>
    {#if $me?.role === 'admin' || $me?.role === 'manager'}
      <div class="notice small row between" style="margin-top:10px;gap:10px">
        <span class="grow"><b>وضع الأحداث (تجريبي)</b> — يرسل الحاسوب القراءة عند التغيير فقط، والشاشات تقدّر التقدّم بين القراءات. أطفئه للرجوع فوراً إلى الطريقة العادية.</span>
        <button class="btn sm {liveEvents ? 'ok' : 'quiet'}" disabled={busy || !x?.printexp_id} on:click={async () => { const on = !liveEvents; await run('dtf_set_live_events', { p_machine: id, p_on: on }, on ? 'فُعّل وضع الأحداث' : 'أُطفئ وضع الأحداث'); if (!err) liveEvents = on; }}>{liveEvents ? 'مفعّل ✓' : 'مطفأ'}</button>
      </div>
    {/if}
    {#if mode === 'maintenance' || mode === 'down' || mode === 'log'}
      <label for="mnote">{mode === 'log' ? 'ما الذي تمّ؟ (تنظيف رأس، تغيير حبر...)' : 'السبب'}</label>
      <div class="row"><input id="mnote" bind:value={note} placeholder={mode === 'down' ? 'مثال: الرأس لا يطبع اللون الأبيض' : ''} />
        <button class="btn" disabled={busy || !note.trim()} on:click={() => (mode === 'log' ? maint() : setStatus(mode))}>تأكيد</button></div>
    {:else if mode === 'roll'}
      {#if $me?.role === 'printer'}
        <p class="small muted">تركيب أقدم رولو متاح من المخزون؛ الرولو الحالي سيُعتبر منتهياً.</p>
        <button class="btn" disabled={busy} on:click={() => run('dtf_activate_roll',{p_machine:id,p_roll:null},'رُكّب الرولو')}>تركيب الرولو التالي</button>
      {:else if stockRolls.length}
        <label for="rs">الرولو من المخزون {x.roll_code ? `(الرولو ${x.roll_code} الحالي سيُعتبر منتهياً)` : ''}</label>
        <div class="row"><select id="rs" bind:value={rollSel}>{#each stockRolls as r}<option value={r.id}>رولو {r.code} — {+r.length_m} م {r.supplier ? '· ' + r.supplier : ''} · {materials.find(z=>z.id===r.material_code)?.name||'غير مصنّف'}</option>{/each}</select>
          <button class="btn" disabled={busy} on:click={mount}>تركيب</button></div>
      {:else}<div class="notice warn small" style="margin-top:10px">لا يوجد رولو في المخزون. سجّل شراء رولوات من صفحة المخزون.</div>{/if}
    {/if}
  </div>

  {#if brief}<IndustrialPanel {x} manage={admin} />{/if}
  <div class="card" style="margin-top:12px">
    <div class="section-title">الإنتاج — آخر 14 يوماً<span class="end small muted">{m(tot, 1)} · هدر {m(totW, 1)}</span></div>
    <div class="bars" dir="ltr">{#each days as d}<div title="{d.p.toFixed(1)} / {d.w.toFixed(1)}"><span class="stack"><i class="w" style="height:{(d.w / max) * 100}%"></i><i style="height:{(d.p / max) * 100}%"></i></span><small>{d.d}</small></div>{/each}</div>
  </div>

  {#if runs.length}
  <div class="card" style="margin-top:12px">
    <div class="section-title"><div>طبعات PrintExp<span class="sub">قراءة من برنامج الحاسوب — تُخصم من الرولو تلقائياً إذا كان الخصم مفعّلاً</span></div></div>
    <div class="list">{#each runs as r (r.id)}
      <div class="item run">
        <div class="rtop"><span class="chip c-{OUTCOME[r.outcome]?.[1] || 'gray'}">{OUTCOME[r.outcome]?.[0] || r.outcome}</span>
          <b class="rname" dir="ltr">{r.job_name || '—'}</b>{#if r.needs_review && !r.counted_in_stock}<span class="chip c-amber">للمراجعة</span>{/if}</div>
        {#if r.review_note}<div class="muted tiny">{r.review_note}</div>{/if}
        <div class="rbot">
          <span class="small num">الأمتار المطبوعة {r.reported_m != null ? (+r.reported_m).toFixed(2) : '—'}{r.planned_m != null ? ` / ${(+r.planned_m).toFixed(2)}` : ''} م</span>
          {#if r.counted_in_stock}<span class="chip c-blue tiny">خُصم {(+r.deducted_m).toFixed(2)} م</span>
          {:else if r.needs_review}<span class="row confirm"><input type="number" min="0.01" step="0.01" placeholder="م" bind:value={cm[r.id]} />
            {#if r.outcome === 'unknown'}<select aria-label="نتيجة الطباعة" bind:value={outcomes[r.id]}><option value="">اختر النتيجة</option><option value="completed">مكتملة</option><option value="cancelled">غير مكتملة</option></select>{/if}
            <button class="btn sm" disabled={!(+cm[r.id] > 0) || !!busyRun || (r.outcome === 'unknown' && !outcomes[r.id])} on:click={() => confirmRun(r)}>تأكيد الأمتار</button></span>{/if}
          <span class="muted tiny num rdate">{dt(r.ended_at)}</span>
        </div>
      </div>{/each}</div>
  </div>
  {/if}

  <div class="card" style="margin-top:12px">
    <div class="section-title">سجلّ الآلة</div>
    {#if ev.length}<div class="list">{#each ev as e}
      <div class="item row"><span class="chip c-{e.kind === 'maintenance' ? 'amber' : e.kind === 'roll' ? 'teal' : (MSTATUS[e.to_status]?.[2] || 'gray')}">{e.kind === 'status' ? (MSTATUS[e.to_status]?.[0] || '') : KIND[e.kind]}</span>
        <div class="grow small">{e.note || (e.kind === 'status' ? ACT[e.to_status] : '')}</div><span class="faint tiny">{staffName(e.actor_id)} · {dt(e.created_at)}</span></div>{/each}</div>
    {:else}<div class="empty">لا شيء بعد</div>{/if}
  </div>
{/if}

<style>
  .bars { display: flex; align-items: flex-end; gap: 5px; height: 120px; }
  .bars > div { flex: 1; height: 100%; display: flex; flex-direction: column; align-items: center; gap: 4px; }
  .stack { flex: 1; width: 100%; max-width: 22px; display: flex; flex-direction: column-reverse; justify-content: flex-start; }
  .stack i { display: block; width: 100%; background: linear-gradient(180deg, var(--accent2), var(--accent)); border-radius: 4px 4px 2px 2px; min-height: 0; }
  .stack i.w { background: var(--amber); border-radius: 2px; }
  .bars small { font-size: 10.5px; color: var(--faint); }
 .confirm { gap: 6px; } .confirm input { width: 80px; padding: 6px 8px; }
  .run { display: flex; flex-direction: column; align-items: stretch; gap: 6px; }
  .rtop, .rbot { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; }
  .rname { flex: 1 1 140px; min-width: 0; overflow-wrap: anywhere; text-align: start; }
  .rdate { margin-inline-start: auto; white-space: nowrap; }
</style>
