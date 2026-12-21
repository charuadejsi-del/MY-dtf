import test from 'node:test';import assert from 'node:assert/strict';import {stageCounts,stageFilter,binSummary,filterBins,machineCategory} from '../src/lib/adminViews.js';
test('stages keep ready to print separate and combine printed with pickup without dropping either',()=>{const rows=['new','in_design','ready_to_print','printing','printed','ready_pickup','shipped'].map(status=>({status}));assert.equal(stageCounts(rows).reduce((n,s)=>n+s.count,0),7);assert.equal(stageFilter(rows,'printed').length,2);assert.equal(stageFilter(rows,'ready_to_print').length,1);assert.equal(stageFilter(rows,'all').length,7)});
test('bin identity, occupancy and overdue filters preserve source data',()=>{const rows=[{number:21,color:'red',assignment_id:null},{number:21,color:'green',assignment_id:'x',order_code:17,late:true}];assert.deepEqual(binSummary(rows),{total:2,empty:1,occupied:1,late:1,red:1,green:1});assert.equal(filterBins(rows,'red','all','R21').length,1);assert.equal(filterBins(rows,'all','late','MD17').length,1);assert.equal(filterBins(rows,'all','empty','').length,1)});
test('a stale or unlinked machine never counts as live printing',()=>{for(const state of ['stale','unknown','unlinked','unavailable','disconnected','error'])assert.equal(machineCategory({active:true,status:'running'},{state}),'attention');assert.equal(machineCategory({active:true},{state:'printing',preparing:true}),'preparing');assert.equal(machineCategory({active:true},{state:'printing'}),'printing');assert.equal(machineCategory({active:false},{state:'printing'}),'disabled')});

import {changeOwnPassword} from '../src/lib/ownPassword.js';
test('own password verifies identity and current password before update',async()=>{
 const log=[];const user={id:'a',email:'a@example.invalid'};
 const auth={getUser:async()=>({data:{user}}),signInWithPassword:async(p)=>{log.push(['verify',p]);return {data:{user}}},getSession:async()=>({data:{session:{user}}}),updateUser:async(p)=>{log.push(['update',p]);return {data:{user}}}};
 await changeOwnPassword(auth,'a','old','new-password-123','new-password-123');
 assert.deepEqual(log,[['verify',{email:user.email,password:'old'}],['update',{password:'new-password-123'}]]);
 for(const args of [['b','old','new-password-123','new-password-123'],['a','old','new-password-123','mismatch'],['a','old','short','short']])await assert.rejects(changeOwnPassword(auth,...args));
 assert.equal(log.length,2);
 auth.signInWithPassword=async()=>({error:{message:'invalid'}});
 await assert.rejects(changeOwnPassword(auth,'a','bad','new-password-123','new-password-123'));assert.equal(log.length,2);
 auth.signInWithPassword=async()=>({data:{user}});auth.getSession=async()=>({data:{session:{user:{id:'b'}}}});
 await assert.rejects(changeOwnPassword(auth,'a','old','new-password-123','new-password-123'));assert.equal(log.length,2);
});
