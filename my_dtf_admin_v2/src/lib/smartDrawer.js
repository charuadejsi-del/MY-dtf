import { sb } from './sb.js';
import { CONFIG } from '../config.js';
import { toast } from './store.js';
export const drawerBridge=()=>window.mydtfDrawer;
export async function drawerAuth(){
 const {data,error}=await sb.auth.getSession();
 if(error||!data?.session?.access_token)throw Error('انتهت الجلسة');
 return {token:data.session.access_token,key:CONFIG.supabaseAnonKey};
}
export async function openSmartDrawer(kind,ref=null,reason='',manual=false){
 const bridge=drawerBridge();if(!bridge)return {state:'unsupported'};
 try{
  const result=await bridge.open(await drawerAuth(),{kind,ref,reason});
  if(result?.state==='sent')toast('تم إرسال أمر فتح الدرج');
  else if(!['disabled','duplicate'].includes(result?.state)||manual)toast('لم يتم إرسال أمر الفتح؛ العملية المالية محفوظة إن وجدت.'+(result?.detail?' '+result.detail:''),true);
  return result;
 }catch(_){toast('تعذر الاتصال بالدرج؛ لا تعد تسجيل الدفع.',true);return {state:'failed'};}
}
