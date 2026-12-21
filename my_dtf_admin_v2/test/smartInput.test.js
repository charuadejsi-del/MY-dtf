import {test} from 'node:test';import assert from 'node:assert/strict';import {moneyCents,isEditing} from '../src/lib/smartInput.js';
test('money entry accepts decimals, Arabic digits and comma without coercing blanks',()=>{for(const [input,out] of [['500',50000],['500,25',50025],['٥٠٠٫٢٥',50025],['۰٫۵',50],['0.01',1],['0',0],['1.',100]])assert.equal(moneyCents(input),out);for(const v of ['',null,'-1','1e3','1.234','1,2,3','Infinity','1000000000001','abc'])assert.ok(Number.isNaN(moneyCents(v)));});
test('editable field detection leaves keyboard to native input',()=>{assert.equal(isEditing({closest:s=>s.includes('input')?{}:null}),true);assert.equal(isEditing({closest:()=>null}),false);assert.equal(isEditing(null),false);});

import {normalizeNumericText,azertyDigit} from '../src/lib/numericInput.js';
test('numeric input preserves unfinished decimal and normalizes Arabic digits',()=>{assert.equal(normalizeNumericText('١٢٣٫'),'123.');assert.equal(normalizeNumericText('۱۲,۵'),'12.5');assert.equal(normalizeNumericText(''),'');assert.equal(normalizeNumericText('0.00'),'0.00');});

test('French AZERTY digit row maps physical digits only; other keys remain unchanged',()=>{assert.equal(azertyDigit('&','Digit1'),'1');assert.equal(azertyDigit('é','Digit2'),'2');assert.equal(azertyDigit('-','Digit6'),'6');assert.equal(azertyDigit('-','Minus'),null);assert.equal(azertyDigit('a','KeyA'),null);assert.equal(azertyDigit('1','Digit1'),null);});

import {reconcileServices,serviceNumber} from '../src/lib/serviceDrafts.js';
test('background service refresh preserves blank, partial decimal and unsaved edits',()=>{
 const remote=[{id:'a',price_per_meter:0,price_tiers:[]},{id:'b',price_per_meter:2500,price_tiers:[]}];
 let local=reconcileServices(remote,[],new Set());
 local[0].price_per_meter='';local[0].price_tiers.push({min_m:'5',price:'12.'});
 const dirty=new Set(['a']);
 local=reconcileServices([{...remote[0],price_per_meter:999},{...remote[1],price_per_meter:3000}],local,dirty);
 assert.equal(local[0].price_per_meter,'');assert.equal(local[0].price_tiers[0].price,'12.');assert.equal(local[1].price_per_meter,3000);
 local[0].price_per_meter='١٢٣٫';local=reconcileServices(remote,local,dirty);
 assert.equal(local[0].price_per_meter,'١٢٣٫');
 assert.equal(reconcileServices(remote,local,new Set())[0].price_per_meter,0);
});
test('service price validation never silently converts invalid text or empty input to zero',()=>{
 for(const [v,n] of [['0',0],['١٢٣٫٥',123.5],['12,',12],['2500',2500]])assert.equal(serviceNumber(v),n);
 for(const v of ['',null,'12abc','1e3','-1','1,2,3'])assert.ok(Number.isNaN(serviceNumber(v)));
});
