// Réponses sur l'équipe et sur l'objectif du mois. Les heures d'un employé encore à l'atelier sont comptées jusqu'à maintenant.
import {head,num,text,when,d2,cnt,unit as unitN} from './answers.js';
import {warnFr} from './why.js';
const mins=t=>{const [h,m]=String(t??'').split(':').map(Number);return h*60+(m||0)};
const L=(f,ar,fr)=>f?fr:ar;
const hAr=h=>h===1?'ساعة':h===2?'ساعتان':h<=10?`${h} ساعات`:`${h} ساعة`;
/** 352 -> « 5 ساعات و52 دقيقة » */
export function dur(m,f){m=Math.max(0,Math.round(m));const h=Math.floor(m/60),r=m%60;if(f)return h?`${h} h${r?' '+String(r).padStart(2,'0'):''}`:`${r} min`;const mn=r===1?'دقيقة':r===2?'دقيقتان':r>2&&r<11?`${r} دقائق`:`${r} دقيقة`;return h?hAr(h)+(r?` و${mn}`:''):mn}
export const clock=m=>`${Math.floor(Math.round(m)/60)}:${String(Math.round(m)%60).padStart(2,'0')}`;
/** Minutes d'une journée jusqu'à maintenant : { total, live } ; live = séance encore ouverte. */
export function soFar(p,now){const open=p?.status==='present_now'&&now?p.sessions.findLast(x=>x.in&&!x.out&&!x.stale):null,live=open?Math.max(0,mins(now)-mins(open.in)):0;return {total:Math.round(Number(p?.closed_hours||0)*60)+live,live,open:!!open}}
/** Entré la veille et resté après minuit : la vraie entrée. */
export function fromEve(p,prev){const last=prev?.sessions?.at(-1);return p?.sessions?.[0]?.in==='00:00'&&last?.out==='00:00'&&last.in?{in:last.in,total:Math.round(Number(prev.closed_hours||0)*60)}:null}
/** Carte « journée » ou « équipe » du serveur, avec les heures en cours. */
export const liveCards=(d,l)=>(l||[]).map(c=>c.type==='day'&&d.people[0]?{...c,hours:soFar(d.people[0],d.now).total/60}:c.type==='lanes'?{...c,people:c.people.map(x=>{const p=d.people.find(y=>y.name===x.name);return p?{...x,hours:soFar(p,d.now).total/60}:x})}:c);
const note=(t,c)=>t?[text(t)]:[];
const table=(title,cols,rows)=>({type:'table',title,cols:cols.map(([label,unit])=>({label,unit})),rows});
const bars=(title,unit,items)=>({type:'bars',title,unit,items});
/** Heures d'un jour pour une personne. */
export function dayHours(d,l,s,f){
  const p=d.people[0],t=when(s.days,f),x=soFar(p,d.now),eve=fromEve(p,d.prev),ss=p.sessions;
  if(!ss.length)return {segments:[head('','',L(f,`${p.name} لم يبصم ${t}`,`${p.name} n’a pas pointé ${t}`)),...note(p.last_punch_day?L(f,`آخر بصمة له يوم ${d2(p.last_punch_day)}.`,`Dernier pointage : ${d2(p.last_punch_day)}.`):'')],suggestions:[]};
  const where=eve?L(f,`${x.open?'إلى الآن: ':''}يعمل منذ ${eve.in} أمس${x.open?'، ومازال في الورشة':''}.\nأمس خدم ${dur(eve.total,f)}، واليوم ${dur(x.total,f)}.`,`Il travaille depuis ${eve.in} hier${x.open?', et il est encore là':''}.\nHier : ${dur(eve.total,f)}. Aujourd’hui : ${dur(x.total,f)}.`)
    :x.open?L(f,`دخل على ${ss[0].in}، ومازال يعمل: ${dur(x.total,f)} إلى الآن.`,`Entré à ${ss[0].in}, il travaille encore : ${dur(x.total,f)} jusqu’ici.`):L(f,`${dur(x.total,f)}: ${ss.map(y=>`${y.in??'؟'} - ${y.out??'؟'}`).join(' · ')}.`,`${dur(x.total,f)} : ${ss.map(y=>`${y.in??'?'} - ${y.out??'?'}`).join(' · ')}.`);
  return {segments:[head(clock(x.total),L(f,'ساعة','h'),`${p.name}${f?',':''} ${t}`),text(where),...(p.status==='needs_review'?[text(L(f,'بصمة ناقصة في هذا اليوم.','Il manque un pointage ce jour-là.'))]:[]),...liveCards(d,l)],suggestions:p.status==='needs_review'?[L(f,`غيّر ساعة خروج ${p.name}`,`change l’heure de sortie de ${p.name}`)]:[]};
}
/** Ce qui n'est pas encore dans la paie : la journée en cours. */
export function running(w,d,f){
  const p=d.live?.people?.find(x=>x.name===w.name),x=p?soFar(p,d.live.now):null;if(!x?.open)return {min:0,note:null,open:false};
  const counted=Math.round(Number((w.days||[]).find(y=>y.date===d.live.day)?.hours||0)*60);
  return {min:Math.max(0,x.total-counted),open:true,note:L(f,`مازال يعمل: ${dur(x.total,f)} اليوم، تُضاف إلى أجرته بعد بصمة الخروج.`,`Il travaille encore : ${dur(x.total,f)} aujourd’hui, ajoutées à son salaire après son pointage de sortie.`)};
}
/** Un employé présent n'est pas une erreur de pointage : sa journée n'est simplement pas finie. */
export function steady(list,live){const on=(live?.people||[]).filter(p=>soFar(p,live.now).open).length;return !on?list:(list||[]).flatMap(w=>{const m=/^(\d+) يوم عمل يحتاج مراجعة/.exec(w);if(!m)return [w];const n=m[1]-on;return [...(n>0?[w.replace(m[1],n)]:[]),`العمال الحاضرون الآن (${on}): أجرة يومهم تُضاف بعد خروجهم.`]})}
const real=(w,d,r)=>(w.days_to_review||[]).filter(x=>!(r.open&&x===d.live?.day));
const review=(l,f)=>l.length?L(f,`أيام تحتاج مراجعة: ${l.map(d2).join('، ')}. تُحسب صفرًا الآن.`,`Jours à vérifier : ${l.map(d2).join(', ')}. Ils comptent zéro pour l’instant.`):null;
/** Valeur des heures : ce que la paie a déjà compté, plus la journée en cours au même tarif (nuit de 00:00 à 08:00 à 150 %). */
export function worth(w,d,f){
  const r=running(w,d,f),done=Number(w.gross_da||0)-Number(w.rewards_penalties_da||0),rate=Number(w.hourly_rate_da||0),p=d.live?.people?.find(x=>x.name===w.name);
  const night=r.min&&p?Math.min(r.min,p.sessions.reduce((n,x)=>n+(x.in?Math.max(0,Math.min(480,mins(x.out==='00:00'?'24:00':x.out||d.live.now))-mins(x.in)):0),0)):0,more=rate*(r.min+night*.5)/60;
  return {min:Math.round(w.hours*60)+r.min,da:Math.round(done+more),more:Math.round(more),night,open:r.open,rate,done};
}
const PER={day:[1/26,'في النهار','par jour'],week:[6/26,'في الأسبوع','par semaine'],month:[1,'في الشهر','par mois'],year:[12,'في العام','par an']};
export const perName=(k,f)=>(PER[k]||PER.month)[f?2:1];
export const T={
  whcost(d,l,s,f){const w=d.workers[0];if(!w||w.error)return {segments:[head('','',L(f,'لم أستطع قراءة ساعاته','Je n’ai pas pu lire ses heures'))]};
    if(!w.hourly_rate_da)return {segments:[head('','',L(f,`سعر الساعة لـ ${w.name} غير محدد`,`Le taux horaire de ${w.name} n’est pas fixé`))],suggestions:[L(f,`غيّر أجرة الساعة لـ ${w.name} 300 دج`,`change le taux horaire de ${w.name} 300 DA`)]};
    const v=worth(w,d,f),extra=[Number(w.overtime_da)>0?L(f,`الساعات الإضافية والليل ${num(w.overtime_da)} دج`,`heures sup. et nuit ${num(w.overtime_da)} DA`):null,Number(w.meal_da)>0?L(f,`الأكل ${num(w.meal_da)} دج`,`repas ${num(w.meal_da)} DA`):null].filter(Boolean);
    return {segments:[head(num(v.da),L(f,'دج','DA'),L(f,`ساعات ${w.name} ${when(s.days,f,'month')}`,`heures de ${w.name}, ${when(s.days,f,'month')}`)),text([L(f,`${dur(v.min,f)}، والساعة بـ ${num(v.rate)} دج.`,`${dur(v.min,f)} à ${num(v.rate)} DA de l’heure.`),extra.length?L(f,'منها: ','Dont : ')+extra.join(f?', ':'، ')+'.':null,v.open?L(f,`مازال يعمل: ${num(v.more)} دج منها تقريبية${v.night?'، والليل محسوب بمرة ونصف':''}. المبلغ النهائي يحدده نظام الأجور بعد بصمة الخروج.`,`Il travaille encore : ${num(v.more)} DA sont estimés${v.night?', la nuit comptée à 150 %':''}. Le montant final viendra après son pointage de sortie.`):null,review(real(w,d,{open:v.open}),f)].filter(Boolean).join('\n')),...(l||[])],suggestions:[L(f,`أجرة ${w.name}`,`salaire de ${w.name}`)]}},
  hcost(d,l,s,f){const rows=d.workers.filter(w=>!w.error).map(w=>({w,...worth(w,d,f)})).filter(x=>x.min>0).sort((a,b)=>b.da-a.da),t=when(s.days,f,'month'),tot=rows.reduce((n,x)=>n+x.da,0),min=rows.reduce((n,x)=>n+x.min,0),live=rows.filter(x=>x.open),none=rows.filter(x=>!x.rate).map(x=>x.w.name);
    if(!rows.length)return {segments:[head(0,L(f,'دج','DA'),L(f,`لم يخدم أحد ${t}`,`aucune heure ${t}`))]};
    return {segments:[head(num(tot),L(f,'دج','DA'),L(f,`ساعات كل العمال ${t}`,`heures de toute l’équipe, ${t}`)),text([L(f,`${dur(min,f)}، ${cnt(rows.length,'w')}.`,`${dur(min,f)}, ${rows.length} employés.`),live.length?L(f,`${live.length} مازالوا يعملون: ${num(live.reduce((n,x)=>n+x.more,0))} دج منها تقريبية إلى بصمة الخروج.`,`${live.length} travaillent encore : ${num(live.reduce((n,x)=>n+x.more,0))} DA sont estimés jusqu’à leur sortie.`):null,none.length?L(f,`بلا سعر ساعة: ${none.join('، ')}.`,`Sans taux horaire : ${none.join(', ')}.`):null].filter(Boolean).join('\n')),
      table(L(f,'ثمن الساعات','Coût des heures'),[[L(f,'العامل','Employé'),'text'],[L(f,'الساعات','Heures'),'text'],[L(f,'سعر الساعة','Taux horaire'),'da'],[L(f,'المبلغ','Montant'),'da']],rows.map(x=>[x.w.name,clock(x.min),x.rate||null,x.da]))],suggestions:[L(f,'أجور العمال هذا الشهر','les salaires des employés ce mois')]}},
  whours(d,l,s,f){const w=d.workers[0];if(!w||w.error)return {segments:[head('','',L(f,'لم أستطع قراءة ساعاته','Je n’ai pas pu lire ses heures'))]};const r=running(w,d,f),tot=Math.round(w.hours*60)+r.min,today=(w.days||[]).find(x=>x.date===d.live?.day),n=w.days_worked+(r.open&&!(today?.hours>0)?1:0);
    return {segments:[head(clock(tot),L(f,'ساعة','h'),`${w.name}${f?',':''} ${when(s.days,f,'month')}`),text([L(f,`${cnt(n,'d')} عمل${w.overtime_hours?`، منها ${dur(w.overtime_hours*60,f)} إضافية`:''}.`,`${n} jours travaillés${w.overtime_hours?`, dont ${dur(w.overtime_hours*60,f)} supplémentaires`:''}.`),r.note,review(real(w,d,r),f)].filter(Boolean).join('\n')),...(l||[])]}},
  salaryNotes(w,d,f){const r=running(w,d,f);return [r.note,review(real(w,d,r),f)].filter(Boolean).join('\n')},
  /** Toute l'équipe, sur la période ou sur la journée. */
  thours(d,l,s,f){
    const one=!!d.people,items=(one?d.people.map(p=>({label:p.name,m:soFar(p,d.now).total})):d.workers.filter(w=>!w.error).map(w=>({label:w.name,m:Math.round(w.hours*60)+running(w,d,f).min}))).filter(x=>x.m>0).sort((a,b)=>b.m-a.m),tot=items.reduce((n,x)=>n+x.m,0),t=when(s.days,f,one?'today':'month'),here=(one?d:d.live)?.people?.filter(p=>soFar(p,(one?d:d.live).now).open).length||0;
    if(!items.length)return {segments:[head(0,L(f,'ساعة','h'),L(f,`لم يخدم أحد ${t}`,`aucune heure ${t}`))]};
    return {segments:[head(clock(tot),L(f,'ساعة','h'),L(f,`كل العمال، ${t}`,`toute l’équipe, ${t}`)),text([L(f,`${cnt(items.length,'w')}، بمعدل ${dur(tot/items.length,f)} لكل واحد.`,`${items.length} employés, ${dur(tot/items.length,f)} chacun en moyenne.`),here?L(f,`محسوب إلى الآن، و${here} مازالوا يعملون.`,`Compté jusqu’à maintenant ; ${here} travaillent encore.`):null].filter(Boolean).join('\n')),bars(L(f,'ساعات كل عامل','Heures de chacun'),'h',items.map(x=>({label:x.label,value:Math.round(x.m/6)/10})))]}},
  unpaid(d,l,s,f){
    if(!d.total_count)return {segments:[head(0,L(f,'طلبية','commande'),L(f,'كل الطلبيات المسلّمة مدفوعة','toutes les commandes livrées sont payées'))]};
    const by=new Map();for(const o of d.orders){const x=by.get(o.client)||{n:0,da:0};x.n++;x.da+=o.client_debt_da;by.set(o.client,x)}const top=[...by].sort((a,b)=>b[1].da-a[1].da);
    return {segments:[head(num(d.totals.client_debt_da),L(f,'دج','DA'),L(f,`على ${cnt(d.total_count,'o')} لم تُدفع`,`sur ${d.total_count} commandes non payées`)),text(L(f,'طلبيات سُلّمت ومازال ثمنها عند الزبون.\n','Livrées, et le client doit encore le prix.\n')+top.slice(0,6).map(([n,x])=>`- ${n}: ${num(x.da)} ${L(f,'دج','DA')} (${x.n})`).join('\n')),
      table(L(f,'الطلبيات غير المدفوعة','Commandes non payées'),[[L(f,'الطلبية','Commande'),'text'],[L(f,'الزبون','Client'),'text'],[L(f,'اليوم','Jour'),'text'],[L(f,'الباقي','Reste'),'da']],[...d.orders].sort((a,b)=>b.client_debt_da-a.client_debt_da).map(o=>[String(o.code),o.client,d2(o.created),o.client_debt_da]))],
      suggestions:[L(f,'ابعث رسالة تذكير لكل الزبائن لي عليهم دين','envoie un message de rappel à tous les clients qui ont un crédit'),...(top[0]?[L(f,`ابعث رسالة تذكير بالدين لـ ${top[0][0]}`,`envoie un message de rappel du crédit à ${top[0][0]}`)]:[])]}},
  /** Mètres à imprimer pour garder `target` dinars à la fin du mois, d'après les 30 derniers jours. */
  goal(d,l,s,f){
    // Les charges sont celles des 30 derniers jours : 26 jours de travail par mois, 6 par semaine.
    const [K,AR,FR]=PER[s.per]||PER.month,g=s.service?(d.services?.groups||[]).find(x=>x.label===s.service):null,only=s.service?s.serviceName||s.service:'';
    if(only&&!(g?.meters>=1&&g.sales_da>0))return {segments:[head('','',L(f,`لا توجد مبيعات كافية لـ ${only} في آخر 30 يومًا لأحسب`,`Pas assez de ventes de ${only} sur 30 jours pour calculer`))],suggestions:[L(f,`كم متر لازم نطبع باش نربح ${s.amount} دج ${AR}`,`combien de mètres il faut imprimer pour gagner ${s.amount} DA ${FR}`)]};
    const c=g?{...d.costs,material_da:Number(d.services.material_cost_per_m_da)*g.meters}:d.costs,m=g?g.meters:Number(d.order_meters),sales=g?g.sales_da:d.sales_da,target=s.amount,U=L(f,'دج','DA'),said=s.centimes?L(f,` (${num(target*100)} سنتيم)`,` (${num(target*100)} centimes)`):'';
    if(!(m>=1)||!(sales>0))return {segments:[head('','',L(f,'لا توجد مبيعات كافية في آخر 30 يومًا لأحسب','Pas assez de ventes sur 30 jours pour calculer'))]};
    const price=sales/m,mat=Number(c.material_da)/m,fixed=Number(c.wages_da)+Number(c.fixed_da)+Number(c.direct_expenses_da)+Number(c.waste_da||0),gain=price-mat;
    if(!(gain>0))return {segments:[head('','',L(f,'المتر الواحد لا يربح الآن','Le mètre ne rapporte rien pour l’instant')),text(L(f,`متوسط سعر المتر ${num(Math.round(price))} دج، ومادته ${num(Math.round(mat))} دج.`,`Prix moyen du mètre : ${num(Math.round(price))} DA, matière : ${num(Math.round(mat))} DA.`))]};
    const need0=(target+fixed*K)/gain,up=x=>x<10?Math.ceil(x*10)/10:Math.ceil(x),need=up(need0),sell=up(target/price),now=m/26,warn=(d.warnings||[]).filter(x=>/ناقصة|الثابتة|مراجعة|خروجهم/.test(x));
    return {segments:[head(num(need),L(f,'متر','m'),L(f,`${AR} لتربح ${num(target)} دج`,`${FR} pour gagner ${num(target)} DA`)),
      text([L(f,`الربح الصافي ${num(target)} دج${said}، بعد المادة والأجور والمصاريف.`,`Bénéfice net de ${num(target)} DA${said}, après la matière, les salaires et les charges.`),only?L(f,`محسوب على ${only} وحدها، وهي تتحمّل كل أجور ومصاريف الورشة.`,`Calculé sur ${only} seul, qui porte tous les salaires et charges de l’atelier.`):null,s.per==='day'?L(f,`يعني ${num(Math.ceil(need0*26))} متر في الشهر، بحساب 26 يوم عمل.`,`Soit ${num(Math.ceil(need0*26))} m par mois sur 26 jours.`):L(f,`يعني ${num(Math.ceil(need0/K/26))} متر في اليوم، بحساب 26 يوم عمل.`,`Soit ${num(Math.ceil(need0/K/26))} m par jour sur 26 jours.`),L(f,`الآن تطبع ${num(Math.round(now*10)/10)} متر في اليوم في المتوسط${only?' من هذه الخدمة':''}.`,`Aujourd’hui la moyenne est de ${num(Math.round(now*10)/10)} m par jour${only?' pour ce service':''}.`),L(f,`لتبيع بـ ${num(target)} دج فقط، قبل المصاريف: ${num(sell)} متر.`,`Pour seulement vendre ${num(target)} DA, avant les charges : ${num(sell)} m.`)].filter(Boolean).join('\n')),
      table(L(f,'كيف حسبتها (آخر 30 يومًا)','Le calcul (30 derniers jours)'),[[L(f,'البند','Poste'),'text'],[L(f,'القيمة','Valeur'),'text']],[[L(f,'متوسط سعر المتر','Prix moyen du mètre'),`${num(Math.round(price))} ${U}`],[L(f,'مادة المتر','Matière par mètre'),`${num(Math.round(mat))} ${U}`],[L(f,'يبقى من كل متر','Reste par mètre'),`${num(Math.round(gain))} ${U}`],[L(f,'أجور العمال','Salaires'),`${num(c.wages_da)} ${U}`],[L(f,'مصاريف أخرى','Autres charges'),`${num(fixed-Number(c.wages_da))} ${U}`],[L(f,'أمتار الطلبيات','Mètres commandés'),`${num(m)} ${L(f,'م','m')}`]]),
      ...(warn.length?[text(warn.map(x=>L(f,'انتبه: ','Attention : ')+warnFr(x,f)).join('\n'))]:[])]}},
};
// ---------- Classements de l'équipe ----------
const FAIR=['قد يكون السبب في الملف أو الآلة، فاسأله قبل أن تحكم.','La cause peut venir du fichier ou de la machine : demandez-lui avant de juger.'];
const RANK={
  t_ontime:{key:'usual_in',ok:w=>w.days>=3&&w.usual_in,up:true,val:w=>w.usual_in,label:['الأبكر','arrive le plus tôt'],cols:[[['المعتاد','Habituelle'],w=>w.usual_in],[['الأبكر','Au plus tôt'],w=>w.earliest_in],[['الأكثر تأخرًا','Au plus tard'],w=>w.latest_in],[['أيام','Jours'],w=>w.days]],tell:['لا يوجد وقت بداية محدّد في النظام، فالترتيب حسب ساعة الدخول المعتادة.','Aucune heure de début n’est fixée dans le système : le classement suit l’heure d’entrée habituelle.']},
  t_forget:{key:'forgot_days',ok:w=>w.forgot_days>0,val:w=>w.forgot_days,unit:['يوم','jours'],noun:'d',label:['أكثر من ينسى','oublie le plus'],cols:[[['أيام نسي فيها','Jours oubliés'],w=>w.forgot_days],[['أيام حضر','Jours présents'],w=>w.days]],tell:['هي الأيام التي أُضيفت فيها بصمة باليد.','Ce sont les jours où un pointage a été ajouté à la main.'],none:['لم ينسَ أحد البصمة','personne n’a oublié de pointer']},
  t_start:{key:'start_min',ok:w=>w.start_days>=2&&w.start_min!=null,val:w=>dur0(w.start_min),unit:['',''],label:['الأبطأ في البداية','le plus long à démarrer'],cols:[[['قبل أول طباعة','Avant la 1re impression'],(w,f)=>dur(w.start_min,f)],[['أيام','Jours'],w=>w.start_days]],tell:['من دخوله على الآلة إلى أول طباعة في اليوم، في العادة.','Du début du poste à la première impression du jour, en général.'],fair:true},
  t_idle:{key:'idle_min',ok:w=>w.post_min>=60&&w.idle_min>0,val:w=>dur0(w.idle_min),unit:['',''],label:['آلته حابسة أكثر','machine la plus arrêtée'],cols:[[['حابسة والطلبيات تنتظر','À l’arrêt, commandes en attente'],(w,f)=>dur(w.idle_min,f)],[['من وقته على الآلة','Part de son poste'],w=>Math.round(w.idle_min/w.post_min*100)+'%'],[['على الآلة','Au poste'],(w,f)=>dur(w.post_min,f)]],tell:['الآلة واقفة، وهو حاضر، وهناك طلبية تنتظر.','Machine arrêtée, lui présent, et une commande qui attend.'],fair:true},
  t_files:{key:'file_min',ok:w=>w.files>=3&&w.file_min!=null,val:w=>dur0(w.file_min),unit:['',''],label:['الأبطأ في الملفات','le plus long sur les fichiers'],cols:[[['انتظار الملف','Attente du fichier'],(w,f)=>dur(w.file_min,f)],[['ملفات','Fichiers'],w=>w.files]],tell:['وقت الملف وهو ينتظر، والآلة فارغة، والعامل أمامها.','Temps où le fichier attend, machine libre et employé présent.'],fair:true},
  t_confirm:{key:'confirm_min',ok:w=>w.days>0&&w.confirmed>=3&&w.confirm_min!=null,val:w=>dur0(w.confirm_min),unit:['',''],label:['الأبطأ في التأكيد','le plus long à confirmer'],cols:[[['قبل التأكيد','Avant confirmation'],(w,f)=>dur(w.confirm_min,f)],[['طلبيات أكّدها','Commandes confirmées'],w=>w.confirmed]],tell:['من وصول الطلبية إلى تأكيدها، وهو حاضر في الورشة.','De l’arrivée de la commande à sa confirmation, pendant sa présence.'],fair:['قد ينتظر جواب الزبون، فاسأله قبل أن تحكم.','Il attend peut-être la réponse du client : demandez-lui avant de juger.']},
};
RANK.t_late={...RANK.t_ontime,up:false,label:['الأكثر تأخرًا','arrive le plus tard']};
const dur0=m=>m>=60?clock(m):String(Math.round(m)),unitOf=(m,f)=>m>=60?L(f,'ساعة','h'):L(f,'دقيقة','min');
export function rankTeam(label,d,s,f){
  const k=RANK[label],j=f?1:0,t=when(s.days,f,'month'),up=!!k.up!==!!s.rev,list=d.workers.filter(k.ok).sort((a,b)=>{const x=a[k.key],y=b[k.key];return (x<y?-1:x>y?1:0)*(up?1:-1)}),w=list[0];
  if(!w)return {segments:[head('','',k.none?`${k.none[j]} ${t}`:L(f,`لا توجد أرقام كافية ${t}`,`Pas assez de données ${t}`))]};
  const v=w[k.key],timed=!k.unit,unit=timed?'':k.noun&&!f?unitN(v,k.noun):k.unit[j]||unitOf(v,f);
  return {segments:[head(k.val(w),unit,`${w.name}، ${s.rev?L(f,'العكس: ','à l’inverse : '):''}${k.label[j]}`.replace('، ',f?', ':'، ')),text([`${f?t[0].toUpperCase()+t.slice(1):t}: ${k.tell[j]}`.replace(':',f?' :':':'),k.fair?(k.fair===true?FAIR:k.fair)[j]:null].filter(Boolean).join('\n')),table(L(f,'كل العمال','Toute l’équipe'),[[L(f,'العامل','Employé'),'text'],...k.cols.map(([n])=>[n[j],'text'])],list.map(x=>[x.name,...k.cols.map(([,g])=>String(g(x,f)))]))],suggestions:[]};
}
/** Qui travaille le plus : heures de tous, mètres de ceux qui impriment. */
export function best(d,s,f){
  const h=T.thours(d,[],s,f),items=h.segments.find(x=>x.type==='bars')?.items;if(!items)return h;const w=s.rev?items.at(-1):items[0],m=(d.team?.workers||[]).filter(x=>x.meters>0).sort((a,b)=>b.meters-a.meters),t=when(s.days,f,'month');
  return {segments:[head(clock(w.value*60),L(f,'ساعة','h'),L(f,`${w.label}، ${s.rev?'أقل':'أكثر'} من خدم`,`${w.label}, le ${s.rev?'moins':'plus'} d’heures`)),text([L(f,`الترتيب بعدد الساعات ${t}.`,`Classement par heures travaillées, ${t}.`),m.length?L(f,`الأكثر طباعة: ${m.slice(0,3).map(x=>`${x.name} ${num(x.meters)} م`).join('، ')}.`,`Le plus de mètres imprimés : ${m.slice(0,3).map(x=>`${x.name} ${num(x.meters)} m`).join(', ')}.`):null].filter(Boolean).join('\n')),h.segments.find(x=>x.type==='bars')],suggestions:[]};
}
