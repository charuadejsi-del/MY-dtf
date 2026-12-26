<script>
  // Fenêtre rouge : le métrage imprimé dépasse celui de la commande. Aucun prix n'est montré au travailleur.
  // « تأكيد » met à jour métrage + montant côté client (notifié) ; « لا » mémorise le refus.
  import { onDestroy } from 'svelte';
  import { rpc, errMsg } from '../lib/sb.js';
  import { workshopTick, liveTick, toast } from '../lib/store.js';
  import { overrunView } from '../lib/overrun.js';

  export let reload = () => {};
  let items = [], busy = false, dead = false, seq = 0;
  async function load() {
    const my = ++seq;
    try { const r = await rpc('dtf_print_overrun_pending'); if (!dead && my === seq) items = Array.isArray(r) ? r : []; } catch (_) {}
  }
  $: $workshopTick, $liveTick, load();
  onDestroy(() => { dead = true; });
  $: cur = items[0] ? overrunView(items[0]) : null;
  async function answer(accept) {
    if (!cur || busy) return;
    busy = true;
    try {
      await rpc('dtf_print_overrun_answer', { p_order: cur.order_id, p_accept: accept });
      if (accept) toast('تم تحديث MD' + cur.code + ' إلى ' + cur.printedTxt);
      items = items.slice(1); reload(); liveTick.update(n => n + 1);
    } catch (e) { toast(errMsg(e), true); }
    busy = false;
  }
</script>

{#if cur}
  <div class="ov" role="presentation">
    <div class="dlg" role="alertdialog" aria-modal="true" aria-labelledby="ov-t" dir="rtl">
      <header>
        <span class="ic" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#B91C1C" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 2.5 20h19L12 3z"/><path d="M12 10v4.5"/><path d="M12 17.5v.01"/></svg></span>
        <div><h2 id="ov-t">طُبع أكثر من المكتوب</h2><p><bdi>MD{cur.code}</bdi>{#if cur.machine} · <bdi>{cur.machine}</bdi>{/if}</p></div>
      </header>
      <div class="body">
        <div class="cmp">
          <div class="a"><span>مكتوب في الطلبية</span><b dir="ltr">{cur.orderTxt}</b></div>
          <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#64748B" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5"/><path d="M11 6l-6 6 6 6"/></svg>
          <div class="b"><span>المطبوع فعلاً</span><b dir="ltr">{cur.printedTxt}</b></div>
        </div>
        <div class="diff"><span>الفرق</span><b dir="ltr">+{cur.diffTxt}</b></div>
        <p class="q">تحديث الطلبية إلى {cur.printedTxt}؟</p>
        <div class="btns">
          <button type="button" class="yes" disabled={busy} on:click={() => answer(true)}>تأكيد</button>
          <button type="button" class="no" disabled={busy} on:click={() => answer(false)}>لا</button>
        </div>
        {#if items.length > 1}<small>{items.length - 1} طلبية أخرى تنتظر بعد هذه</small>{/if}
      </div>
    </div>
  </div>
{/if}

<style>
  .ov { position: fixed; inset: 0; z-index: 9000; background: rgba(15, 23, 42, .66); display: grid; place-items: center; padding: 16px; }
  .dlg { width: min(560px, 100%); background: #fff; color: #0F172A; border-radius: 20px; overflow: hidden; box-shadow: 0 24px 60px rgba(0, 0, 0, .5); }
  header { display: flex; align-items: center; gap: 16px; padding: 22px 26px; background: #B91C1C; color: #fff; }
  .ic { flex: none; width: 52px; height: 52px; border-radius: 50%; background: #fff; display: grid; place-items: center; }
  h2 { margin: 0; font-size: 26px; font-weight: 800; line-height: 1.3; } header p { margin: 2px 0 0; font-size: 16px; color: #FEE2E2; }
  .body { display: grid; gap: 20px; padding: 26px; }
  .cmp { display: flex; align-items: center; gap: 14px; }
  .cmp > div { flex: 1; display: grid; gap: 4px; justify-items: center; padding: 16px; border-radius: 14px; }
  .cmp span { font-size: 15px; } .cmp b { font-size: 34px; font-weight: 800; }
  .a { background: #F1F5F9; } .a span { color: #475569; }
  .b { background: #FEF2F2; box-shadow: inset 0 0 0 2px #B91C1C; } .b span { color: #7F1D1D; } .b b { color: #B91C1C; }
  .diff { display: flex; justify-content: space-between; align-items: baseline; font-size: 18px; border-top: 1px solid #E2E8F0; padding-top: 18px; }
  .diff span { color: #475569; } .diff b { color: #B91C1C; }
  .q { margin: 0; text-align: center; font-size: 20px; font-weight: 700; line-height: 1.5; }
  .btns { display: flex; gap: 14px; }
  .btns button { height: 60px; border-radius: 14px; font-size: 22px; font-weight: 800; cursor: pointer; }
  .btns button:disabled { opacity: .55; cursor: wait; }
  .yes { flex: 1.4; border: 0; background: #B91C1C; color: #fff; }
  .no { flex: 1; border: 2px solid #CBD5E1; background: #fff; color: #334155; }
  small { text-align: center; color: #64748B; font-size: 14px; }
</style>
