<script>
  import { t as _t, lang } from '../lib/i18n.js';
import {onMount} from 'svelte';
import {view} from '../lib/view.js';
import {inkOf} from '../lib/scene.js';
import {da,num,date} from '../lib/fmt.js';
import Sheet from '../components/Sheet.svelte';
let more=false;
import {rpc} from '../lib/sb.js';
import {readRewards,rewardsChanged,rewardTick} from '../lib/rewardReads.js';
export let param='';
let data=null,error='',loading=false,fr=lang==='fr',selected=null,alive=true,opening=null,openedNow=null,openError='',reveal=null;
async function openCoupon(c){
 if(opening)return;opening=c.id;openError='';
 let audio=null;
 try{const Audio=window.AudioContext||window.webkitAudioContext;if(Audio){audio=new Audio();await audio.resume();}}catch(e){}
 try{const r=await rpc('dtf_rewards_open_coupon',{p_coupon:c.id});rewardsChanged();if(alive){if(r.first_opened){openedNow=c.id;reveal=c.discount_pct;if(audio?.state==='running'){const osc=audio.createOscillator(),gain=audio.createGain();osc.type='sine';osc.frequency.setValueAtTime(523.25,audio.currentTime);osc.frequency.setValueAtTime(659.25,audio.currentTime+.12);gain.gain.setValueAtTime(.05,audio.currentTime);gain.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.32);osc.connect(gain);gain.connect(audio.destination);osc.start();osc.stop(audio.currentTime+.33);const finishedAudio=audio;osc.onended=()=>finishedAudio.close().catch(()=>{});audio=null;}}data={...data,coupons:data.coupons.map(x=>x.id===c.id?{...x,opened_at:r.opened_at,code:r.code}:x)};}}
 catch(e){if(alive)openError=_t('تعذّر فتح المكافأة / Impossible d’ouvrir la récompense');}
 finally{if(audio)audio.close().catch(()=>{});if(alive)opening=null;}
}
const labels={available:[_t('متاحة'),'Disponible'],reserved:[_t('محجوزة'),'Réservé'],used:[_t('مستخدمة'),'Utilisé'],expired:[_t('منتهية'),'Expiré'],revoked:[_t('ملغاة'),'Révoqué']};
async function load(){loading=true;error='';try{const d=await readRewards();if(alive)data=d;}catch(e){if(alive)error=_t('تعذّر تحميل المكافآت / Impossible de charger les récompenses');}finally{if(alive)loading=false;}}
let emailPreference=null,emailBusy=false,emailError=false;
async function loadEmailPreference(){try{const p=await rpc('dtf_rewards_email_preference');if(alive){emailPreference=p;emailError=false;}}catch(_){if(alive)emailError=true;}}
async function toggleEmail(){if(emailBusy||!emailPreference)return;emailBusy=true;emailError=false;try{const p=await rpc('dtf_rewards_email_set',{p_enabled:!emailPreference.opted_in});if(alive)emailPreference=p;}catch(_){if(alive)emailError=true;}finally{if(alive)emailBusy=false;}}
onMount(()=>{const unsub=rewardTick.subscribe(()=>load());loadEmailPreference();return()=>{alive=false;unsub();}});
$: target=Math.max(1,Math.min(1000,Number(data?.target)||30));
$: progress=Math.max(0,Math.min(target,Number(data?.progress)||0));
$: left=Math.max(0,target-progress);
$: gifts=(data?.coupons||[]).filter(c=>c.status==='available');
$: past=(data?.coupons||[]).filter(c=>c.status!=='available');
</script>
<svelte:window on:keydown={e=>{if(e.key==='Escape')reveal=null}}/>
<div class="ink" class:wide={$view.wide}>
  <div class="pic" aria-hidden="true"><img src={inkOf(data?.enabled === false ? 0 : progress / target)} alt="" draggable="false" /></div>
  <section class="vs in">
    {#if error}<h1>{error}</h1><button class="b go act" on:click={load}>{_t`إعادة المحاولة`}</button>
    {:else if !data}<div class="spinner"></div>
    {:else}
      <p class="n"><b>{num(progress)}</b><span>{_t`من ${num(target)} طلبية`}</span></p>
      <h1>{!data.enabled ? _t('البرنامج غير مفعّل حالياً') : left === 0 ? _t('امتلأ الحبر') : left === 1 ? _t('بقيت طلبية واحدة ليمتلئ الحبر') : left === 2 ? _t('بقيت طلبيتان ليمتلئ الحبر') : left > 10 ? _t`بقيت ${num(left)} طلبية ليمتلئ الحبر` : _t`بقيت ${num(left)} طلبيات ليمتلئ الحبر`}</h1>
      {#if +data.minimum_credit > 0}<p class="r">{_t`كل طلبية بمبلغ ${da(data.minimum_credit)} أو أكثر تضيف قطرة`}</p>{/if}
      <div class="g dim gain"><b dir="ltr">{num(+(data.discount_pct ?? 0))}%</b><span>{_t`خصم على طلبية تختارها، يُفتح عند الامتلاء`}</span></div>
      {#each gifts as c (c.id)}<div class="sun gift" class:opened={openedNow === c.id}><b dir="ltr">−{num(+c.discount_pct)}%</b><span>{c.opened_at ? _t('جاهزة، تختارها عند تأكيد طلبيتك') : _t('هديتك وصلت')}{#if c.expires_at}<small>{_t`صالحة حتى ${date(c.expires_at)}`}</small>{/if}</span>{#if data.enabled && !c.opened_at}<button class="b" disabled={opening !== null} on:click={() => openCoupon(c)}>{_t`افتحها`}</button>{/if}</div>{/each}
      {#if openError}<p class="r" role="alert">{openError}</p>{/if}
      <div class="btns"><a class="b go act" href="#/">{_t`اطبع الآن`}</a><button class="b g half act" on:click={() => (more = true)}>{_t`التفاصيل`}</button></div>
    {/if}
  </section>
</div>
{#if more && data}<Sheet title={_t`المكافآت`} on:close={() => (more = false)}><div class="vs list0">
  <div class="card"><h3>{_t`الطلبيات المحسوبة`}</h3>{#each (data.credits || []).slice().reverse().slice(0, 30) as c}<p class="kv"><span>{date(c.credited_at)}</span><b>{da(c.amount)}</b></p>{:else}<p class="small">{_t`لا شيء بعد.`}</p>{/each}</div>
  {#if past.length}<div class="card"><h3>{_t`القسائم السابقة`}</h3>{#each past as c (c.id)}<p class="kv"><span dir="ltr">{c.code || ''} −{num(+c.discount_pct)}%</span><b>{labels[c.status]?.[fr ? 1 : 0] ?? c.status}</b></p>{/each}</div>{/if}
  {#if data.cycles?.length}<div class="card"><h3>{_t`الدورات المكتملة`}</h3>{#each data.cycles as c (c.cycle_no)}<p class="kv"><span>{_t`${num(c.target)} طلبية`}</span><b>{date(c.completed_at)}</b></p>{/each}</div>{/if}
  {#if emailPreference?.available}<div class="card"><p class="kv"><span>{_t`رسالة عند كل مكافأة جديدة`}</span><button class="btn quiet sm" aria-pressed={emailPreference.opted_in} disabled={emailBusy} on:click={toggleEmail}>{emailPreference.opted_in ? _t('إيقاف') : _t('اشتراك')}</button></p>{#if emailError}<p class="small" role="alert">{_t`تعذّر تحميل أو حفظ التفضيل.`}</p>{/if}</div>{/if}
</div></Sheet>{/if}
{#if reveal !== null}<div class="veil" role="presentation" on:click={() => (reveal = null)}></div><div class="rev" role="dialog" aria-modal="true" aria-label={_t`تهانينا`}><b dir="ltr">−{num(Number(reveal))}%</b><h2>{_t`تهانينا!`}</h2><p>{_t`مكافأتك الآن في محفظتك. اخترها عند طلبية مؤهلة.`}</p><button class="b go act" on:click={() => (reveal = null)}>{_t`متابعة`}</button></div>{/if}
<style>
  .ink { position: absolute; inset: 0; } .pic { position: absolute; inset: 0; } .pic img { width: 100%; height: 100%; object-fit: cover; object-position: 0 50%; transform: scale(1.07); transform-origin: 0 0; }
  section { position: absolute; right: 4.5rem; top: 8.125rem; bottom: 2.5rem; width: 43.75rem; } .n { display: flex; align-items: baseline; gap: 1rem; margin: 0; } .n b { font-size: 11.25rem; font-weight: 800; line-height: .95; letter-spacing: -.04em; } .n span { font-size: 2.375rem; font-weight: 600; color: #D2E6D7; }
  h1 { margin: 1.5rem 0 0; font-size: 2.75rem; font-weight: 800; line-height: 1.35; } .r { margin: .5rem 0 0; font-size: 1.25rem; color: #D2E6D7; }
  .gain { display: flex; align-items: center; gap: 1.5rem; margin-top: 2.125rem; padding: 1.375rem 2rem; border-radius: 3rem; } .gain b { font-size: 3.375rem; font-weight: 800; line-height: 1; color: #FFD24D; } .gain span { font-size: 1.25rem; font-weight: 600; line-height: 1.5; }
  .gift { display: flex; align-items: center; gap: 1.375rem; margin-top: .875rem; padding: 1rem 1.125rem 1rem 1.125rem; padding-inline-start: 2rem; border-radius: 3rem; } .gift > b { font-size: 2.75rem; font-weight: 800; line-height: 1; } .gift span { flex: 1; font-size: 1.1875rem; font-weight: 700; line-height: 1.4; } .gift small { display: block; font-size: .875rem; font-weight: 500; } .gift button { height: 3.75rem; padding: 0 1.875rem; border-radius: 1.875rem; background: #2B1D00; color: #fff; font-size: 1.125rem; font-weight: 700; } .opened { animation: lIn .6s cubic-bezier(.2,1.3,.3,1); }
  .btns { display: flex; gap: .75rem; margin-top: 1.625rem; } .act { display: grid; place-items: center; height: 4.5rem; padding: 0 2.75rem; border-radius: 2.25rem; color: #fff; font-size: 1.25rem; font-weight: 700; }
  .list0 { flex: 1; min-height: 0; margin: 0 -.625rem; padding: 2px .625rem; display: grid; gap: .875rem; align-content: start; } .list0 h3 { margin: 0 0 .5rem; font-size: 1.1875rem; } .kv { display: flex; justify-content: space-between; align-items: center; gap: .75rem; margin: 0; padding: .375rem 0; font-size: 1.0625rem; } .kv span { color: #D2E6D7; } .small { margin: 0; font-size: .9375rem; color: #D2E6D7; }
  .rev { position: absolute; z-index: 62; left: 50%; top: 50%; width: min(32.5rem, calc(100% - 1.75rem)); padding: 2.875rem 2.25rem 2.25rem; border-radius: 3.5rem; background: #0A2013; text-align: center; transform: translate(-50%, -50%); box-shadow: inset 1.5px 1.5px 1px -1px rgba(255,255,255,.7), 0 40px 90px rgba(0,0,0,.6); animation: rv .5s cubic-bezier(.25,1.6,.4,1); } @keyframes rv { from { opacity: 0; transform: translate(-50%, -50%) scale(.7); } } .rev b { display: block; font-size: 7.5rem; font-weight: 800; line-height: 1; color: #FFD24D; } .rev h2 { margin: .875rem 0 .25rem; font-size: 2.125rem; } .rev p { margin: 0 0 1.5rem; font-size: 1.125rem; color: #D2E6D7; } .rev .act { width: 100%; }
  .ink:not(.wide) { background: #04100A; } .ink:not(.wide) .pic { inset: 0 0 auto; height: 26.875rem; } .ink:not(.wide) .pic img { width: auto; max-width: none; height: 100%; position: absolute; left: 50%; transform: translateX(-28.4%); } .ink:not(.wide) .pic::after { content: ''; position: absolute; inset: 55% 0 0; background: linear-gradient(transparent, #04100A); }
  .ink:not(.wide) section { inset: 0; width: auto; max-width: 35rem; margin-inline: auto; padding: calc(24.375rem + env(safe-area-inset-top)) 1.125rem calc(6.875rem + env(safe-area-inset-bottom)); } .ink:not(.wide) .n b { font-size: 5.75rem; } .ink:not(.wide) .n span { font-size: 1.3125rem; } .ink:not(.wide) h1 { margin-top: .625rem; font-size: 1.625rem; } .ink:not(.wide) .r { font-size: .9375rem; } .ink:not(.wide) .gain { margin-top: 1.125rem; padding: 1rem 1.5rem; } .ink:not(.wide) .gain b { font-size: 2.375rem; } .ink:not(.wide) .gain span { font-size: 1rem; } .ink:not(.wide) .gift { gap: .875rem; padding-inline-start: 1.5rem; } .ink:not(.wide) .gift > b { font-size: 2rem; } .ink:not(.wide) .gift span { font-size: .9375rem; } .ink:not(.wide) .gift button { height: 3.125rem; padding: 0 1.25rem; font-size: 1rem; } .ink:not(.wide) .btns .act { flex: 1; height: 3.75rem; padding: 0 .75rem; font-size: 1.125rem; }
</style>
