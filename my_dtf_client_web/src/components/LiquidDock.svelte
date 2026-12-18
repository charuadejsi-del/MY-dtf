<script>
 import {onMount} from 'svelte';
 import {createDockController} from '../lib/liquidPhysics.js';
 export let index=-1;
 export let count=1;
 export let admin=false;
 // Preserve the first selection even when a hash navigation precedes onMount.
 const initialIndex=Math.max(0,index);
 let slot,controller;
 onMount(()=>{
  controller=createDockController(slot,initialIndex);
  controller.update(Math.max(0,index));
  slot.dataset.dockReady='true';
  return()=>controller.destroy();
 });
 $: if(controller)controller.update(Math.max(0,index));
</script>
<span class="liquid-nav-track" class:liquid-visible={index>=0} style:--liquid-index={Math.max(0,index)} style:--liquid-count={count} style:--liquid-track-top={admin?'10px':'8px'} style:--liquid-icon-width={admin?'52px':'48px'} aria-hidden="true"><span class="liquid-nav-slot physics-slot" bind:this={slot}><span class="liquid-nav-indicator"></span></span></span>
