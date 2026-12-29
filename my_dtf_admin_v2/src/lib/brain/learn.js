// Ce que debieb AI retient : une phrase sans nom ni nombre (« شحال يسالي ‹W› ») et l'intention qu'elle porte.
import {features,predict} from './model.js';import {clean,period} from './text.js';
/** open : Claude répond, une méthode peut encore être apprise. free : raison, avis… toujours Claude. m12 : la méthode 12. */
export const OPEN='open',FREE='free',methodOf=l=>/^m(\d+)$/.exec(l||'')?.[1]??null,askClaude=l=>l===OPEN||l===FREE;
/** name : un nom de client ou d'employé tel que la dictée l'écrit (« اطلسبرينت » = Atlas Print). */
export const NAME='name';
/** Les mots qui comptent, dans l'ordre : deux phrases qui ont les mêmes disent la même chose. */
const LIGHT=/^(?:و|et|aussi|ال|هل|واش|est|ce|que|qu|من|فضلك|svp|stp|لي|الي|اللي|les|le|la|l|de|des|d|du|يا|هذا|هذه|هذي|هاد|راهي|راه|هي|هو)$/;
export const bag=tokens=>tokens.map(t=>t.k?`‹${t.k}›`:t.w).filter(w=>!LIGHT.test(w)).join(' ');
export const keyOf=tokens=>tokens.map(t=>t.k?`‹${t.k}›`:t.w).join(' ').slice(0,300).trim();
export const tokensOf=key=>String(key||'').replace(/(‹A›)\s*(?:دج|دينار|da|dinars?)(?!\p{L})/giu,'$1').replace(/(‹L›)\s*(?:متر|م|m|metres?|mètres?)(?!\p{L})/giu,'$1').split(/\s+/).filter(Boolean).flatMap(w=>{const m=/^[^\p{L}\d]*‹([NALTUPQWC])›[^\p{L}\d]*$/u.exec(w);return m?[{k:m[1],i:0}]:clean(w).split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(w=>({w}))});
const vec=f=>{const m=new Map();f.i.forEach((k,j)=>m.set(k,f.v[j]));return m};
const dot=(m,f)=>{let s=0;for(let j=0;j<f.i.length;j++)s+=(m.get(f.i[j])||0)*f.v[j];return s};
/** Les phrases retenues qui ressemblent, la meilleure par intention. */
export function similar(rows,tokens){
  if(!rows.length||!tokens.length)return [];const q=vec(features(tokens)),by=new Map();
  for(const l of rows){l.f??=features(tokensOf(l.key));const s=dot(q,l.f),o=by.get(l.label);if(s>.5&&(!o||s>o.s))by.set(l.label,{label:l.label,s,row:l})}
  return [...by.values()].sort((a,b)=>b.s-a.s);
}
// Pour rejouer un calcul, « في النهار » et « في الشهر » ne sont pas voisins : ces mots doivent être les mêmes des deux côtés.
const KEEP=/^(?:و|ف|ب|ل)?(?:ال|لل)?(?:نهار|يوم|يوميا|اسبوع|اسبوعيا|سمانه|شهر|شهريا|عام|سنه|امس|بارح|صباح|ليل|jour|journee|semaine|mois|annee|hier|aujourd|aujourdhui|matin|اكثر|اقل|فوق|تحت|اكبر|اصغر|احسن|اسوا|plus|moins|max|min|اول|اخر|dernier|derniere|premier|دخل|دخول|خرج|خروج|entree|sortie|ربح|فايده|صافي|benefice|خساره|perte|مبيعات|بيع|ventes?|مصاريف|depenses?|اجور|salaires?|دين|ديون|كريدي|credit|ساعات|سوايع|heures|متر|متراج|metres?|metrage|طلبيات|طلبيه|كوموند|commandes?|معدل|متوسط|moyenne|نسبه|pourcentage|قارن|مقارنه|compar\p{L}*|فرق|الفرق|difference|كل|غير|بلا|ما|ليس|sans|pas|سعر|prix|ثمن|تكلفه|cout|زبون|زبائن|clients?|عامل|عمال|employes?|خدمه|service|dtf|uv|tpu|autocol\p{L}*|sublim\p{L}*|خدمات|اله|الات|machines?|ملف|ملفات|fichiers?|صندوق|خزنه|caisse|coffre|مورد|موردين|fournisseurs?|yalidine|ياليدين|كولي|طرود|colis)$/u;
// Une vraie période (« هذا الشهر », « أمس ») est une valeur, comme un montant : elle peut changer. « في النهار » n'en est pas une.
const TIME=/^(?:و|ل|لل)?(?:ال)?(?:نهار|يوم|اسبوع|سمانه|شهر|عام|سنه|امس|بارح|بارحه|صباح|لبارح|جانفي|فيفري|مارس|افريل|ماي|جوان|جويليه|اوت|سبتمبر|اكتوبر|نوفمبر|ديسمبر|سبت|احد|اثنين|ثلاثاء|اربعاء|خميس|جمعه|jour|semaine|mois|annee|hier|aujourd|aujourdhui|hui|matin|lyoum|lbare7|simana|chhar)$/u,AROUND=/^(?:هذا|هذه|هذي|هاد|هاذ|هذ|ماضي|الماضي|فات|الفات|فاتت|اللي|لي|الي|ce|cette|dernier|derniere|passe|had|de|d|l|du|يوم)$/;
const plain=t=>{if(!period(t.map(x=>x.w||'').join(' ')))return t;const out=[];t.forEach((x,i)=>{if(!x.k&&TIME.test(x.w)){if(out.at(-1)?.k!=='D')out.push({k:'D',i:0})}else if(!x.k&&AROUND.test(x.w)&&((t[i+1]&&!t[i+1].k&&TIME.test(t[i+1].w))||(t[i-1]&&!t[i-1].k&&TIME.test(t[i-1].w))||(out.at(-1)?.k==='D')))return;else out.push(x)});return out};
const keepers=t=>[...new Set(t.map(x=>x.k?'‹'+x.k:KEEP.test(x.w)?x.w.replace(/^(?:و|ف|ب|ل)?(?:ال|لل)(?=.{3})/,''):null).filter(Boolean))].sort().join(' ');
/** Une phrase presque identique décide ; une phrase voisine ne fait que pousser le modèle dans le bon sens. */
export function recall(rows,tokens,list,{strict=()=>false}={}){
  const said=plain(tokens),mine=keepers(said),special=r=>methodOf(r.label)||askClaude(r.label);
  const calc=rows.filter(r=>{if(!special(r))return false;if(r.keep==null){const t=plain(tokensOf(r.key));r.keep=keepers(t);r.f=features(t)}return r.keep===mine});
  const near=[...similar(rows.filter(r=>!special(r)),tokens),...similar(calc,said)].sort((a,b)=>b.s-a.s),b=near[0];if(!b)return null;const top=list[0];
  const need=strict(b.label)?.93:methodOf(b.label)||askClaude(b.label)?.9:.86,clash=near[1]&&near[1].s>b.s-.03;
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
/** Un montant, une longueur ou un pourcentage dans une question qui ne s'en sert pas est une condition : « طلبيات اليوم فوق 5000 دج ». */
export const spare=(tokens,label)=>!['calc','goal','prices','order','o_price'].includes(label)&&tokens.some(t=>t.k==='A'||t.k==='P'||(t.k==='L'&&label!=='production'));
/** La phrase demande-t-elle plus que ce que cette intention sait dire ? */
export function beyond(s,label,act){if(label==='overview')return WHY.test(s);if(['calc','goal','prices','production'].includes(label))return WHY.test(s)||ADVICE.test(s);if(act)return WHY.test(s)&&!/(?:سبب|ملاحظ|motif)/.test(s)||ADVICE.test(s);return WHY.test(s)||ADVICE.test(s)||IF.test(s)||(!label.startsWith('t_')&&MORE.test(s))}
