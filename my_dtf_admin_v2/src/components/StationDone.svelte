<script>
  // « طبعت اليوم » : demandé contre imprimé, et correction après impression.
  import { errMsg } from '../lib/sb.js';
  import { m } from '../lib/fmt.js';
  import { orderRows } from '../lib/orderRows.js';
  import { openOrder } from '../lib/openOrder.js';
  import StationArt from './StationArt.svelte';
  import StationAdjust from './StationAdjust.svelte';
  import { orderThumbs } from '../lib/thumbs.js';
  export let done = [], doneM = 0, waste = 0, reload;
  let selId = null, imgs = [], of = null, th = {}, err = '', seq = 0, fid = null, tkey = '';
  $: k = done.map(o => o.id).sort().join(','); $: if (k !== tkey) { tkey = k; if (k) orderThumbs(done.map(o => o.id)).then(t => (th = t)).catch(() => {}); }
  // Lecture machine : seulement quand PrintExp a compté cette commande.
  const real = o => o.production?.enabled && +o.production.accepted_m > 0 ? +o.production.accepted_m : null;
  const cmp = o => { const r = real(o), a = +o.billed_meters || 0; if (r == null || !a) return ['لا توجد قراءة', 'n', r, a]; const d = r - a; return Math.abs(d) < .02 ? ['مطابق', 'g', r, a] : d > 0 ? ['أكثر من المطلوب', 'a', r, a] : ['أقل من المطلوب', 'b', r, a]; };
  $: rows = done.map(o => ({ o, c: cmp(o) })); $: diff = rows.filter(x => 'ab'.includes(x.c[1])).length;
  $: sel = done.find(o => o.id === selId) || rows.find(x => 'ab'.includes(x.c[1]))?.o || done[0] || null;
  $: if (sel && sel.id !== of) load(sel.id);
  async function load(id) { const t = ++seq; of = id; imgs = []; fid = null; err = ''; try { const r = await orderRows(id); if (t === seq) imgs = r || []; } catch (e) { if (t === seq) err = errMsg(e); } }
  async function saved() { await reload(); const id = sel?.id, t = seq; if (id) { const r = await orderRows(id); if (t === seq) imgs = r || []; } }
</script>
<div class="sd">
  <div class="kp">{#each [['طُبع اليوم', doneM.toFixed(2), 'متر', 'g'], ['طلبيات مكتملة', done.length, 'طلبية', ''], ['فرق مع المطلوب', diff, 'تحتاج مراجعة', diff ? 'a' : ''], ['هدر اليوم', (+waste || 0).toFixed(2), 'متر', '']] as [l, v, u, c]}<div class="gl"><small>{l}</small><p><b class={c}>{v}</b> {u}</p></div>{/each}</div>
  <div class="mn" class:one={!sel}>
    <section class="gl li"><h3>الطلبيات المكتملة اليوم</h3>
      {#each rows as { o, c } (o.id)}{@const mx = Math.max(c[2] || 0, c[3]) * 1.08 || 1}
        <button class="ro" class:on={sel?.id === o.id} aria-pressed={sel?.id === o.id} on:click={() => (selId = o.id)}><StationArt list={th[o.id] || []} size={62}/>
          <span class="t"><b><bdi>MD {o.code}</bdi></b><small dir="auto">{o.client_name || ''} · {new Date(o.updated_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</small>{#if c[2] != null}<i class="ba" aria-hidden="true"><u class={c[1]} style="width:{c[2] / mx * 100}%"></u><s style="inset-inline-start:{c[3] / mx * 100}%"></s></i>{/if}</span>
          <span class="v"><small>المطلوب</small><b>{m(c[3], 3)}</b></span><span class="v"><small>طبعت الآلة</small><b>{c[2] == null ? '—' : m(c[2], 3)}</b></span><em class={c[1]}>{c[0]}</em></button>
      {:else}<p class="em">لا توجد طلبيات مكتملة اليوم.</p>{/each}
      {#if rows.some(x => x.c[2] != null)}<p class="em">الخط الأبيض هو المتراج المطلوب، والشريط هو ما طبعته الآلة حسب PrintExp.</p>{/if}</section>
    {#if sel}<section class="gl ed" aria-label="تعديل بعد الطباعة"><div class="hd"><h2><bdi>MD {sel.code}</bdi></h2><p dir="auto">{sel.client_name || ''}</p></div>
      {#if err}<p class="em">تعذّر فتح الملفات: {err}</p>{/if}
      {#if sel.order_type === 'products'}<p class="em">طلبية سلع: السعر ثابت بالقطعة ولا يتبع المتراج.</p>
      {:else}{#if imgs.length > 1}<div class="fs" role="group" aria-label="اختر الملف">{#each imgs as im (im.id)}<button class:on={(fid || imgs[0].id) === im.id} on:click={() => (fid = im.id)}><bdi>{im.file_name || 'ملف'}</bdi></button>{/each}</div>{/if}
        <StationAdjust o={sel} {imgs} after real={real(sel)} fileId={fid} onSaved={saved}/>{/if}
      <p class="em">يصل إشعار للزبون إذا تغيّر السعر، ويُسجَّل اسمك والسبب في تاريخ الطلبية.</p>
      <button class="gh" on:click={() => openOrder(sel.id, { work: true })}>تفاصيل الطلبية والبون</button></section>{/if}
  </div>
</div>
<style>
  .sd { display: grid; gap: 14px; } .gl { border-radius: 28px; border: 1px solid #ffffff1c; background: linear-gradient(160deg, #ffffff16, #ffffff05); box-shadow: inset 0 1px 0 #ffffff29, 0 24px 60px -26px #000d; }
  .kp { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; } .kp .gl { padding: 14px 20px; } .kp small { font-size: 14px; color: var(--muted); } .kp p { margin: 0; color: var(--muted); font-size: 15px; } .kp b { font-size: 30px; color: var(--text); } .kp b.g, em.g { color: #8FF0BC; } .kp b.a, em.a { color: #FFD58A; } em.b { color: #BFD9FF; } em.n { color: var(--muted); }
  .mn { display: grid; grid-template-columns: minmax(0, 1fr) 400px; gap: 14px; align-items: start; } .mn.one { grid-template-columns: 1fr; } .li { padding: 18px; display: grid; gap: 10px; } h3 { margin: 0 4px; font-size: 20px; }
  .ro { display: flex; align-items: center; gap: 14px; padding: 12px 14px; border-radius: 24px; text-align: start; background: #ffffff09; } .ro.on { background: linear-gradient(150deg, #6FE3A038, #6FE3A00f); box-shadow: inset 0 0 0 1.5px #6FE3A0; } .t { flex: 1; min-width: 0; display: grid; } .t b { font-size: 19px; } .t small { text-align: right; font-size: 14px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .v { flex: none; width: 92px; display: grid; } .v small { font-size: 13px; color: var(--muted); } .v b { font-size: 16px; }
  .ba { position: relative; height: 9px; margin-top: 8px; border-radius: 9px; background: #0006; overflow: hidden; } .ba u { display: block; height: 100%; border-radius: 9px; background: #4FCB85; } .ba u.a { background: #FFD58A; } .ba u.b { background: #8DB8FF; } .ba s { position: absolute; top: 0; bottom: 0; width: 3px; background: #fff; }
  em { flex: none; font-style: normal; font-size: 14px; font-weight: 700; padding: 7px 13px; border-radius: 18px; background: #ffffff12; } .em { margin: 0; padding: 0 4px; font-size: 14px; line-height: 1.7; color: var(--muted); } .ed { padding: 20px; display: grid; gap: 14px; } h2 { margin: 0; font-size: 26px; } .hd p { text-align: right; margin: 0; color: var(--muted); }
  .fs { display: flex; flex-wrap: wrap; gap: 6px; } .fs button { max-width: 100%; min-height: 40px; padding: 0 14px; border-radius: 20px; font-size: 14px; background: #ffffff12; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .fs .on { box-shadow: inset 0 0 0 1.5px #6FE3A0; } .gh { min-height: 48px; border-radius: 24px; font-weight: 600; background: #ffffff12; box-shadow: inset 0 0 0 1px #ffffff22; }
  @media (max-width: 1100px) { .mn { grid-template-columns: 1fr; } .ro { flex-wrap: wrap; } }
</style>
