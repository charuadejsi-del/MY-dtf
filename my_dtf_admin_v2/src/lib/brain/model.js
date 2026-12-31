// Le modèle de debieb AI : un classifieur appris sur nos phrases (brain/train.mjs), exécuté dans la page. Aucun appel à un service extérieur.
import {bare} from './text.js';
export const BUCKETS=16384;
const hash=s=>{let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}h^=h>>>15;h=Math.imul(h,2246822519);h^=h>>>13;return (h>>>0)%BUCKETS};
// Le même sens dit autrement : « خدام », « عامل » et « ouvrier » comptent pour un seul mot.
const SAME={عامل:'خدام موظف خداما امبلوايي اوفريي travailleur ouvrier employe employeur khedam khdam 3amel',عمال:'خدامين خدامه موظفين travailleurs ouvriers employes employeurs khedamin 3omal',طلبيه:'كوموند كوماند كماند كومند كوموندا commande comande cmd talabiya lakoumande',طلبيات:'طلبات كوموندات كوماندات كوموندز commandes talabiyat',زبون:'كليون كليان client cliente klyan',زبائن:'زباين كليانات clients klyanat',machine:'ماشين ماشينه ماكينه مكينه اله makina machina',machines:'ماشينات ماكينات مكينات الات',رساله:'ميساج مساج ميساجات message msg sms risala',متراج:'ميتراج ميطراج مطراج metrage mettrage mitraj metraj',ملف:'فيشي فيشيه fichier fishier',ملفات:'فيشيات فيشيي fichiers',دين:'كريدي credit dette kridi deyn',ديون:'كريديات credits dettes dyoun',مكافاه:'بريم بونيس بونوس prime bonus recompense',عقوبه:'سانكسيون بيناليتي sanction penalite',انذار:'افيرتيسمون افارتيسمون avertissement',تسبيق:'افونس لافونس avance acompte tesbi9',ساعات:'سوايع heures sa3at',فايده:'فائده بينيفيس benefice',روتار:'روطار retard',سمانه:'اسبوع semaine simana smana',بصمه:'بوانتاج pointage',تصميم:'ديزاين design',مصمم:'ديزاينر دزاينر انفوغراف designer infographe graphiste desginer'};
const SYN=new Map(Object.entries(SAME).flatMap(([k,l])=>l.split(' ').map(x=>[x,k])));
/** Darija écrite en lettres latines : mêmes sons, mêmes traits. */
const latin=w=>w.replace(/ph/g,'f').replace(/qu/g,'k').replace(/[cq]/g,'k').replace(/kh/g,'5').replace(/kh|ch|sh/g,'x').replace(/ou/g,'u').replace(/y/g,'i').replace(/(.)\1+/g,'$1');
/** Mots et étiquettes -> traits pondérés, longueur 1. */
export function features(tokens){
  const f=new Map(),add=(k,v)=>{const i=hash(k);f.set(i,(f.get(i)||0)+v)};
  const words=[];let last='';
  for(const t of tokens){let w=t.k?'‹'+t.k:bare(t.w);w=SYN.get(w)||w;if(t.k&&w===last)continue;words.push(w);last=w}
  words.forEach((w,i)=>{
    if(w[0]==='‹'){add('t'+w,1)}
    else{
      add('w'+w,1);const x=/^[a-z0-9]+$/.test(w)?latin(w):w;if(x!==w)add('w'+x,.6);
      if(x.length>=3){const s='_'+x+'_',n=s.length-2+Math.max(0,s.length-3),v=1.1/Math.sqrt(n);for(let k=0;k+3<=s.length;k++)add('c'+s.slice(k,k+3),v);for(let k=0;k+4<=s.length;k++)add('d'+s.slice(k,k+4),v)}
    }
    if(i)add('b'+words[i-1]+' '+w,.75);
  });
  if(words[0])add('s'+words[0],.5);
  add('n'+Math.min(6,words.length),.2);
  let q=0;for(const v of f.values())q+=v*v;q=Math.sqrt(q)||1;
  return {i:Int32Array.from(f.keys()),v:Float32Array.from(f.values(),x=>x/q)};
}
/** Fichier du modèle : « DB1 » + JSON des classes + échelles + poids sur un octet, classe par classe. */
export function openModel(buf){
  const d=new DataView(buf),n=d.getUint32(0,true),head=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,4,n))),K=head.labels.length;
  const w=new Int8Array(buf,4+n,K*head.buckets);
  return {labels:head.labels,scale:head.scale,bias:head.bias,w,buckets:head.buckets,trained:head.trained,words:new Set((head.words||'').split(' '))};
}
export function predict(m,tokens){
  const {i,v}=features(tokens),K=m.labels.length,s=new Float64Array(K);
  for(let c=0;c<K;c++){let x=m.bias[c];const o=c*m.buckets,q=m.scale[c];for(let j=0;j<i.length;j++)x+=m.w[o+i[j]]*q*v[j];s[c]=x}
  const top=Math.max(...s);let z=0;const p=Array.from(s,x=>{const e=Math.exp(x-top);z+=e;return e});
  return m.labels.map((label,c)=>({label,p:p[c]/z})).sort((a,b)=>b.p-a.p);
}
