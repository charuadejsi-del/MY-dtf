import {test} from 'node:test';import assert from 'node:assert/strict';import {bonHtml,bonPayload} from '../src/lib/professionalBon.js';
const base={code:19,client_name:'Private Name',client_phone:'SECRET_PHONE',client_code:'C19',pickup_code:'1234567890',total:98765,paid:1234,remaining:97531,ship_address:'Address'};
const html=kind=>bonHtml({...base,kind}, {workshop_name:'Workshop'},'','QR','BAR','MD19','2026');
test('courier QR uses MD number and never embeds money',()=>{assert.deepEqual(bonPayload({...base,kind:'livreur'},()=>{throw Error('not box')}),{qr:'MD19',bar:'MD19'});assert.match(html('livreur'),/معرفة تفاصيل الطلبية والمبلغ/);for(const n of ['98 765','97 531','1 234','1234567890'])assert.ok(!html('livreur').includes(n));});
test('box privacy and real code',()=>{const h=html('box');assert.match(h,/C19/);assert.doesNotMatch(h,/Private Name|SECRET_PHONE|Address|المتبقي للدفع/);assert.equal(bonPayload({...base,kind:'box'},c=>'box:'+c).qr,'box:1234567890');});
test('counter has financial fields and 100x150 layout',()=>{const h=html('counter');assert.match(h,/المبلغ الإجمالي/);assert.match(h,/المتبقي للدفع/);assert.match(h,/100mm 150mm/);assert.match(h,/Private Name/);});
test('counter preserves existing pickup code for customer scan',()=>{assert.equal(bonPayload({...base,kind:'counter'},c=>'box:'+c).qr,'box:1234567890');});

test('Box ticket is compact, has exactly one section and no scan instruction footer',()=>{const h=html('box');assert.match(h,/\.bon\.box\{height:139mm/);assert.equal((h.match(/<section class="bon box">/g)||[]).length,1);assert.doesNotMatch(h,/امسح الرمز|امسح الكود|<div class="foot">/);assert.match(h,/QR/);assert.match(h,/BAR/);});
