import {test} from 'node:test';import assert from 'node:assert/strict';
import {lengthAfter,changedCopies} from '../src/lib/stationAdjust.js';import {mostlyLight} from '../src/lib/filmTone.js';
const cfg=[58,.4,true],f=(id,w,h,quantity=1)=>({id,width_cm:w,height_cm:h,quantity,file_name:id+'.pdf'});
test('copies change the length like the film layout does',()=>{const a=f('a',21.59,3.85);
 assert.equal(lengthAfter([a],{a:10},.039,cfg),.209);assert.equal(lengthAfter([{...a,quantity:10}],{a:1},.209,cfg),.039);
 assert.equal(lengthAfter([f('s',58,50)],{s:2},.5,cfg),1.004);});
test('a length already corrected by hand keeps its ratio; unknown sizes follow the copies',()=>{
 assert.ok(Math.abs(lengthAfter([f('s',58,50)],{s:2},.6,cfg)-1.205)<.002);
 assert.equal(lengthAfter([f('x',1,1,2)],{x:4},.8,cfg),1.6);assert.equal(lengthAfter([f('x',1,1),f('y',10,10)],{x:4},.8,cfg),.8);});
test('only changed files are sent',()=>assert.deepEqual(changedCopies([f('a',1,2,3),f('b',1,2,1)],{a:3,b:5}),[{id:'b',q:5}]));
test('white artwork is detected, transparent or coloured is not',()=>{const px=(r,g,b,a,n=50)=>Array(n).fill([r,g,b,a]).flat();
 assert.equal(mostlyLight(px(255,255,255,255)),true);assert.equal(mostlyLight([...px(255,255,255,255,10),...px(0,0,0,0,90)]),true);assert.equal(mostlyLight(px(200,30,30,255)),false);assert.equal(mostlyLight(px(0,0,0,0)),false);assert.equal(mostlyLight([...px(255,255,255,255,50),...px(200,20,20,255,50)]),false);});
