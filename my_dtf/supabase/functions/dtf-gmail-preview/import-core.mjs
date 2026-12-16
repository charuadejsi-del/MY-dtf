// Isolated Gmail pilot: untrusted mail is data, never executable instructions.
export const MAX_BYTES=10*1024*1024;
export function senderEmail(from){
 const s=String(from||'').trim();
 if(/[\r\n]/.test(s))return null;
 const m=s.match(/<([^<>]+)>\s*$/);
 const email=(m?m[1]:s).trim().toLowerCase();
 if(email.length>254||!/^[^\s@<>(),;:"\\]+@[a-z0-9.-]+\.[a-z]{2,63}$/i.test(email))return null;
 return email;
}
export function senderName(from,email){
 const m=String(from||'').match(/^([^<>]+)</);
 return ((m?m[1].replace(/^["']|["']$/g,'').trim():email.split('@')[0])||email).replace(/[\x00-\x1f\x7f]/g,' ').slice(0,160);
}
export function allFiles(payload){
 const out=[];
 function visit(p,depth){
  if(!p||depth>5||out.length>=31)return;
  if(p.filename)out.push({name:String(p.filename),size:Number(p.body?.size),attachmentId:p.body?.attachmentId,mime:String(p.mimeType||'')});
  for(const x of p.parts||[])visit(x,depth+1);
 }
 visit(payload,0);return out;
}
export function rasterFile(payload){
 const fs=allFiles(payload).filter(f=>/\.(png|jpe?g|psd|ai)$/i.test(f.name));
 if(fs.length!==1)return null;
 const f=fs[0];
 if(!/\.(png|jpe?g)$/i.test(f.name)||f.name.length>200||/[\x00-\x1f\x7f/\\]/.test(f.name)||!Number.isSafeInteger(f.size)||f.size<4||f.size>MAX_BYTES||typeof f.attachmentId!=='string'||!f.attachmentId)return null;
 return f;
}
// Preserve actual bytes. Only normalize a supported raster extension after signature verification.
export function rasterKind(bytes){
 if(!bytes||bytes.length<4||bytes.length>MAX_BYTES)return '';
 if(bytes.length>=8&&[137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n))return 'png';
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes[bytes.length-2]===255&&bytes[bytes.length-1]===217)return 'jpg';
 return '';
}
export function validRaster(file,bytes){
 return bytes.length===file.size&&rasterKind(bytes)===(/\.png$/i.test(file.name)?'png':/\.jpe?g$/i.test(file.name)?'jpg':'');
}
export function checkedAttachment(file,bytes,reportedSize){
 const size=Number(reportedSize);
 if(!Number.isSafeInteger(size)||size<4||size>MAX_BYTES||bytes.length!==size)return {error:'size'};
 const kind=rasterKind(bytes);
 if(!kind)return {error:bytes[0]===255&&bytes[1]===216?'jpeg_end':'format'};
 const name=kind==='png'?file.name.replace(/\.(png|jpe?g)$/i,'.png'):file.name.replace(/\.(png|jpe?g)$/i,'.jpg');
 return {file:{...file,name,size},kind};
}
export function parseIntent(x){
 if(!x||typeof x.id!=='string'||!/^[a-z0-9_-]{1,200}$/i.test(x.id)||typeof x.account!=='string'||!senderEmail(x.account)||typeof x.from!=='string'||!senderEmail(x.from)||typeof x.service!=='string'||!/^[a-z0-9_-]{1,80}$/i.test(x.service)||x.confirmed!==true)return null;
 const length=Number(x.length),width=Number(x.width),height=Number(x.height),quantity=Number(x.quantity);
 if(!Number.isFinite(length)||length<=0||length>10000000||!Number.isFinite(width)||width<=0||width>10000||!Number.isFinite(height)||height<=0||height>10000||!Number.isInteger(quantity)||quantity<1||quantity>100000)return null;
 return {id:x.id,account:senderEmail(x.account),email:senderEmail(x.from),service:x.service,length,width,height,quantity};
}
// Parse only bounded descriptive text. Conflicts leave the corresponding fields blank.
function normalized(value){
 return String(value||'').slice(0,6000).normalize('NFKC')
  .replace(/[\u0660-\u0669\u06f0-\u06f9]/g,c=>String(c.charCodeAt(0)%16))
  .replace(/\u066b/g,'.').replace(/&nbsp;|&#160;/gi,' ')
  .replace(/&times;|&#215;/gi,'×').toLowerCase();
}
const positive=(v,max)=>{const n=Number(String(v).replace(',','.'));return Number.isFinite(n)&&n>0&&n<=max?n:null;};
function unique(values){const a=[...new Set(values.filter(v=>v!==null&&v!==''))];return a.length===1?a[0]:'';}
function unitValue(v,u,defaultUnit='cm'){
 const n=positive(v,10000000);if(n===null)return null;
 const unit=(u||defaultUnit).toLowerCase();
 return unit==='mm'||unit==='ملم'?n/10:unit==='m'||unit==='mètre'||unit==='mètres'||unit==='metre'||unit==='metres'||unit==='متر'?n*100:n;
}
export function suggestion(subject,body=''){
 const lines=[normalized(subject),normalized(body).split(/\n(?:>+|on .+ wrote:|le .+ a écrit\s*:|[- ]*original message)/i)[0]];
 const services=[],widths=[],heights=[],quantities=[],lengths=[];
 for(const s of lines){
  // Prefer longest service names; do not mistake UV DTF for textile DTF.
  const remaining=s.replace(/\b(?:uv\s*dtf\s*tpu|uv\s*tpu)\b/g,()=>{services.push('uvtpu');return ' ';})
   .replace(/\buv\s*dtf\b|\bdtf\s*uv\b/g,()=>{services.push('uvdtf');return ' ';});
  if(/\bdtf\b/.test(remaining))services.push('dtf');
  if(/\b(?:autocollant|autocollants|autocolant|sticker|stickers)\b/.test(remaining))services.push('autouclant25j');
  if(/\bsublimation\b/.test(remaining))services.push('sublimation8ib');
  for(const d of s.matchAll(/(?:^|[^\d.,])(\d+(?:[.,]\d+)?)\s*(cm|mm|سم|ملم)?\s*(?:x|×|\/|\bsur\b|\bpar\b|على)\s*(\d+(?:[.,]\d+)?)\s*(cm|mm|سم|ملم)?(?![\d.,])/gu)){
   const w=unitValue(d[1],d[2]||d[4]),h=unitValue(d[3],d[4]||d[2]);
   if(w!==null&&h!==null&&w<=10000&&h<=10000){widths.push(w);heights.push(h);}
  }
  // Match each line independently: do not consume the next line's value.
  for(const line of s.split(/\r?\n/)){
   const labels=[
    [widths,'(?:largeur|largueur|larg|width|العرض|عرض)',10000,true],
    [heights,'(?:hauteur|hautaure|hauteure|h auteur|haut|height|الارتفاع|ارتفاع)',10000,true],
    [quantities,'(?:quantité|quantite|quantit|quantiqu|quantitée|qte|qté|qty|qt|الكمية|كمية|العدد|عدد)',100000,false]
   ];
   for(const [out,label,max,dimension] of labels){
    const number=dimension?'(\\d+(?:[.,]\\d+)?)':'(\\d+)';
    const unit=dimension?'[ \\t]*(cm|mm|سم|ملم)?':'';
    const forward=new RegExp('(?:^|[^\\p{L}\\d])'+label+'(?!\\p{L})[ \\t]*[:=]?[ \\t]*'+number+'(?![\\d.,])'+unit,'gu');
    const reverse=new RegExp('(?:^|[^\\p{L}\\d.,])'+number+'(?![\\d.,])'+unit+'[ \\t]*[:=]?[ \\t]*'+label+'(?!\\p{L})','gu');
    for(const re of [forward,reverse])for(const m of line.matchAll(re)){
     const n=dimension?unitValue(m[1],m[2]):positive(m[1],max);
     if(n!==null&&n<=max)out.push(n);
    }
   }
  }
  for(const m of s.matchAll(/\b(\d+)\s*(?:pi[eè]ces?|pcs?|exemplaires?)\b|(\d+)\s*(?:قطعة|قطع|نسخة)/gu))quantities.push(positive(m[1]||m[2],100000));
  for(const m of s.matchAll(/(?:\b(?:longueur\s+totale|m[eé]trage\s+total|longueur\s+lin[eé]aire)\b|الطول\s+الإجمالي|الطول\s+الكلي)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(cm|mm|mètres?|metres?|m\b|سم|ملم|متر)(?![a-z])/gu))lengths.push(unitValue(m[1],m[2]));
 }
 return {service:unique(services),width:unique(widths),height:unique(heights),quantity:unique(quantities),length:unique(lengths)};
}
