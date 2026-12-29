<script>
  // Studio des services : liste en cartes, éditeur à onglets (عام / الأسعار / الخيارات / الآلات), aperçu client, un seul « حفظ ».
  import { sb, q, rpc, errMsg } from '../lib/sb.js';
  import { toast, loadServices, services, board, machineSvcs, machineCan, svcColors, settings } from '../lib/store.js';
  import { da } from '../lib/fmt.js';
  import { serviceNumber as num } from '../lib/serviceDrafts.js';
  import Icon from './Icon.svelte';
  export let dirty = false;

  let editId = null, tab = 'general', draft = null, orig = null, machinesOn = [], machinesOrig = [], busy = false, adding = false, nv = { name: '', icon: '' };
  $: list = $services || [];
  $: machines = ($board || []).filter(x => x.active);
  const copy = v => ({ ...v, price_tiers: JSON.parse(JSON.stringify(v.price_tiers || [])), cut_mode: v.cut_mode || 'none', cut_fee: v.cut_fee ?? 0 });
  const machinesFor = id => machines.filter(x => machineCan($machineSvcs, x.id, id)).map(x => x.id);
  function edit(v) {
    if (dirty && !confirm('توجد تغييرات غير محفوظة. تجاهلها؟')) return;
    editId = v.id; tab = 'general'; draft = copy(v); orig = JSON.stringify(copy(v)); machinesOn = machinesFor(v.id); machinesOrig = [...machinesOn];
  }
  function close() { if (dirty && !confirm('تجاهل التغييرات؟')) return; editId = null; draft = null; }
  $: dirty = !!draft && (JSON.stringify(draft) !== orig || [...machinesOn].sort().join() !== [...machinesOrig].sort().join());
  $: isDtf = draft?.id === 'dtf';
  $: ppm = draft ? (isDtf ? +($settings?.price_per_meter || 0) : num(draft.price_per_meter)) : 0;
  let calcM = 5;
  function ppmAt(mm) { let p = ppm || 0; if (isDtf) return p; for (const t of [...(draft.price_tiers || [])].filter(t => num(t.min_m) > 0 && num(t.price) > 0).sort((a, b) => num(a.min_m) - num(b.min_m))) if (mm >= num(t.min_m)) p = num(t.price); return p; }
  $: calcTotal = draft ? Math.max((+calcM || 0) * ppmAt(+calcM || 0), isDtf ? +($settings?.min_order_amount || 0) : num(draft.min_order_amount) || 0) : 0;
  const badges = v => [v.cut_mode === 'paid' ? '✂️ قصّ ' + da(+v.cut_fee || 0) : v.cut_mode === 'free_single' ? '✂️ قصّ مجاني' : null, v.has_material ? '🎨 مواد وألوان' : null].filter(Boolean);
  const mCount = id => machinesFor(id).length;

  async function save() {
    const v = draft;
    if (!isDtf && (!Number.isFinite(num(v.price_per_meter)) || !Number.isFinite(num(v.min_order_amount)))) return toast('أدخل سعراً وحداً أدنى صحيحين', true);
    if (!isDtf && (v.price_tiers || []).some(t => !(num(t.min_m) > 0) || !(num(t.price) > 0))) return toast('أكمل أسعار الجملة أو احذف السطر الفارغ', true);
    if (!isDtf && v.active && !(num(v.price_per_meter) > 0)) return toast('ضع سعر المتر قبل تفعيل الخدمة', true);
    if (v.cut_mode === 'paid' && !Number.isFinite(num(v.cut_fee))) return toast('سعر القصّ غير صحيح', true);
    busy = true;
    try {
      await q(sb.from('dtf_services').update({
        name: v.name.trim() || v.id, icon: v.icon || null, description: v.description || null, active: !!v.active,
        has_material: !!v.has_material, cut_mode: v.cut_mode || 'none', cut_fee: v.cut_mode === 'paid' ? num(v.cut_fee) || 0 : 0,
        ...(isDtf ? {} : { price_per_meter: num(v.price_per_meter), min_order_amount: num(v.min_order_amount),
          price_tiers: (v.price_tiers || []).map(t => ({ min_m: num(t.min_m), price: num(t.price) })).sort((a, b) => a.min_m - b.min_m) }),
        updated_at: new Date().toISOString(),
      }).eq('id', v.id));
      // Machines : on ajoute / retire ce service de la liste de chaque machine modifiée.
      for (const mc of machines) {
        const was = machinesOrig.includes(mc.id), now = machinesOn.includes(mc.id);
        if (was === now) continue;
        const cur = $machineSvcs[mc.id] || [];
        const next = now ? [...new Set([...cur, v.id])] : cur.filter(x => x !== v.id);
        if (!next.length) throw new Error(mc.name + ': يجب أن تبقى للآلة خدمة واحدة على الأقل');
        await rpc('dtf_set_machine_services', { p_machine: mc.id, p_services: next });
      }
      await loadServices();
      const fresh = (($services || []).find(x => x.id === v.id)) || v;
      draft = copy(fresh); orig = JSON.stringify(copy(fresh)); machinesOn = machinesFor(v.id); machinesOrig = [...machinesOn];
      toast('حُفظت الخدمة ' + (v.name || v.id) + ' ✓');
    } catch (e) { toast(errMsg(e), true); }
    busy = false;
  }
  async function add() {
    const name = nv.name.trim(); if (!name) return toast('اكتب اسم الخدمة', true);
    const id = (name.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'svc') + Date.now().toString(36).slice(-3);
    busy = true;
    try { await q(sb.from('dtf_services').insert({ id, name, icon: nv.icon || null, active: false, sort: list.length + 1 })); nv = { name: '', icon: '' }; adding = false; await loadServices(); toast('أُضيفت الخدمة — ضع سعرها ثم فعّلها'); }
    catch (e) { toast(errMsg(e), true); }
    busy = false;
  }
  const TABS = [['general', 'عام'], ['pricing', 'الأسعار'], ['options', 'الخيارات'], ['machines', 'الآلات']];
  const MAT = ['ترانسبارون', 'مات', 'بريون'];
</script>

{#if !draft}
  <div class="ss-list">
    {#each list as v (v.id)}
      <button class="ss-card" class:off={!v.active} on:click={() => edit(v)}>
        <span class="ss-ic">{v.icon || '🖨️'}</span>
        <div class="grow">
          <div class="row between"><b>{v.name}</b><span class="pill {v.active ? 'on' : ''}">{v.active ? 'مفعّلة' : 'متوقفة'}</span></div>
          <span class="ss-price">{v.id === 'dtf' ? da(+($settings?.price_per_meter || 0)) : da(+v.price_per_meter || 0)} / م{(v.price_tiers || []).length ? ' · ' + v.price_tiers.length + ' درجات' : ''}</span>
          <div class="ss-badges">{#each badges(v) as b}<span>{b}</span>{/each}<span>🖨️ {mCount(v.id)} {mCount(v.id) === 1 ? 'آلة' : 'آلات'}</span></div>
        </div>
        <span class="ss-go">←</span>
      </button>
    {/each}
    {#if adding}
      <div class="ss-new"><input style="width:64px;text-align:center;font-size:20px" bind:value={nv.icon} placeholder="🖨️" /><input class="grow" bind:value={nv.name} placeholder="اسم الخدمة الجديدة" /><button class="btn" disabled={busy} on:click={add}>إضافة</button><button class="btn quiet" on:click={() => (adding = false)}>إلغاء</button></div>
    {:else}<button class="ss-add" on:click={() => (adding = true)}>+ خدمة جديدة</button>{/if}
  </div>
{:else}
  <div class="ss-edit">
    <div class="ss-head">
      <button class="btn quiet sm" on:click={close}>→ كل الخدمات</button>
      <span class="ss-ic big">{draft.icon || '🖨️'}</span><h3>{draft.name || draft.id}</h3>
      <label class="sw" title="تفعيل"><input type="checkbox" bind:checked={draft.active} /><i></i></label>
    </div>
    <div class="ss-tabs">{#each TABS as [k, t]}<button class:on={tab === k} on:click={() => (tab = k)}>{t}</button>{/each}</div>
    <div class="ss-body">
      <div class="ss-form">
        {#if tab === 'general'}
          <div class="f"><label>الأيقونة</label><input style="width:90px;text-align:center;font-size:22px" bind:value={draft.icon} placeholder="🖨️" /></div>
          <div class="f"><label>الاسم</label><input bind:value={draft.name} /></div>
          <div class="f"><label>وصف قصير يراه الزبون</label><input bind:value={draft.description} placeholder="مثال: ملصقات UV للأسطح الصلبة" /></div>
        {:else if tab === 'pricing'}
          {#if isDtf}<div class="cc-note">أسعار DTF (سعر المتر، الحد الأدنى، الجملة) تُضبط في قسم «الأسعار».</div>
          {:else}
            <div class="g2"><div class="f"><label>سعر المتر (دج)</label><input dir="ltr" inputmode="decimal" bind:value={draft.price_per_meter} /></div><div class="f"><label>الحد الأدنى (دج)</label><input dir="ltr" inputmode="decimal" bind:value={draft.min_order_amount} /></div></div>
            <label>أسعار الجملة</label>
            {#each draft.price_tiers as t, i}<div class="tier"><span class="small">من</span><input dir="ltr" inputmode="decimal" bind:value={t.min_m} /><span class="small">م ←</span><input dir="ltr" inputmode="decimal" bind:value={t.price} /><span class="small">دج/م</span><button class="btn quiet sm" on:click={() => { draft.price_tiers.splice(i, 1); draft = draft; }}>حذف</button></div>{/each}
            <button class="btn ghost sm" on:click={() => (draft.price_tiers = [...draft.price_tiers, { min_m: '', price: '' }])}>+ درجة</button>
          {/if}
          <div class="calc"><span>🧮</span><input dir="ltr" inputmode="decimal" bind:value={calcM} style="width:80px" /><span>م =</span><b>{da(calcTotal)}</b><span class="faint small">({da(ppmAt(+calcM || 0))}/م)</span></div>
        {:else if tab === 'options'}
          <div class="opt-row"><div><b>المادة واللون</b><span>يختار الزبون: ترانسبارون / مات / بريون، واللون للمات والبريون</span></div><label class="sw"><input type="checkbox" bind:checked={draft.has_material} /><i></i></label></div>
          <div class="opt-row col"><div><b>القصّ</b><span>آلة القصّ بعد الطباعة</span></div>
            <div class="seg">{#each [['none', 'بدون'], ['free_single', 'مجاني — لوجو واحد'], ['paid', 'مدفوع — سعر ثابت']] as [k, t]}<button class:on={draft.cut_mode === k} on:click={() => (draft.cut_mode = k)}>{t}</button>{/each}</div>
            {#if draft.cut_mode === 'paid'}<div class="f row" style="gap:8px"><label style="margin:0">سعر القصّ للطلبية</label><input dir="ltr" inputmode="decimal" style="width:120px" bind:value={draft.cut_fee} /><span>دج</span></div>{/if}
            {#if draft.cut_mode === 'free_single'}<span class="faint small">يظهر للزبون فقط إذا رفع ملفاً واحداً (أي طول منه).</span>{/if}
          </div>
        {:else}
          <p class="muted small">الآلات التي تطبع هذه الخدمة — طلبياتها تظهر في طابورها المشترك («أنا أعملها»).</p>
          {#each machines as mc (mc.id)}
            <label class="mrow"><input type="checkbox" checked={machinesOn.includes(mc.id)} on:change={e => (machinesOn = e.currentTarget.checked ? [...machinesOn, mc.id] : machinesOn.filter(x => x !== mc.id))} />
              <span class="grow"><b>{mc.name}</b><span class="faint small"> · {($machineSvcs[mc.id] || []).length} خدمات</span></span></label>
          {:else}<p class="faint">لا توجد آلات مفعّلة.</p>{/each}
          {#if !machinesOn.length}<div class="cc-note warn">لا توجد آلة لهذه الخدمة — طلبياتها لن تظهر لأي طابع.</div>{/if}
        {/if}
      </div>
      <aside class="ss-preview">
        <span class="faint tiny">معاينة — كما يراها الزبون</span>
        <div class="pv-svc"><span class="pv-ic">{draft.icon || '🖨️'}</span><b>{draft.name || '—'}</b><span class="accent small">{da(ppm || 0)} / م</span>{#if draft.description}<span class="faint tiny">{draft.description}</span>{/if}</div>
        {#if draft.has_material}<div class="pv-opts"><span class="faint tiny">نوع المادة</span><div>{#each MAT as t, i}<span class="chip-o" class:on={i === 1}>{t}</span>{/each}</div>
          <div>{#each ($svcColors || []).filter(c => c.active).slice(0, 6) as c}<span class="dot" style="background:{c.hex}" title={c.name}></span>{/each}</div></div>{/if}
        {#if draft.cut_mode !== 'none'}<div class="pv-cut">☐ ✂️ مع القصّ <span class="faint small">{draft.cut_mode === 'paid' ? '+ ' + da(num(draft.cut_fee) || 0) : 'مجاني'}</span></div>{/if}
        {#if !draft.active}<div class="cc-note warn">الخدمة متوقفة — لا يراها الزبون.</div>{/if}
      </aside>
    </div>
    {#if dirty}
      <div class="cc-save"><span>تغييرات غير محفوظة على <b>{draft.name}</b></span><div class="row" style="gap:8px"><button class="btn quiet" disabled={busy} on:click={() => { const v = list.find(x => x.id === draft.id); if (v) { draft = copy(v); machinesOn = [...machinesOrig]; } }}>تراجع</button><button class="btn" disabled={busy} on:click={save}><Icon name="check" size={18} /> {busy ? 'جارٍ الحفظ…' : 'حفظ'}</button></div></div>
    {/if}
  </div>
{/if}

<style>
  .ss-list { display: grid; gap: 10px; }
  .ss-card { display: flex; align-items: center; gap: 14px; padding: 14px 16px; text-align: right; border-radius: 16px; background: var(--card); border: 1px solid var(--line); transition: border-color .15s, transform .15s; }
  .ss-card:hover { border-color: var(--accent); transform: translateY(-1px); } .ss-card.off { opacity: .6; }
  .ss-ic { width: 52px; height: 52px; display: grid; place-items: center; font-size: 28px; border-radius: 15px; background: #2fa4631c; flex-shrink: 0; } .ss-ic.big { width: 44px; height: 44px; font-size: 24px; }
  .ss-price { color: var(--accent2, #6fd69b); font-weight: 700; font-size: 14px; }
  .ss-badges { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; } .ss-badges span { font-size: 11.5px; padding: 3px 8px; border-radius: 999px; background: var(--card2, #18241d); border: 1px solid var(--line); color: var(--muted); }
  .pill { font-size: 11px; padding: 3px 9px; border-radius: 999px; background: #44515a33; color: var(--muted); } .pill.on { background: #2fa46326; color: var(--accent3, #a2eac0); }
  .ss-go { color: var(--muted); font-size: 18px; }
  .ss-add { padding: 14px; border-radius: 16px; border: 2px dashed var(--line); color: var(--accent3, #a2eac0); font-weight: 700; background: transparent; }
  .ss-new { display: flex; gap: 8px; align-items: center; padding: 12px; border-radius: 16px; background: var(--card); border: 1px solid var(--accent); flex-wrap: wrap; }
  .ss-edit { display: grid; gap: 12px; }
  .ss-head { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; } .ss-head h3 { margin: 0; flex: 1; }
  .ss-tabs { display: flex; gap: 6px; padding: 5px; border-radius: 14px; background: var(--card); border: 1px solid var(--line); overflow-x: auto; }
  .ss-tabs button { flex: 1; padding: 10px 12px; border-radius: 10px; font-weight: 700; color: var(--muted); white-space: nowrap; } .ss-tabs button.on { background: #2fa46326; color: var(--accent3, #a2eac0); }
  .ss-body { display: grid; grid-template-columns: minmax(0, 1fr) 280px; gap: 12px; align-items: start; }
  .ss-form { padding: 18px; border-radius: 18px; background: var(--card); border: 1px solid var(--line); display: grid; gap: 10px; }
  .f { display: grid; gap: 4px; } .f label { margin: 0; } .g2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .tier { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; } .tier input { width: 90px; }
  .calc { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 10px 12px; border-radius: 12px; background: #2fa46314; border: 1px dashed #2fa46355; } .calc b { font-size: 18px; color: var(--accent2, #6fd69b); }
  .opt-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 0; border-top: 1px solid var(--line); } .opt-row:first-child { border-top: 0; }
  .opt-row.col { flex-direction: column; align-items: stretch; } .opt-row > div:first-child { display: grid; gap: 2px; } .opt-row span { color: var(--muted); font-size: 12.5px; }
  .seg { display: flex; gap: 6px; flex-wrap: wrap; } .seg button { padding: 9px 14px; border-radius: 12px; border: 1.5px solid var(--line); background: var(--card2, #18241d); font-weight: 700; } .seg button.on { border-color: var(--accent); background: #2fa46326; color: var(--accent3, #a2eac0); }
  .mrow { display: flex; align-items: center; gap: 10px; padding: 12px; border-radius: 12px; background: var(--card2, #18241d); border: 1px solid var(--line); cursor: pointer; margin: 0; } .mrow input { width: auto; }
  .ss-preview { position: sticky; top: var(--bar-top, 80px); padding: 16px; border-radius: 18px; background: linear-gradient(170deg, #173323, var(--card)); border: 1px solid var(--accent-line, #2f6b46); display: grid; gap: 10px; }
  .pv-svc { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 14px; border-radius: 14px; border: 1.5px solid var(--accent); background: #2fa46318; text-align: center; } .pv-ic { font-size: 30px; }
  .pv-opts { display: grid; gap: 6px; } .pv-opts > div { display: flex; gap: 5px; flex-wrap: wrap; } .chip-o { font-size: 11.5px; padding: 4px 9px; border-radius: 9px; border: 1px solid var(--line); } .chip-o.on { border-color: var(--accent); color: var(--accent3, #a2eac0); }
  .dot { width: 18px; height: 18px; border-radius: 50%; border: 1px solid #fff4; display: inline-block; }
  .pv-cut { font-size: 13px; }
  .cc-note { padding: 10px 12px; border-radius: 12px; background: var(--card2, #18241d); border: 1px solid var(--line); font-size: 13px; color: var(--muted); } .cc-note.warn { border-color: #fb923c66; color: #fdba74; }
  .sw { position: relative; width: 50px; height: 28px; cursor: pointer; flex-shrink: 0; margin: 0; } .sw input { opacity: 0; width: 0; height: 0; position: absolute; }
  .sw i { position: absolute; inset: 0; border-radius: 999px; background: #3a4a40; transition: background .2s; } .sw i::after { content: ''; position: absolute; top: 3px; right: 3px; width: 22px; height: 22px; border-radius: 50%; background: #fff; transition: transform .2s; }
  .sw input:checked + i { background: var(--accent, #2fa463); } .sw input:checked + i::after { transform: translateX(-22px); }
  .cc-save { position: sticky; bottom: 14px; z-index: 40; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 12px 16px; border-radius: 16px; background: #10251acc; backdrop-filter: blur(10px); border: 1px solid var(--accent); box-shadow: 0 14px 40px #000a; }
  @media (max-width: 900px) { .ss-body { grid-template-columns: 1fr; } .ss-preview { position: static; } }
  @media (max-width: 800px) { .cc-save { bottom: calc(84px + env(safe-area-inset-bottom)); } }
</style>
