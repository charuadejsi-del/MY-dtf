<script>
  import { t as _t, placeName } from '../lib/i18n.js';
  import LiquidConfirm from '../components/LiquidConfirm.svelte';
  import {beginFusion} from '../lib/liquidFusion.js';
  import { countUp, confetti } from '../lib/motion.js';
  import {readRewards,rewardTick} from '../lib/rewardReads.js';
  // Nouvelle commande en 4 étapes : images → film → livraison → confirmation.
  import { onMount } from 'svelte';
  import { sb, q, rpc, errMsg, BUCKET } from '../lib/sb.js';
  import { me, settings, toast, services, orders, myPrices, specialFor, optionColors } from '../lib/store.js';
  import { createOrder, createGroup, loadSections, loadColors } from '../lib/api.js';
  import { nest } from '../lib/nest.js';
  import { quote } from '../lib/pricing.js';
  import { loadShip, findPlace } from '../lib/ship.js';
  import { da, m, cm, num, MODE } from '../lib/fmt.js';
  import FilmCanvas from '../components/FilmCanvas.svelte';
  import Picker from '../components/Picker.svelte';
  import ShopStatus from '../components/ShopStatus.svelte';
  import Icon from '../components/Icon.svelte';
  import { READY_ACCEPT, LOCKED_EXT, extOf, readDims } from '../lib/files.js';
  import {isRaster,RASTER_MAX,validateFile,hasDimensions,safeRatio} from '../lib/fileFormats.js';
  export let param = '';

  let sent = false, basket=[], groupRequest=null, singleRequest=null;
  let rewardWallet=[], rewardCoupon='', rewardsActive=false, groupRewardsReady=false;
  onMount(()=>{let alive=true;const unsub=rewardTick.subscribe(()=>readRewards().then(x=>{if(alive){rewardsActive=x?.enabled===true&&x?.financial_ready===true;groupRewardsReady=x?.group_ready===true;rewardWallet=rewardsActive?(x.coupons||[]):[];}}).catch(()=>{}));return()=>{alive=false;unsub();}});
  function rewardBase(c,lines,serviceId,current){const allowed=c.services||[];return lines.reduce((n,l)=>n+(allowed.includes(l.service)?Number(l.amount):0),0)+(allowed.includes(serviceId)?current:0);}
  $: eligibleRewards=!rewardsActive||(basket.length&&!groupRewardsReady)?[]:rewardWallet.filter(c=>c.status==='available'&&c.opened_at&&(!c.expires_at||Date.parse(c.expires_at)>Date.now())&&rewardBase(c,basket,svc.id,(Q?.amount||0)+cutFee)>0&&rewardBase(c,basket,svc.id,(Q?.amount||0)+cutFee)>=Number(c.minimum_use||0));
  $: chosenReward=eligibleRewards.find(c=>c.id===rewardCoupon);
  $: chosenBase=chosenReward?rewardBase(chosenReward,basket,svc.id,(Q?.amount||0)+cutFee):0;
  $: rewardEstimate=chosenReward?Math.min(chosenBase,Math.round(chosenBase*Number(chosenReward.discount_pct))/100,chosenReward.discount_cap==null?chosenBase:Number(chosenReward.discount_cap)):0;
  $: basketTotal=basket.reduce((sum,l)=>sum+l.amount,0);
  $: totalPrint=(Q?.amount||0)+basketTotal+cutFee;
  function currentLine(){return {service:svc.id,serviceName:svc.name,kind,lengthCm:res.length,amount:Q.amount,images:images.map((it,k)=>({file:it.file,w:items[k].width_cm,h:items[k].height_cm,q:items[k].quantity}))};}
  function addService(){if(!Q||!valid||sending||groupRequest)return;const next=activeSvc.find(v=>v.id!==svc.id&&!basket.some(l=>l.service===v.id));if(!next)return;basket=[...basket,currentLine()];images.forEach(i=>i.url&&URL.revokeObjectURL(i.url));images=[];service=next.id;kind='design';mode='pickup';step=0;}
  function removeSaved(index){if(!groupRequest&&!sending)basket=basket.filter((_,i)=>i!==index);}
  let step = 0, images = [], seq = 0, dz = null, sending = false, progress = '', err = '', upD = 0, upT = 0, upF = 0;
  // design = photos à préparer par un designer ; ready = fichier prêt, envoyé directement à l'imprimeur.
  let kind = 'design';
  // Service choisi (DTF, UV DTF, UV DTF TPU…) : son prix au mètre, ses paliers et son minimum. DTF = réglages + prix spécial.
  let service = 'dtf';
  $: activeSvc = ($services || []).filter(v => v.active);
  $: svc = activeSvc.find(v => v.id === service) || activeSvc[0] || { id: 'dtf', name: 'DTF' };
  $: svcPricing = $settings && (svc.id === 'dtf' ? $settings : { ...$settings, price_per_meter: +svc.price_per_meter, min_order_amount: +svc.min_order_amount, price_tiers: svc.price_tiers || [] });
  let mode = 'pickup', name = '', phone = '', wilaya = null, commune = null, address = '', note = '';
  // Options du service : matière (ترانسبارون / مات / بريون), couleur, découpe.
  let optMat = '', optCol = '', optCut = false, lastSvc = '';
  $: colors = $optionColors;
  const MAT = [['clear', _t('ترانسبارون')], ['matte', _t('مات')], ['gloss', _t('بريون')]];
  const hasOpts = v => !!(v?.has_material || (v?.cut_mode && v.cut_mode !== 'none'));
  $: if (svc.id !== lastSvc) { lastSvc = svc.id; optMat = ''; optCol = ''; optCut = false; }
  $: cutAllowed = svc.cut_mode === 'paid' || (svc.cut_mode === 'free_single' && images.length === 1);
  $: if (optCut && !cutAllowed) optCut = false;
  $: cutFee = optCut && svc.cut_mode === 'paid' ? +svc.cut_fee || 0 : 0;
  $: optsOk = !svc.has_material || (optMat && (optMat === 'clear' || optCol));
  $: optLabel = [MAT.find(m => m[0] === optMat)?.[1], optMat && optMat !== 'clear' ? optCol : '', optCut ? _t('مع القصّ') : ''].filter(Boolean).join(' · ');
  let fileInput, dragging = false;

  // Frais : tarifs de la société de livraison (wilaya.home / wilaya.desk), recalculés aussi côté serveur.
  // Avec Yalidine (dz.courierPays) le prix dépend de la commune et se paie au livreur : il n'entre pas dans le total.
  $: cFee = commune ? (mode === 'stopdesk' ? commune.deskFee : commune.homeFee) : null;
  $: fee = mode === 'pickup' ? 0 : cFee != null ? cFee : wilaya ? (mode === 'stopdesk' ? wilaya.desk : wilaya.home) || null : null;
  $: courier = !!dz?.courierPays && mode !== 'pickup';
  // Livraison gratuite quand la commande dépasse le seuil de l'atelier (réglages).
  $: freeMin = +($settings?.free_ship_min || 0);
  $: freeShip = mode !== 'pickup' && freeMin > 0 && !!Q && Q.amount > freeMin;
  $: addFee = courier || freeShip ? 0 : (fee || 0);
  const modeFee = k => { if (k === 'pickup') return _t('مجاني'); if (!wilaya) return _t('اختر ولايتك لرؤية السعر');
    if (k === 'stopdesk' && dz?.live && !wilaya.hasDesk) return _t('لا يوجد مكتب في ولايتك'); const v = k === 'stopdesk' ? wilaya.desk : wilaya.home; return v ? (dz?.courierPays && !commune ? _t('التوصيل من ') : _t('التوصيل ')) + da(v) : _t('سعر التوصيل يُحدَّد لاحقاً'); };

  onMount(async () => {
    void loadColors();
    dz = await loadShip();
    const p = $me; name = p?.full_name || ''; phone = p?.phone || ''; address = p?.address || '';
    ({ wilaya, commune } = findPlace(dz, p?.wilaya, p?.commune));
    if (param) reorder(param);
  });
  $: communes = dz && wilaya ? dz.communes.filter(c => c.w === wilaya.c && (mode !== 'stopdesk' || !dz.live || c.desk)) : [];
  $: if (commune && wilaya && !communes.includes(commune)) commune = null;
  $: if (wilaya && commune && commune.w !== wilaya.c) commune = null;

  function setKind(k) {
    if (k === kind) return;
    images.forEach(i => i.url && URL.revokeObjectURL(i.url));
    images = []; kind = k;
  }
  async function add(file,w='',h='',qty=1){
    if(sending||groupRequest)return;
    const reason=validateFile(file,kind);if(reason)return toast(file.name+': '+reason,true);
    const route=kind,ext=extOf(file.name),preview=isRaster(file.name)&&file.size<=RASTER_MAX;
    const it={id:'i'+ ++seq,file,ext,url:preview?URL.createObjectURL(file):null,w:String(w),h:String(h),q:String(qty),ratio:1,ratioKnown:false,lock:false,fixed:false,reading:true,dpi:0};
    images=[...images,it];
    const d=await readDims(file);
    if(!images.includes(it))return;
    const ratio=safeRatio(d);
    if(ratio){it.ratio=ratio;it.ratioKnown=true;it.lock=true;}
    if(!it.w&&!it.h&&hasDimensions(d)){it.w=String(d.w);it.h=String(d.h);it.dpi=d.dpi||0;it.fixed=route==='ready'&&LOCKED_EXT.includes(ext);}
    else if(!it.w&&!it.h&&route==='design'&&preview&&ratio){it.w='10';it.h=String(+(10*ratio).toFixed(1));}
    it.reading=false;images=images;
  }
  function pick(files) { [...files].forEach(f => add(f)); }
  function setW(it, v) { it.w = v; const n = +String(v).replace(',', '.'); if (it.lock && n > 0) it.h = String(+(n * it.ratio).toFixed(1)); images = images; }
  function setH(it, v) { it.h = v; const n = +String(v).replace(',', '.'); if (it.lock && n > 0) it.w = String(+(n / it.ratio).toFixed(1)); images = images; }
  function remove(it) { if (it.url) URL.revokeObjectURL(it.url); images = images.filter(x => x !== it); }

  async function reorder(orderId) {
    let job;
    try {
      const prev = $orders?.find?.(x => x.id === orderId); if (prev?.service_id) service = prev.service_id;
      const imgs = await q(sb.from('dtf_order_images').select('*').eq('order_id', orderId));
      progress = _t('تحميل صور الطلبية السابقة...');
      if(imgs.some(im=>im.storage==='r2')){progress='';err=_t('تحتوي الطلبية السابقة على ملفات أصلية محفوظة في الورشة. أعد إرفاق جميع الملفات الأصلية لتكرار الطلبية.');return;}
      job=beginFusion('download');
      for (const im of imgs) {
        const { data, error } = await sb.storage.from(BUCKET).download(im.storage_path);
        if (error) throw error;
        await add(new File([data], im.file_name||im.storage_path.split('/').pop().replace(/^\d+_/, ''), { type: data.type || 'application/octet-stream' }), +im.width_cm, +im.height_cm, im.quantity);
      }
      job.finish();progress = ''; toast(_t('أُعيدت صور الطلبية — يمكنك تعديلها'));
    } catch (e) { job?.fail();progress = ''; err = errMsg(e); }
  }

  const n = v => +String(v).replace(',', '.');
  $: items = images.map(it => ({ id: it.id, width_cm: n(it.w), height_cm: n(it.h), quantity: Math.round(n(it.q)) }));
  $: valid = images.length > 0 && !images.some(i => i.reading) && items.every(x => x.width_cm > 0 && x.height_cm > 0 && x.quantity >= 1);
  $: res = valid && $settings ? nest(items, +$settings.film_width_cm || 58, +$settings.gap_cm || 0.3, $settings.allow_rotation !== false) : null;
  $: tooWide = res?.error ? images.findIndex(i => i.id === res.error) + 1 : 0;
  $: Q = res && !res.error && res.length > 0 && svcPricing ? quote(res.length, svcPricing, specialFor($myPrices, svc.id, $me)) : null;
  $: meta = Object.fromEntries(images.map((it, k) => [it.id, { url: it.url, index: k }]));
  $: copies = items.reduce((s, x) => s + (x.quantity || 0), 0);
  $: shipOk = mode === 'pickup' || (name.trim() && phone.replace(/\D/g, '').length >= 9 && wilaya && commune && (mode === 'stopdesk' || address.trim()));
  $: canNext = step === 0 ? valid && !tooWide && !!Q && optsOk : step === 1 ? !!Q : step === 2 ? shipOk : true;
  // Ce qui bloque le bouton « التالي », affiché juste au-dessus de lui (et non en bas de page).
  $: hint = canNext || sending ? '' : step === 0 ? (!images.length ? (kind === 'ready' ? _t('أضف ملفاً جاهزاً واحداً على الأقل') : _t('أضف صورة واحدة على الأقل')) : images.some(i => i.reading) ? _t('جارٍ قراءة مقاس الملف...') : !optsOk ? (optMat ? _t('اختر اللون') : _t('اختر نوع المادة')) : tooWide ? _t`الصورة ${tooWide} أعرض من الفيلم — صغّر مقاسها` : !valid ? _t('أدخل العرض والطول والكمية لكل صورة') : _t('جارٍ حساب السعر...'))
    : step === 2 ? _t('ناقص: ') + [!name.trim() && _t('الاسم'), phone.replace(/\D/g, '').length < 9 && _t('رقم الهاتف'), mode !== 'pickup' && !wilaya && _t('الولاية'), mode !== 'pickup' && !commune && _t('البلدية'), mode !== 'pickup' && mode !== 'stopdesk' && !address.trim() && _t('العنوان')].filter(Boolean).join(_t('، ')) : '';

  async function send() {
    if(sending||sent||!Q)return;
    if(rewardCoupon&&!chosenReward){err=_t('اختر قسيمة صالحة أو أزلها');return;}
    sending = true; err = '';
    const job=beginFusion('upload',[...basket.flatMap(l=>l.images),...images].reduce((s,i)=>s+(i.file?.size||0),0));
    try {
      if(basket.length){
        if(!groupRequest)groupRequest=crypto.randomUUID();
        const g=await createGroup({request:groupRequest,lines:[...basket,currentLine()],name:name.trim(),phone:phone.trim(),note,rewardCoupon:chosenReward?.id||null},(i,n,d,t,f,b,total)=>{job.bytes(b);progress=_t('خدمة ')+i+'/'+n+_t(' · رفع ')+d+'/'+t;upD=i;upT=n;upF=total?b/total:0;});
        sent=true;job.finish();confetti();await loadSections(['orders'],{event:true});toast(_t('أُرسلت مجموعة ')+g.code);location.hash='#/order/'+g.orders[0].id;return true;
      }
      if(!singleRequest)singleRequest=crypto.randomUUID();
      const o = await createOrder({ request:singleRequest,lengthCm: res.length, mode,
        ship: mode === 'pickup' ? { name: name.trim(), phone: phone.trim() } : { name: name.trim(), phone: phone.trim(), wilaya: wilaya?.fr, commune: commune?.fr, address: address.trim() || null },
        note, kind, service: svc.id, rewardCoupon: chosenReward?.id||null, options: hasOpts(svc) ? { material: optMat, color: optMat !== 'clear' ? optCol : null, cut: optCut } : null, images: images.map((it, k) => ({ file: it.file, w: items[k].width_cm, h: items[k].height_cm, q: items[k].quantity })) },
        (d, t, f = d / t, b) => { job.bytes(b); upD = d; upT = t; upF = f; progress = _t`رفع ${kind === 'ready' ? _t('الملفات') : _t('الصور')} ${d}/${t} — ${Math.floor(f * 100)}%`; });
      sent = true; job.finish(); confetti(); navigator.vibrate?.([20, 40, 20]);
      toast(_t('أُرسلت طلبيتك بنجاح')); await loadSections(['orders'],{event:true}).catch(()=>{});
      setTimeout(() => (location.hash = '#/order/' + o.id), 1300);return true;
    } catch (e) { if(!sent)job.fail(); err = errMsg(e)+(singleRequest?_t(' — أعد المحاولة من نفس الصفحة دون تغيير الملفات.'):''); }
    finally { sending = false; progress = ''; upD = upT = upF = 0; }
  }
  const STEPS = [_t('الملفات والمقاسات'), _t('المعاينة'), _t('الاستلام'), _t('التأكيد')];
</script>

<div class="new-head"><span class="accent tiny">PRINT ORDER STUDIO</span><h1>{_t`طلبية طباعة جديدة`}</h1><p class="muted small">{_t`اختر الخدمة، ارفع تصاميمك، وراجع السعر قبل الإرسال.`}</p></div>
{#if basket.length}<div class="card accent"><h3>{_t`طلبية متعددة الخدمات`}</h3>{#each basket as l,i}<div class="kv"><span>{_t`${l.serviceName} · ${l.images.length} ملف`}</span><b>{da(l.amount)}</b><button class="btn quiet sm" disabled={sending||!!groupRequest} on:click={()=>removeSaved(i)}>{_t`حذف`}</button></div>{/each}<p class="faint small">{_t`الاستلام الجماعي من الكونتوار فقط؛ سعر كل خدمة مستقل.`}</p></div>{/if}
<div class="steps">{#each STEPS as t, i}<button class:on={i === step} class:done={i < step} disabled={i > step||sending||!!groupRequest} on:click={() => (step = i)}><span class="num">{i + 1}</span>{t}</button>{/each}</div>

{#if step === 0}
  {#if activeSvc.length > 1}
    <div class="section-title" style="margin-bottom:8px">{_t`ماذا تريد أن تطبع؟`}</div>
    <div class="svcs">
      {#each activeSvc as v (v.id)}
        <button class="svc card" class:on={svc.id === v.id} disabled={sending||!!groupRequest||basket.some(l=>l.service===v.id)||(basket.length>0&&hasOpts(v))} on:click={() => (service = v.id)}>
          <span class="ic">{v.icon || '🖨️'}</span><b>{v.name}</b>
          <span class="accent small">{_t`${da(specialFor($myPrices, v.id, $me) ?? (v.id === 'dtf' ? ($settings?.price_per_meter ?? 0) : v.price_per_meter))} / م`}</span>
          {#if v.description}<span class="faint tiny">{v.description}</span>{/if}
        </button>
      {/each}
    </div>
  {/if}
  <div class="kinds">
    <button class="kind card" class:on={kind === 'design'} disabled={sending} on:click={() => setKind('design')}><Icon name="image" size={22} /><b>{_t`تصاميم منفردة · تحتاج ترتيب`}</b><span class="faint tiny">{_t`أرسل كل تصميم على حدة بأي صيغة مدعومة؛ المصمم يرتبها على الفيلم`}</span></button>
    <button class="kind card" class:on={kind === 'ready'} disabled={sending} on:click={() => setKind('ready')}><Icon name="check" size={22} /><b>{_t`ملف جاهز للطباعة`}</b><span class="faint tiny">{_t`ملف مرتب وجاهز بالكامل — يذهب إلى الطباعة`}</span></button>
  </div>
  {#if hasOpts(svc)}
    <div class="card opts">
      {#if svc.has_material}
        <div class="section-title" style="margin-bottom:6px">{_t`نوع المادة`}</div>
        <div class="row wrap" style="gap:8px">{#each MAT as [k, t]}<button class="opt" class:on={optMat === k} disabled={sending} on:click={() => (optMat = k)}>{t}</button>{/each}</div>
        {#if optMat && optMat !== 'clear'}
          <div class="section-title" style="margin:10px 0 6px">{_t`اللون`}</div>
          <div class="row wrap" style="gap:8px">{#each colors as c (c.id)}<button class="opt" class:on={optCol === c.name} disabled={sending} on:click={() => (optCol = c.name)}><span class="dot" style="background:{c.hex}"></span>{c.name}</button>{:else}<span class="faint small">{_t`لا توجد ألوان متوفرة الآن`}</span>{/each}</div>
        {/if}
      {/if}
      {#if svc.cut_mode && svc.cut_mode !== 'none'}
        <label class="cutrow" class:dis={!cutAllowed}><input type="checkbox" bind:checked={optCut} disabled={!cutAllowed || sending} />
          <span><b>{_t`✂️ مع القصّ`}</b> <span class="faint small">{svc.cut_mode === 'paid' ? '+ ' + da(+svc.cut_fee || 0) + _t(' للطلبية') : _t('مجاني')}</span>
          {#if svc.cut_mode === 'free_single' && images.length !== 1}<br><span class="faint tiny">{_t`متاح فقط للطلبية ذات اللوجو الواحد (ملف واحد) — يمكنك طلب أي طول منه`}</span>{/if}</span></label>
      {/if}
    </div>
  {/if}
  <div class="drop" class:dragging role="button" tabindex="0" on:click={() => fileInput.click()} on:keydown={e => e.key === 'Enter' && fileInput.click()}
    on:dragover|preventDefault={() => (dragging = true)} on:dragleave={() => (dragging = false)} on:drop|preventDefault={e => { dragging = false; pick(e.dataTransfer.files); }}>
    <Icon name="image" size={34} /><b>{kind==='ready'?_t('اختر ملفات الطباعة الجاهزة'):_t('أضف تصميماً أو عدة تصاميم مستقلة')}</b><div class="format-pills">{#each ['PNG','JPG','PSD','TIFF','AI','PDF','WEBP'] as f}<span>{f}</span>{/each}</div><span class="faint small">{_t`حتى 2 جيغا للملف · يُرسل الأصل دون تحويل أو ضغط`}</span><span class="btn">{_t`اختيار من الجهاز`}</span>
  </div>
  <input bind:this={fileInput} type="file" accept={READY_ACCEPT} multiple hidden on:change={e => { pick(e.target.files); e.target.value = ''; }} />
  {#if progress}<p class="accent small" style="margin-top:10px">{progress}</p>{/if}
  <div class="row between" style="margin-top:16px"><b>{_t`تصاميم الطلبية · ${images.length}`}</b><span class="muted small">{_t`${copies} نسخة`}</span></div><div class="col" style="margin-top:8px">
    {#each images as it, k (it.id)}
      <div class="img card flat">
        <div class="pv">{#if it.url}<img class="thumb" src={it.url} alt="" />{:else}<div class="ext">{it.ext.toUpperCase()}</div>{/if}<span class="ix num">{k + 1}</span></div>
        <div class="grow">
          <div class="row between"><b class="small ell">{it.file.name}<span class="faint tiny">{_t`· ${it.ext.toUpperCase()} · ${(it.file.size / 1048576).toFixed(1)} ميغا`}</span></b><button class="btn quiet sm" aria-label={_t`حذف`} on:click={() => remove(it)}><Icon name="x" size={16} /></button></div>
          <div class="sz">
            <div><label for="w{it.id}">{_t`العرض (سم)`}</label><input id="w{it.id}" dir="ltr" inputmode="decimal" disabled={it.fixed || it.reading} value={it.w} on:input={e => setW(it, e.target.value)} /></div>
            <button class="lock" class:on={it.lock} title={_t`الحفاظ على النسبة`} disabled={it.reading||!it.ratioKnown||it.fixed} on:click={() => { it.lock = !it.lock; images = images; }}>{it.lock ? '🔗' : '⛓️‍💥'}</button>
            <div><label for="h{it.id}">{_t`الطول (سم)`}</label><input id="h{it.id}" dir="ltr" inputmode="decimal" disabled={it.fixed || it.reading} value={it.h} on:input={e => setH(it, e.target.value)} /></div>
            <div><label for="q{it.id}">{_t`الكمية`}</label><div class="qty"><button on:click={() => { it.q = String(Math.max(1, n(it.q) - 1)); images = images; }}>−</button><input dir="ltr" inputmode="numeric" bind:value={it.q} on:input={() => (images = images)} /><button on:click={() => { it.q = String(n(it.q) + 1); images = images; }}>+</button></div></div>
          </div>
          {#if it.reading}<div class="accent tiny">{_t`جارٍ قراءة المقاس من الملف...`}</div>
          {:else if it.fixed}<div class="green tiny">{_t`المقاس مأخوذ من الملف${it.dpi ? ` (${it.dpi} dpi)` : ''}`}</div>{#if it.dpi>0&&it.dpi<150}<div class="notice warn tiny">{_t`دقة الملف منخفضة؛ تحقق من الجودة قبل الطباعة.`}</div>{/if}
          {:else if kind === 'ready' && it.w}<div class="green tiny">{_t`المقاس مأخوذ من الملف — يمكنك تعديله`}</div>
          {:else if !it.w||!it.h}<div class="faint tiny">{_t`أدخل مقاس الطباعة المطلوب بالسنتيمتر`}</div>{/if}
        </div>
      </div>
    {/each}
  </div>
  {#if tooWide}<div class="notice bad small" style="margin-top:10px">{_t`الصورة رقم ${tooWide} أعرض من الفيلم (${num(+$settings.film_width_cm)} سم) حتى بعد تدويرها.`}</div>{/if}

{:else if step === 1}
  <div class="card">
    <div class="section-title">{_t`ترتيب صورك على الفيلم`}<span class="end small muted">{_t`${cm(res.length)} · ${num(copies)} نسخة`}</span></div>
    <FilmCanvas result={res} images={meta} height={460} />
    {#if !hasOpts(svc)&&activeSvc.some(v=>v.id!==svc.id&&!basket.some(l=>l.service===v.id)&&!hasOpts(v))}<button class="btn quiet block" disabled={sending||!!groupRequest} on:click={addService}>{_t`+ إضافة خدمة أخرى لنفس الطلبية`}</button>{/if}
    <p class="faint tiny" style="margin-top:8px">{_t`عرض الفيلم ${cm(res.width)} · مسافة ${cm(+$settings.gap_cm)} بين الصور. ${kind === 'ready' ? _t('ملفك يذهب مباشرة إلى عامل الآلة دون تعديل.') : _t('المصمّم يضبط الترتيب النهائي، وإن تغيّر السعر يصلك إشعار.')}`}</p>
  </div>

{:else if step === 2}
  <div class="grid g3 modes">
    {#each ['pickup', 'stopdesk', 'home'] as k}<button class="mode card" class:on={mode === k} disabled={(basket.length>0&&k!=='pickup')||(k === 'stopdesk' && dz?.live && wilaya && !wilaya.hasDesk)} on:click={() => (mode = k)}><Icon name={k === 'pickup' ? 'stock' : 'truck'} size={24} /><b>{MODE[k]}</b><span class="faint tiny">{modeFee(k, wilaya, dz)}</span></button>{/each}
  </div>
  <div class="card" style="margin-top:12px">
    <div class="grid g2"><div><label for="nm">{_t`الاسم`}</label><input id="nm" bind:value={name} /></div><div><label for="ph">{_t`الهاتف`}</label><input id="ph" dir="ltr" inputmode="tel" bind:value={phone} /></div></div>
    {#if mode !== 'pickup' && dz}
      <div class="grid g2"><Picker label={_t`الولاية`} items={dz.wilayas} bind:value={wilaya} /><Picker label={mode === 'stopdesk' ? _t('مكتب الاستلام (البلدية)') : _t('البلدية')} items={communes} bind:value={commune} disabled={!wilaya} hint={mode === 'stopdesk' ? _t('تظهر فقط البلديات التي فيها مكتب لشركة التوصيل') : ''} /></div>
      {#if mode === 'stopdesk' && wilaya && dz.live && !wilaya.hasDesk}<div class="notice warn small" style="margin-top:8px">{_t`لا يوجد مكتب لشركة التوصيل في ${placeName(wilaya)} — اختر التوصيل إلى المنزل.`}</div>{/if}
      {#if mode === 'home'}<label for="ad">{_t`العنوان`}</label><input id="ad" bind:value={address} />{/if}
    {/if}
  </div>

{:else}
  <div class="card">
    <div class="section-title">{_t`ملخّص الطلبية`}</div>
    <div class="kv"><span>{_t`الخدمة`}</span><b>{svc.name}</b></div>
    {#if optLabel}<div class="kv"><span>{_t`الخيارات`}</span><b>{optLabel}</b></div>{/if}
    <div class="kv"><span>{_t`النوع`}</span><b>{kind === 'ready' ? _t('ملف جاهز — مباشرة إلى الطباعة') : _t('صور تحتاج تجهيز من المصمّم')}</b></div>
    <div class="kv"><span>{kind === 'ready' ? _t('الملفات') : _t('الصور')}</span><b>{_t`${num(images.length)} ${kind === 'ready' ? _t('ملف') : _t('صورة')} · ${num(copies)} نسخة`}</b></div>
    <div class="kv"><span>{_t`الطول التقديري`}</span><b>{cm(res.length)}</b></div>
    <div class="kv"><span>{_t`الأمتار المحسوبة`}</span><b>{m(Q.meters)}</b></div>
    <div class="kv"><span>{_t`سعر المتر`}</span><b>{da(Q.ppm)}</b></div>
    <div class="kv"><span>{_t`الاستلام`}</span><b>{MODE[mode]}{mode !== 'pickup' ? ` — ${placeName(wilaya)} / ${placeName(commune)}` : ''}</b></div>
    <div class="kv"><span>{_t`سعر الطباعة`}</span><b>{da(Q.amount)}</b></div>
    {#if cutFee > 0}<div class="kv"><span>{_t`القصّ`}</span><b>{da(cutFee)}</b></div>{/if}
    {#if mode !== 'pickup'}<div class="kv"><span>{_t`التوصيل${courier && !freeShip ? _t(' (يُدفع للموزّع)') : ''}`}</span><b class:green={freeShip}>{freeShip ? _t('مجاني') : fee ? da(fee) : _t('يُحدَّد لاحقاً')}</b></div>
      {#if !freeShip && freeMin > 0}<div class="faint tiny">{_t`التوصيل مجاني للطلبيات التي تتجاوز ${da(freeMin)} — أضف ${da(Math.max(0, freeMin - Q.amount) + 1)}.`}</div>{/if}{/if}
    {#if basket.length}<div class="kv"><span>{_t`مجموع الخدمات السابقة`}</span><b>{da(basketTotal)}</b></div>{/if}
    {#if rewardCoupon&&!chosenReward}
      <div class="notice warn small" role="alert">{_t`القسيمة المختارة لم تعد مناسبة لهذه الطلبية. اختر قسيمة أخرى أو أزلها قبل الإرسال.`}
        <button type="button" class="btn quiet sm" disabled={sending} on:click={()=>{rewardCoupon='';err='';}}>{_t`إزالة القسيمة`}</button>
      </div>
    {/if}
    {#if rewardsActive}
      {#if basket.length&&!groupRewardsReady}<p class="muted tiny">{_t`تُحتسب المجموعة في الولاء كطلبية واحدة؛ استعمال القسيمة للمجموعة غير مفعّل حالياً.`}</p>
      {:else if eligibleRewards.length}
        <label for="reward-coupon">{_t`🎁 استعمال مكافأة (اختياري)`}</label>
        <select id="reward-coupon" bind:value={rewardCoupon} disabled={sending}>
          <option value="">{_t`بدون قسيمة — احتفظ بمكافأتي`}</option>
          {#each eligibleRewards as c(c.id)}<option value={c.id}>{_t`خصم ${c.discount_pct}% ${c.discount_cap!=null?_t('— سقف ')+da(c.discount_cap):''}`}</option>{/each}
        </select>
        {#if chosenReward}<div class="kv"><span>{_t`الخصم التقديري`}</span><b class="green">− {da(rewardEstimate)}</b></div><p class="muted tiny">{_t`يعاد احتساب الخصم في الخادم على سعر الطباعة النهائي، دون مصاريف التوصيل. ${basket.length?_t('يُثبّت خصم المجموعة عند جاهزية كل الخدمات، قبل الدفع.'):''}`}</p>{/if}
      {:else if rewardWallet.some(c=>c.status==='available'&&!c.opened_at)}<a href="#/rewards" class="small">{_t`افتح صندوق المكافأة قبل استعمال القسيمة.`}</a>{/if}
    {/if}
    <div class="kv tot"><span>{courier ? _t('مبلغ الطلبية') : _t('المجموع')}</span><b class="accent">{da(totalPrint - rewardEstimate + addFee)}</b></div>
    {#if courier && freeShip}<div class="faint tiny" style="margin-top:4px">{_t`تدفع للموزّع عند الاستلام مبلغ الطلبية فقط — التوصيل مجاني.`}</div>
    {:else if courier}<div class="faint tiny" style="margin-top:4px">{_t`تدفع للموزّع عند الاستلام مبلغ الطلبية + سعر التوصيل${fee ? _t` (حوالي ${da(totalPrint - rewardEstimate + fee)})` : ''}.`}</div>
    {:else if mode !== 'pickup'}<div class="faint tiny" style="margin-top:4px">{_t`تدفع المبلغ للموزّع عند الاستلام.`}</div>{/if}
    <label for="nt">{_t`ملاحظة للورشة (اختياري)`}</label><textarea id="nt" rows="3" bind:value={note} placeholder={_t`مثال: اطبع الصورة 2 بالمرآة`}></textarea>
  </div>
  {#if $settings?.is_open === false}<div style="margin-top:12px"><ShopStatus detail={_t`الورشة مغلقة الآن، ستُعالَج طلبيتك عند الفتح`} /></div>{/if}
{/if}

<div class="bar-bottom card">
  {#if sending && upT}<div class="up" role="progressbar" aria-valuemin="0" aria-valuemax={upT} aria-valuenow={upD}><i style="width:{Math.max(0, Math.min(100,upF * 100))}%"></i><span>{_t`${progress || _t`رفع ${upD} من ${upT}`} — لا تغلق الصفحة`}</span></div>{/if}
  {#if err}<div class="berr" role="alert">{err}</div>{:else if hint}<div class="bhint">{hint}</div>{/if}
  <div class="grow">
    <div class="muted tiny meta">{Q ? _t`${m(Q.meters)} · ${num(copies)} نسخة` : _t('أضف صورك ومقاساتها')}</div>
    {#if Q}<div class="price" use:countUp={{ value: totalPrint - rewardEstimate + addFee, format: v => da(Math.round(v)) }}></div>{#if freeShip}<div class="green tiny">{_t`التوصيل مجاني`}</div>{:else if fee && courier}<div class="faint tiny">{_t`+ التوصيل ${da(fee)} يُدفع للموزّع`}</div>{:else if fee}<div class="faint tiny">{_t`منها التوصيل ${da(fee)}`}</div>{/if}{:else}<div class="price">—</div>{/if}
    {#if Q && (Q.ppm < Q.base || specialFor($myPrices, svc.id, $me) != null)}<div class="green tiny">{_t`سعرك: ${da(Q.ppm)} للمتر`}</div>{/if}
    {#if Q?.next}<div class="accent tiny">{_t`اطلب ${m(Q.next.min, 0)} أو أكثر ويصبح المتر ${da(Q.next.price)}`}</div>{/if}
  </div>
  {#if step > 0}<button class="btn quiet" disabled={sending||sent||!!groupRequest} on:click={() => step--}>{_t`رجوع`}</button>{/if}
  {#if step < 3}<button class="btn lg" disabled={!canNext||sending||!!groupRequest||(basket.length>0&&basket.some(l=>l.service===svc.id))} on:click={() => step++}>{step === 2 ? _t('مراجعة') : _t('التالي')}</button>
  {:else}<LiquidConfirm label={sent?_t('أُرسلت ✓'):_t('تأكيد الإرسال')} question={_t`هل تؤكد إرسال الطلبية والملفات إلى الورشة؟`} disabled={sending||sent} busy={sending} onConfirm={send}/>{/if}
</div>

<style>
  .steps { display: flex; gap: 6px; margin-bottom: 14px; overflow-x: auto; }
  .steps button { flex: 1; min-width: 90px; display: flex; align-items: center; gap: 8px; justify-content: center; padding: 9px; border-radius: 12px; background: var(--card); border: 1px solid var(--line); color: var(--muted); font-size: 13.5px; }
  .steps button span { width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; background: var(--card3); font-size: 12px; }
  .steps .on { border-color: var(--accent); color: var(--accent3); } .steps .on span, .steps .done span { background: var(--accent); color: #fff; }
  .kinds { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 12px; }
  .kind { display: flex; flex-direction: column; align-items: center; gap: 4px; text-align: center; color: var(--muted); }
  .kind.on { border-color: var(--accent); color: var(--accent2); background: linear-gradient(145deg, #1c3927, #101914); }.kind{min-height:122px;justify-content:center;padding:16px}.format-pills{display:flex;justify-content:center;gap:5px;flex-wrap:wrap}.format-pills span{border:1px solid var(--accent-line);border-radius:6px;padding:3px 7px;font-size:11px;font-weight:700;color:var(--accent3)}.drop .btn{margin-top:6px}.img{border-color:var(--line2)}
  .ext { width: 100%; height: 100%; display: grid; place-items: center; border-radius: 12px; background: var(--card3); color: var(--accent2); font-weight: 800; font-size: 18px; letter-spacing: 1px; }
  .drop { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 34px; border: 2px dashed var(--accent-line); border-radius: 18px; background: var(--accent-soft); color: var(--accent3); cursor: pointer; text-align: center; }
  .drop.dragging { border-color: var(--accent2); background: #2FA46326; }
  .img { display: flex; gap: 12px; padding: 12px; }
  .pv { position: relative; width: 96px; height: 96px; flex-shrink: 0; }
  .pv img { width: 100%; height: 100%; }
  .ix { position: absolute; top: 4px; right: 4px; background: var(--accent); color: #fff; border-radius: 7px; font-size: 11px; padding: 0 6px; }
  .ell { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sz { display: grid; grid-template-columns: 1fr auto 1fr 1.2fr; gap: 8px; align-items: end; }
  .sz label { margin-top: 4px; }
  .lock { padding: 10px 4px; font-size: 16px; opacity: .5; } .lock.on { opacity: 1; }
  .qty { display: flex; border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
  .qty input { border: 0; border-radius: 0; text-align: center; padding: 11px 4px; }
  .qty button { width: 34px; background: var(--card2); color: var(--accent2); font-size: 18px; }
  @media (max-width: 640px) { .sz { grid-template-columns: 1fr auto 1fr; } .sz > div:last-child { grid-column: 1 / -1; } .pv { width: 70px; height: 70px; } }
  .mode { display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; color: var(--muted); }
  .mode.on { border-color: var(--accent); color: var(--accent2); background: linear-gradient(180deg, #1A1810, #101914); }
  .mode:disabled { opacity: .45; cursor: not-allowed; }
  .kv { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid var(--line); font-size: 14px; } .kv span { color: var(--muted); }
  .kv.tot b { font-size: 20px; }
  .bar-bottom { position: sticky; bottom: 10px; margin-top: 16px; display: flex; flex-wrap: wrap; align-items: center; gap: 10px; z-index: 30; border-color: var(--accent-line); }
  .bar-bottom .grow { min-width: 0; }
  .bhint, .berr, .up { flex-basis: 100%; font-size: 13.5px; }
  .bhint { color: #FCD34D; }
  .berr { color: #FCA5A5; background: #F05A5A14; border: 1px solid #F05A5A55; border-radius: 10px; padding: 8px 10px; }
  .up { position: relative; height: 30px; border-radius: 10px; background: var(--bg2); border: 1px solid var(--line); overflow: hidden; display: flex; align-items: center; justify-content: center; }
  .up i { position: absolute; inset: 0 0 0 auto; background: linear-gradient(90deg, var(--accent), var(--accent2)); opacity: .35; transition: width .4s; }
  .up span { position: relative; font-weight: 600; }
  .bar-bottom :global(.btn.lg) { min-height: 48px; }
  .price { font-size: 22px; font-weight: 700; color: var(--accent2); }
  @media (max-width: 800px) { .bar-bottom { bottom: calc(80px + env(safe-area-inset-bottom)); } }
  /* Téléphone : prix + détails sur une ligne, boutons côte à côte en pleine largeur. */
  @media (max-width: 640px) {
    .bar-bottom { gap: 8px; padding: 10px 12px; }
    .bar-bottom .grow { flex: 1 1 100%; display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 10px; row-gap: 2px; }
    .bar-bottom .grow > * { white-space: nowrap; }
    .bar-bottom .grow .price { order: -1; font-size: 21px; line-height: 1.2; }
    .bar-bottom .grow .meta { order: -1; }
    .up { height: 26px; font-size: 12.5px; }
    .bar-bottom > :global(.btn.quiet) { flex: 0 0 auto; }
    .bar-bottom > :global(.btn.lg), .bar-bottom > :global(.fusion-confirm) { flex: 1 1 0; min-width: 0; }
  }
  .svcs { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-bottom: 14px; }
  .svc { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 14px 10px; text-align: center; border: 1.5px solid transparent; cursor: pointer; }
  .svc.on { border-color: var(--accent); background: var(--accent-soft); }
  .svc .ic { font-size: 30px; line-height: 1; }
.opts{margin-bottom:12px}.opt{display:inline-flex;align-items:center;gap:6px;padding:9px 14px;border-radius:12px;border:1.5px solid var(--line);background:var(--card);font-weight:700}.opt.on{border-color:var(--accent);background:var(--accent-soft);color:var(--accent3)}.dot{width:14px;height:14px;border-radius:50%;border:1px solid #fff5}.cutrow{display:flex;gap:10px;align-items:flex-start;margin-top:12px;cursor:pointer}.cutrow input{width:auto;margin-top:4px}.cutrow.dis{opacity:.6}.new-head{padding:14px 16px;margin-bottom:12px;background:linear-gradient(130deg,#1b3625,var(--card));border:1px solid var(--line2);border-radius:15px}.new-head h1,.new-head p{margin:3px 0}.steps button{min-width:0;font-size:11px;padding:9px 4px;flex-direction:column;gap:4px}.steps button span{width:25px;height:25px}.drop{padding:24px 10px}
</style>
