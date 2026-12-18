<script>
  import {liquidConfirm} from '../lib/liquidAsk.js';
  // Centre de contrôle : une page d'accueil en cartes, puis une page par domaine. Un seul bouton « حفظ » collant par page.
  import Icon from '../components/Icon.svelte';
  import NexusMetric from '../components/NexusMetric.svelte';
  import { sb, q, errMsg, rpc } from '../lib/sb.js';
  import { settings, toast, me, services, svcColors, board, loadBoard } from '../lib/store.js';
  import { m, da } from '../lib/fmt.js';
  import DhdPanel from '../components/DhdPanel.svelte';
  import SupportContacts from '../components/SupportContacts.svelte';
  import SmartDrawer from '../components/SmartDrawer.svelte';
  import ServicesStudio from '../components/ServicesStudio.svelte';
  import MaterialsStudio from '../components/MaterialsStudio.svelte';
  import ChronosLivePanel from '../components/ChronosLivePanel.svelte';
  import { onMount, onDestroy } from 'svelte';

  const SECTIONS = [
    { id: 'price', t: 'الأسعار', icon: 'coins', d: 'سعر متر DTF، الحد الأدنى، الجملة', keys: 'سعر متر جملة حد أدنى تدوير dtf' },
    { id: 'service', t: 'الخدمات', icon: 'stock', d: 'ما يختاره الزبون، أسعارها، القصّ والآلات', keys: 'خدمة uv tpu autocolant قص آلة' },
    { id: 'materials', t: 'المواد والألوان', icon: 'design', d: 'ألوان الأوتوكولون المتوفرة', keys: 'لون ألوان مات بريون ترانسبارون' },
    { id: 'film', t: 'الآلة والفيلم', icon: 'machine', d: 'عرض الفيلم، المسافة، تنبيه الرولو', keys: 'فيلم رولو عرض مسافة تدوير' },
    { id: 'drawer', t:'درج النقود الذكي', icon:'wallet', d:'قواعد الفتح وسجل العمليات', keys:'caisse cash drawer usb com درج' },
    { id: 'support', t: 'اتصالات واتساب', icon: 'chat', d: 'أرقام التواصل التي تظهر للزبائن', keys: 'واتساب whatsapp دعم اتصال' },
    { id: 'workshop', t: 'الورشة والحضور', icon: 'control', d: 'الاسم، الهاتف، العنوان، نهاية العمل', keys: 'ورشة هاتف عنوان حضور ساعة' },
    { id: 'delivery', t: 'التوصيل', icon: 'truck', d: 'التوصيل المجاني، الموزّعون، شركات التوصيل', keys: 'توصيل yalidine dhd موزع ولاية' },
    { id: 'trust', t: 'الزبون المميّز', icon: 'trophy', d: 'الترقية التلقائية للزبائن', keys: 'مميز ثقة ترقية' },
    { id: 'chronoslive', t: 'NEXUS CHRONOS LIVE', icon: 'clock', d: 'آلة البصمة ZKTeco على هذا الحاسوب', keys: 'zkteco بصمة pointeuse chronos حضور آلة' },
  ];
  let section = null, query = '';
  $: shown = SECTIONS.filter(x => (x.id!=='support'||$me?.role==='admin') && (x.id!=='chronoslive'||($me?.role==='admin'&&typeof window!=='undefined'&&!!window.mydtfChronos)) && (!query.trim() || (x.t + ' ' + x.d + ' ' + x.keys).toLowerCase().includes(query.trim().toLowerCase())));
  onMount(() => { loadBoard(true); });

  // ---- Réglages généraux (une seule ligne dtf_settings) ----
  const FIELDS = ['price_per_meter', 'min_order_amount', 'meter_rounding_step', 'film_width_cm', 'gap_cm', 'roll_alert_m', 'allow_rotation', 'workshop_name', 'workshop_phone', 'workshop_address', 'work_end_time', 'free_ship_min'];
  const clone = r => ({ ...r, price_tiers: JSON.parse(JSON.stringify(r?.price_tiers || [])), wil: (r?.courier_wilayas || [9, 16]).join(', ') });
  let s = clone($settings), base = clone($settings), busy = false;
  const unsubSettings = settings.subscribe(v => { if (v && v.updated_at !== base?.updated_at && !(dirtyCount > 0)) { s = clone(v); base = clone(v); } });
  onDestroy(unsubSettings);
  const norm = v => (v === null || v === undefined ? '' : String(v));
  const tiersKey = t => JSON.stringify((t || []).map(x => [+x.min_m || 0, +x.price || 0]));
  $: dirtyCount = FIELDS.filter(k => norm(s[k]) !== norm(base[k])).length + (tiersKey(s.price_tiers) !== tiersKey(base.price_tiers) ? 1 : 0) + (s.wil !== base.wil ? 1 : 0);
  $: example = (() => { const st = +s.meter_rounding_step; const mm = 1.512; const b = st > 0 ? Math.ceil(mm / st - 1e-9) * st : mm; return { b, p: Math.max(b * +s.price_per_meter, +s.min_order_amount) }; })();
  // Prix au mètre selon la quantité (paliers) — pour la calculatrice.
  let calcM = 10;
  function ppmFor(meters) { let p = +s.price_per_meter || 0; for (const t of [...(s.price_tiers || [])].filter(t => +t.min_m > 0 && +t.price > 0).sort((a, b) => a.min_m - b.min_m)) if (meters >= +t.min_m) p = +t.price; return p; }
  $: calc = { ppm: ppmFor(+calcM || 0), total: Math.max((+calcM || 0) * ppmFor(+calcM || 0), +s.min_order_amount || 0) };

  async function save() {
    busy = true;
    try {
      await q(sb.from('dtf_settings').update({
        price_per_meter: +s.price_per_meter, min_order_amount: +s.min_order_amount, meter_rounding_step: +s.meter_rounding_step,
        film_width_cm: +s.film_width_cm, gap_cm: +s.gap_cm, roll_alert_m: +s.roll_alert_m, allow_rotation: !!s.allow_rotation,
        workshop_name: s.workshop_name, workshop_phone: s.workshop_phone || null, workshop_address: s.workshop_address || null,
        work_end_time: s.work_end_time || '18:00', free_ship_min: +s.free_ship_min || 0,
        courier_wilayas: String(s.wil || '').split(/[^0-9]+/).map(Number).filter(n => n >= 1 && n <= 69),
        price_tiers: s.price_tiers.filter(t => +t.min_m > 0 && +t.price > 0).map(t => ({ min_m: +t.min_m, price: +t.price })).sort((a, b) => a.min_m - b.min_m),
        updated_at: new Date().toISOString(),
      }).eq('id', 1));
      const fresh = await q(sb.from('dtf_settings').select('*').eq('id', 1).maybeSingle());
      if (!fresh) throw new Error('تعذّر قراءة الإعدادات بعد الحفظ');
      settings.set(fresh); s = clone(fresh); base = clone(fresh); toast('حُفظت الإعدادات ✓');
    } catch (e) { toast(errMsg(e), true); }
    busy = false;
  }
  function discard() { s = clone(base); }
  let childDirty = false;
  function open(id) { if (!leaveOk()) return; section = id; window.scrollTo?.({ top: 0, behavior: 'smooth' }); }
  function leaveOk() { return (!dirtyCount && !childDirty) || confirm('توجد تغييرات غير محفوظة. الخروج بدون حفظ؟'); }
  function back() { if (!leaveOk()) return; if (dirtyCount) discard(); childDirty = false; section = null; }

  // ---- Client de confiance ----
  let threshold = 10, thresholdEdit = 10, trustBusy = false, trustLoaded = false;
  async function loadTrust() { try { threshold = await rpc('dtf_trust_threshold'); thresholdEdit = threshold; trustLoaded = true; } catch (e) { toast(errMsg(e), true); } }
  async function saveTrust() { if (!Number.isInteger(+thresholdEdit) || thresholdEdit < 1 || thresholdEdit > 1000 || !await liquidConfirm('تغيير حد الترقية؟')) return; trustBusy = true; try { await rpc('dtf_set_trust_threshold', { p_threshold: +thresholdEdit }); await loadTrust(); toast('تم الحفظ'); } catch (e) { toast(errMsg(e), true); } finally { trustBusy = false; } }
  $: if (section === 'trust' && !trustLoaded && !trustBusy) loadTrust();

  // ---- Résumés des cartes ----
  $: svcList = $services || [];
  $: summary = {
    price: $settings ? da(+$settings.price_per_meter) + ' / م · ' + (($settings.price_tiers || []).length) + ' درجات جملة' : '',
    service: svcList.filter(v => v.active).length + ' مفعّلة · ' + svcList.filter(v => v.cut_mode && v.cut_mode !== 'none').length + ' بها قصّ',
    materials: ($svcColors || []).filter(c => c.active).length + ' ألوان متوفرة',
    film: $settings ? 'عرض ' + (+$settings.film_width_cm) + ' سم · مسافة ' + (+$settings.gap_cm) + ' سم' : '',
    workshop: $settings ? ($settings.workshop_name || '—') + ' · حتى ' + ($settings.work_end_time || '18:00').slice(0, 5) : '',
    delivery: $settings ? (+$settings.free_ship_min > 0 ? 'مجاني فوق ' + da(+$settings.free_ship_min) : 'بدون توصيل مجاني') + ' · ' + ($settings.courier_wilayas || []).length + ' ولايات للموزّعين' : '',
    trust: 'حسب عدد الطلبيات المستلمة',
  };
  $: cur = SECTIONS.find(x => x.id === section);
</script>

<svelte:window on:beforeunload={e => { if (dirtyCount || childDirty) { e.preventDefault(); e.returnValue = ''; } }} />

<div class="cc">
  {#if !section}
    <header class="cc-hero">
      <div class="cc-hero-ic"><Icon name="settings" size={30} /></div>
      <div class="grow"><span class="cc-kicker">NEXUS · CONTROL CENTER</span><h1>مركز التحكم</h1><p>كل إعدادات الورشة في مكان واحد — اختر قسماً</p></div>
    </header>
    <div class="cc-search"><Icon name="search" size={18} /><input bind:value={query} placeholder="ابحث: سعر، قصّ، لون، توصيل…" /></div>
    <div class="cc-grid">
      {#each shown as x (x.id)}
        <button class="cc-card" on:click={() => open(x.id)}>
          <span class="cc-card-ic"><Icon name={x.icon} size={24} /></span>
          <b>{x.t}</b><span class="cc-card-d">{x.d}</span>
          {#if summary[x.id]}<span class="cc-card-s">{summary[x.id]}</span>{/if}
          <span class="cc-card-go">فتح ←</span>
        </button>
      {:else}<div class="card empty">لا يوجد قسم بهذا الاسم</div>{/each}
    </div>
  {:else}
    <div class="cc-top">
      <button class="cc-back" on:click={back}>→ مركز التحكم</button>
      <div class="cc-title"><span class="cc-card-ic sm"><Icon name={cur.icon} size={20} /></span><div><h2>{cur.t}</h2><p>{cur.d}</p></div></div>
    </div>

    {#if section === 'price'}
      <section class="cc-panel">
        <h3>سعر DTF</h3>
        <div class="cc-row"><div><b>سعر المتر</b><span>السعر العادي قبل الجملة</span></div><div class="cc-in"><input inputmode="decimal" dir="ltr" bind:value={s.price_per_meter} /><em>دج</em></div></div>
        <div class="cc-row"><div><b>الحد الأدنى للطلبية</b><span>أقل مبلغ تُحسب به أي طلبية</span></div><div class="cc-in"><input inputmode="decimal" dir="ltr" bind:value={s.min_order_amount} /><em>دج</em></div></div>
        <div class="cc-row"><div><b>تدوير الأمتار</b><span>مثلاً 0.1 = يُقرَّب لأقرب 10 سم · 0 = بدون</span></div><div class="cc-in"><input inputmode="decimal" dir="ltr" bind:value={s.meter_rounding_step} /><em>م</em></div></div>
        <div class="cc-hint">مثال: ملف طوله 151.2 سم يُحسب {m(example.b)} = <b>{da(example.p)}</b></div>
      </section>
      <section class="cc-panel">
        <h3>أسعار الجملة</h3>
        <div class="tiers">
          <div class="tier head"><span>من (متر)</span><span>سعر المتر</span><span></span></div>
          {#each s.price_tiers as t, i}
            <div class="tier"><input dir="ltr" inputmode="decimal" bind:value={t.min_m} /><input dir="ltr" inputmode="decimal" bind:value={t.price} /><button class="btn quiet sm" on:click={() => { s.price_tiers.splice(i, 1); s = s; }}>حذف</button></div>
          {/each}
        </div>
        <button class="btn ghost sm" on:click={() => (s.price_tiers = [...s.price_tiers, { min_m: '', price: '' }])}>+ درجة</button>
        <p class="faint tiny">السعر الخاص لزبون معيّن (من صفحة الزبائن) يتقدّم على الدرجات.</p>
      </section>
      <section class="cc-panel calc">
        <h3>🧮 حاسبة السعر</h3>
        <div class="cc-row"><div><b>طول الطلبية</b><span>جرّب أي عدد من الأمتار</span></div><div class="cc-in"><input inputmode="decimal" dir="ltr" bind:value={calcM} /><em>م</em></div></div>
        <div class="calc-out"><div><span>سعر المتر</span><b>{da(calc.ppm)}</b></div><div><span>المجموع</span><b class="accent">{da(calc.total)}</b></div></div>
      </section>
    {:else if section === 'service'}
      <ServicesStudio bind:dirty={childDirty} />
    {:else if section === 'materials'}
      <MaterialsStudio />
    {:else if section === 'film'}
      <section class="cc-panel">
        <h3>الفيلم والترتيب</h3>
        <div class="cc-row"><div><b>العرض المفيد</b><span>العرض الذي تُرتَّب عليه الصور</span></div><div class="cc-in"><input inputmode="decimal" dir="ltr" bind:value={s.film_width_cm} /><em>سم</em></div></div>
        <div class="cc-row"><div><b>المسافة بين الصور</b><span>الفراغ بين كل تصميم والآخر</span></div><div class="cc-in"><input inputmode="decimal" dir="ltr" bind:value={s.gap_cm} /><em>سم</em></div></div>
        <div class="cc-row"><div><b>تدوير الصور</b><span>السماح بتدوير التصميم لتوفير الفيلم</span></div><label class="sw"><input type="checkbox" bind:checked={s.allow_rotation} /><i></i></label></div>
      </section>
      <section class="cc-panel">
        <h3>الرولو</h3>
        <div class="cc-row"><div><b>تنبيه انتهاء الرولو</b><span>يصلك تنبيه عندما يبقى أقل من هذا الطول</span></div><div class="cc-in"><input inputmode="decimal" dir="ltr" bind:value={s.roll_alert_m} /><em>م</em></div></div>
      </section>
    {:else if section === 'drawer'}
      <SmartDrawer control={true}/>
    {:else if section === 'support'}
      {#if $me?.role==='admin'}<SupportContacts bind:dirty={childDirty}/>{/if}
    {:else if section === 'workshop'}
      <section class="cc-panel">
        <h3>معلومات الورشة</h3>
        <div class="cc-row"><div><b>الاسم</b><span>يظهر على الوصولات والفواتير</span></div><div class="cc-in wide"><input bind:value={s.workshop_name} /></div></div>
        <div class="cc-row"><div><b>الهاتف</b></div><div class="cc-in wide"><input dir="ltr" bind:value={s.workshop_phone} /></div></div>
        <div class="cc-row"><div><b>العنوان</b></div><div class="cc-in wide"><input bind:value={s.workshop_address} /></div></div>
      </section>
      <section class="cc-panel">
        <h3>الحضور</h3>
        <div class="cc-row"><div><b>ساعة نهاية العمل</b><span>تذكير بالخروج قبلها بربع ساعة · من ينسى يُغلق يومه على 23:59</span></div><div class="cc-in"><input type="time" dir="ltr" bind:value={s.work_end_time} /></div></div>
      </section>
    {:else if section === 'delivery'}
      <section class="cc-panel">
        <h3>التوصيل المجاني والموزّعون</h3>
        <div class="cc-row"><div><b>توصيل مجاني فوق</b><span>0 = بدون توصيل مجاني</span></div><div class="cc-in"><input inputmode="decimal" dir="ltr" bind:value={s.free_ship_min} /><em>دج</em></div></div>
        <div class="cc-row"><div><b>ولايات موزّعي الورشة</b><span>أرقام الولايات، مثلاً 16, 9 — فيها يُسند التوصيل لموزّعيك</span></div><div class="cc-in wide"><input dir="ltr" bind:value={s.wil} /></div></div>
      </section>
      <section class="cc-panel flush"><h3>شركات التوصيل</h3><DhdPanel /></section>
    {:else if section === 'chronoslive'}
      <ChronosLivePanel />
    {:else if section === 'trust'}
      <section class="cc-panel">
        <h3>⭐ الترقية التلقائية</h3>
        <p class="muted small">تُحتسب الطلبيات المستلمة فقط، والقرار اليدوي لكل زبون (من صفحة الزبائن) له الأولوية.</p>
        {#if trustLoaded}
          <NexusMetric label="حد الترقية الحالي" value={threshold} sub="طلبيات مستلمة" icon="trophy" />
          {#if $me?.role === 'admin'}<div class="cc-row"><div><b>العدد المطلوب</b><span>بعده يصبح الزبون مميّزاً وتذهب طلبياته مباشرة للطباعة</span></div><div class="cc-in"><input type="number" min="1" max="1000" bind:value={thresholdEdit} /><button class="btn sm" disabled={trustBusy} on:click={saveTrust}>حفظ</button></div></div>{/if}
        {:else}<button class="btn quiet" on:click={loadTrust}>تحميل الإعداد</button>{/if}
      </section>
    {/if}

    {#if ['price', 'film', 'workshop', 'delivery'].includes(section) && dirtyCount}
      <div class="cc-save"><span><b>{dirtyCount}</b> {dirtyCount === 1 ? 'تغيير غير محفوظ' : 'تغييرات غير محفوظة'}</span><div class="row" style="gap:8px"><button class="btn quiet" disabled={busy} on:click={discard}>تراجع</button><button class="btn" disabled={busy} on:click={save}><Icon name="check" size={18} /> {busy ? 'جارٍ الحفظ…' : 'حفظ'}</button></div></div>
    {/if}
  {/if}
</div>

<style>
  .cc { display: grid; gap: 14px; padding-bottom: 90px; }
  .cc-hero { display: flex; align-items: center; gap: 16px; padding: 22px; border-radius: 20px; border: 1px solid var(--accent-line, #2f6b46); background: radial-gradient(120% 140% at 100% 0, #1f4a31 0, #13241a 55%, var(--card) 100%); }
  .cc-hero h1 { margin: 2px 0; font-size: 28px; } .cc-hero p { margin: 0; color: var(--muted); }
  .cc-hero-ic { width: 60px; height: 60px; border-radius: 18px; display: grid; place-items: center; background: linear-gradient(145deg, #2fa463, #1c6b40); color: #fff; box-shadow: 0 10px 30px #2fa46340; }
  .cc-kicker { font-size: 11px; letter-spacing: 2px; color: var(--accent2, #6fd69b); font-weight: 800; }
  .cc-search { display: flex; align-items: center; gap: 10px; padding: 4px 14px; border-radius: 14px; background: var(--card); border: 1px solid var(--line); color: var(--muted); }
  .cc-search input { border: 0; background: transparent; padding: 12px 0; }
  .cc-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 12px; }
  .cc-card { position: relative; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 18px; text-align: right; border-radius: 18px; background: linear-gradient(160deg, var(--card2, #18241d), var(--card)); border: 1px solid var(--line); transition: transform .15s, border-color .15s, box-shadow .15s; min-height: 160px; }
  .cc-card:hover { transform: translateY(-2px); border-color: var(--accent); box-shadow: 0 12px 30px #0006; }
  .cc-card b { font-size: 17px; }
  .cc-card-ic { width: 46px; height: 46px; border-radius: 14px; display: grid; place-items: center; background: #2fa46322; color: var(--accent2, #6fd69b); margin-bottom: 4px; }
  .cc-card-ic.sm { width: 40px; height: 40px; margin: 0; }
  .cc-card-d { color: var(--muted); font-size: 13px; }
  .cc-card-s { margin-top: auto; font-size: 12px; font-weight: 700; color: var(--accent3, #a2eac0); background: #2fa46318; border: 1px solid #2fa46333; padding: 4px 9px; border-radius: 999px; }
  .cc-card-go { position: absolute; top: 18px; left: 18px; font-size: 12px; color: var(--muted); opacity: 0; transition: opacity .15s; }
  .cc-card:hover .cc-card-go { opacity: 1; }
  .cc-top { display: grid; gap: 10px; }
  .cc-back { justify-self: start; padding: 8px 14px; border-radius: 999px; background: var(--card); border: 1px solid var(--line); color: var(--accent3, #a2eac0); font-weight: 700; }
  .cc-title { display: flex; align-items: center; gap: 12px; } .cc-title h2 { margin: 0; } .cc-title p { margin: 0; color: var(--muted); font-size: 13px; }
  .cc-panel { padding: 18px; border-radius: 18px; background: var(--card); border: 1px solid var(--line); display: grid; gap: 4px; }
  .cc-panel.flush :global(.card) { margin: 0 !important; }
  .cc-panel h3 { margin: 0 0 8px; font-size: 15px; color: var(--accent3, #a2eac0); }
  .cc-row { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 12px 0; border-top: 1px solid var(--line); flex-wrap: wrap; }
  .cc-row:first-of-type { border-top: 0; }
  .cc-row > div:first-child { display: grid; gap: 2px; min-width: 200px; flex: 1; } .cc-row span { color: var(--muted); font-size: 12.5px; }
  .cc-in { display: flex; align-items: center; gap: 8px; } .cc-in input { width: 140px; } .cc-in.wide input { width: min(360px, 70vw); }
  .cc-in em { font-style: normal; color: var(--muted); font-size: 13px; }
  .cc-hint { margin-top: 6px; padding: 10px 12px; border-radius: 12px; background: #2fa46314; border: 1px dashed #2fa46355; font-size: 13px; }
  .tiers { display: grid; gap: 6px; margin-bottom: 8px; } .tier { display: grid; grid-template-columns: 1fr 1fr auto; gap: 8px; align-items: center; } .tier.head span { font-size: 12px; color: var(--muted); }
  .calc-out { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; } .calc-out div { padding: 12px; border-radius: 14px; background: var(--card2, #18241d); display: grid; gap: 2px; } .calc-out span { color: var(--muted); font-size: 12px; } .calc-out b { font-size: 20px; }
  .sw { position: relative; width: 50px; height: 28px; cursor: pointer; } .sw input { opacity: 0; width: 0; height: 0; position: absolute; }
  .sw i { position: absolute; inset: 0; border-radius: 999px; background: #3a4a40; transition: background .2s; } .sw i::after { content: ''; position: absolute; top: 3px; right: 3px; width: 22px; height: 22px; border-radius: 50%; background: #fff; transition: transform .2s; }
  .sw input:checked + i { background: var(--accent, #2fa463); } .sw input:checked + i::after { transform: translateX(-22px); }
  .cc-save { position: sticky; bottom: 14px; z-index: 40; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 12px 16px; border-radius: 16px; background: #10251acc; backdrop-filter: blur(10px); border: 1px solid var(--accent); box-shadow: 0 14px 40px #000a; animation: up .25s ease; }
  @keyframes up { from { transform: translateY(20px); opacity: 0; } to { transform: none; opacity: 1; } }
  @media (max-width: 800px) { .cc-save { bottom: calc(84px + env(safe-area-inset-bottom)); } .cc-in input { width: 110px; } }
</style>
