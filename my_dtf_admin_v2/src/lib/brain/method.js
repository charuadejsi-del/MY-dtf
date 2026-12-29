// Une méthode apprise de Claude : quelles lectures faire et comment calculer, écrites avec des étiquettes ($A, $W, $from…) à la place des valeurs.
// Rien n'est exécuté comme du code : un petit langage de calcul, lu ici, sur les seules données des lectures permises.
import {num,unit} from './answers.js';
export const READS=['get_overview','get_orders','get_client_debts','get_attendance','get_payroll','get_treasury','get_suppliers','get_yalidine','get_profit','get_margins','get_prices','compare_production'];
const TOK=/\s*(?:(\d+(?:\.\d+)?)|'([^']*)'|"([^"]*)"|(\$[A-Za-z][A-Za-z0-9]*)|([A-Za-z_][A-Za-z0-9_]*)|(==|!=|>=|<=|&&|\|\||[-+*/%<>()[\].,]))/y;
function lex(src){const out=[];TOK.lastIndex=0;const s=String(src);while(TOK.lastIndex<s.length){if(/^\s*$/.test(s.slice(TOK.lastIndex)))break;const at=TOK.lastIndex,m=TOK.exec(s);if(!m)throw new Error('syntaxe : '+s.slice(at,at+12));out.push(m[1]!=null?{n:+m[1]}:m[2]!=null?{s:m[2]}:m[3]!=null?{s:m[3]}:m[4]?{v:m[4].slice(1)}:m[5]?{id:m[5]}:{o:m[6]})}return out}
const RANK={'||':1,'&&':2,'==':3,'!=':3,'<':4,'>':4,'<=':4,'>=':4,'+':5,'-':5,'*':6,'/':6,'%':6};
const cache=new Map();
/** Texte -> arbre. */
export function parse(src){
  if(String(src).length>400)throw new Error('trop long');if(cache.has(src))return cache.get(src);const t=lex(src);let i=0;const is=o=>t[i]?.o===o,eat=o=>{if(!is(o))throw new Error('attendu '+o);i++};
  const prim=()=>{const x=t[i++];if(!x)throw new Error('fin');let e;if(x.n!=null)e={k:'n',v:x.n};else if(x.s!=null)e={k:'n',v:x.s};else if(x.v)e={k:'slot',v:x.v};else if(x.o==='-')return {k:'neg',a:prim()};else if(x.o==='('){e=expr(0);eat(')')}else if(x.o==='['){const l=[];while(!is(']')){l.push(expr(0));if(is(','))i++;else break}eat(']');e={k:'list',l}}
    else if(x.id){if(is('(')){i++;const l=[];while(!is(')')){l.push(expr(0));if(is(','))i++;else break}eat(')');e={k:'call',f:x.id,l}}else e={k:'id',v:x.id}}else throw new Error('inattendu '+x.o);
    for(;;){if(is('.')){i++;const n=t[i++]?.id;if(!n)throw new Error('champ');e={k:'get',a:e,n}}else if(is('[')){i++;const q=expr(0);eat(']');e={k:'at',a:e,q}}else return e}};
  const expr=min=>{let a=prim();while(t[i]?.o&&RANK[t[i].o]>min){const o=t[i++].o;a={k:'op',o,a,b:expr(RANK[o])}}return a};
  const e=expr(0);if(i<t.length)throw new Error('reste');cache.set(src,e);return e;
}
const one=x=>Array.isArray(x)?(x.length===1?one(x[0]):(()=>{throw new Error(x.length?'plusieurs':'vide')})()):x;
const n=x=>{x=one(x);const v=typeof x==='number'?x:typeof x==='string'&&x.trim()!==''?Number(x):NaN;if(!Number.isFinite(v))throw new Error('nombre');return v};
const list=x=>Array.isArray(x)?x:x==null?[]:[x],nums=x=>list(x).flat().filter(v=>v!=null).map(n);
const iso=d=>d.toISOString().slice(0,10),utc=s=>new Date(s+'T00:00:00Z');
const F={sum:a=>nums(a).reduce((x,y)=>x+y,0),count:a=>list(a).length,avg:a=>{const l=nums(a);if(!l.length)throw new Error('vide');return l.reduce((x,y)=>x+y,0)/l.length},min:(...a)=>Math.min(...a.flatMap(nums)),max:(...a)=>Math.max(...a.flatMap(nums)),round:(x,k=0)=>Math.round(n(x)*10**n(k))/10**n(k),ceil:x=>Math.ceil(n(x)-1e-9),floor:x=>Math.floor(n(x)+1e-9),abs:x=>Math.abs(n(x)),
  first:a=>{const l=list(a);if(!l.length)throw new Error('vide');return l[0]},top:(a,f,k=5)=>[...list(a)].sort((x,y)=>Number(y?.[f]??0)-Number(x?.[f]??0)).slice(0,n(k)),low:(a,f,k=5)=>[...list(a)].sort((x,y)=>Number(x?.[f]??0)-Number(y?.[f]??0)).slice(0,n(k)),join:(a,s='، ')=>list(a).slice(0,12).join(s),
  mins:x=>{const m=/^(\d{1,2}):(\d{2})$/.exec(one(x));if(!m)throw new Error('heure');return +m[1]*60+ +m[2]},clock:x=>{const v=Math.round(n(x));return `${Math.floor(v/60)}:${String(v%60).padStart(2,'0')}`}};
/** Évalue un arbre. env : {reads, values, slots, today, partial}. item : ligne en cours dans un filtre. */
function run(e,env,item){
  const go=x=>run(x,env,item);
  switch(e.k){
    case 'n':return e.v;case 'neg':return -n(go(e.a));case 'list':return e.l.map(go);
    case 'slot':{const v=env.slots[e.v];if(v==null)throw new Error('$'+e.v);return v}
    case 'id':if(e.v==='true')return true;if(e.v==='false')return false;if(item&&typeof item==='object'&&Object.hasOwn(item,e.v))return item[e.v];if(Object.hasOwn(env.values,e.v))return env.values[e.v];if(Object.hasOwn(env.reads,e.v))return env.reads[e.v];if(item)return null;throw new Error('inconnu '+e.v);
    case 'get':{const a=go(e.a);if(Array.isArray(a))return a.map(x=>x&&typeof x==='object'&&Object.hasOwn(x,e.n)?x[e.n]:null);if(a==null||typeof a!=='object'||!Object.hasOwn(a,e.n))throw new Error('champ '+e.n);const v=a[e.n];if(Array.isArray(v)&&env.partial.has(v))throw new Error('liste coupée');return v}
    case 'at':{const a=go(e.a);if(!Array.isArray(a))throw new Error('liste');if(e.q.k==='n'&&typeof e.q.v==='number')return a[e.q.v]??(()=>{throw new Error('vide')})();return a.filter(x=>run(e.q,env,x)===true)}
    case 'op':{if(e.o==='&&')return go(e.a)===true&&go(e.b)===true;if(e.o==='||')return go(e.a)===true||go(e.b)===true;const a=one(go(e.a)),b=one(go(e.b));
      if(e.o==='==')return a===b;if(e.o==='!=')return a!==b;if('<>'.includes(e.o[0])){if(a==null||b==null)return false;const s=typeof a==='string'&&typeof b==='string',x=s?a:n(a),y=s?b:n(b);return e.o==='<'?x<y:e.o==='>'?x>y:e.o==='<='?x<=y:x>=y}
      const x=n(a),y=n(b);if((e.o==='/'||e.o==='%')&&y===0)throw new Error('zéro');return e.o==='+'?x+y:e.o==='-'?x-y:e.o==='*'?x*y:e.o==='/'?x/y:x%y}
    case 'call':{const t=env.today,k=i=>e.l[i]?n(go(e.l[i])):0,shift=(s,d)=>iso(new Date(utc(s).getTime()+d*864e5)),mon=i=>{const d=utc(t);return new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+i,1))};
      if(e.f==='if')return go(e.l[0])===true?go(e.l[1]):go(e.l[2]);if(e.f==='today')return t;if(e.f==='day')return shift(t,k(0));if(e.f==='month_start')return iso(mon(k(0)));if(e.f==='month_end'){const x=iso(new Date(mon(k(0)+1).getTime()-864e5));return x>t?t:x}if(e.f==='week_start')return shift(t,-(utc(t).getUTCDay()+1)%7+7*k(0));if(e.f==='days')return Math.round((utc(one(go(e.l[1])))-utc(one(go(e.l[0]))))/864e5)+1;
      if(!Object.hasOwn(F,e.f))throw new Error('fonction '+e.f);return F[e.f](...e.l.map(go))}
  }
  throw new Error('nœud');
}
const uses=(e,out=new Set())=>{if(!e||typeof e!=='object')return out;if(e.k==='slot')out.add(e.v);for(const v of Object.values(e))if(v&&typeof v==='object')Array.isArray(v)?v.forEach(x=>uses(x,out)):uses(v,out);return out};
// Un chiffre écrit en dur serait faux demain : seules les constantes du calendrier et des pourcentages passent.
const CONST=v=>typeof v!=='number'||(v>=0&&v<=31)||[60,100,365,480,1440].includes(v);
const fixed=e=>{if(!e||typeof e!=='object')return true;if(e.k==='n'&&!CONST(e.v))return false;return Object.values(e).every(v=>!v||typeof v!=='object'||(Array.isArray(v)?v.every(fixed):fixed(v)))};
const HOLE=/\{([^{}]*)\}/g,holes=s=>[...String(s??'').matchAll(HOLE)].map(m=>m[1]);
const fill=(s,ev)=>String(s??'').replace(HOLE,(_,x)=>show(ev(x)));
const show=v=>{v=one(v);if(typeof v==='number')return num(v);if(typeof v==='string')return v;throw new Error('valeur')};
/** Tout ce qu'une méthode calcule, sous forme de textes à lire. */
const parts=m=>[...m.reads.flatMap(r=>r.input.map(x=>x.value)),...m.values.map(v=>v.expr),m.head.value,...holes(m.head.label),...m.lines.flatMap(holes),...(m.table?.length?[m.table[0].of,...m.table[0].cols.map(c=>c.value)]:[])];
/** Vérifie la forme ; rend les étiquettes utilisées, ou null si la méthode n'est pas acceptable. */
export function check(m,{names=[]}={}){
  try{
    if(!m?.ok||!Array.isArray(m.reads)||!m.reads.length||m.reads.length>5||m.values.length>16||m.lines.length>7||(m.table||[]).length>1)return null;
    if(m.reads.some(r=>!READS.includes(r.tool)||!/^[a-z][a-z0-9_]{0,11}$/.test(r.id)||r.input.length>8))return null;
    const all=JSON.stringify([m.reads,m.values,m.head,m.lines,m.table]);if(/\d{4}-\d{2}-\d{2}/.test(all)||names.some(x=>x&&x.length>3&&all.includes(x)))return null;
    if([m.head.label,...m.lines].some(t=>numbersOf(String(t).replace(HOLE,' ')).some(v=>!CONST(v))))return null;
    const u=new Set();for(const p of parts(m)){const e=parse(p);if(!fixed(e))return null;uses(e,u)}return u;
  }catch{return null}
}
/** Rejoue la méthode avec les données du moment. call(tool,input) -> {data}. */
export async function replay(m,{slots,today,call,lang='ar',sure=x=>x}){
  const env={reads:{},values:{},slots,today,partial:new WeakSet()},ev=x=>run(parse(x),env,null);
  const asks=m.reads.map(r=>{const input={};for(const {name,value} of r.input){const v=one0(ev(value));if(v!=null)input[name]=/^(?:worker|client)_name$/.test(name)?sure(String(v)):v}return {r,input}});
  const got=await Promise.all(asks.map(a=>call(a.r.tool,a.input,{lang})));
  got.forEach((g,i)=>{const d=g?.data;if(!d||g.error)throw new Error(g?.error||'lecture');if(d.name_match&&(!d.name_match.found?.length||d.name_match.several))throw new Error('nom');for(const [k,v] of Object.entries(d))if(Array.isArray(v)&&(v.length>=40||(d.truncated&&v.length>5)||(k==='orders'&&Number(d.total_count)>v.length)))env.partial.add(v);env.reads[m.reads[i].id]=d});
  for(const v of m.values)env.values[v.id]=ev(v.expr);
  const h=one(ev(m.head.value)),head={type:'head',value:typeof h==='number'?num(h):String(h),unit:lang==='ar'&&typeof h==='number'&&NOUNS[m.head.unit]?unit(h,NOUNS[m.head.unit]):String(m.head.unit||''),label:fill(m.head.label,ev)};
  const lines=m.lines.map(l=>({raw:l,text:fill(l,ev)})),t=m.table?.[0];
  let table=null;if(t){const rows=list(ev(t.of)).slice(0,30);if(rows.length)table={type:'table',title:String(t.title||''),cols:t.cols.map(c=>({label:c.label,unit:['da','m','h','pct'].includes(c.unit)?c.unit:'text'})),rows:rows.map(x=>t.cols.map(c=>{const v=one(run(parse(c.value),env,x));return typeof v==='number'?(['da','m','h','pct'].includes(c.unit)?Math.round(v*100)/100:num(v)):v==null?null:String(v)}))}}
  return {main:h,head,lines,table,inputs:asks.map(a=>a.input)};
}
const NOUNS={طلبية:'o',طلبيات:'o',عامل:'w',عمال:'w',زبون:'c',زبائن:'c',يوم:'d',أيام:'d'};
const one0=x=>Array.isArray(x)?x:one(x);
/** La période demandée est-elle vraiment celle qui a été lue ? Sinon « le mois dernier » recevrait les chiffres de ce mois. */
export const covers=(inputs,slots,today)=>{if(!slots.from)return true;const v=inputs.flatMap(x=>Object.values(x)).flat().map(String);return v.includes(slots.from)&&(slots.to===today||slots.to===slots.from||v.includes(slots.to))};
/** Tous les nombres d'un texte : « 1 250,5 », « 12 % », « 3:30 » en minutes et tel quel. */
export function numbersOf(s){const t=String(s??'').replace(/[\u2066-\u2069]/g,'').replace(/(\d)[ \u00a0\u202f](?=\d{3}(?!\d))/g,'$1').replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d));return [...t.matchAll(/\d+(?:[.,]\d+)?/g)].map(m=>Number(m[0].replace(',','.')))}
const near=(a,b)=>Math.abs(a-b)<=Math.max(.6,Math.abs(b)*.01);
/** La méthode rejouée dit-elle la même chose que la réponse de Claude ? Rend les phrases dont chaque nombre s'y retrouve, ou null. */
export function agrees(out,answer,slots={}){
  const said=numbersOf(answer),known=Object.values(slots).filter(v=>typeof v==='number');
  if(typeof out.main==='number'?!said.some(a=>near(Math.abs(out.main),a)):!String(answer).includes(String(out.main)))return null;
  return out.lines.filter(l=>{const fixed=numbersOf(l.raw.replace(HOLE,' '));return numbersOf(l.text).every(v=>fixed.includes(v)||known.some(k=>near(v,k))||said.some(a=>near(v,a)))}).map(l=>l.raw);
}
/** Forme des données pour Claude : les champs, avec un ou deux exemples par liste. */
export function shape(d,depth=0){if(Array.isArray(d))return d.length?[...d.slice(0,depth?1:2).map(x=>shape(x,depth+1)),...(d.length>2?[`… ${d.length} rows`]:[])]:[];if(d&&typeof d==='object')return Object.fromEntries(Object.entries(d).filter(([k])=>!['note','meaning'].includes(k)).slice(0,40).map(([k,v])=>[k,depth>4?'…':shape(v,depth+1)]));return typeof d==='string'?d.slice(0,60):d}
