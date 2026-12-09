<script>
 import {onMount} from 'svelte';
 import {rpc} from '../lib/sb.js';
 import {modal,openModal,closeModal,liveTick} from '../lib/store.js';
 import QualityAssess from './QualityAssess.svelte';
 let inFlight=false,dead=false,rows=[];
 async function check(){
   if(dead||inFlight)return;
   inFlight=true;
   try{
     const result=await rpc('dtf_pending_cancel_assessments');
     if(dead)return;
     rows=Array.isArray(result)?result:[];
     const current=$modal;
     if(current?.component===QualityAssess&&current.props?.required&&!rows.some(r=>r.id===current.props.run.id))closeModal();
     if(!$modal&&rows.length)openModal(QualityAssess,{run:rows[0],required:true,onDone:()=>{liveTick.update(n=>n+1);}});
   }catch(_){/* Session or temporary network error: retry without discarding pending records. */}
   finally{inFlight=false;}
 }
 onMount(()=>{check();const timer=setInterval(check,3000);return()=>{dead=true;clearInterval(timer);if($modal?.component===QualityAssess&&$modal.props?.required)closeModal();};});
</script>
