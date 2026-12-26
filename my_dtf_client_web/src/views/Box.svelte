<script>
  import { t as _t } from '../lib/i18n.js';
  // Boîte de retrait : le client scanne le QR collé sur sa commande (ou tape le code sous le QR),
  // voit le montant à déposer, puis confirme le retrait. Seule sa propre commande lui est montrée.
  import { onDestroy, tick } from 'svelte';
  import { rpc, errMsg } from '../lib/sb.js';
  import { da, m } from '../lib/fmt.js';
  import { loadAll } from '../lib/api.js';
  import Icon from '../components/Icon.svelte';
  export let param = '';

  let code = (param.match(/\d{10}/) || [''])[0], typed = '', info = null, err = '', busy = false, done = null;
  let video, stream = null, scanning = false, timer = null;
  const canScan = typeof window !== 'undefined' && 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia;

  async function lookup(c) {
    err = ''; info = null; done = null; busy = true;
    try { info = await rpc('dtf_box_lookup', { p_code: c }); code = c; } catch (e) { err = errMsg(e); }
    busy = false;
  }
  $: if (code && !info && !err && !busy && !done) lookup(code);

  async function startScan() {
    err = '';
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      scanning = true;
      await tick(); video.srcObject = stream; await video.play();
      const det = new window.BarcodeDetector({ formats: ['qr_code'] });
      timer = setInterval(async () => {
        try {
          const r = await det.detect(video);
          const hit = r.map(x => (x.rawValue || '').match(/\d{10}/)).find(Boolean);
          if (hit) { stopScan(); lookup(hit[0]); }
        } catch (_) { /* image suivante */ }
      }, 350);
    } catch (e) { err = _t('تعذّر فتح الكاميرا — اكتب الرقم الموجود تحت الكود'); stopScan(); }
  }
  function stopScan() { clearInterval(timer); timer = null; stream?.getTracks().forEach(t => t.stop()); stream = null; scanning = false; }
  onDestroy(stopScan);

  async function claim(credit) {
    const bag = info.count > 1;
    const msg = bag ? (credit ? _t`استلام ${info.count} طلبيات وتسجيل ${da(info.due)} دَيناً عليك؟` : _t`هل وضعت ${da(info.due)} في الصندوق وأخذت طلبياتك (${info.count})؟`) : credit ? _t`استلام الطلبية MD${info.code} وتسجيل ${da(info.due)} دَيناً عليك؟` : _t`هل وضعت ${da(info.due)} في الصندوق وأخذت طلبيتك MD${info.code}؟`;
    if (info.due > 0 && !confirm(msg)) return;
    busy = true; err = '';
    try { done = await rpc('dtf_box_claim', { p_code: code, p_credit: !!credit }); info = null; loadAll().catch(() => {}); }
    catch (e) { err = errMsg(e); }
    busy = false;
  }
  function again() { code = ''; typed = ''; info = null; err = ''; done = null; location.hash = '#/box'; }
</script>

<h1 class="row"><Icon name="inbox" size={24} />{_t`استلام من الصندوق`}</h1>

{#if done}
  <div class="card accent fade-in" style="text-align:center;padding:24px">
    <div style="font-size:42px">✅</div>
    <h2>{done.count > 1 ? _t`تم تسجيل استلام ${done.count} طلبيات` : _t`تم تسجيل استلام الطلبية MD${done.code}`}</h2>
    {#if done.count > 1}<p class="ltr" style="font-weight:700">{done.codes.map(c => 'MD' + c).join(' · ')}</p>{/if}
    <p class="muted">{done.state === 'credit' ? _t`سُجّل ${da(done.amount)} دَيناً على حسابك.` : done.amount > 0 ? _t`سُجّل دفع ${da(done.amount)}. شكراً لك!` : _t('شكراً لك!')}</p>
    <button class="btn quiet" on:click={again}>{_t`استلام طلبية أخرى`}</button>
  </div>
{:else if info}
  <div class="card accent fade-in">
    {#if info.count > 1}<div class="notice small" style="margin-bottom:10px">{_t`كيس واحد فيه ${info.count} طلبيات`}</div>{#each info.orders as x}<div class="row between small" style="padding:3px 0"><b class="ltr">MD{x.code}</b><span>{da(x.due)}</span></div>{/each}{/if}
    <div class="row between"><b style="font-size:20px" class="ltr">{info.count > 1 ? '' : 'MD' + info.code}</b><span class="muted small">{_t`${m(info.meters)} · ${info.files} ملف`}</span></div>
    {#if info.can_claim}
      <div class="muted small" style="margin-top:12px">{_t`المبلغ الذي تضعه في الصندوق`}</div>
      <div style="font-size:34px;font-weight:800" class="accent">{da(info.due)}</div>
      {#if info.paid > 0}<div class="faint tiny">{_t`مبلغ الطلبية ${da(info.total)} — دفعت من قبل ${da(info.paid)}`}</div>{/if}
      <div class="col" style="gap:8px;margin-top:16px">
        <button class="btn lg" disabled={busy} on:click={() => claim(false)}>{info.count > 1 ? (info.due > 0 ? _t`وضعت ${da(info.due)} — استلمت الكيس` : _t('استلمت الكيس')) : info.due > 0 ? _t`وضعت ${da(info.due)} — استلمت الطلبية` : _t('استلمت الطلبية')}</button>
        {#if info.credit_allowed && info.due > 0}<button class="btn quiet" disabled={busy} on:click={() => claim(true)}>{_t`استلمت — سجّلها دَيناً`}</button>{/if}
      </div>
      <p class="faint tiny" style="margin-top:10px">{_t`ضع المبلغ في الصندوق قبل الضغط. تتحقق الورشة من الصندوق كل صباح.`}</p>
    {:else if info.status === 'delivered'}
      <div class="notice small" style="margin-top:12px">{_t`استُلمت هذه الطلبية من قبل.`}</div>
    {:else if info.delivery_mode !== 'pickup'}
      <div class="notice small" style="margin-top:12px">{_t`هذه الطلبية تُرسل بالتوصيل، وليست في الصندوق.`}</div>
    {:else}
      <div class="notice small" style="margin-top:12px">{_t`الطلبية ليست جاهزة للاستلام بعد.`}</div>
    {/if}
    <button class="btn quiet sm" style="margin-top:12px" on:click={again}>{_t`مسح كود آخر`}</button>
  </div>
{:else}
  <div class="card">
    <p class="muted small">{_t`امسح كود QR الملصق على طلبيتك لمعرفة المبلغ واستلامها.`}</p>
    {#if scanning}
      <!-- svelte-ignore a11y-media-has-caption -->
      <video bind:this={video} playsinline muted style="width:100%;border-radius:12px;background:#000;max-height:60vh;object-fit:cover"></video>
      <button class="btn quiet block" style="margin-top:8px" on:click={stopScan}>{_t`إيقاف الكاميرا`}</button>
    {:else if canScan}
      <button class="btn lg block" disabled={busy} on:click={startScan}><Icon name="image" size={20} />{_t`فتح الكاميرا ومسح الكود`}</button>
    {/if}
    <label for="bc" style="margin-top:14px">{_t`أو اكتب الرقم المكتوب تحت الكود (10 أرقام)`}</label>
    <div class="row"><input id="bc" class="grow" dir="ltr" inputmode="numeric" bind:value={typed} placeholder="0000000000" />
      <button class="btn" disabled={busy || (typed.replace(/\D/g, '').length !== 10)} on:click={() => lookup(typed.replace(/\D/g, ''))}>{_t`متابعة`}</button></div>
  </div>
{/if}
{#if err}<div class="notice bad small" style="margin-top:12px">{err}</div>{/if}
{#if busy}<div class="spinner"></div>{/if}
