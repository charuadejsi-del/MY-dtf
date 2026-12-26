<script>
  // Argent de la commande : encaissement et remise, métrage corrigé, prix spécial du client.
  import { rpc, errMsg } from '../lib/sb.js';
  import { toast, liveTick } from '../lib/store.js';
  import { da, m, dt } from '../lib/fmt.js';
  import { METHOD } from '../lib/print.js';
  import { invalidateOperational } from '../lib/operationSync.js';
  import { liquidConfirm } from '../lib/liquidAsk.js';
  import { total } from '../lib/orderBoard.js';
  import { lightMotion } from '../lib/lightMotion.js';
  import Icon from './Icon.svelte';
  export let o;
  const light = lightMotion();
  let busy = false, err = '', paid = String(total(o)), len = '', sp = o.client?.special_price != null ? String(+o.client.special_price) : '', shown = total(o);
  $: T = total(o); $: if (T !== shown) { paid = String(T); shown = T; }
  $: open = ['printed', 'ready_pickup', 'shipped'].includes(o.status);
  const val = s => +String(s).replace(',', '.').replace(/\s/g, '') || 0;
  $: now = open ? val(paid) : +o.amount_paid || 0; $: rest = T - now;
  async function run(call, ok) { if (busy) return; busy = true; err = ''; try { const r = await call(); toast(typeof ok === 'function' ? ok(r) : ok); liveTick.update(x => x + 1); } catch (e) { err = errMsg(e); toast(err, true); } busy = false; }
  const deliver = () => run(() => rpc('dtf_mark_delivered', { p_order: o.id, p_amount_paid: val(paid) }), 'تم التسليم');
  // Paiements enregistrés ; l'administrateur peut annuler celui saisi par erreur. Rien n'est effacé.
  const WHY = ['الزبون لم يدفع', 'مبلغ خاطئ', 'طلبية خاطئة'], EFFECT = { open: 'ويخرج من صندوق الكونتوار', closed: 'والصندوق لا يتغيّر لأنه أُغلق وعُدّ بعدها', none: 'والصندوق لا يتغيّر' };
  let pays = null, pick = null, why = '', other = '', req = '';
  async function loadPays() { const k = o.id; try { const x = await rpc('dtf_order_payments', { p_order: k }); if (k === o.id) pays = x; } catch (_) { pays = null; } }
  $: o, loadPays();
  $: list = pays ? [...(+pays.loose > 0 ? [{ id: null, amount: +pays.loose, place: 'none' }] : []), ...pays.rows] : [];
  $: reason = (why === 'other' ? other : why).trim();
  const choose = y => { pick = pick === y ? null : y; why = ''; other = ''; req = crypto.randomUUID(); };
  async function undo() {
    const y = pick; if (!y || !reason) return;
    if (!await liquidConfirm(`إلغاء دفعة ${da(y.amount)} في MD${o.code}؟ يرجع المبلغ ديناً على الطلبية، ${EFFECT[y.place] || EFFECT.none}.`, { danger: true, label: 'ألغِ الدفعة' })) return;
    await run(() => rpc('dtf_payment_void', { p_order: o.id, p_payment: y.id, p_amount: y.amount, p_reason: reason, p_request: req }), x => { pick = null; return `أُلغيت الدفعة، الباقي على MD${o.code}: ${da(x.remaining)}`; });
    invalidateOperational('counter', 'treasury', 'orders'); loadPays();
  }
  async function fix() {
    const v = val(len); if (!(v > 0)) { toast('أدخل المتراج بالمتر (مثال 3.75)', true); return; }
    if (!await liquidConfirm(`تعديل متراج MD${o.code} إلى ${v} م؟ يُعاد حساب المبلغ بنفس سعر المتر ويُبلَّغ الزبون.`)) return;
    run(() => rpc('dtf_printer_set_length', { p_order: o.id, p_length_cm: Math.round(v * 1000) / 10 }), r => { len = ''; return `المتراج الجديد ${m(r.billed_meters)}، ${da(r.print_amount)}`; });
  }
  const special = () => run(() => rpc('dtf_set_client_price', { p_client: o.client_id, p_price: sp === '' ? null : val(sp) }), sp === '' ? 'أُلغي السعر الخاص' : 'حُفظ السعر الخاص لهذا الزبون');
</script>
<div class="pay">
  <div class="tank" role="img" aria-label={`المدفوع ${now} من ${T} دج`}><div class="liq" class:light style="height:{T > 0 ? Math.max(3, Math.min(100, now / T * 100)) : 3}%"><svg viewBox="0 0 400 20" preserveAspectRatio="none" aria-hidden="true"><path d="M0 10 Q25 0 50 10 T100 10 T150 10 T200 10 T250 10 T300 10 T350 10 T400 10 V20 H0z"/></svg></div><div class="tx"><span>{open ? 'يدفع عند التسليم' : 'المدفوع'}</span><b>{da(now)}</b><span>من {da(T)}{+o.delivery_fee ? `، منها التوصيل ${da(o.delivery_fee)}` : ''}</span></div></div>
  {#if err}<p class="note warn" role="alert">{err}</p>{/if}
  {#if open}
    <div class="qk" role="group" aria-label="المبلغ">{#each [[T, 'دفع كامل'], [0, 'لم يدفع، دَين']] as [v, t]}<button type="button" class:on={val(paid) === v} aria-pressed={val(paid) === v} on:click={() => (paid = String(v))}>{t}</button>{/each}</div>
    <div class="bx line"><label for="op-pd">مبلغ آخر (دج)</label><input id="op-pd" inputmode="numeric" dir="ltr" bind:value={paid}/></div>
    {#if rest > 0}<p class="debt">يبقى {da(rest)} ديناً على الزبون.</p>{/if}
    <button type="button" class="big" disabled={busy} on:click={deliver}><Icon name="check" size={21} stroke={2.2}/>تم التسليم والدفع</button>
    {#if o.tracking_number && ['Expedia', 'DHD', 'Yalidine'].includes(o.carrier)}<p class="tip">{o.carrier} تحوّلها إلى «مُسلَّمة» وحدها. استعمل الزر فقط إذا سلّمتها بنفسك.</p>{/if}
  {:else if !['delivered', 'cancelled', 'rejected'].includes(o.status)}<p class="note">زر التسليم والدفع يظهر هنا عندما تجهز الطلبية.</p>{/if}
  {#if list.length}<section class="bx ps" aria-label="الدفعات المسجّلة"><b>الدفعات المسجّلة</b>
    {#each list as y (y.id ?? 'x')}<div class="py" class:off={y.void}><div><strong>{da(y.amount)}</strong><small>{y.id ? `${METHOD[y.method] || y.method}، ${dt(y.at)}${y.by ? '، ' + y.by : ''}` : 'سُجّل عند التسليم، بدون وصل دفع'}</small>{#if y.void}<small class="vd">أُلغيت: {y.void.reason}{y.void.by ? '، ' + y.void.by : ''}</small>{/if}</div>
      {#if pays.can_void && !y.void}<button type="button" class="soft red" aria-expanded={pick === y} disabled={busy} on:click={() => choose(y)}>{pick === y ? 'تراجع' : 'إلغاء الدفعة'}</button>{/if}</div>
      {#if pick === y}<div class="un"><span>لماذا تلغيها؟</span><div class="wy" role="group" aria-label="سبب الإلغاء">{#each [...WHY.map(t => [t, t]), ['other', 'سبب آخر']] as [k, t]}<button type="button" class:on={why === k} aria-pressed={why === k} on:click={() => (why = k)}>{t}</button>{/each}</div>
        {#if why === 'other'}<input class="ot" aria-label="اكتب السبب" placeholder="اكتب السبب" maxlength="200" bind:value={other}/>{/if}
        <p>يرجع {da(y.amount)} ديناً على الطلبية، {EFFECT[y.place] || EFFECT.none}.</p><button type="button" class="kill" disabled={busy || !reason} on:click={undo}>ألغِ دفعة {da(y.amount)}</button></div>{/if}{/each}</section>{/if}
  {#if o.order_type !== 'products' && !['printing', 'cancelled', 'rejected'].includes(o.status) && !o.needs_confirmation}<div class="bx line"><div><b>المتراج</b><small>بعد فحص PrintExp، نفس سعر المتر، ويُبلَّغ الزبون</small></div><input aria-label="المتراج بالمتر" inputmode="decimal" dir="ltr" bind:value={len} placeholder={+o.billed_meters > 0 ? String(+o.billed_meters) : '3.75'}/><button type="button" class="soft" disabled={busy || !len} on:click={fix}>تعديل</button></div>{/if}
  <div class="bx line"><div><b>سعر خاص لهذا الزبون</b><small>دج للمتر، لطلبياته القادمة. فارغ = السعر العادي</small></div><input aria-label="السعر الخاص للمتر" inputmode="decimal" dir="ltr" placeholder="—" bind:value={sp}/><button type="button" class="soft" disabled={busy} on:click={special}>حفظ</button></div>
</div>
<style>
  .pay { display: flex; flex-direction: column; gap: 14px; } small { display: block; font-size: 14px; color: #A6B7AD; } .note { padding: 10px 14px; border-radius: 14px; background: #131F18; font-size: 14px; } .warn, .debt { background: #3A220C; color: #FFE0C4; } .debt { padding: 9px 14px; border-radius: 14px; font-size: 14px; } .tip { font-size: 14px; color: #A6B7AD; }
  .tank { position: relative; height: 172px; border-radius: 24px; overflow: hidden; border: 1px solid #2B6A4A; background: #08110C; } .liq { position: absolute; left: 0; right: 0; bottom: 0; background: linear-gradient(180deg, #2C8F5A, #1B6E44 45%, #0F422B); transition: height .7s cubic-bezier(.3, 1.3, .5, 1); } .liq svg { position: absolute; left: 0; top: -11px; width: 200%; height: 12px; animation: drift 9s linear infinite; } .liq.light svg { animation: none; } path { fill: #2C8F5A; }
  .tx { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-shadow: 0 1px 6px #000c; font-size: 15px; } .tx b { font-size: 46px; font-weight: 600; line-height: 1.2; }
  .qk { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } .qk button { min-height: 52px; border: 1px solid #24372B; border-radius: 26px; background: #131F18; font-weight: 600; text-align: center; } .qk .on { background: #1F6B42; border-color: #8FF0BC; }
  .bx { padding: 12px 16px; border: 1px solid #24372B; border-radius: 20px; background: #131F18; } .line { display: flex; align-items: center; gap: 12px; } .line > div, .line label { flex: 1; min-width: 0; margin: 0; } .line label { color: #C3D1C9; font-size: 15px; } input { flex: none; width: 92px; min-height: 46px; text-align: center; font-weight: 600; } #op-pd { width: 130px; font-size: 18px; } .soft { flex: none; min-height: 46px; padding: 0 16px; border: 1px solid #2A3D32; border-radius: 23px; background: #18241D; font-weight: 600; } .soft:disabled { opacity: .5; }
  .ps { display: flex; flex-direction: column; gap: 10px; } .py { display: flex; align-items: center; gap: 12px; padding-top: 10px; border-top: 1px solid #24372B; } .py > div { flex: 1; min-width: 0; } .py strong { font-size: 17px; } .off strong { text-decoration: line-through; color: #A6B7AD; } .vd { color: #FFBE8A; } .red { color: #FF9C9C; }
  .un { display: flex; flex-direction: column; gap: 10px; padding: 12px; border-radius: 16px; background: #1F1211; border: 1px solid #6B2F2B; } .un p { font-size: 14px; color: #FFD9D5; } .wy { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } .wy button { min-height: 46px; border: 1px solid #4A2A28; border-radius: 23px; background: #131F18; font-weight: 600; text-align: center; } .wy .on { background: #6B2F2B; border-color: #FF9C9C; } .ot { width: 100%; text-align: right; font-weight: 400; } .kill { min-height: 52px; border-radius: 26px; background: #E5645C; color: #1A0503; font-weight: 700; text-align: center; } .kill:disabled { opacity: .45; cursor: not-allowed; }
  .big { min-height: 58px; border-radius: 29px; background: #5CC98A; color: #04140B; font-size: 18px; font-weight: 700; display: flex; align-items: center; justify-content: center; gap: 10px; } .big:hover { filter: brightness(1.1); } .big:disabled { opacity: .5; }
  @keyframes drift { to { transform: translateX(-50%); } } @media (prefers-reduced-motion: reduce) { .liq svg { animation: none; } .liq { transition: none; } }
</style>
