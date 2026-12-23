<script>
  import { t as _t } from '../lib/i18n.js';
  import {liquidConfirm} from '../lib/liquidAsk.js';
  import {beginFusion} from '../lib/liquidFusion.js';
  import {onMount} from 'svelte';
  import { settings, services } from '../lib/store.js';
  import { confetti } from '../lib/motion.js';
  import { sb, q, rpc, errMsg } from '../lib/sb.js';
  import { orders, liveTick, toast } from '../lib/store.js';
  import {detailsTick,detailsChanged,readDetail} from '../lib/catalogSync.js';
  import { signedUrls } from '../lib/api.js';
  import { da, m, cm, size, num, dt, STATUS, MODE } from '../lib/fmt.js';
  import Chip from '../components/Chip.svelte';
  import OrderRecovery from '../components/OrderRecovery.svelte';
  import Icon from '../components/Icon.svelte';
  import QRCode from 'qrcode';
  export let param;
  let o = null, ev = [], imgs = [], urls = {}, err = '', rating = null, stars = 0, comment = '', busy = false, report = '', showReport = false;
  let group=null,groupError='',groupSeq=0,groupQr='';
  let recovering=false;
  $: param, recovering=false;
  async function recovered(){detailsChanged();await load(param);toast(_t('تم إرسال نفس الطلبية بنجاح'));}
  $: if(group?.ready)QRCode.toDataURL(group.code,{margin:1,width:240}).then(v=>groupQr=v).catch(()=>groupQr='');else groupQr='';
  async function loadGroup(id,tick){const seq=++groupSeq;try{const g=await readDetail('group:'+id,()=>rpc('dtf_group_for_order',{p_order:id}));if(seq===groupSeq){group=g;groupError='';}}catch(_){if(seq===groupSeq)group=null;}}
  $: loadGroup(param,$liveTick+$detailsTick);
  async function cancelGroup(){if(!group||!await liquidConfirm(_t('إلغاء مجموعة الملفات غير المرسلة؟'),{danger:true}))return;try{await rpc('dtf_group_cancel_draft',{p_group:group.id});detailsChanged();await loadGroup(param,$liveTick);toast(_t('ألغيت المسودة'));}catch(e){groupError=errMsg(e);}}
  let insights=null,insightError=false,insightSeq=0;
  async function loadInsights(id,printing){const seq=++insightSeq;try{const value=printing?await rpc('dtf_client_order_insights',{p_order:id}):await readDetail('insights:'+id,()=>rpc('dtf_client_order_insights',{p_order:id}));if(seq===insightSeq&&id===param){insights=value;insightError=false;}}catch(_){if(seq===insightSeq){insightError=true;}}}
  $: param,$detailsTick,$liveTick,o?.status,loadInsights(param,o?.status==='printing');
  onMount(()=>{const t=setInterval(()=>{if(!document.hidden&&o?.status==='printing')loadInsights(param,true)},20000);return()=>clearInterval(t)});
  let loadSeq=0,urlKey='',urlAt=0;
  async function load(id) {
    const seq=++loadSeq;
    // Affichage immédiat depuis la liste déjà chargée (évite l'écran vide après l'envoi).
    if(o?.id!==id){o=$orders.find(x=>x.id===id)||null;ev=[];imgs=[];}
    try {
      const data=await readDetail('order:'+id,async()=>{
        const [row,events,images,rating]=await Promise.all([
          q(sb.from('dtf_orders').select('*').eq('id',id).maybeSingle()),
          q(sb.from('dtf_order_events').select('*').eq('order_id',id).order('created_at')),
          q(sb.from('dtf_order_images').select('*').eq('order_id',id)),
          q(sb.from('dtf_ratings').select('*').eq('order_id',id).maybeSingle()).catch(()=>null)
        ]);return {row,events,images,rating};
      });
      if(seq!==loadSeq||id!==param)return;
      o=data.row||$orders.find(x=>x.id===id);
      if(!o){err=_t('الطلبية غير موجودة');return;}
      ev=data.events;imgs=data.images;rating=data.rating;
      const key=id+':'+imgs.map(i=>i.thumb_path||i.storage_path).join('|');
      if(key!==urlKey||Date.now()-urlAt>=2700000){const next=await signedUrls(imgs.map(i=>i.thumb_path||(i.storage==='r2'?null:i.storage_path)));if(seq!==loadSeq||id!==param)return;urls=next;urlKey=key;urlAt=Date.now();}
      if(rating&&!stars){stars=rating.stars;comment=rating.comment||'';}err='';
    }catch(e){if(seq===loadSeq)err=errMsg(e);}
  }
  $: param,$liveTick,$detailsTick,load(param);
  // Code de retrait au comptoir : affiché quand la commande attend le client à l'atelier.
  let qr = '', qrFor = '';
  $: viaCourier = o?.status === 'shipped' && o?.carrier === 'livreur';
  $: pickupReady = o?.pickup_code && ((o?.delivery_mode === 'pickup' && o?.status === 'ready_pickup') || viaCourier);
  $: if (pickupReady && qrFor !== o.pickup_code) { qrFor = o.pickup_code; QRCode.toDataURL(o.pickup_code, { margin: 1, width: 320, errorCorrectionLevel: 'M' }).then(u => (qr = u)).catch(() => (qr = '')); }
  $: due = o ? Math.max((+o.print_amount || 0) + (+o.delivery_fee || 0) - (+o.amount_paid || 0), 0) : 0;
  const showCode = c => String(c || '').replace(/^(\d{5})(\d+)$/, '$1 $2');
  let fired = '';
  $: if (o && ['printed', 'ready_pickup'].includes(o.status) && fired !== o.id + o.status) { fired = o.id + o.status; if (!sessionStorage.getItem('c' + fired)) { sessionStorage.setItem('c' + fired, '1'); setTimeout(() => confetti(80), 400); } }
  async function rate() {
    busy = true;
    try { await rpc('dtf_rate_order', { p_order: o.id, p_stars: stars, p_comment: comment }); rating = { stars, comment }; detailsChanged();toast(_t('شكراً على تقييمك')); if (stars >= 4) confetti(60); }
    catch (e) { toast(errMsg(e), true); }
    busy = false;
  }
  // Pendant l'impression : demande d'arrêt (l'imprimeur reçoit une alerte et confirme l'arrêt).
  let showStop=false,stopText='';
  async function requestStop(){
    if(busy||stopText.trim().length<3)return;busy=true;const job=beginFusion('confirm',null,o.status==='printing'?_t('طلب إيقاف الطباعة'):_t('طلب إلغاء الطلبية'));
    try{await rpc('dtf_client_request_stop',{p_order:o.id,p_reason:stopText.trim()});job.finish();toast(_t('وصل طلبك إلى الورشة'));showStop=false;stopText='';o={...o,stop_requested_at:new Date().toISOString()};detailsChanged();}
    catch(e){job.fail();toast(errMsg(e),true);}
    busy=false;
  }
  async function sendReport() {
    busy = true;
    try { await rpc('dtf_report_issue', { p_order: o.id, p_description: report }); toast(_t('وصل بلاغك إلى الورشة')); showReport = false; report = ''; }
    catch (e) { toast(errMsg(e), true); }
    busy = false;
  }
  const FLOW = ['new', 'in_design', 'ready_to_print', 'printing', 'printed', 'delivered'];
  const SHIPT = { created: _t('سُجّل الطرد عند شركة التوصيل'), pending: _t('جاهز للإرسال'), picked: _t('استلمته شركة التوصيل'), transit: _t('في الطريق إليك'), hub: _t('وصل إلى مكتب ولايتك'), out: _t('خرج للتوصيل — ترقّب الاتصال'), attempt: _t('لم نتمكن من الوصول إليك — أجب على الهاتف'), hold: _t('معلّق مؤقتاً'), delivered: _t('سُلّم'), returned: _t('أُرجع إلى الورشة'), cancelled: _t('أُلغي') };
  const SHIPC = { delivered: 'green', out: 'accent', attempt: 'red', returned: 'red' };
  const TXT = { new: _t('استُلمت الطلبية'), in_design: _t('في التصميم'), ready_to_print: _t('تنتظر الطباعة'), printing: _t('تُطبع الآن'), printed: _t('انتهت الطباعة'), delivered: _t('سُلّمت') };
  $: reached = s => ev.some(e => e.to_status === s || (s === 'printed' && ['ready_pickup', 'shipped'].includes(e.to_status))) || (s === 'new');
</script>

{#if !o}{#if err}<div class="card empty">{err}</div>{:else}<div class="spinner"></div>{/if}
{:else}
  <div class="tracking-header card"><div class="row between wrap"><div><span class="accent tiny">{_t`متابعة الطلبية`}</span><h1>MD{num(o.code)}</h1></div><Chip status={o.status} pending={o.needs_confirmation}/></div><div class="row between wrap"><span class="muted small">{o.needs_confirmation?_t('بانتظار تأكيد الورشة'):_t('الحالة الحالية للطلبية')}</span><b>{STATUS[o.status]?.[0]||o.status}</b></div><div class="row between"><span class="muted">{_t`المبلغ المتبقي`}</span><b class="accent">{da(due)}</b></div></div>
  {#if o.status==='new'}{#key o.id}<OrderRecovery order={o} onAvailable={v=>recovering=v} onDone={recovered}/>{/key}{/if}
  {#if group}<div class="card accent"><h2>{_t`مجموعة ${group.code}`}</h2><p>{group.state==='draft'?_t('مسودة غير مؤكدة'):group.state==='delivered'?_t('تم الاستلام'):group.state==='cancelled'?_t('ملغاة'):group.ready?_t('كل الخدمات جاهزة للاستلام من الكونتوار'):_t('قيد الإنجاز — انتظر اكتمال كل الخدمات')}</p>{#each group.orders as l}<a class="row between" href={'#/order/'+l.id}><b>{l.service_name||l.service} · MD{l.code}</b><Chip status={l.status}/></a>{/each}{#if group.reward_status==='reserved'}<p class="muted">{_t`🎁 خصم تقديري ${da(group.reward_estimate)} · سيُثبّت عند جاهزية كل الخدمات.`}</p>{:else if +group.reward_discount_amount>0}<p class="green">{_t`🎁 خصم المجموعة النهائي: − ${da(group.reward_discount_amount)}`}</p>{/if}<p>{_t`المجموع: ${da(group.total)} · الباقي: ${da(group.remaining)}`}</p>{#if group.ready}<p>{_t`قدّم رقم المجموعة ${group.code} للكونتوار.`}</p>{#if groupQr}<img src={groupQr} alt={'QR '+group.code} width="180" height="180" style="background:#fff;padding:6px;border-radius:8px">{/if}{/if}{#if group.state==='draft'}<button class="btn quiet" on:click={cancelGroup}>{_t`إلغاء المسودة`}</button>{/if}{#if groupError}<p class="red">{groupError}</p>{/if}</div>{/if}
  <div class="grid two">
    <div class="col tracking-first">
      <div class="card accent">
        <div class="muted small">{_t`المبلغ الإجمالي`}</div><div class="total">{da(+o.print_amount + +o.delivery_fee)}</div>
        {#if insights?.order_type==='products'}<div class="kv"><span>{_t`عدد القطع`}</span><b>{insights.items.reduce((s,i)=>s+i.quantity,0)}</b></div>{:else}<div class="kv"><span>{o.final_length_cm ? _t('الأمتار النهائية') : _t('الأمتار التقديرية')}</span><b>{m(o.billed_meters)}</b></div>{/if}
        <div class="kv"><span>{_t`الخدمة`}</span><b>{($services.find(v => v.id === (o.service_id || 'dtf')) || { name: 'DTF' }).name}</b></div>
        {#if +o.reward_discount_amount>0}<div class="kv"><span>{_t`سعر الطباعة قبل الخصم`}</span><b>{da(o.reward_gross_amount)}</b></div><div class="kv"><span>{_t`🎁 خصم المكافأة`}</span><b class="green">− {da(o.reward_discount_amount)}</b></div>{/if}
        <div class="kv"><span>{_t`الطباعة`}</span><b>{da(o.print_amount)}</b></div>
        {#if o.delivery_mode !== 'pickup' && !+o.delivery_fee && +($settings?.free_ship_min || 0) > 0 && +(o.reward_gross_amount??o.print_amount) > +$settings.free_ship_min}<div class="kv"><span>{_t`التوصيل`}</span><b class="green">{_t`مجاني`}</b></div>
        {:else if o.delivery_mode !== 'pickup' && !+o.delivery_fee && o.ship_fee != null}<div class="kv"><span>{_t`التوصيل (يُدفع للموزّع)`}</span><b>{da(o.ship_fee)}</b></div>
        {:else}<div class="kv"><span>{_t`التوصيل`}</span><b>{o.delivery_mode === 'pickup' ? _t('مجاني') : +o.delivery_fee ? da(o.delivery_fee) : _t('يُحدَّد لاحقاً')}</b></div>{/if}
        {#if +o.amount_paid}<div class="kv"><span>{_t`المدفوع`}</span><b class="green">{da(o.amount_paid)}</b></div>{/if}
        {#if o.status === 'rejected' && o.reject_reason}<div class="notice bad small" style="margin-top:8px">{_t`سبب الرفض: ${o.reject_reason}`}</div>{/if}{#if o.opt_label}<div class="small" style="margin-top:8px">{_t`الخيارات:`} <b>{o.opt_label}</b></div>{/if}{#if o.opt_cut && !o.cut_done_at && ['printing','printed'].includes(o.status)}<div class="notice small" style="margin-top:8px">✂️ {o.status === 'printed' ? _t('طلبيتك في مرحلة القصّ — ستصبح جاهزة بعد الانتهاء') : _t('بعد الطباعة ستُقصّ طلبيتك')}</div>{:else if o.opt_cut && o.cut_done_at && !['rejected','cancelled'].includes(o.status)}<div class="green small" style="margin-top:8px">{_t`✓ تمّ القصّ`}</div>{/if}{#if o.status === 'cancelled'}<div class="notice bad small" style="margin-top:8px">{_t`أُلغيت الطلبية${o.cancel_reason || o.reject_reason ? ': ' + (o.cancel_reason || o.reject_reason) : ''}`}{#if +o.cancel_fee > 0}<div>{_t`طُبع ${m(o.cancel_meters)} قبل الإلغاء — المبلغ المستحق:`} <b>{da(Math.max(0, +o.cancel_fee - +(o.amount_paid || 0)))}</b></div>{/if}</div>{/if}
      </div>
      {#if o.status==='printing'}<div class="card live-focus"><h3>{_t`متابعة الطباعة مباشرة`}</h3>{#if insights?.live&&insights.live.progress!=null&&Number.isFinite(+insights.live.progress)}<h2>{(+insights.live.progress).toFixed(1)}%</h2><progress style="width:100%;accent-color:var(--accent)" value={+insights.live.progress} max="100"></progress><div class="grid g3"><div>{_t`المطبوع`}<br><b>{insights.live.printed_m==null?'—':m(insights.live.printed_m)}</b></div><div>{_t`طول الملف`}<br><b>{insights.live.planned_m==null?'—':m(insights.live.planned_m)}</b></div><div>{_t`المتبقي`}<br><b>{insights.live.remaining_m==null?'—':m(insights.live.remaining_m)}</b></div></div><p class="muted tiny">{_t`الملف الجاري فقط · ${dt(insights.live.read_at)}`}</p>{:else}<p class="muted">{_t`لا تتوفر قراءة مباشرة موثوقة حالياً.`}</p>{/if}</div>{/if}
      {#if insights?.items?.length}<div class="card"><h3>{_t`المنتجات`}</h3>{#each insights.items as i}<div class="kv"><span>{i.product_name} · {i.variant_name}</span><b>{_t`${i.quantity} قطعة`}</b></div>{/each}{#if insights.press_total>0}<p>{_t`الضغط: ${insights.press_done} / ${insights.press_total} قطعة`}</p>{/if}{#if insights.promised_at}<p>{_t`الموعد: ${dt(insights.promised_at)}`}</p>{/if}</div>{/if}
      {#if insights?.payments?.length}<div class="card"><h3>{_t`سجل الدفعات`}</h3>{#each insights.payments as p}<div class="kv"><span>#{p.id} · {dt(p.created_at)}</span><b>{da(p.amount)}</b></div>{/each}</div>{/if}
      {#if insightError}<p class="muted tiny">{_t`تعذر تحديث تفاصيل الإنتاج والدفعات.`}</p>{/if}
      {#if o.tracking_number}
        <div class="card"><div class="section-title">{_t`التوصيل — ${o.carrier || ''}`}</div>
          <div class="kv"><span>{_t`رقم التتبّع`}</span><b class="ltr">{o.tracking_number}</b></div>
          {#if o.ship_status}<div class="kv"><span>{_t`الحالة`}</span><b class={SHIPC[o.ship_status] || ''}>{SHIPT[o.ship_status] || o.ship_status_raw || '—'}</b></div>{/if}
          {#if o.ship_cod != null}<div class="kv"><span>{_t`تدفع للموزّع`}</span><b>{da(o.ship_cod)}</b></div>{/if}
          {#if o.ship_events?.length}<div class="col" style="gap:4px;margin-top:8px">{#each [...o.ship_events].reverse().slice(0, 6) as e}<div class="tiny"><span class="faint ltr">{e.d}</span> · {e.s}</div>{/each}</div>{/if}
        </div>
      {/if}
      {#if o.status === 'shipped' && o.carrier === 'livreur'}
        <div class="card accent pickup">
          <div class="section-title">{o.courier_state === 'arrived' ? _t('الموزّع أمام بابك') : _t('طلبيتك مع موزّع الورشة')}</div>
          <p class="small muted">{o.courier_state === 'arrived' ? _t('موزّع الورشة وصل لتسليم طلبيتك.') : _t('ستُسلَّم اليوم. سيتصل بك الموزّع عند الوصول.')}</p>
          {#if due > 0}<div class="kv"><span>{_t`المبلغ عند الاستلام`}</span><b>{da(due)}</b></div>{/if}
        </div>
      {/if}
      {#if pickupReady}
        <div class="card accent pickup">
          <div class="section-title">{viaCourier ? _t('رمز التسليم') : _t('رمز الاستلام من الورشة')}</div>
          <p class="small muted">{viaCourier ? _t('أظهر هذا الكود للموزّع عند استلام طلبيتك.') : _t('أظهر هذا الكود في الورشة لاستلام طلبيتك.')}</p>
          {#if qr}<img class="qr" src={qr} alt="QR" />{/if}
          <div class="pcode ltr">{showCode(o.pickup_code)}</div>
          <div class="kv"><span>{_t`المبلغ المتبقي`}</span><b>{da(due)}</b></div>
        </div>
      {/if}
      {#if !['rejected', 'cancelled'].includes(o.status)}
        <div class="card timeline-focus"><div class="section-title">{_t`مراحل الطلبية`}</div>
          <div class="tl">{#each FLOW as s}{@const e = ev.find(x => x.to_status === s || (s === 'printed' && ['ready_pickup', 'shipped'].includes(x.to_status)))}
            <div class:on={reached(s)}><b>{s === 'printed' && o.status === 'ready_pickup' ? _t('جاهزة للاستلام من الورشة') : s === 'printed' && ['shipped'].includes(o.status) ? _t('عند شركة التوصيل') : TXT[s]}</b>{#if e}<span class="faint tiny"> {dt(e.created_at)}</span>{/if}</div>{/each}</div>
          {#if o.tracking_number}<div class="small" style="margin-top:8px">{_t`${o.carrier} · رقم التتبّع`} <b class="ltr">{o.tracking_number}</b></div>{/if}
        </div>
      {/if}
      {#if o.status === 'delivered'}
        <div class="card" class:accent={!rating}>
          <div class="section-title">{rating ? _t('تقييمك') : _t('كيف كانت طلبيتك؟')}</div>
          <div class="stars">{#each [1, 2, 3, 4, 5] as k}<button class:on={k <= stars} aria-label="{k}" on:click={() => { stars = k; rating = null; }}>★</button>{/each}</div>
          {#if !rating}<textarea rows="2" bind:value={comment} placeholder={_t`ملاحظة (اختياري)`} style="margin-top:8px"></textarea>
            <button class="btn block" style="margin-top:8px" disabled={!stars || busy} on:click={rate}>{_t`إرسال التقييم`}</button>
          {:else if comment}<p class="muted small">{comment}</p>{/if}
        </div>
      {/if}
    </div>
    <div class="col">
      <div class="card"><div class="section-title">{_t`الصور (${num(imgs.length)})`}</div>
        <div class="imgs">{#each imgs as im}<div class="im">{#if urls[im.thumb_path || im.storage_path]}<img class="thumb" src={urls[im.thumb_path || im.storage_path]} alt="" loading="lazy" />{:else}<div class="thumb" style="display:grid;place-items:center;font-weight:800">{(im.file_name || '').split('.').pop().toUpperCase()}</div>{/if}<div class="tiny">{size(im.width_cm, im.height_cm)}</div><div class="accent tiny num">× {im.quantity}</div></div>{/each}</div>
      </div>
      <div class="card"><div class="section-title">{_t`الاستلام`}</div><b>{MODE[o.delivery_mode]}</b>
        {#if o.delivery_mode !== 'pickup'}<div class="muted small">{o.ship_name} · <span class="ltr">{o.ship_phone}</span> · {o.ship_wilaya} / {o.ship_commune} {o.ship_address || ''}</div>{/if}
        {#if o.client_note}<div class="notice small" style="margin-top:8px">{_t`ملاحظتك: ${o.client_note}`}</div>{/if}
      </div>
      {#if !recovering}<a class="btn lg block" href="#/new/{o.id}"><Icon name="orders" size={18} />{_t`أعِد نفس الطلبية`}</a>{/if}
      <a class="btn quiet block" href="#/chat" on:click={() => sessionStorage.setItem('chatOrder', o.id)}><Icon name="chat" size={18} />{_t`مراسلة الورشة عن هذه الطلبية`}</a>
      {#if ['in_design', 'ready_to_print', 'printing'].includes(o.status)}
        {#if o.stop_requested_at}<div class="notice bad small">{_t`⛔ ${o.status === 'printing' ? _t('طلبت إيقاف الطباعة — الورشة توقفها الآن') : _t('طلبت إلغاء الطلبية — الورشة تتعامل معه الآن')} وستصلك النتيجة.`}</div>
        {:else if showStop}<div class="card"><label for="st">{o.status === 'printing' ? _t('ما المشكل؟ ستُوقف الطباعة وتُلغى الطلبية') : _t('لماذا تريد الإلغاء؟ تُلغى الطلبية قبل طباعتها')}</label><textarea id="st" rows="3" bind:value={stopText}></textarea>
          <p class="faint tiny">{_t`إن كان المشكل منك يُحسب عليك ما طُبع فقط؛ إن كان من الورشة فلا تدفع شيئاً.`}</p>
          <div class="row" style="margin-top:8px"><button class="btn danger grow" disabled={busy || stopText.trim().length < 3} on:click={requestStop}>⛔ {o.status === 'printing' ? _t('أوقفوا الطباعة') : _t('ألغوا الطلبية')}</button><button class="btn quiet" on:click={() => (showStop = false)}>{_t`رجوع`}</button></div></div>
        {:else}<button class="btn quiet block" on:click={() => (showStop = true)}><Icon name="alert" size={18} />{o.status === 'printing' ? _t('مشكل في الطباعة؟ اطلب إيقافها') : _t('مشكل؟ اطلب إلغاء الطلبية')}</button>{/if}
      {/if}
      {#if ['printed', 'ready_pickup', 'shipped', 'delivered'].includes(o.status)}
        {#if showReport}<div class="card"><label for="rp">{_t`صف المشكل`}</label><textarea id="rp" rows="3" bind:value={report}></textarea>
          <div class="row" style="margin-top:8px"><button class="btn danger grow" disabled={busy || !report.trim()} on:click={sendReport}>{_t`إرسال البلاغ`}</button><button class="btn quiet" on:click={() => (showReport = false)}>{_t`إلغاء`}</button></div></div>
        {:else}<button class="btn quiet block" on:click={() => (showReport = true)}><Icon name="alert" size={18} />{_t`التبليغ عن مشكل في الطباعة`}</button>{/if}
      {/if}
    </div>
  </div>
{/if}
<style>
   .tracking-header{display:grid;gap:9px;margin-bottom:14px;background:linear-gradient(130deg,#1e3e2a,#101c15);border-color:var(--accent-line)}.tracking-header h1{margin:3px 0;font-size:27px}.two { grid-template-columns: 1fr 1fr; } @media (max-width: 800px) { .two { grid-template-columns: 1fr; } }
  .total { font-size: 28px; font-weight: 700; color: var(--accent2); margin-bottom: 6px; }
  .kv { display: flex; justify-content: space-between; padding: 6px 0; font-size: 14px; } .kv span { color: var(--muted); }
  .tl { border-inline-start: 2px solid var(--line2); padding-inline-start: 16px; margin-inline-start: 4px; }
  .tl > div { position: relative; padding: 6px 0; color: var(--faint); }
  .tl > div::before { content: ''; position: absolute; inset-inline-start: -23px; top: 12px; width: 12px; height: 12px; border-radius: 50%; background: var(--card3); border: 2px solid var(--bg); }
  .tl > div.on { color: var(--text); } .tl > div.on::before { background: var(--accent); box-shadow: 0 0 0 4px var(--accent-soft); }
  .stars button { font-size: 34px; color: var(--card3); padding: 0 2px; transition: transform .3s cubic-bezier(.34,1.56,.64,1), color .2s; }
  .stars button:active { transform: scale(.8); } .stars button.on { transform: scale(1.12); } .stars button.on { color: var(--amber); }
  .imgs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
  .im { text-align: center; } .im img { width: 100%; height: 96px; }
  .pickup { text-align: center; }
  .pickup .qr { width: 220px; height: 220px; margin: 10px auto; display: block; background: #fff; border-radius: 12px; padding: 8px; image-rendering: pixelated; }
  .pickup .pcode { font-size: 26px; font-weight: 800; letter-spacing: 3px; }
.tracking-first .live-focus{order:-3;border-color:var(--accent-line)}.tracking-first .timeline-focus{order:-2}.tracking-header{padding:18px}.tl>div{padding:10px 0}.tl>div::before{top:16px}
</style>
