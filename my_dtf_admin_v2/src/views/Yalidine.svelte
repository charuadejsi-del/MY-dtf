<script>
  // Yalidine : un colis par numéro de suivi (il peut porter plusieurs commandes), son trajet et l'argent à encaisser.
  import { sb, q, rpc, errMsg } from '../lib/sb.js';
  import { ordersTick, toast } from '../lib/store.js';
  import { openOrder } from '../lib/openOrder.js';
  import { da, dt, num } from '../lib/fmt.js';
  import { level } from '../lib/clientDesk.js';
  import { parcels, group, needsAction, inFilter, matches, money, paySplit, timeline, reasonText, triesText, parcelsText, FILTERS, LABEL, TONE, STEP } from '../lib/yalidineDesk.js';
  import { lightMotion } from '../lib/lightMotion.js';
  import Icon from '../components/Icon.svelte';
  const light = lightMotion();
  const SEL = 'id,code,tracking_number,ship_status,ship_cod,ship_attempts,ship_reason,shipped_at,ship_paid_at,ship_name,ship_commune,ship_group,ship_credit,ship_events,ship_synced_at';
  let rows = null, err = '', tab = 'all', query = '', sel = null, typed = '', seen = null, busy = false, loading = false, side;

  async function load() {
    loading = true;
    try { rows = await q(sb.from('dtf_orders').select(SEL).eq('carrier', 'Yalidine').not('tracking_number', 'is', null).order('shipped_at', { ascending: false }).limit(300)); err = ''; }
    catch (e) { err = errMsg(e); }
    loading = false;
  }
  $: $ordersTick, load();

  $: all = parcels(rows || []);
  $: sums = { transit: money(all, 'transit'), ready: money(all, 'ready'), paid: money(all, 'paid') };
  $: whole = sums.transit + sums.ready + sums.paid;
  $: count = f => all.filter(p => inFilter(p, f)).length;
  $: TANKS = [['transit', 'في الطريق', 'truck', 'المال غير متاح بعد'], ['ready', 'عند ياليدين، بانتظار الدفع', 'clock', 'سُلِّم للزبون'], ['paid', 'دخل الصندوق', 'coins', 'مدفوع من ياليدين']];
  $: act = all.filter(needsAction);
  $: list = all.filter(p => inFilter(p, tab) && matches(p, query));
  $: d = all.find(p => p.track === sel) || list[0] || null;
  $: key = d ? d.track + ':' + d.wait : null;   // le montant proposé suit toujours ce qui reste à encaisser
  $: if (key !== seen) { seen = key; typed = d && d.wait ? String(d.wait) : ''; }
  $: plan = d ? paySplit(d, typed) : null;
  $: got = Math.round(+typed) || 0;
  $: synced = all.map(p => p.synced).filter(Boolean).sort().pop();
  $: steps = d ? timeline(d.events) : [];

  const label = p => (p.nocod ? (p.credit ? 'مُسلَّم، دَين على الزبون' : 'مُسلَّم، لا تحصيل') : LABEL[p.status]);
  const tone = p => (p.nocod ? 'green' : TONE[p.status]);
  const width = p => Math.max(6, STEP[p.status === 'unknown' ? 'created' : p.status] * 20);
  function pick(p, pay) { sel = p.track; if (side && (pay || window.innerWidth < 1250)) side.scrollIntoView({ behavior: light ? 'auto' : 'smooth', block: 'nearest' }); }
  async function copy(t) { try { await navigator.clipboard.writeText(t); toast('نُسخ رقم التتبع'); } catch (_) { toast('تعذّر النسخ', true); } }
  async function confirm() {
    if (busy || !d) return;
    if (!plan) { toast('أدخل مبلغاً صحيحاً', true); return; }
    busy = true;
    try {
      for (const x of plan) await rpc('dtf_yalidine_confirm_received', { p_order_id: x.id, p_amount: x.amount });
      toast(`سُجّل استلام ${da(got)} وأُضيف إلى الصندوق`);
    } catch (e) { toast(errMsg(e), true); }
    await load(); busy = false;
  }
</script>

<div class="yl">
  <section class="hero"><span class="wa" class:light aria-hidden="true"><svg viewBox="0 0 400 20" preserveAspectRatio="none"><path d="M0 10 Q25 0 50 10 T100 10 T150 10 T200 10 T250 10 T300 10 T350 10 T400 10 V20 H0z"/></svg></span>
    <div class="top">
      <label class="find"><Icon name="search" size={24}/><input aria-label="بحث" placeholder="ابحث برقم التتبع أو اسم الزبون أو رقم الطلبية" bind:value={query}/></label>
      <button type="button" class="sync" disabled={loading} on:click={load}><span class:turn={loading && !light}><Icon name="refresh" size={20}/></span><span>آخر تحديث من ياليدين<b>{synced ? dt(synced) : '—'}</b></span></button>
    </div>
    <div class="pipe">
      {#each TANKS as [k, t, icon, s], i}
        {#if i}<span class="arr" class:light aria-hidden="true"><Icon name="back" size={26}/></span>{/if}
        <button type="button" class="tank t-{k}" aria-pressed={tab === k} on:click={() => tab = tab === k ? 'all' : k}>
          <i class="lv" style="height:{level(sums[k], whole)}%"><svg class:light viewBox="0 0 400 20" preserveAspectRatio="none" aria-hidden="true"><path d="M0 10 Q25 0 50 10 T100 10 T150 10 T200 10 T250 10 T300 10 T350 10 T400 10 V20 H0z"/></svg></i>
          <span class="tx"><small><Icon name={icon} size={19}/>{t}</small><b>{da(sums[k])}</b><small>{parcelsText(all.filter(p => group(p) === k).length)} · {s}</small></span>
        </button>
      {/each}
    </div>
  </section>

  {#if err}<div class="msg" role="alert">{err}</div>{/if}
  {#if act.length && tab !== 'act'}
    <div class="warn"><span class="wi"><Icon name="alert" size={22}/></span><span class="wt"><b>{act.length === 1 ? 'طرد يحتاج تدخّلك' : parcelsText(act.length) + ' تحتاج تدخّلك'}</b><small>{act.map(p => [p.name, reasonText(p.reason), p.tries ? triesText(p.tries) : ''].filter(Boolean).join('، ')).join(' · ')}</small></span><button type="button" on:click={() => { tab = 'act'; sel = act[0].track; }}>اعرضها</button></div>
  {/if}

  {#if !rows && !err}<div class="spinner"></div>
  {:else}
  <div class="cols">
    <section class="left" aria-label="الطرود">
      <div class="chips" role="group" aria-label="تصفية">
        {#each FILTERS as [k, t]}{#if k !== 'nocod' || count(k)}<button type="button" class:on={tab === k} class:hot={k === 'act' && count(k) > 0} aria-pressed={tab === k} on:click={() => tab = k}>{t} <span>{num(count(k))}</span></button>{/if}{/each}
      </div>
      {#each list as p (p.track)}
        <div class="pc"><div class="card tn-{tone(p)}" class:cur={d && p.track === d.track} role="button" tabindex="0" on:click={() => pick(p)} on:keydown={e => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), pick(p))}>
          <div class="r1"><b dir="auto">{p.name || '—'}</b><span class="city">{p.city}</span><span class="pill">{label(p)}</span>{#if p.tries}<span class="pill tr">{triesText(p.tries)}</span>{/if}<span class="grow"></span>{#if p.credit}<span class="pill cr">دَين</span>{/if}<b class="cod">{da(p.total)}</b></div>
          <div class="r2"><b dir="ltr" class="trk">{p.track}</b><bdi dir="ltr">{p.orders.map(o => 'MD' + o.code).join(' · ')}</bdi>{#if p.orders.length > 1}<span class="sh">طرد مشترك، {num(p.orders.length)} طلبيات</span>{/if}{#if p.reason}<span class="why">{reasonText(p.reason)}</span>{/if}<span class="grow"></span><span class="dates">أُرسل {dt(p.sent)}{#if p.paid} · دُفع {dt(p.paid)}{/if}</span></div>
          <div class="r3"><span class="bar" aria-hidden="true"><i style="width:{width(p)}%"></i></span>{#if group(p) === 'ready'}<button type="button" class="pay" on:click|stopPropagation={() => pick(p, true)}>استلمت الدفع</button>{/if}</div>
        </div></div>
      {:else}
        <div class="none"><b>{all.length ? 'لا يوجد طرد هنا' : 'لا توجد طرود ياليدين بعد'}</b>{all.length ? 'غيّر التصفية أو البحث' : ''}</div>
      {/each}
    </section>

    {#if d}
    <aside class="side tn-{tone(d)}" aria-label="تفاصيل الطرد" bind:this={side}>
      <div class="sh1"><div><b dir="auto">{d.name || '—'}</b><span>{d.city}</span></div><span class="pill">{label(d)}</span></div>
      <button type="button" class="copy" title="انسخ رقم التتبع" on:click={() => copy(d.track)}><small>رقم التتبع</small><b dir="ltr">{d.track}</b><Icon name="copy" size={20}/></button>
      <div class="amt"><i class="lv" style="height:{Math.max(18, width(d))}%"><svg class:light viewBox="0 0 400 20" preserveAspectRatio="none" aria-hidden="true"><path d="M0 10 Q25 0 50 10 T100 10 T150 10 T200 10 T250 10 T300 10 T350 10 T400 10 V20 H0z"/></svg></i><span class="tx"><small>{d.credit && !d.total ? 'لا شيء يُحصَّل، المبلغ دَين على الزبون' : 'المبلغ الذي تحصّله ياليدين'}</small><b>{da(d.total)}</b></span></div>
      <div><h3>{d.orders.length > 1 ? `طرد مشترك، ${d.orders.length} طلبيات` : 'طلبية واحدة في الطرد'}</h3>
        <div class="ords">{#each d.orders as o (o.id)}<button type="button" on:click={() => openOrder(o.id)}><b dir="ltr">MD{o.code}</b><small>{o.ship_paid_at ? 'دُفع ' + dt(o.ship_paid_at) : o.ship_credit ? 'دَين' : ''}</small><span class="grow"></span><b>{da(o.ship_cod)}</b><Icon name="back" size={16}/></button>{/each}</div>
      </div>
      <div><h3>مسار الطرد</h3>
        {#if steps.length}<div class="tl">{#each steps as e}<div class="ev {e.kind}" class:last={e.last}><i aria-hidden="true"></i><span><b>{e.text}</b>{#if e.where}<small><bdi>{e.where}</bdi></small>{/if}</span><bdi dir="ltr">{e.at}</bdi></div>{/each}</div>
        {:else}<p class="quiet">لم تُرسل ياليدين أي حركة لهذا الطرد بعد.</p>{/if}
      </div>
      {#if group(d) === 'ready'}
        <div class="payb"><b>استلمتَ المال من ياليدين؟</b>
          <label>المبلغ المستلم<input inputmode="numeric" dir="ltr" value={typed} on:input={e => e.currentTarget.value = typed = e.currentTarget.value.replace(/\D/g, '')} on:keydown={e => e.key === 'Enter' && confirm()}/><span>دج</span></label>
          {#if got && got !== d.wait}<small class="diff">{got < d.wait ? 'أقل من المنتظر بـ ' + da(d.wait - got) : 'أكثر من المنتظر بـ ' + da(got - d.wait)}</small>{/if}
          <button type="button" class="go" disabled={busy || !plan} on:click={confirm}>{busy ? 'جارٍ التسجيل…' : 'تأكيد استلام ' + da(got)}</button>
          <small class="foot">يُضاف إلى «Caisse Réception» مرة واحدة فقط</small>
        </div>
      {:else}
        <div class="note">{d.status === 'paid' ? `دُفع في ${dt(d.paid)} ودخل الصندوق` : d.nocod ? (d.credit ? 'سُلِّم، والمبلغ مسجَّل دَيناً على الزبون' : 'سُلِّم، ولا مبلغ يُحصَّل') : ['returned', 'cancelled'].includes(d.status) ? 'الطرد لن يُسلَّم، لا مال يُنتظر' : 'المال غير متاح قبل التسليم'}</div>
      {/if}
    </aside>
    {/if}
  </div>
  {/if}
</div>

<style>
  .yl { display: flex; flex-direction: column; gap: 12px; } small { font-size: 14px; } button { font: inherit; color: inherit; cursor: pointer; border: 0; } button:focus-visible, .card:focus-visible { outline: 2px solid #A8E2BF; outline-offset: 2px; } button:disabled { cursor: not-allowed; opacity: .55; } .grow { flex: 1; }
  .hero { position: relative; overflow: hidden; border: 1px solid #2C5A40; border-radius: 30px; background: linear-gradient(265deg, #1C5C3A, #143624 45%, #0F2419); padding: 16px 20px; display: flex; flex-direction: column; gap: 14px; } .hero > *:not(.wa) { position: relative; }
  .wa { position: absolute; left: 0; right: 0; bottom: 0; height: 24px; overflow: hidden; opacity: .28; } .wa svg, .lv svg { display: block; width: 200%; height: 100%; fill: #2FA463; animation: drift 9s linear infinite; } .wa.light svg, .lv svg.light { animation: none; }
  .top { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
  .find { flex: 1 1 380px; min-width: 0; display: flex; align-items: center; gap: 14px; min-height: 60px; padding: 0 22px; border: 1px solid #3C8D60; border-radius: 30px; background: #07100B; box-shadow: inset 0 3px 12px #000c; color: #8FF0BC; } .find input { flex: 1; min-width: 0; width: 0; border: 0; outline: 0; background: transparent; color: #EEF4F0; font-size: 18px; }
  .sync { min-height: 60px; padding: 0 22px; border: 1px solid #3C8D60; border-radius: 30px; background: #123021; color: #D9F5E5; display: flex; align-items: center; gap: 10px; text-align: start; font-size: 14px; line-height: 1.25; } .sync b { display: block; font-size: 16px; } .sync > span:first-child { display: grid; } .turn { animation: spin .9s linear infinite; }
  .pipe { display: grid; grid-template-columns: minmax(0, 1fr) 44px minmax(0, 1fr) 44px minmax(0, 1fr); align-items: center; } .arr { display: grid; place-items: center; color: #8FF0BC; animation: arr 1.6s ease-in-out infinite; } .arr.light { animation: none; }
  .tank, .amt { position: relative; overflow: hidden; border-radius: 28px; background: #08110C; box-shadow: inset 12px 0 20px -12px #ffffff33, inset -12px 0 20px -12px #000; } .tank { height: 112px; padding: 0; border: 1px solid var(--e); color: #EEF4F0; } .tank[aria-pressed='true'] { border-color: #8FF0BC; box-shadow: 0 0 0 2px #8FF0BC55, inset 12px 0 20px -12px #ffffff33, inset -12px 0 20px -12px #000; } .tank:hover { filter: brightness(1.08); }
  .t-transit { --a: #2A5FA8; --b: #4F8DE0; --e: #3B6FB5; } .t-ready { --a: #12776C; --b: #2CB5A5; --e: #2A8F84; } .t-paid { --a: #1B6E44; --b: #2C8F5A; --e: #38634C; }
  .lv { position: absolute; left: 0; right: 0; bottom: 0; background: linear-gradient(180deg, var(--a), var(--b)); transition: height .8s cubic-bezier(.3, 1.3, .5, 1); } .lv svg { position: absolute; left: 0; bottom: calc(100% - 1px); height: 12px; fill: var(--a); }
  .tx { position: absolute; inset: 0; padding: 0 10px; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; text-shadow: 0 1px 7px #000, 0 0 3px #000; } .tx small { display: flex; align-items: center; gap: 7px; } .tx b { font-size: 27px; font-weight: 700; line-height: 1.25; white-space: nowrap; }
  .msg { padding: 12px 18px; border: 1px solid #8A2A20; border-radius: 22px; background: #2A0F0C; color: #FFB4AC; }
  .warn { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; padding: 10px 18px 10px 12px; border: 1px solid #8A5A1E; border-radius: 26px; background: #2A1E08; color: #FFE0A0; } .wi { flex: none; width: 44px; height: 44px; border-radius: 50%; background: #5A3F0C; display: grid; place-items: center; } .wt { flex: 1 1 300px; min-width: 0; } .wt b { display: block; font-size: 17px; } .wt small { color: #F3D9A4; } .warn button { min-height: 46px; padding: 0 20px; border-radius: 23px; background: #F0B84A; color: #1C1303; font-weight: 700; }
  .cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(370px, 450px); gap: 16px; align-items: start; } .left { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  .chips { display: flex; flex-wrap: wrap; gap: 7px; margin-bottom: 2px; } .chips button { min-height: 42px; padding: 0 15px; border: 1px solid #2A3D32; border-radius: 21px; background: #131F18; color: #D5E3DB; font-weight: 600; font-size: 14px; white-space: nowrap; } .chips span { opacity: .8; } .chips .hot { border-color: #8A5A1E; color: #FFE0A0; } .chips .on { border-color: #5CC98A; background: #1F6B42; color: #fff; }
  .pc { container-type: inline-size; } .card { cursor: pointer; display: flex; flex-direction: column; gap: 7px; padding: 11px 16px 12px; border: 1px solid #24372B; border-radius: 24px; background: #111C16; transition: border-color .15s, background .15s; } .card:hover { border-color: #38634C; } .card.cur { border-color: #5CC98A; background: #14261C; }
  .tn-gray { --pb: #26332B; --pi: #C3D1C9; --a: #3D5347; --b: #55705F; } .tn-blue { --pb: #1B3558; --pi: #A9CCFF; --a: #2A5FA8; --b: #4F8DE0; } .tn-indigo { --pb: #2B2A5C; --pi: #C3BEFF; --a: #4B48B8; --b: #7C78F0; } .tn-amber { --pb: #523706; --pi: #FFE0A0; --a: #85590B; --b: #C08A1C; } .tn-teal { --pb: #0F3A36; --pi: #7FEBDC; --a: #12776C; --b: #2CB5A5; } .tn-green { --pb: #14432B; --pi: #8FF0BC; --a: #1B6E44; --b: #2C8F5A; } .tn-red { --pb: #4A1712; --pi: #FFB4AC; --a: #8A2A20; --b: #C24A3C; }
  .r1 { display: flex; align-items: center; gap: 10px; min-width: 0; } .r1 > b:first-child { font-size: 17px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .city { flex: none; font-size: 14px; color: #B8C7BE; } .cod { flex: none; font-size: 20px; white-space: nowrap; }
  .pill { flex: none; padding: 2px 12px; border-radius: 12px; background: var(--pb); color: var(--pi); font-size: 13px; font-weight: 600; white-space: nowrap; } .pill.tr { background: #5A3F0C; color: #FFE0A0; } .pill.cr { background: #4A1712; color: #FFB4AC; }
  .r2 { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 12px; font-size: 14px; color: #B8C7BE; } .trk { color: #D9F5E5; letter-spacing: .5px; } .sh { color: #FFD98A; font-weight: 600; } .why { color: #F3D9A4; } .dates { white-space: nowrap; }
  .r3 { display: flex; align-items: center; gap: 12px; } .bar { position: relative; flex: 1; height: 12px; border-radius: 6px; background: #07100B; box-shadow: inset 0 2px 5px #000; overflow: hidden; } .bar i { position: absolute; top: 0; bottom: 0; right: 0; border-radius: 6px; background: linear-gradient(270deg, var(--a), var(--b)); transition: width .8s cubic-bezier(.3, 1.3, .5, 1); } .bar::after { content: ''; position: absolute; inset: 0; background: repeating-linear-gradient(90deg, transparent 0 calc(20% - 2px), #0B120E calc(20% - 2px) 20%); }
  .pay { flex: none; min-height: 40px; padding: 0 18px; border-radius: 20px; background: #5CC98A; color: #04140B; font-weight: 700; white-space: nowrap; } .pay:hover, .go:hover:not(:disabled) { filter: brightness(1.1); }
  .none { padding: 46px 20px; border: 1px dashed #2A3D32; border-radius: 26px; text-align: center; color: #B8C7BE; } .none b { display: block; font-size: 20px; color: #EEF4F0; }
  .side { min-width: 0; border: 1px solid #38634C; border-radius: 30px; background: #0E1813; padding: 18px; display: flex; flex-direction: column; gap: 14px; position: sticky; top: var(--bar-top, 12px); max-height: calc(100vh - var(--bar-top, 12px) - 12px); overflow: auto; } h3 { margin: 0 0 8px; font-size: 16px; }
  .sh1 { display: flex; align-items: flex-start; gap: 12px; } .sh1 > div { flex: 1; min-width: 0; } .sh1 b { display: block; font-size: 22px; line-height: 1.3; } .sh1 div span { color: #B8C7BE; } .sh1 .pill { padding: 4px 14px; border-radius: 15px; font-size: 14px; }
  .copy { display: flex; align-items: center; gap: 12px; min-height: 52px; padding: 0 18px; border: 1px dashed #38634C; border-radius: 26px; background: #07100B; color: #D9F5E5; } .copy small { color: #B8C7BE; } .copy b { flex: 1; text-align: center; font-size: 20px; letter-spacing: 1.5px; } .copy:hover { border-color: #5CC98A; }
  .amt { flex: none; height: 92px; border: 1px solid var(--b); border-radius: 26px; } .amt .tx small { display: block; } .amt .tx b { font-size: 28px; line-height: 1.2; }
  .ords { display: flex; flex-direction: column; gap: 6px; } .ords button { display: flex; align-items: center; gap: 12px; min-height: 46px; padding: 0 16px; border: 1px solid #24372B; border-radius: 23px; background: #131F18; color: #EEF4F0; } .ords button:hover { border-color: #38634C; } .ords small { color: #B8C7BE; } .ords :global(svg) { color: #8FF0BC; }
  .tl { position: relative; display: flex; flex-direction: column; gap: 10px; padding-inline-start: 6px; } .tl::before { content: ''; position: absolute; top: 8px; bottom: 8px; inset-inline-start: 12px; width: 2px; background: #24372B; }
  .ev { position: relative; display: flex; align-items: flex-start; gap: 12px; } .ev i { flex: none; margin-top: 4px; width: 14px; height: 14px; border-radius: 50%; background: #3D5347; box-shadow: 0 0 0 4px #0E1813; } .ev span { flex: 1; min-width: 0; line-height: 1.35; } .ev b { font-size: 15px; color: #C3D1C9; } .ev small { display: block; color: #B8C7BE; } .ev bdi { flex: none; font-size: 14px; color: #B8C7BE; white-space: nowrap; }
  .ev.last i { background: #5CC98A; box-shadow: 0 0 0 4px #0E1813, 0 0 10px #5CC98A99; } .ev.last b { color: #EEF4F0; } .ev.bad i { background: #F0B84A; } .ev.bad b { color: #FFE0A0; } .ev.bad.last i { box-shadow: 0 0 0 4px #0E1813, 0 0 10px #F0B84A99; } .quiet { color: #B8C7BE; }
  .payb { padding: 14px; border: 1px solid #2C8F5A; border-radius: 26px; background: #10261A; display: flex; flex-direction: column; gap: 10px; } .payb > b { font-size: 17px; } .payb label { display: flex; align-items: center; gap: 10px; font-size: 14px; color: #D5E3DB; } .payb input { flex: 1; min-width: 0; min-height: 52px; padding: 0 12px; border: 1px solid #3C8D60; border-radius: 26px; background: #050B08; color: #EEF4F0; text-align: center; font-size: 22px; font-weight: 700; }
  .diff { color: #FFE0A0; } .go { min-height: 56px; border-radius: 28px; background: #5CC98A; color: #04140B; font-size: 18px; font-weight: 700; } .foot { font-size: 13px; color: #B8C7BE; text-align: center; }
  .note { padding: 12px 16px; border: 1px solid #24372B; border-radius: 22px; background: #131F18; color: #C3D1C9; font-size: 15px; text-align: center; font-weight: 600; } .tn-green .note { border-color: #2C8F5A; background: #10261A; color: #8FF0BC; } .tn-red .note { border-color: #8A2A20; background: #2A0F0C; color: #FFB4AC; }
  @container (max-width: 620px) { .dates { display: none; } .r1 { flex-wrap: wrap; } }
  @media (max-width: 1250px) { .cols { grid-template-columns: minmax(0, 1fr); } .side { position: static; max-height: none; } }
  @media (max-width: 900px) { .pipe { grid-template-columns: minmax(0, 1fr); gap: 8px; } .arr { display: none; } .tank { height: 76px; } .tank .tx small:last-child { display: none; } .tx b { font-size: 23px; } .hero { padding: 14px; border-radius: 26px; } .sync { flex: 1 1 100%; } }
  .arr :global(svg), .ords :global(svg) { transform: scaleX(-1); }
  @keyframes drift { to { transform: translateX(-50%); } } @keyframes arr { 50% { transform: translateX(-5px); opacity: .55; } } @keyframes spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .wa svg, .lv svg, .arr, .turn { animation: none; } .lv, .bar i { transition: none; } }
</style>
