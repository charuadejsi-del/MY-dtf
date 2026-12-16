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
export function validRaster(file,bytes){
 if(bytes.length!==file.size)return false;
 if(/\.png$/i.test(file.name))return bytes.length>=8&&[137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n);
 return bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes[bytes.length-2]===255&&bytes[bytes.length-1]===217;
}
export function parseIntent(x){
 if(!x||typeof x.id!=='string'||!/^[a-z0-9_-]{1,200}$/i.test(x.id)||typeof x.account!=='string'||!senderEmail(x.account)||typeof x.from!=='string'||!senderEmail(x.from)||typeof x.service!=='string'||!/^[a-z0-9_-]{1,80}$/i.test(x.service)||x.confirmed!==true)return null;
 const length=Number(x.length),width=Number(x.width),height=Number(x.height),quantity=Number(x.quantity);
 if(!Number.isFinite(length)||length<=0||length>10000000||!Number.isFinite(width)||width<=0||width>10000||!Number.isFinite(height)||height<=0||height>10000||!Number.isInteger(quantity)||quantity<1||quantity>100000)return null;
 return {id:x.id,account:senderEmail(x.account),email:senderEmail(x.from),service:x.service,length,width,height,quantity};
}
export function suggestion(subject){
 const s=String(subject||'').toLowerCase();
 const service=/\b(?:uv\s*dtf\s*tpu|uv\s*tpu)\b/.test(s)?'uvtpu':/\buv\s*dtf\b/.test(s)?'uvdtf':/\bdtf\b/.test(s)?'dtf':'';
 const d=s.match(/(\d+(?:[.,]\d+)?)\s*(?:x|×|\/)\s*(\d+(?:[.,]\d+)?)\s*(?:cm)?/);
 const q=s.match(/\b(\d+)\s*(?:pi[eè]ces?|pcs?|exemplaires?)\b/);
 return {service,width:d?Number(d[1].replace(',','.')):'',height:d?Number(d[2].replace(',','.')):'',quantity:q?Number(q[1]):''};
}
