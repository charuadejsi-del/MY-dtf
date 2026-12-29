// Reconnaît un nom malgré l'orthographe et l'alphabet : « وليد », « Walide » et « walid » désignent la même personne. (Même règle que le serveur.)
const AR={'ا':'a','أ':'a','إ':'i','آ':'a','ب':'b','ت':'t','ث':'t','ج':'j','ح':'h','خ':'kh','د':'d','ذ':'d','ر':'r','ز':'z','س':'s','ش':'ch','ص':'s','ض':'d','ط':'t','ظ':'d','ع':'','غ':'gh','ف':'f','ق':'k','ك':'k','ل':'l','م':'m','ن':'n','ه':'h','و':'ou','ي':'i','ى':'a','ة':'a','ء':'','ئ':'i','ؤ':'ou','ڨ':'g','پ':'p','ڤ':'v'};
export function norm(s){
  return String(s??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\u064b-\u0652\u0640]/g,'').normalize('NFC')
    .replace(/(?<!لل)ه(?![\u0600-\u06ff])/g,'ة').replace(/(?<![\u0600-\u06ff])[وي](?=[\u0600-\u06ff])/g,c=>c==='و'?'w':'y').replace(/(?<![\u0600-\u06ff])ع/g,'a').replace(/[\u0600-\u06ff]/g,c=>AR[c]??'')
    .replace(/(?<=[a-z])3|3(?=[a-z])/g,'').replace(/(?<=[a-z])7|7(?=[a-z])/g,'h').replace(/(?<=[a-z])9|9(?=[a-z])/g,'k')
    .replace(/sh/g,'ch').replace(/dj/g,'j').replace(/ph/g,'f').replace(/q/g,'k').replace(/c(?=[eiy])/g,'s').replace(/c(?!h)/g,'k').replace(/(?<=[a-z])y/g,'i').replace(/(?<=[a-z])w/g,'ou').replace(/[^a-z0-9]+/g,' ').trim();
}
/** Charpente du nom : première lettre (toute voyelle = A) puis consonnes. « walid » et « وليد » ont la même. */
const bones=t=>(/^[aeiou]/.test(t)?'A':'')+t.replace(/[aeiou]/g,'').replace(/(.)\1+/g,'$1');
function dist(a,b){let p=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){const q=[i];for(let j=1;j<=b.length;j++)q[j]=Math.min(p[j]+1,q[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));p=q}return p[b.length]}
/** Ressemblance de deux mots déjà normalisés, de 0 à 1. */
export function near(a,b){
  if(a===b)return 1;const x=bones(a),y=bones(b);if(x.length>=3&&x===y)return .9;
  if(a.length<4||b.length<4)return 0;const r=1-dist(a,b)/Math.max(a.length,b.length);return r>=.7?r*.95:0;
}
