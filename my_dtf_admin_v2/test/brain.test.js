// Le cerveau de debieb AI, sans réseau : ce qu'il comprend, ce qu'il lit ou prépare, et ce qu'il refuse de deviner. Noms inventés.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {createBrain,rank,I} from '../src/lib/brain/index.js';import {openModel} from '../src/lib/brain/model.js';import {PHRASE} from '../src/lib/brain/phrases.js';import {A} from '../src/lib/brain/answers.js';
import {read} from '../src/lib/brain/text.js';import {tagNames} from '../src/lib/brain/people.js';import {why} from '../src/lib/brain/why.js';
import {EXAM,PEOPLE as CAST} from '../brain/exam.mjs';import {EXAM2} from '../brain/exam2.mjs';import {EXAM3} from '../brain/exam3.mjs';
const b=fs.readFileSync(new URL('../src/lib/brain/model.bin',import.meta.url)),model=openModel(b.buffer.slice(b.byteOffset,b.byteOffset+b.length));
const PEOPLE=[['Walid Benali','W'],['Yacine Meziane','W'],['Samir Hadj','W'],['Samir Lounes','W'],['Atlas Print','C'],['Nadia Boutique','C']].map(([name,kind])=>({name,kind}));
const SERVICES=[{id:'dtf',name:'DTF TEXTILE 58cm',active:true},{id:'uvdtf',name:'UV DTF 58cm',active:true}],NOW=new Date('2026-12-28T10:00:00Z');
const label=(t,people=PEOPLE)=>{const r=read(t,NOW),g=tagNames(r.tokens,people,model.words);return rank(model,g.tokens,g.names,{})[0]};
/** Cerveau branché sur un faux serveur : chaque appel est noté, chaque préparation rend une carte. */
function setup(over={}){
  const calls=[],kept=[],card=i=>({type:'action',kind:i.kind,name:i.name||'Atlas Print',code:i.order_code??i.order_codes?.[0]??null,amount:i.amount_da??null,before:9000,after:i.amount_da??9000,op:{minutes:i.minutes,time:i.time,from:'UV DTF 58cm',to:'DTF TEXTILE 58cm'}});
  const mind=createBrain({model,known:model.words,now:()=>NOW,people:async()=>({people:PEOPLE,services:SERVICES,machines:[{id:'1',name:'KJ NOIR'},{id:'2',name:'KJ BLANC'}]}),lessons:{list:async()=>over.lessons||[],add:async(q,m)=>kept.push([q,m])},
    call:async(name,input,ctx)=>{calls.push([name,input,ctx]);const v=over[input.kind||name];if(v)return typeof v==='function'?v(input):v;if(name==='propose_action')return {data:{status:'WAITING'},list:[card(input)]};if(name==='get_orders')return {data:{orders:(input.codes||[]).map(code=>({code,service:'UV DTF 58cm',status:'new',client:'Atlas Print',meters:3,price_da:9000,paid_da:0,delivery_fee_da:0,at_yalidine_da:0})),not_found_codes:[],totals:{},count_by_status:{},total_count:1},list:[]};
      if(name==='get_attendance')return {data:{day:input.day,...(input.worker_name?{name_match:{asked:input.worker_name,found:PEOPLE.filter(p=>p.name.includes(input.worker_name)).map(p=>p.name),closest:[],several:false}}:{}),people:PEOPLE.filter(p=>p.kind==='W'&&(!input.worker_name||p.name.includes(input.worker_name))).map(p=>({name:p.name,status:'left',sessions:[{in:'08:12',out:'17:05'}],closed_hours:8}))},list:[]};
      if(name==='get_client_debts')return {data:{clients:[{name:input.client_name||'x',debt_da:3000,orders:2,paid_total_da:0}],debt_total_da:3000,clients_with_debt_count:1},list:[]};throw new Error('faux serveur : '+name)}});
  const chat=[];return {calls,kept,async say(t){chat.push({role:'user',content:t});const r=await mind.answer(chat);chat.push({role:'assistant',content:r.reply,memory:r.memory});return r},last:()=>calls.at(-1)?.[1]};
}
test('it understands phrases it was never trained on',()=>{
  const score=l=>l.filter(x=>label(x.t,CAST).label===x.y).length/l.length;
  assert.ok(score(EXAM)>=.97,'examen 1');assert.ok(score(EXAM2)>=.95,'examen 2');assert.ok(score(EXAM3)>=.95,'examen 3');
});
test('every phrase it proposes is understood when the manager taps it',()=>{
  for(const [k,p] of Object.entries(PHRASE))for(const f of [false,true]){const t=p({codes:[178],worker:'Walid Benali',client:'Atlas Print',amount:3000,len:4,time:'08:30',minutes:60},f);assert.equal(label(t).label,k,t)}
});
test('every intention can be read or prepared, and every reading has an answer',()=>{
  for(const [k,i] of Object.entries(I)){assert.ok(PHRASE[k],k);if(i.tool)assert.equal(typeof A[k],'function',k);else assert.ok(i.act,k)}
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
  await s.say('met la commande md178 en credit errur de frappe jai fait paye');assert.deepEqual([s.last().kind,s.last().order_code],['payment_void',178]);await s.say('et contraire');assert.deepEqual([s.last().kind,s.last().order_code],['order_payment',178]);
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
  const s=setup({worker_advance:i=>i.person?{list:[{type:'action',kind:i.kind,name:i.name,op:{}}],data:{}}:/Samir/i.test(i.name)?{data:{status:'NOT_PREPARED',reason:'several people',choices:[{name:'Samir Hadj',person:'a'},{name:'Samir Lounes',person:'b'}]},list:[]}:{data:{status:'NOT_PREPARED',reason:'name not found',closest:['Walid Benali']},list:[]}});
  let r=await s.say('خالد دخل على شحال');assert.equal(s.last().worker_name,'خالد');r=await s.say('و ياسين؟');assert.equal(s.last().worker_name,'Yacine Meziane');
  r=await s.say('donne une avance de 3000 da à samir');assert.deepEqual(r.suggestions,['Samir Hadj','Samir Lounes']);r=await s.say('Samir Lounes');assert.deepEqual([s.last().person,s.last().amount_da],['b',3000]);assert.ok(r.segments.some(x=>x.type==='action'));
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
