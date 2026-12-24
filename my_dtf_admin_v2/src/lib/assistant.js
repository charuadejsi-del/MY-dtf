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

/** Historique envoyé au serveur : texte seul, borné, commence par un message du gérant. */
export function buildHistory(messages){
  const rows=(messages||[]).filter(m=>m&&!m.error&&!m.pending&&(m.role==='user'||m.role==='assistant')&&typeof m.text==='string'&&m.text.trim())
    .map(m=>({role:m.role,content:m.text.trim().slice(0,MAX_TEXT)})).slice(-MAX_HISTORY);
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
  let seq=0,owner=null,epoch=0;
  const add=m=>{const msg={id:++seq,at:Date.now(),...m};chat.update(a=>[...a,msg]);return msg};
  async function run(body,userText){
    if(get(busy))return false;
    const my=epoch;busy.set(true);
    if(userText)add({role:'user',text:userText});
    try{
      const data=await invoke(body(get(chat)));
      if(my!==epoch)return false;
      add({role:'assistant',text:String(data?.reply||'').trim()||'لا يوجد جواب.',usage:data?.usage||null});
      return true;
    }catch(e){
      if(my===epoch)add({role:'assistant',error:true,text:friendlyError(e)});
      return false;
    }finally{if(my===epoch)busy.set(false)}
  }
  return {
    chat,busy,
    ask(text){const t=String(text??'').trim().slice(0,MAX_TEXT);if(!t)return Promise.resolve(false);return run(msgs=>({messages:buildHistory(msgs)}),t)},
    morningReport(){return run(()=>({action:'morning_report'}),'تقرير الصباح')},
    /** Efface la discussion (changement d'utilisateur, déconnexion ou bouton « مسح »). */
    reset(){epoch++;chat.set([]);busy.set(false)},
    /** Lie la discussion à un utilisateur : un autre compte ne voit jamais la discussion du gérant. */
    bind(userId){if(owner!==userId){owner=userId;this.reset()}},
  };
}
