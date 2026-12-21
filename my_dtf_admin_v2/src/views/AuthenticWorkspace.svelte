<script>
  import { createEventDispatcher, onMount } from 'svelte';
  import { sb } from '../lib/sb.js';
  import { estimateAuthenticQuote, formatDzd } from '../lib/authentic.js';

  export let owner = '';
  const dispatch=createEventDispatcher();
  const categories=['Boîtes personnalisées','Packaging','Sacs','Étiquettes','Coffrets','Autres'];
  const stages={draft:'Brouillon',confirmed:'Confirmée',cancelled:'Annulée'};
  let tab='overview', loading=true, saving=false, error='', success='', filter='', orderFilter='all';
  let products=[],orders=[],productionRequests=[],editingProduct=null;
  let productForm={sku:'',title:'',description:'',category:'Boîtes personnalisées',unit:'pièce',sale_price:0,box_cost:0,mounting_price:0,pressing_price:0,meters_per_unit:0,active:true};
  let orderForm={client_name:'',client_phone:'',product_id:'',quantity:100,meters:0,price_per_meter:75,notes:'',sale_total:0};
  let showProductForm=false,showOrderForm=false,photoFile=null,photoPreview='';
  const photoUrl=(path)=>path?sb.storage.from('authentic-product-images').getPublicUrl(path).data.publicUrl:'';
  function onPhotoFile(e){
    const file=e.currentTarget.files?.[0]||null;
    if(!file){photoFile=null;photoPreview='';return;}
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024){error='Image JPG, PNG ou WEBP, 5 Mo maximum.';e.currentTarget.value='';return;}
    photoFile=file;
    const reader=new FileReader();reader.onload=()=>{if(photoFile===file)photoPreview=String(reader.result||'')};reader.readAsDataURL(file);
  }

  const money=v=>formatDzd(Number(v)||0);
  const num=v=>Number.isFinite(Number(v))?Math.max(0,Number(v)):0;
  const title=(p)=>p?.title||'Produit supprimé';
  const productById=id=>products.find(x=>x.id===id);
  $: activeProducts=products.filter(p=>p.active);
  $: shownProducts=products.filter(p=>(p.title+' '+p.sku+' '+p.category).toLowerCase().includes(filter.toLowerCase()));
  $: shownOrders=orders.filter(o=>(orderFilter==='all'||o.state===orderFilter)&&(!filter||(o.code+' '+o.client_name+' '+(productById(o.product_id)?.title||'')).toLowerCase().includes(filter.toLowerCase())));
  $: draftCount=orders.filter(o=>o.state==='draft').length;
  $: confirmedCount=orders.filter(o=>o.state==='confirmed').length;
  $: awaitingArtwork=productionRequests.filter(r=>r.state==='awaiting_artwork').length;
  $: confirmedTurnover=orders.filter(o=>o.state==='confirmed').reduce((s,o)=>s+num(o.sale_total),0);
  $: confirmedWork=orders.filter(o=>o.state==='confirmed').reduce((s,o)=>s+num(o.production_total),0);
  $: estimatedMargin=confirmedTurnover-confirmedWork;
  $: chosenProduct=productById(orderForm.product_id);
  $: quote=estimateAuthenticQuote({
    quantity:orderForm.quantity,meters:orderForm.meters,pricePerMeter:orderForm.price_per_meter,
    mountingPerUnit:chosenProduct?.mounting_price||0,pressingPerUnit:chosenProduct?.pressing_price||0,
    boxPerUnit:chosenProduct?.box_cost||0,salePrice:orderForm.sale_total
  });

  function flash(message){success=message;error='';setTimeout(()=>{if(success===message)success='';},5000);}
  function handleError(e){error=e?.message||String(e)||'Erreur réseau';success='';}
  async function load(){
    loading=true;error='';
    try{
      const [p,o,r]=await Promise.all([
        sb.from('authentic_products').select('*').order('created_at',{ascending:false}).limit(300),
        sb.from('authentic_orders').select('*').order('created_at',{ascending:false}).limit(300),
        sb.from('authentic_production_requests').select('*').order('created_at',{ascending:false}).limit(300)
      ]);
      if(p.error)throw p.error;if(o.error)throw o.error;if(r.error)throw r.error;
      products=p.data||[];orders=o.data||[];productionRequests=r.data||[];
    }catch(e){handleError(e);}finally{loading=false;}
  }
  onMount(()=>{void load();});

  function resetProduct(){
    editingProduct=null;photoFile=null;photoPreview='';
    productForm={sku:'',title:'',description:'',category:'Boîtes personnalisées',unit:'pièce',sale_price:0,box_cost:0,mounting_price:0,pressing_price:0,meters_per_unit:0,active:true};
  }
  function addProduct(){resetProduct();showProductForm=true;tab='products';}
  function editProduct(p){editingProduct=p.id;productForm={...p};photoFile=null;photoPreview=photoUrl(p.photo_path);showProductForm=true;tab='products';}
  async function saveProduct(){
    if(saving)return;
    if(!productForm.title.trim()||!productForm.sku.trim()){error='Référence et nom obligatoires.';return;}
    saving=true;error='';
    const payload={
      sku:productForm.sku.trim().toUpperCase(),title:productForm.title.trim(),description:productForm.description||'',
      category:productForm.category,unit:productForm.unit||'pièce',
      sale_price:num(productForm.sale_price),box_cost:num(productForm.box_cost),
      mounting_price:num(productForm.mounting_price),pressing_price:num(productForm.pressing_price),
      meters_per_unit:num(productForm.meters_per_unit),active:!!productForm.active
    };
    try{
      const r=editingProduct
        ?await sb.from('authentic_products').update(payload).eq('id',editingProduct).select('id').single()
        :await sb.from('authentic_products').insert(payload).select('id').single();
      if(r.error)throw r.error;
      if(photoFile){
        const extension={ 'image/jpeg':'jpg','image/png':'png','image/webp':'webp' }[photoFile.type];
        if(!extension)throw Error('Format photo invalide');
        const objectPath=r.data.id+'/'+crypto.randomUUID()+'.'+extension;
        const uploaded=await sb.storage.from('authentic-product-images').upload(objectPath,photoFile,{contentType:photoFile.type,cacheControl:'3600',upsert:false});
        if(uploaded.error)throw Error('Produit enregistré, mais photo non envoyée : '+uploaded.error.message);
        const imgUpdate=await sb.from('authentic_products').update({photo_path:objectPath}).eq('id',r.data.id).select('id').single();
        if(imgUpdate.error)throw Error('Photo téléversée mais publication impossible : '+imgUpdate.error.message);
      }
      showProductForm=false;resetProduct();await load();flash('Produit enregistré et publié dans le catalogue AUTHENTIC.');
    }catch(e){handleError(e);}finally{saving=false;}
  }
  async function toggleProduct(p){
    if(saving)return;saving=true;error='';
    try{
      const r=await sb.from('authentic_products').update({active:!p.active}).eq('id',p.id).select('id').single();
      if(r.error)throw r.error;await load();flash('Disponibilité du produit mise à jour.');
    }catch(e){handleError(e);}finally{saving=false;}
  }
  function startOrder(){
    const first=activeProducts[0];
    orderForm={client_name:'',client_phone:'',product_id:first?.id||'',quantity:100,meters:100*num(first?.meters_per_unit),price_per_meter:75,notes:'',sale_total:100*num(first?.sale_price)};
    showOrderForm=true;tab='orders';
  }
  function onProductChanged(){
    const selected=productById(orderForm.product_id);
    if(!selected)return;
    const q=Math.max(1,Math.floor(num(orderForm.quantity)));
    orderForm={...orderForm,meters:Number((q*num(selected.meters_per_unit)).toFixed(4)),sale_total:Number((q*num(selected.sale_price)).toFixed(2))};
  }
  function recalcQuantity(){
    if(chosenProduct){
      const q=Math.max(1,Math.floor(num(orderForm.quantity)));
      orderForm={...orderForm,quantity:q,meters:Number((q*num(chosenProduct.meters_per_unit)).toFixed(4)),sale_total:Number((q*num(chosenProduct.sale_price)).toFixed(2))};
    }
  }
  async function saveOrder(){
    if(saving)return;
    if(!orderForm.client_name.trim()||!chosenProduct){error='Client et produit obligatoires.';return;}
    if(!Number.isInteger(+orderForm.quantity)||+orderForm.quantity<=0||+orderForm.quantity>100000){error='Quantité invalide.';return;}
    saving=true;error='';
    try{
      const q=estimateAuthenticQuote({
        quantity:orderForm.quantity,meters:orderForm.meters,pricePerMeter:orderForm.price_per_meter,
        mountingPerUnit:chosenProduct.mounting_price,pressingPerUnit:chosenProduct.pressing_price,
        boxPerUnit:chosenProduct.box_cost,salePrice:orderForm.sale_total
      });
      const payload={
        client_name:orderForm.client_name.trim(),client_phone:orderForm.client_phone.trim(),
        product_id:orderForm.product_id,quantity:+orderForm.quantity,meters:num(orderForm.meters),
        price_per_meter:num(orderForm.price_per_meter),
        mounting_total:q.mounting,pressing_total:q.pressing,boxes_total:q.boxes,
        sale_total:q.salePrice,notes:orderForm.notes.trim(),state:'draft'
      };
      const r=await sb.from('authentic_orders').insert(payload).select('id,code').single();
      if(r.error)throw r.error;
      showOrderForm=false;await load();flash('Commande '+r.data.code+' créée en brouillon.');
    }catch(e){handleError(e);}finally{saving=false;}
  }
  async function changeOrderState(order,state){
    if(saving)return;
    if(!['draft','confirmed','cancelled'].includes(state))return;
    if(!confirm(state==='confirmed'?'Confirmer la commande commerciale ? Elle ne sera pas encore envoyée en production.':'Annuler cette commande AUTHENTIC ?'))return;
    saving=true;error='';
    try{
      const r=await sb.from('authentic_orders').update({state}).eq('id',order.id).eq('state','draft').select('id').maybeSingle();
      if(r.error)throw r.error;if(!r.data)throw Error('Cette commande a changé de statut. Actualisez.');
      await load();flash(state==='confirmed'?'Commande confirmée : dossier de préparation atelier créé automatiquement.':'Statut mis à jour.');
    }catch(e){handleError(e);}finally{saving=false;}
  }
  function showTab(next){tab=next;filter='';showProductForm=false;showOrderForm=false;}
</script>

<div class="authentic-root">
  <header class="topbar">
    <div class="brand"><div class="monogram">A</div><div><strong>AUTHENTIC</strong><span>Business Management · DZTICIEN</span></div></div>
    <div class="top-actions">
      <span class="profile">{owner}</span>
      <button type="button" class="outline" on:click={load} disabled={loading}>↻ Actualiser</button>
      <button type="button" class="outline" on:click={()=>dispatch('switch')}>⇄ Entreprises</button>
      <button type="button" class="outline" on:click={()=>dispatch('logout')}>Déconnexion</button>
    </div>
  </header>
  <div class="layout">
    <aside class="nav">
      <p class="label">ESPACE ENTREPRISE</p>
      <button class:current={tab==='overview'} on:click={()=>showTab('overview')}><span>◈</span> Vue d'ensemble</button>
      <button class:current={tab==='products'} on:click={()=>showTab('products')}><span>▣</span> Catalogue</button>
      <button class:current={tab==='orders'} on:click={()=>showTab('orders')}><span>▤</span> Commandes <b class="count">{draftCount}</b></button>
      <button class:current={tab==='production'} on:click={()=>showTab('production')}><span>▧</span> Dossiers atelier <b class="count">{awaitingArtwork}</b></button>
      <button class:current={tab==='finance'} on:click={()=>showTab('finance')}><span>◉</span> Suivi financier</button>
      <div class="nav-spacer"></div>
      <div class="rail-note"><strong>AUTHENTIC × debieb Graphic</strong><p>Deux entreprises, des données commerciales séparées. Le transfert automatique en atelier est en préparation.</p></div>
    </aside>
    <main>
      {#if error}<div role="alert" class="alert bad">{error}<button type="button" on:click={()=>error=''} aria-label="Fermer">×</button></div>{/if}
      {#if success}<div role="status" class="alert good">{success}</div>{/if}
      {#if loading}<div class="loading">Chargement des données AUTHENTIC…</div>{/if}

      {#if tab==='overview'}
        <div class="heading"><div><small>TABLEAU DE BORD</small><h1>Bienvenue chez AUTHENTIC</h1><p>Gestion des commandes et produits personnalisés.</p></div><button class="primary" on:click={startOrder} disabled={!activeProducts.length}>＋ Nouvelle commande</button></div>
        <section class="metrics">
          <div class="metric"><span>COMMANDES</span><strong>{orders.length}</strong><small>Commerciales enregistrées</small></div>
          <div class="metric"><span>À PRÉPARER</span><strong>{draftCount}</strong><small>Brouillons</small></div>
          <div class="metric"><span>DOSSIERS ATELIER</span><strong>{productionRequests.length}</strong><small>Préparés automatiquement</small></div>
          <div class="metric"><span>CATALOGUE</span><strong>{activeProducts.length}</strong><small>Produits actifs</small></div>
        </section>
        <div class="columns">
          <section class="panel"><div class="section-head"><h2>Commandes récentes</h2><button on:click={()=>showTab('orders')}>Toutes les commandes →</button></div>
            {#if orders.length}
              {#each orders.slice(0,6) as o}
                <div class="recent-row"><div><strong>{o.code}</strong><small>{o.client_name} · {title(productById(o.product_id))}</small></div><span class:accepted={o.state==='confirmed'} class="pill">{stages[o.state]||o.state}</span><b>{money(o.sale_total)}</b></div>
              {/each}
            {:else}<div class="empty">Aucune commande pour le moment. Ajoutez un produit puis créez une commande.</div>{/if}
          </section>
          <section class="panel">
            <div class="section-head"><h2>Chaîne de production</h2></div>
            <div class="journey"><span>01</span><div><b>Vente AUTHENTIC</b><small>Produits et devis — disponibles</small></div></div>
            <div class="journey"><span>02</span><div><b>Préparation automatique du dossier atelier</b><small>Disponible après confirmation · en attente des fichiers de conception</small></div></div>
            <div class="journey"><span>03</span><div><b>Impression, montage et pressage</b><small>À relier au circuit de production</small></div></div>
            <div class="journey"><span>04</span><div><b>Retrait, paiement, répartition</b><small>À connecter au système de caisse</small></div></div>
          </section>
        </div>
        <div class="hint"><b>Étape 3 active.</b> Confirmer une vente crée automatiquement un dossier de préparation atelier, sans double saisie. Aucun ordre d'impression ni mouvement de caisse n'est créé avant le contrôle des fichiers et l'intégration au circuit de production.</div>
      {:else if tab==='products'}
        <div class="heading"><div><small>CATALOGUE AUTHENTIC</small><h1>Produits personnalisés</h1><p>Gestion des références, prix, matières et métrage estimé.</p></div><button class="primary" on:click={addProduct}>＋ Ajouter un produit</button></div>
        <div class="toolbar"><input type="search" placeholder="Rechercher un produit ou une référence…" bind:value={filter}/><span>{shownProducts.length} produit(s)</span></div>
        {#if showProductForm}
          <form class="panel form-panel" on:submit|preventDefault={saveProduct}>
            <div class="section-head"><h2>{editingProduct?'Modifier le produit':'Nouveau produit'}</h2><button type="button" on:click={()=>showProductForm=false}>Fermer ×</button></div>
            <div class="gridfields">
              <label>Référence SKU *<input required minlength="2" maxlength="60" bind:value={productForm.sku} /></label>
              <label>Nom commercial *<input required minlength="2" maxlength="180" bind:value={productForm.title} /></label>
              <label>Catégorie<select bind:value={productForm.category}>{#each categories as category}<option>{category}</option>{/each}</select></label>
              <label>Unité<input bind:value={productForm.unit} maxlength="40"/></label>
              <label>Prix de vente / unité (DA)<input type="number" min="0" step=".01" bind:value={productForm.sale_price}/></label>
              <label>Coût boîte / unité (DA)<input type="number" min="0" step=".01" bind:value={productForm.box_cost}/></label>
              <label>Montage / unité (DA)<input type="number" min="0" step=".01" bind:value={productForm.mounting_price}/></label>
              <label>Pressage / unité (DA)<input type="number" min="0" step=".01" bind:value={productForm.pressing_price}/></label>
              <label>Métrage estimé / unité<input type="number" min="0" step=".0001" bind:value={productForm.meters_per_unit}/></label>
              <label class="wide">Description<textarea rows="3" bind:value={productForm.description}/></label>
              <label class="wide">Photo du produit (JPG, PNG, WEBP · max. 5 Mo)
                <input type="file" accept="image/jpeg,image/png,image/webp" on:change={onPhotoFile}/>
              </label>
              {#if photoPreview}<div class="wide"><img alt="Aperçu du produit" src={photoPreview} style="width:160px;height:160px;object-fit:cover;border-radius:12px;border:1px solid #45644e"/></div>{/if}
              <div class="wide hint">Les photos des produits actifs sont publiées automatiquement sur le nouveau site AUTHENTIC. Les fichiers d'impression restent privés.</div>
              <label class="checkbox"><input type="checkbox" bind:checked={productForm.active}/> Produit actif</label>
            </div>
            <div class="form-actions"><button type="button" class="outline" on:click={()=>showProductForm=false}>Annuler</button><button class="primary" disabled={saving}>{saving?'Enregistrement…':'Enregistrer le produit'}</button></div>
          </form>
        {/if}
        <div class="product-grid">
          {#each shownProducts as p}
            <article class="product-card">
              <div class="product-art">{#if p.photo_path}<img src={photoUrl(p.photo_path)} alt={p.title} loading="lazy" style="width:100%;height:100%;object-fit:cover;position:absolute;inset:0"/>{:else}◈{/if}<span style="position:relative;z-index:1">{p.category}</span></div>
              <div class="product-body">
                <div class="p-row"><code>{p.sku}</code><span class:inactive={!p.active} class="pill">{p.active?'Actif':'Désactivé'}</span></div>
                <h2>{p.title}</h2><p>{p.description||'Personnalisation sur mesure'}</p>
                <strong>{money(p.sale_price)} <small>/ {p.unit}</small></strong>
                <div class="product-actions"><button class="outline" on:click={()=>editProduct(p)}>Modifier</button><button class="outline" disabled={saving} on:click={()=>toggleProduct(p)}>{p.active?'Désactiver':'Activer'}</button></div>
              </div>
            </article>
          {:else}<div class="empty">Aucun produit. Ajoutez votre première référence AUTHENTIC.</div>{/each}
        </div>
      {:else if tab==='orders'}
        <div class="heading"><div><small>SUIVI COMMERCIAL</small><h1>Commandes AUTHENTIC</h1><p>Créer des devis et confirmer les ventes, sans toucher à la production debieb Graphic.</p></div><button class="primary" on:click={startOrder} disabled={!activeProducts.length}>＋ Nouvelle commande</button></div>
        {#if !activeProducts.length}<div class="hint">Ajoutez d'abord un produit actif dans le catalogue.</div>{/if}
        {#if showOrderForm}
          <form class="panel form-panel" on:submit|preventDefault={saveOrder}>
            <div class="section-head"><h2>Nouvelle commande — brouillon</h2><button type="button" on:click={()=>showOrderForm=false}>Fermer ×</button></div>
            <div class="gridfields">
              <label>Nom du client *<input required minlength="2" maxlength="180" bind:value={orderForm.client_name}/></label>
              <label>Téléphone<input type="tel" maxlength="40" bind:value={orderForm.client_phone}/></label>
              <label>Produit *<select required bind:value={orderForm.product_id} on:change={onProductChanged}><option value="" disabled>Choisir un produit</option>{#each activeProducts as p}<option value={p.id}>{p.title} · {p.sku}</option>{/each}</select></label>
              <label>Quantité *<input type="number" min="1" max="100000" step="1" required bind:value={orderForm.quantity} on:change={recalcQuantity}/></label>
              <label>Métrage total (m)<input type="number" min="0" step=".0001" bind:value={orderForm.meters}/></label>
              <label>Prix impression / mètre (DA)<input type="number" min="0" step=".01" bind:value={orderForm.price_per_meter}/></label>
              <label>Prix final client (DA)<input type="number" min="0" step=".01" bind:value={orderForm.sale_total}/></label>
              <label class="wide">Instructions & conception<textarea rows="3" bind:value={orderForm.notes} placeholder="Dimensions, couleurs, fichiers de conception à fournir, finitions…"/></label>
            </div>
            <div class="quote-breakdown">
              <div><span>Impression</span><b>{money(quote.printing)}</b></div><div><span>Montage</span><b>{money(quote.mounting)}</b></div>
              <div><span>Pressage</span><b>{money(quote.pressing)}</b></div><div><span>Boîtes et matières</span><b>{money(quote.boxes)}</b></div>
              <div class="sum"><span>Part estimée debieb Graphic</span><b>{money(quote.debiebPart)}</b></div>
              <div class="sum gold"><span>Marge brute estimée AUTHENTIC</span><b>{money(orderForm.sale_total-quote.debiebPart)}</b></div>
            </div>
            <div class="form-actions"><button type="button" class="outline" on:click={()=>showOrderForm=false}>Annuler</button><button class="primary" disabled={saving}>{saving?'Enregistrement…':'Créer le brouillon'}</button></div>
          </form>
        {/if}
        <div class="toolbar"><input type="search" placeholder="Rechercher client, numéro de commande…" bind:value={filter}/><select bind:value={orderFilter}><option value="all">Tous les statuts</option><option value="draft">Brouillons</option><option value="confirmed">Confirmées</option><option value="cancelled">Annulées</option></select></div>
        <section class="panel order-list">
          {#each shownOrders as o}
            <article class="order-row">
              <div class="order-main"><b>{o.code}</b><span class="pill" class:accepted={o.state==='confirmed'} class:inactive={o.state==='cancelled'}>{stages[o.state]||o.state}</span><small>{new Date(o.created_at).toLocaleDateString('fr-DZ')}</small></div>
              <div><strong>{o.client_name}</strong><small>{title(productById(o.product_id))} · {o.quantity} pièce(s) · {o.meters} m</small></div>
              <div class="order-price"><b>{money(o.sale_total)}</b><small>Atelier estimé : {money(o.production_total)}</small></div>
              {#if o.state==='draft'}<div class="order-actions"><button class="outline" disabled={saving} on:click={()=>changeOrderState(o,'confirmed')}>Confirmer</button><button class="outline danger" disabled={saving} on:click={()=>changeOrderState(o,'cancelled')}>Annuler</button></div>{/if}
            </article>
          {:else}<div class="empty">Aucune commande ne correspond à votre recherche.</div>{/each}
        </section>
      {:else if tab==='production'}
        <div class="heading"><div><small>AUTHENTIC × DEBIEB GRAPHIC</small><h1>Dossiers de préparation atelier</h1><p>Créés automatiquement à chaque confirmation de commande, avec la quantité, le métrage et les postes de fabrication.</p></div></div>
        <div class="hint"><b>Transmission préparatoire automatique.</b> Ces dossiers sont enregistrés dans Supabase, mais restent en attente des fichiers de conception et d'une validation technique. Ils ne sont pas encore des commandes d'impression dans debieb Graphic ; aucun lancement machine ni encaissement automatique n'a lieu.</div>
        <section class="metrics finance-metrics">
          <div class="metric"><span>DOSSIERS CRÉÉS</span><strong>{productionRequests.length}</strong><small>Un dossier unique par commande confirmée</small></div>
          <div class="metric"><span>FICHIERS EN ATTENTE</span><strong>{awaitingArtwork}</strong><small>Production non lancée</small></div>
        </section>
        <section class="panel order-list" aria-label="Dossiers de préparation">
          {#each productionRequests as r}
            <article class="production-row">
              <div class="production-top">
                <div><strong>{orders.find(o=>o.id===r.authentic_order_id)?.code||'AUTHENTIC'}</strong><p>{r.client_name} · {r.client_phone||'Téléphone non renseigné'}</p></div>
                <span class="pill">{r.state==='awaiting_artwork'?'Fichiers nécessaires':r.state==='ready_for_review'?'À vérifier':r.state==='transferred'?'Transféré':r.state}</span>
              </div>
              <div class="production-details">
                <span><b>{r.product_title}</b><small>SKU {r.product_sku}</small></span>
                <span><b>{r.quantity}</b><small>unités</small></span>
                <span><b>{r.meters} m</b><small>métrage prévisionnel</small></span>
                <span><b>{money(r.print_total)}</b><small>impression</small></span>
                <span><b>{money(r.mounting_total)}</b><small>montage</small></span>
                <span><b>{money(r.pressing_total)}</b><small>pressage</small></span>
                <span><b>{money(r.boxes_total)}</b><small>boîtes & matières</small></span>
                <span><b>{money(r.production_total)}</b><small>total atelier estimé</small></span>
              </div>
              {#if r.notes}<p class="production-notes">Conception : {r.notes}</p>{/if}
              <p class="production-safe">Dossier en lecture seule : la liaison aux fichiers d'impression et la validation par l'atelier seront disponibles à l'étape suivante.</p>
            </article>
          {:else}
            <div class="empty">Aucun dossier pour le moment. Confirmez une commande dans l'onglet Commandes pour créer automatiquement un dossier atelier.</div>
          {/each}
        </section>
      {:else if tab==='finance'}
        <div class="heading"><div><small>ANALYSE COMMERCIALE</small><h1>Suivi financier AUTHENTIC</h1><p>Estimations commerciales des commandes confirmées, hors paiements encaissés.</p></div></div>
        <section class="metrics finance-metrics">
          <div class="metric"><span>VENTES CONFIRMÉES</span><strong>{money(confirmedTurnover)}</strong><small>Montants facturables, non encaissés</small></div>
          <div class="metric"><span>PART ATELIER ESTIMÉE</span><strong>{money(confirmedWork)}</strong><small>Pas encore facturée par debieb</small></div>
          <div class="metric"><span>MARGE BRUTE THÉORIQUE</span><strong>{money(estimatedMargin)}</strong><small>Avant frais et taxes AUTHENTIC</small></div>
          <div class="metric"><span>REVERSÉ À AUTHENTIC</span><strong>—</strong><small>Module de caisse non connecté</small></div>
        </section>
        <div class="panel info-block"><h2>Comptabilité isolée</h2><p>Les ventes confirmées servent seulement au suivi commercial. Aucune somme n'est débitée, créditée, encaissée ou transférée dans debieb Graphic. L'intégration financière devra enregistrer séparément le paiement client, la créance AUTHENTIC, le revenu atelier et le règlement interentreprises, avec audit et idempotence.</p></div>
      {/if}
    </main>
  </div>
</div>

<style>
  .authentic-root{min-height:100vh;background:#0B110D;color:#EFF4EF;font-family:system-ui,'Segoe UI',sans-serif;}
  .topbar{height:auto;min-height:72px;border-bottom:1px solid #29392D;display:flex;align-items:center;justify-content:space-between;padding:13px 24px;gap:15px;flex-wrap:wrap;background:#101813;position:sticky;top:0;z-index:10;}
  .brand{display:flex;align-items:center;gap:12px}.brand strong{display:block;font-size:22px;letter-spacing:.08em}.brand span{display:block;font-size:11px;color:#D2B879}
  .monogram{border:2px solid #D2B879;color:#EED49C;font-size:26px;font-weight:900;width:47px;height:47px;border-radius:12px;display:grid;place-items:center}
  .top-actions{display:flex;align-items:center;gap:9px;flex-wrap:wrap}.profile{color:#A5B7A9;font-size:12px;margin-right:8px}.layout{display:flex;min-height:calc(100vh - 72px)}
  .nav{width:246px;flex-shrink:0;border-right:1px solid #24372A;background:#101812;padding:23px 12px;display:flex;flex-direction:column;gap:5px}
  .label{font-size:11px;letter-spacing:.15em;color:#879B8B;margin:0 12px 12px}
  .nav button{width:100%;display:flex;gap:12px;align-items:center;text-align:left;border-radius:11px;padding:12px 13px;color:#A4B7A8;border:1px solid transparent;background:none;cursor:pointer;font-weight:600}
  .nav button span{font-size:20px;color:#D1B778}.nav button.current{background:#29452E55;border-color:#4A8B58;color:#F6FFF6}
  .count{margin-left:auto;font-size:11px;padding:2px 6px;border-radius:30px;background:#314434}.nav-spacer{flex:1}.rail-note{border:1px solid #453C27;background:#2823164F;border-radius:14px;padding:14px}.rail-note strong{font-size:12px;color:#E5C887}.rail-note p{font-size:12px;line-height:1.6;color:#ADB5A2;margin-top:7px}
  main{flex:1;min-width:0;max-width:1600px;padding:34px 30px 70px;margin:auto}.heading{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap;margin-bottom:26px}.heading small{font-size:11px;letter-spacing:.16em;color:#D2B879;font-weight:800}.heading h1{font-size:clamp(25px,3vw,34px);margin:6px 0}.heading p{color:#A3B4A6}
  button{font:inherit;cursor:pointer;color:inherit}button:disabled{opacity:.55;cursor:not-allowed}.primary{border:0;background:#43B96A;color:#04180B;font-weight:800;border-radius:11px;padding:12px 18px}.primary:hover:not(:disabled){background:#67D48B}.outline{border:1px solid #465B4B;border-radius:10px;padding:9px 12px;background:#19241B;font-size:13px}.outline:hover:not(:disabled){border-color:#7CD59A}.metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin-bottom:22px}
  .metric{padding:20px;background:linear-gradient(145deg,#19271B,#121C15);border:1px solid #2B4430;border-radius:16px;min-height:135px}.metric>span{display:block;font-size:11px;color:#9AB8A0;letter-spacing:.05em}.metric strong{display:block;margin:13px 0 6px;font-size:28px;color:#F0F6F0;overflow-wrap:anywhere}.metric small{font-size:12px;color:#91A293}.columns{display:grid;grid-template-columns:1.25fr 1fr;gap:18px}.panel{padding:21px;border:1px solid #2C3E30;border-radius:16px;background:#141E16}.section-head{display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:18px}.section-head h2{font-size:17px}.section-head button{font-size:12px;color:#E1C27B}.recent-row{display:flex;align-items:center;justify-content:space-between;gap:13px;padding:15px 0;border-bottom:1px solid #2B3A2D}.recent-row:last-child{border:0}.recent-row small,.order-row small{display:block;color:#95A997;font-size:12px;margin-top:4px}.recent-row b{white-space:nowrap}.pill{font-size:11px;border-radius:20px;padding:4px 9px;background:#534523;color:#EDD188;white-space:nowrap}.pill.accepted{background:#245C34;color:#A4F2B6}.pill.inactive{background:#493034;color:#ECAAAA}.journey{display:flex;gap:14px;padding:14px 0;border-bottom:1px solid #2B3A2D}.journey>span{font-weight:800;color:#E4C47B}.journey small{display:block;color:#90A594;margin-top:4px}.hint,.info-block{margin-top:20px;color:#C6C8B8;line-height:1.7}.hint{background:#2A251A;border:1px solid #5B4E2D;padding:15px 18px;border-radius:12px}.hint b{color:#E6C982}
  .toolbar{display:flex;align-items:center;gap:14px;justify-content:space-between;margin:18px 0}.toolbar input{max-width:440px}.toolbar span{color:#A5B7A8;font-size:13px}
  input,select,textarea{background:#0C160E;border:1px solid #3E5240;border-radius:9px;padding:11px 12px;color:#F5FFF6;font-size:15px;min-width:0;width:100%;font-family:inherit}input:focus,select:focus,textarea:focus{outline:2px solid #67B77A}.form-panel{margin:15px 0 25px;border-color:#867044}.gridfields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}.gridfields label{display:block;color:#B8CABB;font-size:13px}.gridfields input,.gridfields select,.gridfields textarea{display:block;margin-top:7px}.gridfields .wide{grid-column:1/-1}.checkbox{display:flex!important;align-items:center;gap:9px}.checkbox input{width:auto}.form-actions{display:flex;gap:12px;justify-content:flex-end;margin-top:23px}
  .product-art{position:relative;overflow:hidden}.product-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}.product-card{overflow:hidden;background:#172219;border:1px solid #324635;border-radius:16px}.product-art{height:104px;background:radial-gradient(circle at 85% 20%,#E2C58033,transparent 60%),linear-gradient(120deg,#354733,#1B261D);display:flex;align-items:center;justify-content:space-between;padding:20px;color:#E5CC8F;font-size:36px}.product-art span{font-size:12px;color:#F1DFB3;background:#0006;border-radius:30px;padding:6px 10px}.product-body{padding:19px}.product-body h2{font-size:18px;margin:14px 0 5px}.product-body p{color:#97A99B;font-size:13px;min-height:40px}.product-body>strong{font-size:21px}.product-body>strong small{font-size:12px;color:#9FB1A2}.p-row{display:flex;justify-content:space-between;gap:8px}.p-row code{font-size:12px;color:#D6BC7C}.product-actions{display:flex;gap:9px;margin-top:17px}.product-actions button{flex:1}
  .quote-breakdown{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:20px}.quote-breakdown>div{background:#1D2B1F;border-radius:10px;padding:12px;display:flex;justify-content:space-between;gap:10px;font-size:13px}.quote-breakdown .sum{background:#205B34}.quote-breakdown .gold{background:#55441E}.quote-breakdown .gold b{color:#FFDA88}
  .production-row{padding:20px 0;border-bottom:1px solid #314335}.production-row:last-child{border-bottom:0}.production-top{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.production-top p,.production-details small{color:#A5B8A9;font-size:12px}.production-details{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:14px 0}.production-details>span{background:#1B2A1E;padding:11px;border-radius:10px;min-width:0}.production-details b,.production-details small{display:block;overflow-wrap:anywhere}.production-notes{border-left:3px solid #D7B66B;padding-left:12px;margin:10px 0;color:#D7DBC9;white-space:pre-wrap}.production-safe{font-size:12px;color:#CEB678}.order-list{padding:0 20px}.order-row{display:grid;grid-template-columns:1fr 1.3fr 1fr auto;align-items:center;gap:12px;padding:18px 0;border-bottom:1px solid #2C3B30}.order-row:last-child{border:0}.order-main{display:flex;align-items:center;flex-wrap:wrap;gap:7px}.order-main>b{font-size:13px}.order-price b{font-size:17px}.order-actions{display:flex;gap:6px}.danger{color:#F0A6A6}.finance-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.info-block p{margin-top:14px;color:#B0BCAF}.empty{padding:34px;color:#9FAFA1;text-align:center;grid-column:1/-1}.loading{color:#E5CB8F;margin-bottom:14px}.alert{border-radius:10px;padding:12px 16px;margin-bottom:14px;display:flex;justify-content:space-between;gap:10px}.bad{background:#5B2626;color:#FFCACA}.good{background:#164E28;color:#C0F9D2}.alert button{border:0;background:none;font-size:20px}
  @media(max-width:1180px){.production-details{grid-template-columns:repeat(2,minmax(0,1fr))}.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.product-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.order-row{grid-template-columns:1fr 1fr}.order-actions{justify-content:flex-end}}
  @media(max-width:850px){.layout{display:block}.nav{width:auto;padding:10px;flex-direction:row;overflow-x:auto;gap:4px;position:sticky;top:72px;z-index:9}.nav button{width:auto;white-space:nowrap;flex:0 0 auto}.nav .label,.nav-spacer,.rail-note{display:none}main{padding:22px 14px}.columns{grid-template-columns:1fr}.profile{display:none}.topbar{position:static}.nav{position:static}}
  @media(max-width:590px){.production-details{grid-template-columns:1fr 1fr}.metrics,.product-grid,.gridfields,.quote-breakdown,.finance-metrics{grid-template-columns:1fr}.order-row{grid-template-columns:1fr}.order-actions{justify-content:flex-start}.top-actions{width:100%}.topbar{padding:12px}.toolbar{flex-wrap:wrap}.toolbar input{max-width:none}.heading{align-items:stretch}.heading .primary{width:100%}}
</style>
