const fail=()=>new Error('تغيّر الحساب — أعد تسجيل الدخول');
async function current(auth,owner){
 const {data,error}=await auth.getSession();if(error)throw error;
 if(!owner||data?.session?.user?.id!==owner)throw fail();
 return data.session;
}
export function parseMfaStatus(data){
 if(!data||!['aal1','aal2'].includes(data.aal)||!Array.isArray(data.factors))throw Error('تعذّر التحقق من حالة المصادقة');
 const factors=data.factors.filter(f=>f?.type==='totp'&&typeof f.id==='string'&&f.id.length>0);
 const required=data.aal!=='aal2'&&data.factors.length>0;
 if(required&&!factors.length)throw Error('طريقة مصادقة غير مدعومة — اتصل بالمدير');
 return {aal:data.aal,factors,required};
}
export async function readMfaStatus(sb,owner){
 await current(sb.auth,owner);
 const {data,error}=await sb.rpc('dtf_admin_mfa_status');if(error)throw error;
 await current(sb.auth,owner);return parseMfaStatus(data);
}
export async function verifyAdminMfa(sb,owner,factorId,code,{enrollment=false}={}){
 if(!/^[0-9]{6}$/.test(code)||!factorId)throw Error('أدخل رمزاً صحيحاً من ستة أرقام');
 await current(sb.auth,owner);
 if(!enrollment){const status=await readMfaStatus(sb,owner);if(!status.factors.some(f=>f.id===factorId))throw fail();}
 const {error}=await sb.auth.mfa.challengeAndVerify({factorId,code});if(error)throw error;
 await current(sb.auth,owner);
 const status=await readMfaStatus(sb,owner);
 if(status.aal!=='aal2'||!status.factors.some(f=>f.id===factorId))throw Error('لم يكتمل التحقق بخطوتين');
 return status;
}
export async function enrollAdminMfa(sb,owner){
 await current(sb.auth,owner);
 const status=await readMfaStatus(sb,owner);
 if(status.required)throw Error('تحقّق من عامل المصادقة الحالي أولاً');
 const {data,error}=await sb.auth.mfa.enroll({factorType:'totp',issuer:'debieb Graphic',friendlyName:'debieb Graphic '+Date.now()});if(error)throw error;
 await current(sb.auth,owner);
 if(!data?.id||!data?.totp?.secret||!data?.totp?.uri)throw Error('تعذّر إعداد عامل المصادقة');
 return {id:data.id,secret:data.totp.secret,uri:data.totp.uri};
}
export async function cancelPendingMfa(sb,owner,id){
 await current(sb.auth,owner);
 const {data,error}=await sb.auth.mfa.listFactors();if(error)throw error;
 if(!data.all.some(f=>f.id===id&&f.status==='unverified'))throw Error('لا يمكن حذف عامل موثّق من هذا المسار');
 await current(sb.auth,owner);
 const result=await sb.auth.mfa.unenroll({factorId:id});if(result.error)throw result.error;
}
