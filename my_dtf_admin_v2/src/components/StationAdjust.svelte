<script>
  // Copies et métrage d'une commande, avant ou après l'impression. Le serveur calcule le prix et vérifie les droits.
  import { rpc, errMsg } from '../lib/sb.js';
  import { settings, liveTick, toast } from '../lib/store.js';
  import { m, da } from '../lib/fmt.js';
  import { fileName } from '../lib/orderFiles.js';
  import { savedOnPc } from '../lib/orderView.js';
  import { filmCfg, lengthAfter, changedCopies, r3 } from '../lib/stationAdjust.js';
  import Icon from './Icon.svelte';
  export let o; export let imgs = []; export let fileId = null; export let after = false; export let real = null; export let onSaved = () => {}; export let copies = {};
  const WHY = ['الزبون طلب المزيد', 'خطأ في عدد النسخ', 'قياس PrintExp مختلف', 'سبب آخر'];
  let len = '', calc = null, err = '', busy = false, turn = 0, wait, key = '', why = '', other = '';
  $: billed = r3(+o.billed_meters || 0);
  // Nouvelle commande, ou valeurs changées ailleurs : on repart des valeurs enregistrées.
  $: stamp = o.id + '|' + billed + '|' + imgs.map(x => x.id + ':' + x.quantity).join(',');
  $: if (stamp !== key) { key = stamp; reset(); }
  function reset() { copies = {}; len = billed > 0 ? String(billed) : ''; calc = null; err = ''; why = ''; other = ''; if (billed > 0) ask(); }
  $: one = imgs.find(x => x.id === fileId) || imgs[0] || null;
  $: q = one ? copies[one.id] ?? one.quantity : 0;
  $: L = parseFloat(String(len).replace(',', '.'));
  $: changed = changedCopies(imgs, copies); $: dirty = changed.length > 0 || (L > 0 && r3(L) !== billed);
  $: bad = !(L > 0) || Object.values(copies).some(v => !Number.isInteger(+v) || +v < 1 || +v > 10000);
  $: needWhy = after && dirty && !(why && (why !== 'سبب آخر' || other.trim().length > 2));
  function setQ(v) { if (!one) return; copies = { ...copies, [one.id]: v }; if (Number.isInteger(+v) && +v >= 1 && +v <= 10000) { const n = lengthAfter(imgs, copies, billed, filmCfg($settings)); if (n > 0) len = String(n); } later(); }
  function setL(v) { len = v; later(); }
  const bumpL = d => setL(String(r3(Math.max(.01, (L || 0) + d))));
  function later() { calc = null; err = ''; clearTimeout(wait); wait = setTimeout(ask, 300); }
  const args = apply => ({ p_order: o.id, p_copies: changedCopies(imgs, copies), p_length_m: r3(parseFloat(String(len).replace(',', '.'))), p_reason: after ? (why === 'سبب آخر' ? other.trim() : why) || null : null, p_apply: apply });
  async function ask() { const t = ++turn; const a = args(false); if (!(a.p_length_m > 0)) { err = 'أدخل المتراج بالمتر، مثال 3.75'; return; } try { const v = await rpc('dtf_station_adjust', a); if (t === turn) calc = v; } catch (e) { if (t === turn) err = errMsg(e); } }
  async function save() {
    if (busy || !dirty || bad || needWhy || !calc || calc.why) return; busy = true; err = '';
    try { const v = await rpc('dtf_station_adjust', args(true)); toast('حُفظ التعديل: ' + m(v.meters, 3) + '، ' + da(v.amount)); liveTick.update(n => n + 1); await onSaved(v); } catch (e) { err = errMsg(e); }
    busy = false;
  }
</script>
<div class="ad" class:after>
  <div class="w"><label for="ad-q"><Icon name="stock" size={18}/>{after ? 'النسخ المطبوعة فعلاً' : 'عدد النسخ'}</label>
    <div class="st"><button type="button" class="g" aria-label="زيادة نسخة" disabled={!one || busy} on:click={() => setQ((+q || 0) + 1)}>+</button><input id="ad-q" inputmode="numeric" dir="ltr" autocomplete="off" disabled={!one || busy} value={q} on:input={e => setQ(e.currentTarget.value.trim())}/><button type="button" aria-label="إنقاص نسخة" disabled={!one || busy || +q <= 1} on:click={() => setQ(Math.max(1, (+q || 1) - 1))}>−</button></div>
    {#if imgs.length > 1 && one}<small dir="auto" title={fileName(one)}>{fileName(one)}</small>{/if}</div>
  <div class="w"><label for="ad-l"><Icon name="flow" size={18}/>{after ? 'المتراج الحقيقي (م)' : 'المتراج (م)'}</label>
    <div class="st"><button type="button" class="g" aria-label="زيادة المتراج" disabled={busy} on:click={() => bumpL(.05)}>+</button><input id="ad-l" inputmode="decimal" dir="ltr" autocomplete="off" placeholder="3.75" disabled={busy} value={len} on:input={e => setL(e.currentTarget.value.trim())}/><button type="button" aria-label="إنقاص المتراج" disabled={busy || !(L > .05)} on:click={() => bumpL(-.05)}>−</button></div>
    {#if after && real > 0 && r3(real) !== r3(L)}<button type="button" class="use" disabled={busy} on:click={() => setL(String(r3(real)))}>استعمل قراءة الآلة: {m(real, 3)}</button>{/if}</div>
  <div class="w pr" class:hot={dirty}><span>{dirty ? 'السعر الجديد' : 'السعر'}</span>{#if calc}<b>{calc.price_per_meter > 0 ? da(calc.amount) : da(calc.old_amount)}</b><small>{dirty ? 'كان ' + da(calc.old_amount) : calc.price_per_meter > 0 ? 'يتغيّر مع العدد والمتراج' : 'سعر ثابت بالقطعة'}</small>{:else}<b class="q">{billed > 0 || dirty ? '…' : '—'}</b><small>{billed > 0 || dirty ? 'جارٍ الحساب' : 'أدخل المتراج أولاً'}</small>{/if}</div>
  {#if after && dirty}<div class="why" role="group" aria-label="سبب التعديل"><b>سبب التعديل</b><div>{#each WHY as t}<button type="button" class:on={why === t} aria-pressed={why === t} on:click={() => (why = t)}>{t}</button>{/each}</div>{#if why === 'سبب آخر'}<input aria-label="اكتب السبب" placeholder="اكتب السبب" maxlength="200" bind:value={other}/>{/if}</div>{/if}
  {#if err || (dirty && calc?.why)}<p class="no" role="alert">{err || calc.why}</p>{/if}
  {#if dirty}<div class="ok"><button type="button" class="sv" disabled={busy || bad || needWhy || !calc || !!calc.why} on:click={save}>{busy ? 'جارٍ الحفظ…' : 'حفظ التعديل وإبلاغ الزبون'}</button><button type="button" class="un" disabled={busy} on:click={reset}>تراجع</button></div>
    {#if imgs.some(x => copies[x.id] != null && savedOnPc(x))}<p class="tip">الملف محفوظ على الحاسوب واسمه يحمل العدد القديم، غيّر العدد في PrintExp.</p>{/if}{/if}
</div>
<style>
  .ad { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; } .ad.after { grid-template-columns: 1fr; }
  .w { display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; border-radius: 22px; background: #0000004d; box-shadow: inset 0 0 0 1px #ffffff14; min-width: 0; } .w label { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 15px; font-weight: 600; color: var(--text); } .w small { color: var(--muted); font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .st { display: flex; align-items: center; gap: 4px; padding: 4px; border-radius: 27px; background: #0000004d; box-shadow: inset 0 0 0 1px #ffffff14; } .st button { flex: none; width: 46px; height: 46px; border-radius: 50%; font-size: 24px; line-height: 1; color: var(--text); background: #ffffff14; } .st .g { color: #04140B; font-weight: 700; background: linear-gradient(#6FE3A0, #2FA463); } .st button:disabled { opacity: .4; }
  .st input { flex: 1; min-width: 0; min-height: 46px; padding: 0; border: 0; background: transparent; text-align: center; font-size: 23px; font-weight: 700; font-variant-numeric: tabular-nums; }
  .use { min-height: 44px; border-radius: 22px; background: #ffffff12; box-shadow: inset 0 0 0 1px #ffffff22; font-weight: 600; }
  .pr { justify-content: center; gap: 3px; } .pr span { font-size: 14px; color: var(--muted); } .pr b { font-size: 24px; line-height: 1.3; } .pr .q { color: var(--faint); } .pr.hot { background: #FBBF2421; box-shadow: inset 0 0 0 1px #FBBF2473; } .pr.hot span { color: #FFD58A; }
  .why, .no, .ok, .tip { grid-column: 1 / -1; margin: 0; } .why { display: grid; gap: 8px; } .why div { display: flex; flex-wrap: wrap; gap: 8px; } .why button { min-height: 44px; padding: 0 16px; border-radius: 22px; background: #ffffff12; font-size: 14px; font-weight: 600; } .why .on { color: #04140B; background: linear-gradient(#6FE3A0, #2FA463); }
  .no { padding: 10px 14px; border-radius: 16px; background: #3A220C; color: #FFE0C4; font-size: 14px; } .tip { font-size: 14px; color: #FFD58A; }
  .ok { display: flex; gap: 10px; } .sv { flex: 1; min-height: 52px; border-radius: 26px; font-size: 16px; font-weight: 700; color: #2A1B00; background: linear-gradient(#FFD58A, #E8A93A); } .sv:disabled { opacity: .45; } .un { min-height: 52px; padding: 0 24px; border-radius: 26px; background: #ffffff12; box-shadow: inset 0 0 0 1px #ffffff22; font-weight: 600; }
  @media (max-width: 700px) { .ad { grid-template-columns: 1fr; } }
</style>
