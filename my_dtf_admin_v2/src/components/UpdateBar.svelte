<script>
  // Bouton « تحديث » du programme Windows (absent sur le site ouvert dans un navigateur).
  import { onMount } from 'svelte';
  const api = typeof window !== 'undefined' ? window.mydtfUpdate : null;
  let info = null, busy = false, msg = '', hidden = false;
  onMount(() => {
    if (!api) return;
    api.state().then(s => { if (s) info = s; }).catch(() => {});
    return api.onState(s => { if (s?.state === 'ready' && info?.state !== 'ready') hidden = false; info = s; });
  });
  async function install(force = false) {
    busy = true; msg = '';
    try {
      const r = await api.install(force);
      if (r?.ok) { msg = 'جارٍ التثبيت… سيُعاد فتح البرنامج خلال لحظات.'; return; }
      if (r?.reason === 'printing') {
        if (confirm('توجد طبعة يقرؤها البرنامج الآن. الطابعة ستواصل العمل، لكن القراءة تتوقف بضع ثوانٍ أثناء إعادة الفتح. التثبيت الآن؟')) return install(true);
        msg = 'سيُثبَّت التحديث تلقائياً بعد انتهاء الطبعة.';
      } else if (r?.reason === 'transfer') msg = 'يوجد ملف قيد التنزيل. انتظر انتهاءه ثم اضغط مرة أخرى.';
      else msg = 'التحديث غير جاهز بعد.';
    } catch (_) { msg = 'تعذّر بدء التثبيت.'; }
    finally { busy = false; }
  }
</script>

{#if api && info && !hidden && (info.state === 'ready' || info.state === 'downloading')}
  <div class="upd" role="status">
    {#if info.state === 'downloading'}
      <span class="grow">جارٍ تنزيل تحديث البرنامج {info.version ? 'v' + info.version : ''}… {info.percent || 0}%</span>
      <span class="bar"><i style="width:{info.percent || 0}%"></i></span>
    {:else}
      <span class="dot" aria-hidden="true"></span>
      <span class="grow"><b>تحديث جاهز</b> — النسخة {info.version} (الحالية {info.current}). بدون حذف البرنامج.</span>
      <button class="btn ok sm" disabled={busy} on:click={() => install(false)}>{busy ? '…' : 'تثبيت الآن'}</button>
      <button class="btn quiet sm" on:click={() => (hidden = true)}>لاحقاً</button>
    {/if}
    {#if msg}<span class="small msg">{msg}</span>{/if}
  </div>
{/if}

<style>
  .upd{display:flex;align-items:center;flex-wrap:wrap;gap:10px;margin:0 0 12px;padding:10px 14px;border-radius:14px;background:var(--card2);border:1px solid var(--accent);font-size:13.5px}
  .grow{flex:1;min-width:200px}
  .dot{width:10px;height:10px;border-radius:5px;background:var(--accent2);box-shadow:0 0 0 4px #5CC98A33}
  .bar{flex:1 1 160px;height:6px;border-radius:3px;background:var(--bg2);overflow:hidden}.bar i{display:block;height:100%;background:var(--accent2)}
  .msg{width:100%;color:var(--muted)}
</style>
