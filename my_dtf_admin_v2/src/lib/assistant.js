// Assistant du gérant : logique pure (sans dépendance à Supabase) pour pouvoir la tester.
// L'historique reste dans la mémoire du navigateur (jamais stocké en base ni dans localStorage).
import {writable,get} from 'svelte/store';

export const MAX_HISTORY=12;
export const MAX_TEXT=4000;

const ESC={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
export const escapeHtml=s=>String(s??'').replace(/[&<>"']/g,c=>ESC[c]);
// Un nombre à espaces (« 26 987 ») se retourne dans un texte arabe : chaque nombre est isolé de gauche à droite.
const NUM=/(?<![\w&#;])([-−]?\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d+)?|[-−]?\d+(?:[.,:/-]\d+)*)(?![\w;])/g;
export const isolateNumbers=html=>html.replace(/[\u2066-\u2069]/g,'').replace(NUM,m=>`<bdi dir="ltr" class="num">${m.replace(/ /g,'\u00a0')}</bdi>`);
const inline=s=>isolateNumbers(escapeHtml(s)).replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>');

/** Texte du modèle -> HTML sûr : tout est échappé d'abord, puis seuls gras, listes, titres et tableaux simples sont reconstruits. */
export function renderText(text){
  const lines=String(text??'').replace(/\r/g,'').split('\n');
  const out=[];let list=null,table=null;
  const flush=()=>{
    if(list){out.push(`<${list.tag}>${list.items.map(i=>`<li>${i}</li>`).join('')}</${list.tag}>`);list=null}
    if(table){
      const rows=table.filter(r=>!/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(r));
      const cells=r=>r.trim().replace(/^\||\|$/g,'').split('|').map(c=>inline(c.trim()));
      out.push('<table>'+rows.map((r,i)=>`<tr>${cells(r).map(c=>i?`<td>${c}</td>`:`<th>${c}</th>`).join('')}</tr>`).join('')+'</table>');
      table=null;
    }
  };
  for(const raw of lines){
    const line=raw.trimEnd();
    let m;
    if(/^\s*\|.*\|\s*$/.test(line)){if(list){flush()}(table||(table=[])).push(line);continue}
    if((m=line.match(/^\s*[-•*]\s+(.*)$/))){if(table||(list&&list.tag!=='ul'))flush();(list||(list={tag:'ul',items:[]})).items.push(inline(m[1]));continue}
    if((m=line.match(/^\s*\d+[.)]\s+(.*)$/))){if(table||(list&&list.tag!=='ol'))flush();(list||(list={tag:'ol',items:[]})).items.push(inline(m[1]));continue}
    flush();
    if(!line.trim())continue;
    if((m=line.match(/^#{1,4}\s+(.*)$/))){out.push(`<p><strong>${inline(m[1])}</strong></p>`);continue}
    out.push(`<p>${inline(line)}</p>`);
  }
  flush();
  return out.join('');
}

const L='\u2066',R='\u2069';
/** Valeur du serveur -> texte affiché. null/undefined -> tiret, jamais 0. */
export function formatValue(v,unit='text',lang='ar'){
  if(v===null||v===undefined||v==='')return '—';
  if(unit==='text'||unit==='status')return String(v);
  const n=Number(v);if(!Number.isFinite(n))return String(v);
  const d=n.toLocaleString('fr-FR',{maximumFractionDigits:2}).replace(/[\u202f\u00a0]/g,' ').replace(',','.');
  return L+d+R+((lang==='fr'?{da:' DA',m:' m',h:' h',pct:' %'}:{da:' دج',m:' م',h:' سا',pct:'%'})[unit]||'');
}
export const barWidth=(v,max)=>max>0?Math.max(1,Math.round(Math.abs(Number(v)||0)/max*100)):0;
/** Sens d'un texte entier : une réponse française contenant « دج » reste de gauche à droite. */
export function textDir(t){const s=String(t??''),ar=(s.match(/[\u0600-\u06ff]/g)||[]).length,la=(s.match(/[a-zà-ÿ]/gi)||[]).length;return ar*2>=la?'rtl':'ltr'}
/** Libellé fixe dans la langue de la réponse. */
export const tr=(lang,ar,fr)=>lang==='fr'?fr:ar;
/** Nombre qui monte jusqu'à `goal`. La valeur exacte est toujours posée à la fin, même si l'onglet est en arrière-plan (images suspendues). */
export function countUp(goal,ms,show,env=globalThis){
  if(env.document?.hidden||env.matchMedia?.('(prefers-reduced-motion: reduce)').matches){show(goal,true);return ()=>{}}
  const t0=env.performance.now();let id=0,over=false;
  const end=()=>{if(over)return;over=true;env.cancelAnimationFrame(id);env.clearTimeout(timer);show(goal,true)};
  const timer=env.setTimeout(end,ms+80);
  const step=t=>{if(over)return;const k=(t-t0)/ms;if(k>=1)return end();show(goal*(1-(1-Math.max(0,k))**4),false);id=env.requestAnimationFrame(step)};
  id=env.requestAnimationFrame(step);
  return ()=>{over=true;env.cancelAnimationFrame(id);env.clearTimeout(timer)};
}
/** « 09:30 » -> 9.5 */
export const clockHours=t=>{const [h,m]=String(t??'').split(':').map(Number);return (h||0)+(m||0)/60};
/** Jour lisible : « الأربعاء 23/12 ». Une période reste telle quelle. */
export function dayName(d,lang='ar'){const p=/^\d{4}-(\d{2})-(\d{2}) \/ \d{4}-(\d{2})-(\d{2})$/.exec(d);if(p)return lang==='fr'?`du ${p[2]}/${p[1]} au ${p[4]}/${p[3]}`:`من ${p[2]}/${p[1]} إلى ${p[4]}/${p[3]}`;if(!/^\d{4}-\d{2}-\d{2}$/.test(d))return String(d??'');return new Intl.DateTimeFormat(lang==='fr'?'fr-FR':'ar-DZ',{weekday:'long',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z'))+' '+d.slice(8)+'/'+d.slice(5,7)}
/** Questions et réponses par paires, avec la réponse courte affichée dans la liste. */
export function pairs(chat){const out=[];for(const m of chat||[]){if(m.role==='user')out.push({id:m.id,q:m,a:null});else if(out.length)out[out.length-1].a=m}return out.map(p=>({...p,short:shortAnswer(p.a)}))}
function shortAnswer(m){if(!m)return '';if(m.error)return '!';const h=m.segments?.find(s=>s.type==='head');const t=h?(h.value?`${h.value} ${h.unit}`.trim():h.label):m.segments?.find(s=>s.type==='text')?.text??'';return t.replace(/\*\*/g,'').split('\n')[0].slice(0,60)}
const segText=l=>l.map(s=>`${s.in??'?'} - ${s.out??'?'}`).join(' · ');
const cardLines=(b,g)=>b.type==='head'?[[b.label,b.value,b.unit].filter(Boolean).join(' ')]
  :b.type==='day'?[`${b.name} · ${b.day}`,`- ${b.segs.length?segText(b.segs)+' · '+formatValue(b.hours,'h',g):tr(g,'لم يبصم','Pas pointé')}`]
  :b.type==='lanes'?[tr(g,'الحضور','Présence'),...b.people.map(p=>`- ${p.name}: ${segText(p.segs)} · ${formatValue(p.hours,'h',g)}`),...b.absent.map(p=>`- ${p}: ${tr(g,'لم يبصم','Pas pointé')}`)]
  :b.type==='month'?[b.name,...b.days.filter(d=>d.hours>0||d.review).map(d=>`- ${d.day}: ${formatValue(d.hours,'h',g)} · ${formatValue(d.amount,'da',g)}`)]
  :b.type==='bubbles'?[`${tr(g,'مجموع الديون','Total des dettes')} ${formatValue(b.total,'da',g)}`,...b.items.map(i=>`- ${i.label}: ${formatValue(i.value,'da',g)}`)]
  :b.type==='versus'?[`${b.a} / ${b.b}`,...b.items.map(i=>`- ${i.label}: ${formatValue(i.a,'m',g)} / ${formatValue(i.b,'m',g)}`)]
  :b.type==='hero'?[`${b.label} ${formatValue(b.value,b.unit,g)}`,...b.parts.map(i=>`- ${i.label}: ${formatValue(i.value,b.unit,g)}`)]:b.type==='message'?[b.text]:b.type==='order'?[`${tr(g,'الطلب','Commande')} ${b.code} · ${b.client}`,`${tr(g,'السعر','Prix')} ${formatValue(b.price,'da',g)} · ${tr(g,'المدفوع','Payé')} ${formatValue(b.paid,'da',g)} · ${tr(g,'دين الزبون','Dette client')} ${formatValue(b.debt,'da',g)}`+(b.at_carrier>0?` · ${tr(g,'عند','Chez')} Yalidine ${formatValue(b.at_carrier,'da',g)}`:'')+(b.undelivered_due>0?` · ${tr(g,'يُدفع عند التسليم','À payer à la livraison')} ${formatValue(b.undelivered_due,'da',g)}`:'')]
  :b.type==='kpis'?[b.title,...b.items.map(i=>`- ${i.label}: ${formatValue(i.value,i.unit,g)}`)]
  :b.type==='alerts'?[b.title,...b.items.map(i=>`- ${i.text}`)]
  :b.type==='bars'?[b.title,...b.items.map(i=>`- ${i.label}: ${formatValue(i.value,b.unit,g)}`)]
  :b.type==='action'?[b.title,...(b.amount?['- '+formatValue(b.amount,'da',g)]:[]),...(b.note?['- '+b.note]:[])]
  :b.type==='table'?[b.title,...b.rows.map(r=>'- '+r.map((v,j)=>`${b.cols[j].label}: ${formatValue(v,b.cols[j].unit,g)}`).join(' · '))]:[];
export const plainAnswer=m=>(m.segments||[]).map(b=>b.type==='text'?b.text.replace(/\*\*/g,''):cardLines(b,m.lang).join('\n')).join('\n\n');
export function answerHtml(m){
  const part=b=>b.type==='text'?`<div dir="${textDir(b.text)}">${renderText(b.text)}</div>`:b.type==='table'?`<h3>${escapeHtml(b.title)}</h3><table><tr>${b.cols.map(c=>`<th>${escapeHtml(c.label)}</th>`).join('')}</tr>${b.rows.map(r=>`<tr>${r.map((v,j)=>`<td>${escapeHtml(formatValue(v,b.cols[j].unit,m.lang))}</td>`).join('')}</tr>`).join('')}</table>`
    :(([h,...x])=>`<h3>${escapeHtml(h)}</h3><ul>${x.map(l=>`<li>${escapeHtml(l.replace(/^- /,''))}</li>`).join('')}</ul>`)(cardLines(b,m.lang));
  return `<!doctype html><html dir="${m.lang==='fr'?'ltr':'rtl'}" lang="${m.lang==='fr'?'fr':'ar'}"><meta charset="utf-8"><title>debieb Graphic</title><style>body{font:13px/1.7 'Segoe UI',Tahoma,sans-serif;color:#111;margin:14mm}h3{font-size:15px;margin:14px 0 4px}table{width:100%;border-collapse:collapse}td,th{border:1px solid #bbb;padding:4px 7px;text-align:start}</style><h2>debieb Graphic — ${tr(m.lang,'مساعد المدير','Assistant du gérant')}</h2>${(m.segments||[]).map(part).join('')}</html>`;
}

/** Historique envoyé au serveur : texte seul, borné, commence par un message du gérant. */
export function buildHistory(messages){
  const rows=(messages||[]).filter(m=>m&&!m.error&&!m.pending&&(m.role==='user'||m.role==='assistant')&&typeof m.text==='string'&&m.text.trim())
    .map(m=>({role:m.role,content:m.text.trim().slice(0,MAX_TEXT),...(m.role==='assistant'&&m.memory?{memory:m.memory}:{})})).slice(-MAX_HISTORY);
  while(rows.length&&rows[0].role!=='user')rows.shift();
  return rows;
}

/** Messages d'erreur lisibles (le serveur renvoie déjà un texte arabe pour les cas connus). */
export function friendlyError(e){
  const m=String(e?.message||e||'');
  if(/not.?found|404|Failed to send a request|FunctionsFetchError|Failed to fetch/i.test(m))return 'المساعد غير متاح الآن (الخدمة غير منشورة أو لا يوجد اتصال).';
  if(/Réservé au gérant|403/.test(m))return 'هذا القسم للمدير فقط.';
  return m||'تعذّر على المساعد الإجابة الآن';
}

/**
 * Contrôleur de discussion. `invoke(body)` appelle la fonction serveur et renvoie {reply, usage}.
 * Une seule requête à la fois ; l'ordre des messages est conservé même si l'utilisateur change de page.
 */
export function createAssistant(invoke){
  const chat=writable([]);const busy=writable(false);
  const progress=writable(null);
  const board=writable(null),boardBusy=writable(false),boardError=writable('');let boardSeq=0;
  const now=()=>new Date().toLocaleTimeString('fr-FR',{timeZone:'Africa/Algiers',hour:'2-digit',minute:'2-digit'});
  let seq=0,owner=null,epoch=0;
  const add=m=>{const msg={id:++seq,at:Date.now(),...m};chat.update(a=>[...a,msg]);return msg};
  async function run(body,userText){
    if(get(busy))return false;
    const my=epoch;busy.set(true);progress.set({phase:'think',understood:'',tools:[],reads:0});
    const onEvent=v=>{if(my!==epoch)return;progress.update(p=>p&&(v.t==='understood'?{...p,understood:v.text}:v.t==='read'?{...p,phase:'read',tools:v.tools,reads:p.reads+v.tools.length}:v.t==='check'?{...p,phase:'check',tools:[]}:p))};
    if(userText)add({role:'user',text:userText});
    try{
      const data=await invoke(body(get(chat)),onEvent);
      if(my!==epoch)return false;
      const reply=String(data?.reply||'').trim()||'لا يوجد جواب.';
      add({role:'assistant',text:reply,segments:Array.isArray(data?.segments)&&data.segments.length?data.segments:[{type:'text',text:reply}],suggestions:data?.suggestions||[],understood:data?.understood||'',lang:data?.lang==='fr'?'fr':'ar',asks:!!data?.asks,unverified:data?.unverified||[],memory:data?.memory||'',time:now(),usage:data?.usage||null});
      return true;
    }catch(e){
      if(my===epoch)add({role:'assistant',error:true,text:friendlyError(e)});
      return false;
    }finally{if(my===epoch){busy.set(false);progress.set(null)}}
  }
  return {
    chat,busy,progress,board,boardBusy,boardError,
    /** Tableau de bord : lecture directe, sans IA (aucun coût). */
    async loadBoard(){const my=++boardSeq;boardBusy.set(true);boardError.set('');try{const d=await invoke({action:'overview'});if(my===boardSeq)board.set({cards:d?.cards||[],facts:d?.facts||null,voice:!!d?.voice,time:now()})}catch(e){if(my===boardSeq)boardError.set(friendlyError(e))}finally{if(my===boardSeq)boardBusy.set(false)}},
    ask(text){const t=String(text??'').trim().slice(0,MAX_TEXT);if(!t)return Promise.resolve(false);return run(msgs=>({messages:buildHistory(msgs)}),t)},
    /** « ما فهمتنيش » : la même question, comprise autrement. La mauvaise réponse est remplacée. */
    again(id){if(get(busy))return Promise.resolve(false);const l=get(chat),at=l.findIndex(m=>m.id===id&&m.role==='user');if(at<0)return Promise.resolve(false);const old=l[at+1],last=at+2>=l.length;
      if(!last){const text=l[at].text;return run(msgs=>({messages:buildHistory(msgs),again:true,wrong:old?.understood||''}),text)}
      chat.set(l.slice(0,at+1));return run(msgs=>({messages:buildHistory(msgs),again:true,wrong:old?.understood||''}),null).then(ok=>{if(ok)chat.update(a=>a.map((m,i)=>i===a.length-1?{...m,retried:true}:m));return ok})},
    morningReport(){return run(()=>({action:'morning_report'}),'تقرير الصباح')},
    /** Suite donnée à une opération préparée : le modèle la lit à la question suivante. */
    noteAction(c,what){chat.update(a=>a.map(m=>m.segments?.some(s=>s.type==='action'&&s.request===c.request)?{...m,memory:`[operation ${c.kind} ${c.name} ${c.amount??c.note}: ${what}]\n${m.memory||''}`}:m))},
    /** Arrête la question en cours et la retire, sans perdre la discussion. */
    cancel(){if(!get(busy))return;epoch++;busy.set(false);progress.set(null);chat.update(m=>m.at(-1)?.role==='user'?m.slice(0,-1):m)},
    /** Efface la discussion (changement d'utilisateur, déconnexion ou bouton « مسح »). */
    reset(){epoch++;chat.set([]);busy.set(false);progress.set(null)},
    /** Lie la discussion à un utilisateur : un autre compte ne voit jamais la discussion du gérant. */
    bind(userId){if(owner!==userId){const first=owner===null;owner=userId;this.reset();if(!first){boardSeq++;board.set(null);boardBusy.set(false);this.loadBoard()}}},
  };
}

/** Réponse libre de Claude : flux d'événements du serveur, le dernier porte la réponse. */
export async function readStream(response,onEvent){
  const reader=response.body.getReader(),dec=new TextDecoder();let buf='';
  for(;;){
    const {value,done}=await reader.read();buf+=dec.decode(value||new Uint8Array(),{stream:!done});
    let i;while((i=buf.indexOf('\n\n'))>=0){
      const line=buf.slice(0,i).split('\n').filter(l=>l.startsWith('data: ')).map(l=>l.slice(6)).join('');buf=buf.slice(i+2);if(!line)continue;
      const v=JSON.parse(line);if(v.t==='done')return v.data;if(v.t==='error')throw new Error(v.error);onEvent?.(v);
    }
    if(done)throw new Error('انقطع الاتصال قبل اكتمال الجواب، أعد المحاولة');
  }
}
/** Outil réellement utilisé par le serveur -> plaque allumée à l'écran. */
export const TOOL_NODES={get_overview:'orders debt team meters roll cash',get_orders:'orders debt',get_client_debts:'debt',get_attendance:'team',get_team:'team',get_payroll:'team cash',get_treasury:'cash',get_suppliers:'cash',get_yalidine:'orders cash',get_profit:'cash meters',get_margins:'debt meters',get_prices:'orders',compare_production:'meters',calculate:'',propose_action:'cash',query_db:'meters roll'};
const TOOL_TEXT={get_overview:'يقرأ الورشة كاملة',get_orders:'يقرأ الطلبات',get_client_debts:'يحسب ديون الزبائن',get_attendance:'يقرأ البصمات',get_team:'يقارن بين العمال',get_payroll:'يحسب الأجور',get_treasury:'يفتح دفتر الصندوق',get_suppliers:'يراجع الموردين',get_yalidine:'يتتبع طرود Yalidine',get_profit:'يحسب النتيجة',get_margins:'يقارن الهوامش',get_prices:'يقرأ الأسعار',compare_production:'يقارن الإنتاج',calculate:'يحسب بدقة',propose_action:'يحضّر العملية',query_db:'يبحث في الإنتاج والمخزون'};
export function progressView(p){
  if(!p)return {step:0,title:'',nodes:''};
  if(p.phase==='check')return {step:3,title:'يتأكد من كل رقم',nodes:''};
  if(p.phase==='read')return {step:p.reads>p.tools.length?2:1,title:TOOL_TEXT[p.tools[0]]||'يقرأ البيانات',nodes:[...new Set(p.tools.flatMap(t=>(TOOL_NODES[t]||'').split(' ')))].filter(Boolean).join(' ')};
  return {step:0,title:'يفهم سؤالك',nodes:''};
}
