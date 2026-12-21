// Decides whether an email concerns Debieb Graphic work. Pure function: email content is data only.
import {suggestion} from './import-core.mjs';

const DESIGN=/\.(png|jpe?g|psd|ai|pdf|svg|eps|tiff?|cdr|webp|zip|rar)$/i;
const norm=v=>String(v||'').slice(0,6000).normalize('NFKC').toLowerCase();
// File names: "commande_UV-DTF_30x40.png" -> "commande uv dtf 30x40"
export const fileText=n=>String(n||'').slice(0,200).replace(/\.[a-z0-9]{1,5}$/i,' ').replace(/[_\-.+()[\]{}]+/g,' ');

export function serviceWords(text){
 const out=new Set();
 // Longest names first; UV DTF is not textile DTF.
 const rest=norm(text)
  .replace(/\b(?:uv\s*dtf\s*tpu|uv\s*tpu)\b/g,()=>{out.add('uvtpu');return ' ';})
  .replace(/\buv\s*dtf\b|\bdtf\s*uv\b/g,()=>{out.add('uvdtf');return ' ';});
 if(/\bdtf\b/.test(rest))out.add('dtf');
 if(/\b(?:autocollants?|autocolant|stickers?)\b/.test(rest))out.add('autocollant');
 if(/\bsublimation\b/.test(rest))out.add('sublimation');
 return out;
}
const QTY_WORD=/\b(?:quantit[eé]e?|quantit|qte|qté|qty)\b|الكمية|كمية/u;

/** @param {{subject?:string,body?:string,fileNames?:string[]}} input */
export function classifyMail({subject='',body='',fileNames=[]}){
 const files=(Array.isArray(fileNames)?fileNames:[]).map(n=>String(n).slice(0,200)).filter(Boolean).slice(0,20);
 const fromFiles=files.map(fileText).join('\n');
 const services=new Set([...serviceWords(subject+'\n'+body),...serviceWords(fromFiles)]);
 const a=suggestion(subject,body),b=suggestion('',fromFiles);
 const width=Number(a.width)||Number(b.width)||null,height=Number(a.height)||Number(b.height)||null;
 const quantity=Number.isInteger(a.quantity)?a.quantity:Number.isInteger(b.quantity)?b.quantity:null;
 const design=files.some(n=>DESIGN.test(n));
 const qtyWord=QTY_WORD.test(norm(subject+'\n'+body+'\n'+fromFiles));
 const dims=!!(width&&height);
 const match=services.size>0||(dims&&!!quantity)||(design&&(!!quantity||qtyWord||dims));
 return {match,services:[...services],width,height,quantity,files};
}
