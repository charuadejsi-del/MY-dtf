// Domain-separated encryption key derived from server-only OAuth secret.
export const MAILBOX="debiebgraphic@gmail.com";
export const WATCH_TOPIC="projects/debieb-graphic-gmail/topics/debieb-gmail-events";
const enc=new TextEncoder(),dec=new TextDecoder();
const b64=(a:Uint8Array)=>btoa(String.fromCharCode(...a));
const unb64=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function key(secret:string){
 const input=await crypto.subtle.importKey("raw",enc.encode(secret),"HKDF",false,["deriveKey"]);
 return crypto.subtle.deriveKey({name:"HKDF",hash:"SHA-256",salt:enc.encode("debieb-gmail-rgvstogngayhbyvijrbd-v1"),info:enc.encode("server-token-storage")},input,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
const aad=(owner:string)=>enc.encode(owner+"|"+MAILBOX+"|v1");
export async function seal(value:any,secret:string,owner:string){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const bytes=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(owner)},await key(secret),enc.encode(JSON.stringify(value))));
 return "v1."+b64(iv)+"."+b64(bytes);
}
export async function unseal(value:string,secret:string,owner:string){
 const [v,i,c]=value.split(".");if(v!=="v1"||!i||!c)throw Error("credential");
 const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(i),additionalData:aad(owner)},await key(secret),unb64(c));
 const data=JSON.parse(dec.decode(plain));if(typeof data.refresh_token!=="string"||!data.refresh_token)throw Error("credential");return data;
}
export function tokenRecord(token:any,refresh?:string){
 if(typeof token.access_token!=="string"||!token.access_token||typeof (token.refresh_token||refresh)!=="string"||!(token.refresh_token||refresh))throw Error("credential");
 const expires=Number(token.expires_in);
 if(!Number.isFinite(expires)||expires<=0||expires>86400)throw Error("credential");
 return {access_token:token.access_token,refresh_token:token.refresh_token||refresh,expires_at:Date.now()+expires*1000};
}
