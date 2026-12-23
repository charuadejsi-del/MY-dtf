<script>
  let lenFix = '';
  async function fixLen() {
    const v = parseFloat(String(lenFix).replace(',', '.'));
    if (!(v > 0)) { toast('أدخل المتراج بالمتر (مثال 3.75)', true); return; }
    if (!await liquidConfirm('تعديل متراج MD' + o.code + ' إلى ' + v + ' م؟ يُعاد حساب المبلغ بنفس سعر المتر ويُبلَّغ الزبون.')) return;
    busy = true;
    try { const r = await rpc('dtf_printer_set_length', { p_order: o.id, p_length_cm: Math.round(v * 1000) / 10 }); toast('المتراج الجديد ' + r.billed_meters + ' م · ' + r.print_amount + ' دج'); lenFix = ''; await load(); liveTick.update(n => n + 1); }
    catch (e) { toast(errMsg(e), true); }
    busy = false;
  }

  import {purgeCancelledR2} from '../lib/r2Cancelled.js';
  import {liquidConfirm} from '../lib/liquidAsk.js';
  import {beginFusion} from '../lib/liquidFusion.js';
  import ConfirmationPanel from '../components/ConfirmationPanel.svelte';
  import { sb, q, rpc, signedUrls, errMsg, invokeDhd } from '../lib/sb.js';
  import {printCarrierLabel,isYalidine,openYalidineChrome} from '../lib/yalidinePrint.js';
  import PrinterSlips from '../components/PrinterSlips.svelte';
  import { autoSlipPrint } from '../lib/print.js';
  import ShipForm from './ShipForm.svelte';
  import { me, staff, staffName, settings, ordersTick, liveTick, toast, closeSheet, openModal, machineSvc, machineSvcs, machineCan, svcName } from '../lib/store.js';
  import { da, m, cm, size, num, dt, MODE, STATUS } from '../lib/fmt.js';
  import Chip from '../components/Chip.svelte';
  import FilmCanvas from '../components/FilmCanvas.svelte';
  import Icon from '../components/Icon.svelte';
  import { nest } from '../lib/nest.js';
  import { board, loadBoard, myMachine } from '../lib/store.js';
  import { readyFileUrl, extOf, printName, printPrefix } from '../lib/files.js';
  import {transferR2} from '../lib/relay.js';
  import DesignWorkflow from '../components/DesignWorkflow.svelte';
  import CancelOrder from '../components/CancelOrder.svelte';
  import OrderOptions from '../components/OrderOptions.svelte';
  let workflow=null,workflowError='';

  export let id;
  export let work = false; // vue designer/imprimeur : pas de prix
  let rating = null, spEdit = null, customDesigns = [];
  async function saveSpecial() {
    try { await rpc('dtf_set_client_price', { p_client: o.client_id, p_price: spEdit === '' ? null : +String(spEdit).replace(',', '.') }); toast(spEdit === '' ? 'أُلغي السعر الخاص' : 'حُفظ السعر الخاص لهذا الزبون'); }
    catch (e) { toast(errMsg(e), true); }
  }
  let o = null, imgs = [], thumbs = {}, full = {}, ev = [], issues = [], busy = false, err = '';
  let queueMachine = null, queuePriority = 0, queueInit = null;
  let designerSel = '', finalLen = '', carrier = '', tracking = '', paid = '', reason = '', machineSel = '', load2 = {}, why = '';
  const RETURN = ['الدقة ضعيفة للطباعة', 'المقاس غير صحيح', 'الخلفية غير شفافة', 'الملف تالف أو لا يُفتح'];
  const REJECT = ['الصور غير واضحة أو بدقّة ضعيفة', 'المقاسات غير مناسبة للطباعة', 'الصورة تحتاج خلفية شفافة', 'محتوى غير مسموح بطباعته'];

  $: role = $me?.role;
  $: mgr = role === 'admin' || role === 'manager';
  $: designers = $staff.filter(s => s.role === 'designer' && s.active);
  // Livreurs de l'atelier : seulement livraison à domicile dans les wilayas choisies (réglages).
  $: couriers = $staff.filter(s => s.role === 'courier' && s.active);
  $: ownZone = o && o.delivery_mode === 'home' && ($settings?.courier_wilayas || [9, 16]).includes(+o.ship_wilaya_code);
  $: freeShip = o && +($settings?.free_ship_min || 0) > 0 && +o.print_amount > +$settings.free_ship_min;
  let courierSel = '';
  async function assignCourier(id) {
    busy = true;
    try { await rpc('dtf_courier_assign', { p_order: o.id, p_courier: id || null }); toast(id ? 'أُسندت الطلبية للموزّع' : 'سُحبت الطلبية من الموزّع'); courierSel = ''; liveTick.update(n => n + 1); }
    catch (e) { toast(errMsg(e), true); }
    busy = false;
  }

  async function load() {
    try {
      if (mgr) {
        o = await q(sb.from('dtf_orders').select('*,client:dtf_profiles!dtf_orders_client_id_fkey(full_name,phone,special_price)').eq('id', id).maybeSingle());
        if (!o) { toast('هذه الطلبية لم تعد موجودة', true); closeSheet(); return; }
        o={...o,...await rpc('dtf_confirmation_info',{p_order:id})};
      } else {
        o = (await rpc('dtf_work_orders_confirmation')).find(x => x.id === id) || null;
        if (!o) { err = 'لم تعد هذه الطلبية في قائمتك'; return; }
      }
      [imgs, ev] = await Promise.all([
        q(sb.from('dtf_order_images').select('*').eq('order_id', id)),
        q(sb.from('dtf_order_events').select('*').eq('order_id', id).order('created_at')),
      ]);
      if (mgr) {
        [issues, rating] = await Promise.all([
          q(sb.from('dtf_issues').select('*').eq('order_id', id).order('created_at')),
          q(sb.from('dtf_ratings').select('*').eq('order_id', id).maybeSingle()).catch(() => null),
        ]);
        if (spEdit === null) spEdit = o.client?.special_price != null ? String(+o.client.special_price) : '';
      }
      customDesigns=await rpc('dtf_order_custom_designs',{p_order:id}).catch(()=>[]);
      if(['admin','manager','designer','printer'].includes(role)){try{workflow=await rpc('dtf_design_workflow',{p_order:id});workflowError='';}catch(e){workflow=null;workflowError=errMsg(e);}}
      thumbs = await signedUrls(imgs.map(i => i.thumb_path || (i.storage === 'r2' ? null : i.storage_path)));
      full = await signedUrls(imgs.map(i => (i.storage === 'r2' ? null : i.storage_path)));
      if (!finalLen) finalLen = String(+(o.final_length_cm || o.estimated_length_cm));
      if (mgr && o.status === 'new') {
        const [busyD, att] = await Promise.all([
          q(sb.from('dtf_orders').select('designer_id').eq('status', 'in_design')),
          q(sb.from('dtf_attendance').select('user_id').is('clock_out', null)),
        ]);
        load2 = Object.fromEntries(designers.map(d => [d.id, { n: busyD.filter(x => x.designer_id === d.id).length, here: att.some(a => a.user_id === d.id) }]));
        const best = [...designers].sort((a, b) => (load2[b.id].here - load2[a.id].here) || (load2[a.id].n - load2[b.id].n))[0];
        if (!designerSel) designerSel = best?.id || '';
      }
      if (['ready_to_print', 'printing'].includes(o.status) && !$board) loadBoard();
      if(o.status==='ready_to_print' && mgr && queueInit!==o.id){queueMachine=o.machine_id||null;queuePriority=+(o.industrial_priority||0);queueInit=o.id;}
      if (!designerSel) designerSel = o.designer_id || designers[0]?.id || '';
      if (!paid && o.print_amount != null) paid = String(+o.print_amount + +o.delivery_fee);
    } catch (e) { err = errMsg(e); }
  }
  $: id, $ordersTick, load();

  // Machines du service de la commande seulement (UV DTF → machine UV…).
  $: machinesAll = ($board || []).filter(x => x.active && !['down', 'maintenance'].includes(x.status) && (mgr || !o?.machine_id || x.id===o.machine_id));
  $: machinesSvc = machinesAll.filter(x => machineCan($machineSvcs, x.id, o?.service_id));
  $: machines = machinesSvc.filter(x=>!o?.machine_id||x.id===o.machine_id);
  $: if (!machines.length) machineSel='';
  $: if (machines.length && !machines.find(x => x.id === machineSel)) machineSel = machines.find(x => x.id === $myMachine)?.id || machines[0].id;
  $: imgMeta = Object.fromEntries(imgs.map((im, k) => [im.id, { url: thumbs[im.thumb_path || im.storage_path], index: k }]));
  $: film = imgs.length && $settings ? nest(imgs, +$settings.film_width_cm || 58, +$settings.gap_cm || 0.3, $settings.allow_rotation !== false) : null;
  $: suggested = designers.length ? [...designers].sort((a, b) => ((load2[b.id]?.here || 0) - (load2[a.id]?.here || 0)) || ((load2[a.id]?.n || 0) - (load2[b.id]?.n || 0)))[0]?.id : null;
  $: preview = (() => {
    const s = $settings; const L = +String(finalLen).replace(',', '.');
    if (!s || !(L > 0)) return null;
    const step = +s.meter_rounding_step; const mm = L / 100;
    const billed = step > 0 ? Math.ceil(mm / step - 1e-9) * step : mm;
    return { billed, price: Math.max(billed * s.price_per_meter, s.min_order_amount) };
  })();

  async function act(kind) {
    if(kind==='physicalFinish'&&!await liquidConfirm('هل تأكدت أن كل ملفات هذه الطلبية مطبوعة فعلياً؟ سيتم إنهاء الطلبية رغم فرق قراءة الماكينة، دون تعديل الأمتار أو خصم المخزون مرة أخرى.',{track:false}))return;
    if(kind==='reject'&&reason.trim()&&!await liquidConfirm('رفض الطلبية؟ يصل السبب إلى الزبون.',{danger:true,webOnly:true,track:false}))return;
    busy = true; err = '';
    const job=beginFusion('confirm',null,ACT_LABEL[kind]||'تنفيذ العملية');let failed=false;
    try {
      if (kind === 'assign') {
        if (!designerSel) throw new Error('لا يوجد مصمّم. أضف مصمّماً من صفحة الفريق أولاً.');
        await rpc('dtf_assign_designer', { p_order: id, p_designer: designerSel }); toast('حُوّلت الطلبية إلى المصمّم');
      } else if (kind === 'claim') {
        await rpc('dtf_claim_order', { p_order: id }); toast(role === 'printer' ? 'الطلبية عندك: صمّمها ثم اطبعها' : 'الطلبية عندك الآن');
      } else if (kind === 'release') {
        if (why.trim().length < 3) throw new Error('اكتب سبب التخلي عن الطلبية');
        await rpc('dtf_release_order', { p_order: id, p_reason: why.trim() }); toast('رجعت الطلبية إلى القائمة المتاحة');
        why = ''; if (!mgr) { closeSheet(); liveTick.update(n => n + 1); return; }
      } else if (kind === 'return') {
        if (why.trim().length < 3) throw new Error('اكتب سبب عدم صلاحية الملف');
        await rpc('dtf_return_to_design', { p_order: id, p_reason: why.trim() }); toast('أُرسلت الطلبية إلى المصممين');
        why = ''; if (!mgr) { closeSheet(); liveTick.update(n => n + 1); return; }
      } else if (kind === 'reject') {
        if (!reason.trim()) throw new Error('اكتب سبب الرفض ليراه الزبون');
        await rpc('dtf_reject_order', { p_order: id, p_reason: reason.trim() }); toast('رُفضت الطلبية');purgeCancelledR2({force:true});
      } else if (kind === 'design') {
        const L = +String(finalLen).replace(',', '.');
        if (!(L > 0)) throw new Error('أدخل الطول الحقيقي بالسنتيمتر');
        await rpc('dtf_design_done', { p_order: id, p_final_length_cm: L }); toast('التصميم جاهز، أُرسل إلى طابور الطباعة');
        if (!mgr) { closeSheet(); liveTick.update(n => n + 1); return; }
      } else if (kind === 'queue') {
        await rpc('dtf_industrial_queue',{p_order:id,p_machine:queueMachine,p_priority:+queuePriority});toast('حُفظ التوجيه والأولوية');
      } else if (kind === 'start') {
        try { await rpc('dtf_start_printing', { p_order: id, p_machine: machineSel || null }); } catch(e) { if(!String(errMsg(e)).includes('طول الطباعة الفعلي'))throw e;const cm=Number(prompt('أدخل طول الطباعة الفعلي بالسنتيمتر (للمخزون فقط)'));if(!(cm>0))return;await rpc('dtf_start_printing_measured',{p_order:id,p_machine:machineSel,p_length_cm:cm}); } toast('سُجّل بدء الطباعة — الخصم حسب إعداد PrintExp'); loadBoard();
      } else if (kind === 'finish') {
        await rpc('dtf_finish_printing', { p_order: id }); toast('انتهت الطباعة');
      } else if (kind === 'physicalFinish') {
        await rpc('dtf_confirm_physical_print',{p_order:id,p_confirmed:true}); toast('تم تأكيد انتهاء الطباعة يدوياً');
      } else if (kind === 'ship') {
        if (!tracking.trim()) throw new Error('أدخل رقم التتبّع');
        await rpc('dtf_mark_shipped', { p_order: id, p_carrier: carrier.trim() || 'أخرى', p_tracking: tracking.trim() }); toast('سُلّمت إلى شركة التوصيل');
      } else if (kind === 'deliver') {
        await rpc('dtf_mark_delivered', { p_order: id, p_amount_paid: +paid || 0 }); toast('تم التسليم');
      }
      liveTick.update(n => n + 1);
    } catch (e) { failed=true;job.fail();err = errMsg(e).replace(/(المتبقي\s+)(\d+\.\d+)(\s*م)/,(_,p,v,s)=>p+Number(v).toFixed(2)+s); }
    finally { if(!failed)job.finish(); }
    busy = false;
  }
  const ACT_LABEL={assign:'تحويل إلى المصمّم',claim:'أخذ الطلبية',release:'إرجاع الطلبية',return:'إرسال إلى المصممين',reject:'رفض الطلبية',design:'إرسال إلى الطباعة',queue:'حفظ التوجيه',start:'بدء الطباعة',finish:'انتهت الطباعة',physicalFinish:'تأكيد انتهاء الطباعة',ship:'تسليم لشركة التوصيل',deliver:'تسليم الطلبية'};
  async function reprintSlip() {
    busy = true;
    try { await autoSlipPrint(await rpc('dtf_slip_card', { p_order: o.id }), $settings); }
    catch (e) { toast(errMsg(e), true); }
    busy = false;
  }
  let manualShip = false, manualCard=null;
  async function loadManual(){try{manualCard=o?.order_source==='counter'&&o.pickup_code&&mgr?await rpc('dtf_counter_lookup',{p_code:o.pickup_code}):null;}catch(_){manualCard=null;}}
  $: o,mgr,loadManual();
  async function releasePress(){if(!await liquidConfirm('هل انتهت طباعة جميع الملفات؟'))return;try{await rpc('dtf_manual_confirm_print',{p_order:o.id});liveTick.update(n=>n+1);toast('أرسلت إلى الضغط');}catch(e){toast(errMsg(e),true);}}
  const SHIP = { created: ['أُنشئ الطرد', 'blue'], pending: ['جاهز للإرسال', 'blue'], picked: ['استلمته الشركة', 'indigo'], transit: ['في الطريق', 'violet'],
    hub: ['في المركز / المكتب', 'violet'], out: ['خرج للتوصيل', 'amber'], attempt: ['محاولة فاشلة', 'orange'], hold: ['معلّق', 'orange'],
    delivered: ['سُلّم', 'green'], returned: ['مرتجع', 'red'], cancelled: ['ملغى', 'gray'], unknown: ['—', 'gray'] };
  async function label() {
    busy = true;
    try {
      const r = await invokeDhd({ action: 'label', order_id: o.id });
      if(isYalidine(o.carrier))await openYalidineChrome(r);else await printCarrierLabel(r);
    } catch (e) { toast(errMsg(e), true); }
    busy = false;
  }
  async function trackNow() { busy = true; try { const r = await invokeDhd({ action: 'track' }); toast(`حُدّثت الحالة (${r.updated} تغيير)`); liveTick.update(n => n + 1); } catch (e) { toast(errMsg(e), true); } busy = false; }
  async function cancelShip() {
    if (!await liquidConfirm('إلغاء الطرد عند شركة التوصيل؟ '+(o.ship_group?'تعود كل طلبيات هذا الطرد إلى «مطبوعة»':'تعود الطلبية إلى «مطبوعة»')+' ويُحذف رقم التتبّع.',{danger:true})) return;
    busy = true; try { await invokeDhd({ action: 'cancel', order_id: o.id }); toast('أُلغي الطرد'); liveTick.update(n => n + 1); } catch (e) { toast(errMsg(e), true); } busy = false;
  }
  // Fichiers renommés « MD125 … » : PrintExp reconnaît ainsi la commande dès le début de la passe.
  async function fileHref(im, name = printName(o,im,imgs.indexOf(im),imgs.length)) {
    if (im.storage === 'r2') return await readyFileUrl(im.storage_path, name);
    const {data,error}=await sb.storage.from('dtf-images').createSignedUrl(im.storage_path,600,{download:name});if(error)throw error;return data?.signedUrl||null;
  }
  function copyName() { const t = printPrefix(o) + ' ' + (o.client?.full_name || o.client_name || ''); navigator.clipboard?.writeText(t.trim()).then(() => toast('نُسخ: ' + t.trim()), () => toast(t.trim())); }
  let downloading=false,downloadErrors=[],downloadMessage='';
  async function downloadFiles(selected){
    if((role==='designer'||role==='printer')&&o.status==='new'){toast('خذ الطلبية باسمك أولاً قبل تنزيل ملفاتها',true);return;}if(role==='printer'&&workflow?.files?.some(f=>f.kind==='prepared'&&f.state==='published')){toast('نزّل ملف الإنتاج النهائي من قسم ملفات الإنتاج',true);return;}if(downloading)return;downloading=true;downloadErrors=[];downloadMessage='';
    const r=window.mydtfRelay;
    let lastPath='',n=0,opened=0,pending=0;
    const job=beginFusion('download');
    try{
      const desktop=r?.downloadOrder,st=desktop?await r.status():null;
      const context=await rpc('dtf_order_download_context',{p_order:o.id});
      if(!context?.client_name)throw Error('اسم الزبون غير متاح');
      for(const im of selected){
        try{
          const name=printName({...o,client_name:context.client_name},im,imgs.indexOf(im),imgs.length);
          if(im.storage==='r2'){
            if(!desktop||!r.verify)throw Error('تنزيل الملفات الأصلية متاح من برنامج Windows فقط');
            const res=await transferR2(r,im,st);
            if(!res?.ok)throw Error(res?.error||'تعذر تنزيل الملف');
            lastPath=res.path;if(res.cloudPending)pending++;if(res.existing)opened++;else n++;
          }else{
            const href=await fileHref(im,name);if(!href)throw Error('رابط غير متاح');
            if(desktop){
              const res=await desktop(href,name,context.client_name,im.file_size||0);
              if(!res?.ok)throw Error(res?.error||'تعذر تنزيل الملف');
              lastPath=res.path;
            }else{
              const a=document.createElement('a');a.href=href;a.download=name;document.body.appendChild(a);a.click();a.remove();
              await new Promise(resolve=>setTimeout(resolve,400));
            }
            n++;
          }
        }catch(e){downloadErrors=[...downloadErrors,(im.file_name||nameFallback(im))+': '+errMsg(e)];}
      }
      if(n||opened)downloadMessage=(n?(desktop?'تم حفظ ':'أُرسل إلى مدير تنزيلات المتصفح: ')+n+' ملف':'')+(opened?' — فتح '+opened+' ملف محفوظ':'')+(pending?' — الحذف السحابي قيد إعادة المحاولة':'');
      if(downloadErrors.length){job.fail();toast(downloadErrors[0],true);}else if(downloadMessage){if(desktop)job.finish();else job.handoff();toast(downloadMessage);}else job.fail();
      if((n||opened)&&desktop)await load();
    }catch(e){job.fail();downloadErrors=[errMsg(e)];toast(errMsg(e),true);}
    finally{if(lastPath&&r)try{if(!await r.open(lastPath))downloadErrors=[...downloadErrors,'الملف غير متاح على هذا الحاسوب'];}catch(_){}downloading=false;}
  }
  function nameFallback(im){return im.storage_path?.split('/').pop()||'ملف';}
  async function openFile(im){await downloadFiles([im]);}
  async function downloadAll(){await downloadFiles(imgs);}
  $: canDesign = !o?.needs_confirmation && o?.status === 'in_design' && (mgr || ((role === 'designer' || role === 'printer') && o.designer_id === $me.id));
  $: canStart = !o?.needs_confirmation && o?.status === 'ready_to_print' && (mgr || role === 'printer');
  // Commande à concevoir : le designer OU l'imprimeur peut la prendre (l'imprimeur la conçoit puis l'imprime lui-même).
  $: canClaim = !o?.needs_confirmation && o?.status === 'new' && (role === 'designer' || (role === 'printer' && (o.order_kind === 'design' || o.return_reason))) && !o.designer_id;
  $: canFinish = o?.status === 'printing' && (mgr || (role === 'printer' && o.printer_id === $me.id));
  $: actorName = e => e.actor_id && e.actor_id === o?.client_id ? 'الزبون' : staffName(e.actor_id);

 const zones={front:'الأمام',heart:'جهة القلب',back:'الظهر',right_sleeve:'الكم الأيمن',left_sleeve:'الكم الأيسر',neck:'الرقبة',other:'مكان آخر'};
 async function openDesign(path){try{const {data,error:e}=await sb.storage.from('dtf-images').createSignedUrl(path,300);if(e)throw e;window.open(data.signedUrl,'_blank','noopener')}catch(e){toast(errMsg(e),true)}}
</script>

{#if !o}
  {#if err}<p class="red">{err}</p>{:else}<div class="spinner"></div>{/if}
{:else}
  <div class="row between"><h2>طلبية {num(o.code)} <span class="chip c-violet" style="font-size:13px;vertical-align:middle">{svcName(o.service_id)}</span></h2><button class="btn quiet sm" on:click={closeSheet} aria-label="إغلاق">إغلاق</button></div>
  {#if o.trusted}⭐ زبون مميّز{/if}<ConfirmationPanel {o} onDone={load}/>
  <div class="row" style="margin:6px 0 14px"><Chip status={o.status} />{#if o.order_kind === 'ready'}<span class="chip c-violet">ملف جاهز</span>{/if}<span class="faint small">{dt(o.created_at)}</span></div>
  {#if o.order_source==='counter'&&mgr}<div class="card"><h3>طلبية يدوية</h3>{#if o.promised_at}<p>موعد الاستلام: {dt(o.promised_at)}</p>{/if}{#if o.order_type==='products'}<p>الضغط: {o.press_qty_done}/{o.press_qty_total}</p>{#each manualCard?.items||[] as x}<p>{x.product_name} · {x.variant_name} · {x.quantity} · {x.origin==='customer'?'سلعة الزبون':'سلعة الورشة'}</p>{/each}{#if o.status==='printed'&&!o.press_released_at}<button class="btn ok" on:click={releasePress}>كل الملفات مطبوعة — إرسال للضغط</button>{/if}{/if}</div>{/if}
  {#if (mgr||role==='printer')&&['printed','ready_pickup','shipped','delivered'].includes(o.status)&&(o.order_type!=='products'||o.press_released_at)}<PrinterSlips orderId={o.id}/>{/if}
  {#if customDesigns.length}<div class="card"><h3>تصميمات المنتجات — Custom Studio</h3>{#each customDesigns as x}<h4>{x.product_name} · {x.variant_name}</h4>{#each x.designs||[] as d}<div class="card" style="margin:8px 0"><b>{zones[d.zone]||d.zone} · {d.name}</b>{#if d.width_cm&&d.height_cm}<p class="small">{d.width_cm} × {d.height_cm} سم</p>{/if}{#if d.note}<p class="small">{d.note}</p>{/if}<button class="btn quiet sm" on:click={()=>openDesign(d.path)}>فتح التصميم</button></div>{/each}{/each}</div>{/if}
  {#if o.return_reason && ['new', 'in_design'].includes(o.status)}<div class="notice warn small" style="margin-bottom:12px">أرجعه الطابع: {o.return_reason}</div>{/if}

  {#if mgr}
    <div class="card accent">
      <div class="row between"><span class="muted">المجموع</span><span class="total">{da(+o.print_amount + +o.delivery_fee)}</span></div>
      <div class="row between small"><span class="muted">{o.final_length_cm ? 'الأمتار النهائية' : 'الأمتار التقديرية'}</span><b>{m(o.billed_meters)}</b></div>
      <div class="row between small"><span class="muted">الطباعة / التوصيل</span><span>{da(o.print_amount)} / {da(o.delivery_fee)}</span></div>
    </div>
  {:else}
    <div class="card accent"><div class="row between"><span class="muted">الأمتار</span><span class="total">{m(o.billed_meters)}</span></div>
      <div class="faint small">الطول التقديري {cm(o.estimated_length_cm)}</div></div>
  {/if}

  {#if err}<div class="notice bad small" style="margin-top:12px">{err}</div>{/if}
  <OrderOptions {o} {role} meId={$me?.id} onDone={load} />
  <CancelOrder {o} {role} meId={$me?.id} onDone={load} />

  {#if (o.status === 'new' && mgr && !o.needs_confirmation) || canClaim || canDesign || canStart || canFinish || (mgr && ['printed', 'shipped', 'ready_pickup'].includes(o.status))}
    <div class="card" style="margin-top:12px">
      <div class="section-title">الخطوة التالية</div>
      {#if canClaim}
        <p class="small muted">هذه الطلبية في القائمة المتاحة. عندما تأخذها تصبح باسمك ولا يستطيع مصمم آخر أخذها.</p>
        <button class="btn lg block" style="margin-top:10px" disabled={busy} on:click={() => act('claim')}><Icon name="check" size={18} />{role === 'printer' ? 'أنا أصممها وأطبعها' : 'آخذ هذه الطلبية'}</button>
      {:else if o.status === 'new' && mgr && !o.needs_confirmation}
        <div class="notice small">الطلبية في قائمة «الطلبيات المتاحة» عند المصممين، وأول مصمم يأخذها تصبح باسمه.</div>
        <label for="rs">أو رفض الطلبية (السبب يظهر للزبون)</label>
        <div class="row wrap" style="margin-bottom:8px">{#each REJECT as r}<button class="btn quiet sm" on:click={() => (reason = r)}>{r}</button>{/each}</div>
        <div class="row"><input id="rs" bind:value={reason} placeholder="مثال: الصور غير واضحة" /><button class="btn danger" disabled={busy} on:click={() => act('reject')}>رفض</button></div>
      {:else if canDesign}
        <label for="fl">الطول الحقيقي بعد التصميم (بالسنتيمتر)</label>
        <input id="fl" inputmode="decimal" dir="ltr" bind:value={finalLen} />
        {#if preview}<p class="faint small" style="margin-top:6px">= {m(preview.billed)}{#if mgr} · {da(preview.price)} (يصل للزبون إشعار إن تغيّر السعر){/if}</p>{/if}
        {#if imgs.length&&!o.return_reason}<div class="notice small"><b>1 · ملفات الزبون الأصلية</b><div>نزّل الصور إلى Windows ثم جهّزها في Photoshop.</div><button class="btn quiet block" disabled={downloading} on:click={downloadAll}>{downloading?'جاري التنزيل…':'تنزيل جميع ملفات الزبون ('+imgs.length+')'}</button></div>{/if}
        {#if o.order_kind==='design'||o.return_reason||workflow?.active}{#if workflowError}<p class="red small">{workflowError}</p>{:else if workflow}<DesignWorkflow order={o} data={workflow} {role} {canDesign} {finalLen} onDone={load}/>{:else}<p class="small muted">جارٍ تحميل مسار الملفات…</p>{/if}{:else}<button class="btn lg block" style="margin-top:12px" disabled={busy} on:click={() => act('design')}>التصميم جاهز — إرسال إلى الطباعة</button>{/if}
        <details style="margin-top:12px"><summary class="small muted">التخلي عن الطلبية</summary>
          <label for="why1">السبب (يُسجَّل ويصل إلى المسيّر)</label>
          <div class="row"><input id="why1" bind:value={why} placeholder="مثال: لا أملك الخط المطلوب" /><button class="btn danger" disabled={busy} on:click={() => act('release')}>إرجاع</button></div>
        </details>
      {:else if canStart}
        {#if mgr&&o.order_source!=='counter'}
          <div class="card"><label>توجيه الطلبية</label><select bind:value={queueMachine}><option value={null}>طابور مشترك</option>{#each ($board||[]).filter(x=>x.active&&machineCan($machineSvcs,x.id,o.service_id)) as x}<option value={x.id}>{x.name} · {x.operator_name||'غير معيّن'}</option>{/each}</select>
          <label>الأولوية</label><select bind:value={queuePriority}><option value={0}>عادي</option><option value={1}>مهم</option><option value={2}>عاجل</option></select><button class="btn block" disabled={busy} on:click={()=>act('queue')}>حفظ التوجيه</button></div>
        {/if}
        {#if machines.length > 1 && mgr}<label for="msel">الآلة</label>
          <select id="msel" bind:value={machineSel}>{#each machines as x}<option value={x.id}>{x.name} — {x.roll_code ? `رولو ${x.roll_code}: ${(+x.roll_remaining).toFixed(1)} م` : 'بدون رولو'}</option>{/each}</select>{/if}
        {#if workflow}<DesignWorkflow order={o} data={workflow} {role} {canStart} onDone={load}/>{/if}
        {#if workflowError}<p class="red small">{workflowError}</p>{/if}
        <button class="btn lg block" style="margin-top:10px" disabled={busy || !machineSel || !!workflowError || (!workflow || (workflow.active&&!workflow.files.some(f=>f.kind==='prepared'&&f.state==='published'&&f.downloaded&&f.canDownload&&(f.downloadedByMe||mgr))))} on:click={() => act('start')}><Icon name="play" size={18} />تسجيل بدء الطباعة · {+o.billed_meters>0?m(o.billed_meters):'المتر حسب الطباعة الفعلية'}</button>
        {#if !workflow&&!workflowError}<p class="small muted">جارٍ تحميل مسار الملفات…</p>{/if}
      {:else if canFinish}
        {#if workflow?.active}<DesignWorkflow order={o} data={workflow} {role} onDone={load}/>{/if}
        <button class="btn lg block" disabled={busy} on:click={() => act('finish')}>انتهت الطباعة</button>
        {#if o.order_type==='print' && err.includes('الطلبية لم تكتمل')}<button class="btn quiet block" disabled={busy} on:click={()=>act('physicalFinish')}>تأكيد الانتهاء يدوياً — الطباعة مكتملة فعلياً</button>{/if}
      {/if}
      {#if mgr && ['printing', 'printed', 'ready_pickup', 'shipped', 'delivered'].includes(o.status)}

        {#if o.box_state}<div class="faint tiny" style="margin-bottom:8px">صندوق الاستلام: {({ declared: 'صرّح بالدفع — بانتظار التأكيد', credit: 'دَين — بانتظار التأكيد', confirmed: 'مؤكَّد', partial: 'دفع ناقص', unpaid: 'لم يدفع' })[o.box_state]}</div>{/if}
      {/if}
      {#if mgr && o.status === 'printed' && o.carrier === 'livreur' && o.courier_id}
        <div class="notice small" style="margin-bottom:8px">عند الموزّع: <b>{staffName(o.courier_id)}</b> · يحصّل {da(+o.print_amount + +o.delivery_fee - (+o.amount_paid || 0))}{+o.delivery_fee ? ` (منها التوصيل ${da(o.delivery_fee)})` : ' — توصيل مجاني'}</div>
        {#if o.courier_state === 'assigned'}<button class="btn quiet sm" style="margin-bottom:8px" disabled={busy} on:click={() => assignCourier(null)}>سحب من الموزّع</button>{/if}
      {:else if mgr && o.status === 'printed' && ownZone && couriers.length}
        <div class="card" style="margin-bottom:10px;padding:12px">
          <label for="crs">إسناد إلى موزّعيّ ({o.ship_wilaya || ''})</label>
          <div class="row"><select id="crs" class="grow" bind:value={courierSel}><option value="">— اختر الموزّع —</option>{#each couriers as c}<option value={c.id}>{c.full_name}</option>{/each}</select>
            <button class="btn" disabled={busy || !courierSel} on:click={() => assignCourier(courierSel)}>إسناد</button></div>
          <div class="faint tiny" style="margin-top:6px">{freeShip ? 'الطلبية تتجاوز حد التوصيل المجاني — يحصّل الموزّع سعر الطلبية فقط.' : 'يحصّل الموزّع سعر الطلبية + سعر التوصيل لهذه البلدية.'}</div>
        </div>
        <div class="faint small c" style="margin:4px 0 8px">أو</div>
      {/if}
      {#if mgr && o.status === 'printed' && o.delivery_mode !== 'pickup' && o.carrier !== 'livreur'}
        <button class="btn lg block" disabled={busy} on:click={() => openModal(ShipForm, { o })}><Icon name="truck" size={18} />إرسال إلى شركة التوصيل</button>
        <button class="btn quiet sm" style="margin-top:8px" on:click={() => (manualShip = !manualShip)}>شركة أخرى / إدخال رقم التتبّع يدوياً</button>
        {#if manualShip}
          <div class="grid g2 stack"><div><label for="cr">شركة التوصيل</label><input id="cr" bind:value={carrier} /></div>
            <div><label for="tk">رقم التتبّع</label><input id="tk" dir="ltr" bind:value={tracking} /></div></div>
          <button class="btn quiet block" style="margin-top:10px" disabled={busy} on:click={() => act('ship')}>تسليم إلى شركة التوصيل</button>
        {/if}
      {/if}
      {#if mgr && ['printed', 'shipped', 'ready_pickup'].includes(o.status)}
        {#if o.tracking_number && ['Expedia', 'DHD', 'Yalidine'].includes(o.carrier)}
          <p class="faint small" style="margin-top:12px">تتحوّل الطلبية إلى «سُلّمت» تلقائياً عندما تسلّمها شركة التوصيل. استعمل الزر أدناه فقط إذا سلّمتها بنفسك.</p>
        {/if}
        <label for="pd">المبلغ المدفوع</label>
        <input id="pd" inputmode="numeric" dir="ltr" bind:value={paid} />
        <button class="btn block {o.tracking_number ? 'quiet' : ''}" style="margin-top:8px" disabled={busy} on:click={() => act('deliver')}><Icon name="check" size={17} />تم التسليم والدفع</button>
      {/if}
    </div>
  {/if}

  <div class="card" style="margin-top:12px">
    <div class="section-title">{mgr ? 'الزبون والاستلام' : 'الاستلام'}</div>
    {#if mgr}<div class="row between wrap"><b>{o.client?.full_name}</b><a class="ltr" href="tel:{o.client?.phone}">{o.client?.phone}</a></div>
    {:else}<div><b>{o.client_name}</b></div>{/if}
    <div class="kvs">
      <div><span class="faint">الاستلام</span><b>{MODE[o.delivery_mode]}</b></div>
      {#if mgr && o.delivery_mode !== 'pickup'}
        {#if o.ship_name}<div><span class="faint">المستلم</span><b>{o.ship_name}</b></div>{/if}
        {#if o.ship_phone}<div><span class="faint">الهاتف</span><a class="ltr" href="tel:{o.ship_phone}">{o.ship_phone}</a></div>{/if}
        <div><span class="faint">الولاية / البلدية</span><b>{o.ship_wilaya || '—'} / {o.ship_commune || '—'}</b></div>
        {#if o.ship_address}<div><span class="faint">العنوان</span><b>{o.ship_address}</b></div>{/if}
      {/if}
    </div>
    {#if o.client_note}<div class="notice small" style="margin-top:10px">ملاحظة الزبون: {o.client_note}</div>{/if}
    {#if mgr && o.tracking_number}
      <div class="dhd">
        <div class="row between wrap"><span class="row"><Icon name="truck" size={18} /><b>{o.carrier}</b></span>
          {#if o.ship_status}<span class="chip c-{SHIP[o.ship_status]?.[1] || 'gray'}">{SHIP[o.ship_status]?.[0] || o.ship_status}</span>{/if}</div>
        <div class="trkrow"><b class="ltr trk">{o.tracking_number}</b><button class="btn quiet sm" on:click={() => { navigator.clipboard?.writeText(o.tracking_number); toast('نُسخ رقم التتبّع'); }}>نسخ</button></div>
        <div class="kvs">
          {#if o.ship_group}<div><span class="faint">الطرد</span><b class="gold">طرد مشترك مع طلبيات أخرى لنفس الزبون</b></div>{/if}
          {#if o.ship_credit}<div><span class="faint">الدفع</span><b class="red">سماح بالدين — يدفع التوصيل فقط</b></div>{/if}
          {#if o.ship_cod != null}<div><span class="faint">يُحصَّل من الزبون</span><b class="gold">{da(o.ship_cod)}</b></div>{/if}
          {#if o.ship_status_raw}<div><span class="faint">آخر حالة</span><b>{o.ship_status_raw}</b></div>{/if}
          {#if o.ship_synced_at}<div><span class="faint">آخر تحديث</span><b>{dt(o.ship_synced_at)}</b></div>{/if}
          {#if o.ship_fee != null && o.carrier === 'Yalidine'}<div><span class="faint">سعر التوصيل (يدفعه الزبون للشركة)</span><b>{da(o.ship_fee)}</b></div>{/if}
          {#if o.ship_attempts > 0}<div><span class="faint">محاولات فاشلة</span><b class="red">{o.ship_attempts}{o.ship_reason ? ' — ' + o.ship_reason : ''}</b></div>{/if}
        </div>
        {#if o.ship_phone || o.client?.phone}<a class="btn quiet sm" style="margin-top:8px" href="tel:{o.ship_phone || o.client?.phone}"><Icon name="phone" size={15} />اتصال بالزبون</a>{/if}
        {#if ['Expedia', 'DHD', 'Yalidine'].includes(o.carrier)}
          <div class="acts">
            <button class="btn ghost sm" disabled={busy} on:click={label}><Icon name="file" size={15} />{o.carrier === 'Yalidine' ? 'البوردرو' : 'الملصق'}</button>
            <button class="btn quiet sm" disabled={busy} on:click={trackNow}><Icon name="refresh" size={15} />تحديث</button>
            {#if !o.ship_status || o.ship_status === 'created'}<button class="btn danger sm" disabled={busy} on:click={cancelShip}><Icon name="x" size={15} />إلغاء</button>{/if}
          </div>
          {#if o.ship_events?.length}<div class="evs">{#each [...o.ship_events].reverse().slice(0, 15) as e}<div class="tiny"><span class="faint ltr">{e.d}</span> · {e.s}{e.w ? ' — ' + e.w : ''}{#if e.r}<span class="red"> · {e.r}</span>{/if}</div>{/each}</div>{/if}
        {/if}
      </div>
    {/if}
    {#if (mgr || role === 'printer') && o.order_type!=='products' && !['printing','cancelled','rejected'].includes(o.status) && !o.needs_confirmation}<div class="card"><label>المتراج بعد فحص PrintExp (م)</label><div class="row" style="gap:6px"><input style="width:120px" inputmode="decimal" bind:value={lenFix} placeholder={+o.billed_meters>0?String(+o.billed_meters):'3.75'}/><button class="btn sm" disabled={busy} on:click={fixLen}>📏 تعديل المتراج</button></div><p class="faint tiny">قبل الطباعة أو بعد انتهائها · نفس سعر المتر · يُعاد حساب المبلغ ويُبلَّغ الزبون.</p></div>{/if}
    {#if mgr}
      <label for="spc">سعر خاص لهذا الزبون (دج للمتر) — فارغ = السعر العادي/الجملة</label>
      <div class="row"><input id="spc" dir="ltr" inputmode="decimal" placeholder="—" bind:value={spEdit} /><button class="btn quiet sm" on:click={saveSpecial}>حفظ</button></div>
      <p class="faint tiny" style="margin-top:4px">يُطبَّق على طلبياته القادمة وعند إدخال الطول الحقيقي.</p>
    {/if}
    {#if mgr}<a class="btn quiet sm" style="margin-top:10px" href="#chat" on:click={() => { sessionStorage.setItem('chatWith', o.client_id); closeSheet(); }}>مراسلة الزبون</a>{/if}
  </div>

  {#if film && !film.error && ['new', 'in_design', 'ready_to_print'].includes(o.status)}
    <div class="card" style="margin-top:12px">
      <div class="section-title">ترتيب مقترح على الفيلم<span class="end small muted">{cm(film.length)} · امتلاء <span class="num">{Math.round(film.fill * 100)}%</span></span></div>
      <FilmCanvas result={film} images={imgMeta} height={340} />
      <p class="faint tiny" style="margin-top:6px">عرض {cm(film.width)} · فراغ {cm(+$settings.gap_cm)} · الترتيب النهائي يُضبط في فوتوشوب ويُدخل الطول الحقيقي أعلاه.</p>
    </div>
  {/if}

  <div class="card" style="margin-top:12px">
    <div class="row between"><div class="section-title" style="margin:0">{o.order_kind === 'ready' ? 'الملفات الجاهزة' : 'الصور'} ({num(imgs.length)})</div><div class="row">{#if imgs.length}<button class="btn ghost sm" title="اسم الملف عند الحفظ ليتعرّف عليه PrintExp" on:click={copyName}>نسخ اسم الملف</button><button class="btn ghost sm" disabled={downloading} on:click={downloadAll}>{downloading?'جاري التنزيل…':'تنزيل الكل'}</button>{/if}</div></div>
    {#if downloadMessage}<p class="green" role="status">{downloadMessage}</p>{/if}
    {#each downloadErrors as message}<p class="red" role="alert">{message}</p>{/each}
    <p class="faint tiny" style="margin:4px 0 0">تنزيل يدوي فقط — أول حاسوب يحفظ الملف يحتفظ به. في Windows: MyDTF / التاريخ / اسم الزبون — الكمية ضمن اسم الملف، ويفتح المجلد تلقائياً. الملفات تبدأ بـ <b dir="ltr">{printPrefix(o)}</b> — احتفظ به في PrintExp لربط الطبعات بنفس الطلبية وحساب الإنتاج التراكمي.</p>
    <div class="imgs">
      {#each imgs as im}
        <div class="im">
          <button class="ib" on:click={() => openFile(im)}>{#if thumbs[im.thumb_path || im.storage_path]}<img src={thumbs[im.thumb_path || im.storage_path]} alt="" loading="lazy" decoding="async" />{:else}<span class="ext">{extOf(im.file_name || im.storage_path)}</span>{/if}</button>
          {#if im.file_name}<div class="tiny ell" title={im.file_name}>{im.file_name}</div>{/if}
          <div class="small">{size(im.width_cm, im.height_cm)}</div>
          <div class="gold small">{num('× ' + im.quantity)}</div>
          {#if im.r2_deleted_at||im.relay_state==='done'}
            <button class="tiny linkb" title={im.pc_path} disabled={downloading} on:click={() => window.mydtfRelay?openFile(im):navigator.clipboard?.writeText(im.pc_path||'')}>فتح مكان الملف المحفوظ على الحاسوب{im.pc_host ? ` (${im.pc_host})` : ''}</button>
            <div class="tiny faint ell" dir="ltr" title={im.pc_path}>{im.pc_path}</div>
          {:else}
            <button class="tiny linkb" disabled={downloading} on:click={() => openFile(im)}>تنزيل الأصل{im.file_size ? ` · ${(im.file_size / 1048576).toFixed(1)} ميغا` : ''}</button>
          {/if}
        </div>
      {/each}
    </div>
  </div>

  <div class="card" style="margin-top:12px">
    <div class="section-title">السجلّ</div>
    <div class="tl">{#each ev as e}<div><b>{STATUS[e.to_status]?.[0] || e.to_status}</b> <span class="faint small">{dt(e.created_at)} · {actorName(e)}</span>{#if e.note && e.note !== 'création'}<div class="small amber">{e.note}</div>{/if}</div>{/each}</div>
    {#if mgr}<div class="faint small" style="margin-top:8px">المصمّم: {staffName(o.designer_id)} · الطابع: {staffName(o.printer_id)}</div>{/if}
  </div>

  {#if rating}
    <div class="card" style="margin-top:12px;{rating.stars <= 2 ? 'border-color:var(--red)' : ''}">
      <div class="section-title">تقييم الزبون</div>
      <div class="stars">{#each [1, 2, 3, 4, 5] as k}<span class:on={k <= rating.stars}>★</span>{/each}</div>
      {#if rating.comment}<p class="small" style="margin-top:6px">{rating.comment}</p>{/if}
    </div>
  {/if}
  {#if issues.length}
    <div class="card" style="margin-top:12px;border-color:var(--red)">
      <div class="section-title">مشاكل أبلغ عنها الزبون</div>
      {#each issues as i}<div class="small" style="padding:4px 0">{i.description} <span class="faint">{dt(i.created_at)}</span></div>{/each}
    </div>
  {/if}
{/if}

<style>
  .kvs { display: flex; flex-direction: column; gap: 6px; margin-top: 10px; font-size: 13.5px; }
  .kvs > div { display: flex; justify-content: space-between; gap: 12px; align-items: baseline; }
  .kvs > div > :last-child { text-align: left; overflow-wrap: anywhere; min-width: 0; }
  .kvs > div > span:first-child { flex-shrink: 0; }
  .trkrow { display: flex; align-items: center; gap: 8px; margin-top: 10px; padding: 8px 10px; border-radius: 10px; background: var(--bg2); border: 1px dashed var(--line2); }
  .trk { flex: 1; min-width: 0; font-size: 15px; letter-spacing: .5px; overflow-wrap: anywhere; }
  .acts { display: grid; grid-template-columns: repeat(auto-fit, minmax(90px, 1fr)); gap: 8px; margin-top: 12px; }
  .dhd { margin-top: 10px; padding: 12px; border-radius: 12px; background: var(--card2); border: 1px solid var(--line2); }
  .evs { margin-top: 10px; display: flex; flex-direction: column; gap: 4px; border-top: 1px solid var(--line); padding-top: 8px; }
  .total { font-size: 22px; font-weight: 700; color: var(--gold); }
  .stars span { font-size: 24px; color: var(--card3); } .stars span.on { color: var(--amber); }
  .dz { display: flex; flex-direction: column; gap: 6px; }
  .dsel { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 12px; background: var(--bg2); border: 1px solid var(--line); text-align: right; }
  .dsel.on { border-color: var(--accent); background: var(--accent-soft); }
  .imgs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-top: 10px; }
  .im { background: var(--bg2); border: 1px solid var(--line); border-radius: 12px; padding: 6px; text-align: center; }
  .im img { width: 100%; height: 100px; object-fit: contain; border-radius: 8px; background: repeating-conic-gradient(var(--card2) 0 25%, var(--bg2) 0 50%) 50% / 14px 14px; }
  .ib { display: block; width: 100%; padding: 0; background: none; border: 0; }
  .ext { display: grid; place-items: center; height: 100px; border-radius: 8px; background: var(--card3); color: var(--gold); font-weight: 800; font-size: 20px; }
  .ell { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .linkb { background: none; border: 0; color: var(--accent2); text-decoration: underline; cursor: pointer; }
  .tl { border-right: 2px solid var(--line2); padding-right: 14px; margin-right: 4px; }
  .tl > div { position: relative; padding: 5px 0; }
  .tl > div::before { content: ''; position: absolute; right: -20px; top: 12px; width: 10px; height: 10px; border-radius: 50%; background: var(--gold); }
</style>
