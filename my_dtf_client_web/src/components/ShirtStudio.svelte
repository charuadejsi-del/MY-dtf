<script>
 import {onDestroy} from 'svelte';
 export let designs=[];export let color='';export let size='';
 let frame,ready=false;const urls=new Map();
 function sync(f,loaded,list,c,s){if(!f||!loaded)return;
  const send=msg=>f.contentWindow?.postMessage(msg,location.origin);
  send({type:'nexus-state',state:{color:c,size:s,designs:list.map(d=>({key:d.key,zone:d.zone,width_cm:d.width_cm,height_cm:d.height_cm,x:d.x,y:d.y,rotation:d.rotation}))}});
  const keys=new Set(list.map(d=>d.key));for(const [k,u] of urls)if(!keys.has(k)){URL.revokeObjectURL(u);urls.delete(k);}
  for(const d of list){if(!/\.(png|jpe?g|webp)$/i.test(d.file.name))continue;if(!urls.has(d.key))urls.set(d.key,URL.createObjectURL(d.file));send({type:'nexus-image',key:d.key,src:urls.get(d.key)});}
 }
 $: sync(frame,ready,designs,color,size);
 onDestroy(()=>{for(const u of urls.values())URL.revokeObjectURL(u);});
</script>
<iframe bind:this={frame} on:load={()=>{ready=true;sync(frame,true,designs,color,size)}} title="معاينة التيشيرت ثلاثية الأبعاد" src="/studio3d/index.html?v=9" loading="eager" referrerpolicy="no-referrer"></iframe>
<style>iframe{width:100%;height:clamp(340px,58vw,490px);display:block;border:1px solid var(--accent-line);border-radius:16px;background:#0b120e}</style>
