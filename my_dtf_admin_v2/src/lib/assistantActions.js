// Opérations préparées par l'assistant. L'enregistrement part d'ici, avec le compte du gérant, et seulement après son clic.
import {tr} from './assistant.js';
export const ACTION_TTL=30*60e3;
export const METHODS={cash:['نقدًا','Espèces'],transfer:['تحويل','Virement'],other:['أخرى','Autre']};
export const CATEGORIES={cleaning:['التنظيف','Nettoyage'],maintenance:['الصيانة','Entretien'],parts:['قطع الغيار','Pièces'],packaging:['التغليف','Emballage'],transport:['النقل','Transport'],utilities:['الكهرباء والخدمات','Énergie et services'],food:['الأكل والمشروبات','Repas et boissons'],other:['أخرى','Autre']};
export const JOBS={designer:['المصمّم','Designer'],printer:['الطابع','Imprimeur'],press:['عامل الضغط','Presse'],carton:['الكرتون','Carton'],courier:['موزّع','Livreur'],manager:['المسيّر','Gérant'],counter:['الكونتوار','Comptoir']};
const cents=v=>Math.round(Number(v)*100),UUID=/^[0-9a-f-]{36}$/i;
/** Carte + choix à l'écran -> appel exact. Seules ces quatre fonctions existent ; le serveur ne fournit jamais de nom de fonction. */
export function actionCall(c,{method=c.method,source=c.source}={}){
  if(!UUID.test(c.request||''))throw new Error('عملية غير صالحة');
  if(c.kind==='order_issue')return {fn:'dtf_report_issue',args:{p_order:c.target,p_description:c.note},drawer:null,safe:false};
  if(!(c.amount>0))throw new Error('المبلغ غير صحيح');
  const cash=method==='cash';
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
export const needsDrawer=(c,{method=c.method,source=c.source}={})=>method==='cash'&&c.accounts.length>0&&!c.drawer_open&&(c.kind==='client_payment'||(c.kind!=='order_issue'&&source==='reception'));
/** Pourquoi la confirmation est impossible maintenant ('' si tout est prêt). */
export function actionBlock(c,{method=c.method,source=c.source,now=Date.now(),lang='ar'}={}){
  const T=(a,f)=>tr(lang,a,f);
  if(now-Date.parse(c.made_at)>ACTION_TTL)return T('هذه البطاقة قديمة. اطلب العملية من جديد.','Cette carte a expiré. Redemandez l’opération.');
  if(c.kind==='order_issue')return '';
  const old=c.drawer_day&&c.drawer_day!==c.day?c.drawer_day.split('-').reverse().slice(0,2).join('/'):'';
  const closed=old?T(`صندوق يوم ${old} مازال مفتوحًا. أغلقه ثم افتح صندوق اليوم`,`La caisse du ${old} est encore ouverte. Clôturez-la puis ouvrez celle d’aujourd’hui`):T('صندوق الكونتوار غير مفتوح اليوم. افتحه أولًا','La caisse n’est pas ouverte aujourd’hui. Ouvrez-la d’abord');
  if(c.kind==='client_payment')return method==='cash'&&c.accounts.length&&!c.drawer_open?closed+T('، أو اختر تحويل.',', ou choisissez Virement.'):'';
  if(method!=='cash'||(c.kind==='worker_advance'&&!c.accounts.length))return '';
  const a=c.accounts.find(x=>x.code===source);
  if(!a)return T('اختر من أين خرج المال.','Choisissez d’où sort l’argent.');
  if(source==='reception'&&!c.drawer_open)return closed+T('، أو اختر خزنة.',', ou choisissez un coffre.');
  return a.balance<c.amount?T('الرصيد هنا لا يكفي.','Solde insuffisant ici.'):'';
}
/** Exécute une fois. Réseau coupé : on ne sait pas si c'est passé ; le même numéro d'opération permet de réessayer sans doublon. */
export async function runAction(c,choice,rpc){
  const call=actionCall(c,choice);
  try{await rpc(call.fn,call.args);return {state:'done',drawer:call.drawer}}
  catch(e){const lost=/Failed to fetch|NetworkError|timeout|timed out|aborted|connection reset|50[234]/i.test(String(e?.message||e));return {state:lost?(call.safe?'retry':'unsure'):'error',error:e}}
}
