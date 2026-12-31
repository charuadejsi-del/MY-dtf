<script>
  // Encaissement d'un client : son reçu, ce qu'il donne, la monnaie, puis un seul bouton (payer et remettre).
  import { rpc, errMsg } from '../lib/sb.js';
  import { me, toast, settings, isMgr } from '../lib/store.js';
  import { m, dt, STATUS } from '../lib/fmt.js';
  import { METHOD, showCode, orderSlips, paymentReceipt } from '../lib/print.js';
  import { printManual } from '../lib/manualPrint.js';
  import { printGroupBon } from '../lib/groupBon.js';
  import { openSmartDrawer } from '../lib/smartDrawer.js';
  import { confirmAction, moneyCents } from '../lib/smartInput.js';
  import { openOrder } from '../lib/openOrder.js';
  import { lines, canPick, plan, action, rest, cash, plain, cents, giveBack, isReady, isDebt, goodsOut, reserved, discountOf, ordersText, ordersObj } from '../lib/counterDesk.js';
  import { lightMotion } from '../lib/lightMotion.js';
  import { normalizeNumericText } from '../lib/numericInput.js';
  import Icon from './Icon.svelte';
  export let b; export let on = {}; export let drawer = 'open'; export let solo = false;
  export let onClose = () => {}; export let onSold = () => {}; export let onChange = () => {}; export let onTill = () => {}; export let onHold = () => {};
  const KEY = 'mydtf.counter.print', BILLS = [[2000, '#4E6FA8', '#2B3F66', '#1B2A47'], [1000, '#A8584A', '#6B3027', '#451D17'], [500, '#7A5BA8', '#4A3470', '#2F204A'], [200, '#A87A35', '#694A1B', '#43300F'], [100, '#4C8F7A', '#2A5648', '#193A30'], [50, '#76828A', '#48525A', '#2D353B']];
  const saved = () => { try { return localStorage.getItem(KEY) !== '0'; } catch (_) { return true; } };
  let amt = null, got = '', stack = [], method = 'cash', note = '', noteOn = false, take = true, print = saved(), open = solo ? lines(b)[0]?.id : '', busy = false, job = null, error = '', out = false;
  $: admin = $me?.role === 'admin'; $: all = lines(b);
  // Remise : on écrit le nouveau total ou le pourcentage, l'autre se calcule.
  let offOn = false, offBy = '', offText = '';
  $: full = plan(b, on).full; $: off = !offOn || !offText.trim() ? 0 : offBy === 'pct' ? discountOf(full, { pct: +normalizeNumericText(offText).replace(',', '.').trim() }) : discountOf(full, { total: moneyCents(offText) });
  $: p = plan(b, on, amt === null ? null : amt.trim() === '' ? 0 : moneyCents(amt), take, off);
  const setOff = (by, v) => { offBy = by; offText = v; amt = null; };
  const pctText = (o, f) => (f > 0 && o > 0 ? String(+(o / f * 100).toFixed(1)) : '');
  $: rec = got.trim() ? moneyCents(got) : null; $: isCash = method === 'cash';
  $: act = action(p, { method, received: rec, drawer: drawer === 'open' });
  $: more = all.filter(o => canPick(o, b) && !on[o.id]); $: diff = rec === null ? null : rec - p.pay;
  $: bins = [...new Set(all.flatMap(o => o.bins?.green || []))]; $: red = [...new Set(all.filter(o => isReady(o) && !o.bins?.green?.length).flatMap(o => o.bins?.red || []))];
  $: payable = all.some(o => canPick(o, b)); $: canGive = b.group ? b.group.ready : p.picked.some(isReady);
  const clear = () => { offOn = false; offText = ''; amt = null; got = ''; stack = []; };
  const flip = o => { if (job || !canPick(o, b)) return; on = { ...on, [o.id]: !on[o.id] }; amt = null; };
  const addAll = () => { on = { ...on, ...Object.fromEntries(more.map(o => [o.id, true])) }; amt = null; };
  const bill = v => { const base = moneyCents(got); got = plain((Number.isSafeInteger(base) ? base : 0) + v * 100); stack = [...stack, v]; };
  const undo = () => { if (stack.length) { got = plain(Math.max(0, moneyCents(got) - stack.at(-1) * 100)); stack = stack.slice(0, -1); if (!stack.length && got === '0') got = ''; } else got = ''; };
  const flipPrint = () => { print = !print; try { localStorage.setItem(KEY, print ? '1' : '0'); } catch (_) {} };
  async function go() {
    if (busy) return;
    if (!job) {
      if (!act.ok) return;
      if (p.debt && !await confirmAction(`سيأخذ الزبون ${ordersObj(p.give.length)} ويبقى عليه ${cash(p.debt)}. متأكد؟`)) return;
      if (p.goods.length && !await confirmAction(`هل أعدت للزبون كل سلعه؟ (${p.goods.map(i => `${i.product_name} × ${i.customer_received - i.customer_returned}`).join('، ')})`)) return;
      if (p.off && !await confirmAction(`تخفيض ${cash(p.off)}: من ${cash(p.full)} إلى ${cash(p.due)}. متأكد؟`)) return;
      job = { off: p.off, cuts: p.off ? { lines: p.picked.filter(o => p.cut[o.id]).map(o => ({ id: o.id, amount: p.cut[o.id] / 100, rest: rest(o) / 100 })), request: crypto.randomUUID() } : null, parts: p.parts.map(x => ({ ...x, request: crypto.randomUUID() })), give: p.give, group: p.group, method, note: note.trim(), pay: p.pay, change: isCash && diff > 0 ? diff : 0, debt: p.debt, print, orders: p.picked }; onHold(b); // la liste se relit pendant l'encaissement : ce client reste affiché
    }
    busy = true; error = ''; const cards = new Map(job.orders.map(o => [o.id, o]));
    try {
      if (job.cuts && !job.cuts.done) { job.cuts.done = await rpc('dtf_counter_discount', { p_lines: job.cuts.lines, p_request: job.cuts.request }); }
      for (const c of job.cuts?.done || []) cards.set(c.id, c);
      for (const x of job.parts) {
        if (x.card) { cards.set(x.id, x.card); continue; }
        x.card = await rpc('dtf_treasury_customer_pay', { p_kind: 'counter', p_target: x.id, p_amount: x.cents / 100, p_method: job.method, p_note: job.note, p_request: x.request }); cards.set(x.id, x.card);
        if (job.method === 'cash' && !job.opened) { job.opened = true; openSmartDrawer('payment', x.request); }
      }
    } catch (e) {
      const n = job.parts.filter(x => x.card).length, head = !n && job.cuts?.done ? 'سُجّل التخفيض، ولم يُسجَّل الدفع. ' : n ? `سُجّل دفع ${n} من ${job.parts.length}، ثم توقف التسجيل. ` : '';
      // Le serveur a répondu non : rien d'enregistré pour cette ligne. Sans réponse : on garde le même numéro d'opération.
      if (e?.code) { job = null; onHold(null); clear(); error = head + errMsg(e); } else { job = { ...job, stuck: true }; error = head + errMsg(e); }
      busy = false; onChange(); return;
    }
    let fail = '', given = [];
    try {
      if (job.group) { await rpc('dtf_group_deliver', { p_group: job.group }); given = job.give; }
      else for (const o of job.give) {
        const back = goodsOut(o); if (back.length) await rpc('dtf_counter_confirm_return', { p_order: o.id, p_items: back.map(i => ({ id: i.id, quantity: i.customer_received })) });
        cards.set(o.id, await rpc('dtf_counter_deliver', { p_order: o.id })); given.push(o);
      }
    } catch (e) { fail = errMsg(e); }
    const j = job, paid = j.parts.length ? { amount: j.pay / 100, method: j.method, note: j.note, by: $me?.full_name, created_at: new Date().toISOString(), ids: j.parts.map(x => x.card.payment_id).filter(Boolean) } : null; job = null; busy = false;
    if (fail) { onHold(null); clear(); error = (paid ? 'الدفع محفوظ. ' : '') + (given.length ? `سُلّمت ${ordersText(given.length)}، ثم توقف التسليم: ` : 'لم يُسجَّل التسليم: ') + fail; onChange(); return; }
    toast(!paid ? 'سُجّل التسليم' : given.length ? 'سُجّل الدفع والتسليم' : 'سُجّل الدفع');
    if (!lightMotion()) { out = true; await new Promise(r => setTimeout(r, 420)); }
    onHold(null);
    const touched = [...new Set([...j.parts.map(x => x.id), ...given.map(o => o.id)])];
    onSold({ name: b.name, pay: j.pay, change: j.change, back: giveBack(j.change), given: given.length, debt: given.length ? j.debt : 0, paid, print: j.print, orders: touched.map(id => cards.get(id) || all.find(o => o.id === id)).filter(Boolean)});
  }
  async function discard() { if (!await confirmAction('إلغاء هذه المحاولة وإعادة قراءة الطلبيات؟ تحقق من الدفعات المسجلة قبل إعادة الدفع.')) return; job = null; onHold(null); error = ''; clear(); onChange(); }
  async function step(fn, done) { if (busy) return; busy = true; error = ''; try { await fn(); if (done) toast(done); onChange(); } catch (e) { error = errMsg(e); } busy = false; }
  const slip = o => step(async () => { if (await orderSlips([o], $settings)) await rpc('dtf_counter_label_printed', { p_order: o.id }); });
  const credit = v => step(async () => { await rpc('dtf_set_credit_allowed', { p_client: b.client_id, p_allowed: v }); }, v ? 'سُمح لهذا الزبون بالدَّين' : 'أُلغي إذن الدَّين');
  const goodsBack = async o => { if (await confirmAction('هل أعدت جميع سلع الزبون فعلاً؟')) step(() => rpc('dtf_counter_confirm_return', { p_order: o.id, p_items: o.items.filter(i => i.origin === 'customer').map(i => ({ id: i.id, quantity: i.customer_received })) }), 'سُجّل إرجاع السلع'); };
  const cancel = async o => { if (await confirmAction('إلغاء الطلبية وإرجاع المخزون؟')) step(() => rpc('dtf_counter_cancel_order', { p_order: o.id }), 'أُلغيت الطلبية'); };
  const late = o => o.promised_at && Date.parse(o.promised_at) < Date.now() && !['ready_pickup', 'delivered', 'cancelled'].includes(o.status);
</script>
<section class="pd" class:out aria-label="الدفع">
  <header><span class="av" aria-hidden="true">{b.name.trim().charAt(0)}</span><div class="nm"><h2 dir="auto">{b.name}</h2><span>{ordersText(all.length)}{#if b.group || b.code}، <bdi dir="ltr">{b.group ? b.group.code : b.code}</bdi>{/if}{#if b.phone}، <bdi dir="ltr">{b.phone}</bdi>{/if}</span></div>
    {#if bins.length}<span class="pill good"><Icon name="stock" size={19}/>الصندوق الأخضر {bins.join('، ')}</span>{/if}{#if red.length}<span class="pill bad"><Icon name="stock" size={19}/>الصندوق الأحمر {red.join('، ')}</span>{/if}
    <button type="button" class="ro" aria-label="إغلاق" disabled={busy || job} on:click={onClose}><Icon name="x"/></button></header>
  {#if error}<div class="msg bad" role="alert">{error}</div>{/if}
  <div class="desk" class:one={!payable && !b.group?.ready}>
    <div class="paper"><div class="pt"><b dir="ltr">debieb Graphic</b><span dir="auto">{b.name}</span></div>
      {#each all as o (o.id)}{@const ok = canPick(o, b)}{@const x = open === o.id}
        <div class="ln" class:off={ok && !on[o.id]} class:no={!ok}>
          <button type="button" class="pk" disabled={!ok || !!job || busy} aria-pressed={!!(ok && on[o.id])} on:click={() => flip(o)}><i class:ck={ok && on[o.id]}>{#if ok && on[o.id]}<Icon name="check" size={16} stroke={3}/>{/if}</i><span class="cd"><b dir="ltr">MD{o.code}</b><small>{o.service || ''}{isDebt(o) ? '، دَين سابق' : !isReady(o) ? '، ' + (STATUS[o.status]?.[0] || o.status) : ''}</small></span><strong>{rest(o) || !cents(o.total) ? cash(rest(o)) : 'خالص'}</strong></button>
          <button type="button" class="mo" class:x aria-expanded={x} aria-label="تفاصيل MD{o.code}" on:click={() => (open = x ? '' : o.id)}><Icon name="more" size={20}/></button>
        </div>
        {#if x}<div class="dt">
          <p>{+o.billed_meters > 0 ? m(o.billed_meters) + '، ' : ''}المبلغ {cash(cents(o.total))}، المدفوع {cash(cents(o.paid))}{+o.discount > 0 ? '، بعد تخفيض ' + cash(cents(o.discount)) : ''}</p>
          {#if o.pickup_code}<p>رمز الاستلام <b dir="ltr">{showCode(o.pickup_code)}</b></p>{/if}
          {#if o.promised_at}<p class:red={late(o)}>موعد الاستلام {dt(o.promised_at)}</p>{/if}
          {#if o.bins?.required}<p>{o.bins.green?.length ? 'الصندوق الأخضر ' + o.bins.green.join('، ') : o.bins.red?.length ? 'أغراض الزبون في الصندوق الأحمر ' + o.bins.red.join('، ') : 'بانتظار تخصيص صندوق'}</p>{/if}
          {#each o.items || [] as i}<p>{[i.product_name, i.variant_name].filter(Boolean).join('، ')} × {i.quantity}، {i.origin === 'customer' ? `سلعة الزبون، أُرجع ${i.customer_returned} من ${i.customer_received}` : 'سلعة الورشة'}</p>{/each}
          {#if o.press_qty_total > 0}<p>الضغط {o.press_qty_done} من {o.press_qty_total}</p>{/if}
          {#if o.client_note}<p>ملاحظة: {o.client_note}</p>{/if}
          {#each o.payments || [] as y}<div class="py"><span>{dt(y.created_at)}، {METHOD[y.method] || y.method}{y.by ? '، ' + y.by : ''}</span><b>{cash(cents(y.amount))}</b><button type="button" disabled={busy} on:click={() => step(() => paymentReceipt(o, y, $settings))}>وصل</button></div>{/each}
          <div class="da">{#if isReady(o) && o.pickup_code}<button type="button" disabled={busy} on:click={() => slip(o)}>اطبع وصل الطلبية</button>{/if}{#if o.order_source === 'counter'}<button type="button" disabled={busy} on:click={() => step(() => printManual(o))}>وصل 10 × 15</button>{/if}
            {#if ['ready_pickup', 'cancelled'].includes(o.status) && goodsOut(o).length}<button type="button" disabled={busy} on:click={() => goodsBack(o)}>أعدت سلع الزبون</button>{/if}
            {#if isMgr()}<button type="button" on:click={() => openOrder(o.id)}>افتح الطلبية</button>{/if}
            {#if o.order_source === 'counter' && ['new', 'in_design', 'ready_to_print'].includes(o.status) && !cents(o.paid)}<button type="button" class="dg" disabled={busy} on:click={() => cancel(o)}>ألغِ الطلبية</button>{/if}</div></div>{/if}
      {/each}
      {#if more.length && !job}<button type="button" class="add" on:click={addAll}>{p.picked.length ? 'أضف البقية' : 'اختر الكل'}، {ordersText(more.length)}</button>{/if}
      {#if payable && p.off}<div class="of"><span>قبل التخفيض</span><s>{cash(p.full)}</s></div><div class="of"><span>تخفيض <bdi dir="ltr">{pctText(p.off, p.full)}%</bdi></span><b>{cash(p.off)}</b></div>{/if}
      {#if payable}<div class="tt"><span>المجموع</span><b>{cash(p.due)}</b></div>{/if}<div class="bar" aria-hidden="true"></div></div>
    {#if payable || b.group?.ready}<div class="act">
      {#if reserved(b)}<p class="msg am">قسيمة محجوزة، خصم تقديري {cash(cents(b.group.reward_estimate))}. انتظر تثبيت الخصم قبل الدفع.</p>{:else if +b.group?.reward_discount_amount > 0}<p class="msg ok">خصم المجموعة النهائي {cash(cents(b.group.reward_discount_amount))}، محسوب في المبلغ.</p>{/if}
      {#if job?.stuck}<div class="msg am"><p>لم يتأكد وصول آخر دفعة ({cash(job.pay)}). أعد المحاولة، ولن تُحسب مرتين.</p><div class="two"><button type="button" class="go" disabled={busy} on:click={go}>{busy ? 'لحظة…' : 'أعد المحاولة'}</button><button type="button" class="so" disabled={busy} on:click={discard}>ألغِ المحاولة</button></div></div>
      {:else}
        {#if p.due}<div class="rw"><div class="seg" role="group" aria-label="طريقة الدفع">{#each Object.entries(METHOD) as [k, t]}<button type="button" class:on={method === k} aria-pressed={method === k} on:click={() => (method = k)}>{t}</button>{/each}</div>
          <label class="am2"><span>يدفع الآن</span><input inputmode="decimal" dir="ltr" autocomplete="off" aria-label="المبلغ الذي يدفعه الآن" value={amt === null ? plain(p.due) : amt} on:input={e => (amt = e.currentTarget.value)}/></label></div>
          {#if isCash}{#if drawer !== 'open'}<div class="msg am ln2"><span>{drawer === 'old' ? 'صندوق يوم سابق ما زال مفتوحاً. أغلقه ثم افتح صندوق اليوم لتقبض نقداً.' : 'الصندوق مغلق. افتحه لتقبض نقداً.'}</span><button type="button" class="so" on:click={() => onTill('close')}>{drawer === 'old' ? 'أغلق الصندوق' : 'افتح الصندوق'}</button></div>
            {:else}<div class="gh"><b>ماذا أعطاك الزبون؟</b><button type="button" class="so" disabled={!got} on:click={undo}><Icon name="undo" size={17}/>تراجع</button></div>
              <div class="bills" role="group" aria-label="أوراق الزبون">{#each BILLS as [v, a, c, d]}{@const n = stack.filter(x => x === v).length}<button type="button" class="bill" aria-label="أضف {v} دج" style="--a:{a};--c:{c};--d:{d}" on:click={() => bill(v)}><b dir="ltr">{v}</b>{#if n}<em dir="ltr">×{n}</em>{/if}</button>{/each}</div>
              <div class="chg" class:low={diff !== null && !(diff >= 0)} class:full={diff !== null && diff >= 0}><i aria-hidden="true" style="width:{diff === null ? 0 : diff >= 0 ? 100 : Math.max(0, 100 * (rec || 0) / Math.max(1, p.pay))}%"></i><span class="cv"><small>{diff === null ? 'المستلم' : diff < 0 ? 'ينقص' : diff ? 'رجّع للزبون' : diff === 0 ? 'المبلغ مضبوط' : 'مبلغ غير صحيح'}</small><b>{diff === null ? 'اضغط على الأوراق' : Number.isFinite(diff) ? cash(Math.abs(diff)) : 'راجع الرقم'}</b>{#if diff > 0}<small dir="ltr" class="gb">{giveBack(diff)}</small>{/if}</span><label><small>أو اكتبه</small><input inputmode="decimal" dir="ltr" autocomplete="off" aria-label="المبلغ المستلم من الزبون" placeholder="0" value={got} on:input={e => { got = e.currentTarget.value; stack = []; }}/></label></div>{/if}{/if}{/if}
        {#if p.held.length && !p.bad}<p class="msg am">{p.held.length === p.picked.length ? 'لا تخرج الطلبية قبل دفعها كاملة' : `${ordersText(p.held.length)} لا تخرج قبل دفعها كاملة`}، إلا إذا سمح المدير لهذا الزبون بالدَّين.</p>{/if}
        {#if offOn && full}<div class="rw"><label class="am2"><span>المجموع بعد التخفيض</span><input inputmode="decimal" dir="ltr" autocomplete="off" placeholder={plain(full)} value={offBy === 'total' ? offText : off ? plain(full - off) : ''} on:input={e => setOff('total', e.currentTarget.value)}/></label><label class="am2"><span>أو نسبة %</span><input inputmode="decimal" dir="ltr" autocomplete="off" placeholder="0" value={offBy === 'pct' ? offText : pctText(off, full)} on:input={e => setOff('pct', e.currentTarget.value)}/></label></div>
          {#if Number.isNaN(off)}<p class="msg am">اكتب مجموعاً أقل من {cash(full)} وأكبر من 0، أو نسبة أقل من 100%.</p>{/if}{/if}
        {#if noteOn}<input class="nt" placeholder="ملاحظة على الدفع" maxlength="300" bind:value={note}/>{/if}
        {#if b.group && !b.group.ready && !reserved(b)}<p class="msg">بقية الخدمات لم تجهز بعد. يمكن تسجيل الدفع الآن، والتسليم عند اكتمال المجموعة.</p>{/if}
        <button type="button" class="go" class:idle={!act.ok} disabled={busy || !act.ok} on:click={go}><Icon name="check" size={25} stroke={2.4}/>{busy ? 'لحظة…' : act.t}</button>
        <div class="ft">{#if canGive && p.due}<button type="button" class="so" class:y={take} aria-pressed={take} on:click={() => (take = !take)}><Icon name={take ? 'check' : 'x'} size={18}/>{take ? 'يأخذها الآن' : 'يدفع فقط'}</button>{/if}<button type="button" class="so" class:y={print} aria-pressed={print} on:click={flipPrint}><Icon name="slip" size={18}/>{print ? 'يطبع الوصل' : 'بدون وصل'}</button>{#if full && !(+b.group?.reward_discount_amount > 0)}<button type="button" class="so" class:y={offOn} aria-pressed={offOn} on:click={() => { offOn = !offOn; offBy = ''; offText = ''; amt = null; }}>تخفيض</button>{/if}{#if p.due}<button type="button" class="so" aria-pressed={noteOn} on:click={() => { noteOn = !noteOn; if (!noteOn) note = ''; }}>ملاحظة</button>{/if}{#if b.phone}<a class="so" href="tel:{b.phone}"><Icon name="phone" size={17}/>اتصال</a>{/if}{#if b.group && (b.group.ready || b.group.state === 'delivered')}<button type="button" class="so" disabled={busy} on:click={() => step(() => printGroupBon(b.group.id))}>البون الموحد</button>{/if}</div>
      {/if}
      {#if b.client_id}<div class="cr"><span class:y={b.credit}>{b.credit ? 'مسموح له بالدَّين' : 'غير مسموح له بالدَّين'}</span>{#if admin}<button type="button" class="so" disabled={busy || job} on:click={() => credit(!b.credit)}>{b.credit ? 'ألغِ الإذن' : 'اسمح بالدَّين'}</button>{/if}</div>{/if}
    </div>{:else if b.group?.state === 'delivered'}<button type="button" class="so" disabled={busy} on:click={() => step(() => printGroupBon(b.group.id))}>اطبع البون الموحد</button>{/if}
  </div>
</section>
<style>
  .pd { min-width: 0; padding: 20px; border: 1px solid #38634C; border-radius: 30px; background: #0E1813; display: flex; flex-direction: column; gap: 18px; container-type: inline-size; animation: in .3s cubic-bezier(.2, .9, .2, 1); } small { font-size: 14px; } button:disabled { cursor: not-allowed; } button:focus-visible, a:focus-visible, input:focus-visible { outline: 2px solid #A8E2BF; outline-offset: 2px; } input { width: 100%; min-width: 0; }
  header { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; } .av { flex: none; width: 58px; height: 58px; border-radius: 50%; background: #1C4A32; color: #A8E2BF; display: grid; place-items: center; font-size: 24px; font-weight: 700; } .nm { flex: 1 1 170px; min-width: 0; } h2 { font-size: 25px; line-height: 1.25; overflow-wrap: anywhere; text-align: right; } .nm span { color: #B8C7BE; font-size: 15px; } .ro { flex: none; width: 46px; height: 46px; border: 1px solid #2A3D32; border-radius: 50%; background: #18241D; display: grid; place-items: center; }
  .pill { display: flex; align-items: center; gap: 8px; min-height: 42px; padding: 0 16px; border-radius: 21px; font-weight: 600; } .good { background: #143A26; color: #8FF0BC; } .pill.bad { background: #5A1F1C; color: #FFD0C9; }
  .desk { display: grid; grid-template-columns: minmax(270px, 340px) minmax(0, 1fr); gap: 20px; align-items: start; } .desk.one { grid-template-columns: minmax(0, 460px); justify-content: center; } .act { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
  .paper { --z: 9px; background: #FBFDFC; color: #14201A; padding: 20px 16px 26px; clip-path: polygon(0 0, 100% 0, 100% calc(100% - var(--z)), 95% 100%, 90% calc(100% - var(--z)), 85% 100%, 80% calc(100% - var(--z)), 75% 100%, 70% calc(100% - var(--z)), 65% 100%, 60% calc(100% - var(--z)), 55% 100%, 50% calc(100% - var(--z)), 45% 100%, 40% calc(100% - var(--z)), 35% 100%, 30% calc(100% - var(--z)), 25% 100%, 20% calc(100% - var(--z)), 15% 100%, 10% calc(100% - var(--z)), 5% 100%, 0 calc(100% - var(--z))); transition: transform .42s cubic-bezier(.3, 1.2, .4, 1), opacity .36s; } .out .paper { transform: translateY(-46px); opacity: 0; }
  .pt { text-align: center; padding-bottom: 12px; border-bottom: 2px dashed #B8C6BF; } .pt b { display: block; font-size: 19px; } .pt span { font-size: 14px; color: #44554C; }
  .ln { display: flex; align-items: center; border-bottom: 1px solid #E2EAE6; } .pk { flex: 1; min-width: 0; min-height: 54px; padding: 5px 0; background: none; color: #14201A; display: flex; align-items: center; gap: 10px; text-align: right; } .pk i { flex: none; width: 24px; height: 24px; border: 2px solid #94A59C; border-radius: 8px; color: #fff; display: grid; place-items: center; } .pk i.ck { background: #1F7A4C; border-color: #1F7A4C; } .cd { flex: 1; min-width: 0; } .cd b { display: block; text-align: right; font-size: 16px; line-height: 1.25; } .cd small { font-size: 13px; color: #55665D; } .pk strong { font-size: 16px; white-space: nowrap; } .off .pk strong, .off .cd b { color: #5C6C63; font-weight: 500; } .no .pk i { visibility: hidden; } .mo { flex: none; width: 40px; height: 44px; margin-inline-start: 4px; background: none; color: #55665D; display: grid; place-items: center; border-radius: 12px; } .mo.x, .mo:hover { background: #E7EFEB; color: #14201A; }
  .dt { padding: 10px 12px 12px; background: #EFF5F2; border-radius: 0 0 14px 14px; font-size: 14px; color: #25332B; display: grid; gap: 5px; overflow-wrap: anywhere; } .dt .red { color: #A32A20; font-weight: 600; } .py { display: flex; align-items: center; gap: 8px; } .py span { flex: 1; min-width: 0; } .da { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; } .dt button { min-height: 40px; padding: 0 13px; border: 1px solid #A9BBB1; border-radius: 20px; background: #fff; color: #14201A; font-size: 14px; font-weight: 600; } .dt button:hover:not(:disabled) { border-color: #1F7A4C; } .dt .dg { color: #A32A20; }
  .add { width: 100%; min-height: 44px; margin-top: 10px; border: 1px dashed #1F7A4C; border-radius: 22px; background: #E8F5EE; color: #14573A; font-weight: 600; text-align: center; } .tt { display: flex; align-items: baseline; justify-content: space-between; margin-top: 14px; font-size: 16px; } .tt b { font-size: 27px; } .bar { border-radius: 0; height: 34px; width: 130px; margin: 14px auto 0; background: repeating-linear-gradient(90deg, #111 0 2px, transparent 2px 4px, #111 4px 5px, transparent 5px 8px, #111 8px 11px, transparent 11px 13px); }
  .of { display: flex; justify-content: space-between; margin-top: 10px; font-size: 15px; color: #44554C; } .of + .of { margin-top: 4px; color: #14573A; font-weight: 600; } .of + .tt { margin-top: 6px; }
  .rw { display: flex; flex-wrap: wrap; gap: 10px; } .seg { display: flex; gap: 4px; padding: 4px; border: 1px solid #24372B; border-radius: 27px; background: #0B1610; } .seg button { min-height: 44px; padding: 0 20px; border: 0; border-radius: 22px; background: none; color: #C3D1C9; font-weight: 600; } .seg .on { background: #1F6B42; color: #fff; } .am2 { flex: 1 1 200px; margin: 0; display: flex; align-items: center; gap: 10px; min-height: 54px; padding: 0 18px; border: 1px solid #24372B; border-radius: 27px; background: #0B1610; color: #A6B7AD; font-size: 15px; white-space: nowrap; } .am2:focus-within { border-color: var(--accent2); } .am2 input { padding: 0; border: 0; background: none; box-shadow: none; outline: 0; font-size: 20px; font-weight: 700; text-align: center; }
  .gh { display: flex; align-items: center; justify-content: space-between; gap: 10px; } .gh b { font-size: 17px; } .gh .so { min-height: 42px; } .bills { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
  .bill { position: relative; height: 86px; margin-bottom: 5px; border: 1px solid var(--a); border-radius: 13px; background: linear-gradient(125deg, var(--a), var(--c)); box-shadow: 0 5px 0 var(--d), 0 12px 20px #0007; overflow: hidden; color: #fff; transition: transform .16s cubic-bezier(.3, 1.4, .5, 1), filter .15s; } .bill::before { content: ''; position: absolute; inset: 6px; border: 1px solid #ffffff4d; border-radius: 8px; } .bill::after { content: ''; position: absolute; top: 50%; left: 50%; width: 72px; height: 72px; margin: -36px; border-radius: 50%; border: 9px solid #ffffff17; } .bill:hover { transform: translateY(-3px); filter: brightness(1.12); } .bill:active { transform: translateY(5px) scale(.97); } .bill b { position: absolute; inset: 0; display: grid; place-items: center; font-size: 30px; text-shadow: 0 2px 5px #0008; } .bill em { position: absolute; z-index: 1; top: 7px; right: 7px; min-width: 32px; height: 28px; padding: 0 7px; border-radius: 14px; background: #fff; color: #14201A; font-style: normal; font-weight: 700; font-size: 15px; display: flex; align-items: center; justify-content: center; }
  .chg { position: relative; overflow: hidden; display: flex; align-items: center; gap: 14px; min-height: 94px; padding: 10px 20px; border: 1px solid #24372B; border-radius: 26px; background: #08110C; } .chg.low { border-color: #C08A1C; } .chg.full { border-color: #5CC98A; } .chg > i { position: absolute; top: 0; bottom: 0; right: 0; background: linear-gradient(270deg, #85590B, #A97512); transition: width .5s cubic-bezier(.3, 1.2, .5, 1); } .chg.full > i { background: linear-gradient(270deg, #1B6E44, #24794B); } .cv { position: relative; flex: 1; min-width: 0; text-shadow: 0 1px 5px #000a; } .cv small { display: block; font-size: 15px; } .cv b { display: block; font-size: 32px; font-weight: 600; line-height: 1.2; } .chg:not(.low):not(.full) .cv b { font-size: 18px; font-weight: 500; color: #C3D1C9; } .cv .gb { text-align: right; font-weight: 600; } .chg label { position: relative; flex: 0 0 132px; margin: 0; color: #EEF4F0; } .chg label input { min-height: 48px; margin-top: 3px; border-radius: 24px; background: #050B08; text-align: center; font-size: 18px; font-weight: 700; }
  .go { width: 100%; min-height: 66px; padding: 8px 20px; border-radius: 33px; background: #5CC98A; color: #04140B; font-size: 20px; font-weight: 700; display: flex; align-items: center; justify-content: center; gap: 12px; text-align: center; transition: background .25s; } .go:hover:not(:disabled) { filter: brightness(1.1); } .go:active:not(:disabled) { transform: scale(.99); } .go:disabled { opacity: .65; } .go.idle { background: #24372B; color: #D5E3DB; opacity: 1; }
  .ft { display: flex; flex-wrap: wrap; gap: 8px; } .ft .so { flex: 1 1 auto; padding: 0 13px; white-space: nowrap; } .so { min-height: 50px; padding: 0 16px; border: 1px solid #2A3D32; border-radius: 25px; background: #18241D; color: #EEF4F0; font-size: 15px; font-weight: 600; display: flex; align-items: center; justify-content: center; gap: 8px; text-align: center; text-decoration: none; } .so:hover:not(:disabled) { border-color: #5CC98A; } .so:disabled { opacity: .5; } .so.y { color: #8FF0BC; } .cr { display: flex; align-items: center; justify-content: space-between; gap: 10px; color: #C3D1C9; } .cr .y { color: #8FF0BC; } .cr .so { min-height: 42px; }
  .msg { padding: 12px 16px; border-radius: 16px; background: #131F18; color: #DCE8E1; } .msg.bad { background: #3A1614; color: #FFC9C2; } .msg.am { background: #3A2D0C; color: #FFE9B0; } .msg.ok { background: #143A26; color: #BFF3D4; } .ln2 { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; } .ln2 span { flex: 1 1 200px; } .two { display: flex; gap: 8px; margin-top: 10px; } .two .go { flex: 1; min-height: 50px; font-size: 16px; } .nt { min-height: 50px; border-radius: 25px; padding: 0 18px; }
  @container (max-width: 700px) { .desk { grid-template-columns: minmax(0, 1fr); } .bar { display: none; } }
  @container (max-width: 460px) { .av { width: 48px; height: 48px; font-size: 20px; } h2 { font-size: 21px; } .bill { height: 62px; } .bill b { font-size: 23px; } .bill em { top: 4px; right: 4px; height: 24px; min-width: 27px; font-size: 13px; } .seg { flex: 1 1 100%; } .seg button { flex: 1; text-align: center; padding: 0 8px; } .chg { padding: 10px 14px; } .cv b { font-size: 25px; } .chg label { flex-basis: 104px; } .go { min-height: 60px; font-size: 17px; } }
  @media (max-width: 640px) { .pd { padding: 14px; border-radius: 24px; } }
  @keyframes in { from { transform: translateY(14px); opacity: 0; } } @media (prefers-reduced-motion: reduce) { .pd { animation: none; } .bill, .paper { transition: none; } }
</style>
