// Le cerveau de debieb AI. Il comprend la phrase avec notre propre modèle, lit les données du site ou prépare une carte à confirmer, puis répond.
// Il ne fait que préparer ; seul « تأكيد » enregistre. Quand il ne comprend pas, `teacher` (Claude) redit la phrase avec nos intentions ou répond lui-même,
// et ce qu'il a compris est retenu : la même demande, dite pareil ou presque, n'a plus besoin de lui.
import {clean,period,read,todayIn} from './text.js';
import {features,predict} from './model.js';
import {alike,near,norm,soft} from './names.js';
import {tagNames} from './people.js';
import {PHRASE,ordersOf} from './phrases.js';
import {A,head,text,when,whoIs,num,d2} from './answers.js';
import {T,best as bestWorker,dayHours,rankTeam,steady} from './team.js';
import {why} from './why.js';
import * as S from './slots.js';
import {jobAlone,jobName,jobNear,jobOf,jobPlace,jobSaid} from './jobs.js';
import {FREE,NAME,OPEN,askClaude,bag,beyond,keyOf,methodOf,recall,similar,spare,tokensOf,usable} from './learn.js';
import {agrees,check,covers,replay,shape} from './method.js';

const N=(...need)=>({need});
/** Ce que chaque intention lit ou prépare, et les valeurs qu'elle attend. who : W ouvrier, C client. */
export const I={
 present:{tool:'get_attendance'},absent:{tool:'get_attendance'},wday:{tool:'get_attendance',who:'W',all:'present'},whours:{tool:'get_payroll',who:'W',all:'thours'},thours:{tool:'get_payroll'},whcost:{tool:'get_payroll',who:'W',all:'hcost'},hcost:{tool:'get_payroll'},goal:{tool:'get_profit',...N('amount')},unpaid:{tool:'get_orders'},
 t_best:{tool:'get_team'},t_ontime:{tool:'get_team'},t_late:{tool:'get_team'},t_forget:{tool:'get_team'},t_start:{tool:'get_team'},t_idle:{tool:'get_team'},t_files:{tool:'get_team'},t_confirm:{tool:'get_team'},wsalary:{tool:'get_payroll',who:'W',all:'salaries'},salaries:{tool:'get_payroll'},
 debts:{tool:'get_client_debts'},debt:{tool:'get_client_debts',who:'C',all:'debts'},order:{tool:'get_orders',...N('code'),code:true},orders:{tool:'get_orders'},late:{tool:'get_orders'},newo:{tool:'get_orders'},corders:{tool:'get_orders',who:'C',all:'orders'},
 cash:{tool:'get_treasury'},moves:{tool:'get_treasury'},suppliers:{tool:'get_suppliers'},yalidine:{tool:'get_yalidine'},profit:{tool:'get_profit'},best:{tool:'get_margins'},prices:{tool:'get_prices',...N('len')},production:{tool:'compare_production'},overview:{tool:'get_overview'},machines:{tool:'get_overview'},stock:{tool:'get_overview'},calc:{tool:'calculate'},
 s_confirm:{step:'confirm'},s_designer:{step:'designer'},s_toprint:{step:'to_print'},s_start:{step:'start_print'},s_printed:{step:'printed'},s_press:{step:'to_press'},s_delivered:{step:'delivered'},s_undeliver:{step:'undo_delivery'},s_release:{step:'release'},s_queue:{step:'queue'},s_cancel:{step:'cancel'},s_delete:{step:'delete'},o_unpay:{step:'on_credit'},
 o_pay:{act:'order_payment',...N('code','amount'),code:true},o_price:{act:'order_price',...N('code','amount'),code:true},o_length:{act:'order_length',...N('code','len'),code:true},o_copies:{act:'order_copies',...N('code','copies'),code:true},o_service:{act:'order_service',...N('code'),code:true},
 c_pay:{act:'client_payment',who:'C',...N('amount')},c_price:{act:'client_price',who:'C',...N('amount')},m_price:{act:'meter_price',...N('amount')},
 w_adv:{act:'worker_advance',who:'W',...N('amount')},w_advx:{act:'advance_void',who:'W',...N('amount')},w_bad:{act:'worker_note',who:'W',...N('minutes')},w_gift:{act:'worker_note',who:'W',...N('minutes')},p_in:{act:'punch_fix',who:'W',...N('time')},p_out:{act:'punch_fix',who:'W',...N('time')},w_rate:{act:'worker_rate',who:'W',...N('amount')},w_pay:{act:'worker_salary',who:'W',...N('amount')},
 exp:{act:'expense',...N('amount')},expx:{act:'expense_fix',...N('amount')},cash_move:{act:'cash_move',...N('amount')},issue:{act:'order_issue',...N('code'),code:true},
 msg_debt:{act:'client_message',who:'C',...N('code')},msg_length:{act:'client_message',...N('code'),code:true},msg_ready:{act:'client_message',who:'C',...N('code')},msg_free:{act:'client_message',who:'C',...N('code')},
};
for(const k in I)if(I[k].step)Object.assign(I[k],{act:'order_step',need:['code'],code:true});
// « رجعها دين » : montant possible, le prix d'une commande annulée ou un paiement parmi plusieurs.
I.o_unpay.need=['code','amount'];
const isAct=k=>!!I[k]?.act,MEANING=Object.fromEntries(Object.entries(PHRASE).flatMap(([k,p])=>[[clean(p({},false)),k],[clean(p({},true)),k]]));
// Une demande de message porte toujours un de ces mots : « 178 واجدة » seul n'écrit à personne.
const TELL=/^(?:ا?بعت\p{L}*|ا?بعث\p{L}*|ارسل\p{L}*|ارسال|صيفط\p{L}*|اكتب\p{L}*|قول\p{L}*|قل|قلو|قوله|خبر\p{L}*|بلغ\p{L}*|راسل\p{L}*|كلم\p{L}*|ذكر\p{L}*|فكر\p{L}*|تذكير\p{L}*|رسال\p{L}*|ميساج|مساج|واتساب|طالب\p{L}*|رد|envo\p{L}*|ecri\p{L}*|dis|dire|previen\p{L}*|prevenir|inform\p{L}*|appel\p{L}*|contact\p{L}*|relanc\p{L}*|rappel\p{L}*|repon\p{L}*|demand\p{L}*|reclam\p{L}*|messag\p{L}*|mesage|msg|sms|whatsapp|avis\p{L}*|notif\p{L}*|signal\p{L}*|gou?li?|ab3at|b3at|eb3ath|ktebli|3ayet|risala|fakk?er\p{L}*)$/u;
const polite=l=>l==='hello'||l==='thanks',cap=t=>t[0].toUpperCase()+t.slice(1);
const HER=/(?:^| )[\u0600-\u06ff]{2,}ها(?: |$)|(?:^| )(?:elle|celle ci)(?: |$)|^[a-z]{3,} la(?: (?:a|en|pour|au|chez|prete|payee|urgent\w*)(?: |$)|$)/;
const L=(f,ar,fr)=>f?fr:ar;
const span=(m,f)=>m%60?`${m} ${f?'min':'دقيقة'}`:f?`${m/60} h`:m===60?'ساعة':m===120?'ساعتين':`${m/60} ساعات`;
const HOURS=/^(?:w?hours|thours|w?hcost|wday|wsalary|salaries)$/;
const CHANGE=/^(?:بدل|بدلي|غير|صحح|صلح|عدل|سجل\p{L}*|حط|دير\p{L}*|نسي|نسا|نسات|غلط\p{L}*|خطا|chang\p{L}*|corri\p{L}*|modif\p{L}*|met[sz]?|mettre|rect\p{L}*|oubli\p{L}*|erreur|faux|beddel|badel|ghayer|sala7)$/u;
const OPPOSITE={s_cancel:'s_delete',s_delete:'s_cancel',o_pay:'o_unpay',o_unpay:'o_pay',s_delivered:'s_undeliver',s_undeliver:'s_delivered',w_adv:'w_advx',w_gift:'w_bad',w_bad:'w_gift',s_designer:'s_release',present:'absent',absent:'present'};

// Défaire une remise ou un paiement se dit toujours avec un de ces mots : « 179 سلمناها » tout court, c'est livrer.
const UNDO=/^(?:ما\p{L}*|لم|ليس\p{L}*|مش|غير|رجع\p{L}*|رد\p{L}*|تراجع|الغ\p{L}*|نح[يى]\p{L}*|احذف|انولي|سبريمي|غلط\p{L}*|\p{L}*خطا|\p{L}*عكس|قبل|pas|non|jamais|n|err?eu?r\p{L}*|faux|fausse|tromp\p{L}*|annul\p{L}*|retir\p{L}*|enlev\p{L}*|remet\p{L}*|remis\p{L}*|suppr\p{L}*|retour\p{L}*|ma\p{L}*ch|raja3\p{L}*|redha|avant|contraire)$/u,OWES=/^(?:ال|بال)?(?:دين|دينا|كريدي|credit|dette|kridi|deyn|impaye\p{L}*)$/u;

// « امسحها » efface pour de bon, « ألغِها » annule et prévient le client : le verbe décide, jamais une ressemblance. « لا تلغيها » n'est pas une annulation.
const ERASE=/^(?:[وتني]|ون|وت|ل|لل)?(?:امسح|مسح|امحي|محي|احذف|حذف|اشطب|شطب)\p{L}*$|^(?:supp?r|sup+rim|eff?ac)\p{L}*$|^(?:t|n)?(?:em7|m7i|ms[ae]?[7h]|ems[ae]?[7h]|imsa[7h])\p{L}*$|^[تنو]?(?:سبريم|سوبريم|سيبريم|افاس|ايفاس|فاسي|فاصي|ديليت)\p{L}*$|^(?:delete|del)$/u,REMOVE=/^(?:[وتني]|ون|وت)?نح[يه]\p{L}*$|^(?:enlev|retir|n[ae][7h]i)\p{L}*$/u,VOID=/^(?:[وتني]|ون|وت)?(?:الغ|لغ|بطل|انول|تلغ)\p{L}*$|^ملغ\p{L}*$|^(?:anul|annul|cancel|كنسل|el?gh?i)\p{L}*$/u,NOT=/^(?:لا|ما|ماشي|مش|بلا|موش|pas|non|ne|n|machi|la)$/,THEM=/^\p{L}{3,}(?:ها|هم)$|^(?:la|les|l)$/u;
export function wipes(tokens){const w=tokens.map(t=>t.w||''),v=w.some((x,i)=>VOID.test(x)&&!NOT.test(w[i-1]||'')&&!/^ما.*ش$/.test(x)&&!(w[i+1]==='pas'));const remove=w.some(x=>REMOVE.test(x));return {erase:w.some(x=>ERASE.test(x))||remove&&/(?:سيستام|برنامج|نظام|لوجيسيال|systeme|programme|logiciel|نهايي|definitiv)/.test(w.join(' ')),remove,cancel:v}}

// « ألغيتها بالغلط », « ألغِ الإلغاء », « رجعها مسلمة بالدين » : la commande annulée revient, on n'annule rien.
const RETURN=/^(?:[وتني]|ون|وت)?(?:ا?رجع|رد|عاود)\p{L}*$|^(?:remet|remis|raja3|rejja3|rej3|redha|rodha|redhom)\p{L}*$/u,PAST=/^(?:و|ف)?(?:ا?لغي(?:ت|نا)|رفض(?:ت|نا)|تلغا)\p{L}*$|^(?:annulee?s?|refusee?s?)$/u,SLIP=/^(?:ال|بال|ب)?(?:غلط|خطا|غالط)\p{L}*$|^(?:erreur|err?eur|tort|tromp\p{L}*|ghalet|ghelta|belghalta)$/u;
export const revives=s=>{const w=s.split(' ');return w.some(x=>RETURN.test(x))&&w.some(x=>OWES.test(x))||w.some(x=>PAST.test(x))&&w.some(x=>SLIP.test(x))&&!w.some(x=>/^(?:الغي|الغ|الغيها|الغيهم|annule|annuler|anule|cancel)$/.test(x))||/(?:الغي?|تراجع عن|نحي|رجع عن|annule|retire|enleve|annuler) (?:ال)?(?:الغاء|الغا|l annulation|annulation)/.test(s)};

/** « امسح » reste un effacement et « ألغِ » une annulation, quoi qui ait été retenu ou proposé avant. */
const byVerb=(tokens,label)=>{if(label!=='s_cancel'&&label!=='s_delete')return label;const w=wipes(tokens);return w.erase&&!w.cancel?'s_delete':w.cancel&&!w.erase?'s_cancel':label};

/** Probabilités du modèle corrigées par ce que la phrase contient vraiment. */
export function rank(model,tokens,names,ctx){
  let p=predict(model,tokens);
  if(tokens.some(t=>t.alt)){const q=predict(model,tokens.map(t=>t.alt?{...t,k:'C'}:t)),m=new Map(q.map(x=>[x.label,x.p]));p=p.map(x=>({label:x.label,p:Math.max(x.p,m.get(x.label))}))}
  const k=x=>tokens.some(t=>t.k===x),nbr=k('N')||k('Q'),W=names.some(n=>n.who.some(w=>w.kind==='W')),C=names.some(n=>n.who.some(w=>w.kind==='C')),metre=tokens.some(t=>/^(?:متر|المتر|metre|metres|امتار)$/.test(t.w||''));
  const tell=tokens.some(t=>TELL.test(t.w||'')),undo=tokens.some(t=>UNDO.test(t.w||'')),owes=tokens.some(t=>OWES.test(t.w||''));
  const wipe=wipes(tokens),lives=!wipe.erase&&revives(tokens.map(t=>t.w||'').filter(Boolean).join(' ')),it=tokens.some(t=>(ERASE.test(t.w||'')||REMOVE.test(t.w||''))&&THEM.test(t.w));
  const w=tokens.map(t=>t.w||''),many=w.some(x=>/^(?:ال|لل)?(?:طلبيات|طلبات|كوموندات|كوماندات|بيانات|زباين|زبائن|عمال)$|^(?:commandes|cmds|donnees|clients|employes|base|systeme|نظام|النظام|البرنامج|السيستام)$/.test(x))||/(?:tou[st]?e?s? les|كل شيء|كلش|kolchi)/.test(w.join(' '))||!w.some(x=>/^(?:ال|لل)?(?:طلبيه|طلب|كوموند|كوماند)$|^(?:commande|cmd)$/.test(x));
  const fit=l=>{const i=I[l];let f=l==='delete_all'&&(nbr||!many||it&&ctx?.codes?.length)?.03:1;if(!i)return l==='other'&&(k('N')||W)?.4:f;
    if(k('N')&&!i.code&&!['msg_debt','msg_ready','msg_free'].includes(l))f*=.08;
    if(i.code&&!nbr&&!ctx?.codes?.length)f*=.6;
    if(W&&!C&&i.who!=='W'&&l!=='s_designer'&&l!=='s_release')f*=.12;
    if(C&&!W&&i.who!=='C'&&!i.code)f*=.15;
    if(i.who==='W'&&!W)f*=C?.1:names.length?.5:ctx?.worker?.9:.55;
    if(i.who==='C'&&!C&&l!=='msg_debt'&&l!=='msg_ready')f*=W?.12:ctx?.client?.9:.55;
    if((l==='prices'||l==='m_price')&&k('Q')&&!k('L')&&!k('A')&&!metre)f*=.1;
    if(l==='calc'&&tokens.length<3)f=0;
    if(l==='debts'&&nbr)f*=.15;
    if(l==='s_undeliver'&&!undo||l==='o_unpay'&&!undo&&!owes)f*=.1;
    // « كل شيء », « كل الطلبيات » sans numéro : jamais la commande dont on parlait.
    if(l==='s_delete'&&!nbr&&!it&&/(?:^| )(?:كل|جميع|كافه|toutes?|tous|kol)(?: |$)|kolchi|كلش/.test(w.join(' ')))f*=.03;
    if(l==='s_delete'&&(wipe.erase?false:wipe.cancel||!wipe.remove)||l==='s_cancel'&&wipe.erase&&!wipe.cancel)f*=.03;
    if(lives&&(l==='s_cancel'||l==='s_delivered'||l==='s_undeliver'||l==='s_delete')||wipe.erase&&!owes&&l==='o_unpay'&&!w.some(x=>/^(?:ال)?(?:دفع|خلاص|تسديد|paiement|payement|versement)/.test(x)))f*=.04;
    if(l.startsWith('msg_')&&!tell)f*=.12;
    // « قل لأطلس » sans parler d'argent : on ne devine pas une relance.
    if(l==='msg_debt'&&!owes&&!k('A')&&!w.some(x=>/^(?:[وتي]|با?ش)?(?:ذكر|فكر|خلص|دفع|يدفع|سلك|يسلك)\p{L}*$|^(?:rappel|relanc|pay|regl|doi|fak|fek|khal|khls|ykhal|yekhl)\p{L}*$|^(?:دراهم|الدراهم|فلوس|الفلوس|الباقي|مال|argent|reste)$/u.test(x)))f*=.2;
    if((l==='p_in'||l==='p_out')&&!k('T')&&!tokens.some(t=>CHANGE.test(t.w||'')))f*=.12;
    if(k('T')&&!['p_in','p_out','w_bad','w_gift','wday'].includes(l))f*=.5;
    return f};
  const out=p.map(x=>({label:x.label,p:x.p*fit(x.label)})),sum=out.reduce((a,x)=>a+x.p,0)||1;
  return out.map(x=>({label:x.label,p:x.p/sum})).sort((a,b)=>b.p-a.p);
}
const dot=(a,b)=>{const m=new Map();a.i.forEach((k,j)=>m.set(k,a.v[j]));let s=0;b.i.forEach((k,j)=>{s+=(m.get(k)||0)*b.v[j]});return s};
const FILL=/^(?:و|et|aussi|كذلك|ثاني|برك|ل|لـ|de|du|la|le|les|pour|a|au|l|d|المصمم|العامل|الزبون|client|commande|طلبيه|الطلبيه|رقم|هو|هي|c|est|svp|و?ايضا|puis|meme|chose|نفس|الشيء|الشي)$/;

export function createBrain({model,known,call,people=async()=>({people:[],services:[],machines:[]}),lessons={list:async()=>[],add:async()=>{}},teacher=null,now=()=>new Date()}){
  const words=known instanceof Set?known:new Set(known);
  let dir=null,learned=null,memo=null,rows=[],heards=[],down=null,methods=new Map();
  const load=async()=>{dir??=people().catch(()=>{dir=null;return {people:[],services:[],machines:[]}});learned??=lessons.list().then(l=>l.map(x=>({...x,f:null}))).catch(()=>{learned=null;return []});memo??=teacher?Promise.all([teacher.learned.list(),teacher.learned.methods()]).then(([l,k])=>{rows=l.filter(x=>x.label!==NAME).map(x=>({...x,label:byVerb(tokensOf(x.key),x.label)}));heards=l.filter(x=>x.label===NAME&&x.phrase);methods=new Map(k.map(x=>[String(x.id),x]))}).catch(()=>{memo=null}):Promise.resolve();return [await dir,await learned,await memo]};
  /** Noms déjà appris : « اطلسبرينت » devient « Atlas Print » avant toute lecture. */
  const plainNames=t=>{if(!heards.length)return t;let s=clean(t),hit=false;for(const h of heards)s=s.replace(new RegExp(`(?<![\\p{L}\\p{N}])${h.key.replace(/[^\p{L}\p{N} ]/gu,'')}(?![\\p{L}\\p{N}])`,'gu'),()=>{hit=true;return h.phrase});return hit?s:t};
  const see=(raw0,D)=>{const t=plainNames(raw0),r=read(t,now()),g=byJob(tagNames(r.tokens,D.people,words));return {...r,tokens:g.tokens,names:g.names,raw:raw0,s:clean(t)}};
  /** « سمير المصمم », « سمير اللي يخدم في الضغط » : le métier choisit la personne, puis disparaît de la phrase. */
  function byJob({tokens,names}){
    const drop=new Set(),code=tokens.some(t=>t.k==='N'||t.k==='Q');
    tokens.forEach((t,i)=>{if(t.k!=='W')return;const n=names[t.i],ws=n.who.filter(w=>w.kind==='W'),at=jobNear(tokens,i),job=at?.job||(ws.length>1?jobSaid(tokens):null);if(!job)return;
      const ok=ws.filter(w=>jobOf(w)===job);if(ok.length)names[t.i]={...n,who:ok};else if(ws.length>1)names[t.i]={...n,nojob:job};else return;
      if(at&&!(job==='designer'&&code))for(let k=at.from;k<=at.to;k++)drop.add(k)});
    return {tokens:drop.size?tokens.filter((_,i)=>!drop.has(i)):tokens,names};
  }
  /** Phrase -> intention, avec les leçons du gérant d'abord, puis ce qui a été retenu de Claude. */
  function decide(r,D,less,ctx){
    const f=features(r.tokens);let best=null;
    for(const l of less){l.f??=features(see(l.question,D).tokens);const s=dot(f,l.f);if(s>.84&&(!best||s>best.s))best={s,l}}
    const list=rank(model,r.tokens,r.names,ctx);
    if(best){const own=MEANING[clean(best.l.meaning)];if(own)return {label:own,p:.99,list,lesson:true};const m=see(best.l.meaning,D),top=rank(model,m.tokens,m.names,{codes:[1],worker:'x',client:'x'})[0];if(I[top.label]||top.p>.5)return {label:top.label,p:.99,list,lesson:true}}
    // Phrase déjà redite par Claude : on lit sa version, avec les valeurs d'aujourd'hui.
    const mine=bag(r.tokens),again=mine&&rows.find(x=>x.phrase&&(x.bag??=bag(tokensOf(x.key)))===mine);if(again)return {label:again.label,p:.97,list,known:true,phrase:again.phrase};
    const m=recall(rows.filter(x=>!x.phrase),r.tokens,list,{strict:l=>isAct(l)&&!!OPPOSITE[l]});if(m?.sure&&(I[m.label]||methods.has(methodOf(m.label))||askClaude(m.label)&&!(list[0].p>=.8&&I[list[0].label]&&!beyond(r.s,list[0].label,isAct(list[0].label))&&!spare(r.tokens,list[0].label))))return {label:m.label,p:m.p,list,known:true,row:m.row};if(m?.list)return {label:m.list[0].label,p:m.list[0].p,list:m.list};
    return {label:list[0].label,p:list[0].p,list};
  }
  /** Une question complète : texte -> réponse {reply,segments,suggestions,understood,lang,memory}. */
  async function answer(messages,onEvent=()=>{},{again=false,wrong=''}={}){
    const [D,less]=await load(),last=messages.at(-1),raw=String(last?.content??''),said=messages.filter(m=>m.role==='user').slice(-6).map(m=>m.content).join('\n');
    const mem=[...messages].reverse().find(m=>m.role==='assistant')?.memory||'',ctx=JSON.parse((/^ctx:(.*)$/m.exec(mem)||[])[1]||'{}');
    // Claude lit la phrase entière avec la conversation : il n'est appelé qu'une fois par question.
    let asked=null;const help=(opt={})=>asked??=ask4(raw,D,less,ctx,said,onEvent,messages,opt);
    let outs=[],c=ctx;
    if(again){const q=see(raw,D),d=decide(q,D,less,ctx);forgetLike(Object.assign([...q.tokens],{said:clean(raw)}));const t=await help({wrong:{label:d.label,said:wrong}});if(t){outs=[t];c={...c,...t.ctx}}else{const t=doubt(d,q,q.lang==='fr',ctx);outs=[t];c={...c,...t.ctx}}}
    else{const parts=split(raw,D,less,ctx);for(const p of parts){const o=await one(p,D,less,c,said,onEvent,parts.length>1,help);if(o.taught){outs=[o];c={...ctx,...o.ctx};break}outs.push(o);c={...c,...o.ctx}}}
    onEvent({t:'check'});
    const lang=outs[0].f?'fr':'ar',segments=outs.flatMap(o=>o.segments),suggestions=[...new Set(outs.flatMap(o=>o.suggestions||[]))].slice(0,6);
    return {reply:segments.map(s=>s.type==='text'||s.type==='message'?s.text:s.type==='head'?[s.label,s.value,s.unit].filter(Boolean).join(' '):'').filter(Boolean).join('\n')||(lang==='fr'?'Voici.':'تفضّل.'),segments,suggestions,understood:outs.map(o=>o.understood).filter(Boolean).join(lang==='fr'?' · puis ':' · ثم '),lang,asks:outs.some(o=>o.asks||(o.ctx?.ask&&o.suggestions?.length)),memory:'ctx:'+JSON.stringify(c)+(outs[0].memory?'\n'+outs[0].memory:''),unverified:outs[0].unverified||[]};
  }
  // ---------- Claude : comprendre à notre place, une fois, puis retenir ----------
  const credit=e=>/credit|رصيد|402|503|مُهيَّأ/.test(String(e?.message||e));
  /** Employés avec leur métier, et les clients dont le nom ressemble à un mot de la phrase. */
  function around(raw,D){
    const w=norm(clean(raw)).split(' ').filter(x=>x.length>2),like=n=>Math.max(0,...norm(n).split(' ').filter(x=>x.length>2).map(x=>Math.max(...w.map(y=>near(y,x)),0)));
    return {workers:D.people.filter(p=>p.kind==='W').map(p=>({name:p.name,job:jobName(jobOf(p),true)||String(p.job||'')})).slice(0,40),clients:w.length?D.people.filter(p=>p.kind==='C').map(p=>({n:p.name,s:like(p.name)})).filter(x=>x.s>=.6).sort((a,b)=>b.s-a.s).slice(0,14).map(x=>x.n):[]};
  }
  async function ask4(raw,D,less,ctx,said,onEvent,messages,{wrong=null,open=false,free=false,old=null}={}){
    if(!teacher||(down&&down.until>now().getTime()))return null;down=null;
    const q=see(raw,D),f=q.lang==='fr',past=messages.slice(0,-1).slice(-6).map(m=>({role:m.role,content:String(m.content).slice(0,600)}));let got=null;
    if(!open){try{got=await teacher.understand({question:raw,history:past,wrong:wrong?String(wrong.said||PHRASE[wrong.label]?.({},false)||'').slice(0,200):'',today:todayIn(now()),...around(raw,D)})}catch(e){if(credit(e)){down={until:now().getTime()+6e5,text:String(e?.message||e)};return null}}}
    if(got?.requests?.length===1)got.requests[0].intent=byVerb(q.tokens,got.requests[0].intent);
    // « وهو؟ » ne se retient pas tel quel : on retient la question complète que Claude a reconstituée.
    const whole=open||got?.reusable?q:typeof got?.full==='string'&&got.full.trim().length>5?see(got.full.trim().slice(0,400),D):null;
    const ask=got?.requests||[],good=ask.filter(x=>I[x?.intent]&&typeof x.phrase==='string'&&x.phrase.trim()).slice(0,4);
    if(good.length&&good.length===ask.length&&!(wrong&&good.length===1&&good[0].intent===wrong.label)){
      const outs=[];let c={...ctx,ask:null,guess:null,open:null};
      const finish=(label,s,x)=>({f,ctx:{fr:f,label,ask:null,guess:null,open:null,per:s.days||null,...keep(s),...x.ctx},understood:PHRASE[label]?PHRASE[label](s,f):'',segments:x.segments,suggestions:x.suggestions||[],asks:x.asks});
      for(const x of good){const r={...see(x.phrase,D),taught:true},o=await run(x.intent,r,D,c,said,onEvent,f,finish);outs.push(o);c={...c,...o.ctx}}
      if(good.length===1&&whole&&!ctx.ask){const w=learn(whole,good[0].intent,good[0].phrase,D).catch(()=>{});teacher.after?.(w)}
      return {f,taught:true,ctx:c,understood:outs.map(o=>o.understood).join(f?' · puis ':' · ثم '),segments:outs.flatMap(o=>o.segments),suggestions:[...new Set(outs.flatMap(o=>o.suggestions))],asks:outs.some(o=>o.asks||o.ctx?.ask)};
    }
    try{
      const a=await teacher.ask(messages,onEvent);if(!a?.segments?.length&&!a?.reply)return null;
      if(!wrong&&!free&&whole&&!ctx.ask&&whole.tokens.length>2){const w=study(whole.raw,whole,a,D,open,old).catch(()=>{});teacher.after?.(w)}
      return {f:a.lang==='fr',taught:true,ctx:{fr:a.lang==='fr',label:null,ask:null,guess:null,open:true,...(q.names.length===1&&q.names[0].who.length===1?{[q.names[0].who[0].kind==='W'?'worker':'client']:q.names[0].who[0].name}:{})},understood:a.understood||'',segments:a.segments?.length?a.segments:[text(a.reply)],suggestions:a.suggestions||[],memory:a.memory||'',unverified:a.unverified||[]};
    }catch(e){if(credit(e))down={until:now().getTime()+6e5,text:String(e?.message||e)};return null}
  }
  /** Retient la phrase sans ses noms ni ses nombres, puis demande à Claude, sans faire attendre, d'autres façons de la dire. */
  const store=(label,list,source)=>{const add=list.filter(Boolean).map(x=>typeof x==='string'?{key:x}:x).filter(x=>!rows.some(r=>r.key===x.key&&r.label===label&&(r.phrase||null)===(x.phrase||null))).map(x=>({key:x.key,label,source,phrase:x.phrase||null}));if(!add.length)return Promise.resolve();rows=[...add.map(x=>({...x})),...rows.filter(r=>!add.some(a=>a.key===r.key))];return teacher.learned.add(add)};
  const enough=(q,key)=>q.tokens.some(t=>!t.k)&&key.length>=3;
  /** Valeurs de la phrase dites comme dans une phrase : « ‹N› » -> « md178 ». Null s'il en manque une. */
  function fillIn(key,q){
    const n={},say={N:v=>'md'+v,Q:v=>String(v),A:v=>v+' دج',L:v=>v+' متر',U:v=>v+' دقيقة',P:v=>v+' %',T:v=>String(v)},who=k=>q.names.filter(x=>x.who.length===1&&x.who[0].kind===k).map(x=>x.who[0].name);let ok=true;
    const out=String(key).split(/(‹[A-Z]›)/).map(x=>{const k=/^‹([A-Z])›$/.exec(x)?.[1];if(!k)return x;const j=n[k]=(n[k]??-1)+1,v=k==='W'||k==='C'?who(k)[j]:q.values[k]?.[j];if(v==null||!say[k]&&k!=='W'&&k!=='C'){ok=false;return ''}return say[k]?say[k](v):v}).join('');
    return ok?out:null;
  }
  /** Le même cerveau, sans serveur : ce qu'il lirait ou préparerait pour une phrase. Sert à vérifier avant de retenir. */
  function twin(D){
    const log=[],c=createBrain({model,known:words,now,people:async()=>D,teacher:{learned:{list:async()=>[],methods:async()=>[]},understand:async()=>{throw new Error('essai')}},call:async(name,input)=>{log.push(name+' '+JSON.stringify(Object.entries(input).filter(([k,v])=>v!=null&&!['note','text','person'].includes(k)).sort(([a],[b])=>a<b?-1:1)));throw new Error('essai')}});
    const end=a=>{if(a)log.push('? '+a.label+' '+a.miss);const t=[...new Set(log)].sort().join('\n');log.length=0;return t};
    return {exec:async(label,t)=>end(await c.exec(label,t)),hear:async(t,row)=>{c.only(row?[row]:[]);const r=await c.answer([{role:'user',content:t}]).catch(()=>null);return end(r?JSON.parse((/^ctx:(.*)$/m.exec(r.memory)||[])[1]||'{}').ask:null)}};
  }
  /** Un nom que Claude a reconnu et pas nous : retenu tel que la dictée l'écrit. */
  async function learnName(q,p){
    const mine=new Set(q.names.flatMap(n=>n.who.map(w=>w.name))),miss=[...new Map(p.names.filter(n=>n.who.length===1&&!mine.has(n.who[0].name)).map(n=>[n.who[0].name,n.who[0]])).values()];if(miss.length!==1||q.names.some(n=>n.who.length>1))return false;
    const name=miss[0].name,full=soft(norm(name).replace(/ /g,'')),t=q.tokens,free=i=>t[i]&&!t[i].k&&!/\d/.test(t[i].w)&&(t[i].w.length<4||!words.has(t[i].w));let best=null;
    for(let i=0;i<t.length;i++)for(let n=1,w='';n<4&&free(i+n-1);n++){w+=(w?' ':'')+t[i+n-1].w;const s=alike(soft(norm(w).replace(/ /g,'')),full);if(w.length>3&&(!best||s>best.s))best={w,s}}
    if(!best||best.s<.6)return false;const row={key:best.w,label:NAME,source:'said',phrase:name};heards=[row,...heards.filter(h=>h.key!==row.key)];await teacher.learned.add([row]);return true;
  }
  /** Retient le sens d'une phrase, seulement si notre cerveau, seul, fait ensuite exactement ce que la phrase de Claude a fait. */
  async function learn(q,intent,phrase,D){
    const label=byVerb(q.tokens,intent);if(!I[label]||!enough(q,keyOf(q.tokens)))return;
    const t=twin(D),p=see(phrase,D),want=await t.exec(label,phrase);if(!want)return;
    if(await learnName(q,p))q=see(q.raw,D);
    const key=keyOf(q.tokens),ok=async(s,row)=>!!s&&await t.hear(s,row)===want;
    if(await ok(plainNames(q.raw),{key,label,source:'said'})){
      await store(label,[key],'said');const v=await teacher.variants({intent:label,key,say:PHRASE[label]({worker:'‹W›',client:'‹C›'},false)}),good=[];
      for(const k of usable(model,label,key,v))if(await ok(fillIn(k,q),{key:k,label}))good.push(k);
      return store(label,good,'same');
    }
    // Notre lecture de ses mots donne autre chose : on garde la version de Claude, pour cette phrase-là seulement.
    const tpl=keyOf(p.tokens),x=fillIn(tpl,q);if(x&&await t.exec(label,x)===want)return store(label,[{key,phrase:tpl}],'said');
  }
  function retain(q,label,title='',D=null){
    const key=keyOf(q.tokens);if(!enough(q,key))return;const want=D&&JSON.stringify(slotsOf(q,D));
    const work=(async()=>{await store(label,[key],'said');if(askClaude(label))return;const v=await teacher.variants({intent:'method',key,say:title.replaceAll('{$when}','').trim()});
      await store(label,usable(model,label,key,v).filter(k=>{const t=fillIn(k,q);return t&&JSON.stringify(slotsOf(see(t,D),D))===want}),'same')})().catch(()=>{});teacher.after?.(work);return work;
  }
  /** « ما فهمتنيش » : ce qui a été retenu et qui ressemble à cette phrase était faux. */
  function forgetLike(tokens){const like=similar(rows,tokens).filter(x=>x.s>=.86).map(x=>x.row),ids=new Set(like.map(x=>x.label).filter(methodOf)),bad=[...rows.filter(x=>like.includes(x)||ids.has(x.label)),...heards.filter(h=>` ${tokens.said||''} `.includes(` ${h.key} `))];if(!bad.length)return;heards=heards.filter(h=>!bad.includes(h));for(const l of ids){methods.delete(methodOf(l));Promise.resolve(teacher?.learned.removeMethod(Number(methodOf(l)))).catch(()=>{})}rows=rows.filter(r=>!bad.includes(r));Promise.resolve(teacher?.learned.remove(bad.map(r=>r.key))).catch(()=>{})}

  // ---------- Méthodes : refaire le calcul de Claude avec les chiffres du jour ----------
  /** Valeurs de la phrase, sous le nom que la méthode utilise : $A, $W, $W2, $S, $from… */
  function slotsOf(r,D){
    const o={};for(const k of 'ANLUPQ')(r.values[k]||[]).slice(0,3).forEach((v,i)=>{o[k+(i?i+1:'')]=v});let w=0,c=0;
    for(const n of r.names){const l=n.who;if(l.length!==1)return null;if(l[0].kind==='W')o['W'+(w++?w:'')]=l[0].name;else o['C'+(c++?c:'')]=l[0].name}
    const v=S.servicesIn(r.s,D.services).filter(x=>!x.from).at(-1);if(v){o.S=v.id;o.SN=v.name}if(r.days&&!r.days.now){o.from=r.days.from;o.to=r.days.to;o.when=when(r.days,r.lang==='fr')}return o;
  }
  const NEED=/^(?:[ANLUPWC]\d?|S|from)$/,exactly=(o,u)=>Object.keys(o).filter(k=>NEED.test(k)).every(k=>u.has(k)||k==='S'&&u.has('SN')||k==='from'&&u.has('to'))&&[...u].every(k=>o[k]!=null);
  const same=D=>n=>D.people.some(q=>q.name===n)?'='+n:n;
  async function follow(id,r,D,f,ctx,onEvent,old={}){
    const m=methods.get(id),u=m&&check(m.method),o=slotsOf(r,D);if(!u||!o)return null;const slots={...old,...o};if(!exactly(slots,u))return null;
    const title=m.title.replaceAll('{$when}',slots.when||'').trim();onEvent({t:'understood',text:title});onEvent({t:'read',tools:m.method.reads.map(x=>x.tool)});
    try{const x=await replay(m.method,{slots,today:todayIn(now()),call,lang:f?'fr':'ar',sure:same(D)});if(!covers(x.inputs,slots,todayIn(now())))return null;
      return {f,known:true,ctx:{fr:f,label:null,ask:null,guess:null,open:true,method:id,mslots:slots,...(slots.W?{worker:slots.W}:{}),...(slots.C?{client:slots.C}:{})},understood:title,segments:[x.head,...(x.lines.length?[text(x.lines.map(l=>l.text).join('\n'))]:[]),...(x.table?[x.table]:[])],suggestions:[]};
    }catch{return null}
  }
  /** Après une réponse libre : Claude écrit sa méthode, elle est rejouée ici, et gardée seulement si elle redonne sa réponse. */
  async function study(raw,q,a,D,again,old=null){
    const said=a.segments?.length?a.segments.map(s=>s.type==='head'?[s.label,s.value,s.unit].filter(Boolean).join(' '):s.type==='text'?s.text:s.type==='table'?s.rows.map(r=>r.join(' ')).join('\n'):'').join('\n'):a.reply,slots=slotsOf(q,D);
    if(a.segments?.some(s=>s.type==='action'))return;if(!again)await retain(q,OPEN);if(!slots)return;
    const reads=[...String(a.memory||'').matchAll(/^(\w+) (\{.*?\}) => /gm)].map(m=>{try{return {tool:m[1],input:JSON.parse(m[2])}}catch{return null}});
    if(!reads.length||reads.some(x=>!x)||reads.some(x=>x.tool==='query_db')||new Set(reads.map(x=>x.tool)).size>5)return retain(q,FREE);
    const seen=new Map();for(const x of reads.filter(x=>x.tool!=='calculate'))seen.set(x.tool+JSON.stringify(x.input),x);if(!seen.size)return retain(q,FREE);
    const data=await Promise.all([...seen.values()].slice(0,6).map(async x=>({...x,data:shape((await call(x.tool,x.input,{lang:'ar'})).data)}))),names=D.people.map(p=>p.name).filter(n=>n.length>4);let wrong='';
    for(let t=0;t<2;t++){
      const m=dated(await teacher.method({question:raw,key:keyOf(q.tokens),answer:String(said).slice(0,3000),slots,today:todayIn(now()),reads:data,wrong}),slots.when);if(!m||m.ok===false)return retain(q,FREE);
      const u=check(m,{names});if(!u||!exactly(slots,u)){wrong=!u?'the method is not valid: check the syntax, no written-out amount, date or name':`the method must use exactly these labels: ${Object.keys(slots).filter(k=>NEED.test(k)).map(k=>'$'+k).join(' ')||'none'}`;continue}
      let x;try{x=await replay(m,{slots,today:todayIn(now()),call,sure:same(D)})}catch(e){wrong='replaying it failed: '+e.message;continue}
      if(!covers(x.inputs,slots,todayIn(now()))){wrong='the reads must take $from and $to exactly as they are, so that the same question about another period reads that period';continue}
      const lines=agrees(x,said,slots);if(!lines){wrong=`replayed, its main figure is ${x.main}, which is not in the answer`;continue}
      const kept={ok:true,reads:m.reads,values:m.values,head:m.head,lines,table:m.table||[]},title=String(m.title||raw).slice(0,200),id=String(await teacher.learned.addMethod({title,method:kept}));
      methods.set(id,{id,title,method:kept});if(old)await dropMethod(old);return retain(q,'m'+id,title,D);
    }
    if(again)return retain(q,FREE);
  }

  /** « أكبر أجرة هذا الشهر » : le nom de la période suit la question, il n'est jamais écrit en dur. */
  const dated=(m,w)=>{if(!w||!m?.ok)return m;const x=t=>String(t??'').replaceAll(w,'{$when}');return {...m,title:x(m.title),head:{...m.head,label:x(m.head?.label)},lines:(m.lines||[]).map(x),table:(m.table||[]).map(t=>({...t,title:String(t.title||'').replaceAll(w,'').trim()}))}};
  async function dropMethod(id){const keys=rows.filter(r=>r.label==='m'+id).map(r=>r.key);methods.delete(String(id));rows=rows.filter(r=>r.label!=='m'+id);await teacher.learned.remove(keys);await teacher.learned.removeMethod(Number(id))}

  /** « 178 جاهزة للطباعة ثم خلّص 179 » : deux demandes, si chacune se comprend seule. */
  function split(raw,D,less,ctx){
    const p=raw.split(/\s+(?:ثم|ومن بعد|من بعد|وبعدها|وبعد ذلك|puis|et puis|ensuite|et apres|et après|w men be3d)\s+|[.;؛\n]+(?=\s*\S)|،\s+(?=\S+\s+\S)/i).map(x=>x.trim()).filter(Boolean);
    if(p.length<2||p.length>5)return [raw];
    const all=p.map(x=>decide(see(x,D),D,less,ctx));if(all.some(d=>askClaude(d.label)||methodOf(d.label)))return [raw];return all.every((d,i)=>d.p>=.6&&I[d.label]&&(isAct(d.label)||i>0||isAct(all[1].label)))&&new Set(all.map(d=>d.label)).size>1||all.every(d=>isAct(d.label)&&d.p>=.45)?p:[raw];
  }
  /** Mots que le cerveau n'a jamais vus, même avec une faute de frappe : un nom, ou un sujet qui n'est pas le nôtre. */
  let vocab=null;const heard=new Map();
  const stem=w=>w.replace(/^(?:ال|لل|[لوب](?=ال)|[لوب](?=[\u0600-\u06ff]{4}))/,''),odd=t=>!t.k&&t.w.length>2&&!/\d/.test(t.w)&&!FILL.test(t.w)&&!words.has(t.w)&&!words.has(stem(t.w))&&!words.has(t.w.replace(/(?:لو|لها|له|ها|هم|ه|و)$/,''));
  const unknown=t=>{if(!odd(t))return false;const w=t.w,b=stem(w);if(heard.has(w))return heard.get(w);
    vocab??=[...words].map(norm).filter(x=>x.length>3);const n=norm(b),hit=n.length>3&&vocab.some(x=>Math.abs(x.length-n.length)<3&&near(n,x)>=.76);heard.set(w,!hit);return !hit};
  const strange=r=>{const c=r.tokens.filter(t=>t.k||(!FILL.test(t.w)&&t.w.length>2));return c.length?c.filter(unknown).length/c.length:0};
  /** Phrase sans personne reconnue : un nom inconnu, « lui » (la personne d'avant) ou « tous les employés ». */
  function variant(d,r,D,ctx){
    const top=d.list[0],her=ctx.codes?.length&&I[ctx.label]?.code&&HER.test(r.s)&&!r.names.length&&!r.tokens.some(t=>t.k==='N'||t.k==='Q');
    if(her){const x={...r,tokens:[{k:'N',i:0},...r.tokens],values:{...r.values,N:ctx.codes}},l=rank(model,x.tokens,[],ctx),t=l[0];if(I[t.label]?.code&&t.p>=.45)return {r:x,d:{label:t.label,p:Math.max(t.p,.6),list:l}}}
    const weak=!d.label.startsWith('msg_')&&d.p<.55||jobAlone(r.tokens)&&d.label!=='s_designer'&&d.label!=='s_release'||!I[d.label]||['debts','salaries','present','absent','orders'].includes(d.label);
    // « أسامة » ressemble de loin à une cliente : si la phrase ne va bien qu'à un employé, c'est un employé que la liste ne connaît pas.
    if(r.names.length===1&&r.names[0].sure<.95&&r.names[0].who.every(w=>w.kind==='C')&&!(I[d.label]?.who==='C'&&d.p>=.6)){const raw=r.names[0].raw,names=[{raw,who:[{name:raw,kind:'W'}],sure:0}],tokens=r.tokens.map(t=>t.k==='C'?{...t,k:'W',alt:false}:t),l=rank(model,tokens,names,ctx);if(I[l[0].label]?.who==='W'&&l[0].p>=.7)return {r:{...r,tokens,names},d:{label:l[0].label,p:l[0].p,list:l}}}
    if(!weak||r.names.length||r.tokens.some(t=>t.k==='N'))return null;
    // « حطها 5 متر », « annule-la » : la commande dont on vient de parler.
    const T=[],as=(tokens,name,kind,all)=>T.push({r:{...r,tokens,names:all?[]:[{raw:name,who:[{name,kind}],sure:0}],...(all?{everyone:true}:{})},kind,fake:[{raw:name,who:[{name,kind}],sure:1}]});
    let u=r.tokens.map((t,i)=>unknown(t)?i:-1).filter(i=>i>=0);
    // « à khaled » : un mot jamais appris juste après « à » est un nom, même s'il ressemble à un autre mot. On ne le remplace jamais par la personne d'avant.
    if(!u.length)u=r.tokens.map((t,i)=>odd(t)&&/^(?:a|pour|de|l|ل|لـ|علي|تاع|li|ta3|et|و|العامل|الزبون|client|دخل|خرج|خدم|جا|وصل|راح|بدا|كمل|يسالي|حضر|غاب|entre|sorti|travaille|arrive|dkhel|khrej|khdem|ja)$/.test(r.tokens[i-1]?.w||'')?i:-1).filter(i=>i>=0);
    const al=jobAlone(r.tokens),same=al?D.people.filter(p=>p.kind==='W'&&jobOf(p)===al.job):[];
    if(same.length&&!r.tokens.some(t=>t.k==='Q')){const names=[{raw:r.tokens[al.i].w,who:same,sure:1}];T.push({r:{...r,tokens:r.tokens.map((t,i)=>i===al.i?{k:'W',i:0}:t),names},kind:'W',fake:names})}
    else if(S.staff(r.s)){let k=true;as(r.tokens.flatMap(t=>S.STAFF.test(t.w||'')?(k?(k=false,[{k:'W',i:0}]):[]):t.w&&/^(?:كل|لكل|جميع|لجميع|tous|tout|les|كامل|كاملين|autres?)$/.test(t.w)?[]:[t]),'*','W',true)}
    else if(u.length&&u.length<3&&u.at(-1)-u[0]===u.length-1){const name=own(r,u.map(i=>r.tokens[i].w).join(' ')).replace(/^ل(?=[\u0600-\u06ff]{4})/,'');for(const kind of ['W','C'])as(r.tokens.flatMap((t,i)=>i===u[0]?[{k:kind,i:0}]:u.includes(i)?[]:[t]),name,kind)}
    else if(!u.length&&!r.tokens.some(odd)&&d.p<.55){if(ctx.worker){as([...r.tokens,{k:'W',i:0}],ctx.worker,'W');const v=r.tokens.findIndex(t=>/^(?:خدم|دخل|خرج|جا|يسالي|باقيلو|راح|بدا|كمل|entre|sorti|travaille)$/.test(t.w||''));if(v>=0)as([...r.tokens.slice(0,v+1),{k:'W',i:0},...r.tokens.slice(v+1)],ctx.worker,'W'),T.at(-1).min=.45}if(ctx.client)as([...r.tokens,{k:'C',i:0}],ctx.client,'C')}
    let best=null;for(const x of T){const l=rank(model,x.r.tokens,x.fake,ctx),t=l[0];if(I[t.label]?.who===x.kind&&!t.label.startsWith('msg_')&&t.p>=(t.label===top.label&&x.kind===I[top.label]?.who?.4:x.min||.6)&&(!best||t.p>best.d.p))best={r:x.r,d:{label:t.label,p:Math.max(t.p,.6),list:l}}}
    return best&&(best.d.p>top.p||!I[d.label]||I[d.label].tool)?best:null;
  }
  async function one(raw,D,less,ctx,said,onEvent,part,help=async()=>null){
    let r=see(raw,D);const P=ctx.ask||null,nameOnly=!!r.names.length&&r.tokens.every(t=>t.k||FILL.test(t.w)),f=(nameOnly||P?.options)&&typeof ctx.fr==='boolean'?ctx.fr:r.lang==='fr'||(!/\p{L}{2}/u.test(raw.replace(/\bmd\b/i,''))&&ctx.fr===true);
    const done=(label,s,x)=>({f,ctx:{fr:f,label,ask:null,open:null,method:null,mslots:null,per:/^(?:t_|profit$|w?hours$|thours$|w?hcost$|wsalary$|salaries$)/.test(label)?s.days||null:null,v:isAct(label)?Object.fromEntries(['amount','minutes','time','reason','percent'].filter(k=>s[k]!=null).map(k=>[k,s[k]])):null,...keep(s),...x.ctx},understood:PHRASE[label]?PHRASE[label](s,f):'',segments:x.segments,suggestions:x.suggestions||[]});
    // Le gérant a touché une proposition : on retient ce qu'il voulait dire, puis on l'exécute.
    if(ctx.guess&&ctx.guess.options.includes(raw.trim())){const m=ctx.guess,k=m.options.indexOf(raw.trim()),label=m.labels[k];if(label&&I[label]){const row={question:m.question,meaning:PHRASE[label]({},false)};if(!less.some(l=>l.question===row.question)){less.unshift({...row,f:null});Promise.resolve(lessons.add(row.question,row.meaning)).catch(()=>{})}return run(label,r,D,ctx,said,onEvent,f,done,null,see(m.question,D))}}
    const loose=r.tokens.filter(t=>!t.k&&!FILL.test(t.w)),bareOnly=!loose.length;
    // Après une réponse libre de Claude, une suite courte est pour lui aussi.
    if(ctx.open&&loose.length<3&&!r.names.length&&decide(r,D,less,ctx).p<.9&&!/^(?:تاكيد|اكد\p{L}*|confirm\p{L}*|valid\p{L}*)$/u.test(r.s.trim())){const t=await help();if(t)return t}
    if(/^(?:تاكيد|اكد|اكدها|confirm\p{L}*|valid\p{L}*|ok|okay|نعم|oui|اي|ايه|ih|wah|واه|d accord|واخا|صح|موافق|تمام)$/u.test(r.s.trim()))return talk({label:'yes',p:1,list:[]},r,f,ctx,done,part);
    // « والعكس » : l'opération inverse, sur la même commande ou la même personne.
    if(loose.length<=2&&/(?:^| )(?:و|l )?(?:العكس|عكس|contraire|inverse|l3aks)(?: |$)/.test(r.s)&&OPPOSITE[ctx.label])return run(OPPOSITE[ctx.label],{...r,tokens:[],names:[]},D,ctx,said,onEvent,f,done,ctx.v||null);
    // Réponse à une question posée : le nom, le nombre, l'heure ou le motif qui manquait.
    if(P){let d=decide(r,D,less,ctx);const w=S.noteCode(r.s,false)?null:variant(d,r,D,{...ctx,worker:null,client:null,codes:null});if(w&&isAct(w.d.label))d=w.d;const same=d.label===P.label,free=['reason','what','text','problem'].includes(P.miss);
      const op=P.options&&chosen(raw,r,P.options);if(op)return run(P.label,see(P.q,D),D,ctx,said,onEvent,f,done,{...P.slots,...op});
      // Encore le même prénom : la même question, pas une nouvelle recherche. Un autre nom clair remplace le premier.
      if(P.miss==='choice'&&P.options&&(nameOnly||r.tokens.every(t=>!t.k&&(jobSaid([t])||FILL.test(t.w))))){const w=r.names.length===1&&r.names[0].who.length===1?r.names[0].who[0]:null;
        if(w&&I[P.label]?.who===w.kind)return run(P.label,see(P.q,D),D,ctx,said,onEvent,f,done,{...P.slots,...(w.kind==='W'?{worker:w.name}:{client:w.name})});
        return done(P.label,P.slots||{},{segments:[head('','',L(f,'اختر واحدًا منهم','Choisissez l’un d’eux'))],suggestions:Object.keys(P.options),ctx:{ask:P,guess:null}})}
      if((!same||(!r.names.length&&!r.tokens.some(t=>t.k==='N')))&&(bareOnly||(free&&(same||d.p<.72||!isAct(d.label)))||(P.miss==='who'&&loose.length<=3&&d.p<.6))){const extra=free?{[P.miss]:raw.trim()}:{};return run(P.label,see(P.q+' '+raw,D),D,ctx,said,onEvent,f,done,{...P.slots,...extra,reply:raw})}}
    // « وليد؟ » après un calcul appris : le même calcul, pour lui.
    if(ctx.method&&bareOnly&&(r.names.length||r.tokens.some(t=>'ANL'.includes(t.k||'-')))){const t=await follow(ctx.method,r,D,f,ctx,onEvent,ctx.mslots||{});if(t)return t}
    // « و خالد؟ » : même question pour une autre personne ou une autre commande.
    if(bareOnly&&r.tokens.length&&ctx.label&&I[ctx.label]&&(r.names.length||r.tokens.some(t=>t.k==='N'||t.k==='Q'))&&!isAct(ctx.label)&&(I[ctx.label].who||I[ctx.label].code))return run(ctx.label,r,D,ctx,said,onEvent,f,done);
    if(/(?:نفس الشيء|نفس الشي|كيف كيف|(?:meme|mm) cho?se|pareil|kif kif)/.test(r.s)&&I[ctx.label]&&(S.everyone(r.s)||r.names.length||r.tokens.some(t=>t.k==='N'||t.k==='Q'))){const every=!r.names.length&&S.everyone(r.s);return run(every?I[ctx.label].all||ctx.label:ctx.label,every?{...r,everyone:true}:r,D,ctx,said,onEvent,f,done,ctx.v||null)}
    if(bareOnly&&r.tokens.length===1&&['N','Q'].includes(r.tokens[0].k))return run('order',r,D,ctx,said,onEvent,f,done);
    if(bareOnly&&r.names.length&&!part){const c=r.names[0].who[0].kind==='C';return run(c?'debt':'wday',r,D,ctx,said,onEvent,f,done)}
    // « و خالد؟ » avec un nom absent des listes : on le cherche, et le serveur dit qui lui ressemble.
    if(!r.names.length&&loose.length&&loose.length<3&&loose.every(unknown)&&r.tokens.every(t=>!t.k)&&ctx.label){const l=I[ctx.label]?.who&&!isAct(ctx.label)?ctx.label:['present','absent'].includes(ctx.label)?'wday':null;if(l){const name=loose.map(t=>t.w).join(' ');return run(l,{...r,names:[{raw:name,who:[{name,kind:I[l].who}],sure:0}]},D,ctx,said,onEvent,f,done)}}
    let d=decide(r,D,less,ctx);
    if(d.phrase){const t=fillIn(d.phrase,r);if(t)return run(d.label,{...see(t,D),taught:true},D,ctx,said,onEvent,f,done);d={...d,label:d.list[0].label,p:d.list[0].p,known:false}}
    if(methodOf(d.label)){const old=methodOf(d.label),t=await follow(old,r,D,f,ctx,onEvent)||await help({open:true,old});return t||doubt(d,r,f,ctx)}
    if(askClaude(d.label)){const t=await help({open:true,free:d.label===FREE});return t||doubt(d,r,f,ctx)}
    // « ابعثلها رسالة: … » : ce qui suit les deux points est le texte, jamais une demande.
    if(!d.lesson&&/رسال|مساج|messag|msg|sms/.test(r.s)&&/:\s*\p{L}[\s\S]{2,}$/u.test(raw))d={...d,label:'msg_free',p:1};
    // Une question sur un fait n'est pas un ordre : « 178 خلصها مولاها؟ » demande où elle en est.
    if(!d.lesson&&(/[?؟]\s*$/.test(raw)||/^(?:واش|هل|est ce que|esq|wach|c est que)(?= )/.test(r.s))){if(['o_pay','o_unpay','s_delivered','s_printed','s_press','s_confirm','s_toprint','msg_ready'].includes(d.label)&&!r.tokens.some(t=>t.k==='A'))d={...d,label:'order',p:Math.max(d.p,.6)};else if(ctx.codes?.length&&I[ctx.label]?.code&&!r.names.length&&loose.length<3&&['s_toprint','msg_ready','orders','o_pay','s_delivered','s_printed'].includes(d.label))d={...d,label:'order',p:.8};else if(['p_in','p_out'].includes(d.label))d={...d,label:'wday',p:Math.max(d.p,.6)}}
    if(!d.lesson&&!d.known&&d.label==='orders'&&r.days&&!r.days.now&&!S.statusOf(r.s))d={...d,label:'newo'};
    // Un mot inconnu déjà présent dans la phrase retenue n'est pas un nom.
    const seen0=d.row&&new Set(d.row.key.split(' ')),v=d.lesson||seen0&&!r.tokens.some(t=>!seen0.has(t.w)&&unknown(t))?null:variant(d,r,D,ctx);if(v){r=v.r;d=v.d}
    // « خلصت 1000 » juste après la dette d'un client : c'est un montant, pas un numéro de commande.
    if(d.label==='o_pay'&&['debt','c_pay','corders'].includes(ctx.label)&&ctx.client&&!r.tokens.some(t=>t.k==='N')&&!r.names.length)d={...d,label:'c_pay'};
    if(!v&&!d.lesson&&I[d.label]?.tool&&!I[d.label].who&&!I[d.label].code&&d.label!=='calc'&&!d.known&&strange(r)>=.34)return await help()||doubt(d,r,f,ctx);
    if(!I[d.label]){if(d.label==='other'||d.p<(polite(d.label)?.3:.55)){const t=await help();if(t)return t}return talk(d,r,f,ctx,done,part)}
    // Pas sûr, ou la demande va plus loin que notre réponse toute faite : Claude. S'il est absent, notre réponse reste.
    const low=d.p<.45||(d.p<.6&&d.list[1]&&d.list[1].p>d.p*.62);
    const more=!d.lesson&&!d.known&&(beyond(r.s,d.label,isAct(d.label))||!isAct(d.label)&&spare(r.tokens,d.label));
    if(!d.lesson&&!d.known&&(low||d.p<.55||more)){const t=await help();if(t)return t}
    if(low)return doubt(d,r,f,ctx);
    if(more&&teacher&&!isAct(d.label)){const o=await run(d.label,r,D,ctx,said,onEvent,f,done);o.segments.push(text(L(f,'هذا جواب عام: لم أقدر الآن على تطبيق كل ما طلبته في سؤالك.','Réponse générale : je n’ai pas pu tenir compte de toute la question pour l’instant.')));return o}
    return run(d.label,r,D,ctx,said,onEvent,f,done);
  }
  /** Réponse à « من تقصد؟ » : le bouton, le nom exact, le métier ou le rang. */
  function chosen(raw,r,options){
    const t=raw.trim(),keys=Object.keys(options);if(options[t])return options[t];const s=clean(t),who=k=>options[k].worker||options[k].client||'';
    const same=keys.filter(k=>who(k)&&norm(who(k))===norm(t));if(same.length===1)return options[same[0]];
    const job=jobSaid(r.tokens),of=job?keys.filter(k=>options[k].job===job):[];if(of.length===1)return options[of[0]];
    const n=/^(?:ال)?(?:اول|اولي|لول|1|premier|premiere|le premier|واحد)$/.test(s)?0:/^(?:ال)?(?:ثاني|ثانيه|زاوج|2|deuxieme|le deuxieme|second|زوج)$/.test(s)?1:/^(?:ال)?(?:ثالث|3|troisieme)$/.test(s)?2:-1;return n>=0&&keys[n]?options[keys[n]]:null;
  }
  const keep=s=>({...(s.codes?.length?{codes:s.codes}:{}),...(s.worker?{worker:s.worker}:{}),...(s.client?{client:s.client}:{})});
  function talk(d,r,f,ctx,done,part){
    const more=f?['rapport du jour','qui est entré aujourd’hui','liste des crédits des clients']:['تقرير اليوم','من دخل اليوم','ديون الزبائن'],say=(h,t,s=more)=>done(d.label,{},{segments:[...(h?[head('','',h)]:[]),...(t?[text(t)]:[])],suggestions:s,ctx:{label:ctx.label,ask:null}});
    if(d.p<(polite(d.label)?.3:.45))return doubt(d,r,f,ctx);
    switch(d.label){
      case 'hello':return say(L(f,'أهلًا بك','Bonjour'),L(f,'ماذا تريد أن تعرف أو تفعل؟','Que voulez-vous savoir ou faire ?'));
      case 'thanks':return say(L(f,'في الخدمة','Avec plaisir'),'',[]);
      case 'help':return say(L(f,'أفهم كلامك وحدي','Je comprends tout seul'),L(f,'**أسئلة:** من دخل، ساعة دخول وخروج عامل، الأجور، الديون، أين وصلت طلبية، الصندوق، الأسعار، الإنتاج.\n**عمليات بزر «تأكيد»:** مراحل الطلبية، سعرها وطولها وخدمتها، الدفع والدين، التسبيقات، ساعات العمال، الهدايا والملاحظات، المصاريف، والرسائل إلى الزبائن.','**Questions :** qui est entré, heures d’un employé, salaires, crédits, où en est une commande, caisse, prix, production.\n**Opérations avec le bouton « Confirmer » :** étapes d’une commande, son prix, sa longueur, son service, paiement et crédit, avances, heures, cadeaux et réclamations, dépenses, messages aux clients.'),[...more,L(f,'الطلبية 178 جاهزة للطباعة','met la commande 178 prête à imprimer')]);
      case 'yes':return say('',L(f,'للتنفيذ اضغط زر «تأكيد» على البطاقة. الكلام وحده لا يسجّل شيئًا.','Pour enregistrer, appuyez sur « Confirmer » sur la carte. La parole seule n’enregistre rien.'),[]);
      case 'no':return say('',L(f,'حسنًا، لم يُسجَّل شيء. قل لي ماذا تريد بكلمات أخرى.','D’accord, rien n’a été enregistré. Dites-moi autrement ce que vous voulez.'),[]);
      case 'delete_all':return say(L(f,'لا أمسح كل شيء دفعة واحدة','Je n’efface pas tout d’un coup'),L(f,'أمسح الطلبيات التي تعطيني أرقامها، مثل: امسح الطلبية 178.','J’efface les commandes dont vous me donnez le numéro, par exemple : efface la commande 178.'),[]);
      default:return say(L(f,'هذا خارج عملي','Ce n’est pas dans mon travail'),L(f,'أعرف الورشة فقط: الطلبيات والزبائن والعمال والمال والآلات.','Je ne connais que l’atelier : commandes, clients, employés, argent et machines.'));
    }
  }
  /** Hésitation : trois phrases claires au choix. Le choix devient une leçon. */
  function doubt(d,r,f,ctx){
    if(!r.tokens.length||(strange(r)>=.99&&!r.names.length))return {f,asks:true,understood:'',segments:[head('','',L(f,'لم أفهم هذه الكلمات','Je ne comprends pas ces mots')),...(down?[text(down.text)]:[]),text(L(f,'اكتبها بطريقة أخرى، مثل:','Dites-le autrement, par exemple :'))],suggestions:['overview','present','debts','help'].map(k=>PHRASE[k]({},f)),ctx:{fr:f,ask:null}};
    const s=slotsFor('order',r,ctx),l=d.list.filter(x=>I[x.label]&&PHRASE[x.label]).slice(0,4).map(x=>x.label),options=l.map(k=>PHRASE[k]({...s,worker:called(r,'W')||ctx.worker,client:called(r,'C')||ctx.client,codes:s.codes.length?s.codes:ctx.codes||[]},f));
    return {f,asks:true,understood:'',segments:[head('','',L(f,'لم أفهم جيدًا','Je n’ai pas bien compris')),...(down?[text(down.text)]:[]),text(L(f,'هل تقصد واحدة من هذه؟ اخترها وسأتذكرها في المرة القادمة.','Est-ce l’une de ces phrases ? Choisissez-la, je m’en souviendrai.'))],suggestions:options,ctx:{fr:f,ask:null,guess:{question:r.raw.trim().slice(0,300),options,labels:l}}};
  }
  const called=(r,k)=>{const n=r.names.find(n=>n.who.some(w=>w.kind===k)),l=n?.who.filter(w=>w.kind===k);return n?(l.length===1?l[0].name:n.raw):null};
  function slotsFor(label,r,ctx){const s=S.values(r,I[label]?.need||[]);s.days=r.days;return s}

  async function run(label,r,D,ctx,said,onEvent,f,done,given=null,also=null){
    const i=I[label],s={...slotsFor(label,r,ctx)};if(also){const b=slotsFor(label,also,ctx);for(const k of ['amount','len','time','minutes','percent','copies'])s[k]??=b[k];if(!s.codes.length)s.codes=b.codes;s.days??=b.days;if(!r.names.length)r={...r,names:also.names};r={...r,s:r.s+' '+also.s}}
    if(given){const {reply,...g}=given;Object.assign(s,Object.fromEntries(Object.entries(g).filter(([,v])=>v!=null)))}
    const pickWho=k=>r.names.filter(n=>n.who.some(w=>w.kind===k)).map(n=>{const l=n.who.filter(w=>w.kind===k);return l.length===1?l[0].name:n.raw});
    const workers=s.worker?[s.worker]:pickWho('W'),clients=s.client?[s.client]:pickWho('C');
    const twice=!given?.reply&&r.names.length===1&&i.who&&!s.worker&&!s.client?r.names[0].who.filter(w=>w.kind===i.who):[];
    // « شحال سعر كل الساعات هذو » : « كل » parle des heures, pas de toute l'équipe.
    if(/hcost$/.test(label)&&!given&&!r.names.length&&!r.everyone){const one=['whours','whcost','wday','wsalary'].includes(ctx.label)&&ctx.worker&&!S.staff(r.s)&&!S.has(r.s,'العمال','الخدامين','employes?','ouvriers?');if(one&&label==='hcost')return run('whcost',r,D,ctx,said,onEvent,f,done);if(!one&&label==='whcost'&&(S.staff(r.s)||['thours','hcost','salaries'].includes(ctx.label)||!ctx.worker))return run('hcost',r,D,ctx,said,onEvent,f,done)}
    const all=label==='whcost'?S.staff(r.s):S.everyone(r.s),staff=i.act&&i.who==='W'&&!workers.length&&(r.everyone||S.staff(r.s));
    if(i.who&&all&&!(i.who==='W'?workers:clients).length&&i.all)return run(i.all,r,D,ctx,said,onEvent,f,done);
    let list=staff?D.people.filter(p=>p.kind==='W').map(p=>p.name).slice(0,20):i.who==='W'?workers:i.who==='C'?clients:[];s.staff=staff;if(label==='msg_length'&&!list.length&&!s.codes.length)list=clients;
    // Un nom inconnu est transmis tel qu'il a été dit : le serveur répond « je ne trouve pas » avec les plus proches.
    if(i.who&&!list.length){const lost=r.tokens.filter(t=>!t.k&&t.w.length>2&&!words.has(t.w)&&!words.has(t.w.replace(/^(?:ال|لل|[لوب])/,''))).map(t=>t.w).slice(0,2);if(lost.length&&!['msg_free','msg_ready','msg_debt'].includes(label))list=[own(r,lost.join(' '))];else if(i.who==='W'&&ctx.worker)list=[ctx.worker];else if(i.who==='C'&&ctx.client)list=[ctx.client]}
    // Déjà choisi dans cette conversation : on ne redemande pas.
    if(twice.length>1){const last=twice.find(w=>w.name===(i.who==='W'?ctx.worker:ctx.client));if(last)list=[last.name];else if(new Set(twice.map(w=>w.name)).size===twice.length){const o={},no=r.names[0].nojob;for(const w of twice.slice(0,8)){const j=i.who==='W'?jobOf(w):null;o[j?`${w.name} · ${jobName(j,f)}`:w.name]=i.who==='W'?{worker:w.name,job:j}:{client:w.name}}return done(label,s,{segments:[head('','',no?L(f,`لا يوجد «${own(r,r.names[0].raw)}» في ${jobPlace(no,false)}. من تقصد؟`,`Pas de « ${own(r,r.names[0].raw)} » ${jobPlace(no,true)}. Lequel ?`):L(f,`أي «${own(r,r.names[0].raw).replace(/^لل|^ال/,'')}» تقصد؟`,`Quel « ${own(r,r.names[0].raw)} » ?`))],suggestions:Object.keys(o),ctx:{ask:{label,miss:'choice',q:r.raw,slots:keepSlots({...s,worker:null,client:null}),options:o},guess:null}})}}
    if(i.who==='W')s.worker=staff?L(f,'كل العمال','tous les employés'):list[0];if(i.who==='C')s.client=list[0];
    if(i.code&&!s.codes.length&&ctx.codes?.length&&!(label==='msg_length'&&clients.length))s.codes=ctx.codes;
    // « بدل السعر 5000 » en parlant de la 178 : un seul nombre, bien trop grand ou trop petit pour un numéro de commande, est la nouvelle valeur.
    const val=(i.need||[]).find(k=>['amount','len','copies'].includes(k)),top=Math.max(0,...(ctx.codes||[]));
    if(i.code&&val&&s[val]==null&&s.codes.length===1&&top&&I[ctx.label]?.code&&!r.tokens.some(t=>t.k==='N')&&!ctx.codes.includes(s.codes[0])&&(s.codes[0]>top*3||s.codes[0]<top/8)){s[val]=s.codes[0];s.codes=ctx.codes;s.absolute=!S.up(r.s)&&!S.down(r.s)}
    const ask=(miss,q,suggestions=[],options=null)=>done(label,s,{segments:[head('','',q)],suggestions,ctx:{ask:{label,miss,q:r.raw+(given?.reply?' '+given.reply:''),slots:keepSlots(s),options},guess:null}});
    if(i.code&&!s.codes.length&&!(label==='msg_length'&&clients.length))return ask('code',L(f,'أي طلبية؟ أعطني رقمها.','Quelle commande ? Donnez-moi son numéro.'));
    if(i.who&&!list.length&&!(label.startsWith('msg_')))return ask('who',i.who==='W'?L(f,'أي عامل؟','Quel employé ?'):L(f,'أي زبون؟','Quel client ?'),i.who==='W'?D.people.filter(p=>p.kind==='W').slice(0,6).map(p=>p.name):[]);
    if(['o_price','c_price','w_rate','m_price'].includes(label))s.sign=s.absolute?0:S.down(r.s)?-1:S.up(r.s)&&!S.has(r.s,'سعر خاص','prix special')?1:s.percent?-1:0;
    if(label==='orders')s.status=S.statusOf(r.s);
    // « et la perte ? », « et qui oublie de pointer ? » : même période que la question d'avant.
    if(!s.days&&ctx.per&&(label==='profit'&&ctx.label==='profit'||label.startsWith('t_')&&ctx.label?.startsWith('t_')||/hcost$/.test(label)&&HOURS.test(ctx.label||'')))s.days=ctx.per;
    if(label==='profit')s.aspect=S.has(r.s,'خساره','الخساره','خسارتي','خساير','خسرنا','خسرت','خاسر\\p{L}*','pertes?','perdu\\p{L}*','khsara','khserna')?'loss':'gain';
    if(label==='w_bad')s.minutes??=60;
    if(label==='w_gift'&&!s.minutes){const o=f?{'1 heure':{minutes:60},'2 heures':{minutes:120},'30 minutes':{minutes:30}}:{'ساعة':{minutes:60},'ساعتين':{minutes:120},'نص ساعة':{minutes:30}};return ask('minutes',L(f,`كم ساعة مكافأة لـ ${s.worker}؟`,`Combien d’heures offertes à ${s.worker} ?`),Object.keys(o),o)}
    if(label==='goal'){s.centimes=!!r.values.centimes;s.per=given?.per||S.perOf(r.s);const v=given?.service?null:S.servicesIn(r.s,D.services).filter(x=>!x.from).at(-1);if(v){s.service=v.id;s.serviceName=v.name}if(!s.amount)return ask('amount',L(f,'كم تريد أن تربح في الشهر؟','Combien voulez-vous gagner par mois ?'),f?['10 millions','100 millions']:['10 ملايين','100 مليون'])}
    if(label.startsWith('t_'))s.rev=S.has(r.s,'اسرع','الاسرع','يزرب','بالزربه','الاقل','اقل','rapide\\p{L}*','vite','moins');
    onEvent({t:'understood',text:PHRASE[label]?PHRASE[label](s,f):''});
    onEvent({t:'read',tools:[i.tool||'propose_action']});
    const o=i.tool?await lookup(label,i,s,r,D,f,done,list,ask):await prepare(label,i,s,r,D,ctx,said,f,done,list,ask,given);
    // Ce qui n'a pas été trouvé ne devient jamais « lui » ou « elle » dans la phrase suivante.
    if(s.lost)Object.assign(o.ctx,{worker:ctx.worker??null,client:ctx.client??null,codes:ctx.codes??[]});
    return o;
  }
  const keepSlots=s=>Object.fromEntries(['codes','amount','len','time','minutes','percent','copies','per','worker','client','service','serviceName','machine','file','reason','what','text','problem','person'].filter(k=>s[k]!=null&&!(Array.isArray(s[k])&&!s[k].length)).map(k=>[k,s[k]]));
  const failed=(e,label,s,f,done)=>done(label,s,{segments:[head('','',L(f,'لم أستطع القراءة الآن','Lecture impossible pour l’instant')),text(why(e,f))]});

  async function lookup(label,i,s,r,D,f,done,list,ask){
    const t=todayIn(now()),p=s.days,month={from:t.slice(0,8)+'01',to:t},span=p?{from:p.from,to:p.to}:month,has=(...x)=>S.has(r.s,...x);
    let input={};
    if(i.tool==='get_attendance')input={day:p?p.to:t,...(i.who?{worker_name:list[0]}:{})};
    else if(i.tool==='get_payroll')input={...span,...(i.who?{worker_name:list[0]}:{})};
    else if(i.tool==='get_client_debts')input=i.who?{client_name:list[0]}:{};
    else if(label==='order')input={codes:s.codes};
    else if(label==='orders')input={status:s.status||S.OPEN}
    else if(label==='late')input={only_late:true};
    else if(label==='unpaid')input={only_unpaid:true};
    else if(label==='goal')input={from:new Date(Date.parse(t)-29*864e5).toISOString().slice(0,10),to:t};
    else if(i.tool==='get_team')input=span;
    else if(label==='newo'){s.days=p||period('اليوم',now());input={from:s.days.from,to:s.days.to}}
    else if(label==='corders'){s.status=S.statusOf(r.s);input={client_name:list[0],...(p&&!p.now?span:{}),...(s.status?{status:s.status}:{})}}
    else if(label==='moves')input=span;else if(label==='profit')input=span;
    else if(label==='best')input={...span,group_by:has('خدمه','الخدمه','خدمات','الخدمات','service','services')?'service':'client'};
    else if(label==='prices'){const v=S.servicesIn(r.s,D.services).at(-1);input={...(s.len?{meters:s.len}:{}),...(v?{service_name:v.name}:{})}}
    else if(label==='production'){const w=p||period('اليوم',now());s.days=w;const n=Math.round((Date.parse(w.to)-Date.parse(w.from))/864e5)+1,sh=(d,k)=>new Date(Date.parse(d)+k*864e5).toISOString().slice(0,10);input={from_a:sh(w.from,-n),to_a:sh(w.from,-1),from_b:w.from,to_b:w.to}}
    else if(label==='calc'){s.expression=expression(r);if(!s.expression)return done(label,s,{segments:[head('','',L(f,'أعطني الحساب بالأرقام، مثل 25 في 1400','Donnez-moi le calcul en chiffres, par exemple 25 fois 1400'))]});input={expression:s.expression}}
    if(label==='wday')s.aspect=has('خرج\\p{L}*','خروج','الخروج','راح','مشي','كمل','غادر','sort\\p{L}*','parti\\p{L}*','khrej','khraj','depart','ra7')&&!has('دخ\\p{L}*','entr\\p{L}*','dkh\\p{L}*')?'out':'in';
    if(label==='moves')s.aspect=has('دخل\\p{L}*','المداخيل','قبض\\p{L}*','recettes?','encaisse\\p{L}*')&&!has('خرج\\p{L}*','مصا?ر\\p{L}*','المصاريف','sorties?','depens\\p{L}*')?'in':'out';
    if(label==='order')s.aspect=has('سعر\\p{L}*','سومه','ثمن','بشحال','prix','coute','montant','c est combien')?'price':has('طول\\p{L}*','متر','متراج\\p{L}*','metrage','mettrage','metres?','longueur')?'length':'status';
    // Heures d'une journée : lues dans le pointage, où une séance en cours compte jusqu'à maintenant. La paie, elle, attend la sortie.
    const day=['whours','thours'].includes(label)&&p&&p.from===p.to,tool=day||label==='t_best'?day?'get_attendance':'get_payroll':i.tool;if(day)input={day:p.to,...(i.who?{worker_name:list[0]}:{})};
    const now_=span.to>=t&&!day&&['whours','thours','wsalary','salaries','t_best','profit','goal','whcost','hcost'].includes(label),lang=f?'fr':'ar',yes=x=>x?.data||null;
    const people=i.who?(list.length>1?list.slice(0,4):[list[0]]):[null],segs=[],sure=n=>D.people.some(q=>q.name===n)?'='+n:n;let sugg=[],first=null;
    for(const n of people){
      let g,live=null,team=null;const x=n?{...input,...(i.who==='W'?{worker_name:sure(n)}:{client_name:sure(n)})}:input;
      try{[g,live,team]=await Promise.all([call(tool,x,{lang}),now_?call('get_attendance',{day:t,...(x.worker_name?{worker_name:x.worker_name}:{})},{lang}).catch(()=>null):null,label==='t_best'?call('get_team',span,{lang}).catch(()=>null):label==='goal'&&s.service?call('get_margins',{...input,group_by:'service'},{lang}):null])}catch(e){return failed(e?.message||e,label,s,f,done)}
      if(g.error||!g.data)return failed(g.error,label,s,f,done);
      const w=i.who?whoIs(g.data,f,x=>PHRASE[label](i.who==='W'?{worker:x}:{client:x},f)):null;
      if(w){if(!g.data.name_match.found.length)s.lost=true;segs.push(...w.segments);sugg.push(...w.suggestions);continue}
      if(yes(live)){g.data.live=live.data;if(g.data.warnings)g.data.warnings=steady(g.data.warnings,live.data)}if(yes(team))g.data[label==='goal'?'services':'team']=team.data;
      if(tool==='get_attendance'&&i.who&&g.data.people?.[0]?.sessions?.[0]?.in==='00:00')g.data.prev=yes(await call('get_attendance',{day:new Date(Date.parse(g.data.day)-864e5).toISOString().slice(0,10),worker_name:sure(g.data.people[0].name)},{lang}).catch(()=>null))?.people?.[0]||null;
      if(i.tool==='get_team'&&g.data.workers){const on=new Set(D.people.filter(y=>y.kind==='W').map(y=>y.name));if(on.size)g.data.workers=g.data.workers.filter(y=>on.has(y.name))}
      const a=day&&i.who?dayHours(g.data,g.list||[],s,f):label==='t_best'?bestWorker(g.data,s,f):label.startsWith('t_')?rankTeam(label,g.data,s,f):(T[label]||A[label])(g.data,g.list||[],s,f);segs.push(...a.segments);sugg.push(...(a.suggestions||[]));first??=g.data;
    }
    if(label==='order'&&first&&!first.orders.length)s.lost=true;
    if(first?.one_client)s.client=first.one_client;if(label==='order'&&first?.orders?.length===1)s.client=first.orders[0].client;
    if(i.who==='W'&&first){const n=(first.people||first.workers)?.[0]?.name;if(n)s.worker=n}
    return done(label,s,{segments:segs,suggestions:sugg,ctx:{ask:null,guess:null}});
  }
  function expression(r){
    const op=w=>/^(?:في|fois|ضرب|x|×)$/.test(w)?'*':/^(?:زائد|زايد|plus|و|et)$/.test(w)?'+':/^(?:ناقص|moins)$/.test(w)?'-':/^(?:علي|تقسيم|divise|sur)$/.test(w)?'/':null;
    const s=clean(r.raw).replace(/×/g,'*').replace(/÷/g,'/');const m=/\d[\d\s.,()*+/x-]*[*+/x-][\d\s.,()*+/x-]*\d/.exec(s);if(m)return m[0].replace(/(\d)[ ](?=\d{3})/g,'$1').replace(/,/g,'.').replace(/x/g,'*').replace(/\s/g,'');
    const out=[];for(const t of r.tokens){if(t.k&&'QALNU'.includes(t.k))out.push(r.values[t.k][t.i]);else if(!t.k&&out.length&&typeof out.at(-1)==='number'){const o=op(t.w);if(o)out.push(o)}}
    while(out.length&&typeof out.at(-1)!=='number')out.pop();return out.length>=3&&out.every((x,k)=>k%2?typeof x==='string':typeof x==='number')?out.join(''):null;
  }

  // ---------- Opérations à confirmer ----------
  const MSG={
    debt:['السلام عليكم {name}، نذكّركم بأن الباقي عليكم هو {amount} دج. شكرًا لثقتكم. debieb Graphic','Bonjour {name}, nous vous rappelons qu’il reste {amount} DA à régler. Merci de votre confiance. debieb Graphic'],
    length:['السلام عليكم {name}، تم تعديل متراج طلبيتكم {order}: الطول الآن {meters} متر والسعر {price} دج. debieb Graphic','Bonjour {name}, le métrage de votre commande {order} a été modifié : {meters} m, pour un prix de {price} DA. debieb Graphic'],
    from:['السلام عليكم {name}، غيّرنا متراج طلبيتكم {order} من {a} متر إلى {b} متر، والسعر الجديد {price} دج. debieb Graphic','Bonjour {name}, le métrage de votre commande {order} est passé de {a} m à {b} m, le nouveau prix est de {price} DA. debieb Graphic'],
    ready:['السلام عليكم {name}، طلبيتكم {order} جاهزة ويمكنكم استلامها من الورشة. debieb Graphic','Bonjour {name}, votre commande {order} est prête, vous pouvez la récupérer à l’atelier. debieb Graphic'],
    readyAll:['السلام عليكم {name}، طلبيتكم رقم {orders} جاهزة ويمكنكم استلامها من الورشة. debieb Graphic','Bonjour {name}, votre commande n° {orders} est prête, vous pouvez la récupérer à l’atelier. debieb Graphic'],
    readyOne:['السلام عليكم {name}، طلبيتكم جاهزة ويمكنكم استلامها من الورشة. debieb Graphic','Bonjour {name}, votre commande est prête, vous pouvez la récupérer à l’atelier. debieb Graphic'],
  };
  async function prepare(label,i,s,r,D,ctx,said,f,done,list,ask,given){
    let send;const one={kind:i.act},code=s.codes[0],has=(...x)=>S.has(r.s,...x);let input=null;const g=f?1:0;
    if(s.person)one.person=s.person;
    // Nom choisi dans nos listes : son numéro évite que le serveur retrouve aussi son homonyme.
    const whoId=n=>{const l=D.people.filter(p=>p.kind===i.who&&p.name===n&&p.id);return !s.person&&l.length===1?{person:String(l[0].id).slice(0,8)}:{}};
    send=x=>call('propose_action',x,{said:said+(r.taught?'':'\n'+r.raw)+'\n'+(given?.reply||''),known:x.text?[x.text]:[],lang:f?'fr':'ar'});
    if(i.step){
      input={...one,step:i.step,order_codes:s.codes};
      if(i.step==='designer'||i.step==='release'){const w=r.names.find(n=>n.who.some(x=>x.kind==='W'));if(i.step==='designer'&&(s.worker||w))input.name=s.asked=s.worker||(w.who.length===1?w.who[0].name:w.raw)}
      if(i.step==='cancel'){const byClient=has('الزبون','الكليون','زبون','client','مولاها');let why0=s.reason||(byClient?L(f,'الزبون ألغى الطلبية','le client a annulé'):has('مكرر\\p{L}*','double')?L(f,'طلبية مكررة','commande en double'):has('غلط','خطا','بالخطا','erreur')?L(f,'سُجلت بالخطأ','enregistrée par erreur'):null);if(!why0)return ask('reason',L(f,`لماذا تلغي الطلبية ${s.codes.join(' و')}؟ يصل السبب إلى الزبون.`,`Pourquoi annuler la commande ${s.codes.join(' et ')} ? Le client reçoit la raison.`),f?['le client a annulé','commande en double','le fichier n’est pas bon']:['الزبون ألغى الطلبية','طلبية مكررة','الملف غير صالح']);Object.assign(input,{note:why0,by:byClient||/الزبون|client/.test(clean(why0))?'client':'workshop'})}
      if(i.step==='on_credit'&&s.amount)input.amount_da=s.amount;
      if(i.step==='start_print'||i.step==='queue'){const m=s.machine||machine(r,D);if(m)input.machine=m}
      if(i.step==='queue')input.priority=has('عادي\\p{L}*','normale?')?0:has('مهم\\p{L}*','importante?')?1:has('عاجل\\p{L}*','مستعجل\\p{L}*','ضروري\\p{L}*','بالزربه','زرب\\p{L}*','urgen\\p{L}*','اولي','الاولي','الاول','priorit\\p{L}*','premier','tete','قدم\\p{L}*','mzerba','اليوم')||!input.machine?2:0;
    }
    else if(label==='o_pay')input={...one,order_code:code,...(s.amount?{amount_da:s.amount}:{full_debt:true}),method:S.transfer(r.s)?'transfer':'cash'};
    else if(label==='o_price'||label==='w_rate'||label==='m_price'||label==='c_price'){
      input={...one,...(label==='o_price'?{order_code:code}:label==='m_price'?{}:{name:list[0]})};
      if(label==='m_price'||label==='c_price'){const v=S.servicesIn(r.s,D.services).at(-1);if(v)input.service=v.id}
      if(label==='c_price'&&!s.amount&&has('نحي','احذف','الغي','الغ','supprim\\p{L}*','annul\\p{L}*','retire\\p{L}*'))input.remove=true;
      else if(s.percent)input.percent=s.sign*s.percent;
      else if(s.amount){if(s.sign)input.delta_da=s.sign*s.amount;else input.amount_da=s.amount}
      else return ask('amount',label==='w_rate'?L(f,`كم أجرة الساعة الجديدة لـ ${s.worker}؟`,`Quel est le nouveau taux horaire de ${s.worker} ?`):label==='c_price'?L(f,`كم سعر المتر الخاص لـ ${s.client}؟`,`Quel prix du mètre pour ${s.client} ?`):label==='m_price'?L(f,'كم سعر المتر الجديد؟','Quel est le nouveau prix du mètre ?'):L(f,`كم السعر الجديد للطلبية ${code}؟`,`Quel est le nouveau prix de la commande ${code} ?`));
    }
    else if(label==='o_length'){if(!s.len)return ask('len',L(f,`كم متر للطلبية ${code}؟`,`Combien de mètres pour la commande ${code} ?`));
      if((S.up(r.s)||S.down(r.s))&&!r.tokens.some((t,k)=>t.k==='L'&&/^(?:الي|ل|a|au|يولي|ولات)$/.test(r.tokens[k-1]?.w||'')))return ask('len',L(f,`أعطني الطول الجديد كاملًا للطلبية ${code}، مثل 4 متر.`,`Donnez-moi la nouvelle longueur complète de la commande ${code}, par exemple 4 m.`));
      input={...one,order_code:code,length_m:s.len}}
    else if(label==='o_copies'){if(!s.copies)return ask('copies',L(f,`كم نسخة للطلبية ${code}؟`,`Combien de copies pour la commande ${code} ?`));input={...one,order_code:code,copies:s.copies,...(s.file?{file:s.file}:{})}}
    else if(label==='o_service'){
      let v=s.service?{id:s.service,name:s.serviceName}:null;
      if(!v){const l=S.servicesIn(r.s,D.services),u=[...new Map(l.map(x=>[x.id,x])).values()];
        if(u.length>1){ // « DTF … il a envoyé UV DTF » : le bon service est celui que la commande n'a pas encore.
          const q=await call('get_orders',{codes:[code]},{}).catch(()=>null),cur=q?.data?.orders?.[0]?.service,rest=u.filter(x=>x.name!==cur);v=rest.length===1?rest[0]:rest.filter(x=>!l.some(y=>y.id===x.id&&y.from)).at(-1)||rest.at(-1)}
        else v=u[0]}
      if(!v){const o={};for(const x of D.services.filter(x=>x.active!==false))o[x.name]={service:x.id,serviceName:x.name};return ask('service',L(f,`إلى أي خدمة تنقل الطلبية ${code}؟`,`Vers quel service passer la commande ${code} ?`),Object.keys(o),o)}
      s.serviceName=v.name;input={...one,order_code:code,service:v.id};
    }
    else if(label==='c_pay')input={...one,name:list[0],...(s.amount?{amount_da:s.amount}:{full_debt:true}),method:S.transfer(r.s)?'transfer':'cash'};
    else if(label==='w_adv'){if(!s.amount)return ask('amount',L(f,`كم التسبيق لـ ${s.worker}؟`,`Combien pour l’avance de ${s.worker} ?`));input={...one,name:list[0],amount_da:s.amount,method:S.transfer(r.s)?'transfer':'cash',...(S.places(r.s).from?{source:S.places(r.s).from}:{})}}
    else if(label==='w_advx')input={...one,name:list[0],...(s.amount?{amount_da:s.amount}:{}),...(has('اخر','الاخير','derniere?')?{last:true}:{})};
    else if(label==='w_gift')input={...one,name:list[0],note_kind:'reward',minutes:s.minutes||60,code:S.noteCode(r.s,true)||undefined,note:reasonIn(r.raw)};
    else if(label==='w_bad'){const c=S.noteCode(clean(s.reason||r.s),false);
      if(!c&&!s.reason)return ask('reason',L(f,`ما السبب؟ الملاحظة على ${s.worker}.`,`Pour quelle raison ? Réclamation pour ${s.worker}.`),f?['trop de pauses pendant le travail','sorti sans permission','négligence','manque de respect']:['كثرة التوقف أثناء العمل','خرج بلا إذن','التقصير في العمل','عدم الاحترام']);
      input={...one,name:list[0],note_kind:'penalty',minutes:s.minutes||60,code:c||'p04',note:reasonIn(r.raw)||(s.reason&&!c?s.reason:undefined)}}
    else if(label==='p_in'||label==='p_out'){const out=label==='p_out',h=typeof s.time==='string'?s.time:S.hour(s.time,out);s.time=h;if(!h)return ask('time',out?L(f,`على أي ساعة خرج ${s.worker}؟`,`À quelle heure est sorti ${s.worker} ?`):L(f,`على أي ساعة دخل ${s.worker}؟`,`À quelle heure est entré ${s.worker} ?`));input={...one,name:list[0],which:out?'out':'in',time:h,day:(s.days||ctx.days)?.to||todayIn(now())}}
    else if(label==='w_pay')input={...one,name:list[0],...(s.amount?{amount_da:s.amount}:{}),...(s.days&&s.days.from!==s.days.to?{from:s.days.from,...(s.days.to<todayIn(now())?{to:s.days.to}:{})}:{}),method:S.transfer(r.s)?'transfer':'cash'};
    else if(label==='exp'){if(!s.amount)return ask('amount',L(f,'كم المبلغ بالدينار؟','Quel montant en dinars ?'));const what=s.what||own(r,S.subject(r.tokens));if(what.length<2)return ask('what',L(f,`على ماذا صُرف ${num(s.amount)} دج؟`,`Pour quoi, ces ${num(s.amount)} DA ?`),f?['électricité','repas','transport','papier']:['كهرباء','غداء','تنقل','ورق']);input={...one,amount_da:s.amount,note:what,category:S.category(clean(what)),...(S.places(r.s).from?{source:S.places(r.s).from}:{})}}
    else if(label==='expx'){const what=S.subject(r.tokens,/^(?:الغي|الغ|نحي\p{L}*|احذف|امسح|شطب|supprim\p{L}*|annul\p{L}*|enlev\p{L}*|retir\p{L}*|المصروف|مصروف|المصاريف|depense|la|une?|l|d|de|du|des|تاع|من|بالخطا|غلط|خطا|سجلتو|erreur|par|est|c|غلطت|في|je|me|suis|trompe|sur|يعني|achat|le)$/u);input={...one,...(s.amount?{amount_da:s.amount}:{}),...(what.length>2?{name:what.replace(/(^| )ال(?=[\u0600-\u06ff]{3})/g,'$1')}:{})}}
    else if(label==='cash_move'){if(!s.amount)return ask('amount',L(f,'كم المبلغ بالدينار؟','Quel montant en dinars ?'));const p=S.places(r.s);if(!p.from&&!p.to)return ask('text',L(f,'من أين وإلى أين؟ الصندوق، الخزنة 1، الخزنة 2.','D’où vers où ? Caisse, coffre 1, coffre 2.'),f?['de la caisse au coffre 1','du coffre 1 à la caisse']:['من الصندوق إلى الخزنة 1','من الخزنة 1 إلى الصندوق']);input={...one,amount_da:s.amount,source:p.from??undefined,destination:p.to??undefined}}
    else if(label==='issue'){const t=s.problem||own(r,S.subject(r.tokens,/^(?:سجل|دير|زيد|مشكله|مشكل|enregistr\p{L}*|signal\p{L}*|ajout\p{L}*|note|declar\p{L}*|un|une|probleme|defaut|sur|dans|في|علي|ل|الطلبيه|طلبيه|la|commande|pour|f|mochkil|فيها|a|est|de|cmd)$/u));if(t.length<3)return ask('problem',L(f,`ما هي المشكلة في الطلبية ${code}؟`,`Quel est le problème de la commande ${code} ?`),f?['mal imprimée','couleurs fausses','il manque un fichier']:['الطباعة ليست جيدة','الألوان غالطة','ينقص ملف']);input={...one,order_code:code,note:t}}
    else if(label.startsWith('msg_')){
      const all=S.everyone(r.s)||has('الزبائن','clients','الناس','اصحاب','aux','لي عليهم'),k=label.slice(4);
      input={...one,to:'one'};
      if(k==='debt'){input.text=MSG.debt[g];if(code)input.order_code=code;else if(list.length)input.name=list[0];else if(all)input.to='all_debtors';else return ask('who',L(f,'لمن أرسل التذكير بالدين؟','À qui envoyer le rappel ?'),f?['à tous les clients qui ont un crédit']:['لكل الزبائن لي عليهم دين'],{[f?'à tous les clients qui ont un crédit':'لكل الزبائن لي عليهم دين']:{text:'all'}});if(s.text==='all')input.to='all_debtors'}
      else if(k==='length'){const Lx=r.values.L||[],[a,b]=Lx.length>1?Lx.slice(-2):[null,Lx[0]??null];
        if(!code&&list.length){const z=await meterOrder(list[0],a,b,s,f,ask,send,label);if(z.done)return done(label,s,z.done);if(z.ask)return z.ask;Object.assign(input,{order_code:z.code,text:a!=null?MSG.from[g].replace('{a}',num(a)).replace('{b}',num(b)):MSG.length[g]});s.codes=[z.code]}
        else if(a!=null&&code)Object.assign(input,{order_code:code,text:MSG.from[g].replace('{a}',num(a)).replace('{b}',num(b))});
        else if(!code)return ask('code',L(f,'أي طلبية؟ أعطني رقمها وأكتب المتراج والسعر وحدي.','Quelle commande ? Je mets le métrage et le prix moi-même.'));else Object.assign(input,{order_code:code,text:MSG.length[g]})}
      else if(k==='ready'){if(code)Object.assign(input,{order_code:code,text:MSG.ready[g]});else if(list.length&&!all)Object.assign(input,{name:list[0],text:MSG.readyOne[g]});else Object.assign(input,{to:'ready_pickup',text:MSG.readyAll[g]})}
      else{if(code)input.order_code=code;else if(list.length)input.name=list[0];else return ask('who',L(f,'لمن أرسل الرسالة؟','À qui envoyer le message ?'));
        const body=s.text||messageBody(r.raw);if(!body)return ask('text',L(f,`ماذا أكتب لـ ${s.client||'الزبون'}؟`,`Que dois-je écrire à ${s.client||'ce client'} ?`));input.text=(f?'Bonjour {name}, ':'السلام عليكم {name}، ')+body.replace(/[{}]/g,'')+(/debieb/i.test(body)?'':'. debieb Graphic')}
    }
    const targets=i.who&&list.length>1&&!label.startsWith('msg_')?s.staff?list:list.slice(0,4):[null],segs=[],sugg=[];let out=null;
    const got=await Promise.all(targets.map(n=>send(n?{...input,name:n,...whoId(n)}:input.name?{...input,...whoId(input.name)}:input).catch(e=>({lost:e?.message||String(e)}))));
    if(s.staff){const cards=got.flatMap(q=>(q.list||[]).filter(c=>c.type==='action')),no=targets.filter((_,k)=>!(got[k].list||[]).some(c=>c.type==='action'));
      if(cards.length)return done(label,s,{segments:[head(cards.length,L(f,'بطاقة','cartes'),PHRASE[label](s,f)),text([L(f,'بطاقة لكل عامل. اضغط «تأكيد» على كل واحدة تريدها.','Une carte par employé. Appuyez sur « Confirmer » sur chacune.'),no.length?(f?'Sans carte : ':'بلا بطاقة: ')+no.join(f?', ':'، ')+'.':null].filter(Boolean).join('\n')),...cards],ctx:{ask:null,guess:null}})}
    for(const [k,n] of targets.entries()){
      const q=got[k];if(q.lost)return failed(q.lost,label,s,f,done);
      if(q.error||!q.data){segs.push(head('','',L(f,'لم أستطع تحضيرها','Préparation impossible')),text(why(q.error,f)));continue}
      const card=(q.list||[]).find(c=>c.type==='action');
      if(card){segs.push(...ready(label,card,q.data,s,f),card);if(card.code)s.codes=s.codes.length?s.codes:[card.code];const nx=next(label,card,s,f);if(nx)sugg.push(nx)}
      else{out=await refuse(label,q.data,s,r,f,send,ask);segs.push(...out.segments);sugg.push(...(out.suggestions||[]));if(out.ctx)return done(label,s,{segments:segs,suggestions:sugg,ctx:out.ctx})}
    }
    return done(label,s,{segments:segs,suggestions:sugg,ctx:{ask:null,guess:null}});
  }
  /** Mots nettoyés -> les mêmes, tels que le gérant les a écrits. */
  const own=(r,t)=>{const want=t.split(' ').filter(Boolean),out=[];for(const w of r.raw.split(/\s+/)){const c=clean(w).trim();if(want.length&&(c===want[0]||c.replace(/[^\p{L}\p{N} ]/gu,'')===want[0])){out.push(w.replace(/^[«"(]+|[»"),.;:!؟?،]+$/g,''));want.shift()}}return want.length?t:out.join(' ')};
  /** Ce qui suit « ملاحظة: » ou « السبب » : noté tel quel. */
  const reasonIn=raw=>/(?:و\s?(?:ال)?ملاحظ[ةه]|(?:ال)?ملاحظ[ةه]\s*:|(?:ال)?سبب|motif|raison|remarque\s*:|parce que)\s*:?\s*(?:هو|هي|est)?\s*(\p{L}[\s\S]{3,})$/iu.exec(raw)?.[1].trim().slice(0,300)||undefined;
  const messageBody=raw=>{const m=/(?:\s(?:que|qu'|qu’|dis lui que|dis-lui que|:)\s*|\s(?:بلي|باللي|أن|انه|أنه|ان|قلو|قل له|نقولو|يعني)\s+|:\s*)([\s\S]{3,})$/i.exec(raw);return m?m[1].trim().replace(/[.\s]+$/,''):''};
  function machine(r,D){
    if(!D.machines.length)return null;const al=r.s.replace(/نوار|كحله|السوداء|اسود/g,'noir').replace(/بلون|بيضاء|البيضاء|ابيض/g,'blanc').replace(/سيبليماسيون|سوبليماسيون/g,'sublimation'),W=al.split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>1&&!/^(?:dtf|uv|kj|machine|la|sur|de|en|md)$/.test(w));
    const hit=D.machines.filter(m=>{const n=clean(m.name).split(/[^\p{L}\p{N}]+/u);return n.some(x=>x.length>3&&W.includes(x))||(n.length===1&&n[0].length>2&&al.split(' ').includes(n[0]))});
    return hit.length===1?hit[0].name:/(?:machine|ماكينه|الاله|ماشينه)\s+(kj[^،,]*|\S+)/.exec(al)?.[1]?.trim()||null;
  }
  /** « غيرنا المتراج من 5 إلى 3 » pour un client : la commande qui a vraiment cette longueur, et rien d'annoncé avant que ce soit fait. */
  async function meterOrder(client,a,b,s,f,ask,send,label){
    const q=await call('get_orders',{client_name:client},{lang:f?'fr':'ar'}).catch(()=>null),all=(q?.data?.orders||[]).filter(o=>!['cancelled','rejected'].includes(o.status)),is=(o,m)=>m!=null&&Math.abs(o.meters-m)<.011,open=all.filter(o=>!['delivered','shipped'].includes(o.status));
    s.client=client;if(!all.length)return {done:{segments:[head('','',L(f,`لا توجد طلبية لـ ${client}`,`Aucune commande de ${client}`))]}};
    const done=all.filter(o=>is(o,b)),todo=open.filter(o=>is(o,a)),pick=done.length?done:todo.length?todo:b==null?(open.length?open:all):[];
    if(!pick.length)return {done:{segments:[head('','',L(f,`لا توجد طلبية لـ ${client} فيها ${num(b)} متر`,`Aucune commande de ${client} ne fait ${num(b)} m`)),text(L(f,'طلبياته: ','Ses commandes : ')+all.slice(0,6).map(o=>`${o.code} (${num(o.meters)} ${L(f,'م','m')})`).join(f?', ':'، ')+'.')],suggestions:all.slice(0,4).map(o=>PHRASE.o_length({codes:[o.code],len:b},f))}};
    if(pick.length>1&&!(b==null&&open.length===1)){const o={};for(const x of pick.slice(0,6))o[`${x.code} · ${num(x.meters)} ${L(f,'متر','m')}`]={codes:[x.code]};return {ask:ask('choice',L(f,`أي طلبية لـ ${client}؟`,`Quelle commande de ${client} ?`),Object.keys(o),o)}}
    const o=pick[0];if(done.length||a==null)return {code:o.code};
    const z=await send({kind:'order_length',order_code:o.code,length_m:b}).catch(()=>null),card=z?.list?.find(c=>c.type==='action');
    return {done:{segments:[head('','',L(f,`الطلبية ${o.code} مازالت ${num(a)} متر`,`La commande ${o.code} fait encore ${num(a)} m`)),text(L(f,'أكّد تغيير المتراج أولًا، ثم أرسل الرسالة بالسعر الجديد.','Confirmez d’abord le nouveau métrage, puis envoyez le message avec le nouveau prix.')),...(card?[card]:[])],suggestions:[PHRASE.msg_length({codes:[o.code]},f)],ctx:{ask:null,guess:null,codes:[o.code]}}};
  }
  /** Phrase courte au-dessus de la carte ; les chiffres sont sur la carte. */
  function ready(label,c,d,s,f){
    let T={s_toprint:['جاهزة للتحويل إلى الطباعة','Prête à passer à l’impression'],o_service:[`${c.op?.from} ← ${c.op?.to}`,`${c.op?.from} → ${c.op?.to}`],p_in:[`دخول ${c.name}: ${c.op?.time}`,`Entrée de ${c.name} : ${c.op?.time}`],p_out:[`خروج ${c.name}: ${c.op?.time}`,`Sortie de ${c.name} : ${c.op?.time}`],w_gift:[`هدية ${span(c.op?.minutes,false)} لـ ${c.name}`,`${span(c.op?.minutes,true)} en cadeau à ${c.name}`],w_bad:[`ملاحظة على ${c.name}`,`Réclamation pour ${c.name}`],w_advx:[`إلغاء تسبيق ${c.name}`,`Annulation de l’avance de ${c.name}`]}[label];
    if(label==='s_delete')return [head('','',PHRASE.s_delete(s,f)),text([d.not_included?.length?(f?'Laissées de côté : ':'لم أدخل: ')+d.not_included.map(b=>`${b.code} (${why(b.why,f)})`).join(f?', ':'، ')+'.':null,L(f,'راجع البطاقة. لا يُمسح شيء قبل أن تضغط «تأكيد المسح».','Vérifiez la carte. Rien n’est effacé avant « Confirmer l’effacement ».')].filter(Boolean).join('\n'))];
    const back=c.op?.step==='on_credit'?c.op.items:null,bc={codes:back?.map(x=>x.code)},one=back&&back.length===1;
    if(c.kind==='payment_void')T=[`إلغاء دفعة الطلبية ${c.code}`,`Annulation d’un paiement de la commande ${c.code}`];
    else if(back)T=back.every(x=>x.do==='restore')?[`ترجع ${ordersOf(bc,false)} مسلَّمة بالدين`,`${cap(ordersOf(bc,true))} ${one?'revient livrée':'reviennent livrées'}, à crédit`]:back.every(x=>x.do==='deliver')?[`تسليم ${ordersOf(bc,false)} بالدين`,`Remise à crédit de ${ordersOf(bc,true)}`]:[`ترجع ${ordersOf(bc,false)} إلى الدين`,`${cap(ordersOf(bc,true))} ${one?'redevient impayée':'redeviennent impayées'}`];
    const h=T?T[f?1:0]:PHRASE[label]({...s,worker:c.name||s.worker,client:c.name||s.client,...(label==='o_price'?{amount:c.after,sign:0,percent:null}:{})},f),lines=[L(f,'راجع البطاقة ثم اضغط «تأكيد».','Vérifiez la carte puis appuyez sur « Confirmer ».')];
    if(d.not_included?.length)lines.unshift((f?'Laissées de côté : ':'لم أدخل: ')+d.not_included.map(b=>`${b.code} (${why(b.why,f)})`).join(f?', ':'، ')+'.');
    if(label==='w_bad')lines.unshift(L(f,'تُسجَّل فقط، ولا ينقص شيء من أجرته.','Elle est seulement enregistrée : rien n’est retiré de son salaire.'));
    if(d.tell&&/today is not finished/.test(d.tell))lines.unshift(L(f,'اليوم لم يكتمل، فالحساب يتوقف أمس.','La journée n’est pas finie : le calcul s’arrête à hier.'));
    if(c.check)lines.unshift(L(f,'تأكد من المبلغ: بالدينار.','Vérifiez le montant : il est en dinars.'));
    return [head('','',h),text(lines.join('\n'))];
  }
  function next(label,c,s,f){const k=s.codes?.[0];return label==='o_length'&&k?PHRASE.msg_length({codes:[k]},f):label==='o_service'&&k?null:label==='s_toprint'&&k?PHRASE.s_start({codes:[k]},f):null}
  /** Refus : la raison en clair, et l'étape qui manque quand elle est connue. */
  async function refuse(label,d,s,r,f,send,ask){
    if(/not found/.test(d.reason||'')||(d.orders?.length&&d.orders.every(o=>o.why==='not found')))s.lost=true;
    const rs=d.reason||'',opt=(q,o)=>{const a=ask('choice',q,Object.keys(o),o);return a};
    if(d.choices?.length){const o={};for(const c of d.choices){let n=c.client_code?`${c.name} (${c.client_code})`:c.name;if(o[n]){let k=2;while(o[`${n} ${k}`])k++;n=`${n} ${k}`}o[n]=I[label].who==='W'||I[label].step?{worker:c.name,person:c.person}:{client:c.name,person:c.person}}return opt(L(f,'يوجد أكثر من واحد بهذا الاسم. من تقصد؟','Plusieurs personnes portent ce nom. Laquelle ?'),o)}
    if(d.advances?.length){const o={};for(const a of d.advances)o[`${num(a.amount_da)} ${L(f,'دج','DA')} · ${d2(a.day)}`]={amount:a.amount_da,worker:d.name};return opt(L(f,`أي تسبيق لـ ${d.name}؟`,`Quelle avance de ${d.name} ?`),o)}
    if(d.expenses?.length){const o={};for(const a of d.expenses)o[`${num(a.amount_da)} ${L(f,'دج','DA')} · ${a.what}`]={amount:a.amount_da};return opt(L(f,'أي مصروف؟','Quelle dépense ?'),o)}
    if(d.files?.length){const o={};for(const x of d.files){const n=String(x.name??x.file??x);o[n]={file:n}}return opt(L(f,'أي ملف؟','Quel fichier ?'),o)}
    if(d.services?.length){const o={};for(const a of d.services)o[a.name]={service:a.service,serviceName:a.name};return opt(L(f,'أي خدمة؟','Quel service ?'),o)}
    if(d.designers?.length){const o={};for(const n of d.designers)o[n]={worker:n};return opt(L(f,'أي مصمم؟','Quel designer ?'),o)}
    if(/name not found/.test(rs)&&s.asked){const l=(d.closest||[]).filter(n=>n!==s.asked),o={};for(const n of l)o[n]={worker:n};const t=L(f,`«${s.asked}» ليس مصممًا له حساب`,`« ${s.asked} » n’est pas un designer avec un compte`);return l.length?opt(t,o):{segments:[head('','',t)]}}
    if(/name not found/.test(rs)){const n=I[label].who==='W'?s.worker:s.client;return {segments:[head('','',L(f,`لم أجد «${n}»`,`Je ne trouve pas « ${n} »`)),...(d.closest?.length?[text(L(f,'هل تقصد:','Vouliez-vous dire :'))]:[])],suggestions:(d.closest||[]).map(x=>PHRASE[label]({...s,worker:x,client:x},f))}}
    if(d.orders?.length){
      const m=d.orders.length===1&&/which machine\?.*: (.+)$/.exec(d.orders[0].why||'')?.[1];if(m&&m!=='none'){const o={};for(const n of m.split(', '))o[n]={machine:n};return opt(L(f,`على أي آلة نطبع ${d.orders[0].code}؟`,`Sur quelle machine imprimer ${d.orders[0].code} ?`),o)}
      const need=d.orders.filter(o=>/confirmed with the client first|تأكيداً أولاً/.test(o.why||'')).map(o=>o.code);
      if(need.length&&label!=='s_confirm'){const q=await send({kind:'order_step',step:'confirm',order_codes:need}).catch(()=>null),card=q?.list?.find(c=>c.type==='action');if(card)return {segments:[head('','',L(f,`يجب تأكيد ${need.join(' و')} أولًا`,`Il faut d’abord confirmer ${need.join(' et ')}`)),text(L(f,'جهّزت التأكيد. بعد الضغط عليه، أعد طلبك.','La confirmation est prête. Après l’avoir validée, redemandez.')),card],suggestions:[PHRASE[label](s,f)]}}
      return {segments:[head('','',L(f,'لا يمكن الآن','Impossible pour l’instant')),text(d.orders.map(o=>`${o.code}: ${why(o.why,f)}.`).join('\n'))],suggestions:s.codes?.length===1&&!s.lost?[...(label==='s_cancel'?[PHRASE.s_delete(s,f)]:[]),PHRASE.order(s,f)]:[]};
    }
    const more=d.remaining_da!=null?(f?` Reste : ${num(d.remaining_da)} DA.`:` الباقي: ${num(d.remaining_da)} دج.`):d.debt_da!=null?(f?` Dette : ${num(d.debt_da)} DA.`:` الدين: ${num(d.debt_da)} دج.`):d.days?.length?' '+d.days.map(x=>d2(x.date)).join('، '):d.now?(f?` Pointage actuel : ${d.now.in??'?'} - ${d.now.out??'…'}.`:` المسجّل الآن: ${d.now.in??'؟'} - ${d.now.out??'…'}.`):'';
    return {segments:[head('','',L(f,'لا يمكن الآن','Impossible pour l’instant')),text(why(rs,f)+'.'+more)]};
  }
  /** Utilisés par `twin` : exécuter une intention sur une phrase, et ne connaître que ces phrases-là. */
  const exec=async(label,t)=>{const [D]=await load(),r={...see(t,D),taught:true};return (await run(label,r,D,{},t,()=>{},r.lang==='fr',(l,s,x)=>({ctx:{...x.ctx}}))).ctx?.ask||null};
  return {answer,load,exec,async only(list){await load();rows=list.map(x=>({...x}))},forget(){dir=null;learned=null},async morning(onEvent=()=>{}){await load();return answer([{role:'user',content:'تقرير اليوم'}],onEvent)}};
}
