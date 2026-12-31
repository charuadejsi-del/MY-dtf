<script>
  // « تحتاج تصميم » : les photos déjà disposées sur le film, puis les étapes jusqu'à l'impression.
  import { errMsg } from '../lib/sb.js';
  import { me, svcName } from '../lib/store.js';
  import { dur, minsSince, size, m } from '../lib/fmt.js';
  import { orderRows } from '../lib/orderRows.js';
  import { openOrder } from '../lib/openOrder.js';
  import { fileName } from '../lib/orderFiles.js';
  import { knownSize } from '../lib/orderView.js';
  import Icon from './Icon.svelte';
  import StationFilm from './StationFilm.svelte';
  import StationAdjust from './StationAdjust.svelte';
  export let avail = [], mine = [], cur = null, busy = '', claim, release, reload;
  let selId = null, imgs = [], of = null, loading = false, err = '', seq = 0, copies = {}, fileId = null, urls = {};
  $: all = [...mine, ...avail]; $: sel = all.find(o => o.id === selId) || all[0] || null; $: own = sel && sel.designer_id === $me.id;
  $: if (sel && sel.id !== of) load(sel.id);
  async function load(id) { const t = ++seq; of = id; imgs = []; copies = {}; fileId = null; err = ''; loading = true; try { const r = await orderRows(id); if (t === seq) imgs = r || []; } catch (e) { if (t === seq) err = errMsg(e); } if (t === seq) loading = false; }
  async function saved() { await reload(); const id = sel?.id, t = seq; if (id) { const r = await orderRows(id); if (t === seq) imgs = r || []; } }
  const STEPS = [['أخذ الطلبية', 'تختفي من عند المصمم'], ['التركيب في Photoshop', 'نزّل الصور الأصلية من الطلبية'], ['رفع الملف النهائي', 'من «فتح ورفع التصميم»'], ['بدء الطباعة', 'تظهر في الطابور عندك']];
</script>
{#if !sel}<div class="ok">لا توجد طلبيات تحتاج تصميماً الآن ✓</div>
{:else}<div class="de">
  {#if all.length > 1}<div class="tb" role="group" aria-label="الطلبيات">{#each all as o (o.id)}<button class:on={sel.id === o.id} aria-pressed={sel.id === o.id} on:click={() => (selId = o.id)}><b><bdi>MD {o.code}</bdi></b><small dir="auto">{o.client_name || ''}</small>{#if o.designer_id === $me.id}<em>عندي</em>{/if}</button>{/each}</div>{/if}
  <div class="mn"><section class="gl wk">
      <header><div><h2><bdi>MD {sel.code}</bdi><em>{own ? 'تنتظر تصميمك' : 'تحتاج تصميم'}</em></h2><p><bdi>{sel.client_name || ''}</bdi>{sel.service_id ? ' · ' + svcName(sel.service_id) : ''} · منذ {dur(minsSince(sel.created_at))}</p></div>{#if sel.client_phone}<a class="rn" href="tel:{sel.client_phone}" aria-label="اتصال بالزبون"><Icon name="phone" size={20}/></a>{/if}</header>
      {#if sel.return_reason}<p class="ms w">ملف مُرجَع: {sel.return_reason}</p>{/if}{#if sel.client_note}<p class="ms">{sel.client_note}</p>{/if}
      <StationFilm {imgs} {copies} {loading} bind:sel={fileId} bind:urls/>{#if err}<p class="ms w">تعذّر فتح الملفات: {err}</p>{/if}
      <p class="em">اقتراح ترتيب تلقائي على الفيلم{+sel.billed_meters > 0 ? '، المتراج المسجّل ' + m(sel.billed_meters) : ''}.</p>
      <StationAdjust o={sel} {imgs} {fileId} bind:copies onSaved={saved}/></section>
    <aside><section class="gl pa"><h3>الصور ({imgs.length})</h3>{#each imgs as im (im.id)}<button class="im" class:on={fileId === im.id} on:click={() => (fileId = fileId === im.id ? null : im.id)}><span>{#if urls[im.id]}<img src={urls[im.id]} alt="" loading="lazy"/>{/if}</span><div><b dir="auto">{fileName(im)}</b><small>{knownSize(im) ? size(im.width_cm, im.height_cm) : 'المقاس غير مسجّل'} · ×{im.quantity}</small></div></button>{/each}</section>
      <section class="gl pa"><h3>خطوات العمل</h3><ol>{#each STEPS as [t, d], k}<li class:on={k <= (own ? 1 : 0)}><i>{#if own && k === 0}<Icon name="check" size={18} stroke={2.6}/>{:else}{k + 1}{/if}</i><span><b>{t}</b><small>{d}</small></span></li>{/each}</ol>
        {#if own}<button class="go" on:click={() => openOrder(sel.id, { work: true })}>فتح ورفع التصميم</button><button class="gh" disabled={busy === sel.id} on:click={() => release(sel)}>إرجاع الطلبية</button>
        {:else}<button class="go" disabled={busy === sel.id || !cur} on:click={() => claim(sel)}>أنا أصممها وأطبعها</button><button class="gh" on:click={() => openOrder(sel.id, { work: true })}>تفاصيل الطلبية</button>{/if}</section></aside></div>
</div>{/if}
<style>
  .de { display: grid; gap: 14px; } .gl { border-radius: 30px; border: 1px solid #ffffff1c; background: linear-gradient(160deg, #ffffff16, #ffffff05); box-shadow: inset 0 1px 0 #ffffff29, 0 24px 60px -26px #000d; } .ok { padding: 60px; text-align: center; border-radius: 28px; border: 1px dashed #2C5A40; color: #9DE6BC; font-weight: 700; font-size: 18px; }
  .tb { display: flex; gap: 8px; overflow-x: auto; padding: 2px; } .tb button { flex: none; min-width: 170px; padding: 10px 18px; border-radius: 22px; text-align: start; display: grid; background: #ffffff0d; box-shadow: inset 0 0 0 1px #ffffff1c; } .tb .on { background: linear-gradient(150deg, #6FE3A042, #6FE3A012); box-shadow: inset 0 0 0 1.5px #6FE3A0; } .tb b { font-size: 18px; } .tb small { color: var(--muted); font-size: 14px; } .tb em { font-style: normal; font-size: 13px; color: #8FF0BC; }
  .mn { display: grid; grid-template-columns: minmax(0, 1fr) 372px; gap: 14px; align-items: start; } .wk { padding: 20px; display: flex; flex-direction: column; gap: 14px; min-width: 0; } header { display: flex; align-items: center; gap: 12px; } header > div { flex: 1; min-width: 0; } h2 { margin: 0; font-size: 27px; display: flex; align-items: center; gap: 10px; } h2 em { font-style: normal; font-size: 13px; padding: 4px 13px; border-radius: 15px; color: #1B1036; background: linear-gradient(#D9CCFF, #A78BFA); } header p, .em { margin: 0; color: var(--muted); font-size: 15px; } .em { font-size: 14px; } .rn { width: 48px; height: 48px; border-radius: 50%; display: grid; place-items: center; background: #ffffff12; box-shadow: inset 0 0 0 1px #ffffff22; }
  .ms { margin: 0; padding: 10px 16px; border-radius: 18px; background: #ffffff0d; font-size: 14px; white-space: pre-wrap; } .ms.w { background: #3A2A0C; color: #FFE3AE; } aside { display: grid; gap: 14px; } .pa { padding: 20px; display: grid; gap: 12px; } h3 { margin: 0; font-size: 18px; }
  .im { display: flex; align-items: center; gap: 12px; padding: 6px; border-radius: 20px; text-align: start; min-width: 0; } .im.on { box-shadow: inset 0 0 0 1.5px #6FE3A0; } .im span { flex: none; width: 64px; height: 64px; border-radius: 16px; overflow: hidden; background: repeating-conic-gradient(#2C3B33 0 25%, #1E2B24 0 50%) 0 0 / 14px 14px; } .im img { width: 100%; height: 100%; object-fit: contain; } .im div { min-width: 0; display: grid; } .im b { text-align: right; font-size: 15px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .im small, li small { font-size: 13px; color: var(--muted); }
  ol { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; } li { display: flex; align-items: center; gap: 12px; } li i { flex: none; width: 38px; height: 38px; border-radius: 50%; display: grid; place-items: center; font-style: normal; font-weight: 700; background: #ffffff17; } li.on i { color: #04140B; background: linear-gradient(#6FE3A0, #2FA463); } li span { display: grid; } li b { font-size: 15px; }
  .go { min-height: 58px; border-radius: 29px; font-size: 17px; font-weight: 700; color: #04140B; background: linear-gradient(#6FE3A0, #2FA463); } .gh { min-height: 48px; border-radius: 24px; font-weight: 600; background: #ffffff12; box-shadow: inset 0 0 0 1px #ffffff22; } button:disabled { opacity: .45; }
  @media (max-width: 1100px) { .mn { grid-template-columns: 1fr; } }
</style>
