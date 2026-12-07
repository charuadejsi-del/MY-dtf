<script>
 import NexusHeader from '../components/NexusHeader.svelte';
 import NexusMetric from '../components/NexusMetric.svelte';
  import Icon from '../components/Icon.svelte';
 import { sb, q, errMsg, rpc } from '../lib/sb.js';
  import { settings, toast, me } from '../lib/store.js';
  import { m, da } from '../lib/fmt.js';
  import DhdPanel from '../components/DhdPanel.svelte';
  import ServicesPanel from '../components/ServicesPanel.svelte';
  const sections=[['price','الأسعار','coins'],['service','الخدمات','stock'],['film','الآلة والفيلم','machine'],['workshop','الورشة','control'],['delivery','التوصيل','truck'],['attendance','الحضور','clock'],['trust','الزبون المميّز','trophy'],['carrier','شركات التوصيل','truck'],['access','العمال والصلاحيات','team'],['station','الحواسيب والإسناد','machine']];
 let section='price',query='',threshold=10,thresholdEdit=10,trustBusy=false,trustLoaded=false;
 async function loadTrust(){try{threshold=await rpc('dtf_trust_threshold');thresholdEdit=threshold;trustLoaded=true;}catch(e){toast(errMsg(e),true)}}
 async function saveTrust(){if(!Number.isInteger(+thresholdEdit)||thresholdEdit<1||thresholdEdit>1000||!confirm('تغيير حد الترقية؟'))return;trustBusy=true;try{await rpc('dtf_set_trust_threshold',{p_threshold:+thresholdEdit});await loadTrust();toast('تم الحفظ')}catch(e){toast(errMsg(e),true)}finally{trustBusy=false}}
 $: if(section==='trust'&&!trustLoaded&&!trustBusy)loadTrust();
 let wilText = ($settings?.courier_wilayas || [9, 16]).join(', ');
  let s = { ...$settings, price_tiers: JSON.parse(JSON.stringify($settings?.price_tiers || [])) }, busy = false;
  $: example = (() => { const st = +s.meter_rounding_step; const mm = 1.512; const b = st > 0 ? Math.ceil(mm / st - 1e-9) * st : mm; return { b, p: Math.max(b * +s.price_per_meter, +s.min_order_amount) }; })();
  async function save() {
    busy = true;
    try {
      await q(sb.from('dtf_settings').update({
        price_per_meter: +s.price_per_meter, min_order_amount: +s.min_order_amount, meter_rounding_step: +s.meter_rounding_step,
        film_width_cm: +s.film_width_cm, gap_cm: +s.gap_cm, roll_alert_m: +s.roll_alert_m, allow_rotation: !!s.allow_rotation,
        workshop_name: s.workshop_name, workshop_phone: s.workshop_phone || null, workshop_address: s.workshop_address || null,
        work_end_time: s.work_end_time || '18:00',
        free_ship_min: +s.free_ship_min || 0,
        courier_wilayas: String(wilText || '').split(/[^0-9]+/).map(Number).filter(n => n >= 1 && n <= 69),
        price_tiers: s.price_tiers.filter(t => +t.min_m > 0 && +t.price > 0).map(t => ({ min_m: +t.min_m, price: +t.price })).sort((a, b) => a.min_m - b.min_m),
        updated_at: new Date().toISOString(),
      }).eq('id', 1));
      const fresh = await q(sb.from('dtf_settings').select('*').eq('id', 1).maybeSingle());
      if (!fresh) throw new Error('تعذّر قراءة الإعدادات بعد الحفظ');
      const row = fresh; settings.set(row); s = { ...row, price_tiers: JSON.parse(JSON.stringify(row.price_tiers || [])) }; toast('حُفظت الإعدادات');
    } catch (e) { toast(errMsg(e), true); }
    busy = false;
  }
</script>
<div class="nx"><NexusHeader title="مركز التحكم والإعدادات" sub="إعدادات منظمة حسب الوظيفة — احفظ التغييرات عند الانتهاء" icon="settings" code="SYSTEM CONTROL"/><div class="nx-settings"><nav class="card nx-settings-nav"><div class="row"><Icon name="search" size={17}/><input bind:value={query} placeholder="بحث في الإعدادات"/></div>{#each sections.filter(x=>x[1].includes(query)) as item}<button class:on={section===item[0]} on:click={()=>section=item[0]}><Icon name={item[2]} size={20}/><span>{item[1]}</span></button>{/each}</nav><div class="nx-settings-main"><div class="nx-setting-heading"><h2>{sections.find(x=>x[0]===section)?.[1]}</h2><span class="small muted">NEXUS / SETTINGS</span></div>
  <div class="card accent" hidden={section!=='price'}>
    <div class="section-title">الأسعار</div>
    <div class="grid g2">
      <div><label for="a">سعر المتر (دج)</label><input id="a" inputmode="decimal" dir="ltr" bind:value={s.price_per_meter} /></div>
      <div><label for="b">الحد الأدنى للطلبية (دج)</label><input id="b" inputmode="decimal" dir="ltr" bind:value={s.min_order_amount} /></div>
      <div><label for="c">تدوير الأمتار (متر)</label><input id="c" inputmode="decimal" dir="ltr" bind:value={s.meter_rounding_step} /></div>
    </div>
    <div class="notice small" style="margin-top:12px">مثال: ملف طوله 151.2 سم يُحسب {m(example.b)} = {da(example.p)}</div>
    <div class="section-title" style="margin-top:18px">أسعار الجملة (حسب الكمية)</div>
    {#each s.price_tiers as t, i}
      <div class="row" style="margin-bottom:8px"><span class="small muted">من</span><input style="width:90px" dir="ltr" inputmode="decimal" bind:value={t.min_m} /><span class="small muted">م فأكثر</span>
        <input style="width:110px" dir="ltr" inputmode="decimal" bind:value={t.price} /><span class="small muted">دج للمتر</span>
        <button class="btn quiet sm" on:click={() => { s.price_tiers.splice(i, 1); s = s; }}>حذف</button></div>
    {/each}
    <button class="btn ghost sm" on:click={() => { s.price_tiers = [...s.price_tiers, { min_m: '', price: '' }]; }}>+ درجة</button>
    <p class="faint tiny" style="margin-top:8px">تُطبَّق تلقائياً حسب أمتار الطلبية. السعر الخاص لزبون معيّن (من صفحة الطلبية) يتقدّم على الدرجات.</p>
  </div>
  <div class="card" hidden={section!=='film'}>
    <div class="section-title">الآلة والفيلم</div>
    <div class="grid g2">
      <div><label for="d">العرض المفيد (سم)</label><input id="d" inputmode="decimal" dir="ltr" bind:value={s.film_width_cm} /></div>
      <div><label for="e">المسافة بين الصور (سم)</label><input id="e" inputmode="decimal" dir="ltr" bind:value={s.gap_cm} /></div>
      <div><label for="f">تنبيه انتهاء الرولو (متر)</label><input id="f" inputmode="decimal" dir="ltr" bind:value={s.roll_alert_m} /></div>
      <div><label for="g">تدوير الصور</label><select id="g" bind:value={s.allow_rotation}><option value={true}>مسموح</option><option value={false}>غير مسموح</option></select></div>
    </div>
  </div>
  <div class="card" hidden={section!=='workshop'}>
    <div class="section-title">الورشة</div>
    <label for="h">الاسم</label><input id="h" bind:value={s.workshop_name} />
    <label for="i">الهاتف</label><input id="i" dir="ltr" bind:value={s.workshop_phone} />
    <label for="j">العنوان</label><input id="j" bind:value={s.workshop_address} />
  </div>
  <div class="card" hidden={section!=='delivery'}>
    <div class="section-title">التوصيل</div>
    <label for="fs">توصيل مجاني عندما يتجاوز سعر الطلبية (دج) — 0 = بدون</label><input id="fs" inputmode="decimal" dir="ltr" bind:value={s.free_ship_min} />
    <label for="cw">ولايات موزّعي الورشة (أرقام الولايات، مثلاً 16, 9)</label><input id="cw" dir="ltr" bind:value={wilText} />
    <p class="faint small" style="margin-top:8px">في هذه الولايات يمكنك إسناد طلبيات التوصيل إلى المنزل لموزّعيك بدل شركة التوصيل. يحصّل الموزّع سعر الطلبية + سعر التوصيل نفسه (مجاني فوق الحد).</p>
  </div>
  <div class="card" hidden={section!=='attendance'}>
    <div class="section-title">الحضور</div>
    <label for="k">ساعة نهاية العمل</label><input id="k" type="time" dir="ltr" bind:value={s.work_end_time} />
    <p class="faint small" style="margin-top:8px">يظهر للموظف تذكير بتسجيل الخروج قبل هذه الساعة بربع ساعة. من ينسى يُغلق يومه تلقائياً على 23:59 ويصلك تنبيه.</p>
  </div>
{#if ['price','film','workshop','delivery','attendance'].includes(section)}<div class="nx-save"><span class="small muted">يحفظ الإعدادات العامة المعدّلة</span><button class="btn" disabled={busy} on:click={save}><Icon name="check" size={18}/> حفظ الإعدادات</button></div>{/if}
 {#if section==='access'||section==='station'}<div class="card"><h3>إدارة العمال والآلات</h3><p class="muted">اختبر الصلاحيات الفردية وربط الحواسيب وإسناد الطابعين دون تعديل بيانات الإنتاج.</p><a class="btn" href="#team">فتح مركز العمال والصلاحيات</a></div>{:else if section==='service'}<ServicesPanel />{:else if section==='carrier'}<DhdPanel />{:else if section==='trust'}<div class="card"><h3>⭐ الترقية التلقائية</h3><p class="muted">تُحتسب الطلبيات المستلمة فقط، والقرار اليدوي له الأولوية.</p>{#if trustLoaded}<NexusMetric label="حد الترقية الحالي" value={threshold} sub="طلبيات مستلمة" icon="trophy"/>{#if $me?.role==='admin'}<label>العدد المطلوب</label><div class="row"><input type="number" min="1" max="1000" bind:value={thresholdEdit}/><button class="btn" disabled={trustBusy||!Number.isInteger(+thresholdEdit)||thresholdEdit<1||thresholdEdit>1000} on:click={saveTrust}>حفظ الحد</button></div>{/if}{:else}<button class="btn quiet" on:click={loadTrust}>تحميل الإعداد</button>{/if}<p class="small muted">التحكم اليدوي لكل زبون من صفحة الزبائن.</p></div>{/if}</div></div></div>
<style>.nx-settings{display:grid;grid-template-columns:240px minmax(0,1fr);gap:14px;align-items:start}.nx-settings-nav{position:sticky;top:80px;display:grid;gap:5px}.nx-settings-nav button{display:flex;align-items:center;gap:10px;padding:12px;text-align:right;color:var(--muted);border-radius:9px}.nx-settings-nav button.on{background:#254a35;color:#a2eac0}.nx-settings-nav button:hover{background:#20392a}.nx-settings-main{display:grid;gap:12px;min-width:0}.nx-settings-main [hidden]{display:none!important}.nx-setting-heading{display:flex;justify-content:space-between;align-items:center;gap:10px}.nx-setting-heading h2{margin:0}.nx-save{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;border-top:1px solid #294136;padding:10px 0}@media(max-width:750px){.nx-settings{grid-template-columns:1fr}.nx-settings-nav{position:static;display:flex;overflow-x:auto;flex-wrap:wrap}.nx-settings-nav button{white-space:nowrap;padding:9px}}</style>
