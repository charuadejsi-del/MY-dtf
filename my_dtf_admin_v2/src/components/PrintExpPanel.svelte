<script>
  import {liquidConfirm} from '../lib/liquidAsk.js';
  // Panneau PrintExp (lecture seule) : visible partout, actif seulement dans le programme Windows My DTF.
  import { onMount } from 'svelte';
  import { board, loadBoard, toast, settings, me } from '../lib/store.js';
  import { q, sb } from '../lib/sb.js';
  import { rpc, errMsg } from '../lib/sb.js';
  const c = typeof window !== 'undefined' ? window.mydtfCollector : null;
  import { pairStation, paired } from '../lib/nexusStation.js';
  let deviceName='', pairing=false, pairOk=paired();
  async function registerStation(){if(!await liquidConfirm('ربط هذا الحاسوب لتُسند آلته تلقائياً للطابع عند الدخول؟'))return;pairing=true;try{await pairStation(deviceName.trim()||st?.collector||linked?.name||'PC');pairOk=true;toast('تم توثيق الحاسوب للإسناد التلقائي');}catch(e){toast(errMsg(e),true)}finally{pairing=false}}
  let st = null, ver = '', busy = false, res = null;
  async function refresh() { if (c) { st = await c.status(); ver = (await c.version?.()) || ''; } }
  // Lecture affichée rafraîchie toutes les 3 s (comme le programme)
  onMount(() => { refresh(); const t = setInterval(() => c && c.status().then(v => (st = v)).catch(() => {}), 3000); return () => clearInterval(t); });
  // Liaison en un clic : l'imprimante lue par ce PC (clé AUDLEY-1…) ↔ une machine My DTF.
  let pick = '', linking = false;
  $: key = st?.printer?.key || '';
  $: linked = ($board || []).find(m => m.printexp_id && m.printexp_id === key);
  async function link() {
    if (!pick || !key) return; linking = true;
    try { await rpc('dtf_set_printexp_id', { p_machine: pick, p_key: key }); await loadBoard(); toast('تم ربط الطابعة بالآلة'); pick = ''; }
    catch (e) { toast(errMsg(e), true); }
    linking = false;
  }
  // Déduction automatique (réglage serveur) : PrintExp seul déduit le film des machines reliées.
  $: auto = $settings?.printexp_auto_deduct ?? false;
  let margin = null; $: if (margin === null && $settings) margin = +($settings.printexp_margin_cm ?? 0);
  async function saveDeduct(a, mg) {
    try { await rpc('dtf_set_printexp_settings', { p_auto: a, p_margin_cm: +mg || 0 }); settings.set(await q(sb.from('dtf_settings').select('*').limit(1).maybeSingle())); toast('تم الحفظ'); }
    catch (e) { toast(errMsg(e), true); }
  }
  async function probe() { busy = true; res = null; try { res = await c.probe(); } catch (e) { res = { ok: false, error: String(e?.message || e) }; } busy = false; }
</script>
<div class="card pe">
  <div class="section-title"><div>PrintExp — ربط الطابعة (قراءة فقط)<span class="sub">البرنامج يقرأ حالة الطابعة والأمتار فقط ولا يتحكّم فيها</span></div></div>
  {#if !c}
    <div class="notice small">هذه الأدوات تعمل فقط داخل <b>برنامج debieb Graphic للحاسوب</b> (الإصدار 1.1.6 أو أحدث) المثبّت على الحاسوب الموصول بالطابعة — لا تعمل في المتصفّح ولا في الهاتف.</div>
  {:else}
    <div class="row wrap" style="gap:8px;margin-bottom:10px">
      <span class="chip c-gray">إصدار البرنامج {ver || '—'}</span>
      {#if st}<span class="chip c-{st.configured ? (st.stale ? 'amber' : 'green') : 'gray'}">{st.configured ? (st.stale ? 'لا توجد قراءة حديثة' : `يقرأ (${st.source})`) : 'القراءة غير مفعّلة بعد'}</span>
        {#if !st.configured && c.enable}<button class="btn sm" on:click={async () => { st = await c.enable(); toast(st?.configured ? 'تم تفعيل القراءة' : (st?.cfgErr || 'تعذّر التفعيل'), !st?.configured); }}>تفعيل القراءة</button>{/if}
        {#if st.pending}<span class="chip c-amber">{st.pending} طبعة بانتظار الإرسال</span>{/if}{/if}
    </div>
    {#if key}
      <div class="link small">
        {#if linked}<span>الطابعة <b dir="ltr">{key}</b> مربوطة بالآلة <b>«{linked.name}»</b></span>
          <button class="btn quiet sm" on:click={() => { pick = ''; linked = null; }}>تغيير</button>
        {:else}
          <span>اربط الطابعة <b dir="ltr">{key}</b> بالآلة:</span>
          <select bind:value={pick}><option value="">— اختر الآلة —</option>{#each ($board || []) as m}<option value={m.id}>{m.name}</option>{/each}</select>
          <button class="btn sm" disabled={!pick || linking} on:click={link}>{linking ? '...' : 'ربط'}</button>
        {/if}
      </div>
    {/if}
    {#if $me?.role==='admin'&&linked}<div class="link small"><div class="grow"><b>الإسناد التلقائي للطابع</b><p class="muted tiny">{pairOk?'هذا الحاسوب موثق محلياً':'وثّق هذا الحاسوب مرة واحدة، ثم تُسند الآلة لطابع يسجل الدخول هنا.'}</p></div><input bind:value={deviceName} placeholder="اسم الحاسوب" style="max-width:220px"/><button class="btn sm" disabled={pairing} on:click={registerStation}>{pairOk?'إعادة التوثيق':'توثيق الحاسوب'}</button></div>{/if}
    <div class="link small">
      <label class="row" style="gap:8px"><input type="checkbox" checked={auto} on:change={e => saveDeduct(e.currentTarget.checked, margin)} /> خصم الأمتار من الرولو تلقائياً عند نهاية كل طبعة (مكتملة أو ملغاة)</label>
      <span class="row" style="gap:6px">هامش إضافي لكل طبعة <input type="number" min="0" max="100" step="0.5" style="width:80px" bind:value={margin} on:change={() => saveDeduct(auto, margin)} /> سم</span>
      <span class="muted tiny" style="flex-basis:100%">في الآلة المربوطة يخصم PrintExp وحده: «بدء الطباعة» على الطلبية لا يخصم، والهدر اليدوي يُسجَّل للإحصاء فقط.</span>
    </div>
    {#if st?.fields}
      <div class="kv small">
        <span>الحالة: <b dir="ltr">{st.fields.status || '—'}</b></span>
        <span>الملف: <b dir="ltr">{st.fields.jobName || '—'}</b></span>
        <span>التقدّم: <b class="num">{st.fields.progress ?? '—'}%</b></span>
        <span>الأمتار المطبوعة: <b class="num">{st.fields.printedM ?? '—'} / {st.fields.plannedM ?? '—'} م</b></span>
        <span>النسخ: <b class="num">{st.fields.copiesDone ?? '—'} / {st.fields.copiesTotal ?? '—'}</b></span>
        <span>{st.fields.busy ? 'تطبع الآن' : 'لا تطبع'}</span>
      </div>
      <button class="btn quiet sm" style="margin-bottom:10px" on:click={refresh}>تحديث القراءة</button>
    {/if}
    {#if st?.cfgErr || st?.lastErr}<div class="notice bad small" style="margin-bottom:10px">{st.cfgErr || st.lastErr}</div>{/if}
    <div class="row wrap" style="gap:8px">
      <button class="btn" disabled={busy} on:click={probe}>{busy ? 'جارٍ الفحص… (حتى 3 دقائق)' : 'أداة الفحص — إنشاء تقرير'}</button>
      <button class="btn quiet" on:click={() => c.openConfig()}>ملف الإعداد</button>
      <button class="btn quiet" on:click={async () => (st = await c.reload())}>إعادة تحميل الإعداد</button>
    </div>
    <p class="muted small" style="margin:10px 2px 0">افتح PrintExp أولاً ثم اضغط «أداة الفحص». يُفتح مجلد التقرير تلقائياً في Downloads\MyDTF — اضغطه (zip) وأرسله.</p>
    {#if res}<div class="notice small {res.ok ? '' : 'bad'}" style="margin-top:10px">{res.ok ? 'التقرير جاهز في: ' : 'تعذّر إنشاء التقرير: '}<span dir="ltr">{res.ok ? res.folder : res.error}</span></div>{/if}
  {/if}
</div>
<style> .pe { margin-top: 14px; } .kv { display: flex; flex-wrap: wrap; gap: 6px 16px; margin-bottom: 8px; padding: 10px 12px; border-radius: 12px; background: var(--bg2); border: 1px solid var(--line); }  .link { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 10px; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--accent-line); } .link select { min-width: 160px; } </style>
