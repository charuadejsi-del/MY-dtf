const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PDFDocument,StandardFonts}=require('pdf-lib');
const {cropPdf,placement,allowedUrl}=require('../yalidine');
test('URL restreinte au bordereau Yalidine',()=>{
  assert.match(allowedUrl('https://yalidine.app/app/bordereau.php?tracking=demo&token=demo'),/^https:/);
  for(const u of ['http://yalidine.app/app/bordereau.php?tracking=a&token=b','https://yalidine.app.evil.test/app/bordereau.php?tracking=a&token=b','https://yalidine.app/app/other?tracking=a&token=b'])assert.throws(()=>allowedUrl(u));
});
test('dimensions 100 × 150, proportions, plusieurs pages',async()=>{
  const doc=await PDFDocument.create(),font=await doc.embedFont(StandardFonts.Helvetica);
  for(let i=0;i<3;i++){const p=doc.addPage([595.276,841.89]);if(i!==1)p.drawText('TEST YALIDINE',{x:30,y:750,font,size:14});}
  const box={left:20,right:240,bottom:480,top:820};
  const result=await cropPdf(await doc.save(),[{...box,index:0},{...box,index:2}]);
  const out=await PDFDocument.load(result);assert.equal(out.getPageCount(),2);
  for(const p of out.getPages()){assert.ok(Math.abs(p.getWidth()-100*72/25.4)<0.01);assert.ok(Math.abs(p.getHeight()-150*72/25.4)<0.01);}
  const a=placement(box);assert.ok(Math.abs(a.width/a.height-220/340)<1e-8);assert.ok(a.x>=3*72/25.4-0.01);assert.ok(a.y>=3*72/25.4-0.01);
  await assert.rejects(cropPdf(await doc.save(),[{index:0,left:0,right:595,bottom:0,top:841}]));
});
