<script>
  // Panneau PrintExp (lecture seule) : visible partout, actif seulement dans le programme Windows My DTF.
  import { onMount } from 'svelte';
  const c = typeof window !== 'undefined' ? window.mydtfCollector : null;
  let st = null, ver = '', busy = false, res = null;
  async function refresh() { if (c) { st = await c.status(); ver = (await c.version?.()) || ''; } }
  onMount(refresh);
  async function probe() { busy = true; res = null; try { res = await c.probe(); } catch (e) { res = { ok: false, error: String(e?.message || e) }; } busy = false; }
</script>
<div class="card pe">
  <div class="section-title"><div>PrintExp — ربط الطابعة (قراءة فقط)<span class="sub">البرنامج يقرأ حالة الطابعة والأمتار فقط ولا يتحكّم فيها</span></div></div>
  {#if !c}
    <div class="notice small">هذه الأدوات تعمل فقط داخل <b>برنامج My DTF للحاسوب</b> (الإصدار 1.1.6 أو أحدث) المثبّت على الحاسوب الموصول بالطابعة — لا تعمل في المتصفّح ولا في الهاتف.</div>
  {:else}
    <div class="row wrap" style="gap:8px;margin-bottom:10px">
      <span class="chip c-gray">إصدار البرنامج {ver || '—'}</span>
      {#if st}<span class="chip c-{st.configured ? (st.stale ? 'amber' : 'green') : 'gray'}">{st.configured ? (st.stale ? 'لا توجد قراءة حديثة' : `يقرأ (${st.source})`) : 'القراءة غير مفعّلة بعد'}</span>
        {#if st.pending}<span class="chip c-amber">{st.pending} طبعة بانتظار الإرسال</span>{/if}{/if}
    </div>
    {#if st?.cfgErr || st?.lastErr}<div class="notice bad small" style="margin-bottom:10px">{st.cfgErr || st.lastErr}</div>{/if}
    <div class="row wrap" style="gap:8px">
      <button class="btn" disabled={busy} on:click={probe}>{busy ? 'جارٍ الفحص… (حتى 3 دقائق)' : 'أداة الفحص — إنشاء تقرير'}</button>
      <button class="btn quiet" on:click={() => c.openConfig()}>ملف الإعداد</button>
      <button class="btn quiet" on:click={async () => (st = await c.reload())}>إعادة تحميل الإعداد</button>
    </div>
    <p class="muted small" style="margin:10px 2px 0">افتح PrintExp أولاً ثم اضغط «أداة الفحص». يُفتح مجلد التقرير تلقائياً في Downloads\MyDTF — اضغطه (zip) وأرسله.</p>
    {#if res}<div class="notice small {res.ok ? '' : 'bad'}" style="margin-top:10px">{res.ok ? 'التقرير جاهز في: ' : 'تعذّر إنشاء التقرير: '}<span dir="ltr">{res.ok ? res.folder : res.error}</span></div>{/if}
  {/if}
</div>
<style> .pe { margin-top: 14px; } </style>
