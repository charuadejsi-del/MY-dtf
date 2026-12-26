<script>
  import { t as _t, lang } from '../lib/i18n.js';
 import {onDestroy,createEventDispatcher} from 'svelte';
 export let designs=[];export let color='';export let size='';export let selected='';const dispatch=createEventDispatcher();
 function receive(e){if(e.source!==frame?.contentWindow||e.origin!==location.origin||e.data?.type!=='nexus-edit')return;const {key,patch}=e.data;if(!designs.some(d=>d.key===key)||!patch)return;const safe={};for(const n of ['x','y','rotation','width_cm','height_cm']){if(!(n in patch))continue;const v=Number(patch[n]);if(!Number.isFinite(v))continue;if(n==='width_cm'||n==='height_cm'){if(v>=.1&&v<=1000)safe[n]=String(v);}else if(Math.abs(v)<=(n==='rotation'?180:15))safe[n]=v;}dispatch('edit',{key,patch:safe});}
 let frame,ready=false;const urls=new Map();
 function sync(f,loaded,list,c,s,selectedKey){if(!f||!loaded)return;
  const send=msg=>f.contentWindow?.postMessage(msg,location.origin);
  send({type:'nexus-state',state:{color:c,size:s,selected:selectedKey,designs:list.map(d=>({key:d.key,zone:d.zone,width_cm:d.width_cm,height_cm:d.height_cm,x:d.x,y:d.y,rotation:d.rotation}))}});
  const keys=new Set(list.map(d=>d.key));for(const [k,u] of urls)if(!keys.has(k)){URL.revokeObjectURL(u);urls.delete(k);}
  for(const d of list){if(!/\.(png|jpe?g|webp)$/i.test(d.file.name))continue;if(!urls.has(d.key))urls.set(d.key,URL.createObjectURL(d.file));send({type:'nexus-image',key:d.key,src:urls.get(d.key)});}
 }
 $: sync(frame,ready,designs,color,size,selected);
 onDestroy(()=>{for(const u of urls.values())URL.revokeObjectURL(u);});
</script>
<svelte:window on:message={receive}/>
<iframe bind:this={frame} on:load={()=>{ready=true;sync(frame,true,designs,color,size,selected)}} title={_t`معاينة التيشيرت ثلاثية الأبعاد`} src={'/studio3d/index.html?v=11'+(lang==='fr'?'#fr':'')} loading="eager" referrerpolicy="no-referrer"></iframe>
<style>iframe{width:100%;height:clamp(340px,58vw,490px);display:block;border:1px solid var(--accent-line);border-radius:16px;background:#0b120e}</style>
