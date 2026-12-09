export const products=[
{id:'df',tech:'dtf',name:'فيلم DTF · 60 cm',unit:'رولو',measure:'م',pack:100,price:12500,min:200},
{id:'di',tech:'dtf',name:'حبر DTF',unit:'قارورة',measure:'لتر',pack:1,price:3500,min:3},
{id:'dp',tech:'dtf',name:'بودرة DTF',unit:'كيس',measure:'كغ',pack:1,price:2400,min:3},
{id:'ua',tech:'uv',name:'فيلم UV DTF A',unit:'رولو',measure:'م',pack:100,price:18000,min:100},
{id:'ub',tech:'uv',name:'فيلم UV DTF B',unit:'رولو',measure:'م',pack:100,price:14000,min:100},
{id:'ui',tech:'uv',name:'حبر UV DTF',unit:'قارورة',measure:'لتر',pack:1,price:6800,min:2},
{id:'uv',tech:'uv',name:'ورنيش UV',unit:'قارورة',measure:'لتر',pack:1,price:7200,min:2},
{id:'sp',tech:'sub',name:'ورق Sublimation',unit:'رولو',measure:'م',pack:100,price:9000,min:200},
{id:'si',tech:'sub',name:'حبر Sublimation',unit:'قارورة',measure:'لتر',pack:1,price:3200,min:3}];
export const techs={dtf:'DTF TEXTILE',uv:'UV DTF',sub:'SUBLIMATION'};
export const names={cash:'نقداً',credit:'بالدين',cheque:'شيك',transfer:'تحويل / إيداع',partial:'دفع جزئي'};
export function seed(){return {suppliers:[{id:'s1',name:'Fournisseur A',phone:'',items:['df','di','dp']},{id:'s2',name:'Fournisseur B',phone:'',items:['ua','ub','ui','uv']},{id:'s3',name:'Fournisseur C',phone:'',items:['sp','si','df']}],accounts:[{id:'c1',name:'الصندوق الرئيسي',balance:350000,type:'cash'},{id:'c2',name:'صندوق الاستقبال',balance:85000,type:'cash'},{id:'c3',name:'الخزنة الرئيسية',balance:1200000,type:'cash'},{id:'b1',name:'الحساب البنكي',balance:850000,type:'bank'}],stock:Object.fromEntries(products.map((p,i)=>[p.id,[120,2.5,7,180,480,3,1,850,5][i]])),purchases:[],payments:[],orders:[{id:'MD125',client:'Ahmed Benali',tech:'dtf',qty:5,state:'design',v:0,files:['logo.png','design.png'],history:['استلام الصور الأصلية'],printed:0,waste:0,target:10},{id:'MD126',client:'Client Démo',tech:'uv',qty:20,state:'ready',v:1,files:['stickers.pdf'],final:'stickers.pdf',history:['ملف V1 جاهز للطباعة'],printed:0,waste:0,target:5}],machines:[{name:'KINGJET DTF',tech:'dtf',ink:55,other:25,labour:30,electric:10},{name:'AUDLEY UV DTF',tech:'uv',ink:140,other:40,labour:35,electric:15},{name:'KINGJET SUBLIMATION',tech:'sub',ink:35,other:10,labour:25,electric:15}]};}
const amount=x=>Math.round(Number(x)*100)/100;
function positive(x){return Number.isFinite(+x)&&+x>0}
export function purchase(s,b){
 const p=products.find(x=>x.id===b.product),v=s.suppliers.find(x=>x.id===b.supplier);
 if(!p||!v||!v.items.includes(p.id)||!positive(b.qty)||!Number.isInteger(+b.qty)||!positive(b.pack)||!positive(b.price))throw Error('تحقق من المنتج والمورد والكمية والسعر');
 const total=amount(+b.qty*+b.price), paid=b.method==='credit'||b.method==='cheque'?0:b.method==='partial'?amount(b.paid):total;
 if(!Object.hasOwn(names,b.method)||!Number.isFinite(total)||!Number.isFinite(paid)||paid<0||paid>total||(b.method==='partial'&&(paid<=0||paid>=total)))throw Error('مبلغ الدفع غير صحيح');
 const acc=s.accounts.find(x=>x.id===b.account);
 if((paid>0||b.method==='cheque')&&!acc)throw Error('اختر مصدر الأموال');
 if(b.method==='cheque'&&(acc.type!=='bank'||!String(b.reference||'').trim()||!b.due))throw Error('أدخل الحساب ورقم الشيك وتاريخ الاستحقاق');
 if(paid>0&&acc.balance<paid)throw Error('الرصيد غير كاف');
 if(paid>0)acc.balance=amount(acc.balance-paid);
 s.stock[p.id]=amount((s.stock[p.id]||0)+ +b.qty*+b.pack);
 const row={id:'ACH-'+String(s.purchases.length+1).padStart(3,'0'),product:p.id,supplier:v.id,qty:+b.qty,pack:+b.pack,price:+b.price,total,paid,method:b.method,account:acc?.id||null,reference:b.reference||'',due:b.due||'',note:b.note||'',date:new Date().toISOString(),status:b.method==='cheque'?'pending':'posted'};
 s.purchases.unshift(row);return row;
}
export function settle(s,id,value,account){const p=s.purchases.find(x=>x.id===id),a=s.accounts.find(x=>x.id===account),n=amount(value);
 if(!p||p.status==='pending'||!a||!positive(n)||n>amount(p.total-p.paid)||n>a.balance)throw Error('مبلغ أو مصدر دفع غير صالح');
 p.paid=amount(p.paid+n);a.balance=amount(a.balance-n);s.payments.unshift({purchase:id,amount:n,account,date:new Date().toISOString()});}
export function clearCheque(s,id){const p=s.purchases.find(x=>x.id===id),a=s.accounts.find(x=>x.id===p?.account);if(!p||p.status!=='pending'||!a||a.balance<p.total)throw Error('الشيك غير متاح أو الرصيد غير كاف');a.balance=amount(a.balance-p.total);p.paid=p.total;p.status='posted';}
export function debt(s,id){return amount(s.purchases.filter(x=>!id||x.supplier===id).reduce((n,p)=>n+p.total-p.paid,0))}
export function machineCost(s,m){const ids=m.tech==='dtf'?['df']:m.tech==='uv'?['ua','ub']:['sp'];const film=ids.reduce((n,id)=>{const p=products.find(x=>x.id===id),last=s.purchases.find(x=>x.product===id);return n+(last?last.price/last.pack:p.price/p.pack)},0);return {film,ink:+m.ink,other:+m.other,labour:+m.labour,electric:+m.electric,total:film+ +m.ink+ +m.other+ +m.labour+ +m.electric};}
export function action(o,type,data={}){
 const log=t=>o.history.push(t);
 if(type==='download-source'&&['design','correction'].includes(o.state)){if(o.sourceDownloaded)throw Error('تم تحميل هذا الملف مسبقاً');o.sourceDownloaded=true;log('تحميل ملفات المصدر يدوياً');}
 else if(type==='upload'&&['design','correction'].includes(o.state)&&o.sourceDownloaded&&data.name){o.draft=data.name;log('رفع الملف '+data.name);}
 else if(type==='send'&&['design','correction'].includes(o.state)&&o.draft){o.v++;o.final=o.draft;o.draft=null;o.owner=null;o.state='ready';o.sourceDownloaded=false;log('إرسال V'+o.v+' إلى الطباعة');}
 else if(type==='download'&&o.state==='ready'&&data.pc&&!o.owner){o.owner=data.pc;log('تحميل V'+o.v+' على '+data.pc);}
 else if(type==='issue'&&['ready','printing'].includes(o.state)&&o.owner===data.pc&&data.name&&data.reason?.trim()){o.issue={name:data.name,reason:data.reason};o.state='correction';o.sourceDownloaded=false;o.draft=null;log('إرجاع V'+o.v+' للتصحيح: '+data.reason);}
 else if(type==='print'&&o.state==='ready'&&o.owner===data.pc){o.state='printing';log('بدء الطباعة V'+o.v);}
 else if(type==='finish'&&o.state==='printing'&&o.owner===data.pc){const good=+data.good,waste=+data.waste;if(!Number.isFinite(good)||!Number.isFinite(waste)||good<0||waste<0||good+waste<=0||good>o.target-o.printed)throw Error('تحقق من الأمتار الصالحة والتالفة');o.printed=amount(o.printed+good);o.waste=amount(o.waste+waste);o.state=o.printed>=o.target?'done':'ready';log('طباعة '+good+' م صالحة و '+waste+' م هدر');}
 else throw Error('العملية غير متاحة في هذه المرحلة');
}
