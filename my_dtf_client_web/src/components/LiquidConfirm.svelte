<script>
  import { t as _t } from '../lib/i18n.js';
 import {tick} from 'svelte';
 import {springSplit} from '../lib/liquidPhysics.js';
 export let label=_t('تأكيد');
 export let question=_t('هل تريد المتابعة؟');
 export let disabled=false;
 export let busy=false;
 export let onConfirm=async()=>false;
 export let danger=false;
 export let autoOpen=false;
 export let onCancel=null;
 let phase='idle',pending=false,trigger,cancelButton;
 async function open(){if(disabled||busy||pending)return;phase='split';await tick();cancelButton?.focus();}
 async function cancel(){if(pending||busy)return;phase='idle';if(onCancel){onCancel();return;}await tick();trigger?.focus();}
 import {onMount} from 'svelte';
 onMount(()=>{if(autoOpen)open();});
 async function run(){
  if(disabled||busy||pending||phase!=='split')return;
  pending=true;phase='working';
  try{phase=await onConfirm()===true?'success':'idle';}catch{phase='idle';}
  finally{pending=false;}
 }
 $: if(disabled&&!pending&&phase==='split')phase='idle';
</script>
<div class="fusion-confirm" class:danger on:keydown={e=>{if(e.key==='Escape'&&phase==='split'){e.stopPropagation();cancel();}}} role="group" aria-label={question}>
 {#if phase==='split'}<p class="fusion-question">{question}</p>{/if}
 <div class="fusion-control" class:split={phase==='split'} class:danger>
 <svg class="fusion-skin" viewBox="0 0 336 68" preserveAspectRatio="none" use:springSplit={phase==='split'} aria-hidden="true">
  <path data-neck fill="#2FA463"/>
  <path data-lobe="left" fill="#23633e" stroke="#5CC98A" stroke-width="1"/>
  <path data-lobe="right" fill="#23633e" stroke="#5CC98A" stroke-width="1"/>
  <path data-red fill="#70313c" stroke="#F05A5A" stroke-width="1"/>
 </svg>
 <div class="fusion-optics" aria-hidden="true"></div>
 {#if phase==='split'}
 <div class="fusion-split">
  <button class="fusion-choice fusion-no" type="button" bind:this={cancelButton} on:click={cancel} disabled={busy||pending}><span aria-hidden="true">×</span> {_t`إلغاء`}</button>
  <button class="fusion-choice fusion-yes" type="button" on:click={run} disabled={disabled||busy||pending}><span aria-hidden="true">✓</span> {_t`تأكيد`}</button>
 </div>
 {:else}
 <button class="fusion-trigger" class:working={phase==='working'||busy} class:success={phase==='success'} type="button" bind:this={trigger} on:click={open} disabled={disabled||busy||pending||phase==='success'}>
  <span class="fusion-shine" aria-hidden="true"></span>
  <span aria-hidden="true" class="fusion-mark">{phase==='success'?'✓':phase==='working'||busy?'':'✓'}</span>
  <span>{phase==='success'?_t('تم التأكيد'):phase==='working'||busy?_t('جارٍ التحقق…'):label}</span>
 </button>
 {/if}
 </div>
</div>
<style>
 .fusion-confirm{min-width:0;flex:1 1 180px;max-width:100%;}
 .fusion-question{font-size:12px;color:var(--muted);margin:0 0 6px;text-align:center}
 .fusion-trigger,.fusion-choice{position:relative;isolation:isolate;overflow:hidden;min-height:46px;border-radius:999px;padding:10px 13px;border:1px solid #5CC98A99;color:#eefcf3;font-weight:700;cursor:pointer;background:radial-gradient(ellipse at 45% 0%,#A8E2BF44,transparent 70%),linear-gradient(145deg,#276540,#163f29);box-shadow:0 6px 18px #0004,inset 0 1px 0 #ffffff35,0 0 12px #2FA46325;display:flex;align-items:center;justify-content:center;gap:7px;transition:transform .2s cubic-bezier(.2,.8,.2,1),opacity .2s;min-width:0}
 .fusion-control{position:relative;min-height:58px;isolation:isolate;display:grid;align-items:stretch}
 .fusion-skin{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;filter:drop-shadow(0 4px 8px #0005);z-index:-2}
 .fusion-optics{position:absolute;inset:7px 7px 9px;border-radius:999px;pointer-events:none;z-index:-1;background:radial-gradient(ellipse at 40% 0%,#ffffff32,transparent 65%);box-shadow:inset 0 1px 0 #ffffff35}
 .fusion-control.split .fusion-optics{opacity:0}
 .fusion-control:not(.split) .fusion-skin [data-red]{opacity:0}
 .fusion-control.danger:not(.split) .fusion-skin [data-lobe]{fill:#70313c;stroke:#F05A5A}
 .fusion-control .fusion-trigger,.fusion-control .fusion-choice{background:transparent;border:0;box-shadow:none;min-height:58px}
 .fusion-control .fusion-split{gap:7%;padding-inline:2%;animation:none}
 .fusion-control .fusion-choice{animation:blob .45s cubic-bezier(.2,.75,.22,1.1) both}
 .fusion-trigger{width:100%}.fusion-trigger:active,.fusion-choice:active{transform:scale(.94)}
 .fusion-trigger:focus-visible,.fusion-choice:focus-visible{outline:2px solid #A8E2BF;outline-offset:3px}
 .fusion-trigger:disabled:not(.working):not(.success),.fusion-choice:disabled{opacity:.5;cursor:default}
 .fusion-split{position:relative;display:grid;grid-template-columns:1fr 1fr;gap:8px;animation:split .45s cubic-bezier(.16,.9,.27,1.1) both}
 .fusion-bridge{position:absolute;z-index:0;pointer-events:none;top:50%;left:50%;width:30%;height:24px;border-radius:45% 55% 46% 54%;background:linear-gradient(90deg,#70313c,#2FA463);transform:translate(-50%,-50%);animation:bridge .45s cubic-bezier(.2,.8,.2,1) both}
 @keyframes bridge{0%{transform:translate(-50%,-50%) scale(1.4,1.4);opacity:1}45%{transform:translate(-50%,-50%) scale(1,.6);opacity:1}100%{transform:translate(-50%,-50%) scale(.05,0);opacity:0}}
 .fusion-choice{z-index:1}
 .fusion-choice{animation:blob .45s cubic-bezier(.2,.75,.22,1.1) both}.fusion-choice span,.fusion-mark{font-size:20px;line-height:1}
 .fusion-no,.danger .fusion-trigger,.danger .fusion-yes{background:radial-gradient(ellipse at 50% 0%,#ffb0b840,transparent 70%),linear-gradient(145deg,#70313c,#3b2027);border-color:#F05A5A99;box-shadow:inset 0 1px 0 #ffffff30,0 5px 14px #0005}
 .fusion-trigger.working .fusion-shine{position:absolute;inset:-40%;background:conic-gradient(from 0deg,transparent 0 65%,#ffffff30 85%,transparent);animation:orbit 1.8s linear infinite;z-index:-1}
 .fusion-trigger.success{animation:success .5s cubic-bezier(.18,.8,.25,1.1)}
 .fusion-trigger.success .fusion-mark{animation:mark-in .48s cubic-bezier(.18,.8,.25,1.2)}
 @keyframes mark-in{0%{transform:scale(.2) rotate(-35deg);opacity:0}65%{transform:scale(1.18) rotate(4deg);opacity:1}100%{transform:none;opacity:1}}
 @keyframes split{from{gap:0;transform:scale(.97)}to{gap:8px;transform:scale(1)}}
 @keyframes blob{0%{border-radius:50% 50% 40% 40%;transform:scaleX(1.13)}60%{border-radius:34% 46% 42% 40%;transform:scaleX(.97)}100%{border-radius:999px;transform:none}}
 @keyframes orbit{to{transform:rotate(1turn)}}@keyframes success{0%{transform:scale(.9)}65%{transform:scale(1.035)}100%{transform:none}}
 @media(prefers-reduced-motion:reduce){.fusion-trigger,.fusion-choice,.fusion-split,.fusion-shine,.fusion-mark{animation:none!important;transition:none!important;transform:none!important}.fusion-bridge{display:none}}
 .fusion-control .fusion-trigger,.fusion-control .fusion-choice{background:transparent;border:0;box-shadow:none}
 .fusion-control:not(.split) .fusion-skin [data-red]{visibility:hidden}
 .fusion-control.split .fusion-no{color:#ffe2e4}
</style>
