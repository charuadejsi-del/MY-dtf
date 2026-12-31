<script>
  // Commandes à confirmer : un client, un appel, une seule décision envoyée pour toutes ses commandes.
  import { onMount } from 'svelte';
  import { sb, q, rpc, viewRpc, signedUrls, errMsg } from '../lib/sb.js';
  import { settings, services, svcName, toast, openModal } from '../lib/store.js';
  import { da, m, num, dt, dur, minsSince, size } from '../lib/fmt.js';
  import { confirmationsTick } from '../lib/operationSync.js';
  import { eachOrder } from '../lib/orderSteps.js';
  import { ordersText, initial } from '../lib/orderBoard.js';
  import { groupCalls, choice, canReject, plan, price, callsText } from '../lib/confirmCalls.js';
  import { filmLayout, picturePath, knownSize } from '../lib/orderView.js';
  import { extOf } from '../lib/files.js';
  import { fileName } from '../lib/orderFiles.js';
  import { purgeCancelledR2 } from '../lib/r2Cancelled.js';
  import { openOrder } from '../lib/openOrder.js';
  import { lightMotion } from '../lib/lightMotion.js';
  import Icon from '../components/Icon.svelte';
  import FilmView from '../components/FilmView.svelte';
  import FileWindow from './FileWindow.svelte';
  const light = lightMotion(), WHY = ['الزبون ألغى', 'الملف غير صالح', 'لا يرد'];
  let rows = null, extra = {}, imgs = {}, urls = {}, error = '', n = 0, sel = '', later = [], picks = {}, why = {}, note = '', busy = false, copied = false, clock = 0, iw = 1200; $: small = iw < 600;
  async function load() {
    const s = ++n;
    try {
      const r = await viewRpc('dtf_orders_to_confirm'); if (s !== n) return;
      const ids = r.map(o => o.id);
      const [x, im] = ids.length ? await Promise.all([q(sb.from('dtf_orders').select('id,client_id,delivery_mode,ship_wilaya').in('id', ids)), q(sb.from('dtf_order_images').select('*').in('order_id', ids))]) : [[], []];
      if (s !== n) return;
      extra = Object.fromEntries(x.map(o => [o.id, o])); imgs = im.reduce((a, i) => { (a[i.order_id] ||= []).push(i); return a; }, {}); rows = r; error = '';
      signedUrls(im.map(picturePath)).then(u => { if (s === n) urls = u || {}; }).catch(() => {});
    } catch (e) { if (s === n) error = errMsg(e); }
  }
  $: $confirmationsTick, load();
  onMount(() => { const t = setInterval(() => (clock += 1), 60000); return () => clearInterval(t); });
  $: calls = groupCalls(rows || [], extra, later); $: cur = calls.find(c => c.key === sel) || calls[0] || null;
  let seen = ''; $: if (cur && cur.key !== seen) { seen = cur.key; note = ''; }
  $: job = cur ? plan(cur.orders, picks, why) : null; $: all = rows || [];
  $: wait = (clock, iso => minsSince(iso)); $: oldest = calls.length ? calls.reduce((a, c) => (Date.parse(c.since) < Date.parse(a) ? c.since : a), calls[0].since) : null;
  $: DOTS = Object.fromEntries(($services || []).map((v, i) => [v.id, ['#5CC98A', '#5B9DF9', '#2DD4BF', '#FBBF24', '#F472B6', '#A78BFA', '#FB923C'][i % 7]]));
  $: films = Object.fromEntries(all.map(o => { const f = filmLayout(imgs[o.id] || [], +$settings?.film_width_cm || 58, +$settings?.gap_cm || .3, $settings?.allow_rotation !== false); return [o.id, f && { f, s: Math.min((small ? 176 : 250) / f.width, Math.max(146 / f.length, 2.4)) }]; }));
  $: files = Object.fromEntries(Object.values(imgs).flat().map(i => [i.id, { url: urls[picturePath(i)] }]));
  const codes = l => (l.length === 1 ? 'MD' + l[0].code : l.length === 2 ? 'الطلبيتين' : ordersText(l.length));
  $: text = !job ? '' : busy ? 'لحظة…' : job.missing ? 'اختر سبب الرفض أولاً' : job.yes.length ? `أكّد ${codes(job.yes)}، ${da(job.sum)}${job.no.length ? `، وارفض ${codes(job.no)}` : ''}` : job.no.length ? `ارفض ${codes(job.no)} وأبلغ الزبون` : 'بانتظار ملفات الزبون';
  const tone = (j, b) => (!j || b || j.missing || !(j.yes.length + j.no.length) ? 'off' : j.yes.length ? '' : 'bad');
  const nextKey = () => calls.find(c => c.key !== cur.key)?.key || '';
  function postpone() { const k = cur.key, to = nextKey(); later = [...later.filter(x => x !== k), k]; sel = to || k; }
  async function send() {
    if (busy || !job || job.missing || !(job.yes.length + job.no.length)) return;
    busy = true; const { yes, no, wait: held } = job, to = nextKey(), text1 = note.trim() || null;
    const act = Object.fromEntries([...yes.map(o => [o.id, () => rpc('dtf_confirm_order', { p_order: o.id, p_note: text1 })]), ...no.map(o => [o.id, () => rpc('dtf_reject_unconfirmed', { p_order: o.id, p_reason: String(why[o.id]).trim() })])]);
    const r = await eachOrder([...yes, ...no], o => act[o.id]());
    if (r.ok.some(o => no.includes(o))) purgeCancelledR2({ force: true });
    if (r.bad.length) toast(r.bad.map(b => `MD${b.o.code}: ${b.msg}`).join(' · '), true);
    else { toast(yes.length && no.length ? 'أُرسل القرار، ووصل إشعار للزبون' : yes.length ? 'تم التأكيد، ووصل إشعار للزبون' : 'رُفضت، ووصل السبب للزبون'); if (!held.length) sel = to; }
    const gone = new Set(r.ok.map(o => o.id)); rows = rows.filter(o => !gone.has(o.id)); note = r.bad.length ? note : '';
    await load(); busy = false;
  }
  const copy = () => navigator.clipboard?.writeText(cur.phone).then(() => { copied = true; setTimeout(() => (copied = false), 1500); }, () => toast(cur.phone));
  const openFile = o => ((imgs[o.id] || []).length ? openModal(FileWindow, { o, imgs: imgs[o.id], stage: true }) : openOrder(o.id));
  const place = o => (!o.delivery_mode ? '—' : o.delivery_mode === 'pickup' ? 'من الورشة' : o.ship_wilaya ? 'توصيل، ' + o.ship_wilaya : 'توصيل');
</script>
<svelte:window bind:innerWidth={iw}/>
<div class="cf">
  <section class="hero"><div class="wa" class:light aria-hidden="true"><svg viewBox="0 0 400 20" preserveAspectRatio="none"><path d="M0 10 Q25 0 50 10 T100 10 T150 10 T200 10 T250 10 T300 10 T350 10 T400 10 V20 H0z"/></svg></div>
    <div class="hr"><span class="hi"><Icon name="phone" size={25}/></span><div><h2>بانتظار التأكيد</h2><span>{#if !rows}جارٍ القراءة…{:else if all.length}{ordersText(all.length)} عند {callsText(calls.length)}، {m(all.reduce((a, o) => a + (+o.billed_meters || 0), 0))}، {da(all.reduce((a, o) => a + price(o), 0))}{:else}لا أحد ينتظر{/if}</span></div>{#if oldest}<em><Icon name="clock" size={18}/>أقدمهم منذ {dur(wait(oldest))}</em>{/if}</div></section>
  {#if error}<div class="notice bad" role="alert">{error} <button type="button" class="btn quiet sm" on:click={load}>إعادة المحاولة</button></div>{/if}
  {#if !rows}{#if !error}<div class="spinner"></div>{/if}
  {:else if !cur}<div class="none"><span class="sea" class:light aria-hidden="true"></span><div><span class="ok"><Icon name="check" size={42} stroke={2.4}/></span><b>لا توجد طلبيات بانتظار التأكيد</b></div></div>
  {:else}
    <div class="two">
      <section class="qu" aria-label="الزبائن المنتظرون"><b class="qt">اتصل بهم بالترتيب</b><div class="ql">{#each calls as c (c.key)}<button type="button" class="c" class:on={c.key === cur.key} aria-current={c.key === cur.key ? 'true' : undefined} disabled={busy} on:click={() => (sel = c.key)}><i aria-hidden="true" style="width:{Math.max(8, Math.min(100, wait(c.since) / 720 * 100))}%"></i><span class="av">{initial(c.name)}</span><span class="cn"><b dir="auto">{c.name}</b><small>{ordersText(c.orders.length)}، {da(c.orders.reduce((a, o) => a + price(o), 0))}</small></span><span class="cw">{dur(wait(c.since))}</span></button>{/each}</div></section>
      {#key cur.key}<section class="call" aria-label="المكالمة">
        <header><span class="av big1">{initial(cur.name)}</span><div class="who"><b dir="auto">{cur.name}</b><small>{cur.code ? `زبون ${cur.code}، ` : ''}{cur.orders.length > 1 ? `${ordersText(cur.orders.length)} في مكالمة واحدة` : 'طلبية واحدة'}{cur.trusted ? '، زبون مميّز' : ''}</small></div>
          {#if cur.phone}<div class="tel"><a href="tel:{cur.phone}" aria-label="اتصل بالزبون {cur.phone}"><span class="pi"><u class:light></u><Icon name="phone" size={22} stroke={2.1}/></span><span dir="ltr">{cur.phone}</span></a><button type="button" on:click={copy} aria-label="نسخ الرقم"><Icon name="copy" size={20}/><span>{copied ? 'نُسخ' : 'نسخ'}</span></button></div>{:else}<p class="msg">لا يوجد رقم هاتف مسجّل.</p>{/if}</header>
        <div class="os">{#each cur.orders as o (o.id)}{@const d = choice(o, picks)}{@const im = imgs[o.id] || []}{@const v = films[o.id]}
          <article class:no={d === 'no'}>
            <div class="oh"><button type="button" class="md" dir="ltr" title="كل التفاصيل" on:click={() => openOrder(o.id)}>MD{o.code}</button><i style="background:{DOTS[o.service_id || 'dtf'] || '#5CC98A'}"></i><span class="sv" dir="auto">{svcName(o.service_id || 'dtf')}</span><time>{dt(o.created_at)}</time></div>
            <button type="button" class="fz" on:click={() => openFile(o)} aria-label="افتح ملف MD{o.code}">{#if v}<FilmView film={v.f} {files} mode={im.some(x => files[x.id]?.url) ? 'pic' : 'size'} s={v.s} rulers={false} cap={150 / v.s}/>{:else}<span class="nf"><Icon name="file" size={30}/>{im.length ? 'المقاس غير مسجّل' : 'لم يصل الملف بعد'}</span>{/if}{#if im.length}<span class="ext" class:pdf={extOf(fileName(im[0])) === 'PDF'}>{im.length > 1 ? `${im.length} ملفات` : extOf(fileName(im[0])).slice(0, 4)}</span>{/if}<span class="eye"><Icon name="eye" size={17}/>{im.length ? 'الملف' : 'التفاصيل'}</span></button>
            <div class="ob">
              <div class="k"><div><small>المقاس</small><b>{im.length === 1 && knownSize(im[0]) ? size(im[0].width_cm, im[0].height_cm) : im.length > 1 ? `${num(im.length)} ملفات` : '—'}</b></div><div><small>المتراج</small><b>{+o.billed_meters > 0 ? m(o.billed_meters) : 'لم يُحسب'}</b></div><div><small>الاستلام</small><b dir="auto">{place(o)}</b></div><div class="pr"><small>السعر</small><b>{da(price(o))}</b></div></div>
              {#if o.client_note}<p class="msg blue" dir="auto">ملاحظة الزبون: {o.client_note}</p>{/if}
              {#if o.confirmation_has_files === false}<p class="msg">بانتظار رفع الملف، لا يمكن تأكيدها الآن.</p>{/if}
              {#if canReject(o)}<div class="dc" role="group" aria-label="قرار MD{o.code}"><button type="button" class:on={d === 'yes'} aria-pressed={d === 'yes'} disabled={busy || o.confirmation_has_files === false && d !== 'no'} on:click={() => (picks = { ...picks, [o.id]: 'yes' })}><Icon name="check" size={18} stroke={2.2}/>{o.confirmation_has_files === false ? 'تنتظر الملف' : 'مقبولة'}</button><button type="button" class="n" class:on={d === 'no'} aria-pressed={d === 'no'} disabled={busy} on:click={() => (picks = { ...picks, [o.id]: 'no' })}><Icon name="x" size={18} stroke={2.2}/>مرفوضة</button></div>
              {:else}<p class="msg">بدأ العمل عليها، يمكن تأكيدها فقط.</p>{/if}
              {#if d === 'no'}<div class="wy"><div role="group" aria-label="سبب الرفض">{#each WHY as t}<button type="button" class:on={why[o.id] === t} aria-pressed={why[o.id] === t} disabled={busy} on:click={() => (why = { ...why, [o.id]: t })}>{t}</button>{/each}</div><input aria-label="سبب آخر لرفض MD{o.code}" maxlength="1000" placeholder="أو اكتب السبب، يصل للزبون" disabled={busy} value={why[o.id] || ''} on:input={e => (why = { ...why, [o.id]: e.currentTarget.value })}/></div>{/if}
            </div>
          </article>{/each}</div>
        <div class="ft"><input aria-label="ملاحظة المكالمة" maxlength="1000" placeholder="ملاحظة المكالمة، اختيارية" disabled={busy || !job.yes.length} bind:value={note}/><button type="button" class="go {tone(job, busy)}" disabled={tone(job, busy) === 'off'} on:click={send}><Icon name={tone(job, busy) === 'bad' ? 'x' : 'check'} size={22} stroke={2.4}/><span>{text}</span></button>{#if calls.length > 1}<button type="button" class="lt" disabled={busy} on:click={postpone}>لاحقاً</button>{/if}</div>
      </section>{/key}
    </div>
  {/if}
</div>
<style>
  .cf { container-type: inline-size; display: flex; flex-direction: column; gap: 16px; } small { font-size: 14px; } button:focus-visible, a:focus-visible { outline: 2px solid #A8E2BF; outline-offset: 2px; } button:disabled { cursor: not-allowed; }
  .hero { position: relative; overflow: hidden; border: 1px solid #8A5528; border-radius: 24px; background: linear-gradient(265deg, #6B3410, #3A1D0A 50%, #21130A); } .wa { position: absolute; left: 0; right: 0; bottom: 0; height: 26px; background: #6E3A17; opacity: .75; } .wa svg { position: absolute; left: 0; top: -11px; width: 200%; height: 12px; animation: drift 9s linear infinite; } .wa path { fill: #6E3A17; } .light svg { animation: none; }
  .hr { position: relative; display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; min-height: 90px; padding: 14px 20px; } .hr > div { flex: 1; min-width: 200px; } .hi { flex: none; width: 50px; height: 50px; border-radius: 16px; background: #2A1508; border: 1px solid #B36A34; color: #FFBE8A; display: grid; place-items: center; } h2 { font-size: 26px; line-height: 1.2; } .hr div span { font-size: 15px; color: #FFE0C4; } em { font-style: normal; display: flex; align-items: center; gap: 8px; min-height: 42px; padding: 0 16px; border-radius: 21px; background: #2A1508; border: 1px solid #B36A34; color: #FFD9B8; font-weight: 600; }
  .two { display: grid; grid-template-columns: minmax(280px, 380px) minmax(0, 1fr); gap: 16px; align-items: start; } .qu, .ql { display: flex; flex-direction: column; gap: 10px; min-width: 0; } .qt { padding: 0 4px; font-size: 16px; }
  .c { position: relative; overflow: hidden; width: 100%; padding: 14px 16px; border: 1px solid #24372B; border-radius: 22px; background: #111C16; text-align: right; display: flex; align-items: center; gap: 12px; } .c:hover { border-color: #B36A34; } .c.on { border-color: #FFBE8A; background: #2A1A0E; } .c > i { position: absolute; top: 0; bottom: 0; right: 0; background: linear-gradient(270deg, #9C4A1166, #E07A2C1f); } .c > span { position: relative; } .cn { flex: 1; min-width: 0; } .cn b { display: block; font-size: 17px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .cn small { color: #C3D1C9; } .cw { flex: none; font-size: 14px; font-weight: 600; color: #FFBE8A; }
  .av { flex: none; width: 46px; height: 46px; border-radius: 50%; background: #1C4A32; color: #A8E2BF; display: grid; place-items: center; font-weight: 700; font-size: 18px; } .big1 { width: 64px; height: 64px; font-size: 26px; }
  .call { min-width: 0; padding: 20px; border: 1px solid #38634C; border-radius: 28px; background: #0E1813; display: flex; flex-direction: column; gap: 16px; animation: in .34s cubic-bezier(.2, .9, .2, 1); } header { display: flex; align-items: center; flex-wrap: wrap; gap: 14px 16px; } .who { flex: 1 1 200px; min-width: 0; } .who b { display: block; font-size: 25px; line-height: 1.3; text-align: right; overflow-wrap: anywhere; } .who small { font-size: 15px; color: #B8C7BE; }
  .tel { display: flex; gap: 10px; } .tel a { display: flex; align-items: center; justify-content: center; gap: 14px; min-height: 62px; padding: 0 26px; border-radius: 31px; background: #5CC98A; color: #04140B; font-size: 23px; font-weight: 700; white-space: nowrap; } .tel a:hover, .go:hover { filter: brightness(1.1); } .pi { position: relative; width: 34px; height: 34px; display: grid; place-items: center; } .pi u { position: absolute; inset: 0; border: 2px solid #04140B; border-radius: 50%; animation: ring 2.2s ease-out infinite; } .pi u.light { animation: none; opacity: .35; } .tel button, .lt { min-height: 62px; padding: 0 20px; border: 1px solid #2A3D32; border-radius: 31px; background: #18241D; font-weight: 600; display: flex; align-items: center; justify-content: center; gap: 8px; } .tel button:hover, .lt:hover { border-color: var(--accent2); }
  .os { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 400px), 1fr)); gap: 14px; } article { min-width: 0; max-width: 860px; border: 1px solid #38634C; border-radius: 22px; overflow: hidden; background: #111C16; transition: border-color .2s; } article.no { border-color: #A14B45; } .oh { display: flex; align-items: center; gap: 10px; padding: 10px 16px 9px; } .md { min-height: 36px; background: none; font-size: 21px; font-weight: 700; } .md:hover { color: var(--accent2); text-decoration: underline; } .oh i { flex: none; width: 8px; height: 8px; border-radius: 50%; } .sv { flex: 1; min-width: 0; font-size: 14px; color: #C3D1C9; text-align: right; } time { flex: none; font-size: 14px; color: #A6B7AD; }
  .fz { position: relative; display: grid; place-items: center; width: 100%; height: 186px; border-radius: 0; border-block: 1px solid #1F2E25; background: radial-gradient(320px 180px at 50% 45%, #1D3A2A, #0B1610); overflow: hidden; } .fz:hover .eye { filter: brightness(1.2); } .nf { display: grid; justify-items: center; gap: 6px; color: #A6B7AD; } .ext, .eye { position: absolute; bottom: 10px; min-height: 36px; padding: 0 13px; border-radius: 18px; display: flex; align-items: center; gap: 6px; font-weight: 700; font-size: 13px; } .ext { right: 12px; background: #2A5FAA; } .ext.pdf { background: #C53434; } .eye { left: 12px; background: #1F6B42; font-size: 14px; }
  .ob { padding: 12px 14px 14px; display: flex; flex-direction: column; gap: 10px; } .k { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; } .k > div { padding: 8px 4px; border-radius: 13px; background: #0B1610; text-align: center; min-width: 0; } .k small { display: block; font-size: 13px; color: #A6B7AD; } .k b { font-weight: 600; font-size: 14px; overflow-wrap: anywhere; } .pr b { color: #8FF0BC; } .msg { padding: 9px 13px; border-radius: 13px; background: #3A220C; color: #FFE0C4; font-size: 14px; } .msg.blue { background: #14233A; color: #D5E4FF; }
  .dc { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 4px; border: 1px solid #24372B; border-radius: 27px; background: #0B1610; } .dc button { min-height: 44px; border-radius: 22px; background: transparent; color: #C3D1C9; font-weight: 600; display: flex; align-items: center; justify-content: center; gap: 8px; transition: background .2s; } .dc .on { background: #1F6B42; color: #fff; } .dc .n.on { background: #8E2F2A; } .wy { display: flex; flex-direction: column; gap: 8px; animation: in .28s cubic-bezier(.2, .9, .2, 1); } .wy div { display: flex; flex-wrap: wrap; gap: 7px; } .wy button { min-height: 42px; padding: 0 15px; border: 1px solid #5A2F2C; border-radius: 21px; background: #241413; font-size: 14px; font-weight: 600; } .wy .on { background: #8E2F2A; border-color: #FF9C94; } .wy input { min-height: 44px; }
  .ft { display: flex; flex-wrap: wrap; gap: 12px; } .ft input { flex: 1 1 240px; min-height: 62px; padding: 0 22px; border-radius: 31px; background: #0B1610; } .go { flex: 1 1 340px; min-height: 62px; padding: 8px 24px; border-radius: 31px; background: #5CC98A; color: #04140B; font-size: 18px; font-weight: 700; display: flex; align-items: center; justify-content: center; gap: 12px; text-align: center; transition: background .25s; } .go.bad { background: #B73E37; color: #fff; } .go.off { background: #24372B; color: #B8C7BE; filter: none; }
  .none { position: relative; overflow: hidden; min-height: 380px; border: 1px solid #2B6A4A; border-radius: 28px; background: #0A1510; display: grid; place-items: center; text-align: center; } .none > div { position: relative; } .ok { display: inline-grid; place-items: center; width: 84px; height: 84px; border-radius: 50%; background: #2B8A57; } .none b { display: block; margin-top: 14px; font-size: 23px; } .sea { position: absolute; left: -100px; right: -100px; bottom: 0; height: 38%; background: linear-gradient(180deg, #1F7A4C, #0F422B); border-radius: 46% 54% 0 0 / 22px 14px 0 0; animation: sway 6s ease-in-out infinite alternate; } .sea.light { animation: none; }
  @container (max-width: 900px) { .two { grid-template-columns: minmax(0, 1fr); } .qt { display: none; } .ql { flex-direction: row; overflow-x: auto; scrollbar-width: none; padding-bottom: 2px; } .c { flex: 1 0 210px; padding: 10px 13px; } .c .av { width: 38px; height: 38px; font-size: 16px; } }
  @container (max-width: 560px) { .call { padding: 14px 12px; border-radius: 24px; } .c { flex: 1 0 122px; display: block; text-align: center; } .c .av, .cn small { display: none; } .cn b { font-size: 14px; text-align: center; } .tel { flex: 1 1 100%; } .tel a { flex: 1; padding: 0 12px; font-size: 22px; } .big1 { width: 50px; height: 50px; font-size: 20px; } .k { grid-template-columns: 1fr 1fr; } .ft { display: contents; } .ft input, .go, .lt { flex: none; } .ft input { min-height: 50px; } .lt { min-height: 50px; } .go { position: sticky; z-index: 5; bottom: calc(78px + env(safe-area-inset-bottom)); order: 9; font-size: 17px; box-shadow: 0 0 0 6px #0E1813, 0 -14px 26px 8px #0E1813; } .hr { padding: 12px 14px; } h2 { font-size: 22px; } }
  @keyframes drift { to { transform: translateX(-50%); } } @keyframes sway { from { transform: translateX(-26px); } to { transform: translateX(26px); } } @keyframes in { from { transform: translateY(14px); opacity: 0; } } @keyframes ring { from { transform: scale(1); opacity: .7; } to { transform: scale(1.5); opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .wa svg, .sea, .call, .wy, .pi u { animation: none; } }
</style>
