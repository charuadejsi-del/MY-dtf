// Ce que debieb AI retient : une phrase sans nom ni nombre (« شحال يسالي ‹W› ») et l'intention qu'elle porte.
import {features,predict} from './model.js';import {clean} from './text.js';
export const OPEN='open';
export const keyOf=tokens=>tokens.map(t=>t.k?`‹${t.k}›`:t.w).join(' ').slice(0,300).trim();
export const tokensOf=key=>String(key||'').split(/\s+/).filter(Boolean).flatMap(w=>{const m=/^[^\p{L}\d]*‹([NALTUPQWC])›[^\p{L}\d]*$/u.exec(w);return m?[{k:m[1],i:0}]:clean(w).split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(w=>({w}))});
const vec=f=>{const m=new Map();f.i.forEach((k,j)=>m.set(k,f.v[j]));return m};
const dot=(m,f)=>{let s=0;for(let j=0;j<f.i.length;j++)s+=(m.get(f.i[j])||0)*f.v[j];return s};
/** Les phrases retenues qui ressemblent, la meilleure par intention. */
export function similar(rows,tokens){
  if(!rows.length||!tokens.length)return [];const q=vec(features(tokens)),by=new Map();
  for(const l of rows){l.f??=features(tokensOf(l.key));const s=dot(q,l.f),o=by.get(l.label);if(s>.5&&(!o||s>o.s))by.set(l.label,{label:l.label,s,row:l})}
  return [...by.values()].sort((a,b)=>b.s-a.s);
}
/** Une phrase presque identique décide ; une phrase voisine ne fait que pousser le modèle dans le bon sens. */
export function recall(rows,tokens,list,{strict=()=>false}={}){
  const near=similar(rows,tokens),b=near[0];if(!b)return null;const top=list[0];
  const need=strict(b.label)?.93:.86,clash=near[1]&&near[1].s>b.s-.03;
  if(b.s>=.97||(b.s>=need&&!clash&&(top.label===b.label||top.p<.9)))return {label:b.label,p:.97,s:b.s,row:b.row,sure:true};
  const up=new Map(near.map(x=>[x.label,x.s])),out=list.map(x=>({label:x.label,p:x.p*Math.exp(9*Math.max(0,(up.get(x.label)||0)-.6))})),z=out.reduce((a,x)=>a+x.p,0)||1;
  return {list:out.map(x=>({label:x.label,p:x.p/z})).sort((a,b)=>b.p-a.p)};
}
/** Autres façons de dire proposées par Claude : on garde celles qui apprennent quelque chose et ne contredisent pas ce qui est déjà sûr. */
export function usable(model,label,key,lines){
  const kinds=t=>[...new Set(t.filter(x=>x.k&&'WCN'.includes(x.k)).map(x=>x.k))].sort().join(''),want=kinds(tokensOf(key)),seen=new Set([key]),out=[];
  for(const l of lines||[]){if(typeof l!=='string'||/\d/.test(l))continue;const t=tokensOf(l),k=keyOf(t);if(t.length<2||t.length>30||kinds(t)!==want||seen.has(k))continue;seen.add(k);const p=predict(model,t)[0];if(p.p>(p.label===label?.93:.95))continue;out.push(k)}
  return out.slice(0,16);
}

// Une raison, une comparaison, un avis, une condition : nos réponses toutes faites ne suffisent pas, même quand le sujet est reconnu.
const R=(...l)=>new RegExp(`(?:^| )(?:و|ف)?(?:${l.join('|')})(?= |$)`,'u');
const WHY=R('علاش','علاه','لماذا','لاش','بسبب واش','pourquoi','prq','pk','pq','3lach','3lah','a cause de quoi'),ADVICE=R('رايك','واش رايك','تنصح\\p{L}*','انصح\\p{L}*','نصيحه','اقترح\\p{L}*','تقترح','conseil\\p{L}*','propos\\p{L}*','que penses tu','ton avis','واش لازم ندير','كيفاش نقدر','كيفاش نزيد','comment (?:faire|augmenter|ameliorer|reduire)'),IF=R('لوكان','لو كان','لو','اذا','ila','si','imaginons','نفرض');
const MORE=R('قارن\\p{L}*','مقارنه','الفرق','فرق','compar\\p{L}*','difference','vs','versus','ما عدا','ماعدا','من غير','sauf','excepte','hors','معدل','متوسط','moyenne','نسبه','pourcentage','توقع\\p{L}*','prevision\\p{L}*','الجاي','الجايه','القادم','القادمه','prochaine?','غدوه','غدا','demain','يوم بيوم','par jour','jour par jour','كل يوم','par semaine','par client','par service','par machine','لكل زبون','حسب','(?:فوق|اكثر من|اقل من|تحت|plus de|moins de|superieur a|inferieur a) ‹?\\d*','اكبر من','اصغر من');
/** La phrase demande-t-elle plus que ce que cette intention sait dire ? */
export function beyond(s,label,act){if(label==='overview')return WHY.test(s);if(['calc','goal','prices','production'].includes(label))return WHY.test(s)||ADVICE.test(s);if(act)return WHY.test(s)&&!/(?:سبب|ملاحظ|motif)/.test(s)||ADVICE.test(s);return WHY.test(s)||ADVICE.test(s)||IF.test(s)||(!label.startsWith('t_')&&MORE.test(s))}
