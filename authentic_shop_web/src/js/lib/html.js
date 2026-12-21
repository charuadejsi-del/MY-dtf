// Gabarits sûrs : toute valeur interpolée est échappée, sauf un fragment produit par html`…`.
class Raw{constructor(s){this.s=s}toString(){return this.s}}
const MAP={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>MAP[c]);
const part=v=>v instanceof Raw?v.s:Array.isArray(v)?v.map(part).join(''):v===false||v==null?'':esc(v);
export const html=(s,...v)=>new Raw(s.reduce((a,c,i)=>a+c+(i<v.length?part(v[i]):''),''));
export const mount=(el,frag)=>{el.innerHTML=part(frag);return el};
export const $=(q,r=document)=>r.querySelector(q);
export const $$=(q,r=document)=>[...r.querySelectorAll(q)];
export const icon=n=>new Raw('<svg class="i" aria-hidden="true"><use href="#i-'+n+'"/></svg>');
