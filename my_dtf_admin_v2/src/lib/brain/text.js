// Lecture d'une phrase du gérant : darija, arabe, français, ou les trois mélangés. Rend des mots propres et des valeurs étiquetées
// (N numéro de commande, A montant, L longueur, T heure, U durée, P pourcentage, D jour, Q nombre nu). Aucune donnée ne sort d'ici.
const AR_DIGITS='٠١٢٣٤٥٦٧٨٩',FA_DIGITS='۰۱۲۳۴۵۶۷۸۹';
export function clean(s){
  return String(s??'').replace(/[٠-٩]/g,c=>AR_DIGITS.indexOf(c)).replace(/[۰-۹]/g,c=>FA_DIGITS.indexOf(c)).toLowerCase()
    .replace(/[\u2066-\u2069\u200e\u200f\u061c]/g,'').replace(/[\u00a0\u202f]/g,' ').normalize('NFD').replace(/[\u0300-\u036f\u064b-\u0652\u0640\u0670]/g,'').normalize('NFC')
    .replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/ؤ/g,'و').replace(/ئ/g,'ي').replace(/[گڨ]/g,'ق').replace(/پ/g,'ب').replace(/ڤ/g,'ف').replace(/چ/g,'ش')
    .replace(/[’'`´]/g,' ').replace(/œ/g,'oe').replace(/٫/g,'.').replace(/٬/g,'').replace(/(\p{L})\1{2,}/gu,'$1');
}
/** Mot sans article ni voyelle finale variable : « الطلبية » = « طلبيه ». */
export const bare=w=>/^(?:وال|بال|فال|كال|لل|ال)[\u0600-\u06ff]{3,}$/.test(w)?w.replace(/^(?:وال|بال|فال|كال|لل|ال)/,''):w;

// ---------- Nombres en lettres ----------
const AR_N={'صفر':0,'واحد':1,'وحده':1,'اثنين':2,'اثنان':2,'ثنين':2,'زوج':2,'جوج':2,'ثلاثه':3,'ثلاث':3,'تلاته':3,'تلات':3,'ثلث':3,'تلت':3,'اربعه':4,'اربع':4,'ربعه':4,'ربع':4,'خمسه':5,'خمس':5,'سته':6,'ست':6,'ستت':6,'سبعه':7,'سبع':7,'ثمانيه':8,'ثمانيا':8,'ثمان':8,'ثمنيه':8,'تمنيه':8,'ثمن':8,'تمن':8,'تسعه':9,'تسع':9,'عشره':10,'عشر':10,
  'احداش':11,'حداش':11,'حداعش':11,'اثناش':12,'ثناش':12,'طناش':12,'اثناعش':12,'ثلطاش':13,'تلطاش':13,'ربعطاش':14,'اربعطاش':14,'خمسطاش':15,'خمستاش':15,'سطاش':16,'ستاش':16,'سبعطاش':17,'سبعتاش':17,'ثمنطاش':18,'تمنطاش':18,'تسعطاش':19,'تسعتاش':19,
  'عشرين':20,'عشرون':20,'ثلاثين':30,'ثلاثون':30,'تلاتين':30,'اربعين':40,'اربعون':40,'ربعين':40,'خمسين':50,'خمسون':50,'ستين':60,'ستون':60,'سبعين':70,'سبعون':70,'ثمانين':80,'ثمانون':80,'تمانين':80,'تسعين':90,'تسعون':90,
  'ميه':100,'مييه':100,'مايه':100,'ميا':100,'ميات':100,'ميتين':200,'مييتين':200,'مايتين':200,'ثلاثميه':300,'ثلثميه':300,'تلتميه':300,'ربعميه':400,'اربعميه':400,'خمسميه':500,'ستميه':600,'سبعميه':700,'ثمنميه':800,'ثمانميه':800,'تمنميه':800,'تسعميه':900,
  'الف':1000,'الفين':2000,'الاف':1000,'لاف':1000};
const FR_N={zero:0,un:1,une:1,deux:2,trois:3,quatre:4,cinq:5,six:6,sept:7,huit:8,neuf:9,dix:10,onze:11,douze:12,treize:13,quatorze:14,quinze:15,seize:16,vingt:20,vingts:20,trente:30,quarante:40,cinquante:50,soixante:60,cent:100,cents:100,mille:1000,alf:1000,elf:1000,laf:1000,alfin:2000,mya:100,miya:100,mia:100,mitin:200,zouj:2,tlata:3,reb3a:4,rab3a:4,khamsa:5,seta:6,sab3a:7,tmenya:8,tes3a:9,'3achra':10,'3echrin':20,'3ichrin':20,tlatin:30,reb3in:40,khamsin:50,setin:60,seb3in:70,tmanin:80,tes3in:90};
const word=w=>{if(w in FR_N)return FR_N[w];if(w in AR_N)return AR_N[w];const b=bare(w);return b in AR_N?AR_N[b]:null};
/** Un mot isolé comme « un », « زوج » ou « ربع » n'est un nombre que devant une unité ou après une étiquette. */
const ALONE=/^(?:un|une|six|dix|neuf|cent|cents|mia|mya|واحد|وحده|زوج|جوج|ربع|ست|ستت|ثلث|تلت|ثمن|عشر|خمس|سبع|تسع|ميات)$/;
const UNIT=/^(?:متر|امتار|متره|م|m|metre|metres|mtr|ساعه|ساعات|سوايع|ساعتين|heure|heures|h|دقيقه|دقايق|دقيقه|minute|minutes|min|دج|دينار|da|dinar|dinars|الف|الاف|mille|مليون|ملاين|ملايين|million|millions|نسخ|نسخه|copie|copies|سنتيم|بالميه|بالمييه)$/;
const LABEL=/^(?:md|طلبيه|طلب|طلبيات|طلبات|كوموند|كماند|كوماند|commande|commandes|cmd|cde|رقم|numero|num|ساعه|علي|الي|ل|a|vers)$/;
function wordsToNumbers(s){
  const parts=s.split(/(\s+)/),out=[];let i=0;const w=k=>parts[k*2],n=(parts.length+1)/2;
  while(i<n){
    let k=i,total=0,cur=0,used=0,last=null;
    for(;k<n;){
      let t=w(k),v=word(t),and=false;
      if(v===null&&used&&/^و[\u0600-\u06ff]{2,}$/.test(t)){v=word(t.slice(1));and=true}
      if(v===null&&used&&(t==='و'||t==='et')&&k+1<n&&word(w(k+1))!==null){k++;t=w(k);v=word(t);and=true}
      if(v===null)break;
      if(last!==null&&!and&&/[\u0600-\u06ff]/.test(t)&&v<100&&last<100&&!(v===10&&last<10))break; // « ثلاثة خمسة » : deux nombres
      if(t==='vingt'||t==='vingts')cur=last===4?cur-4+80:cur+20;
      else if(v===1000){cur=cur||1;total+=cur*1000;cur=0}
      else if(v===2000){total+=2000}
      else if(v===100)cur=last!==null&&last>=1&&last<=9?cur-last+last*100:cur+100;
      else cur+=v;
      last=v;used++;k++;
    }
    if(!used){out.push(w(i));i++;continue}
    const next=k<n?bare(w(k)):'',prev=i?bare(w(i-1)):'';
    if(used===1&&ALONE.test(w(i))&&!UNIT.test(next)&&(!LABEL.test(prev)||/^(?:une?|واحد|وحده|زوج|جوج)$/.test(w(i)))){out.push(w(i));i++;continue}
    out.push(String(total+cur));i=k;
  }
  return out.join(' ');
}

// ---------- Jours ----------
const DAYS=[['احد','dimanche','lahad'],['اثنين','lundi','thnin','اتنين'],['ثلاثاء','ثلاثا','mardi','tlata','تلاتاء'],['اربعاء','اربعا','mercredi','larb3a','لاربعا'],['خميس','jeudi','khmis'],['جمعه','vendredi','djem3a','jem3a'],['سبت','samedi','sebt']];
const MONTHS=[['جانفي','يناير','janvier'],['فيفري','فبراير','fevrier'],['مارس','mars'],['افريل','ابريل','avril'],['ماي','مايو','mai'],['جوان','يونيو','juin'],['جويليه','يوليو','juillet'],['اوت','اغسطس','aout'],['سبتمبر','septembre'],['اكتوبر','octobre'],['نوفمبر','novembre'],['ديسمبر','decembre']];
const iso=d=>d.toISOString().slice(0,10),shift=(day,n)=>iso(new Date(Date.parse(day)+n*864e5));
export const todayIn=(now=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Algiers',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
const W=(...l)=>new RegExp(`(?<![\\p{L}\\d])(?:${l.join('|')})(?![\\p{L}\\d])`,'u');
const RX={
  before:W('اول امس','اول البارح','اول ليبارح','اولمبارح','قبل امس','قبل البارح','avant hier','awel lbare7'),
  yesterday:W('امس','البارح','البارحه','لبارح','ليبارح','مبارح','hier','lbare7','elbareh','lbareh','yesterday'),
  today:W('اليوم','ليوم','ليومه','النهارده','نهار اليوم','aujourd hui','aujourdhui','aujourdui','ajourdhui','ojourdhui','auj','lyoum','lyom','elyoum','lioum','ce jour','today','tout a l heure'),
  now:W('ضرك','درك','دروك','دوكا','الان','حاليا','لحد الان','maintenant','actuellement','drk','drouk','dork','dorka','douka'),
  lastMonth:W('الشهر الفات','الشهر الماضي','الشهر اللي فات','الشهر لي فات','شهر فات','الشهر الي فات','الشهر الفايت','الشهر الفارط','mois passe','mois dernier','mois precedent','chhar li fat','chher li fat'),
  month:W('هذا الشهر','ال ?mois','ce moi ci','ce moi','moi ci','هاد الموا','هذا الموا','هاد الشهر','هذ الشهر','الشهر هذا','ce mois','mois ci','had chhar','had chher','mois en cours','للشهر','الشهر','du mois','le mois'),
  lastWeek:W('الاسبوع الفات','الاسبوع الماضي','الاسبوع اللي فات','الاسبوع لي فات','السمانه الفارطه','السمانه الماضيه','السمانه الفاتت','السمانه الفايت','(?:ال)?سمانه (?:ا?للي|لي|الي) فات(?:ت|ه)?','السمانه الفايته','السمانه لي فاتت','سمانه فاتت','semaine passee','semaine derniere','simana li fatet'),
  week:W('هذا الاسبوع','هاد السمانه','هذ السمانه','السمانه','الاسبوع','cette semaine','la semaine','had simana','had smana'),
  lastYear:W('العام الفات','العام الفايت','العام الماضي','العام الفارط','العام اللي فات','العام لي فات','السنه الماضيه','السنه الفارطه','annee passee','annee derniere','l annee d avant'),
  year:W('العام هذا','السنه هذه','السنه هذي','هذا العام','هاد العام','هذه السنه','السنه','العام','cette annee','l annee','had l3am'),
};
/** Période demandée : {from,to,label} ou null. Une seule journée : from === to. */
export function period(text,now=new Date()){
  const s=clean(text),t=todayIn(now),first=t.slice(0,8)+'01',day=(d,label)=>({from:d,to:d,day:d,label});
  let m=/(?:من|du|de|mn)\s+(\d{1,2})(?:[/-](\d{1,2}))?\s+(?:الي|ل|حتي|au|a|jusqu a|l)\s+(\d{1,2})(?:[/-](\d{1,2}))?(?![\d:h])/.exec(s);
  if(m){const y=t.slice(0,4),mk=(d,mo)=>`${y}-${String(mo||t.slice(5,7)).padStart(2,'0')}-${String(d).padStart(2,'0')}`,a=mk(m[1],m[2]||m[4]),b=mk(m[3],m[4]);if(ok(a)&&ok(b)&&a<=b)return {from:a,to:b,label:`${m[1]}-${m[3]}`}}
  m=/(?<!\d)(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?(?!\d)/.exec(s);
  if(m&&+m[1]>=1&&+m[1]<=31&&+m[2]>=1&&+m[2]<=12){let y=m[3]?(m[3].length===2?'20'+m[3]:m[3]):t.slice(0,4),d=`${y}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;if(!m[3]&&d>t)d=`${+y-1}${d.slice(4)}`;if(ok(d))return day(d,'date')}
  for(let k=0;k<12;k++){const r=new RegExp(`(?<!\\d)(\\d{1,2})\\s+(?:${MONTHS[k].join('|')})(?!\\p{L})`,'u').exec(s);if(r){let d=`${t.slice(0,4)}-${String(k+1).padStart(2,'0')}-${r[1].padStart(2,'0')}`;if(d>t)d=`${+t.slice(0,4)-1}${d.slice(4)}`;if(ok(d))return day(d,'date')}}
  if(RX.before.test(s))return day(shift(t,-2),'before');
  if(RX.lastMonth.test(s)){const end=shift(first,-1);return {from:end.slice(0,8)+'01',to:end,label:'lastMonth'}}
  if(RX.lastWeek.test(s)){const wd=(new Date(t+'T00:00:00Z').getUTCDay()+1)%7,st=shift(t,-wd-7);return {from:st,to:shift(st,6),label:'lastWeek'}}
  if(RX.yesterday.test(s))return day(shift(t,-1),'yesterday');
  for(let k=0;k<7;k++)if(W(...DAYS[k].flatMap(x=>/[a-z]/.test(x)?[x]:['ال'+x,'نهار '+x,'يوم '+x,'نهار ال'+x])).test(s)){const cur=new Date(t+'T00:00:00Z').getUTCDay();return day(shift(t,-((cur-k+7)%7||7)),'weekday')}
  if(RX.today.test(s))return day(t,'today');const live=RX.now.test(s);
  for(let k=0;k<12;k++)if(W(...MONTHS[k].filter(x=>x!=='mars'&&x!=='mai'&&x!=='ماي').flatMap(x=>[x,'شهر '+x])).test(s)){let y=+t.slice(0,4);if(`${y}-${String(k+1).padStart(2,'0')}`>t.slice(0,7))y--;const a=`${y}-${String(k+1).padStart(2,'0')}-01`,b=shift(iso(new Date(Date.UTC(y,k+1,1))),-1);return {from:a,to:b>t?t:b,label:'named'}}
  if(RX.week.test(s)){const wd=(new Date(t+'T00:00:00Z').getUTCDay()+1)%7;return {from:shift(t,-wd),to:t,label:'week'}}
  if(RX.lastYear.test(s)){const y=+t.slice(0,4)-1;return {from:`${y}-01-01`,to:`${y}-12-31`,label:'lastYear'}}
  // « شكون العام اللي يخلص هذا الشهر » : la dictée a mangé le ل de « العامل ».
  if(RX.year.test(s)&&!(RX.month.test(s)&&!/(?:هذا|هاد|هذ|هذه) (?:ال)?(?:عام|سنه)|(?:عام|سنه) (?:هذا|هذه|هذي)|annee/.test(s)))return {from:t.slice(0,4)+'-01-01',to:t,label:'year'};
  if(RX.month.test(s))return {from:first,to:t,label:'month'};
  return live?{...day(t,'today'),now:true}:null;
}
const ok=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&iso(new Date(d+'T00:00:00Z'))===d;
const DAY_WORDS=new RegExp(Object.values(RX).map(r=>r.source).join('|'),'gu');

// ---------- Étiquettes ----------
const NUM='\\d+(?:[.,]\\d+)?',num=x=>Number(String(x).replace(',','.'));
const HOURS={'واحده':1,'ثانيه':2,'ثالثه':3,'رابعه':4,'خامسه':5,'سادسه':6,'سابعه':7,'ثامنه':8,'تاسعه':9,'عاشره':10,'حاديه عشر':11,'ثانيه عشر':12};
const PM=W('مساء','مساءا','العشيه','عشيه','المساء','بعد الظهر','بعد العصر','في الليل','الليل','ليلا','du soir','soir','lil','l3chiya','pm','apres midi','l apres midi'),AM=W('صباحا','الصباح','صباح','الفجر','du matin','matin','sbah','am');
/** Phrase -> {tokens, values}. tokens : mots et étiquettes dans l'ordre ; values : valeurs par étiquette. */
export function read(text,now=new Date()){
  let s=clean(text);const v={N:[],A:[],L:[],T:[],U:[],P:[],Q:[],centimes:false,words:false};
  const pm=PM.test(s),am=AM.test(s);
  // Séparateurs : la virgule arabe et la ponctuation, mais pas « 2,5 », « 8:30 » ni « 24/12 ».
  s=s.replace(/(\d)\s*(?:%|بالميه|بالمييه|في الميه|pourcent|pour cent)/g,'$1 %P ').replace(/([\p{L}])(?=\d)/gu,(m,c)=>/[a-z]/.test(c)?m:c+' ').replace(/(\d)(?=[\u0600-\u06ff])/g,'$1 ');
  s=s.replace(/[؟?!،؛;()«»"\[\]…·•]|(?<!\d)[.,:/-]|[.,:/-](?!\d)/g,' ').replace(/\s+/g,' ').trim();
  // « شحال ثمن ساعات » demande un prix ; « ثمن » seul devant un nom compté veut dire huit.
  s=s.replace(/(?<!\p{L})(شحال|كم|قداش|قداه|ما هو|واش هو) ثمن(?= )/gu,'$1 سعر');
  const before=s;s=wordsToNumbers(s);if(s.replace(/ /g,'')!==before.replace(/ /g,''))v.words=true;
  // Heures dites en toutes lettres : « الساعة الثامنة والنصف ».
  s=s.replace(/(?:ال)(حاديه عشر|ثانيه عشر|واحده|ثانيه|ثالثه|رابعه|خامسه|سادسه|سابعه|ثامنه|تاسعه|عاشره)(?!\p{L})/gu,(m,h,at)=>/(?:ساعه|علي|في|الي|ل|حتي)\s*$/.test(s.slice(0,at))?String(HOURS[h]):m);
  // « الطلبيات 240 241 242 » : trois commandes, pas un grand nombre.
  s=s.replace(/((?:طلبيات|طلبات|كوموندات|كوماندات|commandes|cmds|talabiyat)\s+)((?:\d{1,4}\s+)+\d{1,4})(?![\d.,]*\s*(?:دج|دينار|da|dzd|dinars?)(?!\p{L}))/gu,(m,a,b)=>a+b.trim().split(/\s+/).join(' و '));
  // « خلص 27 062 », « 1 250 000 » : un groupe qui commence par zéro continue le nombre. « سعر 253 180 000 » : la commande, puis son prix.
  s=s.replace(/(?<![\d.,:])\d{1,3}(?:\s\d{3})+(?![\d.,:])/g,m=>{const n=m.split(/\s/),k=n.findIndex((x,i)=>i&&x[0]==='0');return k<0?m:k===1||n[0].length<3?n.join(''):n.slice(0,k-1).join(' و ')+' '+n.slice(k-1).join('')});
  // « payées 184 187 188 », « رجع 253 284 دين » : des numéros voisins, sans zéros ni dinars, sont aussi des commandes.
  s=s.replace(/(?<![\d.,]\s?)\d{3}(?:\s+\d{3})+(?![\d.,]|\s*\d|\s*(?:دج|دينار|da|dzd|dinars?|سنتيم|centimes?)(?!\p{L}))/gu,(m,at,all)=>{const n=m.split(/\s+/),v=n.map(Number);return n.some(x=>x[0]==='0'||x.endsWith('00'))||Math.max(...v)-Math.min(...v)>120?m:(/(?:طلب\p{L}*|كوم\p{L}*|command\p{L}*|cmds?|md)\s*$/u.test(all.slice(0,at))?'':'طلبيات ')+n.join(' و ')});
  s=s.replace(/(?<!\d)(\d{1,3})[ .,](\d{3})(?=[ .,](?:\d{3})|\s*(?:دج|دينار|da|dzd|dinars?)(?!\p{L}))/gu,'$1$2').replace(/(?<![\d.,])(\d{1,3})[ .,](\d?00)(?!\d)/g,(m,a,b)=>b.length===3?a+b:m).replace(/(?<!\d)(\d{1,3})[.](\d{3})(?!\d)/g,'$1$2');
  const tag=(k,val)=>{v[k].push(val);return ` ‹${k}${v[k].length-1}› `};
  const list=x=>x.match(/\d+/g).map(Number).filter(n=>n>0&&n<1e6);
  // Commandes : « md178 », « الطلبية 178 و179 », « commande n° 178 ».
  s=s.replace(/(?<![a-z\d])(?:md|m d|ام دي|م د|ماد|mdi)\s*[-#°]?\s*(\d{1,6})(?:\s*(?:و|et|,|-|w|\+)?\s*(?:md|m d)\s*[-#°]?\s*(\d{1,6}))*(?!\d)/g,m=>list(m).map(n=>tag('N',n)).join(''));
  s=s.replace(/(?<!\p{L})(ال)?(طلبيات|طلبيه|طلبيت|طلبات|طلب|كوموند|كماند|كوماند|كومند|كوموندات|commandes?|comandes?|comande|command|cmd|cmnd|cde|koumande|komand|order|talabiya|tlabiya)\s*(?:ال)?(?:رقم|نومرو|نميرو|n|numero|num|no|nr|№|#|°|de|\s)*\s*(\d{1,6})((?:\s*(?:و|et|,|-|w|\+|ثم|puis)\s*\d{1,6}(?!\s*(?:م(?:تر)?|m|metres?|امتار|دج|دينار|da|dinars?|h|ساعات?|نسخ|نسخه|copies?|%P|الف|الاف)(?!\p{L}))(?![.,]\d))*)(?!\d|[.,:]\d)/gu,(m,al,w,a,more)=>(al||'')+w+list(a+' '+more).map(n=>tag('N',n)).join(''));
  s=s.replace(/(?:#|°|(?<!\p{L})(?:رقم|نومرو|numero|num))\s*(\d{1,6})(?!\d|[.,:]\d)/gu,(m,a)=>tag('N',+a));
  s=s.replace(new RegExp(`(${NUM})\\s*%P`,'g'),(m,a)=>tag('P',num(a)));
  // Argent : dinars dits clairement, ou « مليون » et « سنتيم » de l'ancien compte.
  s=s.replace(new RegExp(`(${NUM})\\s*(?:مليون|ملاين|ملايين|ملاي|مليو|millions?|melyoun|mlyoun|mlayen)(?:\\s*(?:و|et|w)\\s*(نص|نصف|demi|nos))?(?:\\s*(?:و|et|w)\\s*(\\d{1,3})(?:\\s*(?:الف|mille|alf))?)?(?:\\s*(سنتيم|centimes?))?(\\s*(?:دج|دينار|da|dinars?))?(?!\\p{L})`,'gu'),(m,a,half,k,c,da)=>{const n=(num(a)+(half?.5:0))*1e6+(k?+k*1000:0);if(da)return tag('A',n);v.centimes=true;return tag('A',n/100)});
  s=s.replace(new RegExp(`(?<!\\p{L})(?:مليون|million|melyoun|mlyoun)(?:\\s*(?:و|et|w)\\s*(نص|نصف|demi|nos))?(?!\\p{L})`,'gu'),(m,half)=>{v.centimes=true;return tag('A',half?15000:10000)});
  s=s.replace(new RegExp(`(${NUM})\\s*(?:الف|الاف|لاف|mille|alf|laf|k)(\\s*(?:دج|دينار|da|dinars?|سنتيم|centimes?))?(?!\\p{L})`,'gu'),(m,a,u)=>{const n=num(a)*1000;if(/سنتيم|centim/.test(u||''))return tag('A',n/100);if(!u)v.centimes=true;return tag('A',n)});
  s=s.replace(new RegExp(`(${NUM})\\s*(?:سنتيم|centimes?)(?!\\p{L})`,'gu'),(m,a)=>tag('A',num(a)/100));
  s=s.replace(new RegExp(`(${NUM})\\s*(?:دج|دينار|دينارا|دنانير|د ج|da|dzd|dinars?|dinar|دا)(?!\\p{L})`,'gu'),(m,a)=>tag('A',num(a)));
  // Longueurs.
  s=s.replace(new RegExp(`(${NUM})\\s*(?:متر|مترات|امتار|ميترو|م|metres?|mettre|metre|mtr|mtrs|ml|m)\\s*(?:و|et|w)\\s*(نص|نصف|demi|nos)(?!\\p{L})`,'gu'),(m,a)=>tag('L',num(a)+.5));
  s=s.replace(new RegExp(`(${NUM})\\s*(?:متر|مترات|امتار|ميترو|ميتر|ميترات|م|metres?|mettre|metre|mtr|mtrs|ml|m)(?:\\s*(?:و|et|w)?\\s*(\\d{1,2})\\s*(?:سم|سنتي|سنتيمتر|cm))?(?![\\p{L}\\d])`,'gu'),(m,a,c)=>tag('L',Math.round((num(a)+(c?+c/100:0))*1000)/1000));
  s=s.replace(new RegExp(`(${NUM})\\s*(?:سم|سنتيمتر|سنتي|cm)(?!\\p{L})`,'gu'),(m,a)=>tag('L',num(a)/100));
  s=s.replace(/(?<!\p{L})(?:متر|metre|un metre) (?:و|et) ?(?:نص|نصف|demi)(?!\p{L})/gu,()=>tag('L',1.5)).replace(/(?<!\p{L})مترين(?!\p{L})/gu,()=>tag('L',2));
  // Heures et durées.
  const T=(h,m)=>{h=+h;m=+m||0;if(h>24||m>59)return null;if(pm&&h<12)h+=12;else if(am&&h===12)h=0;return {h:h===24?0:h,m,sure:pm||am||h>12||h===0}};
  const FR='(نص|نصف|demi|demie|نس)|(ربع|quart|15)';
  s=s.replace(/(?<![\d.,])(\d{1,2})\s*[:h]\s*(\d{2})(?!\d)/g,(m,h,mi)=>{const t=T(h,mi);return t?tag('T',t):m});
  s=s.replace(/(?<!\p{L})(?:نص|نصف|une demi|demi|demie|noss)\s*(?:ساعه|heure|saa|sa3a)(?!\p{L})/gu,()=>tag('U',30)).replace(/(?<!\p{L})(?:ربع|quart d)\s*(?:ساعه|heure)(?!\p{L})/gu,()=>tag('U',15)).replace(/(?<!\p{L})(?:ساعه و ?نص|ساعه و ?نصف|heure et demie?)(?!\p{L})/gu,()=>tag('U',90));
  s=s.replace(/(?<!\p{L})(ال)?ساعه\s*(\d{1,2})(?:\s*(?:و\s*|et\s*)(?:(نص|نصف|demi|demie)|(ربع|quart)|(\d{1,2}))|\s*(?:غير|الا|moins)\s*(?:(ربع|quart)|(\d{1,2})))?(?!\p{L}|\d)/gu,(m,al,h,hf,q,mm,lq,lm)=>{const less=lq?15:lm?+lm:0,t=T(less?(+h===0?23:h-1):h,less?60-less:hf?30:q?15:mm);return t?tag('T',t):m});
  s=s.replace(/(\d{1,2})\s*(?:h|heures?|سا)\s*(?:(et demie?)|(et quart)|(moins (?:le )?quart))?(?![\p{L}\d])/gu,(m,h,d,q,l)=>{const t=T(l?h-1:h,d?30:q?15:l?45:0);if(!t)return m;t.span=(+h)*60+(d?30:q?15:0);return tag('T',t)});
  s=s.replace(/(\d{1,2})\s*(?:و\s*(?:نص|نصف)|et demie?)(?!\p{L})/gu,(m,h)=>{const t=T(h,30);return t?tag('T',t):m}).replace(/(\d{1,2})\s*(?:و\s*ربع|et quart)(?!\p{L})/gu,(m,h)=>{const t=T(h,15);return t?tag('T',t):m}).replace(/(\d{1,2})\s*(?:غير ربع|الا ربع|moins (?:le )?quart)(?!\p{L})/gu,(m,h)=>{const t=T(h-1,45);return t?tag('T',t):m});
  s=s.replace(new RegExp(`(${NUM})\\s*(?:ساعات|سوايع|ساعه|sa3at|swaye3)(?!\\p{L})`,'gu'),(m,a)=>tag('U',Math.round(num(a)*60))).replace(/(?<!\p{L})(?:ساعتين|sa3tin)(?!\p{L})/gu,()=>tag('U',120)).replace(/(\d{1,3})\s*(?:دقيقه|دقايق|دقيقة|minutes?|min|mn|d9ay9)(?!\p{L})/gu,(m,a)=>tag('U',+a));
  if(pm||am)s=s.replace(/(?<![\d‹\p{L}])(\d{1,2})(?=\s*(?:مساء|مساءا|العشيه|عشيه|بعد|في الليل|ليلا|صباحا|الصباح|صباح|du soir|du matin|pm|am|l3chiya|sbah))/gu,(m,h)=>{const t=T(h,0);return t?tag('T',t):m});
  const days=period(text,now);
  s=s.replace(/(?<!\d)\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?(?!\d)/g,' ').replace(DAY_WORDS,m=>` ${m} `);
  s=s.replace(/(?<![\p{L}\d‹])(\d+(?:[.,]\d+)?)(?![\d›])/gu,(m,a)=>tag('Q',num(a)));
  const tokens=[];for(const w of s.split(/\s+/)){if(!w)continue;const m=/^‹([NALTUPQ])(\d+)›$/.exec(w);tokens.push(m?{k:m[1],i:+m[2]}:{w:w.replace(/[‹›]/g,'')})}
  return {tokens:tokens.filter(t=>t.k||t.w),values:v,days,lang:langOf(text)};
}

// ---------- Langue de la réponse ----------
const DZ=/(?<![a-z])(?:chhal|ch7al|chehal|chkoun|chkon|wech|wach|wesh|win|wine|wakteh|waktach|wa9tach|wa9teh|kifach|3tini|a3tini|ab3at|b3at|khalas|khlas|khles|dir|dirli|roh|rah|raho|rahi|ta3|nta3|taa|li|dkhel|dkhal|khrej|khradj|lyoum|lyom|bch7al|bchhal|flous|drahem|khadam|khaddam|khdem|ma5dem|kayen|kaynin|nta|ntaya|sahit|saha|ya3tik|chouf|choufli|gollili|goulli|golli|had|hadi|hada|mazal|ga3|kamel|kamlin|wahed|zid|na9es|bedel|badel)(?![a-z])/g;
export function langOf(text){
  const s=clean(text),ar=(s.match(/[\u0600-\u06ff]/g)||[]).length,la=(s.replace(/\bmd\b|\bdtf\b|\buv\b|\btpu\b|yalidine|debieb/g,'').match(/[a-z]/g)||[]).length;
  if(ar||!la)return ar>=la*.5||!la?'ar':'fr';
  return (s.match(DZ)||[]).length/s.split(/\s+/).length>=.25?'ar':'fr';
}
