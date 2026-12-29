// Apprentissage de debieb AI : node brain/train.mjs → src/lib/brain/model.bin
// Les phrases de phrases.mjs sont développées au hasard, abîmées comme le fait un clavier de téléphone, puis un classifieur linéaire apprend l'intention.
import fs from 'node:fs';
import {M,P} from './phrases.mjs';import {WORDS} from './words.mjs';import {PHRASE} from '../src/lib/brain/phrases.js';import {clean} from '../src/lib/brain/text.js';import {BUCKETS,features} from '../src/lib/brain/model.js';
let seed=7;const rnd=()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296};
const pick=l=>l[Math.floor(rnd()*l.length)];
export function expand(t){
  let g=0;while(/\$[a-zA-Z]+/.test(t)&&g++<9)t=t.replace(/\$([a-zA-Z]+)/g,(m,k)=>{if(!(k in M))throw new Error('fragment inconnu '+m);return M[k]});
  g=0;while(/[[(]/.test(t)){if(g++>300)throw new Error('parenthèses : '+t);
    const next=t.replace(/\(([^()[\]]*)\)|\[([^()[\]]*)\]/,(m,a,b)=>a!==undefined?pick(a.split('|')):rnd()<.45?b:'');if(next===t)throw new Error('gabarit : '+t);t=next}
  return t.replace(/\s+/g,' ').trim();
}
const NEAR={ط:'ت',ت:'ط',ض:'د',ذ:'د',ظ:'ض',ث:'ت',ص:'س',س:'ص',ق:'ك',ه:'ا',ا:'ه',ي:'ى'};
function typo(w){
  if(w.length<4||/\d/.test(w))return w;const k=1+Math.floor(rnd()*(w.length-1)),r=rnd();
  if(r<.3)return w.slice(0,k)+w.slice(k+1);if(r<.5&&k<w.length-1)return w.slice(0,k)+w[k+1]+w[k]+w.slice(k+2);if(r<.65)return w.slice(0,k)+w[k]+w.slice(k);
  if(NEAR[w[k]])return w.slice(0,k)+NEAR[w[k]]+w.slice(k+1);const v='aeiou';if(v.includes(w[k]))return w.slice(0,k)+pick([...v])+w.slice(k+1);return w;
}
/** Gabarit développé -> mots et étiquettes, comme `read` les rend. */
export function toTokens(s,noise=0){
  const out=[];for(const raw of s.split(' ')){
    if(/^[NALTUPQWC]$/.test(raw)){let k=raw;if(noise&&'NALT'.includes(k)&&rnd()<.22)k='Q';out.push({k,i:0});continue}
    for(let w of clean(raw).split(/[^\p{L}\p{N}]+/u)){if(!w)continue;if(noise&&rnd()<noise)w=typo(w);if(noise&&rnd()<.03)continue;out.push({w})}
  }return out;
}
/** Les phrases que debieb AI propose lui-même : il doit les reconnaître à coup sûr. */
const own=l=>PHRASE[l]?[false,true].flatMap(f=>[{},{codes:['N'],worker:'W',client:'C'},{codes:['N','N'],worker:'W',client:'C',amount:'A',len:'L',time:'T',minutes:'U',serviceName:'UV DTF'},{codes:['N'],worker:'W',client:'C',amount:'A',sign:-1}].map(s=>PHRASE[l](s,f).replace(/A (?:دج|DA)/g,'A').replace(/L (?:متر|m)(?![a-z])/g,'L').replace(/U (?:دقيقة|minutes)/g,'U').replace(/’/g,' '))):[];
if(process.argv[1]?.endsWith('train.mjs')){
  const PER=+process.env.PER||1700,EPOCHS=+process.env.EPOCHS||9,labels=Object.keys(P),X=[],Y=[],held=[],seen=new Set();
  labels.forEach((l,c)=>{const T=P[l].split('\n').filter(x=>x.trim()),O=own(l);for(let n=0;n<PER;n++){const t=O.length&&n%12===5?toTokens(O[(n-5)/12%O.length],n%24===5?.05:0):toTokens(expand(T[n%T.length]),n%3?.07:0);if(!t.length)continue;(rnd()<.02?held:X).push(features(t));if(X.length>Y.length)Y.push(c);else held.at(-1).y=c}});
  const K=labels.length,W=new Float32Array(K*BUCKETS),G=new Float32Array(K*BUCKETS),AV=new Float32Array(K*BUCKETS),LAST=3,B=new Float32Array(K),t0=Date.now();
  const order=X.map((_,i)=>i),s=new Float64Array(K);let lr=.55;
  for(let e=0;e<EPOCHS;e++){
    for(let i=order.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[order[i],order[j]]=[order[j],order[i]]}
    let loss=0,ok=0;
    for(const n of order){
      const {i,v}=X[n],y=Y[n];let top=-1e9,arg=0;
      for(let c=0;c<K;c++){let x=B[c];const o=c*BUCKETS;for(let j=0;j<i.length;j++)x+=W[o+i[j]]*v[j];s[c]=x;if(x>top){top=x;arg=c}}
      let z=0;for(let c=0;c<K;c++){s[c]=Math.exp(s[c]-top);z+=s[c]}ok+=arg===y;loss-=Math.log(s[y]/z+1e-12);
      for(let c=0;c<K;c++){const g=s[c]/z-(c===y?.94+.06/K:.06/K);if(Math.abs(g)<1e-4)continue;const o=c*BUCKETS;B[c]-=lr*.02*g;for(let j=0;j<i.length;j++){const k=o+i[j],q=g*v[j];G[k]+=q*q;W[k]-=lr*(q+2e-6*W[k])/Math.sqrt(1e-3+G[k])}}
    }
    console.log(`époque ${e+1} : ${(ok/X.length*100).toFixed(2)} % · perte ${(loss/X.length).toFixed(4)} · ${Math.round((Date.now()-t0)/1000)} s`);lr*=.82;
    // Moyenne des derniers passages : le résultat ne dépend plus de l'ordre des phrases.
    if(e>=EPOCHS-LAST)for(let j=0;j<W.length;j++)AV[j]+=W[j]/LAST;
  }
  W.set(AV);
  const scale=[],q=new Int8Array(K*BUCKETS);
  for(let c=0;c<K;c++){let m=0;for(let j=0;j<BUCKETS;j++)m=Math.max(m,Math.abs(W[c*BUCKETS+j]));scale[c]=m/127;for(let j=0;j<BUCKETS;j++)q[c*BUCKETS+j]=Math.round(W[c*BUCKETS+j]/scale[c])}
  let good=0;for(const h of held){let b=-1e9,a=0;for(let c=0;c<K;c++){let x=B[c];for(let j=0;j<h.i.length;j++)x+=q[c*BUCKETS+h.i[j]]*scale[c]*h.v[j];if(x>b){b=x;a=c}}good+=a===h.y}
  console.log(`phrases ${X.length} · gardées à part ${held.length} : ${(good/held.length*100).toFixed(2)} %`);
  const head=Buffer.from(JSON.stringify({labels,buckets:BUCKETS,scale:scale.map(x=>+x.toPrecision(6)),bias:Array.from(B,x=>+x.toPrecision(6)),trained:X.length,words:WORDS.join(' ')})),pad=Buffer.alloc((4-head.length%4)%4,32),len=Buffer.alloc(4);len.writeUInt32LE(head.length+pad.length);
  fs.writeFileSync(new URL('../src/lib/brain/model.bin',import.meta.url),Buffer.concat([len,head,pad,Buffer.from(q.buffer)]));
}
