import {test} from 'node:test';import assert from 'node:assert/strict';import {copiesInName} from '../src/lib/copies.js';
test('copies written in the file name are found, dimensions are not',()=>{
 for(const [n,v] of [['bessa x 10.pdf',10],['dtf UV SOUMEYA QTT 100.pdf',100],['TR DELIVERY DOS X 5 PCS.tif',5],['MONTAGE_zero_poil_208pcs.pdf',208],['E-Concpte-Handball tizi_28cm_x03.pdf',3],['E-Concpte Vite 67cm_x01.pdf',null],['logo zit wa zater 58 x 20cm.pdf',null],['Touja viande  58x180 A.pdf',null],['planche_58x100cm.pdf',null],['badge 58 X 65.pdf',null],['ZEYNEB BLANC 58 X 65 QTT 1.psd',null],['anwar.png',null],['',null]])assert.equal(copiesInName(n),v,n);
});
