import {previewMessage} from "./preview.mjs";
const eq=(a:unknown,b:unknown)=>{if(a!==b)throw Error(a+" != "+b);};
const msg=(from:string,subject:string)=>({id:"a",payload:{headers:[{name:"From",value:from},{name:"Subject",value:subject}]}});
const WT="WeTransfer <noreply@wetransfer.com>";
Deno.test("WeTransfer: the client is the address in the subject",()=>{
 eq(previewMessage(msg(WT,"client.demo@example.com sent you a.pdf via WeTransfer")).from,"client.demo <client.demo@example.com>");
 eq(previewMessage(msg(WT,"client@example.com vous a envoyé des fichiers via WeTransfer")).from,"client <client@example.com>");
 eq(previewMessage(msg(WT,"client@example.com downloaded your files")).from,WT);
 eq(previewMessage(msg(WT,"Your files")).from,WT);
});
Deno.test("other senders are never rewritten from the subject",()=>{
 eq(previewMessage(msg("Someone <a@example.com>","b@example.com sent you a.pdf")).from,"Someone <a@example.com>");
});
