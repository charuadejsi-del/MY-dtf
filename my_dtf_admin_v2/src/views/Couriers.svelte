<script>
 import {openSmartDrawer} from '../lib/smartDrawer.js';
  // Livreurs de l'atelier : affecter les commandes prêtes, suivre les livraisons et l'argent que chaque livreur détient.
  import { rpc, errMsg } from '../lib/sb.js';
  import { ordersTick, toast, me } from '../lib/store.js';
  import { da, dt } from '../lib/fmt.js';

  let board = null, err = '', busy = false;
  let pick = {};            // commande → livreur choisi
  let settleFor = null, settleAmount = '', settleNote = '', treasury=null, settleMethod='cash', settleAccount='', settleRequest=null;
  const STATE = { assigned: ['بانتظار الاستلام من الورشة', 'amber'], picked: ['في الطريق', 'blue'], arrived: ['عند الزبون', 'teal'] };

  async function load() {
    try { treasury=await rpc('dtf_treasury_report');board = await rpc('dtf_courier_board'); err = ''; } catch (e) { err = errMsg(e); }
  }
  $: $ordersTick, load();
  $: couriers = (board?.couriers || []).filter(c => c.active);

  async function assign(o, courier) {
    if (!courier) return;
    busy = true;
    try { await rpc('dtf_courier_assign', { p_order: o.id, p_courier: courier }); toast('أُسندت الطلبية #' + o.code); pick[o.id] = ''; await load(); }
    catch (e) { toast(errMsg(e), true); }
    busy = false;
  }
  async function unassign(o) {
    busy = true;
    try { await rpc('dtf_courier_assign', { p_order: o.id, p_courier: null }); toast('سُحبت الطلبية من الموزّع'); await load(); }
    catch (e) { toast(errMsg(e), true); }
    busy = false;
  }
  function openSettle(c, amount = null, note = '') { settleFor = c; settleAmount = String(amount ?? (+c.balance || '')); settleNote = note || ''; settleMethod='cash';settleAccount=''; }
  async function rejectHandover(h) { const n = prompt('سبب عدم التأكيد (يصل إلى الموزّع):'); if (n === null) return; busy = true; try { await rpc('dtf_courier_handover_reject', { p_id: h.id, p_note: n }); toast('رُفض الطلب'); await load(); } catch (e) { toast(errMsg(e), true); } busy = false; }
  async function settle() {
    if(busy||!settleFor)return;
    const a = parseFloat(String(settleAmount).replace(',', '.'));
    if (!(a > 0)) { toast('اكتب المبلغ', true); return; }
    busy = true;
    try {if(treasury?.configured&&$me?.role==='admin'){if(settleMethod==='cash'&&!settleAccount)throw Error('اختر وجهة المال');const args={p_kind:'courier',p_target:settleFor.id,p_amount:a,p_note:settleNote,p_method:settleMethod,p_account:settleMethod==='cash'?settleAccount:null};const key=JSON.stringify(args);if(!settleRequest||settleRequest.key!==key)settleRequest={key,id:crypto.randomUUID()};const requestId=settleRequest.id;await rpc('dtf_treasury_source_pay',{...args,p_request:requestId});settleRequest=null;if(args.p_method==='cash'&&args.p_account==='reception')await openSmartDrawer('source',requestId);}else await rpc('dtf_courier_settle',{p_courier:settleFor.id,p_amount:a,p_note:settleNote});toast('سُجّل استلام المال');settleFor=null;await load(); }
    catch (e) { toast(errMsg(e), true); }
    busy = false;
  }
  const where = o => [o.wilaya, o.commune].filter(Boolean).join(' · ');
</script>

{#if err}<div class="card"><p class="red">{err}</p></div>{/if}
{#if board}
  <div class="grid g2 stack">
    <div class="col">
      <div class="card">
        <div class="section-title">طلبيات جاهزة للتوصيل · {board.ready.length}</div>
        {#if !couriers.length}<p class="small muted">أضف موزّعاً من «الفريق» (الدور: موزّع) ليظهر هنا.</p>{/if}
        {#each board.ready as o (o.id)}
          <div class="item">
            <div class="row between">
              <b>#{o.code} · {o.name}</b>
              <span class="small" dir="ltr">{o.phone}</span>
            </div>
            <div class="small muted">{where(o)}{o.address ? ' · ' + o.address : ''}</div>
            <div class="small">للقبض: <b>{da(o.to_collect)}</b></div>
            {#if o.fail_reason}<div class="small red">لم يُسلَّم ({o.attempts}): {o.fail_reason}</div>{/if}
            {#if couriers.length}
              <div class="row" style="margin-top:6px">
                <select class="grow" bind:value={pick[o.id]}>
                  <option value="">اختر الموزّع…</option>
                  {#each couriers as c}<option value={c.id}>{c.name}</option>{/each}
                </select>
                <button class="btn sm" disabled={busy || !pick[o.id]} on:click={() => assign(o, pick[o.id])}>إسناد</button>
              </div>
            {/if}
          </div>
        {:else}<div class="empty">لا توجد طلبيات مطبوعة تنتظر التوصيل</div>{/each}
      </div>

      {#if board.settlements.length}
        <div class="card">
          <div class="section-title">سجل استلام المال من الموزّعين</div>
          {#each board.settlements as s}
            <div class="row between small item"><span>{dt(s.created_at)} · {s.courier}{s.note ? ' · ' + s.note : ''}</span><b>{da(s.amount)}</b></div>
          {/each}
        </div>
      {/if}
    </div>

    <div class="col">
      {#each board.couriers as c (c.id)}
        <div class="card" class:off={!c.active}>
          <div class="row between">
            <div><h3 style="margin:0">{c.name}</h3><span class="small muted" dir="ltr">{c.phone}</span>{#if !c.active}<span class="chip c-gray" style="margin-inline-start:6px">موقوف</span>{/if}</div>
            <div style="text-align:end"><div class="faint tiny">المال الذي معه</div><b class:gold={c.balance > 0} style="font-size:18px">{da(c.balance)}</b></div>
          </div>
          <div class="grid g3" style="margin-top:8px">
            <div class="tile"><div class="faint tiny">سلّم اليوم</div><b>{c.today_delivered}</b></div>
            <div class="tile"><div class="faint tiny">قبض اليوم</div><b>{da(c.today_collected)}</b></div>
            <div class="tile"><div class="faint tiny">لم يُسلَّم اليوم</div><b class:red={c.today_failed > 0}>{c.today_failed}</b></div>
          </div>
          {#each c.handovers || [] as h (h.id)}
            <div class="notice warn small" style="margin-top:8px"><b>{c.name} يقول إنه سلّم {da(h.amount)}</b>{#if h.note} · {h.note}{/if}
              <div class="row" style="gap:6px;margin-top:6px"><button class="btn ok sm" disabled={busy} on:click={() => openSettle(c, h.amount, h.note)}>تأكيد الاستلام</button><button class="btn quiet sm" disabled={busy} on:click={() => rejectHandover(h)}>لم أستلم</button></div></div>
          {/each}
          {#if c.balance > 0}<button class="btn quiet sm block" style="margin-top:8px" on:click={() => openSettle(c)}>استلمت المال من {c.name}</button>{/if}
          {#each c.orders as o (o.id)}
            <div class="item">
              <div class="row between"><b>#{o.code} · {o.name}</b><span class="chip c-{STATE[o.courier_state]?.[1] || 'gray'}">{STATE[o.courier_state]?.[0] || o.courier_state}</span></div>
              <div class="small muted">{where(o)} · للقبض {da(o.to_collect)}{#if o.postponed_to} · <span class="gold">مؤجّلة إلى {o.postponed_to}</span>{/if}</div>
              {#if o.courier_state === 'assigned'}<button class="btn quiet sm" style="margin-top:4px" disabled={busy} on:click={() => unassign(o)}>سحب من الموزّع</button>{/if}
            </div>
          {:else}<p class="faint tiny" style="margin-top:8px">لا طلبيات معه الآن</p>{/each}
        </div>
      {:else}<div class="card"><div class="empty">لا يوجد موزّعون بعد</div></div>{/each}
    </div>
  </div>
{:else if !err}<div class="card"><div class="empty">…</div></div>{/if}

{#if settleFor}
  <div class="modal-back" on:click|self={() => (settleFor = null)}>
    <div class="card modal">
      <h3>استلام المال من {settleFor.name}</h3>
      <p class="small muted">معه الآن {da(settleFor.balance)}</p>
      <input type="number" min="0" step="0.01" dir="ltr" bind:value={settleAmount} placeholder="المبلغ" />
      {#if treasury?.configured&&$me?.role==='admin'}<label>طريقة الاستلام</label><select bind:value={settleMethod}><option value="cash">نقداً</option><option value="transfer">تحويل</option><option value="other">أخرى</option></select>{#if settleMethod==='cash'}<label>وجهة المال</label><select bind:value={settleAccount}><option value="">اختر الخزنة</option>{#each treasury.accounts as a}<option value={a.code}>{a.label}</option>{/each}</select>{/if}{/if}<input style="margin-top:8px" bind:value={settleNote} placeholder="ملاحظة (اختياري)" />
      <div class="row" style="margin-top:10px">
        <button class="btn grow" disabled={busy} on:click={settle}>تأكيد الاستلام</button>
        <button class="btn quiet" on:click={() => (settleFor = null)}>إلغاء</button>
      </div>
    </div>
  </div>
{/if}

<style>
  .item { padding: 10px 0; border-bottom: 1px solid var(--line); }
  .item:last-child { border-bottom: 0; }
  .tile { background: var(--card2); border: 1px solid var(--line2); border-radius: 12px; padding: 8px; }
  .between { justify-content: space-between; }
  .off { opacity: .6; }
  .modal-back { position: fixed; inset: 0; background: rgba(0,0,0,.55); display: grid; place-items: center; z-index: 60; padding: 16px; }
  .modal { width: min(420px, 100%); }
</style>
