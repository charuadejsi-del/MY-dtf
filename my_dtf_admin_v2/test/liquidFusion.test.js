import test from 'node:test';
import assert from 'node:assert/strict';
import {get} from 'svelte/store';
import {fusionJobs,setFusionOwner,beginFusion,fusionFraction,dismissFusion} from '../src/lib/liquidFusion.js';
test('only acknowledged bytes count; full bytes are not success; terminal states are explicit',()=>{
 globalThis.window={};setFusionOwner('synthetic-a');
 const j=beginFusion('upload',100);j.bytes(40);j.bytes(20);assert.equal(get(fusionJobs)[0].bytes,40);
 j.bytes(NaN);j.bytes(200);assert.equal(fusionFraction(get(fusionJobs)[0]),1);assert.equal(get(fusionJobs)[0].state,'active');
 j.fail();j.finish();assert.equal(get(fusionJobs)[0].state,'error');dismissFusion(get(fusionJobs)[0].id);assert.equal(get(fusionJobs).length,0);
 const d=beginFusion('download');assert.equal(fusionFraction(get(fusionJobs)[0]),null);d.handoff();assert.equal(get(fusionJobs)[0].state,'handoff');
 const a=beginFusion('upload',10);setFusionOwner('synthetic-b');a.finish();assert.equal(get(fusionJobs).length,0);
 // Programme Windows : l'île s'affiche aussi (présentation seulement).
 globalThis.window={mydtfRelay:{}};beginFusion('download').finish();assert.equal(get(fusionJobs)[0].state,'success');delete globalThis.window;setFusionOwner(null);
});
