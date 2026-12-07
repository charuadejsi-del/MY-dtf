import {rpc} from './sb.js';
const KEY='mydtf.station.pair.v1';
const desktop=()=>typeof window!=='undefined'&&window.mydtfCollector;
const pair=()=>{try{return JSON.parse(localStorage.getItem(KEY))}catch(_){return null}};
export const paired=()=>!!desktop()&&!!pair();
export async function pairStation(name){
 const c=desktop();if(!c)throw Error('هذه الوظيفة تعمل على حاسوب الطباعة فقط');
 const st=await c.status();const key=st?.printer?.key;
 if(!st?.configured||!key||key==='UNCONFIGURED')throw Error('فعّل قارئ PrintExp واربط الآلة أولاً');
 const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
 const machine=await rpc('dtf_station_pair',{p_key:key,p_name:name,p_token:token});
 localStorage.setItem(KEY,JSON.stringify({key,token,machine}));return machine;
}
export async function claimStation(){
 const c=desktop(),p=pair();if(!c||!p)return null;
 const st=await c.status();if(st?.printer?.key!==p.key||!st?.configured)throw Error('تغيّر قارئ الطباعة — أعد ربط هذا الحاسوب من حساب المدير');
 return rpc('dtf_station_claim',{p_key:p.key,p_token:p.token});
}
export async function releaseStation(){
 const p=pair();if(!desktop()||!p)return;
 await rpc('dtf_station_release',{p_key:p.key,p_token:p.token});
}
