<script>
 import {onMount} from 'svelte';
 import {rpc} from '../lib/sb.js';
 import {modal,openModal,closeModal,productionTick, liveTick} from '../lib/store.js';
 import QualityAssess from './QualityAssess.svelte';
 import {every} from '../lib/quiet.js';
 let inFlight=false,dead=false,rows=[],nextAt=0,failures=0; const prompted=new Set();
 async function check(){
   if(dead||inFlight||Date.now()<nextAt)return;
   inFlight=true;
   try{
     const result=await rpc('dtf_pending_cancel_assessments');
     if(dead)return;
     failures=0;nextAt=Date.now()+3000;rows=Array.isArray(result)?result:[];
     const current=$modal;
     if(current?.component===QualityAssess&&current.props?.required&&!rows.some(r=>r.id===current.props.run.id))closeModal();
     const next=rows.find(r=>!prompted.has(r.id));
     if(!$modal&&next){prompted.add(next.id);openModal(QualityAssess,{run:next,required:true,onDone:()=>{liveTick.update(n=>n+1);}});}
   }catch(_){failures=Math.min(4,failures+1);nextAt=Date.now()+Math.min(120000,8000*2**failures)+Math.floor(Math.random()*2000);/* preserve pending records */}
   finally{inFlight=false;}
 }
 // Un arrêt à évaluer ne naît que d'une impression : vérification à chaque changement en direct
 // (nouvelle impression, événement machine) et toutes les 30 s seulement si une machine est en ligne.
 $: $productionTick, check();
 onMount(()=>{check();const stop=every(30000,check,{machines:true});return()=>{dead=true;stop();if($modal?.component===QualityAssess&&$modal.props?.required)closeModal();};});
</script>
