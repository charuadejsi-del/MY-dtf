// Le métier départage deux personnes du même prénom : « سمير المصمم », « سمير اللي يخدم في الضغط ».
const X=(...l)=>new RegExp(`^(?:و|ب|ل|ال|لل|بال|فال|وال)?(?:${l.join('|')})$`,'u');
/** [métier, le nom de la personne qui le fait, l'endroit ou le travail, les noms en arabe et en français] */
const JOBS=[
  ['designer',X('مصمم(?:ه)?','ديزاينر','دزاينر','ديزاينور','انفوغراف','انفوغرافيست','des?[ai]?[gs][a-z]*n[a-z]*r','infograph\\p{L}*','graphist\\p{L}*'),X('تصميم','ديزاين','design','infographie','تصاميم'),'المصمّم','designer'],
  ['printer',X('طابع','طباع','امبريمور','ايمبريمور','imprimeur','operateur','اوبيراتور','machiniste?','printer'),X('طباعه','امبريسيون','امبريميري','impression','imprimerie'),'الطابع','imprimeur'],
  ['press',X('ضاغط','presseu[rs]e?'),X('ضغط','بريس','براس','لابريس','لابراس','البريساج','بريساج','press(?:e|age)?','pres','مكبس'),'الضغط','presse'],
  ['carton',X('كرتونجي','cartonnier'),X('كرتون','كارتون','كارطون','كرطون','قرطون','كارتونه','cartons?','cartonn?age','karton'),'الكرتون','carton'],
  ['courier',X('موزع','ليفرور','لفرور','سائق','سواق','شيفور','chauffeur','livreurs?','courier'),X('توزيع','ليفريزون','livraisons?'),'الموزّع','livreur'],
  ['counter',X('كاسيي','caissi\\p{L}*'),X('كونتوار','كونطوار','comptoir','استقبال','reception'),'الكونتوار','comptoir'],
  ['manager',X('مسير','جيرو','gerante?','manager'),null,'المسيّر','gérant'],
  ['poly',X('بوليفالون','بوليفالو','polyvalente?'),null,'متعدد المهام','polyvalent'],
];
const flat=s=>String(s??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\u064b-\u0652]/g,'').trim();
/** Métier d'un employé tel qu'il est saisi (press, PRESSE, CARTON…) -> une seule forme. */
export function jobOf(p){const j=flat(p?.job);if(!j)return null;if(/val[ae]nt/.test(j))return 'poly';return JOBS.find(([k,who,at])=>k===j||j.split(/[^\p{L}]+/u).some(w=>who.test(w)||at?.test(w)))?.[0]??null}
const AT={designer:['التصميم','au design'],printer:['الطباعة','à l’impression'],press:['الضغط','à la presse'],carton:['الكرتون','au carton'],courier:['التوصيل','à la livraison'],counter:['الكونتوار','au comptoir'],manager:['التسيير','à la gestion'],poly:['هذه الخدمة','à ce poste']};
/** « في الضغط », « à la presse » */
export const jobPlace=(k,f)=>AT[k]?.[f?1:0]??'';
export const jobName=(k,f)=>{const j=JOBS.find(x=>x[0]===k);return j?j[f?4:3]:''};
/** « شكون المصمم » : le mot nomme la personne. */
const person=w=>JOBS.find(([,who])=>who.test(w||''))?.[0]??null,place=w=>JOBS.find(([,who,at])=>who.test(w||'')||at?.test(w||''))?.[0]??null;
const LINK=/^(?:اللي|لي|الي|الذي|qui|li|elli|يخدم|خدام|خدامه|راه|راهو|travaille|bosse|khdam|yekhdem|في|ف|فال|a|au|la|le|les|l|sur|dans|de|du|des|d|تاع|نتاع|متاع|ديال|ta3|nta3|قسم|service|poste|عامل|العامل|موظف|هو|fi|f|fel|على|علي)$/;
/** Métier dit juste après (ou juste avant) le nom : { job, from, to } en positions de mots. */
export function jobNear(tokens,i){
  for(let k=i+1;k<tokens.length&&k<=i+6;k++){const t=tokens[k];if(t.k)break;const j=k===i+1?place(t.w):person(t.w)||place(t.w);if(j)return {job:j,from:i+1,to:k};if(!LINK.test(t.w))break}
  const b=tokens[i-1];if(b&&!b.k&&person(b.w))return {job:person(b.w),from:i-1,to:i-1};
  return null;
}
/** Métier seul, sans nom : « المصمم شحال يسالي ». */
export const jobAlone=tokens=>{const l=tokens.map((t,i)=>({i,job:t.k?null:person(t.w)})).filter(x=>x.job);return l.length===1?l[0]:null};
/** Tout métier cité dans la phrase, une seule fois. */
export const jobSaid=tokens=>{const l=[...new Set(tokens.map(t=>t.k?null:person(t.w)||(t.w.length>3?place(t.w):null)).filter(Boolean))];return l.length===1?l[0]:null};
