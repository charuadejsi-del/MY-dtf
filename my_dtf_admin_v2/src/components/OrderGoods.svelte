<script>
  // Articles de la commande : quantité, prix d'impression et de pressage à la pièce. Modifiables par l'admin avant l'impression.
  import { rpc, errMsg } from '../lib/sb.js';
  import { toast, liveTick } from '../lib/store.js';
  import { da, num } from '../lib/fmt.js';
  import { normalizeNumericText } from '../lib/numericInput.js';
  export let o, items = [], admin = false, onDone = () => {};
  let edit = false, f = {}, busy = false, err = '';
  $: open = ['new', 'in_design', 'ready_to_print'].includes(o.status) && !o.print_started_at;
  $: press = items.filter(x => x.press_required).reduce((a, x) => a + +x.quantity, 0);
  const val = s => { const t = normalizeNumericText(String(s)).replace(',', '.').trim(); return /^\d+(\.\d{0,2})?$/.test(t) ? +t : NaN; };
  const start = () => { f = Object.fromEntries(items.map(x => [x.id, { q: String(+x.quantity), i: String(+x.print_price), p: String(+x.press_price) }])); err = ''; edit = true; };
  const one = x => +x.article_price + +x.print_price + +x.press_price;
  $: rows = edit ? items.map(x => ({ id: x.id, quantity: val(f[x.id]?.q), print_price: val(f[x.id]?.i), press_price: x.press_required ? val(f[x.id]?.p) : 0, article: +x.article_price, x })) : [];
  $: bad = rows.some(r => !(Number.isInteger(r.quantity) && r.quantity >= 1) || !Number.isFinite(r.print_price) || !Number.isFinite(r.press_price));
  $: changed = rows.some(r => r.quantity !== +r.x.quantity || r.print_price !== +r.x.print_price || r.press_price !== +r.x.press_price);
  $: before = items.reduce((a, x) => a + x.quantity * one(x), 0); $: after = rows.reduce((a, r) => a + r.quantity * (r.article + r.print_price + r.press_price), 0);
  $: more = edit && !bad ? rows.filter(r => r.x.origin === 'customer' && r.quantity > +r.x.quantity) : [];
  async function save() {
    if (busy || bad || !changed) return; busy = true; err = '';
    try { const r = await rpc('dtf_order_items_set', { p_order: o.id, p_items: rows.map(({ id, quantity, print_price, press_price }) => ({ id, quantity, print_price, press_price })), p_apply: true }); toast('حُفظت السلع، المجموع ' + da(r.amount)); edit = false; liveTick.update(n => n + 1); onDone(); }
    catch (e) { err = errMsg(e); } busy = false;
  }
</script>
<div class="bx"><b>سلع الطلبية</b>{#if press}<p class="pr">فيها الضغط، {num(press)} قطعة. بعد الطباعة تذهب إلى الضغط.</p>{/if}
  {#each items as x (x.id)}<div class="it"><p>{x.product_name}، {x.variant_name}، {num(x.quantity)}، {x.origin === 'customer' ? 'سلعة الزبون' : 'سلعة الورشة'}</p>
    {#if edit && f[x.id]}<div class="ed"><label>العدد<input inputmode="numeric" dir="ltr" bind:value={f[x.id].q}/></label><label>طباعة الحبة (دج)<input inputmode="decimal" dir="ltr" bind:value={f[x.id].i}/></label>{#if x.press_required}<label>ضغط الحبة (دج)<input inputmode="decimal" dir="ltr" bind:value={f[x.id].p}/></label>{/if}</div>
    {:else if admin}<small>{+x.article_price > 0 ? 'السلعة ' + da(x.article_price) + '، ' : ''}الطباعة {da(x.print_price)}، {x.press_required ? 'الضغط ' + da(x.press_price) : 'بدون ضغط'}، المجموع {da(x.quantity * one(x))}</small>{/if}</div>{/each}
  {#if edit}<p class="tt">{bad ? 'صحّح الأرقام المكتوبة' : changed ? `المجموع الجديد ${da(after)}، كان ${da(before)}` : 'غيّر العدد أو السعر ثم احفظ'}</p>
    {#if more.length}<p class="wn">سلع الزبون: تأكد أنك استلمت العدد الجديد قبل الحفظ.</p>{/if}{#if err}<p class="wn" role="alert">{err}</p>{/if}
    <div class="ac"><button type="button" class="ok" disabled={busy || bad || !changed} on:click={save}>{busy ? 'لحظة…' : 'حفظ'}</button><button type="button" disabled={busy} on:click={() => (edit = false)}>إلغاء</button></div>
  {:else if admin && open}<div class="ac"><button type="button" on:click={start}>تعديل العدد والأسعار</button></div>
  {:else if admin && !['cancelled', 'rejected'].includes(o.status)}<small>بدأت الطباعة، لا يمكن تغيير العدد والأسعار.</small>{/if}</div>
<style>
  .bx { padding: 13px 16px; border: 1px solid #24372B; border-radius: 18px; background: #131F18; } p { margin: 4px 0 0; font-size: 15px; color: #C3D1C9; } small { display: block; font-size: 14px; color: #A6B7AD; } .pr { color: #FFD08A; } .it { padding: 6px 0; } .it + .it { border-top: 1px solid #24372B; }
  .ed { display: grid; grid-template-columns: repeat(auto-fit, minmax(96px, 1fr)); gap: 8px; margin-top: 6px; } label { margin: 0; font-size: 14px; } input { width: 100%; min-width: 0; margin-top: 3px; text-align: center; font-size: 17px; } .tt { font-weight: 600; color: #EEF4F0; } .wn { color: #FFE0C4; }
  .ac { display: flex; gap: 8px; margin-top: 10px; } .ac button { flex: 1; min-height: 46px; padding: 0 16px; border-radius: 23px; background: #1D3A2A; color: #C6F2D8; font-weight: 600; text-align: center; } .ac .ok { background: #5CC98A; color: #04140B; } .ac button:disabled { opacity: .5; cursor: not-allowed; }
</style>
