// Bons thermiques 100 × 150 mm. Actual codes and stored data only.
// Règle de l'atelier : aucun prix sur les bons imprimés par les employés (atelier, boîte, livreur, presse).
// Les montants n'existent que sur le reçu du comptoir (receiptHtml), et jamais le prix du mètre ni de la pièce.
// Une seule charte : beaucoup de blanc, le numéro de commande entre deux arcs (la forme du logo), une ligne de points.
import {logoArt,iconArt,arcArt,dotsArt,checkArt,wilayaInfo} from './bonArt.js';

// Hauteur 147 mm (139 mm pour la boîte) : jamais de deuxième étiquette vide.
export const BON_CSS=`@page{size:100mm 150mm;margin:0}*{box-sizing:border-box}
html,body{margin:0;color:#000;background:#fff;font:500 12px/1.3 Alexandria,Tahoma,Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
bdi{white-space:nowrap}svg{display:block}h1,p{margin:0}
section.bon{width:100mm;height:147mm;padding:4.5mm 4.5mm 3.5mm;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;break-inside:avoid;page-break-inside:avoid;break-after:page}
section.bon:last-child{break-after:auto}
.bon.box{height:139mm;padding-bottom:1mm}
.bon>*{flex:none}
.head,.split,.client,.sum>div,.item,.foot{display:flex;align-items:center;justify-content:space-between;gap:10px}
.head .logo{width:119px;height:44px}.head .kind{display:flex;align-items:center;gap:8px;font-weight:700;font-size:15.5px;line-height:1.2;white-space:nowrap}.head .icon{width:29px;height:29px}
.arc{width:100%;height:12px}
.hero h1{display:flex;align-items:baseline;justify-content:center;gap:8px;padding:2px 0 5px;line-height:1;direction:ltr;white-space:nowrap}
.hero small{font-weight:500}.hero b{font-weight:800;letter-spacing:1.5px}
.dots{width:100%;height:7px}
.client,.split,.sum>div{align-items:baseline}
.name{font-weight:800;line-height:1.35;overflow-wrap:anywhere;unicode-bidi:plaintext;text-align:right}
.client.long{display:block}.client.long .phone{display:block;text-align:right;margin-top:1px}
.phone{font-weight:700;font-size:16px;flex:none}
.facts{display:flex;gap:11px}.facts>div{flex:1 1 0;min-width:0}.facts>div+div{border-inline-start:1.5px solid #000;padding-inline-start:11px}
.facts span{display:block;font-size:11.5px}.facts b{display:block;font-weight:800;line-height:1.25;overflow-wrap:anywhere}
.pay{display:flex;align-items:center;gap:18px}.pay .qr{flex:none}.qr{width:141px;height:141px}.qr svg,.qr img{width:100%;height:100%}
.sum{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}.sum span{font-size:13px;white-space:nowrap}.sum>div>b{font-weight:800;white-space:nowrap}
.sum .due{display:block;border:3px solid #000;border-radius:11px;padding:6px 11px 8px;overflow:hidden}.due span{display:block;font-weight:700;font-size:13.5px}.due strong{display:block;font-weight:900;line-height:1.1;white-space:nowrap}.due small{font-size:.53em}
.sum .paid{justify-content:flex-start;align-items:center;padding:6px 0 4px}.check{width:42px;height:42px;flex:none}.paid strong{font-weight:900;font-size:37px;line-height:1.1}
.bar{text-align:center}.bar svg,.bar img{width:310px;height:37px;margin:0 auto}.bar b{display:block;margin-top:4px;font-weight:700;font-size:15.5px;line-height:1.2;letter-spacing:3px;direction:ltr}
.foot{font-weight:600;font-size:10.5px}.foot span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.split>span{font-weight:600;font-size:16px}.split>b{font-weight:800;line-height:1.1;direction:ltr}
.box .split>b{font-size:30px;letter-spacing:2.5px}.box .qr{width:180px;height:180px;align-self:center}
.place{display:flex;align-items:center;justify-content:space-between;gap:12px}.place .where{min-width:0}.place .name{font-weight:900}.place p{margin-top:4px;font-weight:600;unicode-bidi:plaintext;text-align:right}
.place>b{flex:none;border:3px solid #000;border-radius:11px;padding:7px 13px;font-weight:900;font-size:44px;line-height:1;direction:ltr}
.livreur .phone{font-weight:800;font-size:21px}.addr{font-size:14.5px;margin-top:2px;overflow-wrap:anywhere}
.counter>.qr{width:166px;height:166px;align-self:center}
.now{display:flex;align-items:center;justify-content:space-between;gap:10px}.now span{font-weight:700;font-size:15px}.now small{font-weight:500;font-size:12px}.now b{font-weight:900;line-height:1.1;white-space:nowrap}
.receipt .pay .qr,.pickup .pay .qr{width:124px;height:124px}.trace{font-weight:500;font-size:10.5px;text-align:center;overflow-wrap:anywhere}
.codes{display:flex;align-items:center;gap:18px}.codes .qr{flex:none;width:131px;height:131px}.codes>div:last-child{flex:1;min-width:0}.codes .hint{font-weight:700;font-size:12.2px;line-height:1.5;margin-bottom:11px}.codes .bar svg,.codes .bar img{width:180px}
.press .split>b{font-weight:900;font-size:35px;line-height:1}.press .codes .qr{width:110px;height:110px}.press .codes .bar svg,.press .codes .bar img{width:196px}
.item{padding:5px 0}.item+.item{border-top:1.5px solid #000}.item>div{min-width:0}.item .name{line-height:1.3}.item p{font-size:13px;line-height:1.3;overflow-wrap:anywhere;unicode-bidi:plaintext;text-align:right}.item>b{flex:none;font-weight:900;font-size:35px;line-height:1;direction:ltr}
.press.full .item{padding:2px 0}.press.full .item>b{font-size:30px}.press.full .item p{font-size:12px}
.stop{margin-top:10px;border:3px solid #000;border-radius:11px;text-align:center;padding:6px;font-weight:800;font-size:19px;line-height:1.3}
.goods{width:100%;border-collapse:collapse;table-layout:fixed;font-size:11.5px}.goods th{font-weight:500;font-size:10.5px;text-align:left;padding:0 0 2px}.goods td{border-top:1.5px solid #000;padding:2.5px 0;line-height:1.25;font-weight:700;text-align:left;vertical-align:top}.goods th:first-child,.goods td:first-child{text-align:right;width:80%;font-weight:800;padding-left:6px;overflow-wrap:anywhere}.goods td:last-child{font-weight:800;font-size:13px;line-height:1.1}
.bon.next{justify-content:flex-start;gap:14px}.next .foot{margin-top:auto}
.goods-more .pay .qr{width:112px;height:112px}.goods-more .bar svg,.goods-more .bar img{height:32px}`;

export const safe=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ltr=v=>'<bdi dir="ltr">'+safe(v)+'</bdi>';
const num=v=>v==null||v===''||!Number.isFinite(Number(v))?'—':Number(v).toLocaleString('fr-FR',{maximumFractionDigits:2}).replace(/\s/g,'\u00a0');
const money=v=>num(v)==='—'?'—':ltr(num(v))+' دج';
export const phoneText=v=>String(v??'').replace(/^\s*(0\d{3})(\d{2})(\d{2})(\d{2})\s*$/,'$1 $2 $3 $4');

// Le bon part à l'imprimante sans script : la taille du texte se calcule ici, d'après la largeur moyenne des lettres.
const em=s=>{let w=0;for(const c of String(s??''))w+=/[\u064b-\u065f]/.test(c)?0:/[\s.,:;'’|!-]/.test(c)?.32:/[MWmw@%]/.test(c)?.98:/[A-Z\u00c0-\u00de]/.test(c)?.79:/\d/.test(c)?.7:/[ا\u0622-\u0625لدذرزوإأآ]/.test(c)?.42:/[\u0600-\u06ff]/.test(c)?.68:.66;return w;};
export const fit=(text,base,width,min)=>Math.max(min,Math.min(base,Math.floor(width/Math.max(em(text),.1)*2)/2));

/** Une ligne par article : nom et quantité, sans prix. */
export function itemsTable(items){return '<table class="goods"><thead><tr><th>المنتج</th><th>الكمية</th></tr></thead><tbody>'+items.map(x=>'<tr><td>'+safe([x.product_name,x.variant_name].filter(Boolean).join(' · '))+'</td><td>'+ltr(num(x.quantity))+'</td></tr>').join('')+'</tbody></table>';}
export function bonPayload(o,boxUrl){const id='MD'+o.code;if(o.kind==='box'){if(!o.pickup_code)throw Error('رمز الاستلام غير متاح');return {qr:boxUrl(o.pickup_code),bar:o.pickup_code};}return {qr:o.kind==='counter'&&o.pickup_code?boxUrl(o.pickup_code):id,bar:o.kind==='counter'&&o.pickup_code?o.pickup_code:id};}

const TITLES={receipt:'وصل الدفع',pickup:'وصل الاستلام',counter:'استلام من الورشة',box:'استلام من الصندوق',livreur:'توصيل',press:'محطة الضغط'};
const WIDTH=344; // largeur utile du bon, en px CSS (91 mm)
const PRESS_ITEMS=4;
const offRows=(total,off,sum)=>off>0?'<div><span>قبل التخفيض</span>'+sum(total+off)+'</div><div><span>التخفيض</span>'+sum(off)+'</div>':'';
const cut=(a,n)=>{const r=[];for(let i=0;i<a.length;i+=n)r.push(a.slice(i,i+n));return r;};
// Hauteur d'une ligne d'article (un nom long passe sur deux lignes) ; la suite va sur une étiquette numérotée.
const rowHeight=x=>em([x.product_name,x.variant_name].filter(Boolean).join(' · '))*11.5>262?36:21.5;
function goodsPages(items,first=112,next=400){const r=[[]];let left=first;for(const x of items){const h=rowHeight(x);if(h>left&&r.at(-1).length){r.push([]);left=next;}r.at(-1).push(x);left-=h;}return r;}

// Éléments communs à tous les bons.
function kit(k,o,st,qr,bar,when){
 const page=(i,n)=>n>1?' '+ltr((i+1)+'/'+n):'';
 const head=(i=0,n=1)=>'<header class="head">'+logoArt()+'<div class="kind"><span>'+TITLES[k]+page(i,n)+'</span>'+iconArt(k)+'</div></header>';
 // Un numéro de commande prend « MD » ; un reçu de dette n'a pas de commande.
 const hero=base=>{const code=String(o.code??''),order=/^\d+$/.test(code),size=fit(code+'MM',base,WIDTH-8,40);return '<div class="hero">'+arcArt(true)+'<h1>'+(order?'<small style="font-size:'+Math.round(size*.42)+'px">MD</small>':'')+'<b style="font-size:'+(order?size:Math.min(size,46))+'px">'+safe(code)+'</b></h1>'+arcArt(false)+'</div>';};
 const name=(v,base,width,min)=>'<div class="name" style="font-size:'+(em(v)*min>width?fit(v,min,width*1.7,9):fit(v,base,width,min))+'px">'+safe(v||'—')+'</div>'; // une ligne, sinon deux plus petites
 const client=(n,p,base,room)=>{const long=p&&em(n)*15>WIDTH-room;return '<div class="client'+(long?' long':'')+'">'+name(n,base,p&&!long?WIDTH-room:WIDTH,15)+(p?'<span class="phone">'+ltr(phoneText(p))+'</span>':'')+'</div>';};
 const facts=list=>{const f=list.filter(x=>x[1]!=null&&x[1]!=='');return f.length?'<div class="facts">'+f.map(([t,v])=>'<div><span>'+t+'</span><b style="font-size:'+fit(v,18,(WIDTH-22*(f.length-1))/f.length,11)+'px">'+safe(v).replace(/^[\d.]+(?= م$)/,ltr)+'</b></div>').join('')+'</div>':'';};
 const code=qr?'<div class="qr">'+qr+'</div>':'';
 const bars=text=>bar?'<div class="bar">'+bar+(text?'<b>'+safe(text)+'</b>':'')+'</div>':'';
 const foot='<footer class="foot">'+ltr(when)+'<span>'+ltr([st?.workshop_phone,st?.workshop_address].filter(Boolean).join(' · '))+'</span></footer>';
 const section=(parts,extra='')=>'<section class="bon '+k+extra+'">'+parts.join('')+'</section>';
 return {head,hero,name,client,facts,code,bars,foot,section};
}
const doc=(o,font,pages)=>'<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>MD'+safe(o.code)+'</title><style>'+font+BON_CSS+'</style></head><body>'+pages.join('')+'</body></html>';
const isProducts=o=>o.order_type==='products'||(Array.isArray(o.items)&&o.items.length>0);
const metersText=o=>!isProducts(o)&&+o.billed_meters>0?Number(o.billed_meters).toFixed(2)+' م':'';

export function bonHtml(o,st,qr,bar,barText,when,font=''){
 const k=o.kind;if(!['counter','box','livreur','press'].includes(k))throw Error('نوع البون غير مدعوم');
 const {head,hero,name,client,facts,code,bars,foot,section}=kit(k,o,st,qr,bar,when);
 let pages=[];

 if(k==='box')pages=[section([head(),hero(92),'<div class="split"><span>كود الزبون</span><b>'+safe(o.client_code||'—')+'</b></div>',dotsArt(),code,bars(barText)])];

 if(k==='livreur'){
  const w=wilayaInfo(o.ship_wilaya);
  const place=w.name||o.ship_commune?'<div class="place"><div class="where">'+name(w.name||o.ship_commune,32,w.no?WIDTH-105:WIDTH,18)+(w.name&&o.ship_commune?'<p style="font-size:'+fit(o.ship_commune,17,w.no?WIDTH-105:WIDTH,10)+'px">'+safe(o.ship_commune)+'</p>':'')+'</div>'+(w.no?'<b>'+w.no+'</b>':'')+'</div>':'';
  const multi=o.parcel_codes?.length>1?'<p dir="ltr" style="font-weight:800;text-align:center;line-height:1.25;overflow-wrap:anywhere;font-size:'+(o.parcel_codes.length>6?12:15)+'px">'+safe(o.parcel_codes.map(c=>'MD'+c).join(' + '))+'</p>':'';
  pages=[section([head(),hero(75),multi,place,dotsArt(),
   '<div>'+client(o.ship_name||o.client_name,o.ship_phone||o.client_phone,21,185)+(o.ship_address?'<p class="addr" style="font-size:'+fit(o.ship_address,14.5,WIDTH*2.6,10)+'px">'+safe(o.ship_address)+'</p>':'')+'</div>',
   '<div class="codes">'+code+'<div><p class="hint">امسح الرمز بتطبيق الموزع<br>لمعرفة تفاصيل الطلبية والمبلغ</p>'+bars('')+'</div></div>',foot])];
 }

 // Bon collé par l'employé : le client et son travail, sans aucun montant. Le prix apparaît au comptoir, au scan.
 if(k==='counter'){
  if(isProducts(o)&&o.items?.length){
   const list=goodsPages(o.items),n=list.length,many=n>1||list[0].reduce((t,x)=>t+rowHeight(x),0)>66;
   const line=(t,v)=>v?'<div><span>'+t+'</span><b style="font-size:'+fit(v,17,95,11)+'px">'+safe(v)+'</b></div>':'';
   pages=[section([head(0,n),hero(many?60:75),client(o.client_name,o.client_phone,23,145),itemsTable(list[0]),dotsArt(),
    '<div class="pay">'+code+'<div class="sum">'+line('كود الزبون',o.client_code)+line('الخدمة',o.service)+line('عدد القطع',num(o.items.reduce((t,x)=>t+(Number(x.quantity)||0),0)))+'</div></div>',bars(barText),foot],many?' goods-more':''),
    ...list.slice(1).map((part,i)=>section([head(i+1,n),hero(60),itemsTable(part),foot],' next'))];
  }else pages=[section([head(),hero(88),client(o.client_name,o.client_phone,23,145),facts([['الخدمة',o.service],['الأمتار',metersText(o)],['كود الزبون',o.client_code]]),dotsArt(),code,bars(barText),foot])];
 }

 if(k==='press'){
  const list=cut(o.press_items||[],PRESS_ITEMS);if(!list.length)list.push([]);
  pages=list.map((part,i)=>section([head(i,list.length),hero(part.length>3?64:75),
   '<div class="split"><span>القطع المتبقية للضغط</span><b>'+safe(num(o.press_remaining))+'</b></div>',dotsArt(),
   '<div>'+part.map(x=>'<div class="item"><div>'+name(x.product_name,18,WIDTH-90,12)+(x.variant_name?'<p>'+safe(x.variant_name)+'</p>':'')+'</div><b>'+safe(num(x.remaining))+'</b></div>').join('')+'</div>',
   '<div class="codes">'+code+'<div>'+bars('')+'<div class="stop">ليس للتسليم</div></div></div>'],part.length>3?' full':''));
 }
 return doc(o,font,pages);
}

/**
 * Reçu remis au client par le comptoir : ce qu'il a payé, le total et le reste. Ni prix du mètre, ni prix de la pièce.
 * p : le paiement { amount, method, note, by, id } ; sans paiement, c'est le reçu de remise de la commande.
 */
export function receiptHtml(o,p,st,qr,bar,barText,when,font=''){
 const k=p?'receipt':'pickup',{head,hero,client,facts,code,bars,foot,section}=kit(k,o,st,qr,bar,when);
 const list=isProducts(o)&&o.items?.length?goodsPages(o.items,p?66:100):[[]],n=list.length,goods=list[0].length>0;
 const sum=v=>'<b style="font-size:'+fit(num(v)+' دج',16,code?92:200,11)+'px">'+money(v)+'</b>';
 const rest=o.remaining,settled=rest!=null&&+rest<=0&&+o.total>0;
 const due=settled?'<div class="paid">'+checkArt()+'<strong>خالص</strong></div>':'<div class="due"><span>المتبقي للدفع</span><strong style="font-size:'+fit(num(rest)+' دج',34,code?170:300,17)+'px">'+(num(rest)==='—'?'—':ltr(num(rest))+' <small>دج</small>')+'</strong></div>';
 const trace=p?[p.id?'N° '+p.id:'',p.by,p.note].filter(Boolean).join(' · '):'';
 return doc(o,font,[section([head(0,n),hero(goods?56:68),client(o.client_name,o.client_phone,23,145),
  goods?itemsTable(list[0]):facts([['الخدمة',o.service],['الأمتار',metersText(o)],['كود الزبون',o.client_code]]),dotsArt(),
  p?'<div class="now"><span>هذه الدفعة'+(p.methodText?' <small>· '+safe(p.methodText)+'</small>':'')+'</span><b style="font-size:'+fit(num(p.amount)+' دج',30,190,16)+'px">'+money(p.amount)+'</b></div>':'',
  '<div class="pay">'+code+'<div class="sum">'+offRows(+o.total,+o.discount,sum)+'<div><span>المبلغ الإجمالي</span>'+sum(o.total)+'</div><div><span>مجموع المدفوع</span>'+sum(o.paid)+'</div>'+due+'</div></div>',
  bars(barText),trace?'<p class="trace" dir="auto">'+safe(trace)+'</p>':'',foot],goods?' goods-more':''),
  ...list.slice(1).map((part,i)=>section([head(i+1,n),hero(60),itemsTable(part),foot],' next'))]);
}

/** Un seul reçu pour plusieurs commandes du même client : numéro, service et montant de chacune. Jamais de prix du mètre. */
export function saleReceiptHtml(orders,p,st,when,font=''){
 const sumOf=k=>orders.reduce((t,o)=>t+(+o[k]||0),0),first=orders[0]||{},total=sumOf('total'),paid=sumOf('paid'),rest=sumOf('remaining');
 const k=p?'receipt':'pickup',{head,client,facts,foot,section}=kit(k,{...first,code:orders.length},st,'','',when);
 const table=list=>'<table class="goods sale"><thead><tr><th>الطلبية</th><th>المبلغ</th></tr></thead><tbody>'+list.map(o=>'<tr><td>'+ltr('MD'+o.code)+' · '+safe(o.service||'')+'</td><td>'+money(o.total)+'</td></tr>').join('')+'</tbody></table>';
 const list=[orders.slice(0,8),...cut(orders.slice(8),17)],n=list.length,sum=v=>'<b style="font-size:'+fit(num(v)+' دج',16,200,11)+'px">'+money(v)+'</b>';
 const due=rest<=0?'<div class="paid">'+checkArt()+'<strong>خالص</strong></div>':'<div class="due"><span>المتبقي للدفع</span><strong style="font-size:'+fit(num(rest)+' دج',34,300,17)+'px">'+ltr(num(rest))+' <small>دج</small></strong></div>';
 const trace=p?[p.ids?.length?'N° '+p.ids.join(', '):'',p.by,p.note].filter(Boolean).join(' · '):'';
 return doc(first,font+'.goods.sale th:first-child,.goods.sale td:first-child{width:66%}.goods.sale td:last-child{white-space:nowrap}',[section([head(0,n),arcArt(true),client(first.client_name,first.client_phone,23,145),facts([['عدد الطلبيات',String(orders.length)],['كود الزبون',first.client_code]]),table(list[0]),
  p?'<div class="now"><span>هذه الدفعة'+(p.methodText?' <small>· '+safe(p.methodText)+'</small>':'')+'</span><b style="font-size:'+fit(num(p.amount)+' دج',30,190,16)+'px">'+money(p.amount)+'</b></div>':'',
  '<div class="pay"><div class="sum">'+offRows(total,sumOf('discount'),sum)+'<div><span>المبلغ الإجمالي</span>'+sum(total)+'</div><div><span>مجموع المدفوع</span>'+sum(paid)+'</div>'+due+'</div></div>',
  trace?'<p class="trace" dir="auto">'+safe(trace)+'</p>':'',foot]),...list.slice(1).map((part,i)=>section([head(i+1,n),table(part),foot],' next'))]);
}

/** Un seul bon pour plusieurs commandes du même client à retirer (comptoir ou boîte). Aucun montant. */
export function bagHtml(c,st,qr,bar,barText,when,font=''){
 const k=c.kind==='box'?'box':'counter',{head,client,code,bars,foot,section}=kit(k,c,st,qr,bar,when),list=c.orders||[],n=list.length;
 const title='<div class="hero">'+arcArt(true)+'<h1 style="direction:rtl">'+(n===2?'<b style="font-size:46px">طلبيتان</b>':'<b style="font-size:58px">'+n+'</b><small style="font-size:25px;font-weight:700">'+(n<=10?'طلبيات':'طلبية')+'</small>')+'</h1>'+arcArt(false)+'</div>';
 const all=list.map(o=>'MD'+o.code).join(' · '),size=Math.max(11,Math.min(22,Math.floor(2*Math.sqrt(WIDTH*(k==='box'?95:75)/Math.max(1,em(all))/1.25))/2));
 const codes='<p dir="ltr" style="font-weight:800;font-size:'+size+'px;line-height:1.25;text-align:center;overflow-wrap:anywhere">'+safe(all)+'</p>';
 const what=o=>o.pieces?num(o.pieces)+' قطعة':+o.billed_meters>0?Number(o.billed_meters).toFixed(2)+' م':'';
 const table='<table class="goods"><thead><tr><th>الطلبية</th><th>الكمية</th></tr></thead><tbody>'+list.map(o=>'<tr><td>'+ltr('MD'+o.code)+(o.service?' · '+safe(o.service):'')+'</td><td>'+safe(what(o)).replace(/^[\d.,]+/,ltr)+'</td></tr>').join('')+'</tbody></table>';
 const scan='<div class="codes">'+code+'<div><p class="hint">وصل واحد لكل الطلبيات<br>يُمسح مرة واحدة</p>'+bars(barText)+'</div></div>';
 return doc(c,font+'.bag .codes .bar b{font-size:13px;letter-spacing:1.5px}.bag.box .codes .qr{width:150px;height:150px}',[section(k==='box'
  ?[head(),title,'<div class="split"><span>كود الزبون</span><b>'+safe(c.client_code||'—')+'</b></div>',codes,dotsArt(),scan]
  :[head(),title,client(c.client_name,c.client_phone,23,145),n<=5?table:codes,'<div class="split"><span>كود الزبون</span><b style="font-size:20px">'+safe(c.client_code||'—')+'</b></div>',dotsArt(),scan,foot],' bag')]);
}
