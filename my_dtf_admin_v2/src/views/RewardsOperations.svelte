<script>
import {onMount} from 'svelte';
import {rpc} from '../lib/sb.js';
export let fr=false;
export let section=2;
export let summary=null;
export let onChanged=()=>{};
let catalog={campaigns:[],coupons:[],reviews:[]},busy=false,error='',notice='',alive=true;
let query='',matches=[],customer=null,preview=null,reason='',awardReason='',campaignReason='',label='',starts='',ends='',target=30,pct=20,groupCode='',rewardGroup=null;
let requests={};
const tr=(f,a)=>fr?f:a;
const date=x=>x?new Date(x).toLocaleString(fr?'fr-FR':'ar-DZ'):'—';
function req(key,args){const signature=JSON.stringify(args);if(requests[key]?.signature!==signature)requests[key]={signature,id:crypto.randomUUID()};return requests[key].id;}
async function load(){const c=await rpc('dtf_rewards_admin_catalog',{p_client:customer?.id??null});if(alive)catalog=c;}
async function run(fn){if(busy)return;busy=true;error='';notice='';try{await fn();}catch(e){if(alive)error=e?.message||'Opération impossible / تعذّر تنفيذ العملية';}finally{if(alive)busy=false;}}
async function search(){await run(async()=>{const rows=await rpc('dtf_rewards_admin_clients',{p_query:query.trim()});if(alive)matches=rows;});}
async function choose(c){customer=c;preview=null;await run(load);}
async function refresh(){await load();await onChanged();}
async function campaign(){await run(async()=>{const args={p_label:label.trim(),p_starts:new Date(starts).toISOString(),p_ends:new Date(ends).toISOString(),p_target:Number(target),p_pct:Number(pct),p_reason:campaignReason.trim()};await rpc('dtf_rewards_campaign_create',{...args,p_request:req('campaign',args)});delete requests.campaign;label='';campaignReason='';notice='✓';await refresh();});}
async function award(){await run(async()=>{const args={p_client:customer.id,p_reason:awardReason.trim()};await rpc('dtf_rewards_admin_award',{...args,p_request:req('award',args)});delete requests.award;awardReason='';notice='✓';await refresh();});}
async function action(name,args){await run(async()=>{await rpc(name,{...args,p_reason:reason.trim()});reason='';notice='✓';await refresh();});}
onMount(()=>{run(load);return()=>{alive=false};});
</script>
<div class="operations">
{#if error}<p role="alert" class="red">{error}</p>{/if}
{#if notice}<p role="status" class="green">{notice} {fr?'Opération enregistrée':'تم تسجيل العملية'}</p>{/if}
<section class="card">
<label for="reward-reason">{fr?'Motif de l’action (obligatoire)':'سبب الإجراء (إجباري)'}</label><input id="reward-reason" bind:value={reason} maxlength="500" disabled={busy}/>
{#if section===4}<h2>{fr?'Activation et contrôles':'التفعيل والرقابة'}</h2>
<p>{summary?.financial_ready?(summary?.enabled?(fr?'Actif':'مفعّل'):(fr?'En pause':'متوقف')):(fr?'Activation bloquée : validation financière finale requise.':'التفعيل محجوب حتى اعتماد الاختبارات المالية النهائية.')}</p>
<button class="btn" disabled={busy||!reason.trim()||(!summary?.enabled&&!summary?.financial_ready)} on:click={()=>action('dtf_rewards_admin_set_enabled',{p_enabled:!summary.enabled})}>{summary?.enabled?(fr?'Mettre en pause':'إيقاف مؤقت'):(fr?'Activer':'تفعيل')}</button>{/if}
</section>
{#if section===2}<form class="card" on:submit|preventDefault={campaign}>
<h2>{fr?'Campagnes promotionnelles':'الحملات الترويجية'}</h2>
<p class="muted">{fr?'Les cycles déjà ouverts conservent leurs conditions.':'تحتفظ الدورات المفتوحة بشروطها السابقة.'}</p>
<label>{fr?'Nom de la campagne':'اسم الحملة'}<input required maxlength="120" bind:value={label}/></label>
<div class="fields"><label>{fr?'Début (heure locale)':'البداية (التوقيت المحلي)'}<input required type="datetime-local" bind:value={starts}/></label><label>{fr?'Fin (heure locale)':'النهاية (التوقيت المحلي)'}<input required type="datetime-local" bind:value={ends}/></label><label>{fr?'Commandes':'الطلبيات'}<input type="number" min="1" max="1000" required bind:value={target}/></label><label>{fr?'Remise %':'نسبة الخصم'}<input type="number" min=".01" max="100" step=".01" required bind:value={pct}/></label></div>
<label>{fr?'Motif':'السبب'}<input required maxlength="500" bind:value={campaignReason}/></label>
<button type="submit" class="btn" disabled={busy||!label.trim()||!starts||!ends||!campaignReason.trim()}>{fr?'Programmer':'برمجة الحملة'}</button>
{#each catalog.campaigns||[] as c(c.id)}<div class="entry"><b>{c.label} · {c.target} / {c.discount_pct}%</b><small>{date(c.starts_at)} — {date(c.ends_at)} · {c.status}</small>{#if ['active','scheduled'].includes(c.status)}<button type="button" class="btn quiet sm" disabled={busy||!reason.trim()} on:click={()=>action('dtf_rewards_campaign_cancel',{p_campaign:c.id})}>{fr?'Annuler (motif ci-dessus)':'إلغاء (السبب أعلاه)'}</button>{/if}</div>{/each}
</form>{/if}
{#if section===3}<section class="card">
<h2>{fr?'Récompenses individuelles':'مكافآت الزبائن'}</h2>
<form class="fields" on:submit|preventDefault={search}><label>{fr?'Nom ou code client':'اسم أو رمز الزبون'}<input bind:value={query} minlength="2" required/></label><button class="btn" disabled={busy||query.trim().length<2}>{fr?'Rechercher':'بحث'}</button></form>
{#each matches as c(c.id)}<button class="btn quiet" disabled={busy} on:click={()=>choose(c)}>{c.full_name||c.client_code} · {c.client_code||''}</button>{/each}
{#if customer}<b>{customer.full_name||customer.client_code}</b>
<button class="btn quiet" disabled={busy} on:click={()=>run(async()=>{preview=await rpc('dtf_rewards_historical_preview',{p_client:customer.id});})}>{fr?'Vérifier les anciennes commandes':'معاينة الطلبيات القديمة'}</button>
{#if preview}<p>{fr?'Commandes historiques éligibles, sans attribution automatique :':'الطلبيات القديمة المؤهلة دون منح آلي:'} {preview.eligible_orders}</p>{/if}
<label>{fr?'Motif du cadeau exceptionnel':'سبب الهدية الاستثنائية'}<input maxlength="500" bind:value={awardReason}/></label>
<button class="btn" disabled={busy||!summary?.enabled||!summary?.financial_ready||!awardReason.trim()} on:click={award}>{fr?'Accorder une récompense':'منح مكافأة'}</button>
<button class="btn quiet" disabled={busy} on:click={()=>choose(null)}>{fr?'Tous les clients':'كل الزبائن'}</button>
{/if}
{#each catalog.coupons||[] as c(c.id)}<div class="entry"><b>{c.full_name||c.client_id} · {c.discount_pct}% · {c.status}</b><small>{date(c.issued_at)} {c.manual?(fr?'· Manuel':'· استثنائية'):''}</small>{#if c.status==='available'}<button class="btn quiet sm" disabled={busy||!reason.trim()} on:click={()=>action('dtf_rewards_admin_revoke',{p_coupon:c.id})}>{fr?'Révoquer (motif ci-dessus)':'إلغاء القسيمة (السبب أعلاه)'}</button>{/if}</div>{:else}<p class="muted">{fr?'Aucun coupon':'لا توجد قسائم'}</p>{/each}
</section>{/if}
{#if section===5}<section class="card"><h2>{fr?'Libération d’une remise de groupe':'تحرير قسيمة المجموعة'}</h2><p class="muted">{fr?'Uniquement avant paiement et facturation.':'فقط قبل أي دفع أو إصدار فاتورة.'}</p><input bind:value={groupCode} placeholder="MG123"/><button class="btn quiet" disabled={busy||!/^MG[0-9]{1,18}$/.test(groupCode.trim().toUpperCase())} on:click={()=>run(async()=>{rewardGroup=await rpc('dtf_group_by_code',{p_code:groupCode.trim().toUpperCase()});})}>{fr?'Rechercher':'بحث'}</button>{#if rewardGroup}<p>{rewardGroup.code} · {rewardGroup.reward_status||'—'} · {rewardGroup.reward_discount_amount||0} DA</p>{#if ['reserved','allocated'].includes(rewardGroup.reward_status)}<button class="btn danger" disabled={busy||!reason.trim()} on:click={()=>{if(confirm(fr?'Libérer la remise et restaurer le montant brut ?':'تحرير القسيمة وإرجاع السعر الأصلي؟'))run(async()=>{rewardGroup=await rpc('dtf_rewards_admin_release_group',{p_group:rewardGroup.id,p_reason:reason.trim()});reason='';notice='✓';await refresh();});}}>{fr?'Libérer la remise':'تحرير القسيمة'}</button>{/if}{/if}</section><section class="card"><h2>{fr?'Dossiers à examiner':'حالات للمراجعة'}</h2>{#each catalog.reviews||[] as r(r.id)}<div class="entry"><b>{r.reason}</b><small>{date(r.created_at)} · {r.details?.order_id||r.client_id||''}</small></div>{:else}<p class="muted">—</p>{/each}</section>{/if}
</div>
<style>.operations{display:grid;gap:14px}.operations section,.operations form{display:grid;gap:10px}.fields{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(150px,1fr))}label{display:grid;gap:5px}.entry{display:grid;gap:6px;padding:12px 0;border-bottom:1px solid var(--line)}.entry small{overflow-wrap:anywhere}</style>