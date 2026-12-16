<script>
  // « كلمة سر جديدة » : empreinte, puis mot de passe temporaire affiché une fois, à envoyer par WhatsApp.
  import { invokeAdmin } from '../lib/sb.js';
  import { toast } from '../lib/store.js';
  import { verifyOwner } from '../lib/bio.js';
  export let client; // { id, name, phone }
  export let onDone = () => {};
  let busy = false, result = null, left = 0, timer;
  const wa = p => { const d = String(p || '').replace(/\D/g, ''); return d.startsWith('0') ? '213' + d.slice(1) : d; };
  async function go() {
    if (!(await verifyOwner('إنشاء كلمة سر مؤقتة لـ ' + (client.name || 'الزبون')))) return toast('أُلغي — لم يتم التحقق', true);
    busy = true;
    try {
      result = await invokeAdmin({ action: 'client_temp_password', user_id: client.id });
      left = 120; clearInterval(timer); timer = setInterval(() => { left--; if (left <= 0) { clearInterval(timer); result = null; } }, 1000);
      onDone();
    } catch (e) { toast(e.message || String(e), true); }
    busy = false;
  }
  function copy() { navigator.clipboard?.writeText(result.password).then(() => toast('نُسخت كلمة السر')); }
  $: msg = result ? `السلام عليكم ${result.name || ''}، كلمة السر المؤقتة لحسابك في debieb Graphic هي: ${result.password}\nادخل بها ثم اختر كلمة سر جديدة. صالحة 24 ساعة.` : '';
</script>

{#if !result}
  <button class="btn quiet sm" disabled={busy} on:click={go}>🔒 {busy ? 'جارٍ…' : 'كلمة سر جديدة'}</button>
{:else}
  <div class="pw">
    <span class="faint tiny">كلمة السر المؤقتة لـ {result.name} — تختفي بعد {left} ث</span>
    <b dir="ltr">{result.password}</b>
    <div class="row" style="gap:6px;justify-content:center">
      <button class="btn sm" on:click={copy}>نسخ</button>
      {#if result.phone}<a class="btn ok sm" target="_blank" rel="noopener" href={'https://wa.me/' + wa(result.phone) + '?text=' + encodeURIComponent(msg)}>إرسال واتساب</a>{/if}
      <button class="btn quiet sm" on:click={() => { clearInterval(timer); result = null; }}>إخفاء</button>
    </div>
    <span class="faint tiny">عند أول دخول سيُطلب من الزبون اختيار كلمة سر جديدة.</span>
  </div>
{/if}

<style>
  .pw { display: grid; gap: 8px; text-align: center; padding: 14px; border-radius: 14px; border: 1px solid var(--accent); background: #2fa46318; margin-top: 8px; }
  .pw b { font-size: 28px; letter-spacing: 3px; color: var(--accent3, #a2eac0); font-family: ui-monospace, monospace; }
</style>
