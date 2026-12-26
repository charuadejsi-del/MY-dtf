// Réponse de l'assistant -> instrument lumineux + lignes de lecture. Logique pure : aucune valeur n'est inventée ici.
import {formatValue,tr,clockHours,dayName} from './assistant.js';

export const TONES={g:'#26F068',a:'#FFC846',r:'#FF695F',n:'#9FCDB0',w:'#F0FFF5',b:'#6FB1FF'};
export const hm=h=>{const m=Math.round((Number(h)||0)*60);return `${Math.floor(m/60)}:${String(m%60).padStart(2,'0')}`};
// Espace insécable : en arabe, « 92 704 » s'affichait « 704 92 ».
const plain=v=>formatValue(v,'n').replace(/[\u2066-\u2069]/g,'').replace(/ /g,'\u00a0');
const one=v=>plain(Math.round(v*10)/10);
/** Une séance -> arc sur le cadran de 24 h. Sortie après minuit : l'arc continue. */
export function arcOf(s,now){
  const odd=!s.in||(!s.out&&!now),a=clockHours(s.in??s.out),raw=s.out??now??s.in;let b=clockHours(raw);
  if(!s.in||(!s.out&&!now))b=a+.2;else if(b<a)b+=24;
  return {a,b,odd,open:!s.out};
}
const row=(n,v,s='',c='g',o={})=>({n,v,s,c,...o});
const TYPES=new Set(['action','day','month','lanes','bubbles','versus','hero','bars','order']);
// Une opération n'a un anneau que si le montant est une part d'un total (dette, commande, salaire) ; un prix qui change n'en est pas une.
const PART=new Set(['client_payment','order_payment','worker_advance','worker_salary']);
export const hasRing=s=>TYPES.has(s?.type)&&(s.type!=='action'||(PART.has(s.kind)&&s.amount>0&&s.before>0&&s.after>=0))&&(s.type!=='hero'||s.parts.length>0)&&(s.type!=='bars'||s.items.length>0)&&(s.type!=='order'||s.paid+s.debt+s.at_carrier+s.undelivered_due>0);

/** kind/data : dessin ; rows : lignes à côté ; notes : phrases courtes ; pick : ligne choisie ; toggle : heures ou argent. */
export function ringOf(s,{lang='ar',money=false,sel=-1}={}){
  const T=(ar,fr)=>tr(lang,ar,fr),F=(v,u)=>formatValue(v,u,lang),base={kind:'calm',data:{},rows:[],notes:[],tone:'g',pick:-1,toggle:false,cta:null,alt:''};
  if(s.type==='day'){
    if(!s.segs.length)return {...base,tone:'a',notes:[{t:T('لم يبصم في هذا اليوم','Aucun pointage ce jour-là')+(s.last_day?T('، آخر بصمة ',', dernier pointage ')+dayName(s.last_day,lang):'')}],alt:T('لا توجد بصمة','Aucun pointage')};
    const segs=s.segs.map(x=>arcOf(x,s.now)),last=s.segs.at(-1),here=!last.out&&s.now;
    const rows=s.segs.length>1?s.segs.map((x,i)=>row(T(`الفترة ${i+1}`,`Période ${i+1}`),`${x.in??'?'} - ${x.out??(s.now?T('الآن','maintenant'):'?')}`,'',segs[i].odd?'a':'g'))
      :[here?row(T('مازال هنا','Encore là'),s.now,T('الآن','maintenant')):row(T('خرج','Sortie'),last.out??'?','',last.out?'g':'a')];
    if(s.hours>0)rows.push(row(T('خدم','Travaillé'),hm(s.hours),T('ساعات','heures')));
    if(s.usual_in)rows.push(row(T('دخوله المعتاد','Entrée habituelle'),s.usual_in,T('هذا الشهر','ce mois'),'n'));
    const notes=[];if(s.longest)notes.push({t:T('أطول يوم له هذا الشهر.','Sa plus longue journée du mois.')});if(s.status==='needs_review')notes.push({t:T('بصمة ناقصة، تحتاج مراجعة.','Pointage incomplet, à vérifier.'),c:'a'});
    return {...base,kind:'day',data:{segs,in:s.segs[0].in,out:last.out??(here?T('هنا','là'):'?'),entries:(s.entries||[]).map(e=>e.in)},rows,notes,alt:T(`ساعة 24 ساعة لـ ${s.name}`,`Cadran 24 h de ${s.name}`)};
  }
  if(s.type==='month'){
    const val=d=>money?d.amount||0:d.hours,on=s.days.map(val).filter(v=>v>0),mx=Math.max(0,...on),best=s.days.findIndex(d=>val(d)===mx),i=sel>=0&&sel<s.days.length?sel:Math.max(0,best),d=s.days[i];
    const rows=[row(dayName(d.day,lang),money?F(d.amount,'da'):d.hours>0?hm(d.hours):'0',money?(d.hours>0?hm(d.hours):''):d.hours>0?(d.in?`${d.in} - ${d.out??'?'}`:''):T('لم يبصم','pas pointé'),d.review?'a':'g',{i,on:true})];
    if(money&&s.gross!=null){if(s.advances>0)rows.push(row(T('تسبيقات','Avances'),F(s.advances,'da'),'','a'));rows.push(row(T('المتبقي له','Reste à payer'),F(s.remaining,'da')))}
    else if(!money)rows.push(row(T('معدّل اليوم','Moyenne par jour'),hm(s.avg_hours),T('ساعات','heures'),'n'));
    return {...base,kind:'month',data:{money,sel:best,avg:on.length?on.reduce((a,b)=>a+b,0)/on.length:0,days:s.days.map(x=>({d:+x.day.slice(8),v:val(x),review:x.review}))},rows,pick:i,toggle:s.days.some(x=>x.amount>0),
      notes:s.days.some(x=>x.review)?[{t:T('الأصفر يحتاج مراجعة البصمة.','En jaune : pointage à vérifier.'),c:'a'}]:[],alt:T(`شعاع لكل يوم من أيام ${s.name}`,`Un rayon par jour pour ${s.name}`)};
  }
  if(s.type==='lanes'){
    const notes=[];if(s.absent.length)notes.push({t:(s.absent.length>1?s.absent.length+' ':'')+(s.absent.length>1?T('لم يبصموا: ','sans pointage : '):T('لم يبصم: ','Pas pointé : ')),names:s.absent,c:'a'});
    if(!s.people.length)return {...base,tone:'a',notes};
    const i=sel>=0&&sel<s.people.length?sel:0,people=s.people.map(p=>({n:p.name,segs:p.segs.map(x=>arcOf(x,s.now))}));
    return {...base,kind:'team',data:{sel:0,people,hand:s.now?clockHours(s.now)-.01:17,here:T('في الورشة','à l’atelier'),ltr:lang==='fr'},pick:i,notes,
      rows:s.people.map((p,k)=>row(p.name,p.hours>0?one(p.hours):'—',p.segs.map(x=>`${x.in??'?'} - ${x.out??(s.now?T('هنا','là'):'?')}`).join(' · '),p.status==='needs_review'||people[k].segs.some(x=>x.odd)?'a':'g',{i:k,on:k===i})),alt:T('حلقة لكل عامل من دخوله إلى خروجه','Un anneau par employé, de l’entrée à la sortie')};
  }
  if(s.type==='bubbles'){
    const list=[...s.items,...(s.others?[{label:T(`${s.others} آخرون`,`${s.others} autres`),value:s.others_total,more:true}]:[])],i=sel>=0&&sel<list.length?sel:0,p=list[i];
    return {...base,kind:'debts',tone:'a',data:{tone:'a',sel:0,items:list.map(x=>({n:x.label,v:x.value,a:plain(x.value)}))},pick:i,rows:list.map((x,k)=>row(x.label,plain(x.value),Math.round(x.value/s.total*100)+'%','a',{i:k,on:k===i})),
      notes:s.at_carrier>0?[{t:T('عند Yalidine، وليس دينًا: ','Chez Yalidine, pas une dette : ')+F(s.at_carrier,'da')}]:[],cta:p.more?null:{t:T(`اكتب رسالة لـ ${p.label}`,`Écrire à ${p.label}`),q:T(`اكتب رسالة تذكير بالدين لـ ${p.label}`,`Écris un message de rappel de dette pour ${p.label}`)},alt:T('حلقة ذهبية مقسومة حسب دين كل زبون','Anneau partagé selon la dette de chaque client')};
  }
  if(s.type==='versus'){
    const sum=k=>s.items.reduce((n,x)=>n+x[k],0),down=sum('b')<sum('a');
    return {...base,kind:'compare',tone:down?'r':'g',pick:sel,data:{items:s.items.map(x=>({n:x.label,a:x.a,b:x.b}))},rows:s.items.map((x,k)=>row(x.label,(x.diff>0?'+':x.diff<0?'−':'')+one(Math.abs(x.diff)),`${one(x.a)} → ${one(x.b)}`,x.diff<0?'r':'g',{i:k,on:sel===k,tint:true})),
      notes:[{t:`${dayName(s.a,lang)} ${T('←','→')} ${dayName(s.b,lang)}`}],alt:T('حلقة لكل آلة، طولها عدد الأمتار','Un arc par machine, long selon les mètres')};
  }
  if(s.type==='hero'||s.type==='order'){
    const C={warn:'a',good:'g',info:'b',bad:'a'},parts=s.type==='hero'?s.parts:[{label:T('ما خلصش','Impayé'),value:s.debt,tone:'warn'},{label:T('خلص','Payé'),value:s.paid,tone:'good'},{label:T('عند Yalidine','Chez Yalidine'),value:s.at_carrier,tone:'info'},{label:T('يُدفع عند التسليم','À la livraison'),value:s.undelivered_due,tone:''}].filter(p=>p.value>0);
    const i=sel>=0&&sel<parts.length?sel:0,total=parts.reduce((n,p)=>n+p.value,0),debt=parts.some(p=>p.tone==='warn');
    return {...base,kind:'debts',tone:debt?'a':'g',pick:i,data:{tone:debt?'a':'g',sel:0,items:parts.map(p=>({n:p.label,v:p.value,a:plain(p.value),c:C[p.tone]||'n'}))},rows:parts.map((p,k)=>row(p.label,F(p.value,'da'),Math.round(p.value/total*100)+'%',C[p.tone]||'n',{i:k,on:k===i})),alt:T('حلقة مقسومة بين المدفوع والباقي','Anneau partagé entre payé et restant')};
  }
  if(s.type==='action'&&hasRing(s))return {...base,kind:'debts',data:{sel:0,items:[{n:T('هذه العملية','Cette opération'),v:s.amount,a:plain(s.amount),c:'g'},...(s.after>0?[{n:T('يبقى','Reste'),v:s.after,a:plain(s.after),c:s.kind==='client_payment'?'':'n'}]:[])]},pick:0,alt:s.title};
  if(s.type==='bars'){
    const items=s.items.slice(0,8);
    return {...base,kind:'compare',pick:sel,tone:items.every(x=>x.value<0)?'r':'g',data:{items:items.map(x=>({n:String(x.label),b:Number(x.value)||0}))},rows:s.items.map((x,k)=>row(String(x.label),F(x.value,s.unit),'',x.value<0?'r':'g',{i:k<8?k:-1,on:sel===k})),alt:s.title};
  }
  return base;
}
/** Couleur de toute la page selon la réponse. */
export const answerTone=(scene,m)=>m?.error?'r':scene?scene.tone:'g';

const pl=(n,a)=>n===1?a[0]:n===2?a[1]:n<=10?`${n} ${a[2]}`:`${n} ${a[3]}`;
/** Accueil : ce qu'il faut faire en premier, déduit des données (sans IA). */
export function homeOf(f,name='',hour=9){
  const hi=`${hour<12?'صباح الخير':'مساء الخير'}${name?' '+name:''}`,off={kind:'calm',data:{},rows:[],notes:[],tone:'g',hi,say:'واش تحب تعرف على الورشة؟',alt:''};
  if(!f)return off;
  const st={...f.orders||{}},late=f.late||[],n=k=>Math.max(0,Number(st[k])||0),low=(f.rolls||[]).filter(r=>r.left<20).sort((a,b)=>a.left-b.left);
  for(const o of late)if(st[o.status])st[o.status]--;
  const G=[['ready_to_print','جاهزة للطباعة','g','شكون الطلبات الجاهزة للطباعة؟'],['printing','في الطباعة','g','واش راهو يتطبع دك؟'],['printed','مطبوعة','g','شكون الطلبات المطبوعة؟'],['ready_pickup','جاهزة للاستلام','g','شكون الطلبات الجاهزة للاستلام؟'],['in_design','في التصميم','g','شكون الطلبات اللي في التصميم؟'],['shipped','عند شركة التوصيل','a','وين وصلت الطرود؟'],['new','جديدة','w','شكون الطلبات الجديدة؟']];
  const rows=[...(late.length?[row(late.length>1?'متأخرة عن موعدها':`متأخر، ${late[0].client}`,String(late.length),'','r',{order:late.length===1?late[0].id:null,q:'شكون الطلبات المتأخرة؟'})]:[]),...G.filter(g=>n(g[0])).map(g=>row(g[1],String(n(g[0])),'',g[2],{q:g[3]}))];
  const orders=[{n:n('new'),c:'w'},{n:n('ready_to_print')+n('printing')+n('in_design'),c:'g'},{n:late.length,c:'r',late:1},{n:n('printed')+n('ready_pickup'),c:'g'},{n:n('shipped'),c:'a'}].filter(o=>o.n),tot=orders.reduce((s,o)=>s+o.n,0);
  if(tot>70)for(const o of orders)o.n=Math.max(1,Math.round(o.n*70/tot));
  const ready=n('ready_to_print'),say=late.length>1?`ابدأ بالمتأخرين: ${late.slice(0,3).map(o=>o.code).join('، ')}${late.length>3?'…':''}`:late.length?`ابدأ بالطلب ${late[0].code}، فات موعده`:low.length?`وجّد رولو لـ ${low[0].machine}`:ready?`عندك ${pl(ready,['طلب واحد','طلبان','طلبات','طلبًا'])} للطباعة`:'كل شيء ماشي مليح';
  const notes=low.length&&(late.length||low.length>1)?[{t:low.map(r=>`${r.machine} باقي له ${plain(Math.round(r.left*10)/10)} م`).join('، ')+'. وجّد رولو جديد.',c:'a'}]:low.length?[{t:`باقي فيه ${plain(Math.round(low[0].left*10)/10)} م فقط.`,c:'a'}]:[];
  const machines=(f.rolls||[]).map(r=>({name:String(r.machine||r.code),left:Math.round(r.left*10)/10,length:r.length||100}));
  return {...off,rows,notes,say,tone:late.length?'r':low.length?'a':'g',kind:machines.length?'home':'calm',data:{machines,orders},alt:'ما بقي في رولو كل آلة، ونقطة ضوء لكل طلب جارٍ'};
}
/** Colonne de gauche à l'accueil : chiffres du moment, chacun ouvre sa question. */
export const homeTiles=f=>f?[['ديون الزبائن',plain(f.debt)+' دج','شكون من الزبائن ما خلصش وشحال عليه؟'],['الصندوق والخزائن',plain(f.cash)+' دج','رصيد الصندوق والخزائن وآخر الحركات'],['طُبع أمس',f.yesterday_m==null?'—':one(f.yesterday_m)+' متر','شحال طبعنا البارح مقارنة بأول البارح؟'],['حاضرون الآن',plain(f.present),'من حضر اليوم ومن خرج؟'],['عند Yalidine',plain(f.yalidine)+' دج','وين وصلت طرود Yalidine وشحال من الدراهم عندهم؟'],['أجور هذا الشهر','اسأل','أجور هذا الشهر لكل عامل'],['أفضل الزبائن','اسأل','أفضل الزبائن حسب الهامش هذا الشهر']]:[];
