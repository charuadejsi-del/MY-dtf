<script>
  // Fournisseurs : achats (entrent en stock), paiements et dette de l'atelier envers chacun.
  import { rpc, errMsg } from '../lib/sb.js';
  import { liveTick, toast, me, openModal } from '../lib/store.js';
  import PurchaseOptions from './PurchaseOptions.svelte';
  import SupplierCatalog from '../components/SupplierCatalog.svelte';
  import { da, dt } from '../lib/fmt.js';
  import {materials} from '../lib/purchaseCatalog.js';
  import SupplierCheques from '../components/SupplierCheques.svelte';
  let invoices=[],invoiceError='',invoiceSeq=0;
  async function loadInvoices(id){const seq=++invoiceSeq;try{const data=await rpc('dtf_material_invoice_list',{p_supplier:id});if(seq===invoiceSeq&&sel?.id===id){invoices=data;invoiceError='';}}catch(e){if(seq===invoiceSeq&&sel?.id===id)invoiceError=errMsg(e)}}

  const KIND = { film: 'فيلم (رولوات)', ink: 'حبر (لتر)', powder: 'بودرة (كغ)', other: 'أخرى' };
  let board = null, err = '', busy = false, sel = null, detail = null,supplierSearch='',supplierFilter='all';
  $: supplierRows=(board?.suppliers||[]).filter(s=>(supplierFilter==='all'||(supplierFilter==='active'?s.active:+s.debt>0))&&[s.name,s.phone,s.address].join(' ').toLowerCase().includes(supplierSearch.toLowerCase()));
  let form = null;            // fiche fournisseur (ajout / modification)
  let buy = null, pay = null, treasury=null, payRequest=null; // formulaires
  async function load() {
    try { treasury=await rpc('dtf_treasury_report');board = await rpc('dtf_suppliers_board'); err = ''; if (sel) { sel = board.suppliers.find(s => s.id === sel.id) || null; if (sel) {const id=sel.id;detail = await rpc('dtf_supplier_detail', { p_supplier: id });void loadInvoices(id);} } }
    catch (e) { err = errMsg(e); }
  }
  $: $liveTick, load();
  async function open(s) { sel = s; detail = null; invoices=[]; invoiceError=''; void loadInvoices(s.id); try { detail = await rpc('dtf_supplier_detail', { p_supplier: s.id }); } catch (e) { toast(errMsg(e), true); } }
  const num = v => parseFloat(String(v ?? '').replace(',', '.'));
  async function run(fn, ok) { busy = true; try { await fn(); toast(ok); await load(); return true; } catch (e) { toast(errMsg(e), true); return false; } finally { busy = false; } }
  async function saveForm() {
    if (await run(() => rpc('dtf_supplier_save', { p_id: form.id || null, p_name: form.name, p_phone: form.phone, p_address: form.address, p_note: form.note, p_active: form.active !== false }), 'حُفظ المورّد')) form = null;
  }
  async function saveBuy() {
    const total = num(buy.total), paid = buy.paid === '' ? 0 : num(buy.paid);
    if (await run(() => rpc('dtf_supplier_purchase', { p_supplier: sel.id, p_kind: buy.kind, p_qty: num(buy.qty) || 0, p_total: total, p_paid: paid,
      p_length_m: buy.kind === 'film' ? num(buy.length) : null, p_label: buy.label, p_note: buy.note }), 'سُجّل الشراء ودخل المخزون')) buy = null;
  }
  async function savePay(){if(busy||!pay)return;const value=num(pay.amount);if(!(value>0))return;if(treasury?.configured&&$me?.role==='admin'){if(!pay.method||(pay.method==='cash'&&!pay.account)){toast('حدد مصدر وطريقة الدفع',true);return;}const args={p_kind:'supplier',p_target:sel.id,p_amount:value,p_note:pay.note,p_method:pay.method,p_account:pay.method==='cash'?pay.account:null};const key=JSON.stringify(args);if(!payRequest||payRequest.key!==key)payRequest={key,id:crypto.randomUUID()};if(await run(()=>rpc('dtf_treasury_source_pay',{...args,p_request:payRequest.id}),'سُجّلت الدفعة')){payRequest=null;pay=null;}}else if(await run(()=>rpc('dtf_supplier_pay',{p_supplier:sel.id,p_amount:value,p_note:pay.note}),treasury?.configured?'سُجلت الدفعة؛ تحتاج تسوية من المدير':'سُجّلت الدفعة'))pay=null;}
</script>

{#if err}<div class="card"><p class="red">{err}</p></div>{/if}
{#if board}
  <div class="em-kpis" style="margin-bottom:14px">{#each [['الموردون',board.suppliers.length],['النشطون',board.suppliers.filter(s=>s.active).length],['المشتريات',da(board.suppliers.reduce((n,s)=>n+(+s.purchased||0),0))],['الديون',da(board.debt_total)]] as k}<div class="em-kpi"><span>{k[0]}</span><b>{k[1]}</b></div>{/each}</div>
  <div class="grid g2 stack em-supplier-layout">
    <div class="col">
      <div class="card">
        <div class="row between">
          <div><div class="faint tiny">ديونك لكل الموردين</div><b class:red={board.debt_total > 0} style="font-size:22px">{da(board.debt_total)}</b></div>
          <button class="btn" on:click={() => (form = { name: '', phone: '', address: '', note: '' })}>إضافة مورّد</button>
        </div>
      </div>
      <div class="card">
        <div class="section-title">الموردون · {supplierRows.length}</div><div class="row wrap"><input class="grow" bind:value={supplierSearch} placeholder="بحث عن مورد"/><select bind:value={supplierFilter} style="width:auto"><option value="all">الكل</option><option value="active">النشطون</option><option value="debt">عليهم مستحقات</option></select></div>
        {#each supplierRows as s (s.id)}
          <button class="item row between" class:on={sel?.id === s.id} class:off={!s.active} on:click={() => open(s)}>
            <span><b>{s.name}</b><br /><span class="tiny faint" dir="ltr">{s.phone || ''}</span></span>
            <span style="text-align:end"><span class="tiny faint">الدَّين</span><br /><b class:red={s.debt > 0}>{da(s.debt)}</b></span>
          </button>
        {:else}<div class="empty">لا يوجد موردون بعد</div>{/each}
      </div>
    </div>

    <div class="col">
      {#if sel}
        <div class="card">
          <div class="row between">
            <div><h2 style="margin:0">{sel.name}</h2>
              {#if sel.phone}<a class="small" dir="ltr" href="tel:{sel.phone}">{sel.phone}</a>{/if}
              {#if sel.address}<div class="small muted">{sel.address}</div>{/if}</div>
            <button class="btn quiet sm" on:click={() => (form = { ...sel })}>تعديل</button>
          </div>
          <div class="grid g3" style="margin-top:10px">
            <div class="tile"><div class="faint tiny">المشتريات</div><b>{da(sel.purchased)}</b></div>
            <div class="tile"><div class="faint tiny">المدفوع</div><b>{da(sel.paid)}</b></div>
            <div class="tile"><div class="faint tiny">الدَّين</div><b class:red={sel.debt > 0}>{da(sel.debt)}</b></div>
          </div>
          <SupplierCatalog supplier={sel.id}/><div class="row wrap" style="margin-top:10px"><button class="btn grow" on:click={()=>openModal(PurchaseOptions,{initialSupplier:sel.id})}>شراء حسب نوع المادة</button>
            <button class="btn quiet grow" on:click={() => (buy = { kind: 'film', qty: '', length: '100', total: '', paid: '', label: '', note: '' })}>تسجيل شراء</button>
            {#if sel.debt > 0}<button class="btn quiet grow" on:click={() => (pay = { amount: String(+sel.debt), note: '', method:'cash', account:'' })}>تسجيل دفعة</button>{/if}
          </div>
        </div>
        <div class="card">
          <div class="section-title">السجل</div>
          {#if invoiceError}<p class="small red">{invoiceError}</p>{/if}{#each invoices as inv(inv.purchase_id)}<details class="tile" style="margin-bottom:8px"><summary>{inv.result.invoice_no} · {inv.invoice_date} · {da(inv.result.total)} · {inv.result.lines.length} مواد</summary><div class="small muted">{inv.invoice_ref||''} · المدفوع عند الشراء {da(inv.result.paid)} · الباقي عند الشراء {da(inv.result.remaining)}</div>{#each inv.result.lines as line}<div class="row between small"><span>{materials.find(m=>m.id===line.material)?.name||line.material} · {line.qty} × {line.pack}</span><b>{da(line.qty*line.price)}</b></div>{/each}</details>{/each}
          {#if !detail}<div class="empty">…</div>{:else}
            {#each detail.history as h}
              <div class="item row between small">
                {#if h.type === 'purchase'}
                  <span>{dt(h.at)} · شراء {KIND[h.kind] || h.kind}{h.qty ? ` · ${+h.qty}${h.kind === 'film' && h.length_m ? ` × ${+h.length_m} م` : ''}` : ''}{h.label ? ' · ' + h.label : ''}{h.paid > 0 ? ` · دُفع ${da(h.paid)}` : ''}</span>
                  <b>{da(h.total)}</b>
                {:else}
                  <span>{dt(h.at)} · دفعة{h.note ? ' · ' + h.note : ''}</span><b class="green">− {da(h.amount)}</b>
                {/if}
              </div>
            {:else}<div class="empty">لا توجد حركات</div>{/each}
          {/if}
        </div>
      {:else}<div class="card"><div class="empty">اختر مورّداً لرؤية مشترياته ودَينه</div></div>{/if}
    </div>
  </div><details class="card emerald-config"><summary>شيكات الموردين</summary><SupplierCheques/></details>
{/if}

{#if form}
  <div class="modal-back" on:click|self={() => (form = null)}>
    <div class="card modal">
      <h3>{form.id ? 'تعديل المورّد' : 'مورّد جديد'}</h3>
      <label>الاسم</label><input bind:value={form.name} />
      <label>الهاتف</label><input dir="ltr" bind:value={form.phone} />
      <label>العنوان</label><input bind:value={form.address} />
      <label>ملاحظة</label><input bind:value={form.note} />
      {#if form.id}<label class="row"><input type="checkbox" bind:checked={form.active} style="width:auto" /> نشِط</label>{/if}
      <div class="row" style="margin-top:10px"><button class="btn grow" disabled={busy} on:click={saveForm}>حفظ</button><button class="btn quiet" on:click={() => (form = null)}>إلغاء</button></div>
    </div>
  </div>
{/if}
{#if buy}
  <div class="modal-back" on:click|self={() => (buy = null)}>
    <div class="card modal">
      <h3>شراء من {sel.name}</h3>
      <label>النوع</label>
      <select bind:value={buy.kind}>{#each Object.entries(KIND) as [k, t]}<option value={k}>{t}</option>{/each}</select>
      {#if buy.kind === 'film'}
        <div class="grid g2"><div><label>عدد الرولوات</label><input dir="ltr" inputmode="numeric" bind:value={buy.qty} /></div><div><label>طول الرولو (م)</label><input dir="ltr" inputmode="decimal" bind:value={buy.length} /></div></div>
      {:else}
        <label>الكمية {buy.kind === 'ink' ? '(لتر)' : buy.kind === 'powder' ? '(كغ)' : ''}</label><input dir="ltr" inputmode="decimal" bind:value={buy.qty} />
      {/if}
      {#if buy.kind === 'other'}<label>ماذا اشتريت؟</label><input bind:value={buy.label} />{/if}
      <div class="grid g2"><div><label>المبلغ الإجمالي (دج)</label><input dir="ltr" inputmode="decimal" bind:value={buy.total} /></div><div><label>المدفوع الآن (دج)</label><input dir="ltr" inputmode="decimal" bind:value={buy.paid} placeholder="0" /></div></div>
      <p class="tiny faint">الباقي يُسجَّل دَيناً عليك لهذا المورّد. الفيلم والحبر والبودرة تدخل المخزون تلقائياً.</p>
      <label>ملاحظة</label><input bind:value={buy.note} />
      <div class="row" style="margin-top:10px"><button class="btn grow" disabled={busy} on:click={saveBuy}>تسجيل</button><button class="btn quiet" on:click={() => (buy = null)}>إلغاء</button></div>
    </div>
  </div>
{/if}
{#if pay}
  <div class="modal-back" on:click|self={() => (pay = null)}>
    <div class="card modal">
      <h3>دفعة لـ {sel.name}</h3>
      <p class="small muted">الدَّين الحالي {da(sel.debt)}</p>
      <label>المبلغ (دج)</label><input dir="ltr" inputmode="decimal" bind:value={pay.amount} />
      {#if treasury?.configured&&$me?.role==='admin'}<label>طريقة الدفع</label><select bind:value={pay.method}><option value="cash">نقداً</option><option value="transfer">تحويل</option><option value="other">أخرى</option></select>{#if pay.method==='cash'}<label>مصدر المال</label><select bind:value={pay.account}><option value="">اختر الخزنة</option>{#each treasury.accounts as a}<option value={a.code}>{a.label}</option>{/each}</select>{/if}{/if}<label>ملاحظة</label><input bind:value={pay.note} />
      <div class="row" style="margin-top:10px"><button class="btn grow" disabled={busy} on:click={savePay}>تأكيد</button><button class="btn quiet" on:click={() => (pay = null)}>إلغاء</button></div>
    </div>
  </div>
{/if}

<style>
  .item { width: 100%; background: none; border: 0; border-bottom: 1px solid var(--line); padding: 10px 4px; color: inherit; font: inherit; text-align: start; cursor: pointer; }
  .item.on { background: var(--card2); border-radius: 10px; }
  .item.off { opacity: .55; }
  .tile { background: var(--card2); border: 1px solid var(--line2); border-radius: 12px; padding: 8px; }
  .between { justify-content: space-between; }
  .green { color: #34D399; }
  .modal-back { position: fixed; inset: 0; background: rgba(0,0,0,.55); display: grid; place-items: center; z-index: 60; padding: 16px; }
  .modal { width: min(460px, 100%); max-height: 90vh; overflow: auto; }
  label { display: block; margin-top: 8px; }
</style>
