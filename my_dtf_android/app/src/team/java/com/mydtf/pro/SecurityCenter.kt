package com.mydtf.pro

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.theme.Lux
import com.mydtf.client.data.friendlyError
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.json.*
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

private val securityTime=DateTimeFormatter.ofPattern("dd/MM HH:mm:ss").withZone(ZoneId.of("Africa/Algiers"))
private fun JsonObject.secText(k:String)= (get(k) as? JsonPrimitive)?.contentOrNull ?: "—"
private fun secDate(s:String)=runCatching{securityTime.format(Instant.parse(s))}.getOrDefault(s)
@Composable internal fun SecurityCenterScreen(vm:ProViewModel){
    val owner=vm.me?.id
    var data by remember(owner){mutableStateOf<JsonObject?>(null)}
    var error by remember(owner){mutableStateOf<String?>(null)}
    var loading by remember(owner){mutableStateOf(false)}
    var reload by remember(owner){mutableIntStateOf(0)}
    LaunchedEffect(owner,vm.role,vm.foreground,vm.authReady,reload){
        data=null
        if(owner==null||vm.role!="admin"||!vm.foreground||!vm.authReady)return@LaunchedEffect
        loading=true;error=null
        try{
            val d=Pro.rpcJson("dtf_security_overview").jsonObject
            if(Pro.uid==owner&&vm.role=="admin")data=d
        }catch(e:CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}finally{loading=false}
    }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
        Text("TITANIUM CYBER DEFENSE · V3",color=Lux.GoldLight,fontWeight=FontWeight.Bold)
        Text("مركز مراقبة أمان الحسابات والصلاحيات",style=MaterialTheme.typography.titleLarge)
        TextButton(enabled=!loading,onClick={reload++}){Text(if(loading)"جارٍ القراءة…" else "تحديث الآن")}
        error?.let{Text(it,color=Lux.Danger)}
        val d=data
        if(d!=null&&vm.role=="admin"&&Pro.uid==owner){
            Text("آخر قراءة: "+secDate(d.secText("at"))+" · تحديث يدوي",color=Lux.Muted)
            SecurityMetric("حسابات المديرين المحمية بـ MFA",d.secText("admins_mfa")+" / "+d.secText("admins"),"عوامل موثقة، وليس فرض MFA")
            SecurityMetric("سجلات جلسات حديثة",d.secText("recent_sessions"),"آخر 24 ساعة — ليست أجهزة متصلة الآن")
            SecurityMetric("طلبات استرجاع كلمة المرور",d.secText("password_requests"),"آخر 24 ساعة")
            SecurityMetric("تغييرات الصلاحيات",d.secText("permission_changes"),"آخر 24 ساعة")
            SecurityMetric("حد محاولات PIN لمحطات العمل",d.secText("pin_limited_scopes"),"نطاقات تجاوزت الحد — آخر 15 دقيقة")
            SecurityMetric("سجل Auth",d.secText("auth_audit_rows").let{if(it=="0")"غير متاح" else it},"غياب السجل لا يعني غياب الحوادث")
            Text("محاولات المصادقة — سجلات الخادم",style=MaterialTheme.typography.titleLarge)
            val authMetrics=d["auth_token_metrics"] as? JsonObject
            if(authMetrics==null)Text("لم تصل إحصائيات بوابة Auth بعد؛ غياب البيانات لا يعني صفراً.",color=Lux.Muted)
            else{
                if(authMetrics.secText("stale")=="true")Text("البيانات قديمة — ليست حالة مباشرة.",color=Lux.Danger)
                Text("من "+secDate(authMetrics.secText("window_start"))+" إلى "+secDate(authMetrics.secText("window_end"))+" · آخر جمع: "+secDate(authMetrics.secText("collected_at")),color=Lux.Muted)
                SecurityMetric("دخول ناجح بكلمة المرور",authMetrics.secText("login_ok"),"نافذة السجلات المسجلة")
                SecurityMetric("طلبات دخول مرفوضة",authMetrics.secText("login_failed"),"لا تعني بالضرورة اختراقاً")
                SecurityMetric("تجديد جلسة ناجح",authMetrics.secText("refresh_ok"),"نافذة السجلات المسجلة")
                SecurityMetric("تجديد جلسة مرفوض",authMetrics.secText("refresh_failed"),"نافذة السجلات المسجلة")
                SecurityMetric("طلبات رمز الدخول HTTP 429",authMetrics.secText("rate_limited"),"طلبات تجاوزت حد المعدل")
                Text("المصدر: سجلات بوابة Auth لطلبات رمز الدخول فقط، وليس تحديات MFA أو عدداً فريداً للأشخاص.",color=Lux.Muted)
            }
            if(d.containsKey("staff_pin_locked")){
                Text("حماية رموز PIN العامة",style=MaterialTheme.typography.titleLarge)
                SecurityMetric("حسابات محظورة مؤقتاً",d.secText("staff_pin_locked"),"نافذة المحاولات الحالية — 15 دقيقة")
                SecurityMetric("محاولات PIN غير الناجحة المسجلة",d.secText("staff_pin_failures"),"العدادات الحالية فقط، وليس إجمالي الأحداث التاريخية")
                Text("حماية حسابات المديرين",style=MaterialTheme.typography.titleLarge)
                val admins=(d["admin_accounts"] as? JsonArray).orEmpty().mapNotNull{it as? JsonObject}
                admins.forEach{a->LuxCard(Modifier.fillMaxWidth()){
                    Text(a.secText("name"),fontWeight=FontWeight.Bold)
                    Text(if(a.secText("mfa")=="true")"عامل MFA موثّق" else "MFA اختياري غير مفعّل",color=Lux.Muted)
                    Text(a.secText("sessions")+" جلسة حديثة · "+a.secText("aal2")+" جلسة AAL2")
                }}
                Text("MFA اختياري، والجلسة الحديثة لا تعني اتصالاً مباشراً أو فرض MFA على جميع واجهات الخادم.",color=Lux.Muted)
                Text("أنواع الأجهزة — تقدير من بيانات الجلسات",style=MaterialTheme.typography.titleLarge)
                val devices=(d["session_devices"] as? JsonArray).orEmpty().mapNotNull{it as? JsonObject}
                devices.forEach{x->SecurityMetric(when(x.secText("device")){"windows_app"->"Windows";"android"->"Android";"ios"->"iOS";"browser"->"متصفح";else->"غير محدد"},x.secText("count"),"جلسات خلال 24 ساعة")}
                Text("النوع تقديري ولا يمثل عدد الأجهزة الفريدة. آخر فحص آلي ناجح: "+secDate(d.secText("last_sample")),color=Lux.Muted)
            }
            Text("تنبيهات آلية — آخر 24 ساعة",style=MaterialTheme.typography.titleLarge)
            val alerts=(d["alerts"] as? JsonArray).orEmpty().mapNotNull{it as? JsonObject}
            if(alerts.isEmpty())Text("لم تُسجّل إشارات تجاوز الحدود المتاحة.",color=Lux.Muted)
            alerts.forEach{a->LuxCard(Modifier.fillMaxWidth()){
                Text(when(a.secText("kind")){"pin_limit"->"تجاوز حد محاولات PIN";"password_burst"->"ارتفاع طلبات استرجاع كلمة المرور";"permission_burst"->"تغييرات صلاحيات متكررة";else->"إشارة أمنية"},fontWeight=FontWeight.Bold)
                Text((if(a.secText("severity")=="high")"عالية" else "متوسطة")+" · "+a.secText("count")+" · "+secDate(a.secText("at")),color=Lux.Muted)
            }}
            Text("فحص كل 15 دقيقة على الخادم؛ التنبيهات مؤشرات وليست إثباتاً على اختراق.",color=Lux.Muted)
            Text("آخر الأحداث المسجلة",style=MaterialTheme.typography.titleLarge)
            val events=(d["events"] as? JsonArray).orEmpty().mapNotNull{it as? JsonObject}
            if(events.isEmpty())Text("لا توجد أحداث في المصادر المتاحة خلال هذه الفترة.",color=Lux.Muted)
            events.forEach{e->LuxCard(Modifier.fillMaxWidth()){
                Text(when(e.secText("kind")){"permission_change"->"تغيير الصلاحيات";"password_request"->"طلب استرجاع كلمة المرور";else->"حدث أمني"})
                Text(secDate(e.secText("at")),color=Lux.Muted)
            }}
            Text("اللوحة للقراءة فقط. لا تشمل كل أنواع المصادقة أو عمليات الملفات أو نتائج استرجاع النسخ الاحتياطية.",color=Lux.Muted)
        }
    }
}
@Composable private fun SecurityMetric(label:String,value:String,detail:String){
    LuxCard(Modifier.fillMaxWidth()){
        Text(label,color=Lux.Muted)
        Text(value,style=MaterialTheme.typography.headlineMedium,fontWeight=FontWeight.Bold)
        Text(detail,color=Lux.Muted,style=MaterialTheme.typography.labelSmall)
    }
}
