import test from 'node:test';import assert from 'node:assert/strict';
import {get} from 'svelte/store';
import {renderText,buildHistory,createAssistant,friendlyError,escapeHtml,MAX_HISTORY,formatValue,textDir,plainAnswer,answerHtml,isolateNumbers,progressView,pairs,clockHours,dayName,countUp} from '../src/lib/assistant.js';
import {actionCall,actionBlock,runAction,runSteps,recipients,waLink,isMoney,withTreasury,needsDrawer} from '../src/lib/assistantActions.js';import {listen,voiceSupported,voiceBlocked,voiceRoutes,voiceNext,voiceSum,phoneApp,micCheck} from '../src/lib/voice.js';
import {ringOf,arcOf,hasRing,homeOf,homeTiles} from '../src/lib/assistantScenes.js';

test('model text is escaped before any markup is rebuilt',()=>{
 const h=renderText('<img src=x onerror=alert(1)> **ok** & "q"');
 assert.ok(!h.includes('<img'));assert.ok(h.includes('&lt;img'));assert.ok(h.includes('<strong>ok</strong>'));assert.ok(h.includes('&amp;'));
 assert.equal(escapeHtml('<a href="x">\'</a>'),'&lt;a href=&quot;x&quot;&gt;&#39;&lt;/a&gt;');
 assert.ok(!renderText('[x](javascript:alert(1))').includes('<a '));
});
test('lists, headings, paragraphs and tables render as simple html',()=>{
 assert.equal(renderText('- a\n- **b**'),'<ul><li>a</li><li><strong>b</strong></li></ul>');
 assert.equal(renderText('1. un\n2) deux'),'<ol><li>un</li><li>deux</li></ol>');
 assert.equal(renderText('## Titre\n\ntexte'),'<p><strong>Titre</strong></p><p>texte</p>');
 assert.equal(renderText('| a | b |\n|---|---|\n| 1 | 2 |'),'<table><tr><th>a</th><th>b</th></tr><tr><td><bdi dir="ltr" class="num">1</bdi></td><td><bdi dir="ltr" class="num">2</bdi></td></tr></table>');
 assert.equal(renderText('x\n- a\ny'),'<p>x</p><ul><li>a</li></ul><p>y</p>');
 assert.equal(renderText(null),'');
});
test('history sent to the server is text only, bounded and starts with the manager',()=>{
 const msgs=[{role:'assistant',text:'hello'},{role:'user',text:' q1 '},{role:'assistant',text:'a1'},{role:'assistant',text:'boom',error:true},{role:'user',text:'q2',pending:true},{role:'user',text:'q3'}];
 assert.deepEqual(buildHistory(msgs),[{role:'user',content:'q1'},{role:'assistant',content:'a1'},{role:'user',content:'q3'}]);
 const many=Array.from({length:50},(_,i)=>({role:i%2?'assistant':'user',text:'m'+i}));
 const h=buildHistory(many);assert.ok(h.length<=MAX_HISTORY&&h[0].role==='user');
 assert.equal(buildHistory([{role:'user',text:'x'.repeat(9000)}])[0].content.length,4000);
 assert.deepEqual(buildHistory(null),[]);
});
test('ask sends the history including the new question and stores the reply',async()=>{
 const calls=[];const a=createAssistant(async b=>{calls.push(b);return {reply:'جواب',usage:{queries:2}}});
 assert.equal(await a.ask('  سؤال  '),true);
 assert.deepEqual(calls[0],{messages:[{role:'user',content:'سؤال'}]});
 const c=get(a.chat);assert.deepEqual(c.map(m=>[m.role,m.text]),[['user','سؤال'],['assistant','جواب']]);assert.equal(c[1].usage.queries,2);assert.equal(get(a.busy),false);
 await a.ask('تابع');assert.equal(calls[1].messages.length,3);
 assert.equal(await a.ask('   '),false);assert.equal(calls.length,2);
});
test('morning report uses the server action and shows a short user line',async()=>{
 const calls=[];const a=createAssistant(async b=>{calls.push(b);return {reply:'تقرير'}});
 await a.morningReport();assert.deepEqual(calls[0],{action:'morning_report'});assert.equal(get(a.chat)[0].text,'تقرير الصباح');
});
test('one request at a time; errors show a readable message and do not poison the history',async()=>{
 let release;const gate=new Promise(r=>release=r);let n=0;
 const a=createAssistant(async()=>{n++;if(n===1){await gate;throw new Error('Réservé au gérant')}return {reply:'ok'}});
 const first=a.ask('un');assert.equal(get(a.busy),true);assert.equal(await a.ask('deux'),false);assert.equal(n,1);
 release();assert.equal(await first,false);
 const c=get(a.chat);assert.equal(c.length,2);assert.equal(c[1].error,true);assert.match(c[1].text,/للمدير فقط/);assert.equal(get(a.busy),false);
 await a.ask('trois');assert.deepEqual(buildHistory(get(a.chat)).map(m=>m.content),['un','trois','ok']);
});
test('reset and a different user drop the conversation and ignore a late reply',async()=>{
 let release;const gate=new Promise(r=>release=r);
 const a=createAssistant(async()=>{await gate;return {reply:'tard'}});
 a.bind('u1');const p=a.ask('q');a.bind('u2');assert.deepEqual(get(a.chat),[]);assert.equal(get(a.busy),false);
 release();await p;assert.deepEqual(get(a.chat),[]);
 a.bind('u2');assert.deepEqual(get(a.chat),[]);
});
test('network failures are explained in arabic',()=>{
 assert.match(friendlyError(new Error('Failed to send a request to the Edge Function')),/غير متاح/);
 assert.equal(friendlyError(new Error('طلبات كثيرة في وقت قصير — انتظر قليلًا')),'طلبات كثيرة في وقت قصير — انتظر قليلًا');
 assert.ok(friendlyError(null).length>0);
});

test('values: missing is a dash, never zero; money is formatted',()=>{
 assert.equal(formatValue(null,'da'),'—');assert.equal(formatValue(9200,'da').replace(/[\u2066\u2069]/g,''),'9 200 دج');assert.equal(formatValue(0,'n').replace(/[\u2066\u2069]/g,''),'0');
});
test('direction follows the whole answer',()=>{
 assert.equal(textDir('La commande 96 coûte 9 200 دج'),'ltr');assert.equal(textDir('HOUDAIFA دخل على الساعة 08:58 وخرج مساءً'),'rtl');
});
test('segments, memory and board',async()=>{
 const calls=[];const a=createAssistant(async b=>{calls.push(b);return b.action==='overview'?{cards:[{type:'kpis',title:'x',items:[]}]}:{reply:'r',segments:[{type:'text',text:'r'},{type:'table',title:'<T>',cols:[{label:'A',unit:'da'}],rows:[[5]]}],memory:'DATA',suggestions:['s']}});
 await a.ask('q');await a.ask('q2');assert.equal(calls[1].messages[1].memory,'DATA');const m=get(a.chat)[1];assert.match(plainAnswer(m),/A: /);assert.ok(answerHtml(m).includes('&lt;T&gt;'));
 await a.loadBoard();assert.equal(get(a.board).cards.length,1);
});

test('spaced amounts never flip inside arabic text',()=>{
 assert.equal(isolateNumbers('المجموع 28 062 دج'),'المجموع <bdi dir="ltr" class="num">28\u00a0062</bdi> دج');
 assert.ok(renderText('**26 987 دج** و 6.28 م').includes('<strong><bdi dir="ltr" class="num">26\u00a0987</bdi> دج</strong>'));
 assert.ok(!isolateNumbers('&#39;x&#39;').includes('bdi'));assert.ok(isolateNumbers('الطلبان 106 و107').includes('>107<'));
});
test('the plates that light up are the data really read',async()=>{
 const seen=[];const a=createAssistant(async(b,on)=>{on({t:'understood',text:'u'});on({t:'read',tools:['get_client_debts']});seen.push(progressView(get(a.progress)));on({t:'check'});seen.push(progressView(get(a.progress)));return {reply:'r'}});
 await a.ask('q');assert.equal(seen[0].nodes,'debt');assert.equal(seen[1].step,3);assert.equal(get(a.progress),null);
});

test('stop drops only the running question',async()=>{let go;const g=new Promise(r=>go=r);let n=0;const a=createAssistant(async()=>{if(n++)await g;return {reply:'r'}});await a.ask('1');const p=a.ask('2');a.cancel();assert.equal(get(a.busy),false);assert.equal(get(a.chat).length,2);go();await p;assert.equal(get(a.chat).length,2)});

test('a french answer uses french units, labels and direction',()=>{
 assert.equal(formatValue(9200,'da','fr').replace(/[\u2066\u2069]/g,''),'9 200 DA');assert.equal(formatValue(10.3,'h','fr').replace(/[\u2066\u2069]/g,''),'10.3 h');
 const m={lang:'fr',segments:[{type:'kpis',title:'chakib',items:[{label:'Entrée',value:'09:30',unit:'text'},{label:'Heures',value:10.3,unit:'h'}]},{type:'order',code:9,client:'X',price:5,paid:0,debt:5}]};
 assert.ok(!/[\u0600-\u06ff]/.test(plainAnswer(m)));assert.match(answerHtml(m),/dir="ltr" lang="fr"/);
});

test('answers are paged by question with a short answer, and every scene prints as text',()=>{
 const p=pairs([{id:1,role:'user',text:'a'},{id:2,role:'assistant',segments:[{type:'head',value:'09:30',unit:'',label:'x'}]},{id:3,role:'user',text:'b'},{id:4,role:'assistant',segments:[{type:'head',value:'',unit:'',label:'نعم'}]},{id:5,role:'user',text:'c'}]);
 assert.deepEqual(p.map(x=>x.short),['09:30','نعم','']);assert.equal(p[2].a,null);assert.equal(clockHours('09:30'),9.5);assert.match(dayName('2026-12-23','fr'),/mercredi 23\/12/);
 const t=plainAnswer({segments:[{type:'day',name:'A',day:'d',segs:[{in:'09:30',out:null}],hours:0},{type:'lanes',people:[],absent:['Z']},{type:'month',name:'B',days:[{day:'d',hours:2,amount:null}]},{type:'bubbles',total:5,items:[{label:'C',value:5}]},{type:'versus',a:'1',b:'2',items:[{label:'M',a:1,b:2}]}]});
 for(const w of ['09:30 - ?','Z','B','C','M'])assert.ok(t.includes(w),w);
});

test('the counting number always ends on the exact value, even when frames stop',async()=>{
 const env=(hidden,frames)=>({document:{hidden},performance,setTimeout,clearTimeout,cancelAnimationFrame(){},requestAnimationFrame:f=>{if(frames)setTimeout(()=>f(performance.now()),5);return 1}});
 for(const [h,f] of [[true,false],[false,false],[false,true]]){let last,ended;countUp(28062,40,(v,e)=>{last=v;ended=e},env(h,f));await new Promise(r=>setTimeout(r,200));assert.equal(last,28062);assert.equal(ended,true)}
 assert.equal(dayName('2026-12-19 / 2026-12-23'),'من 19/12 إلى 23/12');
});

test('rings: a day arc, a night exit, an incomplete punch and an empty day',()=>{
 assert.deepEqual(arcOf({in:'09:30',out:'19:45'}),{a:9.5,b:19.75,odd:false,open:false});
 assert.equal(arcOf({in:'13:00',out:'00:30'}).b,24.5);assert.equal(arcOf({in:'09:00',out:null}).odd,true);assert.deepEqual(arcOf({in:'09:00',out:null},'11:00'),{a:9,b:11,odd:false,open:true});
 const day={type:'day',name:'A',day:'2026-12-23',segs:[{in:'09:30',out:'19:49'}],hours:10.3,usual_in:'09:32',entries:[],longest:true,status:'left'};
 const v=ringOf(day);assert.equal(v.kind,'day');assert.deepEqual(v.rows.map(r=>r.v),['19:49','10:18','09:32']);
 assert.equal(ringOf({...day,segs:[],last_day:'2026-12-20'}).kind,'calm');
});
test('rings: month opens on hours or money and keeps the server totals',()=>{
 const m={type:'month',name:'A',avg_hours:8,gross:3000,advances:500,remaining:2500,days:[{day:'2026-12-01',hours:8,amount:1000,in:'09:00',out:'17:00',review:false},{day:'2026-12-02',hours:0,amount:null,review:true},{day:'2026-12-03',hours:9,amount:2000,in:'09:00',out:'18:00',review:false}]};
 assert.equal(ringOf(m).pick,2);assert.equal(ringOf(m,{sel:0}).rows[0].v,'8:00');const s=ringOf(m,{money:true});assert.ok(s.toggle&&s.data.money);assert.match(s.rows.at(-1).v,/2 500/);assert.equal(s.data.avg,1500);assert.equal(ringOf(m).notes.length,1);
});
test('rings: debts keep the full total with the other clients; machines compare by sign',()=>{
 const b=ringOf({type:'bubbles',items:[{label:'A',value:60},{label:'B',value:30}],total:100,others:2,others_total:10,at_carrier:0});
 assert.equal(b.data.items.reduce((n,x)=>n+x.v,0),100);assert.deepEqual(b.rows.map(r=>r.s),['60%','30%','10%']);assert.match(b.cta.q,/A/);assert.equal(b.tone,'a');
 const c=ringOf({type:'versus',a:'2026-12-22',b:'2026-12-23',items:[{label:'M',a:52.4,b:25.8,diff:-26.6}]});assert.equal(c.tone,'r');assert.equal(c.rows[0].v,'−26.6');assert.equal(c.rows[0].s,'52.4 → 25.8');
 assert.equal(hasRing({type:'table'}),false);assert.equal(hasRing({type:'bars',items:[]}),false);
});
test('home: the first thing to do comes from the data; a late order is counted once',()=>{
 const f={orders:{ready_to_print:8,printed:1,new:2,delivered:90},late:[{id:'x',code:119,client:'C',status:'printed'}],rolls:[{machine:'UV',left:13.4,length:100}],debt:0,cash:null};
 const h=homeOf(f,'Fares',9);assert.match(h.say,/119/);assert.equal(h.tone,'r');assert.deepEqual(h.rows.map(r=>r.v),['1','8','2']);assert.equal(h.data.orders.reduce((n,o)=>n+o.n,0),11);assert.match(h.hi,/الخير Fares/);
 assert.match(homeOf({...f,late:[]}).say,/UV/);assert.match(homeOf({orders:{},late:[],rolls:[]}).say,/مليح/);assert.equal(homeOf(null).kind,'calm');assert.equal(homeTiles(f)[1][1],'— دج');
});

const act=o=>({type:'action',kind:'client_payment',title:'t',request:'11111111-1111-4111-8111-111111111111',made_at:new Date().toISOString(),day:'2026-12-24',target:'c1',name:'A',amount:5000.5,method:'cash',source:null,category:null,note:'',before:8000,after:2999.5,accounts:[{code:'reception',label:'C',balance:9000},{code:'vault1',label:'V',balance:100}],drawer_open:true,check:false,...o});
test('operations: exact function, unit and request number for each kind',()=>{
 assert.deepEqual(actionCall(act()),{fn:'dtf_treasury_customer_pay',args:{p_kind:'debt',p_target:'c1',p_amount:5000.5,p_method:'cash',p_note:'',p_request:act().request},drawer:'payment',safe:true});
 const w=actionCall(act({kind:'worker_advance'}),{method:'cash',source:'vault1'});assert.equal(w.fn,'dtf_treasury_payroll_advance');assert.deepEqual([w.args.p_amount,w.args.p_source,w.args.p_day,w.drawer],[500050,'vault1','2026-12-24',null]);
 assert.equal(actionCall(act({kind:'worker_advance'}),{method:'transfer',source:'vault1'}).args.p_source,null);
 const e=actionCall(act({kind:'expense',category:'transport',note:'n'}),{method:'cash',source:'reception'});assert.deepEqual([e.fn,e.args.p_kind,e.args.p_destination,e.args.p_amount,e.drawer],['dtf_treasury_move','expense',null,500050,'expense']);
 assert.deepEqual(actionCall(act({kind:'order_issue',note:'x',amount:null})).args,{p_order:'c1',p_description:'x'});
 assert.throws(()=>actionCall(act({kind:'dtf_order_cancel'})));assert.throws(()=>actionCall(act({request:'x'})));assert.throws(()=>actionCall(act({amount:-1})));
});
test('operations: blocked when the drawer is closed, the source is missing or poor, or the card is old',()=>{
 assert.equal(actionBlock(act()),'');assert.match(actionBlock(act({drawer_open:false})),/غير مفتوح/);assert.equal(actionBlock(act({drawer_open:false}),{method:'transfer'}),'');
 const w=act({kind:'worker_advance'});assert.match(actionBlock(w),/اختر/);assert.match(actionBlock(w,{source:'vault1'}),/لا يكفي/);assert.equal(actionBlock(w,{source:'reception'}),'');assert.match(actionBlock({...w,drawer_open:false},{source:'reception'}),/غير مفتوح/);
 assert.match(actionBlock(act({made_at:'2026-01-01T00:00:00Z'})),/قديمة/);
});
test('operations: a cut connection can be retried only when the server recognises the same number',async()=>{
 const cut=async()=>{throw new Error('Failed to fetch')};assert.equal((await runAction(act(),{},cut)).state,'retry');assert.equal((await runAction(act({kind:'order_issue',note:'x'}),{},cut)).state,'unsure');
 assert.equal((await runAction(act(),{},async()=>{throw new Error('الرصيد غير كافٍ')})).state,'error');const seen=[];assert.equal((await runAction(act(),{},async(f,a)=>seen.push(f,a.p_request))).state,'done');assert.deepEqual(seen,['dtf_treasury_customer_pay',act().request]);
});
test('operations: the next question tells the model whether the manager confirmed',async()=>{
 const calls=[];const a=createAssistant(async b=>{calls.push(b);return {reply:'r',memory:'m',segments:[act()]}});await a.ask('x');a.noteAction(act(),'CONFIRMED');await a.ask('y');assert.match(calls[1].messages[1].memory,/client_payment A 5000.5: CONFIRMED/);
});
const words=(...a)=>({results:a.map(([t,f])=>Object.assign([{transcript:t}],{isFinal:f}))});
function room({level=0,deny=null,ua='Chrome/143'}={}){ // faux navigateur : horloge, micro et service vocal pilotés par le test
 const w={t:0,q:[],rec:[],stopped:0,navigator:{userAgent:ua,mediaDevices:{getUserMedia:async()=>{if(deny)throw Object.assign(new Error(),{name:deny});return {getTracks:()=>[{stop(){w.stopped++}}],getAudioTracks:()=>[w.track]}}}},track:{label:'Micro USB'},performance:{now:()=>w.t},
  setTimeout:(f,ms)=>{const x={f,at:w.t+ms};w.q.push(x);return x},clearTimeout:x=>{w.q=w.q.filter(y=>y!==x)},requestAnimationFrame:f=>{w.raf=f;return 1},cancelAnimationFrame:()=>{w.raf=null},
  AudioContext:class{createAnalyser(){return {getByteTimeDomainData(b){b.fill(128+Math.round(w.level*26))}}}createMediaStreamSource(){return {connect(){}}}async close(){}},level};
 w.webkitSpeechRecognition=class{constructor(){w.rec.push(this)}start(...a){this.args=a}stop(){this.asked=true}abort(){}};
 w.run=ms=>{for(let e=w.t+ms;w.t<e;){w.t+=50;const f=w.raf;w.raf=null;f?.();for(const x of w.q.filter(x=>x.at<=w.t)){w.q=w.q.filter(y=>y!==x);x.f()}}};return w}
test('voice: the text comes from the very track that moves the level meter',async()=>{
 const w=room({level:.6}),out=[];let seen='',mic='';listen({win:w,route:'track',onText:t=>seen=t,onMic:n=>mic=n,onEnd:(...a)=>out.push(a)});await new Promise(setImmediate);
 assert.equal(w.rec[0].args[0],w.track);assert.equal(w.rec[0].lang,'ar-DZ');assert.equal(mic,'Micro USB');
 w.rec[0].onresult(words(['شحال ',true],['بقى',false]));assert.equal(seen,'شحال بقى');w.rec[0].onend();assert.deepEqual(out,[['شحال بقى','',{heard:true,quit:false}]]);assert.equal(w.stopped,1);
});
test('voice: a service that hears but never answers is ended and reported, never left silent',async()=>{
 const w=room({level:.6}),out=[];listen({win:w,route:'track',onEnd:(...a)=>out.push(a)});await new Promise(setImmediate);
 w.run(1500);w.level=0;w.run(2500);assert.equal(out.length,0);w.run(3000);assert.equal(w.rec[0].asked,true);assert.deepEqual(out,[['','empty',{heard:true,quit:false}]]);
 const q=room(),o2=[];listen({win:q,route:'alone',onEnd:(...a)=>o2.push(a)});assert.equal(q.rec[0].args.length,0);q.run(18000);assert.deepEqual(o2,[['','empty',{heard:false,quit:false}]]);
});
test('voice: refusal, cancel, and what to try next',async()=>{
 const w=room({deny:'NotAllowedError'}),out=[];listen({win:w,route:'track',onEnd:(...a)=>out.push(a)});await new Promise(setImmediate);assert.equal(out[0][1],'not-allowed');assert.equal(w.rec.length,0);
 const c=room({level:.6}),o=[];const v=listen({win:c,route:'track',onEnd:(...a)=>o.push(a)});await new Promise(setImmediate);c.rec[0].onresult(words(['x',true]));v.cancel();assert.deepEqual(o,[['','',{heard:true,quit:true}]]);
 assert.deepEqual([voiceNext('not-allowed',false,true),voiceNext('empty',true,true),voiceNext('empty',true,false),voiceNext('no-speech',false,true),voiceNext('network',false,true)],['blocked','again','fail','quiet','again']);
 assert.deepEqual([voiceRoutes('Chrome/143.0'),voiceRoutes('Chrome/120.0'),voiceRoutes('Android 15 Chrome/143.0')],[['track','alone'],['alone'],['alone']]);assert.equal(voiceBlocked('Claude/19.39 Chrome/156'),true);assert.equal(voiceBlocked('Chrome/143'),false);assert.equal(voiceSupported({}),false);
});
test('voice: constant workshop noise does not make the manager wait; earlier tries count in the verdict',async()=>{
 const w=room({level:.6}),out=[];listen({win:w,route:'track',onEnd:(...a)=>out.push(a)});await new Promise(setImmediate);w.run(12000);assert.deepEqual(out,[['','empty',{heard:true,quit:false}]]);
 assert.deepEqual(voiceSum([{code:'network',heard:false},{code:'empty',heard:false}]),{code:'network',heard:false});assert.deepEqual(voiceSum([{code:'empty',heard:true},{code:'empty',heard:false}]),{code:'empty',heard:true});assert.equal(voiceSum([{code:'network',heard:true},{code:'not-allowed',heard:false}]).code,'not-allowed');
});
test('action card: follows the cash register as it is now, and says which day is still open',()=>{
 const tr=(day,closed=null)=>({configured:true,accounts:[{code:'reception',label:'Caisse',balance:115400},{code:'vault1',label:'Coffre',balance:2260500}],session:day&&{day,closed_at:closed}});
 const c=act({day:'2026-12-24',drawer_open:false,accounts:[]}),y=withTreasury(c,tr('2026-12-23')),n=withTreasury(c,tr('2026-12-24'));
 assert.equal(y.accounts[1].balance,22605);assert.match(actionBlock(y),/23\/12/);assert.equal(needsDrawer(y),true);assert.equal(needsDrawer(y,{method:'transfer'}),false);assert.equal(actionBlock(y,{method:'transfer'}),'');
 assert.equal(actionBlock(n),'');assert.equal(needsDrawer(n),false);assert.match(actionBlock(withTreasury(c,tr(null))),/غير مفتوح/);assert.equal(withTreasury(c,{configured:false}),c);
 const w={...y,kind:'worker_advance',amount:1000};assert.equal(needsDrawer(w,{source:'vault1'}),false);assert.equal(actionBlock(w,{source:'vault1'}),'');assert.equal(needsDrawer(w,{source:'reception'}),true);
});
import {aiApp,appClipboard,deskScale,buildOf,watchBuild} from '../src/lib/aiApp.js';
test('debieb AI: own address only; desktop mode on a phone is corrected, computers are left alone',()=>{
 assert.deepEqual(['/ai','/ai/','/','/ai2','/x/ai'].map(p=>aiApp({pathname:p})),[true,true,false,false,false]);
 assert.equal(deskScale({inner:980,screen:392,touch:true}),2.5);for(const x of [{inner:392,screen:392,touch:true},{inner:1240,screen:1920,touch:false},{inner:980,screen:392,touch:false},{inner:1280,screen:800,touch:true}])assert.equal(deskScale(x),0);
});
test('debieb AI: a new site version is noticed once when the app comes back to the front',async()=>{
 const page=n=>`<script src="/assets/index-${n}.js"></script>`;let html=page('A'),t=0,on=null;const seen=[],doc={hidden:false,addEventListener:(_,f)=>on=f,removeEventListener:()=>on=null};
 assert.equal(buildOf('https://x.dev/assets/index-DzBIBjNe.js'),'/assets/index-DzBIBjNe.js');
 const w=watchBuild({current:buildOf(page('A')),onNew:b=>seen.push(b),get:async()=>html,doc,now:()=>t});t=61e3;await on();assert.deepEqual(seen,[]);html=page('B');await on();assert.deepEqual(seen,[]);t=130e3;doc.hidden=true;await on();assert.deepEqual(seen,[]);doc.hidden=false;await on();t=200e3;await on();assert.deepEqual(seen,['/assets/index-B.js']);html='';t=300e3;await on();assert.equal(seen.length,1);w.stop();assert.equal(on,null);
});

test('operations: orders, prices, wages and messages each use one fixed function',()=>{
 const R=act().request,f=(o,c)=>{const x=actionCall(act(o),c);return [x.fn,x.args]};
 assert.deepEqual(f({kind:'order_payment'}),['dtf_treasury_customer_pay',{p_kind:'counter',p_target:'c1',p_amount:5000.5,p_method:'cash',p_note:'',p_request:R}]);
 assert.deepEqual(f({kind:'order_price',op:{expected:8000}}),['dtf_admin_set_price',{p_order:'c1',p_amount:5000.5,p_expected:8000,p_apply:true}]);
 assert.deepEqual(f({kind:'order_length',amount:null,op:{length_m:3.5}}),['dtf_station_adjust',{p_order:'c1',p_copies:[],p_length_m:3.5,p_reason:'تعديل من المدير',p_apply:true}]);
 assert.throws(()=>actionCall(act({kind:'order_copies',amount:null,op:{image:'i',copies:[5,20]}})));assert.deepEqual(f({kind:'order_copies',amount:null,op:{image:'i',copies:[5,20],length_cm:120.5}}),['dtf_admin_set_copies',{p_image:'i',p_quantity:20,p_length_cm:120.5,p_apply:true}]);
 assert.deepEqual(f({kind:'client_price',op:{service:'dtf'}})[1].p_price,5000.5);assert.equal(f({kind:'client_price',amount:null,op:{service:'dtf'}})[1].p_price,null);
 assert.deepEqual(actionCall(act({kind:'meter_price',op:{service:'dtf'}})),{table:'dtf_settings',id:1,price:5000.5,was:8000,drawer:null,safe:false});assert.equal(actionCall(act({kind:'meter_price',op:{service:'uvdtf'}})).table,'dtf_services');
 assert.deepEqual(f({kind:'worker_rate',amount:350,op:{worker:'local',from:'2026-12-20'}}),['chronos_personnel_rate',{p_kind:'local',p_id:'c1',p_effective:'2026-12-20',p_rate:35000}]);
 const s=actionCall(act({kind:'worker_salary',op:{from:'2026-12-01',to:'2026-12-24',expected:{gross:9,advance:8,paid:7,minutes:6}}}),{method:'cash',source:'vault1'});assert.deepEqual([s.fn,s.args.p_amount,s.args.p_source,s.args.p_expected_gross,s.args.p_expected_minutes,s.args.p_request,s.drawer],['dtf_treasury_payroll_settle',500050,'vault1',9,6,R,null]);
 assert.deepEqual(f({kind:'client_message',amount:null,op:{send:[{client:'c1',body:' سلام ',name:'A',wa:'213'}]}}),['dtf_admin_send_messages',{p_lines:[{client:'c1',body:'سلام'}],p_request:R}]);assert.throws(()=>actionCall(act({kind:'client_message',op:{send:[]}})));
 assert.deepEqual(['order_payment','worker_salary','order_price','client_message','order_step'].map(kind=>isMoney({kind})),[true,true,false,false,false]);
});
test('operations: the cash register only blocks what touches money',()=>{
 for(const kind of ['order_price','order_step','client_message','worker_rate','meter_price'])assert.equal(actionBlock(act({kind,drawer_open:false})),'',kind);
 assert.match(actionBlock(act({kind:'order_payment',drawer_open:false})),/غير مفتوح/);assert.match(actionBlock(act({kind:'worker_salary'})),/اختر/);assert.match(actionBlock(act({kind:'order_copies',op:{}})),/أحسب/);assert.equal(needsDrawer(act({kind:'order_price',drawer_open:false})),false);
});
test('operations: several orders run one by one; a refusal does not stop the others, a cut does',async()=>{
 const c=act({kind:'order_step',op:{step:'to_print',items:[{id:'a',code:1,length_cm:100},{id:'b',code:2,length_cm:200},{id:'c',code:3,length_cm:300}]}}),seen=[];
 const r=await runSteps(c,async(f,a)=>{seen.push([f,a]);if(a.p_order==='b')throw new Error('ليس في التصميم')});assert.deepEqual(seen.map(x=>x[1].p_order),['a','b','c']);assert.deepEqual(seen[0],['dtf_design_done',{p_order:'a',p_final_length_cm:100}]);assert.equal(r.state,'part');
 const again=[];const r2=await runSteps(c,async(f,a)=>{again.push(a.p_order)},r.results);assert.deepEqual(again,['b']);assert.equal(r2.state,'done');
 const cut=[];const r3=await runSteps(c,async(f,a)=>{cut.push(a.p_order);if(a.p_order==='b')throw new Error('Failed to fetch')});assert.deepEqual(cut,['a','b']);assert.equal(r3.state,'unsure');
 const fn=async(step,x={},o={})=>{let got;await runSteps(act({kind:'order_step',note:'سبب',op:{step,by:'client',designer:{id:'d'},items:[{id:'a',code:1,...x}],...o}}),async(...z)=>{got=z});return got};
 assert.deepEqual(await fn('delete'),['dtf_admin_order_delete',{p_order:'a',p_code:1,p_apply:true}]);const off=async step=>(await runSteps(act({kind:'order_step',op:{step,items:[{id:'a',code:1}]}}),async()=>{throw new Error('Failed to fetch')})).state;assert.deepEqual([await off('delete'),await off('cancel')],['retry','unsure']);assert.deepEqual(await fn('cancel'),['dtf_order_cancel',{p_order:'a',p_reason:'سبب',p_by:'client'}]);assert.equal((await fn('cancel',{counter:true}))[0],'dtf_counter_cancel_order');assert.deepEqual((await fn('designer'))[1],{p_order:'a',p_designer:'d'});assert.equal((await fn('delivered'))[0],'dtf_counter_deliver');assert.equal((await fn('printed'))[0],'dtf_finish_printing');assert.equal((await fn('confirm'))[0],'dtf_confirm_order');
 await assert.rejects(runSteps(act({op:{step:'unknown',items:[]}}),async()=>{}));
});
test('operations: a message goes to the app when the client has it, otherwise to WhatsApp',()=>{
 const r=recipients([{client:'a',body:'x'},{client:'b',body:'y'},{client:'c',body:'z'}],[{id:'a',phone:'0550000001',app:true},{id:'b',phone:'0550 00 00 02',app:false},{id:'c',phone:null,app:false}]);
 assert.deepEqual(r.map(x=>[x.app,x.wa]),[[true,'213550000001'],[false,'213550000002'],[false,'']]);assert.equal(waLink('213550000002','سلام & شكرا'),'https://wa.me/213550000002?text='+encodeURIComponent('سلام & شكرا'));
});

test('rings: only an amount taken from a total draws one; a new price does not',()=>{
 assert.equal(hasRing(act()),true);assert.equal(ringOf(act()).kind,'debts');assert.equal(hasRing(act({kind:'worker_salary',amount:8000,after:0})),true);for(const kind of ['order_price','order_copies','meter_price','worker_rate','order_step'])assert.equal(hasRing(act({kind,amount:null})),false,kind);
});

test('operations: a wrong payment is cancelled line by line, each with its own number; an expense is reversed',async()=>{
 const c=act({kind:'payment_void',amount:1500,note:'الزبون لم يدفع',op:{items:[{key:1,id:null,amount:1000,place:'none',request:'r1'},{key:2,id:6,amount:500,place:'open',request:'r2'}]}}),seen=[];
 const cut=await runSteps(c,async(f,a)=>{seen.push([f,a]);if(a.p_payment===6)throw new Error('Failed to fetch')});assert.deepEqual(seen[0],['dtf_payment_void',{p_order:'c1',p_payment:null,p_amount:1000,p_reason:'الزبون لم يدفع',p_request:'r1'}]);assert.equal(cut.state,'retry');
 const again=[];const r=await runSteps(c,async(f,a)=>{again.push(a.p_request)},cut.results);assert.deepEqual(again,['r2']);assert.equal(r.state,'done');assert.equal(actionBlock(act({kind:'payment_void',drawer_open:false})),'');
 const e=act({kind:'expense_fix',note:'غلط',op:{from:'reception'}});assert.deepEqual(actionCall(e),{fn:'dtf_treasury_reverse',args:{p_entry:'c1',p_reason:'غلط',p_request:e.request},drawer:'reverse',safe:true});assert.match(actionBlock({...e,drawer_open:false}),/غير مفتوح/);assert.equal(needsDrawer({...e,drawer_open:false}),true);assert.equal(actionBlock({...e,drawer_open:false,op:{from:'vault1'}}),'');
 const b=[];await runSteps(act({kind:'order_step',note:'سحبها المدير',op:{step:'release',items:[{id:'a',code:1}]}}),async(...z)=>b.push(z));assert.deepEqual(b,[['dtf_release_order',{p_order:'a',p_reason:'سحبها المدير'}]]);assert.equal(hasRing(c),false);
});

test('operations: back on credit: a cancelled order returns, a wrong payment goes, and a cut can be retried',async()=>{
 const c=act({kind:'order_step',note:'الزبون لم يدفع',op:{step:'on_credit',items:[{id:'a',code:1,do:'restore',amount:1819,debt:1819},{id:'b',code:2,do:'unpay',paid:5000,debt:5000},{id:'c',code:3,do:'deliver',debt:900}]}}),seen=[];
 const cut=await runSteps(c,async(f,a)=>{seen.push([f,a]);if(a.p_order==='b')throw new Error('Failed to fetch')});assert.equal(cut.state,'retry');assert.deepEqual(seen,[['dtf_admin_order_restore',{p_order:'a',p_code:1,p_amount:1819,p_apply:true}],['dtf_admin_order_unpay',{p_order:'b',p_code:2,p_expected:5000,p_reason:'الزبون لم يدفع',p_apply:true}]]);
 const more=[];assert.equal((await runSteps(c,async f=>{more.push(f)},cut.results)).state,'done');assert.deepEqual(more,['dtf_admin_order_unpay','dtf_counter_deliver']);
});
test('operations: the new steps and cash moves each use one fixed function',async()=>{
 const run=async(step,x={},o={})=>{let g;await runSteps(act({kind:'order_step',note:'سبب',op:{step,items:[{id:'a',code:1,...x}]},...o}),async(...z)=>{g=z});return g};
 assert.deepEqual(await run('to_print',{direct:true,length_cm:80}),['dtf_admin_file_ready',{p_order:'a',p_apply:true}]);assert.equal((await run('to_print',{length_cm:80}))[0],'dtf_design_done');assert.deepEqual(await run('start_print',{machine:'m'}),['dtf_start_printing',{p_order:'a',p_machine:'m'}]);
 assert.deepEqual(await run('printed',{hand:true}),['dtf_confirm_physical_print',{p_order:'a',p_confirmed:true}]);assert.equal((await run('to_press'))[0],'dtf_manual_confirm_print');assert.deepEqual(await run('undo_delivery'),['dtf_admin_undo_delivery',{p_order:'a',p_reason:'سبب',p_apply:true}]);assert.deepEqual(await run('queue',{priority:2}),['dtf_industrial_queue',{p_order:'a',p_machine:null,p_priority:2}]);
 const m=op=>actionCall(act({kind:'cash_move',note:'n',op})).args;assert.deepEqual([m({from:'reception',to:'vault1'}).p_kind,m({from:'vault1',to:null}).p_kind,m({from:null,to:'vault1'}).p_kind],['transfer','withdrawal','deposit']);assert.equal(m({from:'vault1',to:null}).p_amount,500050);assert.throws(()=>m({}));
 const c=act({kind:'cash_move',op:{from:'reception',to:'vault1'}});assert.equal(actionBlock(c),'');assert.match(actionBlock({...c,drawer_open:false}),/غير مفتوح/);assert.match(actionBlock({...c,op:{from:'vault1',to:'reception'}}),/لا يكفي/);
});
test('home: a figure keeps its order in Arabic',()=>{const t=homeTiles({debt:92704,cash:84985,yesterday_m:1,present:2});assert.equal(t[0][1],'92\u00a0704 دج');assert.equal(t[1][1],'84\u00a0985 دج')});
// Navigateur simulé : micro, volume, enregistreur.
function fakeWin({levels,type='audio/webm;codecs=opus',mic=true}){
 let t=0,q=[],k=0;const w={performance:{now:()=>t},requestAnimationFrame:f=>{q.push(f);return 1},cancelAnimationFrame(){},Blob,navigator:{mediaDevices:{getUserMedia:async()=>{if(!mic)throw Object.assign(new Error(),{name:'NotAllowedError'});return {getTracks:()=>[{stop(){w.stopped=true}}]}}}},
 AudioContext:class{createAnalyser(){return {getByteTimeDomainData(b){const v=levels[Math.min(k++,levels.length-1)];for(let i=0;i<b.length;i++)b[i]=128+(i%2?v:-v)},fftSize:512}}createMediaStreamSource(){return {connect(){}}}resume(){return Promise.resolve()}close(){return Promise.resolve()}},
 MediaRecorder:class{constructor(s,o){this.mimeType=o.mimeType;this.state='inactive'}static isTypeSupported(x){return x===type}start(){this.state='recording'}stop(){this.state='inactive';this.ondataavailable({data:new Blob([new Uint8Array(4000)])});this.onstop()}}};
 w.play=async n=>{for(let i=0;i<n;i++){await null;t+=50;const f=q;q=[];f.forEach(x=>x())}};return w}
const hearServer=(w,o={})=>new Promise(res=>{const log=[];const m=listen({route:'server',win:w,transcribe:async b=>{log.push(b.type);return ' طلبية 88 دين '},onHeard:()=>log.push('heard'),onWait:()=>log.push('wait'),onEnd:(t,c,i)=>res({t,c,i,log}),...o});w.m=m});
test('voice: our own recording stops after the sentence, even with machine noise, and gives the text',async()=>{
 const w=fakeWin({levels:[...Array(20).fill(3),...Array(20).fill(24),...Array(60).fill(3)]}),p=hearServer(w);await null;await null;await w.play(99);const r=await p;assert.equal(r.t,'طلبية 88 دين');assert.deepEqual(r.log,['heard','audio/webm','wait'].sort((a,b)=>['heard','wait','audio/webm'].indexOf(a)-['heard','wait','audio/webm'].indexOf(b)));assert.equal(w.stopped,true);
 const s=fakeWin({levels:[1]}),q=hearServer(s);await null;await null;await s.play(200);const e=await q;assert.deepEqual([e.t,e.c,e.i.heard,e.log.length],['','empty',false,0]);
 assert.equal((await hearServer(fakeWin({levels:[1],mic:false}))).c,'not-allowed');
 const f=fakeWin({levels:[...Array(20).fill(24),...Array(60).fill(2)]}),g=hearServer(f,{transcribe:async()=>{throw new Error('الرصيد انتهى')}});await null;await null;await f.play(90);assert.match((await g).c,/server:الرصيد/);
});
test('voice: the app gives the phone recogniser; our service comes first when it exists',async()=>{
 assert.deepEqual(voiceRoutes('Android Chrome/159',{server:true}),['server','alone']);assert.deepEqual(voiceRoutes('Android Chrome/159',{app:true,web:false}),['app']);assert.deepEqual(voiceRoutes('x',{web:false}),[]);assert.deepEqual(voiceRoutes('x',{server:true,app:true}),['server','app']);
 const sent=[],app={postMessage:m=>sent.push(JSON.parse(m))},w={debiebApp:app};assert.equal(phoneApp(w),app);assert.equal(phoneApp({}),null);
 const r=await new Promise(res=>{const got=[];listen({route:'app',lang:'ar-DZ',win:w,onText:t=>got.push(t),onHeard:()=>got.push('heard'),onEnd:(t,c)=>res({t,c,got})});const id=sent[0].id;app.onmessage({data:JSON.stringify({id:'other',t:'end',text:'no'})});app.onmessage({data:JSON.stringify({id,t:'text',text:'شحال'})});app.onmessage({data:JSON.stringify({id,t:'end',text:'شحال الدين'})})});
 assert.deepEqual([r.t,r.c,r.got,sent[0].cmd,sent[0].lang],['شحال الدين','',['heard','شحال'],'listen','ar-DZ']);
});
test('voice: a muted microphone gives pure silence, a working one never does',async()=>{
 const w=v=>({...fakeWin({levels:[v]}),setTimeout});assert.equal(await micCheck(w(0),150),'mute');assert.equal(await micCheck(w(3),150),'ok');assert.equal(await micCheck(fakeWin({levels:[1],mic:false}),100),'blocked');
});
test('voice: leaving the page while listening closes the microphone and sends nothing',async()=>{
 const on={},w=fakeWin({levels:[24]});let sent=0;w.document={hidden:false,addEventListener:(n,f)=>{on[n]=f},removeEventListener:n=>{delete on[n]}};const p=hearServer(w,{transcribe:async()=>{sent++;return 'x'}});await null;await null;await w.play(12);w.document.hidden=true;on.visibilitychange();const r=await p;await w.play(60);
 assert.deepEqual([r.t,r.c,r.i.quit,sent,w.stopped,Object.keys(on).length],['','',true,0,true,0]);
});
test('app: copying goes through the Android app, and a browser keeps its own',async()=>{
 const sent=[],own=async()=>'own',w={navigator:{clipboard:{writeText:own}},debiebApp:{postMessage:m=>sent.push(JSON.parse(m))}};assert.equal(appClipboard(w),true);await w.navigator.clipboard.writeText('جواب');assert.deepEqual(sent,[{cmd:'copy',text:'جواب'}]);
 const b={navigator:{clipboard:{writeText:own}}};assert.equal(appClipboard(b),false);assert.equal(b.navigator.clipboard.writeText,own);
});
