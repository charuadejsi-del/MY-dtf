<script>
  // Envoi d'une commande à la société de livraison (EcoTrack ou Yalidine) : champs pré-remplis, communes / bureaux / tarifs de la société.
  import { sb, q, invokeDhd, errMsg } from '../lib/sb.js';
  let carriers = [], carrier = '', defKey = '';
  import { closeModal, liveTick, toast, settings } from '../lib/store.js';
  import { da } from '../lib/fmt.js';
  import Icon from '../components/Icon.svelte';
  import ParcelPicker from '../components/ParcelPicker.svelte';
  export let o;

  const fold = s => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9؀-ۿ]+/g, ' ').trim();
  let wilayas = [], rates = [], communes = [], err = '', busy = false, ready = false;
  let name = o.ship_name || o.client?.full_name || '', phone = o.ship_phone || o.client?.phone || '', address = o.ship_address || '';
  let desk = o.delivery_mode === 'stopdesk', wc = o.ship_wilaya_code || null, commune = '', note = '', weight = '';
  const baseAmount = yal => String(Math.max(0, Math.round(+o.print_amount + (yal ? 0 : +o.delivery_fee) - (+o.amount_paid || 0))));
  let amount = baseAmount(false), centers = [], centerId = o.ship_center_id || null, amountTouched = false;
  let parcelOrders = [o.id], credit = false, parcelReady = false;

  (async () => {
    try {
      let st;
      [wilayas, rates, st] = await Promise.all([q(sb.from('dtf_wilayas').select('*').order('code')), q(sb.from('dtf_ship_rates').select('*')), invokeDhd({ action: 'status' })]);
      carriers = st.carriers.filter(c => c.configured); defKey = st.default_carrier; carrier = carriers.some(c => c.key === defKey) ? defKey : carriers[0]?.key || '';
      if (!wc && o.ship_wilaya) wc = wilayas.find(w => fold(w.fr) === fold(o.ship_wilaya) || w.ar === o.ship_wilaya)?.code || null;
      amount = baseAmount(carrier === 'yalidine');
      ready = true;
    } catch (e) { err = errMsg(e); }
  })();
  let lastKey = '', destinationSeq=0, loadingDestination=false;
  $: if (ready && `${wc}|${carrier}` !== lastKey) { lastKey = `${wc}|${carrier}`; loadCommunes(); }
  async function loadCommunes() {
    const req=++destinationSeq,w=wc,company=carrier,previousCenter=centerId;
    communes=[];centers=[];commune='';centerId=null;loadingDestination=!!w;err='';
    if(!w)return;
    try{
      const [newCommunes,newCenters]=await Promise.all([
        company===defKey?q(sb.from('dtf_ship_communes').select('*').eq('wilaya_code',w).order('name')):
          invokeDhd({action:'communes',carrier:company,wilaya_code:+w}).then(v=>(v.communes||[]).sort((a,b)=>a.name.localeCompare(b.name))),
        company==='yalidine'?q(sb.from('dtf_ship_centers').select('*').eq('wilaya_code',w).order('name')):Promise.resolve([])
      ]);
      if(req!==destinationSeq)return;
      communes=newCommunes;centers=newCenters;
      if(previousCenter&&centers.some(x=>+x.center_id===+previousCenter))centerId=previousCenter;
      const want=fold(o.ship_commune);
      const hit=communes.find(x=>fold(x.name)===want)||communes.find(x=>want&&(fold(x.name).includes(want)||want.includes(fold(x.name))));
      commune=hit?.name||'';
    }catch(e){if(req===destinationSeq)err=errMsg(e);}
    finally{if(req===destinationSeq)loadingDestination=false;}
  }
  $: list = desk ? communes.filter(c => c.has_desk) : communes;
  $: if (desk && commune && !list.some(c => c.name === commune)) commune = '';
  $: isYal = carrier === 'yalidine';
  $: freeShip = +($settings?.free_ship_min || 0) > 0 && +o.print_amount > +$settings.free_ship_min;
  $: if (ready && !amountTouched) amount = baseAmount(isYal);
  $: rate = carrier === defKey ? rates.find(r => r.wilaya_code === +wc) : null;
  $: center = centers.find(c => c.center_id === +centerId) || null;
  $: comRow = communes.find(c => c.name === (isYal && desk ? center?.commune_name : commune));
  $: fee = comRow && (desk ? comRow.desk : comRow.home) != null ? +(desk ? comRow.desk : comRow.home) : rate ? +(desk ? rate.desk : rate.home) || 0 : null;
  $: codText=String(amount??'').trim().replace(/\s/g,'').replace(',','.');
  $: cod=codText===''?NaN:Number(codText);
  $: validPhone=/^\+?[\d\s()-]+$/.test(phone.trim())&&phone.replace(/\D/g,'').length>=8&&phone.replace(/\D/g,'').length<=15;
  $: auto = isYal && (parcelOrders.length > 1 || credit); // colis commun ou crédit : montant calculé par le serveur
  $: canSend = ready&&(!isYal||parcelReady)&&!loadingDestination&&carrier&&name.trim()&&validPhone&&wc&&(desk||address.trim())&&(auto||(Number.isFinite(cod)&&cod>=0))&&(isYal&&desk?!!center&&centers.some(x=>+x.center_id===+centerId):!!commune.trim());
  $: noData = ready && !rates.length;

  async function send() {
    if(busy||!canSend)return;
    busy = true; err = '';
    try {
      const c = communes.find(x => x.name === commune);
      const r = await invokeDhd({ action: 'create', carrier, order_id: o.id, name, phone, address, wilaya_code: +wc, commune: commune || null,
        stop_desk: desk, code_postal: c?.code_postal || null, amount: auto ? null : cod, orders: isYal ? parcelOrders : undefined, credit: isYal && credit, note, weight: +weight || null,
        center_id: isYal && desk ? +centerId : null, fee });
      toast(`أُرسل الطرد إلى ${r.carrier} — رقم التتبع ${r.tracking}`);
      if (r.warning) alert(r.warning);
      liveTick.update(n => n + 1); closeModal();
    } catch (e) { err = errMsg(e); }
    busy = false;
  }
</script>

<h2 class="row"><Icon name="truck" size={22} />إرسال الطرد — طلبية #{o.code}</h2>
{#if ready && !carriers.length}<div class="notice bad small" style="margin-top:10px">لا توجد شركة توصيل مفعّلة — أضف مفتاحها في Supabase ثم أعد المحاولة.</div>{/if}
{#if carriers.length > 1}<label>شركة التوصيل</label><div class="seg">{#each carriers as c}<button class:on={carrier === c.key} on:click={() => (carrier = c.key)}>{c.name}</button>{/each}</div>{/if}
{#if noData}<div class="notice warn small" style="margin-top:10px">لم تُجلب البلديات والأسعار بعد. اذهب إلى الإعدادات ← التوصيل واضغط «مزامنة»، أو اكتب البلدية كما هي عند الشركة.</div>{/if}
<div class="seg" style="margin-top:12px"><button class:on={!desk} on:click={() => (desk = false)}>توصيل إلى المنزل</button><button class:on={desk} on:click={() => (desk = true)}>مكتب الشركة (Stop desk)</button></div>
<div class="grid g2 stack">
  <div><label for="sn">اسم المستلم</label><input id="sn" bind:value={name} /></div>
  <div><label for="sp">الهاتف</label><input id="sp" dir="ltr" inputmode="tel" bind:value={phone} /></div>
  <div><label for="sw">الولاية</label><select id="sw" bind:value={wc}><option value={null}>—</option>{#each wilayas as w}<option value={w.code}>{String(w.code).padStart(2, '0')} — {w.ar} / {w.fr}</option>{/each}</select></div>
  <div>{#if isYal && desk}<label for="sct">مكتب ياليدين</label>
    <select id="sct" bind:value={centerId}><option value={null}>— اختر المكتب —</option>{#each centers as c}<option value={c.center_id}>{c.name}{c.commune_name ? ' — ' + c.commune_name : ''}</option>{/each}</select>
    {#if center?.address}<div class="faint tiny" style="margin-top:4px">{center.address}</div>{/if}
    {:else}<label for="sc">{desk ? 'المكتب (البلدية)' : 'البلدية'}</label>
    {#if list.length}<select id="sc" bind:value={commune}><option value="">— اختر —</option>{#each list as c}<option value={c.name}>{c.name}</option>{/each}</select>
    {:else}<input id="sc" dir="ltr" placeholder="كما تُكتب عند الشركة" bind:value={commune} />{/if}{/if}</div>
</div>
{#if !desk}<label for="sa">العنوان</label><input id="sa" bind:value={address} />{/if}
{#if ready && isYal}<ParcelPicker orderId={o.id} {fee} bind:orders={parcelOrders} bind:credit bind:loaded={parcelReady} />{/if}
<div class="grid g2 stack">
  {#if !auto}<div><label for="sm">{isYal ? 'سعر الطلبية الذي تحصّله ياليدين (دون التوصيل)' : 'المبلغ الذي يدفعه الزبون للموزّع (دج)'}</label><input id="sm" dir="ltr" inputmode="numeric" bind:value={amount} on:input={() => (amountTouched = true)} /></div>{/if}
  <div><label for="sg">الوزن (كغ) — اختياري</label><input id="sg" dir="ltr" inputmode="decimal" bind:value={weight} /></div>
</div>
<label for="sr">ملاحظة للموزّع</label><input id="sr" bind:value={note} placeholder="مثلاً: الاتصال قبل التوصيل" />
<div class="notice small" style="margin-top:12px">
  {#if auto}<div>{parcelOrders.length > 1 ? `طرد واحد لـ ${parcelOrders.length} طلبيات` : 'طرد واحد'}{credit ? ' — سماح بالدين: لا يُحصَّل ثمن الطلبيات' : ''}. السعر النهائي للتوصيل تحدده Yalidine بعد الوزن.</div>
  {:else if isYal}
    الطباعة {da(o.print_amount)}{#if +o.amount_paid} − المدفوع {da(o.amount_paid)}{/if}
    {#if freeShip}<div style="margin-top:4px"><b class="green">توصيل مجاني</b> — الطلبية تتجاوز {da($settings.free_ship_min)}: يحصّل ياليدين سعر الطلبية فقط، وتدفع أنت التوصيل{fee != null ? ` (${da(fee)})` : ''}.</div>
    {:else if fee != null}<div style="margin-top:4px">سعر توصيل ياليدين: <b class="gold">{da(fee)}</b> — يضيفه ياليدين ويدفعه الزبون، ولا يُضاف إلى حسابك.</div>
      <div style="margin-top:4px">يدفع الزبون للموزّع تقريباً: <b>{da((+String(amount).replace(/\s/g, '') || 0) + fee)}</b></div>{/if}
  {:else}
  الطباعة {da(o.print_amount)} + التوصيل المسجّل {da(o.delivery_fee)}{#if +o.amount_paid} − المدفوع {da(o.amount_paid)}{/if}
  {#if fee != null}<div style="margin-top:4px">سعر الشركة لهذه الولاية: <b class="gold">{da(fee)}</b>{#if fee !== +o.delivery_fee} — <span class="amber">يختلف عن المسجّل في الطلبية، عدّل المبلغ إن لزم</span>{/if}</div>{/if}
  {/if}
  <div class="faint tiny" style="margin-top:4px">بعد الإرسال: اطبع {isYal ? 'البوردرو' : 'الملصق'} من الطلبية وخذ الطرد إلى مكتب الشركة.</div>
</div>
{#if loadingDestination}<p class="muted small">جارٍ تحميل بلديات ومكاتب الولاية...</p>{/if}
{#if ready&&!validPhone}<p class="red small">تحقق من رقم هاتف المستلم.</p>{/if}
{#if ready&&!auto&&(!Number.isFinite(cod)||cod<0)}<p class="red small">أدخل مبلغ تحصيل صحيحاً (صفر مسموح للطلب المدفوع).</p>{/if}
<p class="red small" style="min-height:20px;margin-top:8px">{err}</p>
<div class="row"><button class="btn grow" disabled={busy || !canSend} on:click={send}>{busy ? '...' : `إنشاء الطرد عند ${carriers.find(c => c.key === carrier)?.name || ''}`}</button><button class="btn quiet" disabled={busy} on:click={closeModal}>إلغاء</button></div>
