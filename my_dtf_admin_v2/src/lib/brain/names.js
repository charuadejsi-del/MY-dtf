// Reconnaît un nom malgré l'orthographe et l'alphabet : « وليد », « Walide » et « walid » désignent la même personne. (Même règle que le serveur.)
const AR={'ا':'a','أ':'a','إ':'i','آ':'a','ب':'b','ت':'t','ث':'t','ج':'j','ح':'h','خ':'kh','د':'d','ذ':'d','ر':'r','ز':'z','س':'s','ش':'ch','ص':'s','ض':'d','ط':'t','ظ':'d','ع':'','غ':'gh','ف':'f','ق':'k','ك':'k','ل':'l','م':'m','ن':'n','ه':'h','و':'ou','ي':'i','ى':'a','ة':'a','ء':'','ئ':'i','ؤ':'ou','ڨ':'g','پ':'p','ڤ':'v'};
export function norm(s){
  return String(s??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\u064b-\u0652\u0640]/g,'').normalize('NFC')
    .replace(/(?<!لل)ه(?![\u0600-\u06ff])/g,'ة').replace(/(?<![\u0600-\u06ff])[اأ]و(?=[\u0600-\u06ff])/g,'o').replace(/(?<![\u0600-\u06ff])[وي](?=[\u0600-\u06ff])/g,c=>c==='و'?'w':'y').replace(/(?<![\u0600-\u06ff])ع/g,'a').replace(/[\u0600-\u06ff]/g,c=>AR[c]??'')
    .replace(/(?<=[a-z])3|3(?=[a-z])/g,'').replace(/(?<=[a-z])7|7(?=[a-z])/g,'h').replace(/(?<=[a-z])9|9(?=[a-z])/g,'k')
    .replace(/design/g,'dizain').replace(/sh/g,'ch').replace(/dj/g,'j').replace(/ph/g,'f').replace(/q/g,'k').replace(/c(?=[eiy])/g,'s').replace(/c(?!h)/g,'k').replace(/(?<=[a-z])y/g,'i').replace(/(?<=[a-z])w/g,'ou').replace(/[^a-z0-9]+/g,' ').trim();
}
/** Charpente du nom : première lettre (toute voyelle = A) puis consonnes. « walid » et « وليد » ont la même. */
const bones=t=>(/^[aeiou]/.test(t)?'A':'')+t.replace(/[aeiou]/g,'').replace(/(.)\1+/g,'$1');
function dist(a,b){let p=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){const q=[i];for(let j=1;j<=b.length;j++)q[j]=Math.min(p[j]+1,q[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));p=q}return p[b.length]}
/** Un nom français dicté en arabe : « برانت » = print, « فيزيون » = vision. L'arabe n'a ni p ni v, et la dictée confond s et z, g et k. */
export const soft=n=>n.replace(/p/g,'b').replace(/v/g,'f').replace(/z/g,'s').replace(/gh?/g,'k').replace(/ou/g,'o').replace(/e/g,'i').replace(/(.)\1+/g,'$1');
/** Lettres dites à voix haute, telles que la dictée les écrit : « بي » = B, « اي » = I ou E. */
const SAID={a:'a',b:'bi b',c:'si',d:'di',e:'i ai a',f:'af if',g:'ji',h:'ach ich',i:'i ai',j:'ji',k:'ka si',l:'al il',m:'am im',n:'an in',o:'o ao',p:'bi',q:'ki',r:'ar ir',s:'as is',t:'ti',u:'i io',v:'fi',w:'doblfi dablio',x:'iks',y:'i',z:'sad sid'};
export const isLetter=(n,l)=>n===l||(SAID[l]||'').split(' ').includes(soft(n));
/** « Zed Print » dit d’un seul trait : « زادبرانت ». */
export const joined=words=>{const l=words.map(w=>w.length===1?(SAID[w]||w).split(' ')[0]:w);return l.length>1&&l.length<4?l.join(''):''};
/** Part de lettres communes, sans compter p/b, s/z, g/k. */
export const alike=(a,b)=>{const p=soft(a),q=soft(b);return 1-dist(p,q)/Math.max(p.length,q.length,1)};
/** Ressemblance de deux mots déjà normalisés, de 0 à 1. */
export function near(a,b){
  if(a===b)return 1;const x=bones(a),y=bones(b),p=soft(a),q=soft(b);if(p===q&&p.length>5)return .92;const same=1-dist(p,q)/Math.max(p.length,q.length);
  // Charpente courte (« karim », « karima ») : les voyelles doivent aussi se ressembler.
  if(x===y&&(x.length>3||(x.length===3&&same>=.62)||(x.length===2&&p.length>2&&q.length>2&&dist(p,q)<=1)))return x.length>2?.9:.8;
  if(a.length<4||b.length<4)return 0;const r=1-dist(a,b)/Math.max(a.length,b.length);if(r>=.85)return r*.95;
  if(p===q)return .88;const cut=t=>t.replace(/^A(?=s)/,''),u=cut(bones(p)),v=cut(bones(q));if(u===v&&(u.length>3||(u.length===3&&same>=.62)))return .85;
  return Math.max(r>=.7?r*.95:0,p.length>5&&q.length>5&&p[0]===q[0]&&same>=.8?.8:0);
}
