import {rasterFile,senderEmail,suggestion,automatedMail} from './import-core.mjs';
// Never interpret email text as commands. Read only bounded text, not attached files.
const nodeFields=(depth)=>'filename,mimeType,body(size,attachmentId)'+(depth>0?',parts('+nodeFields(depth-1)+')':'');
export const messageFields='id,internalDate,labelIds,snippet,payload(headers(name,value),'+nodeFields(3)+')';
// Only request body.data when all visible inline leaves are small, ordinary text.
const textNodeFields=depth=>'filename,mimeType,body(size,data)'+(depth>0?',parts('+textNodeFields(depth-1)+')':'');
export const textFields='payload('+textNodeFields(3)+')';
export function canReadText(payload){
 let bytes=0,found=false,unsafe=false,count=0;
 function walk(p,depth){
  if(!p||unsafe)return;if(++count>64||depth>3){unsafe=true;return;}
  const mime=String(p.mimeType||'').toLowerCase();
  if(mime.startsWith('multipart/')){
   if(!Array.isArray(p.parts)||!p.parts.length){unsafe=true;return;}
   for(const child of p.parts)walk(child,depth+1);return;
  }
  const size=Number(p.body?.size||0);
  if(!Number.isFinite(size)||size<0){unsafe=true;return;}
  if(p.body?.attachmentId)return;
  if(size&& (p.filename||!['text/plain','text/html'].includes(mime))){unsafe=true;return;}
  bytes+=size;if(bytes>32768){unsafe=true;return;}
  if(!p.filename&&mime==='text/plain'&&size>0)found=true;
 }
 walk(payload,0);return found&&!unsafe;
}
export function plainText(payload){
 const parts=[];let remaining=6000,count=0;
 function walk(p,depth){
  if(!p||depth>3||++count>64||remaining<=0)return;
  if(!p.filename&&String(p.mimeType||'').toLowerCase()==='text/plain'&&typeof p.body?.data==='string'){
   const raw=p.body.data;if(raw.length>44000||!/^[A-Za-z0-9_-]+={0,2}$/.test(raw))return;
   try{
    const s=raw.replace(/-/g,'+').replace(/_/g,'/').replace(/=+$/,'');
    const bytes=Uint8Array.from(atob(s+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
    const text=new TextDecoder().decode(bytes).slice(0,remaining);
    parts.push(text);remaining-=text.length;
   }catch{}
  }
  for(const child of p.parts||[])walk(child,depth+1);
 }
 walk(payload,0);return parts.join('\n').slice(0,6000);
}
// WeTransfer mails come from one technical address: the client is the address at the start of the subject.
export function clientFrom(from,subject){
 if(senderEmail(from)!=='noreply@wetransfer.com')return from;
 const m=String(subject||'').match(/^\s*([^\s<>(),;:"\\]+@[a-z0-9.-]+\.[a-z]{2,63})\s+(?:sent you|vous a envoyé|t[’']a envoyé)/i);
 const email=m&&senderEmail(m[1]);
 if(!email||email.endsWith('@wetransfer.com'))return from;
 return email.split('@')[0].replace(/[<>"]/g,'')+' <'+email+'>';
}
export function previewMessage(m,bodyText=''){
 const headers=m.payload?.headers||[];
 const header=name=>String(headers.find(h=>String(h.name).toLowerCase()===name)?.value||'').slice(0,500);
 const files=[];
 function visit(p,depth=0){
  if(!p||depth>6||files.length>=30)return;
  const name=String(p.filename||'').slice(0,255);
  if(/\.(png|jpe?g|psd|ai)$/i.test(name))files.push({name,size:Math.max(0,Number(p.body?.size)||0)});
  for(const part of p.parts||[])visit(part,depth+1);
 }
 visit(m.payload);
 const stamp=Number(m.internalDate);
 const body=String(bodyText||m.snippet||'').slice(0,6000);
 return {id:String(m.id||''),subject:header('subject'),from:clientFrom(header('from'),header('subject')),automated:automatedMail(headers),date:Number.isFinite(stamp)?stamp:0,files,importable:!!rasterFile(m.payload)&&!!senderEmail(header('from')),suggestion:suggestion(header('subject'),body),textPreview:body.slice(0,1000),textSource:bodyText?'plain':'snippet'};
}
