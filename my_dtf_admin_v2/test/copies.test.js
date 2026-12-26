import {test} from 'node:test';import assert from 'node:assert/strict';import {copiesInName,missingCopies} from '../src/lib/copies.js';
test('copies written in the file name are found, dimensions are not',()=>{
 for(const [n,v] of [['bessa x 10.pdf',10],['dtf UV SOUMEYA QTT 100.pdf',100],['TR DELIVERY DOS X 5 PCS.tif',5],['MONTAGE_zero_poil_208pcs.pdf',208],['E-Concpte-Handball tizi_28cm_x03.pdf',3],['E-Concpte Vite 67cm_x01.pdf',null],['logo zit wa zater 58 x 20cm.pdf',null],['Touja viande  58x180 A.pdf',null],['planche_58x100cm.pdf',null],['badge 58 X 65.pdf',null],['ZEYNEB BLANC 58 X 65 QTT 1.psd',null],['anwar.png',null],['',null]])assert.equal(copiesInName(n),v,n);
});
test('a ready sheet never asks for copies, a single logo does',()=>{
 const f=(file_name,width_cm,height_cm,quantity=1)=>({file_name,width_cm,height_cm,quantity});
 assert.equal(missingCopies(f('bessa x 10.pdf',21.59,3.85)),10);
 assert.equal(missingCopies(f('bessa x 10.pdf',21.59,3.85,10)),null);
 assert.equal(missingCopies(f('bessa x 10.pdf',21.59,3.85,8)),null);
 for(const a of [['MONTAGE_1500_pieces.pdf',58,446.32],['MONTAGE_zero_poil_208pcs.pdf',58,62.79],['dtf UV SOUMEYA QTT 100.pdf',57.5,40],['planche_x6.pdf',30,20]])assert.equal(missingCopies(f(...a)),null,a[0]);
});
