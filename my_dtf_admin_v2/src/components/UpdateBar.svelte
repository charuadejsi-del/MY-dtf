<script>
  // Mise à jour du programme Windows (absent sur le site ouvert dans un navigateur) :
  // bandeau pendant le téléchargement, puis carte flottante « تثبيت الآن / لاحقاً ».
  // « لاحقاً » masque la carte une heure ; elle revient ensuite.
  import { onMount, onDestroy } from 'svelte';
  const api = typeof window !== 'undefined' ? window.mydtfUpdate : null;
  const SNOOZE_MS = 60 * 60 * 1000;
  let info = null, busy = false, msg = '', snoozeUntil = 0, now = Date.now(), timer;
  onMount(() => {
    if (!api) return;
    api.state().then(s => { if (s) info = s; }).catch(() => {});
    timer = setInterval(() => (now = Date.now()), 30 * 1000);
    return api.onState(s => { if (s?.state === 'ready' && info?.state !== 'ready') snoozeUntil = 0; info = s; });
  });
  onDestroy(() => clearInterval(timer));
  $: ready = info?.state === 'ready';
  $: showCard = api && ready && now >= snoozeUntil;
  function later() { snoozeUntil = Date.now() + SNOOZE_MS; now = Date.now(); msg = ''; }
  async function install(force = false) {
    busy = true; msg = '';
    try {
      const r = await api.install(force);
      if (r?.ok) { msg = 'جارٍ التثبيت… سيُعاد فتح البرنامج خلال لحظات.'; return; }
      if (r?.reason === 'printing') {
        if (confirm('توجد طبعة يقرؤها البرنامج الآن. الطابعة ستواصل العمل، لكن القراءة تتوقف حوالي 20 ثانية أثناء إعادة الفتح. التثبيت الآن؟')) return install(true);
        msg = 'سيُثبَّت التحديث تلقائياً بعد انتهاء الطبعة.';
      } else if (r?.reason === 'transfer') msg = 'يوجد ملف قيد التنزيل. انتظر انتهاءه ثم اضغط مرة أخرى.';
      else msg = 'التحديث غير جاهز بعد.';
    } catch (_) { msg = 'تعذّر بدء التثبيت.'; }
    finally { busy = false; }
  }
</script>

{#if api && info?.state === 'downloading'}
  <div class="upd" role="status">
    <span class="grow">جارٍ تنزيل تحديث البرنامج {info.version ? 'v' + info.version : ''}… {info.percent || 0}%</span>
    <span class="bar"><i style="width:{info.percent || 0}%"></i></span>
  </div>
{:else if api && ready && !showCard}
  <div class="upd small-upd" role="status">
    <span class="dot" aria-hidden="true"></span>
    <span class="grow">تحديث جاهز — النسخة {info.version}</span>
    <button class="btn ok sm" disabled={busy} on:click={() => install(false)}>تثبيت الآن</button>
  </div>
{/if}

{#if showCard}
  <div class="card-upd" role="alertdialog" aria-labelledby="upd-title" aria-describedby="upd-desc">
    <div class="head">
      <span class="bell" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg></span>
      <div class="txt">
        <b id="upd-title">تحديث جديد جاهز</b>
        <span id="upd-desc">النسخة {info.version} (الحالية {info.current}). يُثبَّت بضغطة واحدة بدون حذف البرنامج، ويعيد فتح نفسه خلال حوالي 20 ثانية.</span>
      </div>
    </div>
    {#if msg}<p class="msg">{msg}</p>{/if}
    <div class="actions">
      <button class="btn ok" disabled={busy} on:click={() => install(false)}>{busy ? 'جارٍ…' : 'تثبيت الآن'}</button>
      <button class="btn quiet" disabled={busy} on:click={later}>لاحقاً</button>
    </div>
  </div>
{/if}

<style>
  .upd{display:flex;align-items:center;flex-wrap:wrap;gap:10px;margin:0 0 12px;padding:10px 14px;border-radius:14px;background:var(--card2);border:1px solid var(--accent);font-size:13.5px}
  .small-upd{border-color:var(--line2)}
  .grow{flex:1;min-width:200px}
  .dot{width:10px;height:10px;border-radius:5px;background:var(--accent2)}
  .bar{flex:1 1 160px;height:6px;border-radius:3px;background:var(--bg2);overflow:hidden}.bar i{display:block;height:100%;background:var(--accent2)}
  .card-upd{position:fixed;z-index:9999;inset-inline-start:20px;bottom:20px;width:min(380px,calc(100vw - 40px));padding:16px;border-radius:18px;background:var(--card);border:1px solid var(--accent);box-shadow:0 18px 50px #0008;display:flex;flex-direction:column;gap:12px;animation:pop .25s ease-out}
  .head{display:flex;gap:12px;align-items:flex-start}
  .bell{flex-shrink:0;width:42px;height:42px;border-radius:12px;display:flex;align-items:center;justify-content:center;background:var(--accent);color:var(--accent-ink)}
  .txt{display:flex;flex-direction:column;gap:4px}.txt b{font-size:16px}.txt span{font-size:13px;color:var(--muted);line-height:1.6}
  .msg{margin:0;font-size:13px;color:var(--muted)}
  .actions{display:flex;gap:8px}.actions .btn.ok{flex:1;min-height:44px;font-size:15px}.actions .btn.quiet{min-height:44px}
  @keyframes pop{from{transform:translateY(12px);opacity:0}to{transform:none;opacity:1}}
  @media (prefers-reduced-motion:reduce){.card-upd{animation:none}}
</style>
