<script>
  // Remise de la commande : colis chez le transporteur, livreur de l'atelier, ou retrait sur place.
  import { sb, q, rpc, errMsg, invokeDhd } from '../lib/sb.js';
  import { toast, liveTick, staffName, settings, openModal } from '../lib/store.js';
  import { da, dt, MODE } from '../lib/fmt.js';
  import { liquidConfirm } from '../lib/liquidAsk.js';
  import { ROAD, roadStep, parcelTitle, parcelBad, rawText } from '../lib/orderView.js';
  import { lightMotion } from '../lib/lightMotion.js';
  import { openOrder } from '../lib/openOrder.js';
  import Icon from './Icon.svelte';
  import PrinterSlips from './PrinterSlips.svelte';
  import ShipForm from '../views/ShipForm.svelte';
  export let o; export let phone = ''; export let onChat = () => {};
  const light = lightMotion();
  const AUTO = ['Expedia', 'DHD', 'Yalidine'];
  let busy = false, err = '', mates = [], manual = false, carrier = '', tracking = '', asked = '';
  $: ready = ['printed', 'ready_pickup', 'shipped', 'delivered'].includes(o.status) && (o.order_type !== 'products' || !!o.press_released_at);
  $: pickup = o.delivery_mode === 'pickup'; $: sent = !!o.tracking_number; $: mine = o.status === 'printed' && o.carrier === 'livreur' && !!o.courier_id;
  $: at = roadStep(o.ship_status); $: bad = parcelBad(o.ship_status);
  $: last = Array.isArray(o.ship_events) && o.ship_events.length ? o.ship_events[o.ship_events.length - 1] : null;
  $: if (o.ship_group && asked !== o.tracking_number + o.status) { asked = o.tracking_number + o.status; q(sb.from('dtf_orders').select('id,code,print_amount').eq('ship_group', o.ship_group).order('code')).then(r => (mates = r || [])).catch(() => {}); }
  $: sum = mates.reduce((a, x) => a + (+x.print_amount || 0), 0);
  $: freeShip = +($settings?.free_ship_min || 0) > 0 && +o.print_amount > +$settings.free_ship_min;
  async function run(call, ok) { if (busy) return; busy = true; err = ''; try { await call(); if (ok) toast(ok); liveTick.update(x => x + 1); } catch (e) { err = errMsg(e); toast(err, true); } busy = false; }
  const track = () => run(async () => { const r = await invokeDhd({ action: 'track' }); toast(r?.updated ? `حُدّثت حالة الطرود (${r.updated} تغيير)` : 'لا جديد من شركة التوصيل'); });
  const copy = () => navigator.clipboard?.writeText(o.tracking_number).then(() => toast('نُسخ رقم التتبّع'), () => toast(o.tracking_number));
  const back = () => run(() => rpc('dtf_courier_assign', { p_order: o.id, p_courier: null }), 'سُحبت الطلبية من الموزّع');
  const byHand = () => { if (!tracking.trim()) { err = 'أدخل رقم التتبّع'; return; } run(() => rpc('dtf_mark_shipped', { p_order: o.id, p_carrier: carrier.trim() || 'أخرى', p_tracking: tracking.trim() }), 'سُلّمت إلى شركة التوصيل'); };
  async function cancelShip() {
    if (!await liquidConfirm('إلغاء الطرد عند شركة التوصيل؟ ' + (o.ship_group ? 'تعود كل طلبيات هذا الطرد إلى «مطبوعة»' : 'تعود الطلبية إلى «مطبوعة»') + ' ويُحذف رقم التتبّع.', { danger: true })) return;
    run(() => invokeDhd({ action: 'cancel', order_id: o.id }), 'أُلغي الطرد');
  }
  const BOX = { declared: 'صرّح بالدفع، بانتظار التأكيد', credit: 'دَين، بانتظار التأكيد', confirmed: 'الدفع مؤكَّد', partial: 'دفع ناقص', unpaid: 'لم يدفع' };
</script>
<div class="wy">
  {#if err}<p class="note warn" role="alert">{err}</p>{/if}
  {#if sent}
    <div class="hero" class:bad><div class="hh"><span class="ic"><Icon name={bad ? 'alert' : 'truck'} size={23}/></span><div><b>{parcelTitle(o.ship_status)}</b><small>{(last ? [rawText(last.s), last.w].filter(Boolean).join('، ') : rawText(o.ship_status_raw)) || o.carrier}{#if last?.d}، <span dir="ltr">{dt(String(last.d).replace(' ', 'T'))}</span>{/if}</small></div></div>
      {#if at >= 0}<div class="road" role="img" aria-label={`المرحلة ${at + 1} من 5: ${ROAD[at][1]}`}><span class="fill" class:full={at === 4} style="width:{at === 4 ? 100 : (at + .5) * 20 + 7}%"><svg class:light viewBox="0 0 14 200" width="14" height="224" preserveAspectRatio="none" aria-hidden="true"><path d="M14 0 H8 C8 8 2 16 2 25 S8 42 8 50 S2 66 2 75 S8 92 8 100 S2 116 2 125 S8 142 8 150 S2 166 2 175 S8 192 8 200 H14z"/></svg></span><span class="st">{#each ROAD as [icon], k}<span class:on={k <= at}><Icon name={icon} size={19}/></span>{/each}</span></div>
        <div class="nm">{#each ROAD as [, t], k}<span class:on={k <= at} class:now={k === at}>{t}</span>{/each}</div>{/if}
      {#if +o.ship_attempts > 0}<p class="try">{+o.ship_attempts === 1 ? 'محاولة فاشلة واحدة' : `${o.ship_attempts} محاولات فاشلة`}{o.ship_reason ? '، ' + o.ship_reason : ''}</p>{/if}</div>
    <div class="bx line"><div><small>رقم التتبّع، {o.carrier}</small><b class="tk" dir="ltr">{o.tracking_number}</b></div><button type="button" class="soft" on:click={copy}><Icon name="copy" size={18}/>نسخ</button></div>
    {#if mates.length > 1 || o.ship_credit}<div class="bx">{#if mates.length > 1}<div class="line"><b>طرد واحد فيه {mates.length === 2 ? 'طلبيتان' : `${mates.length} طلبيات`}</b><b class="gold">{da(sum)}</b></div><div class="codes">{#each mates as x (x.id)}<button type="button" dir="ltr" class:on={x.id === o.id} on:click={() => x.id !== o.id && openOrder(x.id, { tab: 'way' })}>MD{x.code}</button>{/each}</div>{/if}
      {#if o.ship_credit}<p class="debt"><b>سماح بالدين.</b> الزبون يدفع التوصيل فقط، وثمن الطلبيات يبقى ديناً عليه.</p>{/if}</div>{/if}
    {#if ready}<PrinterSlips orderId={o.id} onChange={() => liveTick.update(x => x + 1)}/>{/if}
    <div class="two">{#if o.ship_phone || phone}<a class="soft call" href="tel:{o.ship_phone || phone}"><Icon name="phone" size={18}/>اتصل بالزبون</a>{/if}{#if AUTO.includes(o.carrier)}<button type="button" class="soft" disabled={busy} on:click={track}><Icon name="refresh" size={18}/>{busy ? 'لحظة…' : 'تحديث الحالة'}</button>{/if}</div>
    <div class="bx kv">{#if o.ship_cod != null}<div><span>يُحصَّل من الزبون</span><b class="gold">{da(o.ship_cod)}</b></div>{/if}{#if o.ship_fee != null && o.carrier === 'Yalidine'}<div><span>التوصيل، يدفعه الزبون للشركة</span><b>{da(o.ship_fee)}</b></div>{/if}<div><span>المستلم</span><b dir="auto">{o.ship_name || o.client?.full_name || '—'}</b></div>{#if o.ship_phone}<div><span>الهاتف</span><a href="tel:{o.ship_phone}" dir="ltr">{o.ship_phone}</a></div>{/if}<div><span>{MODE[o.delivery_mode]}</span><b>{[o.ship_wilaya, o.ship_commune].filter(Boolean).join('، ') || '—'}</b></div>{#if o.ship_address}<div><span>العنوان</span><b dir="auto">{o.ship_address}</b></div>{/if}{#if o.ship_synced_at}<div><span>آخر تحديث</span><b>{dt(o.ship_synced_at)}</b></div>{/if}</div>
    {#if AUTO.includes(o.carrier) && !['delivered', 'cancelled', 'rejected'].includes(o.status) && (!o.ship_status || o.ship_status === 'created')}<button type="button" class="soft red" disabled={busy} on:click={cancelShip}><Icon name="x" size={18}/>إلغاء الطرد عند الشركة</button>{/if}
  {:else if pickup}
    <div class="hero ok" class:wait={!ready}><span class="water" class:light aria-hidden="true"></span><div class="hh"><span class="ic"><Icon name={ready ? 'check' : 'clock'} size={25} stroke={2.2}/></span><div><b>{o.status === 'delivered' ? 'استلمها الزبون' : ready ? 'جاهزة، تنتظر الزبون' : 'لم تجهز بعد'}</b><small>{o.printer_id && ready ? 'طبعها ' + staffName(o.printer_id) : ready ? '' : 'يظهر الوصل هنا بعد الطباعة'}{o.promised_at ? `${ready && !o.printer_id ? '' : '، '}موعدها ${dt(o.promised_at)}` : ''}</small></div></div></div>
    {#if o.box_state}<p class="note">صندوق الاستلام: {BOX[o.box_state] || o.box_state}</p>{/if}
    {#if ready}<PrinterSlips orderId={o.id} onChange={() => liveTick.update(x => x + 1)}/>{/if}
    <div class="two">{#if phone}<a class="soft call" href="tel:{phone}"><Icon name="phone" size={18}/>اتصل بالزبون</a>{/if}<button type="button" class="soft" on:click={onChat}><Icon name="chat" size={18}/>مراسلة</button></div>
  {:else}
    <div class="bx kv"><div><span>{MODE[o.delivery_mode] || 'التوصيل'}</span><b>{[o.ship_wilaya, o.ship_commune].filter(Boolean).join('، ') || '—'}</b></div><div><span>المستلم</span><b dir="auto">{o.ship_name || o.client?.full_name || '—'}</b></div>{#if o.ship_phone || phone}<div><span>الهاتف</span><a href="tel:{o.ship_phone || phone}" dir="ltr">{o.ship_phone || phone}</a></div>{/if}{#if o.ship_address}<div><span>العنوان</span><b dir="auto">{o.ship_address}</b></div>{/if}</div>
    {#if mine}<p class="note">عند الموزّع <b>{staffName(o.courier_id)}</b>، يحصّل {da(+o.print_amount + +o.delivery_fee - (+o.amount_paid || 0))}{+o.delivery_fee ? ` (منها التوصيل ${da(o.delivery_fee)})` : '، توصيل مجاني'}</p>{#if o.courier_state === 'assigned'}<button type="button" class="soft" disabled={busy} on:click={back}>سحب من الموزّع</button>{/if}{/if}
    {#if ready}<PrinterSlips orderId={o.id} onChange={() => liveTick.update(x => x + 1)}/>
    {:else if o.status !== 'printed'}<p class="note">إرسال الطرد يظهر هنا بعد انتهاء الطباعة.</p>{/if}
    {#if o.status === 'printed' && !mine && ready}
      {#if freeShip}<p class="note">الطلبية تتجاوز حد التوصيل المجاني، يحصّل الموزّع سعر الطلبية فقط.</p>{/if}
      <button type="button" class="soft" on:click={() => openModal(ShipForm, { o })}><Icon name="truck" size={18}/>كل خيارات الشحن</button>
      <button type="button" class="soft" aria-expanded={manual} on:click={() => (manual = !manual)}>شركة أخرى، أدخل رقم التتبّع بيدك</button>
      {#if manual}<div class="bx form"><label for="op-cr">شركة التوصيل</label><input id="op-cr" bind:value={carrier}/><label for="op-tk">رقم التتبّع</label><input id="op-tk" dir="ltr" bind:value={tracking}/><button type="button" class="big" disabled={busy} on:click={byHand}>سُلّمت إلى شركة التوصيل</button></div>{/if}
    {/if}
  {/if}
</div>
<style>
  .wy { display: flex; flex-direction: column; gap: 14px; } small { display: block; font-size: 14px; color: #A6B7AD; } .note { padding: 10px 14px; border-radius: 14px; background: #131F18; font-size: 14px; } .warn { background: #3A220C; color: #FFE0C4; }
  .hero { position: relative; overflow: hidden; padding: 16px 16px 14px; border: 1px solid #23605A; border-radius: 22px; background: linear-gradient(180deg, #0F332E, #0A211E); } .hero.bad { border-color: #8A3B35; background: linear-gradient(180deg, #3D1A17, #1E0F0D); }
  .hh { position: relative; display: flex; align-items: center; gap: 12px; } .hh > div { flex: 1; min-width: 0; } .hh b { display: block; font-size: 21px; line-height: 1.25; } .hh small { color: #C4E5DE; } .bad small { color: #FFD0C9; } .ic { flex: none; width: 48px; height: 48px; border-radius: 50%; background: #136B61; display: grid; place-items: center; } .bad .ic { background: #A13A33; }
  .road { position: relative; height: 42px; margin-top: 14px; border-radius: 21px; overflow: hidden; background: #06100E; box-shadow: inset 0 2px 7px #000b, inset 0 0 0 1px #23605A; } .fill { position: absolute; top: 0; bottom: 0; right: 0; background: linear-gradient(270deg, #0E524A, #25A797); transition: width .9s cubic-bezier(.3, 1.2, .5, 1); } .fill svg { position: absolute; top: 0; left: -12px; animation: tide 3.4s linear infinite; } .fill path { fill: #25A797; } .fill.full svg { display: none; } svg.light { animation: none; } .bad .road { box-shadow: inset 0 0 0 1px #8A3B35; } .bad .fill { background: linear-gradient(270deg, #6B2722, #C2524A); } .bad .fill path { fill: #C2524A; }
  .st { position: absolute; inset: 0; display: flex; align-items: center; } .st span { flex: 1; display: grid; place-items: center; color: #6F8A82; } .st .on { color: #fff; } .nm { display: flex; margin-top: 7px; } .nm span { flex: 1; text-align: center; font-size: 13px; color: #8CA69E; } .nm .on { color: #fff; } .nm .now { font-weight: 700; } .try { margin-top: 10px; color: #FFC9C2; font-size: 14px; }
  .ok { min-height: 104px; display: flex; align-items: center; border-color: #2B6A4A; background: #0A1510; } .ok .hh b, .ok small { text-shadow: 0 1px 5px #000a; } .ok small { color: #E3F3EA; } .ok .ic { background: #35A86B; } .water { position: absolute; left: -100px; right: -100px; bottom: 0; height: 58%; background: linear-gradient(180deg, #1F7A4C, #0F422B); border-radius: 46% 54% 0 0 / 14px 9px 0 0; animation: sway 6s ease-in-out infinite alternate; } .water.light { animation: none; } .wait .water { height: 16%; } .wait .ic { background: #24372B; }
  .bx { padding: 14px 16px; border: 1px solid #24372B; border-radius: 20px; background: #131F18; } .line { display: flex; align-items: center; justify-content: space-between; gap: 12px; } .line > div { min-width: 0; } .tk { display: block; font-size: 19px; text-align: right; overflow-wrap: anywhere; } .codes { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 10px; } .codes button { min-height: 36px; padding: 0 14px; border-radius: 18px; background: #18241D; } .codes .on { background: #1F4632; color: #C6F2D8; font-weight: 700; } .debt { margin-top: 12px; padding: 10px 14px; border-radius: 14px; background: #3A220C; color: #FFE0C4; font-size: 14px; } .debt:first-child { margin: 0; } .debt b { color: #FFBE8A; }
  .kv { padding: 8px 16px; } .kv > div { display: flex; justify-content: space-between; align-items: baseline; gap: 14px; padding: 6px 0; } .kv span { flex: none; max-width: 55%; color: #A6B7AD; } .kv b, .kv a { font-weight: 600; text-align: left; overflow-wrap: anywhere; min-width: 0; }
  .two { display: flex; gap: 8px; } .two > * { flex: 1; } .soft { min-height: 48px; padding: 0 16px; border: 1px solid #2A3D32; border-radius: 24px; background: #18241D; font-weight: 600; display: flex; align-items: center; justify-content: center; gap: 8px; color: var(--text); } .soft:hover { border-color: var(--accent2); } .soft:disabled { opacity: .5; } .call { background: #1D3A2A; color: #A8E2BF; } .soft.red { color: #FF8E8E; }
  .form { display: flex; flex-direction: column; gap: 8px; } .form label { margin: 0; } .big { min-height: 52px; border-radius: 26px; background: #5CC98A; color: #04140B; font-weight: 700; text-align: center; }
  @keyframes tide { to { transform: translateY(-25%); } } @keyframes sway { from { transform: translateX(-26px); } to { transform: translateX(26px); } }
  @media (prefers-reduced-motion: reduce) { .fill svg, .water { animation: none; } .fill { transition: none; } }
</style>
