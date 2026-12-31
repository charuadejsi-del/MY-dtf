// Opérations préparées par l'assistant. L'enregistrement part d'ici, avec le compte du gérant, et seulement après son clic.
import {tr} from './assistant.js';
export const ACTION_TTL=30*60e3;
export const METHODS={cash:['نقدًا','Espèces'],transfer:['تحويل','Virement'],other:['أخرى','Autre']};
export const CATEGORIES={cleaning:['التنظيف','Nettoyage'],maintenance:['الصيانة','Entretien'],parts:['قطع الغيار','Pièces'],packaging:['التغليف','Emballage'],transport:['النقل','Transport'],utilities:['الكهرباء والخدمات','Énergie et services'],food:['الأكل والمشروبات','Repas et boissons'],other:['أخرى','Autre']};
export const JOBS={designer:['المصمّم','Designer'],printer:['الطابع','Imprimeur'],press:['عامل الضغط','Presse'],carton:['الكرتون','Carton'],courier:['موزّع','Livreur'],manager:['المسيّر','Gérant'],counter:['الكونتوار','Comptoir']};
/** Étapes d'une commande : pour chacune, une fonction fixe de la fiche de commande. */
export const STEPS={
  confirm:['تأكيد الطلبية','Confirmer la commande',o=>['dtf_confirm_order',{p_order:o.id,p_note:null}]],
  designer:['إرسال إلى المصمّم','Envoyer au designer',(o,c)=>['dtf_assign_designer',{p_order:o.id,p_designer:c.op.designer.id}]],
  // direct : pas de fichier final du designer, celui du client part tel quel. hand : la machine a lu moins que prévu, le gérant certifie.
  to_print:['جاهزة للطباعة','Prête à imprimer',o=>o.direct?['dtf_admin_file_ready',{p_order:o.id,p_apply:true}]:['dtf_design_done',{p_order:o.id,p_final_length_cm:o.length_cm}]],
  start_print:['بدء الطباعة','Lancer l’impression',o=>['dtf_start_printing',{p_order:o.id,p_machine:o.machine}]],
  printed:['انتهت الطباعة','Impression terminée',o=>o.hand?['dtf_confirm_physical_print',{p_order:o.id,p_confirmed:true}]:['dtf_finish_printing',{p_order:o.id}]],
  to_press:['إرسال إلى الضغط','Envoyer à la presse',o=>['dtf_manual_confirm_print',{p_order:o.id}]],
  undo_delivery:['التراجع عن التسليم','Annuler la remise au client',(o,c)=>['dtf_admin_undo_delivery',{p_order:o.id,p_reason:c.note,p_apply:true}]],
  queue:['الأولوية والآلة','Priorité et machine',o=>['dtf_industrial_queue',{p_order:o.id,p_machine:o.machine??null,p_priority:o.priority}]],
  delivered:['تسليم للزبون','Remise au client',o=>['dtf_counter_deliver',{p_order:o.id}]],
  release:['سحب من المصمّم إلى «جديدة»','Reprendre au designer',(o,c)=>['dtf_release_order',{p_order:o.id,p_reason:c.note}]],
  cancel:['إلغاء الطلبية','Annuler la commande',(o,c)=>o.counter?['dtf_counter_cancel_order',{p_order:o.id}]:['dtf_order_cancel',{p_order:o.id,p_reason:c.note,p_by:c.op.by==='client'?'client':'workshop'}]],
  // Livrée et non payée : une annulée revient avec le prix montré, une payée par erreur perd ses paiements, une prête est remise à crédit.
  on_credit:['إرجاع بالدين','Remettre à crédit',(o,c)=>o.do==='restore'?['dtf_admin_order_restore',{p_order:o.id,p_code:o.code,p_amount:o.amount,p_apply:true}]:o.do==='unpay'?['dtf_admin_order_unpay',{p_order:o.id,p_code:o.code,p_expected:o.paid,p_reason:c.note,p_apply:true}]:['dtf_counter_deliver',{p_order:o.id}]],
  // Effacée pour de bon. Le serveur vérifie que le numéro affiché est bien celui de cette commande.
  delete:['مسح نهائي للطلبية','Effacer définitivement la commande',o=>['dtf_admin_order_delete',{p_order:o.id,p_code:o.code,p_apply:true}]],
};
/** Paiement annulé : chaque ligne a son propre numéro d'opération, une nouvelle tentative ne l'annule pas deux fois. */
const VOID=(o,c)=>['dtf_payment_void',{p_order:c.target,p_payment:o.id,p_amount:o.amount,p_reason:c.note,p_request:o.request}];
const IN=['client_payment','order_payment'],OUT=['worker_advance','worker_salary','expense'];
/** Opérations où de l'argent entre dans une caisse ou en sort. */
export const isMoney=c=>IN.includes(c.kind)||OUT.includes(c.kind)||plainCash(c);
/** Opérations de caisse sans choix du moyen de paiement. */
export const plainCash=c=>['expense_fix','cash_move','advance_void'].includes(c.kind);
const viaDrawer=c=>c.op?.from==='reception'||c.op?.to==='reception';
export const isOut=c=>OUT.includes(c.kind);
const cents=v=>Math.round(Number(v)*100),UUID=/^[0-9a-f-]{36}$/i;
/** Carte + choix à l'écran -> appel exact. Seules les fonctions écrites ici existent ; le serveur ne fournit jamais de nom de fonction. */
export function actionCall(c,{method=c.method,source=c.source}={}){
  if(!UUID.test(c.request||''))throw new Error('عملية غير صالحة');
  if(c.kind==='order_issue')return {fn:'dtf_report_issue',args:{p_order:c.target,p_description:c.note},drawer:null,safe:false};
  const op=c.op||{},one=(fn,args,safe=true)=>({fn,args,drawer:null,safe});
  // Répéter l'une de ces opérations redonne le même résultat : elles peuvent être relancées après une coupure.
  if(c.kind==='order_length'){if(!(op.length_m>0))throw new Error('الطول غير صحيح');return one('dtf_station_adjust',{p_order:c.target,p_copies:[],p_length_m:op.length_m,p_reason:c.note||'تعديل من المدير',p_apply:true})}
  if(c.kind==='order_copies'){if(!(op.length_cm>0))throw new Error('لم يُحسب الطول بعد');return one('dtf_admin_set_copies',{p_image:op.image,p_quantity:op.copies[1],p_length_cm:op.length_cm,p_apply:true})}
  if(c.kind==='client_price'&&c.amount===null)return one('dtf_set_client_service_price',{p_client:c.target,p_service:op.service,p_price:null});
  if(c.kind==='client_message'){const l=(op.send||[]).map(x=>({client:x.client,body:String(x.body||'').trim()}));if(!l.length||l.some(x=>!x.body||x.body.length>1000))throw new Error('الرسالة فارغة أو طويلة جدًا');return one('dtf_admin_send_messages',{p_lines:l,p_request:c.request})}
  if(c.kind==='order_service')return one('dtf_admin_change_service',{p_order:c.target,p_service:op.service,p_expected:op.expected,p_apply:true});
  if(c.kind==='punch_fix')return one('dtf_admin_punch_set',{p_worker:c.target,p_day:op.day,p_which:op.which,p_time:op.time,p_reason:c.note,p_apply:true});
  if(c.kind==='worker_note')return one('dtf_admin_worker_note',{p_id:c.request,p_worker:c.target,p_day:op.day,p_code:op.code,p_minutes:op.minutes,p_note:c.note||null,p_apply:true});
  if(!(c.amount>0))throw new Error('المبلغ غير صحيح');
  if(c.kind==='advance_void')return {fn:'dtf_admin_advance_void',args:{p_advance:op.advance,p_reason:c.note,p_request:c.request,p_apply:true},drawer:op.from==='reception'?'reverse':null,safe:true};
  if(c.kind==='order_price')return one('dtf_admin_set_price',{p_order:c.target,p_amount:c.amount,p_expected:op.expected,p_apply:true});
  if(c.kind==='client_price')return one('dtf_set_client_service_price',{p_client:c.target,p_service:op.service,p_price:c.amount});
  if(c.kind==='meter_price')return {table:op.service==='dtf'?'dtf_settings':'dtf_services',id:op.service==='dtf'?1:op.service,price:c.amount,was:c.before,drawer:null,safe:false};
  if(c.kind==='worker_rate')return one('chronos_personnel_rate',{p_kind:op.worker==='local'?'local':'account',p_id:c.target,p_effective:op.from,p_rate:cents(c.amount)});
  if(c.kind==='expense_fix')return {fn:'dtf_treasury_reverse',args:{p_entry:c.target,p_reason:c.note,p_request:c.request},drawer:op.from==='reception'?'reverse':null,safe:true};
  if(c.kind==='cash_move'){const {from,to}=op;if(!from&&!to||from===to)throw new Error('حدّد من أين وإلى أين');return {fn:'dtf_treasury_move',args:{p_kind:from&&to?'transfer':from?'withdrawal':'deposit',p_source:from||null,p_destination:to||null,p_amount:cents(c.amount),p_reason:c.note,p_category:null,p_request:c.request},drawer:viaDrawer(c)?'expense':null,safe:true}}
  const cash=method==='cash';
  if(c.kind==='order_payment')return {fn:'dtf_treasury_customer_pay',args:{p_kind:'counter',p_target:c.target,p_amount:c.amount,p_method:method,p_note:'',p_request:c.request},drawer:cash?'payment':null,safe:true};
  if(c.kind==='worker_salary')return {fn:'dtf_treasury_payroll_settle',args:{p_worker:c.target,p_from:op.from,p_to:op.to,p_amount:cents(c.amount),p_method:method,p_request:c.request,p_expected_gross:op.expected.gross,p_expected_advance:op.expected.advance,p_expected_paid:op.expected.paid,p_expected_minutes:op.expected.minutes,p_source:cash&&c.accounts.length?source:null},drawer:cash&&source==='reception'?'expense':null,safe:true};
  if(c.kind==='client_payment')return {fn:'dtf_treasury_customer_pay',args:{p_kind:'debt',p_target:c.target,p_amount:c.amount,p_method:method,p_note:'',p_request:c.request},drawer:cash?'payment':null,safe:true};
  if(c.kind==='worker_advance')return {fn:'dtf_treasury_payroll_advance',args:{p_worker:c.target,p_day:c.day,p_amount:cents(c.amount),p_note:c.note||'',p_method:method,p_source:cash&&c.accounts.length?source:null,p_request:c.request},drawer:cash&&source==='reception'?'expense':null,safe:true};
  if(c.kind==='expense')return {fn:'dtf_treasury_move',args:{p_kind:'expense',p_source:source,p_destination:null,p_amount:cents(c.amount),p_reason:c.note,p_category:c.category,p_request:c.request},drawer:source==='reception'?'expense':null,safe:true};
  throw new Error('عملية غير معروفة');
}
/** État du jour des caisses, relu quand la carte s'affiche : le gérant a pu ouvrir la caisse depuis. */
export function withTreasury(c,t){
  if(!t?.configured)return c;
  const open=t.session&&!t.session.closed_at?t.session.day:null;
  return {...c,accounts:(t.accounts||[]).map(a=>({code:a.code,label:a.label,balance:Math.round(Number(a.balance||0))/100})),drawer_open:open===c.day,drawer_day:open};
}
/** La confirmation attend-elle l'ouverture de la caisse ? */
export const needsDrawer=(c,{method=c.method,source=c.source}={})=>method==='cash'&&c.accounts.length>0&&!c.drawer_open&&(IN.includes(c.kind)||(isOut(c)&&source==='reception')||(plainCash(c)&&viaDrawer(c)));
/** Pourquoi la confirmation est impossible maintenant ('' si tout est prêt). */
export function actionBlock(c,{method=c.method,source=c.source,now=Date.now(),lang='ar'}={}){
  const T=(a,f)=>tr(lang,a,f);
  if(now-Date.parse(c.made_at)>ACTION_TTL)return T('هذه البطاقة قديمة. اطلب العملية من جديد.','Cette carte a expiré. Redemandez l’opération.');
  if(c.kind==='order_copies'&&!(c.op?.length_cm>0))return c.op?.error||T('أحسب السعر الجديد…','Calcul du nouveau prix…');
  if(!isMoney(c))return '';
  const old=c.drawer_day&&c.drawer_day!==c.day?c.drawer_day.split('-').reverse().slice(0,2).join('/'):'';
  const closed=old?T(`صندوق يوم ${old} مازال مفتوحًا. أغلقه ثم افتح صندوق اليوم`,`La caisse du ${old} est encore ouverte. Clôturez-la puis ouvrez celle d’aujourd’hui`):T('صندوق الكونتوار غير مفتوح اليوم. افتحه أولًا','La caisse n’est pas ouverte aujourd’hui. Ouvrez-la d’abord');
  if(plainCash(c)){if(viaDrawer(c)&&!c.drawer_open)return closed+'.';const a=c.kind==='cash_move'&&c.accounts.find(x=>x.code===c.op?.from);return a&&a.balance<c.amount?T('الرصيد هنا لا يكفي.','Solde insuffisant ici.'):''}
  if(IN.includes(c.kind))return method==='cash'&&c.accounts.length&&!c.drawer_open?closed+T('، أو اختر تحويل.',', ou choisissez Virement.'):'';
  if(method!=='cash'||(c.kind!=='expense'&&!c.accounts.length))return '';
  const a=c.accounts.find(x=>x.code===source);
  if(!a)return T('اختر من أين خرج المال.','Choisissez d’où sort l’argent.');
  if(source==='reception'&&!c.drawer_open)return closed+T('، أو اختر خزنة.',', ou choisissez un coffre.');
  return a.balance<c.amount?T('الرصيد هنا لا يكفي.','Solde insuffisant ici.'):'';
}
const LOST=e=>/Failed to fetch|NetworkError|Load failed|timeout|timed out|aborted|connection reset|50[234]/i.test(String(e?.message||e));
/** Plusieurs commandes (ou paiements à annuler) : l'une après l'autre. Un refus n'arrête pas les autres ; une coupure arrête tout. `done` : résultats déjà obtenus, jamais refaits. */
export async function runSteps(c,rpc,done=[],each=()=>{}){
  const step=c.kind==='payment_void'?VOID:STEPS[c.op?.step]?.[2];if(!step||!UUID.test(c.request||''))throw new Error('عملية غير معروفة');
  const out=[...done];
  for(const o of c.op.items){
    const code=o.key??o.code;if(out.some(x=>x.code===code&&x.ok))continue;
    const i=out.findIndex(x=>x.code===code);if(i>=0)out.splice(i,1);
    try{const [fn,args]=step(o,c);await rpc(fn,args);out.push({code,ok:true})}
    catch(e){const lost=LOST(e);out.push({code,ok:false,lost,error:e});if(lost)break}
    each([...out]);
  }
  const good=out.filter(x=>x.ok).length;
  return {state:good===c.op.items.length?'done':out.some(x=>x.lost)?(c.kind==='payment_void'||['delete','on_credit'].includes(c.op?.step)?'retry':'unsure'):good?'part':'error',results:out,drawer:null};
}
/** Destinataires : l'application pour ceux qui l'ont, WhatsApp pour les autres. Les téléphones ne quittent pas le navigateur. */
export function recipients(lines,reach){
  const by=new Map((reach||[]).map(x=>[x.id,x]));
  return lines.map(l=>{const r=by.get(l.client),d=String(r?.phone||'').replace(/\D/g,''),n=d.startsWith('0')?'213'+d.slice(1):d;return {...l,app:!!r?.app,wa:n.length>=11&&n.length<=14?n:''}});
}
export const waLink=(phone,body)=>'https://wa.me/'+phone+'?text='+encodeURIComponent(body);
/** Exécute une fois. Réseau coupé : on ne sait pas si c'est passé ; le même numéro d'opération permet de réessayer sans doublon. */
export async function runAction(c,choice,rpc,setPrice){
  const call=actionCall(c,choice);
  try{await (call.table?setPrice(call):rpc(call.fn,call.args));return {state:'done',drawer:call.drawer}}
  catch(e){return {state:LOST(e)?(call.safe?'retry':'unsure'):'error',error:e}}
}
