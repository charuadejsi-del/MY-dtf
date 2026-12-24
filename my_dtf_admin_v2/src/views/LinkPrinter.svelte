<script>
  // Une imprimante envoie des lectures sans machine : le gérant choisit la machine à laquelle elle appartient.
  import { rpc, errMsg } from '../lib/sb.js';
  import { board, closeModal, toast, loadBoard, liveTick } from '../lib/store.js';
  export let printer;
  let id = '', busy = false, err = '';
  $: list = ($board || []).filter(x => x.active !== false).sort((a, b) => !!a.printexp_id - !!b.printexp_id);
  $: old = list.find(x => x.id === id)?.printexp_id;
  async function save() {
    busy = true; err = '';
    try { await rpc('dtf_set_printexp_id', { p_machine: id, p_key: printer.printer_key }); toast('رُبطت الطابعة بالآلة'); await loadBoard(); liveTick.update(n => n + 1); closeModal(); }
    catch (e) { err = errMsg(e); }
    busy = false;
  }
</script>
<h2>ربط طابعة بآلة</h2>
<p class="muted" style="margin-top:6px">الطابعة <b dir="ltr">{printer.printer_name || printer.printer_key}</b> ترسل قراءات. اختر الآلة الموصولة بهذا الحاسوب.</p>
<label for="lp">الآلة</label>
<select id="lp" bind:value={id}><option value="">اختر</option>{#each list as x}<option value={x.id}>{x.name}{x.printexp_id ? ' (مربوطة)' : ''}</option>{/each}</select>
{#if old}<div class="notice warn small" style="margin-top:12px">هذه الآلة مربوطة الآن بـ <b dir="ltr">{old}</b>. إذا أكملت، تتوقف قراءات ذلك الحاسوب وتحل محلها قراءات <b dir="ltr">{printer.printer_key}</b>.</div>{/if}
<p class="red small" style="min-height:20px;margin-top:8px">{err}</p>
<div class="row"><button class="btn grow" disabled={busy || !id} on:click={save}>{old ? 'استبدل الربط' : 'اربطها'}</button><button class="btn quiet" on:click={closeModal}>إلغاء</button></div>
