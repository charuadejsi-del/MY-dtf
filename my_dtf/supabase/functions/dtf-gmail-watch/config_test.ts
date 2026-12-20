// Guards the Gmail connection configuration shared by dtf-gmail-preview, dtf-gmail-push and dtf-gmail-watch.
const here=new URL(".",import.meta.url);
const read=(p:string)=>Deno.readTextFile(new URL(p,here));
const assert=(c:unknown,m:string)=>{if(!c)throw Error(m);};

Deno.test("shared modules are identical copies of dtf-gmail-preview",async()=>{
 for(const f of ["connection.ts","preview.mjs","import-core.mjs"])
  assert(await read("./"+f)===await read("../dtf-gmail-preview/"+f),"dtf-gmail-watch/"+f+" must equal dtf-gmail-preview/"+f);
});

Deno.test("push, preview and watch target the same mailbox and Google project",async()=>{
 const conn=await read("./connection.ts"),push=await read("../dtf-gmail-push/index.ts");
 const mailbox=conn.match(/MAILBOX="([^"]+)"/)![1],topic=conn.match(/WATCH_TOPIC="([^"]+)"/)![1];
 const project=topic.match(/^projects\/([^/]+)\/topics\/[^/]+$/)![1];
 assert(push.includes(`const MAILBOX="${mailbox}";`),"push mailbox");
 assert(push.match(/const SUB="projects\/([^/]+)\/subscriptions\//)![1]===project,"push subscription project");
 assert(push.match(/const EMAIL="[^@]+@([^.]+)\.iam\.gserviceaccount\.com"/)![1]===project,"push service account project");
 assert(!(await read("../dtf-gmail-preview/index.ts")).includes("projects/"),"preview uses WATCH_TOPIC only");
 assert(push.includes('onConflict:"mailbox,history_id"'),"journal is keyed per mailbox");
});
