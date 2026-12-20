// Returns a usable access token for a stored connection, refreshing and re-sealing it when needed.
import {seal,unseal,tokenRecord} from "./connection.ts";

export type TokenRow={owner_id:string;encrypted_token:string;revision:string};
export async function accessToken(db:any,row:TokenRow,clientId:string,secret:string,fetchFn:typeof fetch,now:()=>number){
 let token=await unseal(row.encrypted_token,secret,row.owner_id);
 let revision=row.revision;
 if(!Number.isFinite(token.expires_at)||token.expires_at<now()+90000||typeof token.access_token!=="string"){
  const r=await fetchFn("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:clientId,client_secret:secret,grant_type:"refresh_token",refresh_token:token.refresh_token}),signal:AbortSignal.timeout(15000)});
  if(!r.ok){let reason="";try{reason=(await r.json()).error;}catch{}throw Error(reason==="invalid_grant"?"refresh expired":"refresh");}
  token=tokenRecord(await r.json(),token.refresh_token);
  const next=crypto.randomUUID();
  const saved=await db.from("dtf_gmail_connections").update({encrypted_token:await seal(token,secret,row.owner_id),revision:next,updated_at:new Date(now()).toISOString()}).eq("owner_id",row.owner_id).eq("revision",revision).select("owner_id").maybeSingle();
  if(saved.error||!saved.data)throw Error("refresh save");
  revision=next;
 }
 return {token,revision};
}
