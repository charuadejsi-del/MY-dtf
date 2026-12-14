import {rpc,sb} from './sb.js';
import {CONFIG} from '../config.js';
import {withStartupDeadline} from './startup.js';
import {createDisplayCache} from './displayCache.js';
const KEY='mydtf.station.pair.v1';
export const stationDesktop=()=>typeof window!=='undefined'&&!!window.mydtfCollector;
const desktop=()=>stationDesktop()?window.mydtfCollector:null;
let currentPair=null;
const legacyPair=()=>{try{return JSON.parse(localStorage.getItem(KEY))}catch(_){return null}};
const pair=()=>currentPair;
export const paired=()=>stationDesktop()&&!!pair();
export const localMachine=()=>pair()?.machine||null;
export async function initStation(){const c=desktop();if(!c)return;const legacy=legacyPair();if(c.stationLoad){currentPair=await c.stationLoad();if(!currentPair&&legacy){await c.stationSave(legacy);currentPair=legacy;}if(currentPair)localStorage.removeItem(KEY);}else currentPair=legacy;}
async function savePair(p){const c=desktop();if(c?.stationSave){await c.stationSave(p);localStorage.removeItem(KEY);}else localStorage.setItem(KEY,JSON.stringify(p));currentPair=p;}
export async function stationStatus(){const c=desktop();if(!c)return null;const st=await c.status();return {...st,paired:paired(),pairedKey:pair()?.key||null};}
export async function pairStation(name){
 const c=desktop();if(!c)throw Error('هذه الوظيفة تعمل على حاسوب الطباعة فقط');
 const st=await c.status();const key=st?.printer?.key;
 if(!st?.configured||!key||key==='UNCONFIGURED')throw Error('فعّل قارئ PrintExp واربط الآلة أولاً');
 if(c.stationCanSave&&!await c.stationCanSave())throw Error('تعذر تفعيل حماية بيانات هذا الحاسوب');
 const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
 const machine=await rpc('dtf_station_pair',{p_key:key,p_name:name,p_token:token});
 await savePair({key,token,machine});return machine;
}
export async function claimStation(){
 const c=desktop(),p=pair();if(!c||!p)return null;
 const st=await c.status();if(st?.printer?.key!==p.key||!st?.configured)throw Error('تغيّر قارئ الطباعة — أعد ربط هذا الحاسوب من حساب المدير');
 return withStartupDeadline(async signal=>{const {data,error}=await sb.rpc('dtf_station_claim',{p_key:p.key,p_token:p.token}).abortSignal(signal);if(error)throw error;return data;},12000);
}
export async function releaseStation(){
 const p=pair();if(!desktop()||!p)return;
 await rpc('dtf_station_release',{p_key:p.key,p_token:p.token});
}

export async function stationCall(action,body={}){
 const p=pair(),c=desktop();if(!p||!c)throw Error('حاسوب غير موثّق');
 const st=await c.status();if(!st?.configured||st?.printer?.key!==p.key)throw Error('هوية قارئ الآلة تغيرت — أعد التوثيق');
 return withStartupDeadline(async signal=>{const r=await fetch(CONFIG.supabaseUrl+'/functions/v1/dtf-station-switch',{method:'POST',headers:{'Content-Type':'application/json','apikey':CONFIG.supabaseAnonKey},body:JSON.stringify({...body,action,key:p.key,token:p.token}),cache:'no-store',signal});
 const data=await r.json();if(!r.ok||data.error){const e=Error(data.error||'الخادم مشغول مؤقتاً — أعد المحاولة');e.status=r.status;e.code=data.code;throw e;}return data;},action==='login'?22000:12000);
}
const rosterCache = createDisplayCache({ ttl: 60_000 });
export async function stationRoster({ force = false } = {}) {
 const p = pair(), c = desktop();
 if (!p || !c) throw Error('حاسوب غير موثّق');
 const status = await c.status();
 if (p !== pair()) throw Error('تغيّر اعتماد الحاسوب — أعد المحاولة');
 if (!status?.configured || status?.printer?.key !== p.key) {
  rosterCache.setScope(null);
  throw Error('هوية قارئ الآلة تغيرت — أعد التوثيق');
 }
 rosterCache.setScope(p);
 const roster = await rosterCache.read('workers', async () => {
  try {
   return await stationCall('workers');
  } catch (error) {
   if (p === pair() && [401, 403].includes(error.status)) rosterCache.invalidate('workers');
   throw error;
  }
 }, { force });
 if (p !== pair()) throw Error('تغيّر اعتماد الحاسوب — أعد المحاولة');
 return roster;
}
export async function stationLogin(worker,pin,onStage=()=>{}){
 onStage('التحقق من PIN…');const result=await stationCall('login',{worker,pin});
 onStage('فتح جلسة العامل…');
 const {data,error}=await sb.auth.setSession({access_token:result.access_token,refresh_token:result.refresh_token});
 if(error||data.session?.user?.id!==worker){await sb.auth.signOut({scope:'local'});throw error||Error('تعذر التحقق من الحساب');}
 try{onStage('تسجيل الحضور وإسناد الآلة…');const p=pair();if(!p)throw Error('الحاسوب غير موثق');const info=await withStartupDeadline(async signal=>{const {data,error}=await sb.rpc('dtf_station_activate',{p_key:p.key,p_token:p.token,p_pin:pin}).abortSignal(signal);if(error)throw error;return data;},12000);return {session:data.session,info};}
 catch(e){await sb.auth.signOut({scope:'local'});throw e;}
}
export async function stationValid(){const p=pair();return !!p&&await rpc('dtf_switch_station_valid',{p_key:p.key,p_token:p.token});}
