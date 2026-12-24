// Assistant du gérant : logique pure (sans dépendance à Supabase) pour pouvoir la tester.
// L'historique reste dans la mémoire du navigateur (jamais stocké en base ni dans localStorage).
import {writable,get} from 'svelte/store';

export const MAX_HISTORY=12;
export const MAX_TEXT=4000;

const ESC={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
export const escapeHtml=s=>String(s??'').replace(/[&<>"']/g,c=>ESC[c]);
const inline=s=>escapeHtml(s).replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>');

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
export function formatValue(v,unit='text'){
  if(v===null||v===undefined||v==='')return '—';
  if(unit==='text'||unit==='status')return String(v);
  const n=Number(v);if(!Number.isFinite(n))return String(v);
  const d=n.toLocaleString('fr-FR',{maximumFractionDigits:2}).replace(/[\u202f\u00a0]/g,' ').replace(',','.');
  return L+d+R+({da:' دج',m:' م',h:' سا',pct:'%'}[unit]||'');
}
export const barWidth=(v,max)=>max>0?Math.max(1,Math.round(Math.abs(Number(v)||0)/max*100)):0;
/** Sens d'un texte entier : une réponse française contenant « دج » reste de gauche à droite. */
export function textDir(t){const s=String(t??''),ar=(s.match(/[\u0600-\u06ff]/g)||[]).length,la=(s.match(/[a-zà-ÿ]/gi)||[]).length;return ar*2>=la?'rtl':'ltr'}
const cardLines=b=>b.type==='order'?[`الطلب ${b.code} · ${b.client}`,`السعر ${formatValue(b.price,'da')} · المدفوع ${formatValue(b.paid,'da')} · دين الزبون ${formatValue(b.debt,'da')}`+(b.at_carrier>0?` · عند Yalidine ${formatValue(b.at_carrier,'da')}`:'')+(b.undelivered_due>0?` · يُدفع عند التسليم ${formatValue(b.undelivered_due,'da')}`:'')]
  :b.type==='kpis'?[b.title,...b.items.map(i=>`- ${i.label}: ${formatValue(i.value,i.unit)}`)]
  :b.type==='alerts'?[b.title,...b.items.map(i=>`- ${i.text}`)]
  :b.type==='bars'?[b.title,...b.items.map(i=>`- ${i.label}: ${formatValue(i.value,b.unit)}`)]
  :b.type==='table'?[b.title,...b.rows.map(r=>'- '+r.map((v,j)=>`${b.cols[j].label}: ${formatValue(v,b.cols[j].unit)}`).join(' · '))]:[];
export const plainAnswer=m=>(m.segments||[]).map(b=>b.type==='text'?b.text.replace(/\*\*/g,''):cardLines(b).join('\n')).join('\n\n');
export function answerHtml(m){
  const part=b=>b.type==='text'?`<div dir="${textDir(b.text)}">${renderText(b.text)}</div>`:b.type==='table'?`<h3>${escapeHtml(b.title)}</h3><table><tr>${b.cols.map(c=>`<th>${escapeHtml(c.label)}</th>`).join('')}</tr>${b.rows.map(r=>`<tr>${r.map((v,j)=>`<td>${escapeHtml(formatValue(v,b.cols[j].unit))}</td>`).join('')}</tr>`).join('')}</table>`
    :(([h,...x])=>`<h3>${escapeHtml(h)}</h3><ul>${x.map(l=>`<li>${escapeHtml(l.replace(/^- /,''))}</li>`).join('')}</ul>`)(cardLines(b));
  return `<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8"><title>debieb Graphic</title><style>body{font:13px/1.7 'Segoe UI',Tahoma,sans-serif;color:#111;margin:14mm}h3{font-size:15px;margin:14px 0 4px}table{width:100%;border-collapse:collapse}td,th{border:1px solid #bbb;padding:4px 7px;text-align:start}</style><h2>debieb Graphic — مساعد المدير</h2>${(m.segments||[]).map(part).join('')}</html>`;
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
  const board=writable(null),boardBusy=writable(false),boardError=writable('');let boardSeq=0;
  const now=()=>new Date().toLocaleTimeString('fr-FR',{timeZone:'Africa/Algiers',hour:'2-digit',minute:'2-digit'});
  let seq=0,owner=null,epoch=0;
  const add=m=>{const msg={id:++seq,at:Date.now(),...m};chat.update(a=>[...a,msg]);return msg};
  async function run(body,userText){
    if(get(busy))return false;
    const my=epoch;busy.set(true);
    if(userText)add({role:'user',text:userText});
    try{
      const data=await invoke(body(get(chat)));
      if(my!==epoch)return false;
      const reply=String(data?.reply||'').trim()||'لا يوجد جواب.';
      add({role:'assistant',text:reply,segments:Array.isArray(data?.segments)&&data.segments.length?data.segments:[{type:'text',text:reply}],suggestions:data?.suggestions||[],memory:data?.memory||'',time:now(),usage:data?.usage||null});
      return true;
    }catch(e){
      if(my===epoch)add({role:'assistant',error:true,text:friendlyError(e)});
      return false;
    }finally{if(my===epoch)busy.set(false)}
  }
  return {
    chat,busy,board,boardBusy,boardError,
    /** Tableau de bord : lecture directe, sans IA (aucun coût). */
    async loadBoard(){const my=++boardSeq;boardBusy.set(true);boardError.set('');try{const d=await invoke({action:'overview'});if(my===boardSeq)board.set({cards:d?.cards||[],time:now()})}catch(e){if(my===boardSeq)boardError.set(friendlyError(e))}finally{if(my===boardSeq)boardBusy.set(false)}},
    ask(text){const t=String(text??'').trim().slice(0,MAX_TEXT);if(!t)return Promise.resolve(false);return run(msgs=>({messages:buildHistory(msgs)}),t)},
    morningReport(){return run(()=>({action:'morning_report'}),'تقرير الصباح')},
    /** Efface la discussion (changement d'utilisateur, déconnexion ou bouton « مسح »). */
    reset(){epoch++;chat.set([]);busy.set(false)},
    /** Lie la discussion à un utilisateur : un autre compte ne voit jamais la discussion du gérant. */
    bind(userId){if(owner!==userId){const first=owner===null;owner=userId;this.reset();if(!first){boardSeq++;board.set(null);boardBusy.set(false);this.loadBoard()}}},
  };
}
