<script>
  // Boîte de retrait : commandes retirées la nuit par les clients (scan du QR). Confirmation du matin après comptage.
  import { rpc, errMsg } from '../lib/sb.js';
  import { ordersTick, toast } from '../lib/store.js';
  import { dt } from '../lib/fmt.js';
  import { liquidConfirm } from '../lib/liquidAsk.js';
  import { cash, cents } from '../lib/counterDesk.js';
  import { boxCheck } from '../lib/clientDesk.js';
  import { lightMotion } from '../lib/lightMotion.js';
  import Icon from '../components/Icon.svelte';
  const light = lightMotion();
  let list = null, err = '', busy = false, got = {};
  async function load() {
    try { list = await rpc('dtf_box_pending'); err = ''; list.forEach(x => { if (got[x.order_id] == null) got[x.order_id] = String(+x.declared || 0); }); }
    catch (e) { err = errMsg(e); }
  }
  $: $ordersTick, load();
  $: declared = (list || []).filter(x => x.state === 'declared'); $: sum = declared.reduce((s, x) => s + cents(x.declared), 0); $: found = declared.reduce((s, x) => s + boxCheck(x.declared, got[x.order_id]).got, 0);
  async function confirm1(x, amount) {
    if (busy) return; busy = true;
    try {
      await rpc('dtf_box_confirm', { p_order: x.order_id, p_received: x.state === 'credit' ? null : amount });
      toast(x.state === 'credit' ? 'أُكّد الدَّين' : amount >= +x.declared ? 'أُكّد الدفع' : 'سُجّل المبلغ الناقص دَيناً على الزبون');
      delete got[x.order_id]; await load();
    } catch (e) { toast(errMsg(e), true); }
    busy = false;
  }
  async function confirmAll() {
    if (busy || !await liquidConfirm(`تأكيد كل المبالغ المصرّح بها (${declared.length} طلبية — ${cash(sum)}) والديون؟`)) return;
    busy = true;
    for (const x of list || []) { try { await rpc('dtf_box_confirm', { p_order: x.order_id, p_received: null }); } catch (e) { toast(errMsg(e), true); } }
    got = {}; toast('أُكّد الكل'); await load(); busy = false;
  }
  const head = n => (!n ? 'لا شيء ينتظر' : n === 1 ? 'طلبية واحدة أُخذت من الصندوق' : n === 2 ? 'طلبيتان أُخذتا من الصندوق' : n <= 10 ? `${n} طلبيات أُخذت من الصندوق` : `${n} طلبية أُخذت من الصندوق`);
</script>
<div class="bx">
  <section class="hero"><span class="wa" class:light aria-hidden="true"><svg viewBox="0 0 400 20" preserveAspectRatio="none"><path d="M0 10 Q25 0 50 10 T100 10 T150 10 T200 10 T250 10 T300 10 T350 10 T400 10 V20 H0z"/></svg></span>
    <span class="hi"><Icon name="inbox" size={27}/></span><div class="ht"><h2>{list ? head(list.length) : 'صندوق الاستلام'}</h2><span>عُدّ المال وراجع الكاميرا، ثم أكّد.</span></div>
    {#if list?.length}<div class="tk"><i aria-hidden="true" style="width:{sum ? Math.min(100, 100 * found / sum) : 0}%"></i><span><small>صرّحوا بدفع</small><b>{cash(sum)}</b></span></div><button type="button" class="all" disabled={busy} on:click={confirmAll}><Icon name="check" size={22} stroke={2.4}/>أكّد الكل كما صُرّح</button>{/if}</section>
  {#if err}<div class="msg" role="alert">{err}</div>{/if}
  {#if !list && !err}<div class="spinner"></div>
  {:else if list && !list.length}<div class="done"><span><Icon name="check" size={40} stroke={2.4}/></span><b>الصندوق مراجَع</b>لا شيء ينتظر التأكيد</div>
  {:else if list}<div class="grid">{#each list as x (x.order_id)}{@const k = boxCheck(x.declared, got[x.order_id])}
    <section class="card" class:cr={x.state === 'credit'}>
      <header><span class="av" aria-hidden="true">{(x.client || '?').trim().charAt(0)}</span><div><b dir="auto">{x.client}</b><small><bdi dir="ltr">MD{x.code}</bdi>{#if x.client_code}، <bdi dir="ltr">{x.client_code}</bdi>{/if}، أخذها {dt(x.at)}</small>{#if x.phone}<a dir="ltr" href="tel:{x.phone}">{x.phone}</a>{/if}</div><span class="to"><small>مبلغها</small><b>{cash(cents(x.total))}</b></span></header>
      {#if x.state === 'credit'}<p class="or">أخذها دَيناً، لم يضع مالاً في الصندوق</p><button type="button" class="so" disabled={busy} on:click={() => confirm1(x, null)}>أكّد، ويبقى دَيناً عليه</button>
      {:else}<div class="ck" class:ok={k.ok}><i aria-hidden="true" style="width:{k.pct}%"></i><span><small>صرّح بدفع {cash(cents(x.declared))}</small><b>{k.ok ? 'المبلغ مطابق' : `ينقص ${cash(k.miss)}، يُسجَّل دَيناً`}</b></span><label>وجدتَ في الصندوق<input inputmode="decimal" dir="ltr" autocomplete="off" bind:value={got[x.order_id]}/></label></div>
        <div class="two"><button type="button" class="go" disabled={busy} on:click={() => confirm1(x, k.got / 100)}>{k.ok ? 'أكّد الدفع' : k.got ? `أكّد ${cash(k.got)} فقط` : 'أكّد أنه لم يدفع'}</button><button type="button" class="so no" disabled={busy} on:click={() => confirm1(x, 0)}>لم يدفع</button></div>{/if}
    </section>{/each}</div>{/if}
</div>
<style>
  .bx { display: flex; flex-direction: column; gap: 16px; } small { font-size: 14px; } button:focus-visible { outline: 2px solid #A8E2BF; outline-offset: 2px; } button:disabled { cursor: not-allowed; opacity: .55; }
  .hero { position: relative; overflow: hidden; border: 1px solid #2C5A40; border-radius: 30px; background: linear-gradient(265deg, #1C5C3A, #143624 45%, #0F2419); padding: 18px 20px; display: flex; flex-wrap: wrap; align-items: center; gap: 14px 18px; } .hero > *:not(.wa) { position: relative; } .wa { position: absolute; left: 0; right: 0; bottom: 0; height: 24px; background: #1F6B42; opacity: .5; } .wa svg { position: absolute; left: 0; top: -11px; width: 200%; height: 12px; animation: drift 9s linear infinite; } .wa path { fill: #1F6B42; } .light svg { animation: none; }
  .hi { width: 54px; height: 54px; border-radius: 17px; background: #0B2015; border: 1px solid #3C8D60; color: #8FF0BC; display: grid; place-items: center; } .ht { flex: 1 1 240px; min-width: 0; } h2 { font-size: 25px; line-height: 1.25; } .ht span { color: #D5E3DB; }
  .tk { width: 250px; max-width: 100%; height: 76px; border: 1px solid #6B5420; border-radius: 38px; overflow: hidden; background: #0D0A04; } .tk i, .ck > i { position: absolute; top: 0; bottom: 0; right: 0; transition: width .6s cubic-bezier(.3, 1.2, .5, 1); } .tk i { background: linear-gradient(270deg, #85590B, #C08A1C); } .tk span { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-shadow: 0 1px 6px #000, 0 0 3px #000; } .tk b { font-size: 23px; font-weight: 600; line-height: 1.2; }
  .all { min-height: 60px; padding: 0 26px; border-radius: 30px; background: #5CC98A; color: #04140B; font-size: 18px; font-weight: 700; display: flex; align-items: center; gap: 10px; } .all:hover:not(:disabled) { filter: brightness(1.1); }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 420px), 1fr)); gap: 16px; } .card { min-width: 0; padding: 18px; border: 1px solid #38634C; border-radius: 28px; background: #0E1813; display: flex; flex-direction: column; gap: 12px; animation: in .3s cubic-bezier(.2, .9, .2, 1); } .card.cr { border-color: #8A5A1E; }
  header { display: flex; align-items: center; gap: 12px; } .av { flex: none; width: 50px; height: 50px; border-radius: 50%; background: #1C4A32; color: #A8E2BF; display: grid; place-items: center; font-size: 20px; font-weight: 700; } header > div { flex: 1; min-width: 0; } header > div b { display: block; font-size: 18px; text-align: right; overflow-wrap: anywhere; } header small { color: #B8C7BE; } header a { display: block; font-size: 14px; color: #A8E2BF; text-align: right; } .to { flex: none; text-align: left; } .to small { display: block; font-size: 13px; } .to b { font-size: 18px; white-space: nowrap; }
  .or { padding: 12px 16px; border-radius: 20px; background: #3A220C; color: #FFE0C4; font-weight: 600; }
  .ck { position: relative; overflow: hidden; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; min-height: 84px; padding: 8px 18px; border: 1px solid #C08A1C; border-radius: 26px; background: #08110C; } .ck.ok { border-color: #5CC98A; } .ck > i { background: linear-gradient(270deg, #85590B, #A97512); } .ck.ok > i { background: linear-gradient(270deg, #1B6E44, #24794B); } .ck > span { position: relative; flex: 1 1 150px; min-width: 0; text-shadow: 0 1px 5px #000a; } .ck small { display: block; } .ck b { font-size: 19px; line-height: 1.3; } .ck label { position: relative; flex: 0 0 150px; margin: 0; font-size: 14px; color: #EEF4F0; } .ck input { display: block; width: 100%; min-height: 46px; margin-top: 2px; padding: 0 8px; border-radius: 23px; background: #050B08; text-align: center; font-size: 19px; font-weight: 700; }
  .two { display: flex; gap: 8px; } .go { flex: 1; min-height: 56px; padding: 0 12px; border-radius: 28px; background: #5CC98A; color: #04140B; font-size: 17px; font-weight: 700; text-align: center; } .go:hover:not(:disabled) { filter: brightness(1.1); } .so { min-height: 56px; padding: 0 18px; border: 1px solid #2A3D32; border-radius: 28px; background: #18241D; font-size: 16px; font-weight: 600; text-align: center; } .so:hover:not(:disabled) { border-color: #5CC98A; } .so.no { color: #FFB4AC; }
  .done { padding: 60px 20px; border: 1px dashed #2A3D32; border-radius: 30px; text-align: center; color: #B8C7BE; } .done span { display: inline-grid; place-items: center; width: 84px; height: 84px; border-radius: 50%; background: #1F6B42; color: #D9F5E5; } .done b { display: block; margin-top: 10px; font-size: 24px; color: #EEF4F0; } .msg { padding: 12px 16px; border-radius: 16px; background: #3A1614; color: #FFC9C2; }
  @media (max-width: 640px) { .hero { padding: 14px; border-radius: 26px; } h2 { font-size: 21px; } .tk, .all { flex: 1 1 100%; justify-content: center; } .card { padding: 14px; border-radius: 24px; } }
  @keyframes drift { to { transform: translateX(-50%); } } @keyframes in { from { transform: translateY(14px); opacity: 0; } } @media (prefers-reduced-motion: reduce) { .wa svg, .card { animation: none; } }
</style>
