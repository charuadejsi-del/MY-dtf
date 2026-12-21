<script>
  // Services de l'atelier : nom, icône, description, prix au mètre, minimum, paliers, actif. DTF garde les prix de la section « الأسعار ».
  import { sb, q, errMsg } from '../lib/sb.js';
  import { toast, loadServices, services } from '../lib/store.js';
  import { da } from '../lib/fmt.js';
  import {reconcileServices,serviceNumber,copyService} from '../lib/serviceDrafts.js';

  let list = [], busy = '', adding = false, nv = { name: '', icon: '', description: '' };
  let dirty = new Set();
  function mark(id){if(!dirty.has(id))dirty=new Set([...dirty,id]);}
  function sync(rows){list=reconcileServices(rows,list,dirty);}
  $: if ($services) sync($services);
  const num = serviceNumber;
  function discard(id){dirty=new Set([...dirty].filter(x=>x!==id));sync($services);}
  function editTier(v,action){mark(v.id);action();list=list;}

  async function save(v) {
    if(busy)return;
    mark(v.id);
    if(v.id!=='dtf'&&(!Number.isFinite(num(v.price_per_meter))||!Number.isFinite(num(v.min_order_amount)))){toast('أدخل سعراً وحداً أدنى صحيحين — لا تترك الحقل فارغاً',true);return;}
    if(v.id!=='dtf'&&(v.price_tiers||[]).some(t=>!(num(t.min_m)>0)||!(num(t.price)>0))){toast('أكمل أسعار الجملة أو احذف السطر الفارغ',true);return;}
    if (v.id !== 'dtf' && v.active && !(num(v.price_per_meter) > 0)) { toast('ضع سعر المتر قبل تفعيل الخدمة', true); return; }
    busy = v.id;
    try {
      const saved=await q(sb.from('dtf_services').update({
        name: v.name.trim() || v.id, icon: v.icon || null, description: v.description || null, active: !!v.active, sort: +v.sort || 0,
        has_material: !!v.has_material, cut_mode: v.cut_mode || 'none', cut_fee: v.cut_mode === 'paid' ? (num(v.cut_fee) || 0) : 0,
        ...(v.id==='dtf'?{}:{price_per_meter: num(v.price_per_meter), min_order_amount: num(v.min_order_amount),
        price_tiers: (v.price_tiers || []).filter(t => num(t.min_m) > 0 && num(t.price) > 0).map(t => ({ min_m: num(t.min_m), price: num(t.price) })).sort((a, b) => a.min_m - b.min_m)}),
        updated_at: new Date().toISOString(),
      }).eq('id', v.id).select('*').single());
      // Only clear the saved row; all other dirty rows survive refresh.
      list=list.map(x=>x.id===v.id?copyService(saved):x);
      dirty=new Set([...dirty].filter(x=>x!==v.id));
      services.update(rows=>rows.map(x=>x.id===saved.id?saved:x));
      await loadServices(); busy=''; toast('حُفظت الخدمة ' + v.name);
    } catch (e) { busy = ''; toast(errMsg(e), true); }
  }
  async function add() {
    const name = nv.name.trim(); if (!name) { toast('اكتب اسم الخدمة', true); return; }
    const id = (name.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'svc') + Date.now().toString(36).slice(-3);
    busy = 'new';
    try {
      await q(sb.from('dtf_services').insert({ id, name, icon: nv.icon || null, description: nv.description || null, active: false, sort: list.length + 1 }));
      nv = { name: '', icon: '', description: '' }; adding = false; busy = ''; await loadServices(); toast('أُضيفت الخدمة — ضع سعرها ثم فعّلها');
    } catch (e) { busy = ''; toast(errMsg(e), true); }
  }
</script>

<div class="card" style="margin-top:12px">
  <div class="section-title"><div>الخدمات<span class="sub">ما يظهر للزبون عند «طلبية جديدة» — لكل خدمة سعر المتر الخاص بها</span></div></div>
  {#each list as v (v.id)}
    <fieldset class="svc" disabled={busy===v.id} on:input={()=>mark(v.id)} on:change={()=>mark(v.id)}>
      <div class="row wrap" style="gap:8px">
        <input style="width:56px;text-align:center;font-size:20px" bind:value={v.icon} placeholder="🖨️" />
        <input class="grow" bind:value={v.name} />
        <label class="row" style="gap:6px;margin:0"><input type="checkbox" bind:checked={v.active} /> مفعّلة</label>
      </div>
      <input style="margin-top:6px" bind:value={v.description} placeholder="وصف قصير يراه الزبون" />
      {#if v.id === 'dtf'}
        <p class="faint small" style="margin-top:6px">أسعار DTF (سعر المتر، الحد الأدنى، الجملة، والسعر الخاص للزبون) تُضبط في قسم «الأسعار» أعلاه.</p>
      {:else}
        <div class="grid g2" style="margin-top:6px">
          <div><label for="p{v.id}">سعر المتر (دج)</label><input id="p{v.id}" dir="ltr" inputmode="decimal" bind:value={v.price_per_meter} /></div>
          <div><label for="m{v.id}">الحد الأدنى للطلبية (دج)</label><input id="m{v.id}" dir="ltr" inputmode="decimal" bind:value={v.min_order_amount} /></div>
        </div>
        <label>أسعار الجملة</label>
        {#each v.price_tiers as t, i}
          <div class="row" style="gap:6px;margin-bottom:6px"><span class="small">من</span><input style="width:80px" dir="ltr" inputmode="decimal" bind:value={t.min_m} /><span class="small">م فأكثر</span>
            <input style="width:100px" dir="ltr" inputmode="decimal" bind:value={t.price} /><span class="small">دج للمتر</span>
            <button class="btn quiet sm" on:click={() => editTier(v,()=>v.price_tiers.splice(i,1))}>حذف</button></div>
        {/each}
        <button class="btn quiet sm" on:click={() => editTier(v,()=>v.price_tiers=[...v.price_tiers,{min_m:'',price:''}])}>+ درجة</button>
        {#if num(v.price_per_meter) > 0}<span class="faint tiny" style="margin-inline-start:8px">مثال: 2 م = {da(Math.max(2 * num(v.price_per_meter), num(v.min_order_amount)))}</span>{/if}
      {/if}
      <div class="opts">
        <label class="row" style="gap:6px;margin:0"><input type="checkbox" bind:checked={v.has_material} style="width:auto" /> يختار الزبون المادة (ترانسبارون / مات / بريون) واللون</label>
        <div class="row wrap" style="gap:8px;margin-top:6px"><span class="small">القصّ:</span>
          <select bind:value={v.cut_mode} style="width:auto"><option value="none">بدون</option><option value="free_single">مجاني — لوجو واحد فقط</option><option value="paid">مدفوع — سعر ثابت للطلبية</option></select>
          {#if v.cut_mode === 'paid'}<input style="width:110px" dir="ltr" inputmode="decimal" bind:value={v.cut_fee} /><span class="small">دج</span>{/if}
        </div>
      </div>
      <div style="margin-top:8px"><button class="btn sm" disabled={!!busy} on:click={() => save(v)}>{busy === v.id ? '...' : 'حفظ الخدمة'}</button>{#if dirty.has(v.id)}<span class="muted small" style="margin-inline-start:8px">تغييرات غير محفوظة</span><button class="btn quiet sm" disabled={!!busy} on:click={()=>discard(v.id)}>إلغاء التعديلات</button>{/if}</div>
    </fieldset>
  {/each}
  {#if adding}
    <div class="svc">
      <div class="row wrap" style="gap:8px"><input style="width:56px;text-align:center;font-size:20px" bind:value={nv.icon} placeholder="🖨️" /><input class="grow" bind:value={nv.name} placeholder="اسم الخدمة" /></div>
      <input style="margin-top:6px" bind:value={nv.description} placeholder="وصف قصير" />
      <div class="row" style="margin-top:8px;gap:6px"><button class="btn sm" disabled={!!busy} on:click={add}>إضافة</button><button class="btn quiet sm" on:click={() => (adding = false)}>إلغاء</button></div>
    </div>
  {:else}<button class="btn quiet sm" style="margin-top:8px" on:click={() => (adding = true)}>+ خدمة جديدة</button>{/if}
</div>

<style>
  .opts{margin-top:10px;padding:8px 10px;border:1px dashed var(--line);border-radius:10px}
  .svc { min-width:0; border: 1px solid var(--line, #ffffff1a); border-radius: 14px; padding: 12px; margin-top: 10px; }
</style>
