// Repère les ouvriers et les clients cités dans une phrase, à partir des listes que le gérant a déjà le droit de lire.
import {bare} from './text.js';import {alike,isLetter,joined,near,norm,soft} from './names.js';
const cache=new WeakMap();
// Mots de métier portés par beaucoup de clients : seuls, ils ne désignent personne.
const TRADE=new Set(['dizain','print','pub','graphic','grafic','graphik','grafik','grafikoue','graphikoue','kom','kommunikation','agensi','agense','atelier','sarl','eurl','prod','team','mail','projekt']);
/** Prépare une liste [{name,kind:'W'|'C',job?}] une seule fois. */
function index(people){let x=cache.get(people);if(!x){x=people.map(p=>{const all=norm(p.name).split(' ').filter(Boolean),i=all.findIndex(w=>w.length===1);return {p,words:all,one:[joined(all),i>=0&&all[i+1]?.length>2?joined(all.slice(i,i+2)):'',...all.map((w,j)=>/^abe?d(?:el)?$/.test(w)&&all[j+1]?w+all[j+1]:'')].filter(w=>w.length>5)}}).filter(e=>e.words.some(w=>w.length>1));cache.set(people,x)}return x}
const forms=w=>{const l=[w];if(/^[لوبفنك][\u0600-\u06ff]{3,}$/.test(w))l.push(w.slice(1));if(/^لل[\u0600-\u06ff]{3,}$/.test(w))l.push(w.slice(2));if(/^(?:l|n|d|w|li|ta3|nta3)-?[a-z]{4,}$/.test(w))l.push(w.replace(/^(?:nta3|ta3|li|[lndw])-?/,''));return l};
const score=(a,b)=>a.length<3||b.length<3?(a.length>1&&soft(a)===soft(b)?.8:0):near(a,b);
/** Remplace les noms par une étiquette. `known` : mots courants, qui ne sont jamais pris pour un nom approché. */
export function tagNames(tokens,people,known){
  const idx=index(people),hits=[];
  tokens.forEach((t,i)=>{
    if(t.k)return;const usual=known.has(bare(t.w))||known.has(t.w);
    for(const f of forms(t.w)){const n=norm(f);if(!n)continue;
      for(const e of idx)e.one.forEach(w=>{if(!usual&&n.length>5&&near(n,w)>=.85&&!e.words.some(x=>x.length>2&&alike(n,x)>=alike(n,w)))hits.push({i,e,j:0,s:.9,f,usual,n:2})});
      for(const e of idx)e.words.forEach((w,j)=>{if(w.length===1){if(isLetter(n,w))hits.push({i,e,j,s:.8,f,usual,weak:true});return}const s=usual?(n===w&&w.length>3&&e.words.length===1?1:0):score(n,w);if(s>=.8)hits.push({i,e,j,s:s-(f===t.w?0:.02),f,usual,weak:TRADE.has(w)})})}
    // « عبد الرؤوف », « شمس الدين » : un seul nom écrit en deux mots.
    const next=tokens[i+1];if(next&&!next.k&&t.w.length>2&&next.w.length>2&&(/^ال/.test(next.w)||!known.has(next.w))){const both=norm(t.w)+norm(next.w.replace(/^ال/,''));if(both.length>(/^عبد$/.test(t.w)?4:6))for(const e of idx)for(const w of [...e.words.filter(w=>w.length>6),...e.one])if(near(both,w)>=.85){hits.push({i,e,j:0,s:.9,f:t.w,usual},{i:i+1,e,j:0,s:.9,f:next.w,usual});break}}
  });
  // Un mot courant qui fait partie du nom (« la », « print ») compte s'il touche un mot sûr de la même personne.
  const by=new Map();for(const h of hits){const k=h.e;if(!by.has(k))by.set(k,new Map());const m=by.get(k),o=m.get(h.i);if(!o||o.s<h.s)m.set(h.i,h)}
  const spans=[];
  for(const [e,m] of by){const at=[...m.keys()].sort((a,b)=>a-b);let run=[at[0]];const flush=()=>{if(run.every(i=>m.get(i).weak)&&new Set(run.map(i=>m.get(i).j)).size<2)return;let from=run[0],to=run.at(-1);while(from>0&&!tokens[from-1].k&&e.words.some(w=>w===norm(tokens[from-1].w)))from--;while(to<tokens.length-1&&!tokens[to+1].k&&e.words.some(w=>w===norm(tokens[to+1].w)))to++;spans.push({e,from,to,n:run.reduce((a,i)=>a+(m.get(i).n||1),0)+(to-from+1-run.length)*.5,s:run.reduce((a,i)=>a+m.get(i).s,0)/run.length,raw:run.map(i=>m.get(i).f).join(' ')})};
    for(const i of at.slice(1)){if(i===run.at(-1)+1)run.push(i);else{flush();run=[i]}}flush()}
  spans.sort((a,b)=>b.n-a.n||b.s-a.s);
  const used=new Array(tokens.length).fill(null),found=[];
  for(const x of spans){let clash=null;for(let i=x.from;i<=x.to;i++)if(used[i])clash=used[i];
    if(!clash){const g={from:x.from,to:x.to,n:x.n,s:x.s,raw:x.raw,who:[x.e.p]};found.push(g);for(let i=x.from;i<=x.to;i++)used[i]=g}
    else if(x.n>=clash.n&&x.s>=clash.s-.06&&!clash.who.includes(x.e.p))clash.who.push(x.e.p)}
  const out=[],names=[];
  for(let i=0;i<tokens.length;i++){const g=used[i];if(!g){out.push(tokens[i]);continue}if(i===g.from){const kinds=new Set(g.who.map(p=>p.kind));names.push({raw:g.raw,who:g.who,sure:g.s});out.push({k:kinds.has('W')?'W':'C',alt:kinds.size>1,i:names.length-1})}}
  return {tokens:out,names};
}
