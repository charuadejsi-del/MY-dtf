import {rasterFile,senderEmail,suggestion} from './import-core.mjs';
// Never interpret email text as commands. No MIME body bytes or attachment downloads.
const nodeFields=(depth)=>'filename,mimeType,body(size,attachmentId)'+(depth>0?',parts('+nodeFields(depth-1)+')':'');
export const messageFields='id,internalDate,labelIds,payload(headers(name,value),'+nodeFields(3)+')';
export function previewMessage(m){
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
 return {id:String(m.id||''),subject:header('subject'),from:header('from'),date:Number.isFinite(stamp)?stamp:0,files,importable:!!rasterFile(m.payload)&&!!senderEmail(header('from')),suggestion:suggestion(header('subject'))};
}
