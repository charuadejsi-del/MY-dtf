<script>
 import {sb} from '../lib/sb.js';
 import {onDestroy} from 'svelte';
 export let withNav=false;
 let open=false,loading=false,items=[],error='',seq=0;
 function close(){open=false;seq++;loading=false;}
 onDestroy(close);
 async function toggle(){if(open){close();return;}open=true;loading=true;items=[];error='';const id=++seq;try{const {data,error:e}=await sb.from('dtf_support_contacts').select('id,label_ar,label_fr,phone').eq('enabled',true).order('sort').order('id');if(e)throw e;if(id===seq)items=(data||[]).filter(c=>/^[1-9][0-9]{7,14}$/.test(c.phone));}catch(e){if(id===seq)error='تعذّر تحميل الأرقام. أعد المحاولة.';}finally{if(id===seq)loading=false;}}
 const url=c=>'https://wa.me/'+c.phone+'?text='+encodeURIComponent('السلام عليكم، أتواصل معكم من MY DTF.');
</script>
<svelte:window on:keydown={e=>{if(e.key==='Escape'&&open)close()}} />
<div class="support" class:withNav>
 {#if open}<section class="panel" aria-label="Contacter l’atelier"><header><b>تواصل مع الورشة · WhatsApp</b><button type="button" aria-label="Fermer" on:click={close}>×</button></header>
 {#if loading}<p role="status">جارٍ التحميل…</p>{:else if error}<p role="alert">{error}</p>{:else}{#each items as c (c.id)}<a href={url(c)} target="_blank" rel="noopener noreferrer" on:click={close}><span class="small-icon"><svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M16 3a12.4 12.4 0 0 0-10.7 18.7L3 29l7.6-2A12.4 12.4 0 1 0 16 3Z" stroke="currentColor" stroke-width="2"/><path d="M11 9c-3-1-4 3-1 7s7 7 10 6c2-1 3-3 1-4l-3-1-2 2c-2-1-4-3-5-5l2-2Z" fill="currentColor"/></svg></span><span><b>{c.label_ar}</b><small>{c.label_fr}</small></span></a>{:else}<p>لا توجد أرقام متاحة حالياً.</p>{/each}{/if}
 </section>{/if}
 <button class="fab" type="button" aria-label="WhatsApp · تواصل مع الورشة" aria-expanded={open} on:click={toggle}><svg viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M16 3a12.4 12.4 0 0 0-10.7 18.7L3 29l7.6-2A12.4 12.4 0 1 0 16 3Z" stroke="currentColor" stroke-width="2"/><path d="M11 9c-3-1-4 3-1 7s7 7 10 6c2-1 3-3 1-4l-3-1-2 2c-2-1-4-3-5-5l2-2Z" fill="currentColor"/></svg></button>
</div>
<style>
.support{position:fixed;right:18px;bottom:calc(18px + env(safe-area-inset-bottom,0px));z-index:85;display:flex;align-items:flex-end;flex-direction:column;gap:10px}.fab{width:54px;height:54px;border:0;border-radius:50%;background:#25d366;color:#082e19;display:grid;place-items:center;box-shadow:0 5px 18px #0005;cursor:pointer}.fab svg{width:32px;height:32px}.panel{width:min(306px,calc(100vw - 36px));max-height:min(420px,60vh);overflow:auto;background:var(--bg2,#142019);color:var(--text,#fff);border:1px solid var(--line,#34453b);border-radius:17px;padding:12px;box-shadow:0 12px 35px #0005;animation:appear .16s ease-out}header{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}header button{font-size:25px;color:inherit;background:none;border:0;cursor:pointer}a{display:flex;align-items:center;gap:10px;padding:10px;border-radius:10px;color:inherit;text-decoration:none}a:hover,a:focus-visible{background:#25d36618}small{display:block;opacity:.72;font-size:12px}.small-icon{width:24px;color:#25d366;flex:none}.small-icon svg{width:24px;height:24px}p{padding:8px}@keyframes appear{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}@media(max-width:800px){.support.withNav{bottom:calc(94px + env(safe-area-inset-bottom,0px))}}/* Page de connexion sur téléphone : le bouton passe en fin de page pour ne rien recouvrir. */@media(max-width:900px),(max-height:520px){.support:not(.withNav){position:relative;right:auto;bottom:auto;align-items:center;padding:0 0 24px}}@media(prefers-reduced-motion:reduce){.panel{animation:none}}
</style>