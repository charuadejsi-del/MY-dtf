<script>
import {onMount} from 'svelte';
import {rpc} from '../lib/sb.js';
let data=null,error='',busy=false,alive=true,fr=false;
async function load(){busy=true;error='';try{const v=await rpc('dtf_rewards_admin_summary');if(alive)data=v;}catch(e){if(alive)error='تعذّر تحميل البيانات / Chargement impossible';}finally{if(alive)busy=false;}}
onMount(()=>{load();return()=>{alive=false}});
</script>
<section dir={fr?'ltr':'rtl'} class="rewards-control">
<div class="row between"><div><small>NEXUS REWARDS CONTROL</small><h2>{fr?'Gestion des récompenses':'إدارة المكافآت'}</h2></div><button class="btn quiet sm" on:click={()=>fr=!fr}>{fr?'العربية':'Français'}</button><button class="btn sm" disabled={busy} on:click={load}>{fr?'Actualiser':'تحديث'}</button></div>
{#if error}<div class="card" role="alert">{error}</div>{/if}
{#if data}<div class="card"><b>{data.enabled?(fr?'Actif':'مفعّل'):(fr?'Désactivé — intégration financière non validée':'غير مفعّل — الربط المالي غير مكتمل')}</b><p>{data.target} · {data.discount_pct}%</p></div>
<div class="reward-kpis">{#each [[fr?'Participants':'الزبائن',data.participants],[fr?'Coupons émis':'المكافآت الموزعة',data.issued],[fr?'Disponibles':'المتاحة',data.available],[fr?'Utilisés':'المستخدمة',data.used],[fr?'Remises (DA)':'إجمالي الخصومات (دج)',data.discount_total],[fr?'À vérifier':'للمراجعة',data.review_count]] as item}<div class="card"><span>{item[0]}</span><strong>{item[1]}</strong></div>{/each}</div>
{:else if busy}<p>…</p>{/if}
</section>
<style>.rewards-control{display:grid;gap:14px}.reward-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}.reward-kpis .card{display:flex;flex-direction:column;gap:9px}.reward-kpis strong{font-size:28px;color:var(--accent2,var(--accent))}</style>