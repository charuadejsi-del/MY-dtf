<script>
import {onMount} from 'svelte';
import {rpc} from '../lib/sb.js';
import RewardsOperations from './RewardsOperations.svelte';
let data=null,error='',busy=false,alive=true,fr=false,config=null,reason='',saving=false,saved=false;
const services=[['dtf','DTF'],['uvdtf','UV DTF'],['uvtpu','UV DTF TPU']];
async function saveConfig(){
 if(saving||busy||!config||!reason.trim())return;
 saving=true;error='';saved=false;
 try{
 const args={p_target:Number(config.target),p_pct:Number(config.discount_pct),p_min_credit:Number(config.minimum_credit),p_min_use:Number(config.minimum_use),p_cap:config.discount_cap==null||config.discount_cap===''?null:Number(config.discount_cap),p_days:config.valid_days==null||config.valid_days===''?null:Number(config.valid_days),p_services:config.services,p_reason:reason.trim()};
 if(!Number.isInteger(args.p_target)||args.p_target<1||args.p_target>1000||!(args.p_pct>0&&args.p_pct<=100)||args.p_min_credit<0||args.p_min_use<0||!args.p_services.length||(args.p_cap!==null&&!(args.p_cap>0))||(args.p_days!==null&&(!Number.isInteger(args.p_days)||args.p_days<1)))throw new Error('invalid');
 await rpc('dtf_rewards_admin_settings',args);
 if(alive){reason='';saved=true;await load();}
 }catch(e){if(alive)error='تعذّر حفظ الإعدادات / Enregistrement impossible';}
 finally{if(alive)saving=false;}
}
function toggleService(id,checked){config={...config,services:checked?[...new Set([...config.services,id])]:config.services.filter(x=>x!==id)};saved=false;}

async function load(){busy=true;error='';try{const [v,c]=await Promise.all([rpc('dtf_rewards_admin_summary'),rpc('dtf_rewards_admin_config')]);if(alive){data=v;config=c;}}catch(e){if(alive)error='تعذّر تحميل البيانات / Chargement impossible';}finally{if(alive)busy=false;}}
onMount(()=>{load();return()=>{alive=false}});
</script>
<section dir={fr?'ltr':'rtl'} class="rewards-control">
<div class="row between"><div><small>NEXUS REWARDS CONTROL</small><h2>{fr?'Gestion des récompenses':'إدارة المكافآت'}</h2></div><button class="btn quiet sm" on:click={()=>fr=!fr}>{fr?'العربية':'Français'}</button><button class="btn sm" disabled={busy} on:click={load}>{fr?'Actualiser':'تحديث'}</button></div>
{#if error}<div class="card" role="alert">{error}</div>{/if}
{#if data}<div class="card"><b>{data.enabled?(fr?'Actif':'مفعّل'):(fr?'Désactivé — intégration financière non validée':'غير مفعّل — الربط المالي غير مكتمل')}</b><p>{data.target} · {data.discount_pct}%</p></div>
<div class="reward-kpis">{#each [[fr?'Participants':'الزبائن',data.participants],[fr?'Coupons émis':'المكافآت الموزعة',data.issued],[fr?'Disponibles':'المتاحة',data.available],[fr?'Utilisés':'المستخدمة',data.used],[fr?'Remises (DA)':'إجمالي الخصومات (دج)',data.discount_total],[fr?'À vérifier':'للمراجعة',data.review_count]] as item}<div class="card"><span>{item[0]}</span><strong>{item[1]}</strong></div>{/each}</div>
{:else if busy}<p>…</p>{/if}
{#if config}<form class="card" on:submit|preventDefault={saveConfig}>
<h2>{fr?'Paramètres du programme':'إعدادات برنامج المكافآت'}</h2>
<p class="muted">{fr?'Version '+config.version+' · Les avantages acquis sont conservés.':'الإصدار '+config.version+' · تُحفظ المكافآت المكتسبة سابقاً.'}</p>
<fieldset disabled={busy||saving}>
<div class="settings-grid">
<label>{fr?'Nombre de commandes':'عدد الطلبيات'}<input type="number" min="1" max="1000" step="1" required bind:value={config.target}/></label>
<label>{fr?'Remise (%)':'نسبة الخصم (%)'}<input type="number" min="0.01" max="100" step="0.01" required bind:value={config.discount_pct}/></label>
<label>{fr?'Minimum commande (DA)':'أقل مبلغ للطلبية (دج)'}<input type="number" min="0" step="0.01" required bind:value={config.minimum_credit}/></label>
<label>{fr?'Minimum utilisation (DA)':'أقل مبلغ لاستعمال الخصم (دج)'}<input type="number" min="0" step="0.01" required bind:value={config.minimum_use}/></label>
<label>{fr?'Plafond remise (facultatif)':'سقف الخصم (اختياري)'}<input type="number" min="0.01" step="0.01" bind:value={config.discount_cap}/></label>
<label>{fr?'Validité en jours (facultatif)':'مدة الصلاحية بالأيام (اختياري)'}<input type="number" min="1" step="1" bind:value={config.valid_days}/></label>
</div>
<div class="service-options">{#each services as [id,label]}<label><input type="checkbox" checked={config.services.includes(id)} on:change={e=>toggleService(id,e.currentTarget.checked)}/>{label}</label>{/each}</div>
<label>{fr?'Motif obligatoire':'سبب التعديل (إجباري)'}<textarea required maxlength="500" rows="2" bind:value={reason}></textarea></label>
<button type="submit" class="btn" disabled={saving||busy||!reason.trim()||!config.services.length}>{fr?'Enregistrer une nouvelle version':'حفظ إصدار جديد'}</button>
{#if saved}<p role="status">{fr?'Paramètres enregistrés.':'تم حفظ الإعدادات.'}</p>{/if}
</fieldset>
</form>{/if}
<RewardsOperations {fr} summary={data} onChanged={load}/>
</section>
<style>.rewards-control{display:grid;gap:14px}.reward-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}.reward-kpis .card{display:flex;flex-direction:column;gap:9px}.reward-kpis strong{font-size:28px;color:var(--accent2,var(--accent))}.settings-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px}fieldset{border:0;padding:0;display:grid;gap:14px;min-width:0}label{display:grid;gap:6px}input[type=number],textarea{width:100%;box-sizing:border-box;background:var(--card);color:var(--text);border:1px solid var(--line);border-radius:9px;padding:10px}.service-options{display:flex;flex-wrap:wrap;gap:14px}.service-options label{display:flex;align-items:center;gap:6px}</style>