<script>
  import {liquidConfirm} from '../lib/liquidAsk.js';
 import NexusHeader from '../components/NexusHeader.svelte';
 import NexusMetric from '../components/NexusMetric.svelte';
  // Clients : achats, dettes, prix spécial, droit à la dette, règlement d'une dette (réparti sur les commandes livrées).
  import Icon from '../components/Icon.svelte';
 import { rpc, errMsg } from '../lib/sb.js';
  import { me, settings, ordersTick, toast, openSheet } from '../lib/store.js';
  import { da, dt, STATUS } from '../lib/fmt.js';
  import { paymentReceipt, METHOD } from '../lib/print.js';
  import OrderSheet from './OrderSheet.svelte';
  import ClientPassword from '../components/ClientPassword.svelte';
  import {openSmartDrawer} from '../lib/smartDrawer.js';
  let pwRequests = [];
  // Présence (« متصل الآن » < 2 min) + comptes créés depuis Gmail : activé / non activé / fiche incomplète.
  import { onDestroy } from 'svelte';
  let status = {}, pf = 'all', stTimer = null;
  async function loadStatus(){ if(!manager) return; try{ const rows = await rpc('dtf_admin_client_status') || []; status = Object.fromEntries(rows.map(r => [r.client_id, r])); }catch(_){} }
  $: if (manager && !stTimer) { loadStatus(); stTimer = setInterval(loadStatus, 30000); }
  onDestroy(() => clearInterval(stTimer));
  function ago(t){ if(!t) return 'لم يظهر بعد'; const m = Math.floor((Date.now() - new Date(t)) / 60000); if (m < 1) return 'الآن'; if (m < 60) return 'منذ ' + m + ' د'; const h = Math.floor(m / 60); if (h < 24) return 'منذ ' + h + ' سا'; const d = Math.floor(h / 24); return d === 1 ? 'أمس' : 'منذ ' + d + ' أيام'; }
  const PF = { online: s => s?.online, gmail_on: s => s?.gmail && s.activated, gmail_off: s => s?.gmail && !s.activated };
  $: stRows = Object.values(status);
  $: pfCount = { online: stRows.filter(PF.online).length, gmail_on: stRows.filter(PF.gmail_on).length, gmail_off: stRows.filter(PF.gmail_off).length };
  async function loadPwRequests(){ if(!manager) return; try{ pwRequests = await rpc('dtf_password_requests_list'); }catch(_){} }

  let sortBy='debt',detailTab='overview';
 function months(data){const out=[];const now=new Date();for(let i=5;i>=0;i--){const d=new Date(now.getFullYear(),now.getMonth()-i,1);const key=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');out.push({key,label:d.toLocaleDateString('ar-DZ',{month:'short'}),amount:0})}for(const p of data||[]){const b=out.find(x=>x.key===String(p.at).slice(0,7));if(b)b.amount+=Number(p.amount)||0}return out;}
 $: trend=months(detail?.payments);
 let board = null, err = '', search = '', onlyDebt = false, sel = null, detail = null, busy = false;
  let payRequest=null;
  let pay = null, price = '', onlyTrusted=false, trustedIds=[], trustInfo=null, threshold=10, thresholdEdit=10, trustBusy=false;
  async function loadTrust(){if(!manager||!sel){trustInfo=null;return;}const id=sel.id;const result=await rpc('dtf_client_trust_info',{p_client:id});if(sel?.id===id)trustInfo=result;}
  async function resetTrust(){if(trustBusy||!sel||!await liquidConfirm('إعادة الزبون إلى النظام التلقائي؟'))return;trustBusy=true;try{await rpc('dtf_reset_client_trust_auto',{p_client:sel.id});await load();toast('تم تفعيل النظام التلقائي')}catch(e){toast(errMsg(e),true)}finally{trustBusy=false}}
  async function saveThreshold(){if(trustBusy||!Number.isInteger(+thresholdEdit)||thresholdEdit<1||thresholdEdit>1000)return;if(!await liquidConfirm('تغيير عدد الطلبيات المطلوبة؟ الزبائن المميّزون يحتفظون بامتيازهم.'))return;trustBusy=true;try{await rpc('dtf_set_trust_threshold',{p_threshold:+thresholdEdit});await load();toast('حُفظ الحد')}catch(e){toast(errMsg(e),true)}finally{trustBusy=false}}
  $: manager = ['admin','manager'].includes($me?.role);
  async function trust(v){if(trustBusy||!sel)return;trustBusy=true;try{await rpc('dtf_set_client_trusted',{p_client:sel.id,p_trusted:v});await load();toast('تم التحديث')}catch(e){toast(errMsg(e),true)}finally{trustBusy=false}}
  $: admin = $me?.role === 'admin';
  let t;
  async function load() {
    loadPwRequests();
    try { board = await rpc('dtf_clients_board', { p_search: search || null }); if(manager){trustedIds=await rpc('dtf_trusted_clients');const next=await rpc('dtf_trust_threshold');if(next!==threshold){threshold=next;thresholdEdit=next;}} err = ''; if (sel){detail = await rpc('dtf_client_detail', { p_client: sel.id });await loadTrust();} }
    catch (e) { err = errMsg(e); }
  }
  $: $ordersTick, load();
  function onSearch() { clearTimeout(t); t = setTimeout(load, 350); }
  $: list = (board?.clients || []).filter(c => (!onlyDebt || c.debt > 0)&&(!onlyTrusted||trustedIds.includes(c.id))&&(pf==='all'||PF[pf](status[c.id]))).sort((a,b)=>sortBy==='spent'?+b.spent-+a.spent:sortBy==='orders'?+b.orders-+a.orders:sortBy==='name'?String(a.name).localeCompare(b.name):+b.debt-+a.debt);
  async function open(c) { sel = c; detailTab='overview'; detail = null; trustInfo=null; price = c.special_price ?? ''; try { detail = await rpc('dtf_client_detail', { p_client: c.id }); price = detail.special_price ?? ''; await loadSvcPrices(); await loadTrust(); } catch (e) { toast(errMsg(e), true); } }
  const num = v => parseFloat(String(v ?? '').replace(',', '.'));
  // ألوان متنوّعة للصورة الرمزية حسب اسم الزبون (بدل لون أخضر موحّد).
  const AV_COLORS = [['#254b35','#8ee9b4','#3b7050'],['#2a3a5c','#9cc2ff','#3f5486'],['#5c3a2a','#ffc89c','#865a3f'],['#4a2a5c','#dd9cff','#6e3f86'],['#5c2a3f','#ff9cc0','#863f5c'],['#2a5c58','#9cfff0','#3f8680']];
  const avatarColor = name => AV_COLORS[[...String(name||'?')].reduce((h,c)=>h+c.charCodeAt(0),0) % AV_COLORS.length];
  // Prix spécial par service pour ce client (vide = prix normal).
  let svcPrices = [], svcEdit = {}, svcBusy = '';
  async function loadSvcPrices() {
    try { svcPrices = await rpc('dtf_client_service_prices_of', { p_client: sel.id }) || []; svcEdit = Object.fromEntries(svcPrices.map(x => [x.service_id, x.special ?? ''])); }
    catch (e) { svcPrices = []; toast(errMsg(e), true); }
  }
  async function saveSvc(x) {
    const v = String(svcEdit[x.service_id] ?? '').trim();
    if (v !== '' && !(num(v) > 0)) { toast('سعر غير صحيح', true); return; }
    svcBusy = x.service_id;
    try { await rpc('dtf_set_client_service_price', { p_client: sel.id, p_service: x.service_id, p_price: v === '' ? null : num(v) }); toast(v === '' ? x.name + ': رجع للسعر العادي' : x.name + ': حُفظ السعر الخاص'); await loadSvcPrices(); if (x.service_id === 'dtf') price = v; await load(); }
    catch (e) { toast(errMsg(e), true); }
    svcBusy = '';
  }
  async function savePrice() {
    busy = true;
    try { await rpc('dtf_set_client_price', { p_client: sel.id, p_price: price === '' ? null : num(price) }); toast(price === '' ? 'أُلغي السعر الخاص' : 'حُفظ السعر الخاص'); await load(); }
    catch (e) { toast(errMsg(e), true); }
    busy = false;
  }
  async function credit(v) {
    try { await rpc('dtf_set_credit_allowed', { p_client: sel.id, p_allowed: v }); toast(v ? 'سُمح لهذا الزبون بالدَّين' : 'أُلغي إذن الدَّين'); await load(); }
    catch (e) { toast(errMsg(e), true); }
  }
  async function savePay() {
    if(busy||!pay)return;
    const a = num(pay.amount); if (!(a > 0)) { toast('اكتب المبلغ', true); return; }
    busy = true;
    try {
      const before = detail.debt;
      const args={p_kind:'debt',p_target:sel.id,p_amount:a,p_method:pay.method,p_note:pay.note};const key=JSON.stringify(args);if(!payRequest||payRequest.key!==key)payRequest={key,id:crypto.randomUUID()};const requestId=payRequest.id;detail=await rpc('dtf_treasury_customer_pay',{...args,p_request:requestId});payRequest=null;
      if(args.p_method==='cash')await openSmartDrawer('payment',requestId);
      toast('سُجّل تسديد الدَّين');
      if(await liquidConfirm('تم تسجيل تسديد الدين. هل تريد طباعة الوصل؟'))try{await paymentReceipt({ code: 'دَين', client_name: detail.name, client_phone: detail.phone, billed_meters: 0, total: before, paid: before - detail.debt, remaining: detail.debt },
        { amount: a, method: pay.method, note: pay.note, by: $me.full_name, created_at: new Date().toISOString() }, $settings);}catch(e){toast('الدفع محفوظ؛ تعذرت الطباعة',true);}
      pay = null; await load();
    } catch (e) { toast(errMsg(e), true); }
    busy = false;
  }
</script>

<div class="nx"><NexusHeader title="إدارة الزبائن" sub="ملفات الزبائن والمبيعات والديون والولاء" icon="team" code="CRM 360"><button class="btn quiet" on:click={load}><Icon name="refresh" size={17}/> تحديث</button></NexusHeader>{#if err}<div class="card"><p class="red">{err}</p></div>{/if}
{#if manager && pwRequests.length}<div class="card pwreq"><b>🔑 طلبات كلمة سر جديدة ({pwRequests.length})</b>{#each pwRequests as r (r.id)}<div class="row between" style="margin-top:8px;gap:8px;flex-wrap:wrap"><span>{#if r.client_code}<b class="ltr gold">{r.client_code}</b> · {/if}{r.name} <span class="faint small" dir="ltr">{r.phone||''}</span> <span class="faint tiny">{dt(r.created_at)}</span></span><ClientPassword client={{ id: r.client_id, name: r.name, phone: r.phone }} onDone={loadPwRequests} /></div>{/each}</div>{/if}
{#if board}<div class="nx-metrics"><NexusMetric label="الزبائن في القائمة" value={board.clients?.length||0} icon="team"/><NexusMetric label="المميّزون" value={trustedIds.length} icon="trophy"/><NexusMetric label="الديون المستحقة" value={da(board.debt_total)} icon="wallet" tone={board.debt_total>0?'red':'green'}/><NexusMetric label="حد الترقية" value={threshold} sub="طلبيات مستلمة" icon="target"/></div>
  <div class="crm-grid">
    <div class="col">
      <div class="card">
        <div class="faint tiny">ديون الزبائن (طلبيات مسلّمة لم تُدفع كاملة)</div>
        <b class:red={board.debt_total > 0} style="font-size:22px">{da(board.debt_total)}</b>
        {#if +board.carrier_total > 0}<div class="small muted" style="margin-top:4px">عند Yalidine (دفعها الزبائن ولم تصلك بعد): <b class="gold">{da(board.carrier_total)}</b></div>{/if}
        <div class="row" style="margin-top:10px">
          <input class="grow" bind:value={search} on:input={onSearch} placeholder="بحث بالاسم أو الهاتف أو كود الزبون" />
          <button class="btn quiet sm" class:on={onlyDebt} on:click={() => (onlyDebt = !onlyDebt)}>{onlyDebt ? 'الكل' : 'عليهم دَين'}</button>
        </div>
      </div>
      <div class="card">
        {#if manager}<div class="tile"><b>الترقية التلقائية ⭐</b><p class="small muted">بعد {threshold} طلبيات مستلمة. القرار اليدوي له الأولوية.</p>{#if admin}<div class="row"><input type="number" min="1" max="1000" bind:value={thresholdEdit} aria-label="عدد الطلبيات"><button class="btn quiet sm" disabled={trustBusy||!Number.isInteger(+thresholdEdit)||thresholdEdit<1||thresholdEdit>1000} on:click={saveThreshold}>حفظ الحد</button></div>{/if}</div>{/if}
        <div class="row between wrap"><b>الزبائن · {list.length}</b><select bind:value={sortBy} style="width:auto"><option value="debt">الدَّين</option><option value="spent">المشتريات</option><option value="orders">الطلبيات</option><option value="name">الاسم</option></select></div>{#if manager}<div class="nx-tabs"><button class:on={!onlyTrusted} on:click={()=>onlyTrusted=false}>الكل</button><button class:on={onlyTrusted} on:click={()=>onlyTrusted=true}>⭐ المميّزون</button></div>{/if}{#if manager}<div class="nx-tabs pf-tabs"><button class:on={pf==='all'} on:click={()=>pf='all'}>الكل</button><button class:on={pf==='online'} on:click={()=>pf='online'}><span class="dot on"></span>متصل الآن · {pfCount.online}</button><button class:on={pf==='gmail_on'} on:click={()=>pf='gmail_on'}>📧 مفعّل · {pfCount.gmail_on}</button><button class:on={pf==='gmail_off'} on:click={()=>pf='gmail_off'}>📧 غير مفعّل · {pfCount.gmail_off}</button></div>{/if}
        {#each list as c (c.id)}{@const av = avatarColor(c.name)}
          <button class="crm-row" class:on={sel?.id === c.id} on:click={() => open(c)}>
            <span class="crm-avatar" style="background:{av[0]};color:{av[1]};border-color:{av[2]}">{(c.name||'?').slice(0,1).toUpperCase()}{#if status[c.id]}<span class="pres" class:on={status[c.id].online} title={status[c.id].online ? 'متصل الآن' : 'غير متصل'}></span>{/if}</span>
            <span class="crm-info">
              <span class="crm-name">{#if c.client_code}<b class="ltr gold">{c.client_code}</b> · {/if}<b>{c.name}</b>{#if trustedIds.includes(c.id)}<span class="crm-badge star">⭐</span>{/if}</span>
              <span class="tiny faint" dir="ltr">{c.phone || ''}</span>
              {#if status[c.id]}{@const st = status[c.id]}<span class="st-line tiny">{#if st.online}<span class="st on">متصل الآن · {st.platform === 'android' ? 'التطبيق' : 'الموقع'}</span>{:else}<span class="st">آخر ظهور: {ago(st.last_seen_at)}{st.last_seen_at ? ' · ' + (st.platform === 'android' ? 'التطبيق' : 'الموقع') : ''}</span>{/if}{#if st.gmail}<span class="st" class:ok={st.activated} class:bad={!st.activated} title={st.gmail_since ? 'أُنشئ من الإيميل: ' + dt(st.gmail_since) : ''}>📧 {st.activated ? 'مفعّل' : 'غير مفعّل'}</span>{/if}{#if st.incomplete && st.activated}<span class="st warn">معلومات ناقصة</span>{/if}</span>{/if}
              <span class="crm-stats tiny"><span>{c.orders} طلبية</span><span>·</span><span>{da(c.spent)}</span></span>
            </span>
            {#if c.debt > 0}<span class="crm-debt">{da(c.debt)}</span>{:else if +c.at_carrier > 0}<span class="tiny gold">عند Yalidine {da(c.at_carrier)}</span>{/if}
          </button>
        {:else}<div class="empty">لا يوجد زبائن</div>{/each}
      </div>
    </div>

    <div class="col">
      {#if sel && detail}
        <div class="nx-tabs">{#each [['overview','الملف والولاء','user'],['orders','الطلبيات','orders'],['payments','الدفعات','wallet']] as tab}<button class:on={detailTab===tab[0]} on:click={()=>detailTab=tab[0]}><Icon name={tab[2]} size={17}/>{tab[1]}</button>{/each}</div>
        {#if detailTab==='overview'}<div class="card">
          <h2 style="margin:0">{#if detail.client_code}<span class="ltr gold">{detail.client_code}</span> · {/if}{trustedIds.includes(sel.id)?'⭐ ':''}{detail.name}</h2>{#if manager}<div class="tile" style="margin:10px 0"><label class="row"><input type="checkbox" checked={trustedIds.includes(sel.id)} disabled={trustBusy||!trustInfo} on:change={e=>trust(e.currentTarget.checked)}> زبون مميّز ⭐</label>{#if trustInfo}<p class="small">{trustInfo.delivered} / {trustInfo.threshold} طلبيات مستلمة</p><progress max={trustInfo.threshold} value={Math.min(trustInfo.delivered,trustInfo.threshold)} style="width:100%"></progress><p class="small muted">{trustInfo.mode==='manual_on'?'مفعّل يدوياً':trustInfo.mode==='manual_off'?'متوقف يدوياً — لن يشتغل تلقائياً':trustInfo.trusted?'مفعّل تلقائياً':'بانتظار الترقية التلقائية'}</p><div class="row wrap">{#if trustInfo.mode!=='auto'}<button class="btn quiet sm" disabled={trustBusy} on:click={resetTrust}>العودة للنظام التلقائي</button>{:else if !trustInfo.trusted}<button class="btn quiet sm" disabled={trustBusy} on:click={()=>trust(false)}>منع الترقية التلقائية</button>{/if}</div>{/if}</div>{/if}
          {#if manager}<div style="margin:8px 0">{#key sel.id}<ClientPassword client={{ id: sel.id, name: detail.name, phone: detail.phone }} onDone={loadPwRequests} />{/key}</div>{/if}
          <div class="crm-contact">
            {#if detail.phone}<a class="crm-contact-row" href="tel:{detail.phone}"><span class="crm-ic">📞</span><span dir="ltr">{detail.phone}</span></a>{/if}
            {#if detail.wilaya || detail.commune}<span class="crm-contact-row"><span class="crm-ic">📍</span>{[detail.wilaya, detail.commune].filter(Boolean).join(' · ')}</span>{/if}
            {#if detail.address}<span class="crm-contact-row"><span class="crm-ic">🏠</span>{detail.address}</span>{/if}
            {#if detail.email}<a class="crm-contact-row" href="mailto:{detail.email}"><span class="crm-ic">✉️</span><span dir="ltr">{detail.email}</span></a>{/if}
          </div>
          <div class="grid g3" style="margin-top:10px">
            <div class="tile"><div class="faint tiny">الطلبيات</div><b>{detail.orders.length}</b></div>
            <div class="tile"><div class="faint tiny">دفع</div><b>{da(sel.spent)}</b></div>
            <div class="tile"><div class="faint tiny">الدَّين</div><b class:red={detail.debt > 0}>{da(detail.debt)}</b>{#if +detail.at_carrier > 0}<div class="tiny gold">+ {da(detail.at_carrier)} عند Yalidine</div>{/if}</div>
          </div>
          <div class="crm-chart"><div class="row between"><b>المدفوعات خلال 6 أشهر</b><span class="tiny muted">حسب تاريخ تسجيل الدفعة</span></div><div class="crm-bars">{#each trend as v}<div><span class="tiny" dir="ltr">{da(v.amount)}</span><div class="crm-bar-track"><i style="height:{100*v.amount/Math.max(1,...trend.map(m=>m.amount))}%"></i></div><span class="tiny muted">{v.label}</span></div>{/each}</div></div>
          {#if detail.debt > 0}<button class="btn block" style="margin-top:10px" on:click={() => (pay = { amount: String(+detail.debt), method: 'cash', note: '' })}>تسجيل تسديد دَين</button>{/if}
          <div class="row wrap" style="margin-top:10px;gap:8px">
            <span class="chip {detail.credit_allowed ? 'c-teal' : 'c-gray'}">{detail.credit_allowed ? 'مسموح له بالدَّين' : 'غير مسموح له بالدَّين'}</span>
            {#if admin}<button class="btn quiet sm" on:click={() => credit(!detail.credit_allowed)}>{detail.credit_allowed ? 'إلغاء إذن الدَّين' : 'السماح بالدَّين'}</button>{/if}
          </div>
          <div class="svc-prices">
            <div class="section-title" style="margin:12px 0 6px">أسعار خاصة لهذا الزبون (للمتر)</div>
            <p class="muted tiny" style="margin:0 0 8px">اترك الخانة فارغة ليبقى السعر العادي. يرى الزبون أسعاره الخاصة في تطبيقه وموقعه، ولا تتغير الطلبيات السابقة.</p>
            {#each svcPrices as x (x.service_id)}
              <div class="svc-row">
                <span class="svc-name">{x.icon || ''} {x.name}</span>
                <span class="muted small svc-base">العادي: {x.base ?? '—'} دج</span>
                <input dir="ltr" inputmode="decimal" bind:value={svcEdit[x.service_id]} placeholder="سعر خاص" aria-label={'سعر خاص ' + x.name} />
                <button class="btn quiet sm" disabled={svcBusy === x.service_id} on:click={() => saveSvc(x)}>{svcBusy === x.service_id ? '…' : 'حفظ'}</button>
              </div>
            {:else}<p class="muted small">تحميل الخدمات…</p>{/each}
          </div>
        </div>
        {:else if detailTab==='orders'}<div class="card">
          <div class="section-title">الطلبيات · {detail.orders.length}</div>
          {#each detail.orders as o (o.id)}
            <button class="item row between small" on:click={() => openSheet(OrderSheet, { id: o.id })}>
              <span>#{o.code} · {dt(o.created_at)} · <span class="chip c-{STATUS[o.status]?.[1] || 'gray'}">{STATUS[o.status]?.[0] || o.status}</span></span>
              <span>{da(o.total)}{#if o.due > 0 && o.status === 'delivered'} · <b class="red">باقي {da(o.due)}</b>{/if}</span>
            </button>
          {:else}<div class="empty">لا توجد طلبيات</div>{/each}
        </div>
        {:else if detailTab==='payments'}{#if detail.payments.length}
          <div class="card">
            <div class="section-title">الدفعات</div>
            {#each detail.payments as p}
              <div class="item row between small"><span>{dt(p.at)} · #{p.code} · {METHOD[p.method] || p.method}{p.by ? ' · ' + p.by : ''}</span><b>{da(p.amount)}</b></div>
            {/each}
          </div>
        {:else}<div class="card nx-empty">لا توجد دفعات مسجلة</div>{/if}{/if}
      {:else}<div class="card nx-empty"><Icon name="user" size={42}/><b>ملف الزبون</b><span>اختر زبوناً للاطلاع على ملفه والطلبيات والدفعات.</span></div>{/if}
    </div>
  </div>
{/if}

{#if pay}
  <div class="modal-back" on:click|self={() => (pay = null)}>
    <div class="card modal">
      <h3>تسديد دَين {detail.name}</h3>
      <p class="small muted">الدَّين الحالي {da(detail.debt)} — يُوزَّع على أقدم الطلبيات أولاً.</p>
      <input dir="ltr" inputmode="decimal" bind:value={pay.amount} placeholder="المبلغ" />
      <select style="margin-top:8px" bind:value={pay.method}>{#each Object.entries(METHOD) as [k, t]}<option value={k}>{t}</option>{/each}</select>
      <input style="margin-top:8px" bind:value={pay.note} placeholder="ملاحظة (اختياري)" />
      <div class="row" style="margin-top:10px"><button class="btn grow" disabled={busy} on:click={savePay}>تأكيد التسديد</button><button class="btn quiet" on:click={() => (pay = null)}>إلغاء</button></div>
    </div>
  </div>
{/if}

</div>
<style>
.svc-prices{margin-top:6px}.svc-row{display:grid;grid-template-columns:minmax(110px,1fr) auto minmax(90px,130px) auto;gap:8px;align-items:center;padding:6px 0;border-top:1px solid var(--line)}.svc-name{font-weight:600}.svc-row input{width:100%}
@media (max-width:520px){.svc-row{grid-template-columns:1fr auto}.svc-base{grid-column:1/-1;order:3}}

  .item { width: 100%; background: none; border: 0; border-bottom: 1px solid var(--line); padding: 10px 4px; color: inherit; font: inherit; text-align: start; cursor: pointer; }
  .item.on { background: var(--card2); border-radius: 10px; }
  .tile { background: var(--card2); border: 1px solid var(--line2); border-radius: 12px; padding: 8px; }
  .between { justify-content: space-between; }
  .modal-back { position: fixed; inset: 0; background: rgba(0,0,0,.55); display: grid; place-items: center; z-index: 60; padding: 16px; }
  .modal { width: min(440px, 100%); }
.crm-grid{display:grid;grid-template-columns:minmax(270px,.85fr) minmax(0,1.4fr);gap:14px;align-items:start}.crm-grid .nx-tabs{margin-bottom:8px}@media(max-width:850px){.crm-grid{grid-template-columns:1fr}}
.crm-row{width:100%;display:flex;align-items:center;gap:11px;background:none;border:0;border-bottom:1px solid var(--line);padding:10px 5px;color:inherit;font:inherit;text-align:start;cursor:pointer;border-radius:10px;transition:background .15s}
.crm-row:hover{background:#1d3226}.crm-row.on{background:#254333}
.crm-avatar{display:grid;place-items:center;border:1px solid;width:42px;height:42px;border-radius:13px;font-size:18px;font-weight:800;flex:none}
.crm-info{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}
.crm-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:flex;align-items:center;gap:4px}
.crm-badge.star{font-size:12px}
.crm-stats{display:flex;gap:5px;color:var(--muted)}
.crm-avatar{position:relative}.pres{position:absolute;bottom:-3px;inset-inline-end:-3px;width:12px;height:12px;border-radius:50%;background:#6b7280;border:2px solid var(--card,#13241b)}.pres.on{background:#22c55e}
.st-line{display:flex;flex-wrap:wrap;gap:5px;margin-top:2px}.st{padding:1px 7px;border-radius:999px;background:var(--card2);border:1px solid var(--line2);color:var(--muted);white-space:nowrap}.st.on{color:#4ade80;border-color:#166534}.st.ok{color:#4ade80;border-color:#166534}.st.bad{color:#f87171;border-color:#7f1d1d}.st.warn{color:#fbbf24;border-color:#78350f}
.pf-tabs{flex-wrap:wrap}.pf-tabs .dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:#22c55e;margin-inline-end:5px;vertical-align:middle}
.crm-debt{font-weight:800;color:#f87171;white-space:nowrap;flex:none}
.crm-contact{display:flex;flex-direction:column;gap:6px;margin:10px 0;padding:10px 12px;border-radius:12px;background:var(--card2);border:1px solid var(--line2)}
.crm-contact-row{display:flex;align-items:center;gap:8px;font-size:13px;color:inherit;text-decoration:none}
.crm-contact-row[href]:hover{color:var(--accent3,#a2eac0)}
.crm-ic{flex:none;font-size:15px}
.crm-chart{border:1px solid #294136;border-radius:11px;padding:13px;margin:12px 0}.crm-bars{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:7px;margin-top:12px}.crm-bars>div{display:flex;flex-direction:column;align-items:center;gap:5px;min-width:0}.crm-bars>div>span{overflow-wrap:anywhere;text-align:center}.crm-bar-track{height:90px;width:60%;display:flex;align-items:end;border-radius:5px;background:#21382b}.crm-bar-track i{display:block;width:100%;background:linear-gradient(#9ce6b7,#29975c);border-radius:5px 5px 0 0;transition:height .25s}</style>
