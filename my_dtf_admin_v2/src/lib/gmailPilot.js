// Browser-only pilot. Authorization code is kept in memory, never in localStorage.
const ORIGIN='https://admin.debiebgraphicpro.com';
const CALLBACK='/api/gmail/callback';
const KEY='dtf.gmail.pilot.state.v1';
let callback=null;
export function gmailWebEnabled(){return typeof window!=='undefined'&&window.location.origin===ORIGIN&&!window.mydtfCollector;}
export function captureGmailCallback(){
 if(!gmailWebEnabled()||window.location.pathname!==CALLBACK)return;
 const q=new URLSearchParams(window.location.search);
 callback={code:q.get('code'),state:q.get('state'),error:q.has('error')};
 window.history.replaceState(null,'','/#gmail');
}
export function validateGmailCallback(saved,returned,owner,now){
 return !!(saved&&returned&&!returned.error&&typeof returned.code==='string'&&returned.code.length>0&&typeof saved.state==='string'&&saved.state.length>=43&&saved.state===returned.state&&saved.owner===owner&&typeof saved.verifier==='string'&&saved.verifier.length>=43&&Number.isFinite(saved.at)&&now>=saved.at&&now-saved.at<600000);
}
function random(){return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
export async function beginGmail(owner,invoke,intent=null){
 if(!gmailWebEnabled()||!owner)throw Error('Accès réservé au site Admin.');
 const state=random(),verifier=random();
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier));
 const challenge=btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 sessionStorage.setItem(KEY,JSON.stringify({state,verifier,owner,at:Date.now(),intent}));
 try{const result=await invoke({action:'start',state,challenge});const url=new URL(result.url);if(url.origin!=='https://accounts.google.com'||url.pathname!=='/o/oauth2/v2/auth')throw Error('URL Google invalide');window.location.assign(url.href);}
 catch(e){sessionStorage.removeItem(KEY);throw e;}
}
export function takeGmailCallback(owner){
 if(!callback)return null;
 const returned=callback;callback=null;
 let saved=null;try{saved=JSON.parse(sessionStorage.getItem(KEY)||'null');}catch(_){}
 sessionStorage.removeItem(KEY);
 if(!validateGmailCallback(saved,returned,owner,Date.now()))throw Error('Autorisation annulée ou expirée. Reconnectez Gmail.');
 return {action:'preview',code:returned.code,verifier:saved.verifier,...(saved.intent?{import:saved.intent}:{})};
}
