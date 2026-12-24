import test from 'node:test';import assert from 'node:assert/strict';
import {get} from 'svelte/store';
import {renderText,buildHistory,createAssistant,friendlyError,escapeHtml,MAX_HISTORY,formatValue,textDir,plainAnswer,answerHtml} from '../src/lib/assistant.js';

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
 assert.equal(renderText('| a | b |\n|---|---|\n| 1 | 2 |'),'<table><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></table>');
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
