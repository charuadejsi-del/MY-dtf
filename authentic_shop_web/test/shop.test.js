import test from 'node:test';
import assert from 'node:assert/strict';
import {search,similar,reconcile,orderLines,cleanCart,clampQty,slug,productPath,productFromPath,money,photoUrl,categories,groupOrders,showcase,photosOf,STAGES,STEPS} from '../src/js/lib/shop.js';
import {html,esc} from '../src/js/lib/html.js';
import {clean,describe} from '../src/js/lib/box.js';

const id=n=>n.repeat(8)+'-0000-4000-8000-000000000000';
const list=[{id:id('a'),sku:'BX-1',title:'Boîte velours',category:'Boîtes',description:'',sale_price:1500},{id:id('b'),sku:'RB-2',title:'Ruban',category:'Packaging',description:'Satin',sale_price:0},{id:id('c'),sku:'BX-3',title:'Boîte tiroir',category:'Boîtes',description:'',sale_price:'900.50'}];

test('recherche sans accents, par nom, référence et catégorie',()=>{
  assert.deepEqual(search(list,{q:'BOITE velours'}).map(p=>p.sku),['BX-1']);
  assert.deepEqual(search(list,{q:'rb-2'}).map(p=>p.sku),['RB-2']);
  assert.equal(search(list,{q:'boites'}).length,2);
  assert.equal(search(list,{q:'inexistant'}).length,0);
});
test('filtres et tris ; « sur devis » en dernier',()=>{
  assert.deepEqual(search(list,{sort:'asc'}).map(p=>p.sku),['BX-3','BX-1','RB-2']);
  assert.deepEqual(search(list,{sort:'desc'}).map(p=>p.sku),['BX-1','BX-3','RB-2']);
  assert.deepEqual(search(list,{cat:'Boîtes',max:1000}).map(p=>p.sku),['BX-3']);
  assert.equal(list[0].sku,'BX-1','la liste source n’est pas modifiée');
  assert.deepEqual(categories(list),[{name:'Boîtes',count:2},{name:'Packaging',count:1}]);
});
test('panier : produits retirés, prix modifiés, total',()=>{
  const r=reconcile([{key:'1',id:id('a'),qty:3,note:'x',seen:1400},{key:'2',id:id('f'),qty:9,note:'',seen:5},{key:'3',id:id('c'),qty:2,note:'',seen:900.5}],list);
  assert.equal(r.total,6301);assert.equal(r.missing,1);assert.equal(r.changed,1);assert.equal(r.count,5);
  assert.deepEqual(orderLines(r)[0],{product_id:id('a'),quantity:3,note:'x',color:'',size:'',unit_price:1500});
  assert.equal(orderLines(r).length,2);
});
test('panier stocké corrompu ou ancien format',()=>{
  assert.deepEqual(cleanCart('x'),[]);
  assert.deepEqual(cleanCart([null,{id:'<script>',qty:1},{id:id('a'),qty:-1},{id:id('a'),qty:1.5}]),[]);
  assert.equal(cleanCart([{id:id('a'),quantity:4}])[0].qty,4);
  assert.equal(cleanCart(Array(20).fill({id:id('a'),qty:1})).length,8);
});
test('quantités bornées',()=>{assert.equal(clampQty(''),1);assert.equal(clampQty('99999'),5000);assert.equal(clampQty('abc'),1);assert.equal(clampQty(12.9),12)});
test('adresses produits',()=>{
  assert.equal(slug('Boîte 31 × 23 cm !'),'boite-31-23-cm');
  assert.equal(slug('علبة'),'creation');
  assert.equal(productFromPath(productPath(list[0]),list),list[0]);
  assert.equal(productFromPath('/produit/ancien-nom-cccccccc',list),list[2]);
  assert.equal(productFromPath('/produit/zzz',list),null);
  assert.equal(similar(list[0],list)[0].sku,'BX-3');
});
test('échappement HTML',()=>{
  assert.equal(String(html`<b title="${'"><script>'}">${'<img onerror=1>'}</b>`),'<b title="&quot;&gt;&lt;script&gt;">&lt;img onerror=1&gt;</b>');
  assert.equal(String(html`${[html`<i>a</i>`,'<']}${false}${null}${0}`),'<i>a</i>&lt;0');
  assert.equal(esc("'"),'&#39;');
  assert.equal(photoUrl('a/b"><x.png').includes('"'),false);
});
test('coffret : état borné et description',()=>{
  const s=clean({text:'x'.repeat(99),velvet:'zz',l:9999,h:'7,5',w:20.26});
  assert.equal(s.text.length,24);assert.equal(s.velvet,'bordeaux');assert.equal(s.l,31);assert.equal(s.w,20.3);
  assert.match(describe(clean({text:'Leïla',ribbon:''})),/« Leïla » avec couronne\nVelours : Bordeaux\nMarquage : Doré\nSans ruban\nDimensions souhaitées : 31 × 23 × 8 cm/);
  assert.equal(money(1234567.5),'1\u00a0234\u00a0567,5\u00a0DA');
});
test('options : ligne périmée si la couleur ou la dimension est retirée',()=>{
  const p={...list[0],colors:['Noir'],sizes:['20 × 20 cm']};
  const c=cleanCart([{id:p.id,qty:1,color:'Noir',size:'20 × 20 cm'},{id:p.id,qty:1,color:'Rose'},{id:p.id,qty:1}]);
  const r=reconcile(c,[p]);assert.equal(r.missing,1);assert.deepEqual(orderLines(r).map(l=>[l.color,l.size]),[['Noir','20 × 20 cm'],['','']]);
});
test('commandes groupées par vente, reste à régler',()=>{
  const o={sale_id:'s1',code:'AUT-00001',stage:'ready',created_at:'2026-12-21',sale_total:5000,paid:1500};
  const g=groupOrders([{...o,id:'1',total:5000},{...o,id:'2',total:0},{id:'3',code:'X',total:10,created_at:'2026-12-20'}]);
  assert.equal(g.length,2);assert.equal(g[0].lines.length,2);assert.equal(g[0].due,3500);assert.equal(g[0].quote,true);assert.equal(g[1].due,10);
  assert.ok(STEPS.every(k=>STAGES[k]));
});
test('vitrine : produits vedettes puis photos ; galerie sans doublon',()=>{
  const s=showcase([{id:1},{id:2,photo_path:'a'},{id:3,featured:true}]);assert.deepEqual(s.map(x=>x.id),[3,2,1]);
  assert.deepEqual(photosOf({photo_path:'a',gallery:['b','a']}),['a','b']);
});
