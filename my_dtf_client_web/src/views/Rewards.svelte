<script>
import {onMount} from 'svelte';
import {rpc} from '../lib/sb.js';
export let param='';
let data=null,error='',loading=false,fr=false,selected=null,alive=true,opening=null,openedNow=null,openError='';
async function openCoupon(c){
 if(opening)return;opening=c.id;openError='';
 let audio=null;
 try{const Audio=window.AudioContext||window.webkitAudioContext;if(Audio){audio=new Audio();await audio.resume();}}catch(e){}
 try{const r=await rpc('dtf_rewards_open_coupon',{p_coupon:c.id});if(alive){if(r.first_opened){openedNow=c.id;if(audio?.state==='running'){const osc=audio.createOscillator(),gain=audio.createGain();osc.type='sine';osc.frequency.setValueAtTime(523.25,audio.currentTime);osc.frequency.setValueAtTime(659.25,audio.currentTime+.12);gain.gain.setValueAtTime(.05,audio.currentTime);gain.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.32);osc.connect(gain);gain.connect(audio.destination);osc.start();osc.stop(audio.currentTime+.33);const finishedAudio=audio;osc.onended=()=>finishedAudio.close().catch(()=>{});audio=null;}}data={...data,coupons:data.coupons.map(x=>x.id===c.id?{...x,opened_at:r.opened_at,code:r.code}:x)};}}
 catch(e){if(alive)openError='تعذّر فتح المكافأة / Impossible d’ouvrir la récompense';}
 finally{if(audio)audio.close().catch(()=>{});if(alive)opening=null;}
}
const labels={available:['متاحة','Disponible'],reserved:['محجوزة','Réservé'],used:['مستخدمة','Utilisé'],expired:['منتهية','Expiré'],revoked:['ملغاة','Révoqué']};
const tr=(a,b)=>fr?b:a;
async function load(){loading=true;error='';try{const d=await rpc('dtf_rewards_my_snapshot');if(alive)data=d;}catch(e){if(alive)error='تعذّر تحميل المكافآت / Impossible de charger les récompenses';}finally{if(alive)loading=false;}}
onMount(()=>{load();return()=>{alive=false}});
$: target=Math.max(1,Math.min(1000,Number(data?.target)||30));
$: progress=Math.max(0,Math.min(target,Number(data?.progress)||0));
$: pct=Math.round(progress*100/target);
</script>
<section class="reward-page" dir={fr?'ltr':'rtl'}>
<div class="row between"><a href="#/">‹ {fr?'Accueil':'الرئيسية'}</a><button class="btn quiet sm" on:click={()=>fr=!fr}>{fr?'العربية':'Français'}</button></div>
<div class="hero"><div class="eyebrow">NEXUS REWARDS CENTER</div><h1>{fr?'Centre de récompenses':'مركز المكافآت'}</h1><svg class="reward-chest" viewBox="0 0 150 125" aria-hidden="true"><ellipse cx="75" cy="112" rx="61" ry="8" fill="#05140c" opacity=".55"/><path d="M20 48L35 24h85l16 24v53l-15 10H35l-15-10Z" fill="#174f35" stroke="#74c99b" stroke-width="2"/><path d="M20 48h101v63H35l-15-10Z" fill="#206d47"/><path d="M121 48l15-11v64l-15 10Z" fill="#103d2a"/><path d="M20 48l15-24h85l16 13-15 11Z" fill="#67bc8b" stroke="#b2e6c7" stroke-width="1.5"/><path d="M20 58h101l15-11M35 24l-4 24v53M105 24l-2 24v63" fill="none" stroke="#a6dbbb" stroke-width="7" opacity=".7"/><rect x="62" y="48" width="24" height="26" rx="6" fill="#d8f1df"/><rect x="71" y="55" width="6" height="12" rx="3" fill="#246140"/><path d="M15 15v12m-6-6h12M137 8v16m-8-8h16" stroke="#9bdfb8" stroke-width="2" stroke-linecap="round"/></svg><strong>{data?.discount_pct??20}%</strong><p>{fr?'Terminez vos commandes et obtenez des récompenses exclusives.':'أكمل طلبياتك واجمع المكافآت واحصل على خصومات حصرية.'}</p></div>
{#if error}<div class="card" role="alert">{error}</div><button class="btn" on:click={load}>{fr?'Réessayer':'إعادة المحاولة'}</button>
{:else if loading&&!data}<p>{fr?'Chargement…':'جاري التحميل…'}</p>
{:else if data}
{#if !data.enabled}<div class="card preview-note">{fr?'Aperçu du programme : les commandes ne sont pas encore comptabilisées et les coupons ne sont pas utilisables.':'معاينة البرنامج: لا تُحتسب الطلبيات ولا تُستعمل القسائم قبل التفعيل.'}</div>{/if}
<div class="card"><div class="row between"><b>{progress} / {target}</b><b>{pct}%</b></div><progress value={progress} max={target}></progress><p>{fr?('Commandes restantes : '+data.remaining):('بقيت '+data.remaining+' طلبية للحصول على خصم '+data.discount_pct+'%')}</p>
<div class="tiles">{#each Array.from({length:target},(_,i)=>i) as i}<button type="button" class:done={i<progress} class:next={i===progress} disabled={i>=progress} on:click={()=>selected=data.credits?.[i]??null}>{i<progress?'✓':i===target-1?'🎁':i+1}</button>{/each}</div>
{#if selected}<p>{fr?'Montant':'المبلغ'}: {selected.amount} DA · {new Date(selected.credited_at).toLocaleDateString()}</p>{/if}</div>
<div class="card"><h2>{fr?'Portefeuille':'محفظة المكافآت'}</h2>{#if openError}<p role="alert">{openError}</p>{/if}{#each data.coupons??[] as c(c.id)}<div class="coupon" class:opened={openedNow===c.id}><b>{c.discount_pct}% · {labels[c.status]?.[fr?1:0]??c.status}</b>{#if data.enabled&&c.status==='available'&&!c.opened_at}<button class="btn" disabled={opening!==null} on:click={()=>openCoupon(c)}>🎁 {fr?'Ouvrir mon cadeau':'افتح هديتك'}</button>{:else}<code dir="ltr">{c.code}</code>{/if}{#if c.expires_at}<small>{fr?'Expiration':'الصلاحية'}: {new Date(c.expires_at).toLocaleDateString()}</small>{/if}</div>{:else}<p>{fr?'Aucun coupon':'لا توجد مكافآت بعد'}</p>{/each}</div>
<div class="card"><h2>{fr?'Cycles terminés':'الدورات المكتملة'}</h2>{#each data.cycles??[] as c(c.cycle_no)}<p>#{c.cycle_no} · {c.target} · {new Date(c.completed_at).toLocaleDateString()}</p>{:else}<p>—</p>{/each}</div>
{#if data.enabled}<a class="btn block" href="#/new">{fr?'Nouvelle commande':'طلبية جديدة'}</a>{/if}
{/if}
</section>
<style>
.reward-page{display:grid;gap:14px;max-width:680px;margin:auto}.hero{padding:24px;text-align:center;background:radial-gradient(ellipse at top,var(--accent-soft),var(--card));border:1px solid var(--accent-line);border-radius:22px}.hero h1{margin:8px 0}.eyebrow{font-size:11px;letter-spacing:2px;color:var(--accent2)}.hero strong{font-size:52px;color:var(--accent3)}.gift{font-size:58px;filter:drop-shadow(0 12px 9px #0006)}.tiles{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:7px}.tiles button{aspect-ratio:1;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--muted)}.tiles .done{background:var(--accent-soft);color:var(--accent3);border-color:var(--accent-line);cursor:pointer}.tiles .next{outline:2px solid var(--accent2)}progress{width:100%;accent-color:var(--accent2)}.coupon{display:flex;flex-direction:column;gap:5px;padding:12px 0;border-bottom:1px solid var(--line)}code{overflow-wrap:anywhere}
.opened{animation:rewardGlow .65s ease-out}@keyframes rewardGlow{0%{transform:scale(.96);opacity:.55}60%{transform:scale(1.015);box-shadow:0 0 22px var(--accent-soft)}100%{transform:scale(1);opacity:1}}@media(prefers-reduced-motion:reduce){.opened{animation:none}}.reward-chest{width:170px;max-width:55%;margin:8px auto;display:block;filter:drop-shadow(0 12px 9px #0005)}.hero{background:radial-gradient(ellipse at top,#285c40,transparent 85%),#102b20;color:#e4f5eb;border:1px solid #39815a}.hero strong{color:#b1e5c4}.preview-note{border-inline-start:3px solid var(--accent2)}.tiles button{font-weight:700}.tiles .next{outline-offset:2px}</style>