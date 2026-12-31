import test from 'node:test';
import assert from 'node:assert/strict';
import { canAccessMultiCompany, estimateAuthenticQuote } from '../src/lib/authentic.js';

test('company selector is restricted to active admins', () => {
  assert.equal(canAccessMultiCompany({role:'admin', active:true}), true);
  assert.equal(canAccessMultiCompany({role:'admin', active:false}), false);
  assert.equal(canAccessMultiCompany({role:'manager', active:true}), false);
  assert.equal(canAccessMultiCompany({role:'client', active:true}), false);
  assert.equal(canAccessMultiCompany(null), false);
});
test('100 boxes: 3000 DA to debieb and 2000 DA margin to AUTHENTIC', () => {
  const quote = estimateAuthenticQuote({quantity:100, meters:20, pricePerMeter:75, mountingPerUnit:7, pressingPerUnit:3, boxPerUnit:5, salePrice:5000});
  assert.deepEqual(quote, {printing:1500, mounting:700, pressing:300, boxes:500, debiebPart:3000, salePrice:5000, authenticGrossMargin:2000, deficit:0});
});
test('loss is reported without inventing a positive margin', () => {
  const q = estimateAuthenticQuote({quantity:10,boxPerUnit:500,salePrice:3000});
  assert.equal(q.debiebPart,5000);
  assert.equal(q.authenticGrossMargin,0);
  assert.equal(q.deficit,2000);
});
test('invalid and negative input cannot produce negative charges', () => {
  const q=estimateAuthenticQuote({quantity:-12,meters:'oops',pricePerMeter:Infinity,mountingPerUnit:-1,pressingPerUnit:10,boxPerUnit:100,salePrice:-3});
  assert.equal(q.debiebPart,0);
  assert.equal(q.salePrice,0);
});
