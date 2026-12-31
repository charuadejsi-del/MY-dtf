<script>
  import { t as _t } from '../lib/i18n.js';
  import {onMount} from 'svelte';
  import {resumeOrderManifest,resumeSingleOrder} from '../lib/api.js';
  import {errMsg} from '../lib/sb.js';
  export let order;
  export let onDone=()=>{};
  export let onAvailable=()=>{};
  let manifest=null, selected={}, busy=false, loading=true, error='', progress=0, confirmed=false, alive=true;
  const formatSize=n=>n>=1e9?(n/1e9).toFixed(2)+' GB':(n/1e6).toFixed(1)+' MB';
  async function load(){
    loading=true;error='';
    try{const result=await resumeOrderManifest(order.id);if(alive){manifest=result;onAvailable(!!result);}}
    catch(e){if(alive)error=errMsg(e);}
    finally{if(alive)loading=false;}
  }
  onMount(()=>{load();return()=>{alive=false;};});
  function choose(slot,file){
    error='';confirmed=false;
    if(!file||file.name!==slot.name||file.size!==Number(slot.size)){
      selected={...selected,[slot.slot]:null};
      if(file)error=_t('اختر الملف الأصلي بنفس الاسم والحجم: ')+slot.name;
      return;
    }
    selected={...selected,[slot.slot]:file};
  }
  $: ready=!!manifest?.files?.length&&manifest.files.every(f=>f.uploaded||selected[f.slot]);
  async function send(){
    if(busy||!ready||!confirmed)return;
    busy=true;error='';progress=0;
    try{
      await resumeSingleOrder(order.id,selected,(_d,_t,f)=>{if(alive)progress=Math.min(99,Math.floor(f*100));});
      if(alive){progress=100;manifest=null;onAvailable(false);onDone();}
    }catch(e){
      if(alive){const reason=errMsg(e);await load();if(alive)error=reason;}
    }finally{if(alive)busy=false;}
  }
</script>
{#if loading&&!manifest}
  <p class="muted small" role="status">{_t`التحقق من اكتمال ملفات الطلبية…`}</p>
{:else if manifest}
  <div class="card" aria-label={_t`استكمال ملفات الطلبية`}>
    <h2>{_t`استكمال ملفات الطلبية`}</h2>
    <p class="small muted">{_t`لم يكتمل إرسال هذه الطلبية. اختر الملفات الأصلية الناقصة فقط؛ سيبقى رقم الطلبية كما هو.`}</p>
    {#if manifest.duplicate_codes?.length}
      <p class="notice bad">{_t`توجد مسودات أخرى بنفس قائمة الملفات: ${manifest.duplicate_codes.map(c=>'MD'+c).join(_t('، '))}. استكمل طلبية واحدة فقط بعد التأكد من الورشة.`}</p>
    {/if}
    {#each manifest.files as f (f.slot)}
      <div class="recovery-file">
        <b class="file-name"><bdi dir="ltr">{f.name}</bdi></b>
        <small><bdi dir="ltr">{formatSize(Number(f.size))} · {f.w} × {f.h} cm · ×{f.q}</bdi></small>
        {#if f.uploaded}<span class="green">{_t`تم تسجيل الملف`}</span>
        {:else}
          <label>{_t`الملف الأصلي`}
            <input type="file" accept=".png,.jpg,.jpeg,.webp,.tif,.tiff,.psd,.pdf,.ai" disabled={busy} on:change={e=>choose(f,e.currentTarget.files?.[0])}/>
          </label>
          {#if selected[f.slot]}<span class="green">{_t`الاسم والحجم مطابقان`}</span>{/if}
        {/if}
      </div>
    {/each}
    <label class="ack"><input type="checkbox" bind:checked={confirmed} disabled={busy}/> {_t`أوافق على السعر والخيارات المحفوظة في الطلبية الحالية. إذا كانت هناك خيارات أو قسيمة غير محفوظة، أتواصل مع الورشة قبل الإرسال.`}</label>
    {#if busy}<progress max="100" value={progress} style="width:100%"></progress><p role="status">{_t`${progress}% — لا تغلق الصفحة حتى يكتمل الإرسال.`}</p>{/if}
    <button class="btn block" disabled={busy||loading||!ready||!confirmed} on:click={send}>{busy?_t('جارٍ إرسال الملفات…'):_t('استكمال وإرسال نفس الطلبية')}</button>
    {#if error}<p class="notice bad" role="alert">{error}</p>{/if}
  </div>
{:else if error}
  <div class="notice bad"><p>{error}</p><button class="btn quiet" on:click={load}>{_t`إعادة التحقق`}</button></div>
{/if}
<style>
.recovery-file{display:grid;gap:6px;padding:12px 0;border-bottom:1px solid var(--line2)}
.file-name{overflow-wrap:anywhere}.recovery-file input{max-width:100%}
.ack{display:flex;align-items:flex-start;gap:8px;font-size:13px;margin:14px 0}.ack input{width:auto;flex-shrink:0}
</style>
