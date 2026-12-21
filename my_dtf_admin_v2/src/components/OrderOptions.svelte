<script>
  import {liquidConfirm} from '../lib/liquidAsk.js';
  // Options de la commande (matière, couleur, découpe), étape « تمّ القصّ » et réservation « أنا أعملها ».
  import { rpc, errMsg } from '../lib/sb.js';
  import { toast, liveTick, staffName, services, svcColors } from '../lib/store.js';
  import { da } from '../lib/fmt.js';
  export let o; export let role; export let meId; export let onDone = () => {};
  let busy = false, edit = false, mat = '', col = '', cut = false;
  $: mgr = role === 'admin' || role === 'manager';
  $: svc = ($services || []).find(v => v.id === (o?.service_id || 'dtf')) || {};
  $: hasOpts = svc.has_material || (svc.cut_mode && svc.cut_mode !== 'none');
  $: cutPending = o?.opt_cut && !o?.cut_done_at;
  $: canEdit = mgr && hasOpts && ['new', 'in_design', 'ready_to_print', 'printing'].includes(o?.status);
  function openEdit() { mat = o.opt_material || ''; col = o.opt_color || ''; cut = !!o.opt_cut; edit = true; }
  async function run(fn, ok) { busy = true; try { await fn(); toast(ok); liveTick.update(n => n + 1); edit = false; onDone(); } catch (e) { toast(errMsg(e), true); } busy = false; }
  const save = () => run(() => rpc('dtf_order_set_options', { p_order: o.id, p_material: mat || null, p_color: mat && mat !== 'clear' ? col || null : null, p_cut: cut }), 'حُفظت الخيارات');
  const cutDone = async () => (await liquidConfirm('هل انتهى قصّ MD' + o.code + '؟')) && run(() => rpc('dtf_order_cut_done', { p_order: o.id }), 'تمّ القصّ ✂️');
  const unclaim = async () => (await liquidConfirm('إرجاع الطلبية إلى الطابور المشترك؟',{danger:true})) && run(() => rpc('dtf_order_unclaim', { p_order: o.id }), 'أُرجعت إلى الطابور');
  const MAT = { clear: 'ترانسبارون', matte: 'مات', gloss: 'بريون' };
</script>

{#if o}
  {#if o.opt_label || cutPending || (o.status === 'ready_to_print' && o.printer_id && o.claimed_at) || canEdit}
    <div class="card" style="margin-top:12px">
      {#if o.opt_label}<div class="row between"><span class="muted small">خيارات الزبون</span><b class="accent">{o.opt_label}</b></div>{/if}
      {#if +o.cut_fee_applied > 0 && mgr}<div class="faint tiny">منها سعر القصّ {da(o.cut_fee_applied)} (مُضاف تلقائياً إلى السعر)</div>{/if}
      {#if o.status === 'ready_to_print' && o.printer_id && o.claimed_at}
        <div class="row between" style="margin-top:6px"><span class="small">✋ أخذها {staffName(o.printer_id)}</span>{#if mgr || o.printer_id === meId}<button class="btn quiet sm" disabled={busy} on:click={unclaim}>إرجاع للطابور</button>{/if}</div>
      {/if}
      {#if cutPending}
        <div class="notice warn small" style="margin-top:8px"><b>✂️ {o.status === 'printed' ? 'بانتظار القصّ' : 'تحتاج قصّاً بعد الطباعة'}</b>
          {#if o.status === 'printed' && (mgr || role === 'printer')}<button class="btn ok block" style="margin-top:6px" disabled={busy} on:click={cutDone}>✂️ تمّ القصّ</button>{/if}</div>
      {:else if o.cut_done_at}<div class="green small" style="margin-top:6px">✓ تمّ القصّ</div>{/if}
      {#if canEdit && !edit}<button class="btn quiet sm" style="margin-top:6px" on:click={openEdit}>تعديل الخيارات</button>{/if}
      {#if edit}
        {#if svc.has_material}
          <label>المادة</label><div class="row wrap" style="gap:6px">{#each Object.entries(MAT) as [k, t]}<button class="btn sm {mat === k ? '' : 'quiet'}" on:click={() => (mat = k)}>{t}</button>{/each}</div>
          {#if mat && mat !== 'clear'}<label>اللون</label><div class="row wrap" style="gap:6px">{#each $svcColors.filter(c => c.active) as c}<button class="btn sm {col === c.name ? '' : 'quiet'}" on:click={() => (col = c.name)}><span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:{c.hex}"></span> {c.name}</button>{/each}</div>{/if}
        {/if}
        {#if svc.cut_mode && svc.cut_mode !== 'none'}<label class="row" style="gap:8px;margin-top:8px"><input type="checkbox" bind:checked={cut} style="width:auto" /> مع القصّ {svc.cut_mode === 'paid' ? '(' + da(svc.cut_fee) + ')' : '(مجاني — لوجو واحد)'}</label>{/if}
        <div class="row" style="gap:6px;margin-top:8px"><button class="btn" disabled={busy} on:click={save}>حفظ</button><button class="btn quiet" on:click={() => (edit = false)}>إلغاء</button></div>
      {/if}
    </div>
  {/if}
{/if}
