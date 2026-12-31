// Le cerveau de debieb AI, sans réseau : ce qu'il comprend, ce qu'il lit ou prépare, et ce qu'il refuse de deviner. Noms inventés.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {createBrain,rank,I} from '../src/lib/brain/index.js';import {openModel} from '../src/lib/brain/model.js';import {PHRASE} from '../src/lib/brain/phrases.js';import {A} from '../src/lib/brain/answers.js';import {T,rankTeam} from '../src/lib/brain/team.js';
import {read} from '../src/lib/brain/text.js';import {tagNames} from '../src/lib/brain/people.js';import {why} from '../src/lib/brain/why.js';
import {EXAM,PEOPLE as CAST} from '../brain/exam.mjs';import {EXAM2} from '../brain/exam2.mjs';import {EXAM3} from '../brain/exam3.mjs';import {EXAM4} from '../brain/exam4.mjs';import {EXAM5} from '../brain/exam5.mjs';import {EXAM6} from '../brain/exam6.mjs';import {CATALOG} from '../src/lib/brain/catalog.js';import {OPEN,beyond,keyOf,recall,tokensOf} from '../src/lib/brain/learn.js';import {jobOf} from '../src/lib/brain/jobs.js';import {agrees,check,covers,parse,replay} from '../src/lib/brain/method.js';import {statusOf} from '../src/lib/brain/slots.js';
const b=fs.readFileSync(new URL('../src/lib/brain/model.bin',import.meta.url)),model=openModel(b.buffer.slice(b.byteOffset,b.byteOffset+b.length));
const PEOPLE=[['Walid Benali','W','printer'],['Yacine Meziane','W','designer'],['Samir Hadj','W','CARTON'],['Samir Lounes','W','PRESSE'],['Atlas Print','C'],['Nadia Boutique','C']].map(([name,kind,job],i)=>({name,kind,job,id:`${i}aaaaaaa-0000`}));
const SERVICES=[{id:'dtf',name:'DTF TEXTILE 58cm',active:true},{id:'uvdtf',name:'UV DTF 58cm',active:true}],NOW=new Date('2026-12-28T10:00:00Z');
const label=(t,people=PEOPLE)=>{const r=read(t,NOW),g=tagNames(r.tokens,people,model.words);return rank(model,g.tokens,g.names,{})[0]};
/** Cerveau branché sur un faux serveur : chaque appel est noté, chaque préparation rend une carte. */
function setup(over={}){
  const calls=[],kept=[],card=i=>({type:'action',kind:i.kind,name:i.name||'Atlas Print',code:i.order_code??i.order_codes?.[0]??null,amount:i.amount_da??null,before:9000,after:i.amount_da??9000,op:{minutes:i.minutes,time:i.time,from:'UV DTF 58cm',to:'DTF TEXTILE 58cm'}});
  const mind=createBrain({model,known:model.words,now:()=>NOW,people:async()=>({people:PEOPLE,services:SERVICES,machines:[{id:'1',name:'KJ NOIR'},{id:'2',name:'KJ BLANC'}]}),lessons:{list:async()=>over.lessons||[],add:async(q,m)=>kept.push([q,m])},teacher:over.teacher||null,
    call:async(name,input,ctx)=>{calls.push([name,input,ctx]);const v=over[input.kind||name];if(v)return typeof v==='function'?v(input):v;if(name==='propose_action')return {data:{status:'WAITING'},list:[card(input)]};if(name==='get_orders')return {data:{orders:(input.codes||[]).map(code=>({code,service:'UV DTF 58cm',status:'new',client:'Atlas Print',meters:3,price_da:9000,paid_da:0,delivery_fee_da:0,at_yalidine_da:0})),not_found_codes:[],totals:{},count_by_status:{},total_count:1},list:[]};
      if(input.worker_name)input={...input,worker_name:input.worker_name.replace(/^=/,'')};if(name==='get_attendance')return {data:{day:input.day,...(input.worker_name?{name_match:{asked:input.worker_name,found:PEOPLE.filter(p=>p.name.includes(input.worker_name)).map(p=>p.name),closest:[],several:false}}:{}),people:PEOPLE.filter(p=>p.kind==='W'&&(!input.worker_name||p.name.includes(input.worker_name))).map(p=>({name:p.name,status:'left',sessions:[{in:'08:12',out:'17:05'}],closed_hours:8}))},list:[]};
      if(name==='get_client_debts')return {data:{clients:[{name:input.client_name||'x',debt_da:3000,orders:2,paid_total_da:0}],debt_total_da:3000,clients_with_debt_count:1},list:[]};throw new Error('faux serveur : '+name)}});
  const chat=[];return {calls,kept,async say(t,opt={}){chat.push({role:'user',content:t});const r=await mind.answer(chat,()=>{},opt);chat.push({role:'assistant',content:r.reply,memory:r.memory});return r},last:()=>{const x=calls.at(-1)?.[1];return x&&x.worker_name?{...x,worker_name:x.worker_name.replace(/^=/,'')}:x}};
}
test('it understands phrases it was never trained on',()=>{
  const score=l=>l.filter(x=>label(x.t,CAST).label===x.y).length/l.length;
  assert.ok(score(EXAM)>=.97,'examen 1');assert.ok(score(EXAM2)>=.95,'examen 2');assert.ok(score(EXAM3)>=.95,'examen 3');assert.ok(score(EXAM4)>=.92,'examen 4');assert.ok(score(EXAM5)>=.92,'examen 5');assert.ok(score(EXAM6)>=.94,'examen 6');
});
test('every phrase it proposes is understood when the manager taps it',()=>{
  for(const [k,p] of Object.entries(PHRASE))for(const f of [false,true]){const t=p({codes:[178],worker:'Walid Benali',client:'Atlas Print',amount:3000,len:4,time:'08:30',minutes:60},f);assert.equal(label(t).label,k,t)}
});
test('every intention can be read or prepared, and every reading has an answer',()=>{
  for(const [k,i] of Object.entries(I)){assert.ok(PHRASE[k],k);if(i.tool==='get_team')assert.ok(k==='t_best'||rankTeam(k,{workers:[]},{},false).segments.length,k);else if(i.tool)assert.equal(typeof (T[k]||A[k]),'function',k);else assert.ok(i.act,k)}
  assert.deepEqual(model.labels.filter(k=>!I[k]).sort(),['delete_all','hello','help','no','other','thanks','yes']);
});
test('the manager’s own sentences, with their typos',async()=>{
  const s=setup();
  await s.say('combien de travailleur entre aujourdhui');assert.equal(s.calls[0][0],'get_attendance');
  let r=await s.say('walid a entre a quelle heure');assert.match(r.reply,/08:12/);r=await s.say('walid a sortie a quelle heure');assert.match(r.reply,/17:05/);
  r=await s.say('meme chose pour les autre employeur');assert.equal(s.last().worker_name,undefined);assert.match(r.reply,/4/);
  await s.say('met la commande md178 pret a la imperssion meme elle besoin de desgin');assert.deepEqual([s.last().step,s.last().order_codes],['to_print',[178]]);
  await s.say('met la commande md 178 A LA CHAINE DTF EN CAS DE ERRUR COMMANDE IL ENVOYER UV DTF');assert.deepEqual([s.last().kind,s.last().order_code,s.last().service],['order_service',178,'dtf']);
  r=await s.say('CHANGE LE METTRAGE DE LA COMMANDE DE 178');assert.match(r.reply,/Combien de mètres/);await s.say('4.5');assert.deepEqual([s.last().kind,s.last().order_code,s.last().length_m],['order_length',178,4.5]);
  await s.say('envoi un message pour la client de modfication de mettrage');assert.deepEqual([s.last().kind,s.last().order_code],['client_message',178]);assert.match(s.last().text,/\{meters\}.*\{price\}/);
  await s.say('met la commande md178 en credit errur de frappe jai fait paye');assert.deepEqual([s.last().step,s.last().order_codes],['on_credit',[178]]);await s.say('et contraire');assert.deepEqual([s.last().kind,s.last().order_code],['order_payment',178]);
  r=await s.say('changer l heure d entre de walid');assert.match(r.reply,/À quelle heure/);await s.say('8h30');assert.deepEqual([s.last().kind,s.last().name,s.last().which,s.last().time,s.last().day],['punch_fix','Walid Benali','in','08:30','2026-12-28']);
  await s.say('cha,ger heur de sortie de yacine 17h');assert.deepEqual([s.last().name,s.last().which,s.last().time],['Yacine Meziane','out','17:00']);
  await s.say('donner une avance 3000 da a walid');assert.deepEqual([s.last().kind,s.last().name,s.last().amount_da],['worker_advance','Walid Benali',3000]);await s.say('annuler une avance');assert.deepEqual([s.last().kind,s.last().name],['advance_void','Walid Benali']);
  r=await s.say('donne un recalamtion pour walid moins de un heure');assert.match(r.reply,/quelle raison/);await s.say('كثرة التوقف أثناء العمل');assert.deepEqual([s.last().kind,s.last().note_kind,s.last().code],['worker_note','penalty','p02']);
  await s.say('ملاحظة على ياسين');await s.say('donne cadeux un heure pour walid');assert.deepEqual([s.last().name,s.last().note_kind,s.last().minutes],['Walid Benali','reward',60]);await s.say('ملاحظة على ياسين');await s.say('هدية ساعة لكل العمال');assert.equal(s.last().note_kind,'reward');await s.say('donne cadeux un heure pour walid');const n=s.calls.length;r=await s.say('meme chose pour tout les emplyeur');assert.equal(s.calls.length-n,4);assert.equal(r.segments.filter(x=>x.type==='action').length,4);
  const m=s.calls.length;r=await s.say('effacer tout les commande');assert.equal(s.calls.length,m);assert.match(r.reply,/pas tout/);
});
test('a number the manager gives always wins over the order spoken about before',async()=>{
  const s=setup();await s.say('178');await s.say('حطها 5 متر');assert.deepEqual([s.last().order_code,s.last().length_m],[178,5]);
  await s.say('179 سلمناها');assert.deepEqual(s.last().order_codes,[179]);await s.say('180 الغيها الزبون بدل رايو');assert.deepEqual([s.last().step,s.last().order_codes,s.last().by],['cancel',[180],'client']);
  await s.say('بدل السعر 5000');assert.deepEqual([s.last().order_code,s.last().amount_da],[180,5000]);await s.say('نقص 500 من سعر 181');assert.deepEqual([s.last().order_code,s.last().delta_da],[181,-500]);
});
test('people: unknown, shared or spoken about before',async()=>{
  const s=setup({worker_advance:i=>['a','b'].includes(i.person)?{list:[{type:'action',kind:i.kind,name:i.name,op:{}}],data:{}}:/Walid/i.test(i.name)?{data:{status:'NOT_PREPARED',reason:'several people',choices:[{name:'Samir Hadj',person:'a'},{name:'Samir Lounes',person:'b'}]},list:[]}:{data:{status:'NOT_PREPARED',reason:'name not found',closest:['Walid Benali']},list:[]}});
  // Deux prénoms pareils : la question vient tout de suite, sans rien préparer.
  const q=setup();let c=await q.say('donne une avance de 3000 da à samir');assert.deepEqual([q.calls.length,c.suggestions],[0,['Samir Hadj · carton','Samir Lounes · presse']]);await q.say('Samir Lounes');assert.deepEqual([q.last().name,q.last().amount_da],['Samir Lounes',3000]);
  let r=await s.say('خالد دخل على شحال');assert.equal(s.last().worker_name,'خالد');r=await s.say('و ياسين؟');assert.equal(s.last().worker_name,'Yacine Meziane');
  r=await s.say('donne une avance de 3000 da à walid');assert.deepEqual(r.suggestions,['Samir Hadj','Samir Lounes']);r=await s.say('Samir Lounes');assert.deepEqual([s.last().person,s.last().amount_da],['b',3000]);assert.ok(r.segments.some(x=>x.type==='action'));
  r=await s.say('donne une avance de 3000 da à khaled');assert.equal(s.last().name,'khaled');assert.match(r.suggestions[0],/Walid Benali/);await s.say('عطيه 2000 دج تسبيق');assert.deepEqual([s.last().name,s.last().amount_da],['Samir Lounes',2000]);
});
test('two requests in one sentence give two cards; a question never records anything',async()=>{
  const s=setup(),r=await s.say('178 جاهزة للطباعة ثم ابعث رسالة للزبون 179 واجدة');assert.equal(r.segments.filter(x=>x.type==='action').length,2);
  await s.say('178 خلصها مولاها؟');assert.equal(s.calls.at(-1)[0],'get_orders');const n=s.calls.length;await s.say('نعم');assert.equal(s.calls.length,n);
});
test('when it hesitates it asks, and remembers the choice',async()=>{
  const s=setup(),q='gol l atlas prk';let r=await s.say(q);assert.equal(s.calls.length,0);assert.ok(r.suggestions.length>=3);
  const pick=r.suggestions[0];r=await s.say(pick);assert.equal(s.kept.length,1);assert.equal(s.kept[0][0],q);
  const t=setup({lessons:[{question:'العجينة قداه',meaning:'كم في الصندوق'}],get_treasury:{data:{configured:true,total_now_da:5000,accounts_now:[],period:{}},list:[]}});r=await t.say('العجينة قداه');assert.equal(t.calls[0][0],'get_treasury');
  const o=setup();for(const x of ['كم الساعة الآن','شكون ربح المقابلة','؟']){r=await o.say(x);assert.ok(r.reply.length>5,x)}assert.equal(o.calls.length,0);
});
test('refusals are explained in plain words, with the missing step when it is known',async()=>{
  const s=setup({order_step:i=>i.step==='confirm'?{data:{},list:[{type:'action',kind:'order_step',code:178,name:'x',op:{step:'confirm',items:[]}}]}:{data:{status:'NOT_PREPARED',reason:'nothing can be done now',orders:[{code:178,why:'it must be confirmed with the client first (step confirm)'}]},list:[]}});
  const r=await s.say('ارسل 178 للمصمم');assert.match(r.reply,/يجب تأكيد 178 أولًا/);assert.equal(r.segments.find(x=>x.type==='action').op.step,'confirm');
  for(const f of [false,true])assert.ok(!/[a-z]{4,} [a-z]{3,} [a-z]{3,}/i.test(why('the amount is higher than what remains',false)),String(f));
  const d=setup({get_client_debts:{error:'تعذّرت قراءة بيانات الورشة الآن'}});assert.match((await d.say('ديون الزبائن')).reply,/لم أستطع القراءة/);
});

// ---------- Ce que le gérant a demandé le 29 décembre 2026 ----------
const DAY={day:'2026-12-28',now:'11:00'},people=(day,found)=>({...DAY,day,name_match:{asked:'x',found,closest:[],several:false}});
/** Walid est entré hier à 19:30 et n'est pas encore sorti : le système a coupé la journée à minuit. */
const night=i=>({list:[],data:i.day==='2026-12-28'?{...people(i.day,['Walid Benali']),people:[{name:'Walid Benali',status:'present_now',closed_hours:0,sessions:[{in:'00:00',out:null}]}]}:{...people(i.day,['Walid Benali']),people:[{name:'Walid Benali',status:'left',closed_hours:4.5,sessions:[{in:'19:30',out:'00:00'}]}]}});
test('hours of someone still at work are counted until now, across midnight',async()=>{
  const pay={data:{name_match:{asked:'x',found:['Walid Benali'],closest:[],several:false},workers:[{name:'Walid Benali',hours:100,days_worked:12,days:[{date:'2026-12-28',hours:0}],days_to_review:['2026-12-28','2026-12-20'],hourly_rate_da:300,gross_da:30000,advances_da:0,paid_da:0,remaining_da:30000}]},list:[]};
  const s=setup({get_attendance:night,get_payroll:pay});
  let r=await s.say('وليد كم من ساعه عمل اليوم');assert.match(r.reply,/^Walid Benali اليوم 11:00 ساعة\nإلى الآن/);assert.match(r.reply,/يعمل منذ 19:30 أمس/);assert.match(r.reply,/أمس خدم 4 ساعات و30 دقيقة، واليوم 11 ساعة/);
  r=await s.say('شحال من ساعة خدم الشهر هذا');assert.match(r.reply,/هذا الشهر 111:00 ساعة/);assert.match(r.reply,/تُضاف إلى أجرته بعد بصمة الخروج/);assert.match(r.reply,/أيام تحتاج مراجعة: 20\/12\./);
  r=await s.say('شحال يسالي وليد');assert.match(r.reply,/30\u00a0000/);assert.match(r.reply,/مازال يعمل/);
});
test('his dictated words mean the same thing: khaddam = 3amel, commande, supprimer',async()=>{
  for(const [t,k] of [['شكون الخدام اللي يخدم بزاف','t_best'],['شكون العامل اللي يخدم بيها؟','t_best'],['شكون الخدام اللي يجي في الوقت الشهر هذا؟','t_ontime'],['شكون العامل اللي يخرج وينسى البصمات تاعو؟','t_forget'],['شكون العامل اللي يطول باش يديماري الماشينة؟','t_start'],['شكون العامل اللي يخلي الماشينة حابسة بزاف؟','t_idle'],['شكون العامل اللي يطول باش يديماري لي فيشي؟','t_files'],['شكون العامل اللي يطول باش يريبوندي ويأكد العمليات ويأكد لي كوموند؟','t_confirm'],
    ['شحال من كوموند عندنا السمانة اللي فاتت','newo'],['شحال من كوموند عندنا العام هذا','newo'],['واش هي الفايدة تاعي تاع العام هذا؟','profit'],['شحال من خدام دخل اليوم، وشكون الخدام؟','present'],['شكون اللي مازال ما خلصش لي كوموند الاخرين اللي عندنا؟','unpaid'],['شكون اللي عندي كريدي عندهم؟','debts'],['شحال من ساعة رانا خادمين كامل؟','thours'],['شحال لازم نخدم باش نطلع 10 ملايين في شهر؟','goal'],['سبريمي طلبية 165 كاملة كومبلي','s_delete'],['امسح الطلبية 165 كلها','s_delete'],['دير طلبية 165 جاهزة للطباعة','s_toprint'],['179 سلمناها','s_delivered']])assert.equal(label(t).label,k,t);
  const s=setup({get_attendance:i=>({data:{...DAY,day:i.day,name_match:{asked:i.worker_name,found:[],closest:[],several:false},people:[]},list:[]})});const r=await s.say('على قد دخل أسامة اليوم');assert.equal(s.last().worker_name,'أسامة');assert.match(r.reply,/لم أجد «أسامة»/);
});
test('rewards, remarks and messages keep what he said',async()=>{
  const s=setup({get_orders:i=>({list:[],data:{orders:[{code:165,status:'printing',meters:3,client:'Atlas Print'},{code:170,status:'new',meters:8,client:'Atlas Print'}]}})});
  await s.say('دير عقوبة لوليد وديرلو 2 سوايع وملاحظة: خروج بدون إخبار المدير');assert.deepEqual([s.last().note_kind,s.last().minutes,s.last().code,s.last().note],['penalty',120,'p01','خروج بدون إخبار المدير']);
  await s.say('دير مكافأة لوليد 2 سوايع تنظيم في الورشة');assert.deepEqual([s.last().note_kind,s.last().minutes,s.last().code],['reward',120,'r07']);
  let r=await s.say('دير لوليد مكافأة منضبط في الورشة');assert.match(r.reply,/كم ساعة/);await s.say('ساعة');assert.deepEqual([s.last().minutes,s.last().code],[60,'r01']);
  await s.say('ابعث ميساج لاطلس يقول له غيرنا في الميتراج تاع لا كوموند تاعك من 5 مترات الى 3 مترات والسعر الجديد هذا هو');assert.equal(s.last().order_code,165);assert.match(s.last().text,/من 5 متر إلى 3 متر، والسعر الجديد \{price\}/);
  // La commande n'a pas encore cette longueur : d'abord le métrage, ensuite le message.
  r=await s.say('ابعث ميساج لاطلس يقول له غيرنا المتراج من 8 متر الى 6 متر');assert.deepEqual([s.last().kind,s.last().order_code,s.last().length_m],['order_length',170,6]);assert.ok(!r.segments.some(x=>x.kind==='client_message'));
});
test('goal, loss and rankings are computed from the workshop figures only',async()=>{
  const profit={data:{sales_da:100000,order_meters:100,result_da:-5000,costs:{total_da:105000,material_da:40000,wages_da:50000,fixed_da:10000,direct_expenses_da:5000,waste_da:0},warnings:[]},list:[]},w=(name,o)=>({name,days:10,usual_in:'09:00',forgot_days:0,post_min:600,idle_min:60,start_days:5,start_min:20,files:9,file_min:5,confirmed:5,confirm_min:9,meters:10,...o});
  const s=setup({get_profit:profit,get_team:{data:{workers:[w('Walid Benali',{usual_in:'08:10',forgot_days:3}),w('Yacine Meziane',{idle_min:200,file_min:44}),w('Parti Ailleurs',{idle_min:900})]},list:[]}});
  // (100 000 + 65 000) / (1 000 - 400) = 275 mètres.
  let r=await s.say('شحال لازم نخدم باش نطلع 10 ملايين في شهر؟');assert.match(r.reply,/لتربح 100\u00a0000 دج 275 متر/);const g=s.calls.find(c=>c[0]==='get_profit')[1];assert.deepEqual([g.from,g.to],['2026-11-29','2026-12-28']);
  r=await s.say('واش هي الخسارة تاعي العام هذا');assert.match(r.reply,/خسارة هذا العام 5\u00a0000 دج/);
  r=await s.say('شكون الخدام اللي يخلي الماشينة حابسة بزاف');assert.match(r.reply,/Yacine Meziane/);assert.ok(!/Parti/.test(JSON.stringify(r.segments)));
  r=await s.say('شكون العامل اللي يجي بكري');assert.match(r.reply,/Walid Benali، الأبكر 08:10\nهذا الشهر:/);r=await s.say('شكون ينسى البصمة تاعو');assert.match(r.reply,/Walid Benali، أكثر من ينسى 3 أيام/);
});

// ---------- Claude comprend à notre place, une fois ----------
/** Faux Claude : note ce qu'on lui demande, répond ce que le test a prévu. */
function claude(answers={},same={}){
  const seen=[],db=[],gone=[],wait=[],made=[];return {seen,db,gone,made,method:async x=>{seen.push(['method',x]);const a=answers['= '+x.question];return (Array.isArray(a)?a[x.wrong?1:0]:a)||{ok:false}},done:async()=>{for(let n=-1;n!==wait.length;){n=wait.length;await Promise.all(wait)}},
    understand:async x=>{seen.push(['understand',x]);const a=answers[x.question];if(a instanceof Error)throw a;return (x.wrong&&a?.again)||a||{requests:[{intent:'other',phrase:x.question}],reusable:true}},
    variants:async x=>{seen.push(['variants',x]);return same[x.intent]||[]},ask:async m=>{seen.push(['ask',m]);const a=answers['? '+m.at(-1).content];if(a instanceof Error)throw a;return a||{reply:'جواب حر',segments:[{type:'text',text:'جواب حر'}],suggestions:[],lang:'ar',memory:'get_profit {} => 1'}},
    learned:{list:async()=>[],methods:async()=>[],addMethod:async m=>made.push(m),removeMethod:async i=>gone.push('m'+i),add:async l=>{db.push(...l)},remove:async k=>{gone.push(...k)}},after:p=>wait.push(p)};
}
test('two people with the same first name: the job decides, the choice works, and it is not asked again',async()=>{
  assert.deepEqual(['PRESSE','CARTON','PLYYVALENT','designer'].map(job=>jobOf({job})),['press','carton','poly','designer']);
  const s=setup();await s.say('سمير اللي يخدم في الضغط على شحال دخل');assert.equal(s.last().worker_name,'Samir Lounes');await s.say('سمير الكارطون على شحال دخل');assert.equal(s.last().worker_name,'Samir Hadj');
  await s.say('عطي 1000 دج تسبيق لسمير تاع الضغط');assert.deepEqual([s.last().name,s.last().person],['Samir Lounes','3aaaaaaa']);
  await s.say('المصمم على شحال دخل');assert.equal(s.last().worker_name,'Yacine Meziane');
  const q=setup(),n=()=>q.calls.length;let r=await q.say('سمير على شحال دخل اليوم');assert.deepEqual([n(),r.asks],[0,true]);assert.deepEqual(r.suggestions,['Samir Hadj · الكرتون','Samir Lounes · الضغط']);
  r=await q.say('samir');assert.equal(n(),0);assert.deepEqual(r.suggestions,['Samir Hadj · الكرتون','Samir Lounes · الضغط']);
  r=await q.say('Samir Lounes · الضغط');assert.equal(q.last().worker_name,'Samir Lounes');assert.match(r.reply,/08:12/);assert.equal(r.lang,'ar');
  await q.say('شحال خدم اليوم');assert.equal(q.last().worker_name,'Samir Lounes');await q.say('سمير على شحال خرج اليوم');assert.equal(q.last().worker_name,'Samir Lounes');
  const p=setup();await p.say('سمير على شحال دخل اليوم');await p.say('الضغط');assert.equal(p.last().worker_name,'Samir Lounes');
  const o=setup();r=await o.say('سمير المصمم على شحال دخل');assert.match(r.reply,/لا يوجد «سمير» في التصميم/);assert.equal(o.calls.length,0);
});
test('what the hours are worth, for the people and the period just spoken about',async()=>{
  const w=(name,o)=>({name,hours:10,days_worked:2,hourly_rate_da:300,gross_da:3200,rewards_penalties_da:0,meal_da:200,overtime_da:0,days_to_review:[],...o}),pay=i=>({list:[],data:{...(i.worker_name?{name_match:{asked:'x',found:['Walid Benali'],closest:[],several:false}}:{}),workers:i.worker_name?[w('Walid Benali',{days:[]})]:[w('Walid Benali'),w('Yacine Meziane',{gross_da:6000,hours:20})]}});
  const s=setup({get_payroll:pay,get_attendance:i=>({list:[],data:{...DAY,day:i.day,people:[{name:'Walid Benali',status:'present_now',closed_hours:0,sessions:[{in:'07:00',out:null}]}]}})});
  await s.say('شحال من ساعة رانا خادمين هذا الأسبوع كامل');let r=await s.say('شحال سعر كل الساعات هذو');const from=s.calls.find(c=>c[0]==='get_payroll')[1].from;assert.equal(s.calls.filter(c=>c[0]==='get_payroll').at(-1)[1].from,from);
  // 4 h en cours, dont 1 h de nuit à 150 % : 1 350 DA de plus.
  assert.match(r.reply,/10\u00a0550 دج/);assert.match(r.reply,/1\u00a0350 دج منها تقريبية/);
  r=await s.say('شحال سعر الساعات تاع وليد هذا الشهر');assert.match(r.reply,/4\u00a0550 دج/);assert.match(r.reply,/الأكل 200 دج/);
});
test('not understood: Claude restates it, we answer, and next time we understand alone',async()=>{
  const c=claude({'زقزق الطلبية 178 للمكينة':{requests:[{intent:'s_toprint',phrase:'حوّل الطلبية 178 جاهزة للطباعة'}],reusable:true},'طبلني على الخدامة شحال يدو':{requests:[{intent:'hcost',phrase:'شحال سعر ساعات كل العمال هذا الشهر'}],reusable:true}},{s_toprint:['زقزقلي ‹N›','مكّن ‹N› للماشينة','وليد 178 للمكينة','x']}),s=setup({teacher:c});
  let r=await s.say('زقزق الطلبية 178 للمكينة');assert.deepEqual([s.last().step,s.last().order_codes],['to_print',[178]]);assert.ok(!/claude|كلود/i.test(JSON.stringify(r)));await c.done();
  assert.deepEqual(c.db[0],{key:'زقزق الطلبيه ‹N› للمكينه',label:'s_toprint',source:'said',phrase:null});assert.ok(c.db.some(x=>x.source==='same'));assert.ok(c.db.every(x=>!/\d/.test(x.key)));
  assert.ok(!JSON.stringify(c.seen.find(x=>x[0]==='variants')[1]).includes('178'));
  const n=c.seen.length;await s.say('زقزق الطلبية 179 للمكينة');assert.deepEqual(s.last().order_codes,[179]);assert.equal(c.seen.length,n);
  // Une phrase claire n'appelle jamais Claude.
  await s.say('ديون الزبائن');await s.say('وليد على شحال دخل');assert.equal(c.seen.length,n);
});
test('a reason, a filter or advice goes to Claude in full, with the conversation; a number he invents is never credited to the manager',async()=>{
  const c=claude({'فرفش وليد 1000':{requests:[{intent:'w_adv',phrase:'تسبيق 5000 دج لـ Walid Benali'}],reusable:false}}),s=setup({teacher:c,get_profit:{data:{sales_da:1},list:[]}});
  let r=await s.say('طلبيات اليوم فوق 5000 دج');assert.equal(r.reply,'جواب حر');assert.ok(s.calls.every(c=>c[0]==='get_profit'));await c.done();assert.deepEqual(c.db.map(x=>x.label),[OPEN,'free']);
  await s.say('ومن بعد');assert.equal(c.seen.at(-1)[0],'ask');assert.match(c.seen.at(-1)[1].at(-3).memory,/get_profit/);
  await s.say('فرفش وليد 1000');const said=s.calls.at(-1)[2].said;assert.match(said,/1000/);assert.ok(!/5000 دج لـ/.test(said));
  assert.ok(beyond('علاش نقصت الفايده','profit',false));assert.ok(!beyond('شحال الفايده هذا الشهر','profit',false));
});
test('« ما فهمتنيش » forgets what was wrongly learned and tries again; without Claude it still offers choices',async()=>{
  const c=claude({'فرفش وليد':{requests:[{intent:'wsalary',phrase:'أجرة Walid Benali'}],reusable:true,again:{requests:[{intent:'wday',phrase:'ساعة دخول وخروج Walid Benali اليوم'}],reusable:true}}}),s=setup({teacher:c,get_payroll:{data:{name_match:{found:['Walid Benali'],closest:[]},workers:[{name:'Walid Benali',hours:1,days_worked:1,hourly_rate_da:300,gross_da:300,advances_da:0,paid_da:0,remaining_da:300}]},list:[]}});
  await s.say('فرفش وليد');await c.done();assert.equal(c.db[0].label,'wsalary');const r=await s.say('فرفش وليد',{again:true,wrong:'أجرة Walid Benali'});assert.deepEqual(c.gone,['فرفش ‹W›']);assert.match(r.reply,/08:12/);await c.done();assert.equal(c.db.at(-1).label,'wday');
  const out=new Error('رصيد Claude أو حد الإنفاق للمفتاح انتهى.'),d=claude({'gol l atlas prk':out}),t=setup({teacher:d});let x=await t.say('gol l atlas prk');assert.match(x.reply,/رصيد Claude/);assert.ok(x.suggestions.length>=3);await t.say('gol l atlas prk zid');assert.equal(d.seen.length,1);
});
test('what is learned stays a pattern, and a near phrase only leans',()=>{
  assert.equal(keyOf(tokensOf('شحال يسالي ‹W› ؟')),'شحال يسالي ‹W›');assert.ok(CATALOG.length>70&&CATALOG.every(c=>I[c.id]||['delete_all','help'].includes(c.id)));assert.deepEqual(Object.keys(I).filter(k=>!CATALOG.some(c=>c.id===k)),[]);
  const list=[{label:'debts',p:.4},{label:'cash',p:.35}],q=tokensOf('وين دراهمي برا');assert.deepEqual([recall([{key:'وين دراهمي برا',label:'cash'}],q,list).label,recall([],q,list)],['cash',null]);
});

const HOW={ok:true,title:'عدد الطلبيات فوق مبلغ',reads:[{id:'o',tool:'get_orders',input:[{name:'from',value:'$from'},{name:'to',value:'$to'}]}],values:[{id:'l',expr:'o.orders[price_da > $A]'}],head:{value:'count(l)',unit:'طلبية',label:'فوق {$A} دج'},lines:['مجموعها {sum(l.price_da)} دج.','بلا أصل {count(l)*7}.'],table:[]};
test('a method is only arithmetic on allowed readings, without written-out figures, dates or names',async()=>{
  assert.deepEqual([...check(HOW)].sort(),['A','from','to']);const bad=o=>assert.equal(check({...HOW,...o}),null);
  bad({reads:[{id:'o',tool:'propose_action',input:[]}]});bad({reads:[{id:'o',tool:'get_orders',input:[{name:'from',value:"'2026-12-29'"}]}]});bad({values:[{id:'l',expr:'o.orders[price_da > 5000]'}]});bad({lines:['مجموعها 35780 دج']});bad({head:{value:'alert(1)+',unit:'',label:'x'}});assert.equal(check({...HOW,lines:['Atlas Print {count(l)}']},{names:['Atlas Print']}),null);
  const env={slots:{A:5000,from:'2026-12-28',to:'2026-12-28'},today:'2026-12-28'},get=orders=>async(n,i)=>({data:{orders,total_count:orders.length,asked:i}}),rows=[{price_da:9000},{price_da:7000},{price_da:100}];
  const x=await replay(HOW,{...env,call:get(rows)});assert.equal(x.main,2);assert.deepEqual(agrees(x,'طلبيتان فوق 5 000 دج: 2، مجموعها 16 000 دج',env.slots),[HOW.lines[0]]);assert.equal(agrees(x,'3 طلبيات',env.slots),null);
  // Une liste coupée par le serveur ne donne jamais un compte faux.
  await assert.rejects(replay(HOW,{...env,call:get(Array(40).fill(rows[0]))}));for(const v of ['o.constructor','o.__proto__','o.orders.length'])await assert.rejects(replay({...HOW,values:[],lines:[],head:{value:v,unit:'',label:'x'}},{...env,call:get(rows)}));assert.throws(()=>parse('a;b'));
});
test('after a free answer, debieb keeps the method only when it gives the same figure, then answers alone with new amounts and days',async()=>{
  const q='شحال من طلبية اليوم فوق 5000 دج',rows=[{code:1,price_da:9000,client:'x'},{code:2,price_da:7000,client:'x'},{code:3,price_da:100,client:'x'}],orders=()=>({data:{orders:rows,total_count:3},list:[]}),free={reply:'2',segments:[{type:'head',value:'2',unit:'طلبية',label:'فوق 5 000 دج'},{type:'text',text:'مجموعها 16 000 دج.'}],suggestions:[],lang:'ar',memory:'get_orders {"from":"2026-12-28"} => {"orders":[]}'};
  const c=claude({['? '+q]:free,['= '+q]:[{...HOW,values:[{id:'l',expr:'o.orders[price_da > 5000]'}]},HOW]},{method:['واش من كوموند تفوت ‹A› دج اليوم']}),s=setup({teacher:c,get_orders:orders});
  await s.say(q);await c.done();assert.equal(c.made.length,1);assert.deepEqual(c.made[0].method.lines,[HOW.lines[0]]);assert.match(c.seen.filter(x=>x[0]==='method')[1][1].wrong,/not valid/);assert.deepEqual(c.db.map(x=>x.label),[OPEN,'m1','m1']);
  const n=c.seen.length;let r=await s.say('شحال من طلبية أمس فوق 8000 دج');assert.equal(c.seen.length,n);assert.deepEqual([s.last().from,s.last().to],['2026-12-27','2026-12-27']);assert.match(r.reply,/فوق 8\u00a0000 دج 1/);
  r=await s.say('واش من كوموند تفوت 100 دج اليوم');assert.equal(c.seen.length,n);assert.match(r.reply,/ 2 طلبيتين| 2 طلبية| 2/);
  // « تحت » n'est pas « فوق » : ce n'est plus la même méthode.
  await s.say('شحال من طلبية اليوم تحت 8000 دج');assert.ok(c.seen.length>n);
  const d=claude({['? '+q]:{...free,segments:[{type:'text',text:'9 طلبيات'}]},['= '+q]:HOW}),z=setup({teacher:d,get_orders:orders});await z.say(q);await d.done();assert.equal(d.made.length,0);assert.deepEqual(d.db.map(x=>x.label),[OPEN]);
});
test('a goal is per day, week or month, for the whole workshop or one service',async()=>{
  const s=setup({get_profit:{data:{sales_da:100000,order_meters:100,costs:{material_da:40000,wages_da:26000,fixed_da:0,direct_expenses_da:0,waste_da:0},warnings:[]},list:[]},get_margins:{data:{material_cost_per_m_da:400,groups:[{label:'dtf',meters:50,sales_da:70000}]},list:[]}});
  // Par jour : (5 000 + 26 000 / 26) / 600 = 10 m ; en DTF seul : 6 000 / (1 400 - 400) = 6 m.
  let r=await s.say('شحال لازم نطبع باش نربح 5000 دج في النهار');assert.match(r.reply,/في النهار لتربح 5\u00a0000 دج 10 متر/);r=await s.say('شحال لازم ندير باش ندخل 5000 دج في النهار في دي تي اف تيكستيل برك');assert.match(r.reply,/ 6 متر/);assert.match(r.reply,/DTF TEXTILE 58cm وحدها/);
  r=await s.say('شحال لازم نطبع باش نربح 34000 دج في الشهر');assert.match(r.reply,/في الشهر لتربح 34\u00a0000 دج 100 متر/);r=await s.say('شحال لازم نطبع باش نربح 5000 دج في النهار في uv dtf');assert.match(r.reply,/لا توجد مبيعات كافية/);
});

test('« امسحها » erases for good, « ألغِها » cancels; nothing without a number, and never everything at once',async()=>{
  const s=setup(),got=()=>[s.last().step,s.last().order_codes];
  await s.say('وين وصلت الطلبية 240');let r=await s.say('امسحها امسحها لا تلغيها اريد ان تمسحها كامل من البرنامج');assert.deepEqual(got(),['delete',[240]]);assert.match(r.reply,/تأكيد المسح/);assert.equal(s.last().note,undefined);
  await s.say('ألغيها لا تمسحها');assert.deepEqual(got(),['delete',[240]]);await s.say('طلبية مكررة');assert.deepEqual(got(),['cancel',[240]]);
  for(const [t,c] of [['احذف 241 نهائيا',[241]],['efface moi la 242',[242]],['امسح الطلبيات 240 241 242',[240,241,242]],['em7i 243',[243]],['امسح الطلبية الملغاة 244',[244]]]){await s.say(t);assert.deepEqual(got(),['delete',c],t)}
  const n=s.calls.length;for(const t of ['امسح كل الطلبيات','نحي كل شي من السيستام','supprime toutes les commandes'])assert.match((await s.say(t)).reply,/دفعة واحدة|d’un coup/,t);assert.equal(s.calls.length,n);
  const z=setup();r=await z.say('امسح الطلبية');assert.ok(!z.calls.some(c=>c[0]==='propose_action'));
  // Déjà annulée : on le dit, et on propose d'effacer.
  const a=setup({order_step:i=>i.step==='cancel'?{data:{status:'STOP',reason:'nothing can be done now',orders:[{code:240,why:'it is already cancelled'}]},list:[]}:{data:{status:'WAITING'},list:[]}});r=await a.say('ألغِ الطلبية 240 الزبون بطل');assert.match(r.reply,/ملغاة من قبل/);assert.ok(r.suggestions.includes('امسح الطلبية 240 نهائيًا'));
});

const OPENS=['new','in_design','ready_to_print','printing','printed','ready_pickup'],TODO=OPENS.slice(0,4),EMPTY={data:{orders:[],total_count:0,count_by_status:{},totals:{}},list:[]};
test('« maintenant » is not « entered today », and « not printed » is never « printed »',async()=>{
  const s=setup({get_orders:EMPTY});for(const t of ['كم طلبية لدي الآن معلقة','شحال من كوموند مازالها مفتوحة درك','les commandes en cours maintenant','الطلبيات المفتوحة']){await s.say(t);assert.deepEqual(s.last().status,OPENS,t);assert.equal(s.last().from,undefined)}
  for(const t of ['كم طلبية الآن لم تطبع','اعطني قائمة الطلبيات غير المطبوعة حاليا','شحال من كوموند مازال ما تطبعتش دروك','combien de commandes pas encore imprimées maintenant']){const r=await s.say(t);assert.deepEqual(s.last().status,TODO,t);assert.match(r.reply,/لم تُطبع|pas encore imprimées/)}
  assert.deepEqual(statusOf('الطلبيات المطبوعه'),['printed']);assert.ok(statusOf('طلبيات غير مسلمه').includes('ready_pickup'));assert.deepEqual(statusOf('واش كاين ما نطبعو'),['ready_to_print']);
  await s.say('طلبيات اليوم');assert.deepEqual([s.last().from,s.last().status],['2026-12-28',undefined]);await s.say('Atlas Print كم طلبية لديه ليست مطبوعة');assert.deepEqual([s.last().client_name,s.last().status],['=Atlas Print',TODO]);
});
test('a meaning is kept only when debieb alone then does exactly what Claude’s version did; otherwise his version is kept for that very sentence',async()=>{
  const c=claude({'زعبطلي هاذوك الحوايج':{requests:[{intent:'orders',phrase:'الطلبيات التي لم تُطبع بعد'}],reusable:true},'فلفل القايمة':{requests:[{intent:'orders',phrase:'الطلبيات المفتوحة'}],reusable:true}},{orders:['فلفل القايمة تاع اليوم المطبوعة','طلعلي فلفل القايمة']}),s=setup({teacher:c,get_orders:EMPTY});
  // Ses mots seuls feraient lire autre chose (« مفتوحة ») : on retient la version de Claude.
  await s.say('زعبطلي هاذوك الحوايج');assert.deepEqual(s.last().status,TODO);await c.done();assert.deepEqual(c.db,[{key:'زعبطلي هاذوك الحوايج',label:'orders',source:'said',phrase:'الطلبيات التي لم تطبع بعد'}]);
  let n=c.seen.length;await s.say('زعبطلي هاذوك الحوايج');assert.deepEqual(s.last().status,TODO);assert.equal(c.seen.length,n);
  // Une variante qui changerait la réponse (« المطبوعة ») est écartée.
  await s.say('فلفل القايمة');await c.done();assert.deepEqual(c.db.slice(1).map(x=>x.key),['فلفل القايمه','طلعلي فلفل القايمه']);
});
test('a client’s name is learned the way dictation writes it, and a follow-up is learned as a complete question',async()=>{
  const c=claude({'نادية بوتيكو شحال تسالنا':{requests:[{intent:'debt',phrase:'دين الزبون Nadia Boutique'}],reusable:true},'فرفش أطلاص':{requests:[{intent:'debt',phrase:'دين الزبون Atlas Print'}],reusable:true},'وزعبطها':{requests:[{intent:'profit',phrase:'الربح الشهر الماضي'}],reusable:false,full:'زعبط الفايدة الشهر الماضي'}}),s=setup({teacher:c,get_profit:{data:{result_da:5,costs:{},sales_da:9,warnings:[]},list:[]}});
  await s.say('فرفش أطلاص');await c.done();const a=c.db.find(x=>x.label==='name');if(a)assert.equal(a.phrase,'Atlas Print');let n=c.seen.length;await s.say('فرفش أطلاص');assert.equal(s.last().client_name,'=Atlas Print');assert.equal(c.seen.length,n);
  await s.say('الفايدة هذا الشهر');await s.say('وزعبطها');await c.done();assert.ok(!c.db.some(x=>x.key==='وزعبطها'));assert.ok(c.db.some(x=>x.key==='زعبط الفايده الشهر الماضي'&&x.label==='profit'));
});
test('a learned calculation reads the period asked, or Claude is asked again; « احذف » erases whatever was learned before',async()=>{
  const q='شكون العامل صاحب أعلى أجر هذا الشهر',pay={data:{workers:[{name:'Walid Benali',gross_da:9000}]},list:[]},M=v=>({ok:true,title:'أكبر أجرة هذا الشهر',reads:[{id:'p',tool:'get_payroll',input:[{name:'from',value:v},{name:'to',value:'$to'}]}],values:[{id:'b',expr:"first(top(p.workers,'gross_da',1))"}],head:{value:'b.gross_da',unit:'دج',label:'أكبر أجرة هذا الشهر'},lines:['{b.name}.'],table:[]});
  const free={reply:'x',segments:[{type:'text',text:'Walid Benali: 9 000 دج.'}],suggestions:[],lang:'ar',memory:'get_payroll {"from":"2026-12-01"} => {}'};
  const c=claude({['? '+q]:free,['= '+q]:[M('if($from > month_start(0), $from, month_start(0))'),M('$from')]}),s=setup({teacher:c,get_payroll:()=>pay});
  // La première méthode fige le mois : elle marche aujourd'hui, mais elle est refusée… sauf si elle lit bien la période dite.
  await s.say(q);await c.done();assert.equal(c.made.length,1);assert.equal(c.made[0].method.head.label,'أكبر أجرة {$when}');
  assert.ok(covers([{from:'2026-11-01',to:'2026-11-30'}],{from:'2026-11-01',to:'2026-11-30'},'2026-12-28'));assert.ok(!covers([{from:'2026-12-01',to:'2026-12-28'}],{from:'2026-11-01',to:'2026-11-30'},'2026-12-28'));
  const d=claude(),z=setup({teacher:{...d,learned:{...d.learned,list:async()=>[{key:'شكون العامل صاحب اعلي اجر هذا الشهر',label:'m9',source:'said'},{key:'احذف الطلبيه ‹N› نهاييا',label:'s_cancel',source:'same'}],methods:async()=>[{id:9,title:'أكبر أجرة {$when}',method:{...M('$from'),head:{value:'b.gross_da',unit:'دج',label:'أكبر أجرة {$when}'}}}]}},get_payroll:()=>pay});
  let r=await z.say('شكون العامل صاحب أعلى أجر الشهر الماضي');assert.deepEqual([z.last().from,z.last().to],['2026-11-01','2026-11-30']);assert.match(r.reply,/أكبر أجرة الشهر الماضي/);assert.equal(d.seen.length,0);
  await z.say('احذف الطلبية 240 نهائيا');assert.deepEqual([z.last().step,z.last().order_codes],['delete',[240]]);
  const e=claude(),y=setup({teacher:{...e,learned:{...e.learned,list:async()=>[{key:'شكون العامل صاحب اعلي اجر هذا الشهر',label:'m9',source:'said'}],methods:async()=>[{id:9,title:'x y',method:M('if($from > month_start(0), $from, month_start(0))')}]}},get_payroll:()=>pay});
  await y.say('شكون العامل صاحب أعلى أجر الشهر الماضي');assert.equal(e.seen[0][0],'ask');
});
test('a cancelled order comes back delivered on credit, wrong payments go back to debt, one or many, and nothing else is confused with it',async()=>{
  const s=setup(),got=()=>[s.last().step,s.last().order_codes];
  for(const [t,c] of [['رجع الطلبية 283 مسلمة بالدين',[283]],['لغيت 283 بالغلط رجعها مسلمة بالدين',[283]],['ألغِ إلغاء الطلبية 283',[283]],['أخطأت وسلمت الطلبيات 253 و 276 و 284 وقمت بالدفع وأنا لم أستلم المال أرجعهم بالدين',[253,276,284]],['253 276 284 ما قبضتش دراهمهم رجعهم دين',[253,276,284]],['remets la commande 283 livrée à crédit',[283]],['رجع 253 دين',[253]]]){await s.say(t);assert.deepEqual(got(),['on_credit',c],t);assert.equal(s.last().amount_da,undefined,t)}
  await s.say('رجع 283 مسلمة بالدين ب 2500 دج');assert.deepEqual([...got(),s.last().amount_da],['on_credit',[283],2500]);
  await s.say('283 رجعها مسلمة');assert.equal(s.last().step,'delivered');await s.say('امسح 283 راهي ملغاة');assert.equal(s.last().step,'delete');await s.say('ألغ 283 الزبون لا يريدها');assert.equal(s.last().step,'cancel');
  const back=setup({order_step:{data:{},list:[{type:'action',kind:'order_step',code:null,op:{step:'on_credit',items:[{code:283,do:'restore'},{code:281,do:'restore'}]}}]}}),r=await back.say('رجع 283 و 281 مسلمة بالدين');assert.match(r.segments[0].label,/ترجع الطلبيات 283 و281 مسلَّمة بالدين/);
  assert.match(why("it is already delivered and not paid: already in the client's debt"),/دين على الزبون من قبل/);assert.match(why('it is قيد الطباعة: neither delivered nor paid yet'),/لم تُسلَّم/);
});
test('thousands stay one number, neighbouring order numbers stay several',()=>{
  const v=t=>{const r=read(t,NOW);return r.tokens.filter(x=>'QAN'.includes(x.k||'-')).map(x=>x.k+r.values[x.k][x.i]).join(' ')};
  for(const [t,x] of [['خلص 27 062','Q27062'],['25 000 000','Q25000000'],['سعر 253 180 000','Q253 Q180000'],['مصروف 184 187 دج','A184187'],['253 284 276 دين','N253 N284 N276'],['تسبيق 100 000','Q100000'],['les 253 254 sont pretes','N253 N254']])assert.equal(v(t),x,t);
});
