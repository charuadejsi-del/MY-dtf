<script>
  // Factures mensuelles (admin + gérant uniquement) : clients « له فاتورة », brouillon modifiable, TVA facultative, reprise gratuite, verrouillage définitif.
  import { rpc, errMsg } from '../lib/sb.js';
  import { settings, toast } from '../lib/store.js';
  import { da, m, ymd, STATUS } from '../lib/fmt.js';
  import { invoicePrint } from '../lib/print.js';

  let clients = [], list = [], err = '', search = '', showAll = false, invoiceSearch='',invoiceFilter='all';
  $: invoiceRows=list.filter(v=>(invoiceFilter==='all'||v.status===invoiceFilter)&&[v.number,v.client].join(' ').toLowerCase().includes(invoiceSearch.toLowerCase()));
  let cur = null, d = null, busy = false;
  let newClient = '', newMonth = ymd(new Date()).slice(0, 7), newDate = '';
  let lineLabel = '', lineAmount = '', note = '';

  const dd = s => { if (!s) return '—'; const x = new Date(s); return `${String(x.getDate()).padStart(2, '0')}/${String(x.getMonth() + 1).padStart(2, '0')}/${x.getFullYear()}`; };
  const num = v => parseFloat(String(v ?? '').replace(',', '.'));

  async function load() {
    try { [clients, list] = await Promise.all([rpc('dtf_invoice_clients'), rpc('dtf_invoice_list', {})]); err = ''; }
    catch (e) { err = errMsg(e); }
  }
  load();

  $: enabled = clients.filter(c => c.invoice_enabled);
  $: shown = clients.filter(c => (showAll || c.invoice_enabled) && (!search || `${c.name || ''} ${c.phone || ''}`.toLowerCase().includes(search.toLowerCase())));

  async function toggle(c) {
    try { await rpc('dtf_set_invoice_enabled', { p_client: c.id, p_on: !c.invoice_enabled }); toast(!c.invoice_enabled ? 'أصبح لهذا الزبون فاتورة' : 'أُلغيت الفاتورة لهذا الزبون'); await load(); }
    catch (e) { toast(errMsg(e), true); }
  }
  async function open(id) {
    try { cur = id; d = await rpc('dtf_invoice_detail', { p_inv: id }); note = d.invoice.note || ''; }
    catch (e) { toast(errMsg(e), true); }
  }
  async function run(fn, args, ok) {
    busy = true;
    try { await rpc(fn, args); if (ok) toast(ok); if (cur) await open(cur); await load(); }
    catch (e) { toast(errMsg(e), true); }
    busy = false;
  }
  async function create() {
    if (!newClient) { toast('اختر الزبون', true); return; }
    busy = true;
    try {
      const id = await rpc('dtf_invoice_create', { p_client: newClient, p_period: newMonth + '-01', p_date: newDate || null });
      toast('أُنشئت الفاتورة'); await load(); await open(id);
    } catch (e) { toast(errMsg(e), true); }
    busy = false;
  }
  function addLine() {
    const a = num(lineAmount);
    if (!lineLabel.trim() || isNaN(a)) { toast('اكتب الوصف والمبلغ', true); return; }
    run('dtf_invoice_add_line', { p_inv: cur, p_label: lineLabel, p_amount: a }, 'أُضيف السطر').then(() => { lineLabel = ''; lineAmount = ''; });
  }
  function lock() {
    if (!confirm(`إقفال الفاتورة ${d.invoice.number} نهائياً؟ لن يمكن تعديلها بعد ذلك.`)) return;
    run('dtf_invoice_lock', { p_inv: cur }, 'أُقفلت الفاتورة نهائياً');
  }
  async function remove() {
    if (!confirm(`حذف المسودة ${d.invoice.number}؟ تعود طلبياتها غير مفوترة.`)) return;
    busy = true;
    try { await rpc('dtf_invoice_delete', { p_inv: cur }); toast('حُذفت المسودة'); cur = null; d = null; await load(); }
    catch (e) { toast(errMsg(e), true); }
    busy = false;
  }
  $: edit = d && d.invoice.status === 'draft';
</script>

{#if err}<div class="card"><p class="red">{err}</p></div>{/if}

{#if d}
  <div class="col">
    <div class="card">
      <div class="row" style="justify-content:space-between;flex-wrap:wrap;gap:8px">
        <div>
          <button class="btn quiet sm" on:click={() => { cur = null; d = null; }}>→ رجوع</button>
          <b style="font-size:20px;margin-inline-start:8px" dir="ltr">{d.invoice.number}</b>
          <span class="tag" class:on={!edit}>{edit ? 'مسودة' : 'مقفلة'}</span>
        </div>
        <div class="row" style="gap:6px">
          <button class="btn sm" on:click={() => invoicePrint(d, $settings)}>طباعة / PDF</button>
          {#if edit}
            <button class="btn sm" disabled={busy} on:click={lock}>إقفال نهائي</button>
            <button class="btn quiet sm red" disabled={busy} on:click={remove}>حذف المسودة</button>
          {/if}
        </div>
      </div>
      <div class="faint" style="margin-top:6px">{d.client.name} · <span dir="ltr">{d.client.phone || ''}</span> · الفترة {dd(d.invoice.period).slice(3)}</div>
      <div class="row" style="margin-top:10px;gap:10px;flex-wrap:wrap;align-items:center">
        <label class="row" style="gap:6px">تاريخ الفاتورة
          <input type="date" value={d.invoice.invoice_date} disabled={!edit}
            on:change={e => run('dtf_invoice_update', { p_inv: cur, p_date: e.target.value, p_tva: null, p_note: null }, 'حُفظ التاريخ')} /></label>
        <button class="btn sm" class:quiet={!d.invoice.tva_enabled} class:on={d.invoice.tva_enabled} disabled={!edit || busy}
          on:click={() => run('dtf_invoice_update', { p_inv: cur, p_date: null, p_tva: !d.invoice.tva_enabled, p_note: null }, d.invoice.tva_enabled ? 'أُطفئت الضريبة' : 'شُغّلت الضريبة')}>
          TVA {d.invoice.tva_rate}% : {d.invoice.tva_enabled ? 'مشغّلة' : 'مطفأة'}</button>
      </div>
    </div>

    <div class="card">
      <div class="section-title">الطلبيات · {d.orders.length}</div>
      {#each d.orders as o (o.order_id)}
        <div class="row" style="justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--line, #ffffff14);gap:8px;flex-wrap:wrap">
          <div>
            <b dir="ltr">MD{o.code}</b> <span class="faint tiny">{dd(o.created_at)} · {STATUS[o.status]?.[0] || o.status} · {m(o.meters)}</span>
            {#if o.duplicate}<span class="tag red">مكرّرة؟</span>{/if}
            {#if o.free_redo}<span class="tag">إعادة مجانية — لا تُحسب</span>{/if}
            {#if o.files}<div class="faint tiny">{o.files}</div>{/if}
          </div>
          <div class="row" style="gap:6px;align-items:center">
            <b class:faint={o.free_redo}>{da(o.amount)}</b>
            {#if edit}
              <button class="btn quiet sm" disabled={busy} on:click={() => run('dtf_invoice_set_free', { p_inv: cur, p_order: o.order_id, p_free: !o.free_redo })}>{o.free_redo ? 'احتسابها' : 'إعادة مجانية'}</button>
              <button class="btn quiet sm red" disabled={busy} on:click={() => run('dtf_invoice_remove_order', { p_inv: cur, p_order: o.order_id }, 'أُزيلت من الفاتورة')}>إزالة</button>
            {/if}
          </div>
        </div>
      {:else}<p class="faint">لا توجد طلبيات في هذه الفاتورة.</p>{/each}

      {#if d.lines.length}
        <div class="section-title" style="margin-top:12px">أسطر يدوية</div>
        {#each d.lines as l (l.id)}
          <div class="row" style="justify-content:space-between;padding:6px 0">
            <span>{l.label}</span>
            <span class="row" style="gap:6px"><b>{da(l.amount)}</b>
              {#if edit}<button class="btn quiet sm red" disabled={busy} on:click={() => run('dtf_invoice_remove_line', { p_line: l.id })}>حذف</button>{/if}</span>
          </div>
        {/each}
      {/if}

      {#if edit}
        <div class="row" style="margin-top:10px;gap:6px;flex-wrap:wrap">
          <input class="grow" bind:value={lineLabel} placeholder="سطر يدوي (وصف)" />
          <input style="width:120px" bind:value={lineAmount} inputmode="decimal" placeholder="المبلغ" />
          <button class="btn sm" disabled={busy} on:click={addLine}>إضافة سطر</button>
        </div>
      {/if}
    </div>

    <div class="card">
      <div class="section-title">المجموع</div>
      {#if d.invoice.tva_enabled}
        <div class="row" style="justify-content:space-between"><span>دون ضريبة (HT)</span><b>{da(d.totals.base)}</b></div>
        <div class="row" style="justify-content:space-between"><span>TVA {d.invoice.tva_rate}%</span><b>{da(d.totals.tva)}</b></div>
      {/if}
      <div class="row" style="justify-content:space-between;font-size:18px"><span>{d.invoice.tva_enabled ? 'مع الضريبة (TTC)' : 'المجموع'}</span><b>{da(d.totals.total)}</b></div>
      <div class="row" style="justify-content:space-between"><span>المدفوع</span><b>{da(d.totals.paid)}</b></div>
      <div class="row" style="justify-content:space-between"><span>الباقي</span><b class:red={d.totals.remaining > 0}>{da(d.totals.remaining)}</b></div>
      {#if edit}
        <textarea style="width:100%;margin-top:10px" rows="2" bind:value={note} placeholder="ملاحظة على الفاتورة"></textarea>
        <button class="btn quiet sm" disabled={busy} on:click={() => run('dtf_invoice_update', { p_inv: cur, p_date: null, p_tva: null, p_note: note }, 'حُفظت الملاحظة')}>حفظ الملاحظة</button>
      {:else if d.invoice.note}<p class="faint">{d.invoice.note}</p>{/if}
    </div>

    {#if edit && d.candidates.length}
      <div class="card">
        <div class="section-title">طلبيات أخرى غير مفوترة لهذا الزبون (أي تاريخ) · {d.candidates.length}</div>
        {#each d.candidates as o (o.order_id)}
          <div class="row" style="justify-content:space-between;padding:6px 0">
            <span><b dir="ltr">MD{o.code}</b> <span class="faint tiny">{dd(o.created_at)}</span></span>
            <span class="row" style="gap:6px"><b>{da(o.amount)}</b>
              <button class="btn quiet sm" disabled={busy} on:click={() => run('dtf_invoice_add_order', { p_inv: cur, p_order: o.order_id }, 'أُضيفت للفاتورة')}>إضافة</button></span>
          </div>
        {/each}
      </div>
    {/if}
  </div>
{:else}
  <div class="em-kpis" style="margin-bottom:14px">{#each [['الفواتير',list.length],['المسودات',list.filter(v=>v.status==='draft').length],['المقفلة',list.filter(v=>v.status==='locked').length],['إجمالي القائمة',da(list.reduce((s,v)=>s+(+v.total||0),0))]] as k}<div class="em-kpi"><span>{k[0]}</span><b>{k[1]}</b></div>{/each}</div>
  <div class="grid g2 stack em-invoice-layout">
    <div class="col">
      <div class="card">
        <div class="section-title">فاتورة جديدة</div>
        {#if enabled.length}
          <div class="col" style="gap:8px">
            <select bind:value={newClient}>
              <option value="">— اختر الزبون —</option>
              {#each enabled as c}<option value={c.id}>{c.name} {c.open_orders ? `· ${c.open_orders} غير مفوترة` : ''}</option>{/each}
            </select>
            <label class="row" style="gap:6px">الشهر <input type="month" bind:value={newMonth} /></label>
            <label class="row" style="gap:6px">تاريخ الفاتورة <input type="date" bind:value={newDate} /> <span class="faint tiny">(فارغ = آخر الشهر)</span></label>
            <button class="btn" disabled={busy} on:click={create}>إنشاء — تُضاف طلبيات الشهر غير المفوترة تلقائياً</button>
          </div>
        {:else}<p class="faint">لا يوجد زبون «له فاتورة» بعد — فعّله من القائمة أدناه.</p>{/if}
      </div>
      <div class="card">
        <div class="row" style="justify-content:space-between">
          <div class="section-title">الزبائن · من له فاتورة</div>
          <button class="btn quiet sm" class:on={showAll} on:click={() => (showAll = !showAll)}>{showAll ? 'من لهم فاتورة فقط' : 'كل الزبائن'}</button>
        </div>
        <input style="width:100%;margin:6px 0" bind:value={search} placeholder="بحث بالاسم أو الهاتف" />
        {#each shown as c (c.id)}
          <div class="row" style="justify-content:space-between;padding:6px 0">
            <span>{c.name} <span class="faint tiny" dir="ltr">{c.phone || ''}</span></span>
            <button class="btn sm" class:quiet={!c.invoice_enabled} class:on={c.invoice_enabled} on:click={() => toggle(c)}>{c.invoice_enabled ? 'له فاتورة ✓' : 'تفعيل الفاتورة'}</button>
          </div>
        {:else}<p class="faint">{showAll ? 'لا يوجد زبائن.' : 'اضغط «كل الزبائن» لاختيار من له فاتورة.'}</p>{/each}
      </div>
    </div>
    <div class="col">
      <div class="card">
        <div class="section-title">سجل الفواتير · {invoiceRows.length}</div>
        <div class="row wrap"><input class="grow" bind:value={invoiceSearch} placeholder="رقم الفاتورة أو الزبون"/><select style="width:auto" bind:value={invoiceFilter}><option value="all">الكل</option><option value="draft">مسودة</option><option value="locked">مقفلة</option></select></div>
        <div class="table-wrap"><table><thead><tr><th>الفاتورة</th><th>الزبون</th><th>التاريخ</th><th>الطلبيات</th><th>الإجمالي</th><th>الحالة</th></tr></thead><tbody>{#each invoiceRows as v(v.id)}<tr><td><button class="btn quiet sm" on:click={()=>open(v.id)}>{v.number}</button></td><td>{v.client}</td><td>{dd(v.invoice_date)}</td><td>{v.orders}</td><td><b>{da(v.total)}</b></td><td><span class="chip c-{v.status==='locked'?'green':'gray'}">{v.status==='locked'?'مقفلة':'مسودة'}</span></td></tr>{:else}<tr><td colspan="6" class="empty">لا توجد فواتير مطابقة</td></tr>{/each}</tbody></table></div>
      </div>
    </div>
  </div>
{/if}
