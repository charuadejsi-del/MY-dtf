// De la phrase lue aux valeurs utiles à chaque opération : quelle commande, quel montant, quelle heure, quel service, quel motif.
import {clean} from './text.js';import {UNDONE} from './answers.js';
const has=(s,...l)=>new RegExp(`(?<!\\p{L})(?:${l.join('|')})(?!\\p{L})`,'u').test(s);
const STATUS=[['ready_to_print','(?:يستن|ينتظر|تنتظر|في انتظار|en attente)\\p{L}* (?:d )?(?:ال|ل)?(?:طبع|طباعه|امبريسيون|impression)','جاهز\\p{L}* لل?طباع\\p{L}*','واجد\\p{L}* لل?طباع\\p{L}*','للطباع\\p{L}*','نطبع\\p{L}*','يتطبع','a imprimer','pretes? a imprimer','pretes? pour l impression'],['in_design','تصميم','التصميم','للتصميم','مصمم','المصمم','design','designer','conception','graphiste'],['printing','قيد الطباعه','في الطباعه','تتطبع','راهي تطبع','en impression','en cours d impression','a l impression','impression'],['printed','مطبوع\\p{L}*','المطبوع\\p{L}*','imprimees?','en presse','a la presse','ضغط','الضغط'],['new','جديد\\p{L}*','الجديد\\p{L}*','nouvelles?','jdid\\p{L}*','jdad','ما تاكدتش','تاكيد','confirmer','confirmation','a confirmer'],['ready_pickup','استلام','للاستلام','واجد\\p{L}*','الواجد\\p{L}*','جاهز\\p{L}*','الجاهز\\p{L}*','يستن\\p{L}*','تنتظر','pretes?','recuperer','retirer','attend\\p{L}* le client','en attente du client','wajd\\p{L}*'],['shipped','توصيل','مع التوصيل','livraison','en livraison'],['delivered','مسلم\\p{L}*','المسلم\\p{L}*','تسلم\\p{L}*','livrees?'],['cancelled','ملغ\\p{L}*','الملغ\\p{L}*','annulees?']];
export const OPEN=['new','in_design','ready_to_print','printing','printed','ready_pickup'];
const NO='(?:لم|لا|غير|ال?غير|ليس\\p{L}*|مش|ماشي|موش|نون|مازال\\p{L}*|ماهيش|راهي مش|pas|pas encore|non|jamais|ne sont pas|sont pas)\\s+(?:encore\\s+|بعد\\s+|ما\\s+|تتم\\s+|يتم\\s+)?',MA='(?:ما|ma)\\s+';
const PRINT='(?:ال)?(?:تتطبع|تنطبع|تطبع|يتطبع|نطبع|طباع|مطبوع|انطبع|imprim|امبريم)\\p{L}*',READY='(?:ال)?(?:جاهز|واجد|pret|wajd)\\p{L}*',GIVEN='(?:ال)?(?:تتسلم|تسلم|يتسلم|سلم|مسلم|livre|remis)\\p{L}*';
const never=x=>new RegExp(`(?<!\\p{L})(?:${NO}${x}|${MA}(?=\\p{L}*ش(?!\\p{L})|\\p{L}*ch(?!\\p{L})|ت\\p{L}*)${x})(?!\\p{L})`,'u'),UN=[['printed',never(PRINT)],['printed',/(?<!\p{L})(?:ما|ma) (?:دار|dar)\p{L}* (?:امبريم|طباع|imprim|l?impress)\p{L}*|(?<!\p{L})(?:ما|ma) (?:خرج|khrej)\p{L}* (?:من|men|mel) (?:ال)?(?:امبريسيون|طباعه|طبع|impression)/u],['ready',never(READY)],['delivered',never(GIVEN)]];
export function statusOf(s){if(/(?:طباعه|impression) (?:و ?(?:ال)?|et (?:en |la )?)(?:تصميم|design|conception)|تصميم و ?(?:ال)?طباعه/.test(s))return null;const no=UN.find(([,r])=>r.test(s));if(no)return UNDONE[no[0]];for(const [k,...l] of STATUS)if(has(s,...l))return [k];return null}

const SRV='uv\\s*dtf\\s*tpu|uv\\s*tpu|dtf\\s*tpu|tpu|يو ?في دي تي اف تي بي يو|uv\\s*dtf|uvdtf|يو ?في دي تي اف|uv|يو ?في|يوفي|dtf(?: textile)?|دي ?تي ?اف|autocol\\p{L}*|stickers?|ا[وط]+كول\\p{L}*|اوتوكول\\p{L}*|ملصق\\p{L}*|sublim\\p{L}*|س[يو]+بليم\\p{L}*';
const srvId=x=>/tpu|تي بي يو/.test(x)?'uvtpu':/^(uv|يو|يوفي)/.test(x)?'uvdtf':/^(dtf|دي)/.test(x)?'dtf':/^(auto|stick|ا|ملصق)/.test(x)?'autocol':'sublimation';
const FLAT=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');
/** Services cités, dans l'ordre ; `from` : cité comme l'ancien (« ماشي dtf », « de dtf »). */
export function servicesIn(s,list=[]){
  const out=[];for(const m of s.matchAll(new RegExp(`(?<!\\p{L})(?:(ماشي|ليس|pas|de|du|من|بلاصه|au lieu de|au lieu du|men)\\s+(?:du\\s+|en\\s+|le\\s+)?)?(?:ال|لل|ل|ب)?(${SRV})(?!\\p{L})`,'gu'))){
    const id=srvId(m[2]),hit=list.find(x=>FLAT(x.id)===id)||list.find(x=>FLAT(x.name).includes(id==='autocol'?'autocol':id==='uvtpu'?'tpu':id));out.push({id:hit?.id??id,name:hit?.name??m[2],from:!!m[1]&&!(m[1]==='du'||m[1]==='de'&&/c est de$/.test(s.slice(0,m.index+2)))})}
  return out;
}
const PLACE='(?:لا?كاس\\p{L}*|(?:ال)?كاسه|(?:ال)?صندوق|للصندوق|(?:ال)?كونتوار|la ?caisse|caisse|kasa|kasse|sandou9|comptoir)|(?:ال|لل)?خزنه(?: ?(?:رقم )?(?:1|2|الاولي|الثانيه))?|(?:le )?coffre(?: ?[12])?';
const placeId=x=>/خزن|coffre/.test(x)?(/2|الثاني/.test(x)?'vault2':'vault1'):'reception';
/** « من الصندوق إلى الخزنة » -> {from,to}. */
export function places(s){
  const r={from:null,to:null},free=[];
  for(const m of s.matchAll(new RegExp(`(?:(?<!\\p{L})(من|de|du|men|depuis)\\s+|(?<!\\p{L})(الي|ل|vers|au|a|dans|في|f|l|to)\\s+)?(${PLACE})(?!\\p{L})`,'gu'))){const id=placeId(m[3]);if(m[1])r.from??=id;else if(m[2]||/^لل/.test(m[3]))r.to??=id;else free.push(id)}
  for(const id of free){if(!r.from&&r.to!==id)r.from=id;else if(!r.to&&r.from!==id)r.to=id}
  return r;
}
const NOTE=[['p11','تدخين','يدخن','دخان','يكمي','fume\\p{L}*','cigarettes?','clope','tabac'],['p01','بلا اذن','بدون اذن','بلا ما يقول','خرج بلا\\p{L}*','بدون اخبار','بلا اخبار','بدون ما يخبر','بلا ما يخبر','بلا ما يعلم','بدون علم','sans informer','غادر\\p{L}*','sans permission','sans autorisation','sans prevenir','quitte\\p{L}*'],['p02','توقف','التوقف','يتوقف','يحبس','تلفون','التلفون','تيليفون','هاتف','الهاتف','يدور','pauses?','telephone','phone','portable','تاخر','retard','متاخر'],['p08','شجار','تشاجر','يسب','سب','فوضي','insult\\p{L}*','dispute\\p{L}*','bagarre','cri\\p{L}*'],['p07','احترام','الاحترام','respect\\p{L}*','impoli'],['p03','تعليمات','ما يسمعش','لا يسمع','جدال','يجادل','obei\\p{L}*','instructions?','n ecoute pas','discute'],['p05','رفض مهمه','رفض الخدمه','رفض يخدم','رفض','refus\\p{L}*'],['p13','عمدا','متعمد','expres','volontairement'],['p12','ادوات','الادوات','معدات','المعدات','كسر','outils?','materiel','casse\\p{L}*'],['p09','اسرار','سر','secrets?'],['p10','دخل ناس','اجانب','etrangers?'],['p14','شخصيه','personnel\\p{L}*'],['p15','لباس','زي','الزي','tenue'],['p16','نظافه','النظافه','قمامه','وسخ','proprete','nettoy\\p{L}*','sale'],['p17','ترتيب','ما رتبش','range\\p{L}*'],['p04','تقصير','التقصير','اهمال','الاهمال','مهمل','خسر','غلط','اخطاء','neglig\\p{L}*','mal travaille','erreurs?','mauvais travail','perte']];
const GIFT=[['r01','منضبط\\p{L}*','انضباط','الانضباط','ملتزم\\p{L}*','الالتزام','discipline\\p{L}*','serieux','ponctuel\\p{L}*'],['r04','ساعد\\p{L}*','مساعده','aide\\p{L}*'],['r03','سرعه','بسرعه','بالزربه','vite','rapide\\p{L}*'],['r08','فكره','idee\\p{L}*'],['r05','مبادره','حل مشكل\\p{L}*','initiative','solution'],['r07','تنظيم','التنظيم','منظم','ترتيب','رتب','نظافه','النظافه','نظيف','proprete','propre'],['r06','حافظ\\p{L}*','المعدات','materiel'],['r02','جوده','مليح','متقن','qualite','bien travaille','bon travail','khdem mli7']];
export const noteCode=(s,gift)=>(gift?GIFT:NOTE).find(([,...l])=>has(s,...l))?.[0]??null;
const CAT=[['utilities','كهرباء','الكهرباء','ماء','الماء','غاز','انترنت','الانترنت','كراء','الكراء','electricite','eau','gaz','internet','loyer','facture'],['food','غداء','الغداء','غدا','فطور','عشاء','قهوه','اكل','repas','dejeuner','cafe','manger','restaurant'],['transport','نقل','تنقل','بنزين','البنزين','مازوت','تاكسي','transport','essence','gasoil','mazout','taxi'],['cleaning','تنظيف','نظافه','صابون','nettoyage','produit\\p{L}* d entretien','javel'],['maintenance','صيانه','تصليح','ميكانيسيان','maintenance','reparation','technicien'],['parts','قطع غيار','قطعه','بياسه','pieces?','piece'],['packaging','تغليف','كرتون','سكوتش','علب','صاشي','emballage','scotch','cartons?','sachets?']];
export const category=s=>CAT.find(([,...l])=>has(s,...l))?.[0]??'other';
const FILLER=/^(?:سجل|زيد|دير|حط|قيد|مصروف|المصروف|مصاريف|خرجه|شراء|شريت|شرينا|خلصت|صرفت|دفعت|ب|بـ|علي|تاع|نتاع|من|في|ل|الصندوق|كاش|نقدا|enregistre\p{L}*|ajoute\p{L}*|note\p{L}*|mets?|depense\p{L}*|achat|frais|une?|des?|du|la|le|les|l|d|j|ai|on|a|pour|achete\p{L}*|paye\p{L}*|chrit|sraft|khalast|sajel|zid|masrouf|b|da|dinars?|svp|stp|اليوم|aujourd|hui|aujourdhui|خذيت|خرج|sors|sortir|pris|caisse|باش|نشري|acheter|et|و)$/u;
/** Ce qui a été acheté : les mots qui restent, écrits comme le gérant les a écrits. */
export function subject(tokens,filler=FILLER){return tokens.filter(t=>!t.k&&!filler.test(t.w)).map(t=>t.w).join(' ').trim()}
export const transfer=s=>has(s,'تحويل','virement','ccp','baridi\\p{L}*','بريدي','par compte');
export const down=s=>has(s,'نقص\\p{L}*','انقص','تخفيض','خصم','روميز','هبط','remise','reduction','baiss\\p{L}*','diminu\\p{L}*','enlev\\p{L}*','moins','na9es'),up=s=>has(s,'زيد\\p{L}*','زود','ارفع','augment\\p{L}*','ajout\\p{L}*','mont\\p{L}*','zid','plus');
/** « في النهار », « par semaine » : la durée d'un objectif. */
export const perOf=s=>has(s,'(?:في |ف|بـ?)?(?:ال)?نهار','في اليوم','فاليوم','لليوم','يوميا','كل يوم','par jour','la journee','quotidien\\p{L}*','fnhar','nhar')?'day':has(s,'(?:في |ف)?(?:ال)?اسبوع','(?:في |ف)?(?:ال)?سمانه','اسبوعيا','par semaine','la semaine','hebdo\\p{L}*')?'week':has(s,'(?:في |ف)?(?:ال)?عام','(?:في )?(?:ال)?سنه','par an','l annee','annuel\\p{L}*')?'year':'month';
export const everyone=s=>has(s,'كل','جميع','كامل','كاملين','الكل','الاخرين','الباقي','tous','tout le monde','toute l equipe','les autres','autres?','kamel','ga3')||staff(s);
/** « tous les employés », avec les fautes de frappe habituelles. */
export const STAFF=/^(?:و|ل|لل|ال|لـ)?(?:ال)?(?:عمال|عمالين|خدامين|خدامه|موظفين|عاملين)$|^(?:empl\p{L}*|travail\p{L}*|ouvri\p{L}*|perso\p{L}*|3omal|khedamin|staff)$/u;
export const staff=s=>/(?<!\p{L})(?:(?:و|ل)?(?:كل|جميع|قاع|كامل)|ga3|tou[st]?e?s?|autres?)\s+(?:les |le |l |la |el )?(?:autres? )?(?:ال|لل)?(?:عمال|خدام|موظف|عاملين|empl|travail|ouvri|perso|3omal|khedam|equipe)/u.test(s)||/(?:العمال|الخدامين|الموظفين) (?:كامل|كاملين|الكل|كل)/.test(s);
const TO=/^(?:الي|ل|لـ|a|au|=|يولي|ولات|تولي|تكون|c|est|هو|هي|to|l|devient|vers|fait|فيها|طولها|سعرها|قياسها)$/,OF=/^(?:من|في|علي|de|du|sur|dans|pour|ل|تاع|f|3la)$/;
/** Range les valeurs selon l'intention. `need` : ce que l'opération attend (code, amount, len, time, copies). */
export function values(r,need){
  const {tokens,values:v}=r,out={codes:[...new Set(v.N)],amount:v.A[0]??null,len:v.L[0]??null,time:v.T[0]??null,minutes:v.U[0]??null,percent:v.P[0]??null,copies:null,absolute:false,extra:[]};
  // Nombres nus, dans l'ordre, sans le numéro d'un coffre.
  const q=[];tokens.forEach((t,i)=>{if(t.k!=='Q')return;const p=tokens[i-1]?.w||'';if(/coffre|خزنه/.test(p)&&v.Q[t.i]<=2)return;q.push({n:v.Q[t.i],i,prev:p,next:tokens[i+1]?.w||''})});
  const whole=x=>Number.isInteger(x.n)&&x.n>0&&x.n<1e6,take=k=>q.splice(k,1)[0].n;
  if(need.includes('copies')){const k=q.findIndex(x=>/^(?:نسخ|نسخه|copies?|exemplaires?|fois|مرات)$/.test(x.next));if(k>=0)out.copies=take(k)}
  if(need.includes('code')&&!out.codes.length&&q.length){
    const second=need.some(x=>['amount','len','copies'].includes(x))&&out.amount===null&&out.len===null&&out.copies===null&&out.percent===null;
    let k=-1;if(second&&q.length>1){k=q.findIndex(x=>/^(?:طلبيه|طلب|commande|cmd|سعر|طول|متراج|prix|metrage|mettrage)$/.test(x.prev)&&whole(x));if(k<0&&OF.test(q.at(-1).prev)&&!TO.test(q.at(-1).prev)&&whole(q.at(-1)))k=q.length-1;if(k<0)k=q.findIndex(whole)}
    else k=q.findIndex(whole);
    if(k>=0){out.codes=[take(k)];if(!second)while(q.length&&whole(q[0]))out.codes.push(take(0))}
  }
  out.codes=[...new Set(out.codes)];
  const at=k=>tokens.findIndex(t=>t.k===k);
  if(need.includes('amount')){let i=at('A');if(out.amount===null&&q.length){i=q[0].i;out.amount=take(0)}if(i>0)out.absolute=TO.test(tokens[i-1]?.w||'')}
  if(need.includes('len')&&out.len===null&&q.length)out.len=take(0);
  if(need.includes('copies')&&out.copies===null&&q.length)out.copies=take(0);
  if(need.includes('time')&&!out.time&&q.length&&whole(q[0])&&q[0].n<=24)out.time={h:take(0)%24,m:0,sure:false};
  if(out.minutes===null&&out.time?.span&&need.includes('minutes')){out.minutes=out.time.span;out.time=null}
  if(out.minutes===null&&need.includes('minutes')&&tokens.some(t=>!t.k&&/^(?:ساعه|بساعه|heure|sa3a|saa)$/.test(t.w)))out.minutes=60;
  return out;
}
const pad=n=>String(n).padStart(2,'0');
/** Heure dite -> « 17:00 ». « خرج على 5 » se comprend le soir, « دخل على 1 » l'après-midi. */
export function hour(t,out){if(!t)return null;let h=t.h;if(!t.sure&&h>0&&h<12&&(out?h<=8:h<=5))h+=12;return `${pad(h)}:${pad(t.m||0)}`}
export {clean,has};
