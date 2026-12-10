<script>
 import {onMount} from 'svelte';
 import {rpc} from '../lib/sb.js';
 import {modal,openModal,closeModal,liveTick} from '../lib/store.js';
 import QualityAssess from './QualityAssess.svelte';
 let inFlight=false,dead=false,rows=[],nextAt=0,failures=0;
 async function check(){
   if(dead||inFlight||Date.now()<nextAt)return;
   inFlight=true;
   try{
     const result=await rpc('dtf_pending_cancel_assessments');
     if(dead)return;
     failures=0;nextAt=Date.now()+4000;rows=Array.isArray(result)?result:[];
     const current=$modal;
     if(current?.component===QualityAssess&&current.props?.required&&!rows.some(r=>r.id===current.props.run.id))closeModal();
     if(!$modal&&rows.length)openModal(QualityAssess,{run:rows[0],required:true,onDone:()=>{liveTick.update(n=>n+1);}});
   }catch(_){failures=Math.min(4,failures+1);nextAt=Date.now()+Math.min(120000,8000*2**failures)+Math.floor(Math.random()*2000);/* preserve pending records */}
   finally{inFlight=false;}
 }
 onMount(()=>{check();const timer=setInterval(check,4000);return()=>{dead=true;clearInterval(timer);if($modal?.component===QualityAssess&&$modal.props?.required)closeModal();};});
</script>
