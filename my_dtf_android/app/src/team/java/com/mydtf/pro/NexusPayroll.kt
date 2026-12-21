package com.mydtf.pro

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.components.LuxField
import java.time.LocalDate
import java.time.ZoneId
import com.mydtf.client.ui.theme.Lux
import com.mydtf.client.data.friendlyError
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.json.*

private fun JsonObject.s(k:String)= (get(k) as? JsonPrimitive)?.contentOrNull.orEmpty()
private fun JsonObject.n(k:String)= (get(k) as? JsonPrimitive)?.doubleOrNull ?: 0.0
private fun dz(v:Double)=String.format(java.util.Locale.FRANCE,"%,.2f دج",v/100.0)

@Composable internal fun NexusPayrollRead(vm:ProViewModel,admin:Boolean=false,scroll:Boolean=true,workerId:String?=null){
    val ctx=LocalContext.current
    var entries by remember(vm.me?.id,workerId){mutableStateOf<List<JsonObject>?>(null)}
    var error by remember{mutableStateOf<String?>(null)}
    var reload by remember{mutableStateOf(0)}
    val today=LocalDate.now(ZoneId.of("Africa/Algiers"))
    var from by remember(vm.me?.id){mutableStateOf(today.withDayOfMonth(1).toString())}
    var to by remember(vm.me?.id){mutableStateOf(today.toString())}
    var own by remember(vm.me?.id){mutableStateOf<JsonObject?>(null)}
    var ownError by remember{mutableStateOf<String?>(null)}
    var ownExpanded by remember{mutableStateOf(false)}
    LaunchedEffect(vm.authReady,vm.me?.id,workerId,reload){
        if(!vm.authReady)return@LaunchedEffect
        try{
            val data=Pro.rpcJson(if(admin)"dtf_payroll_state" else "dtf_payroll_my_slips")
            val list=if(admin)(data as? JsonObject)?.get("slips") as? JsonArray else data as? JsonArray
            entries=list?.mapNotNull{it as? JsonObject}.orEmpty().filter{workerId==null||it.s("workerId")==workerId}
            error=null
        }catch(e:CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}
    }
    LaunchedEffect(vm.authReady,vm.me?.id,admin,reload,vm.tick){
        if(admin||!vm.authReady)return@LaunchedEffect
        own=null;ownError=null
        try{own=Pro.rpcJson("dtf_payroll_my_preview",buildJsonObject{put("p_from",from);put("p_to",to)}) as? JsonObject}
        catch(e:CancellationException){throw e}catch(e:Exception){ownError=friendlyError(e)}
    }
    Column(if(scroll)Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp) else Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(10.dp)){
        LuxCard(Modifier.fillMaxWidth(),highlight=true){
            Text(if(admin)"سجل أجور العمال" else "مستحقاتي وكشوف الأجر",style=MaterialTheme.typography.headlineSmall)
            Text(if(admin)"الدفعات المسجلة في الخادم · إعادة الطباعة دون تسجيل دفعة" else "NEXUS PAYROLL PRO · ساعات العمل ومستحقاتك الشخصية",color=Lux.Muted)
            TextButton(onClick={reload++}){Text("تحديث")}
        }
        if(!admin)LuxCard(Modifier.fillMaxWidth(),highlight=true){
            Text("حسابي بالساعة",style=MaterialTheme.typography.titleMedium)
            LuxField(from,{from=it.take(10)},"بداية الفترة YYYY-MM-DD")
            LuxField(to,{to=it.take(10)},"نهاية الفترة YYYY-MM-DD")
            TextButton(onClick={reload++}){Text("عرض مستحقات الفترة")}
            ownError?.let{Text(it,color=Lux.Danger)}
            val p=own?.takeIf{it.s("from")==from&&it.s("to")==to}
            if(p!=null){
                val mins=p.n("minutes").toLong()
                Text("الساعات: "+(mins/60)+" س "+(mins%60)+" د")
                Text("الأجر المحتسب: "+dz(p.n("gross")))
                val daily=(p["lines"] as? JsonArray).orEmpty().mapNotNull{it as? JsonObject}
                Text("ساعات إضافية: "+(daily.sumOf{it.n("overtime_minutes")}.toLong()/60)+" س "+(daily.sumOf{it.n("overtime_minutes")}.toLong()%60)+" د")
                Text("منحة الوجبة: "+dz(daily.sumOf{it.n("meal_amount")}))
                Text("مكافآت معتمدة: "+dz(daily.sumOf{it.n("reward_amount")}),color=Lux.Success)
                Text("التسبيقات المحتسبة: "+dz(p.n("advance")),color=Lux.GoldLight)
                Text("الدفعات المسجلة: "+dz(p.n("paid")))
                Text("المستحق: "+dz(p.n("remaining")),style=MaterialTheme.typography.titleLarge,color=Lux.Success)
                if(p.n("carryIn")>0)Text("تسبيق مرحّل سابقاً: "+dz(p.n("carryIn")),color=Lux.Muted)
                if(p.n("carryOut")>0)Text("فائض التسبيق: "+dz(p.n("carryOut")),color=Lux.GoldLight)
                if((p["issues"] as? JsonPrimitive)?.booleanOrNull==true)Text("بعض الساعات تحتاج مراجعة الإدارة؛ الحساب غير نهائي.",color=Lux.Danger)
                TextButton(onClick={ownExpanded=!ownExpanded}){Text(if(ownExpanded)"إخفاء التفاصيل" else "تفاصيل ساعات العمل والتسبيقات")}
                if(ownExpanded){
                    (p["lines"] as? JsonArray).orEmpty().mapNotNull{it as? JsonObject}.forEach{d->
                        val m=d.n("minutes").toLong()
                        Text(d.s("date")+" · "+(m/60)+" س "+(m%60)+" د · "+if(d["amount"]==JsonNull)"مراجعة" else dz(d.n("amount")),color=Lux.Muted)
                    }
                    (p["advances"] as? JsonArray).orEmpty().mapNotNull{it as? JsonObject}.forEach{a->Text("تسبيق "+a.s("date")+" · "+dz(a.n("amount")),color=Lux.GoldLight)}
                }
            }
        }
        error?.let{Text(it,color=Lux.Danger)}
        if(entries==null&&error==null)Text("جارٍ تحميل الكشوف",color=Lux.Muted)
        if(entries?.isEmpty()==true)Text("لا توجد كشوف مسجلة بعد",color=Lux.Muted)
        entries.orEmpty().forEach{r->
            var expanded by remember(r.s("id")){mutableStateOf(false)}
            LuxCard(Modifier.fillMaxWidth()){
                if(admin)Text(r.s("workerName"),style=MaterialTheme.typography.titleMedium)
                Text(r.s("from")+" — "+r.s("to"),color=Lux.GoldLight)
                Text("الأجر الإجمالي: "+dz(r.n("gross")))
                Text("التسبيقات: "+dz(r.n("advance")),color=Lux.Muted)
                Text("الدفعات السابقة: "+dz(r.n("previous")),color=Lux.Muted)
                Text("المدفوع: "+dz(r.n("amount")),color=Lux.Success,fontWeight=FontWeight.Bold)
                Text("الباقي: "+dz(r.n("remaining")))
                if(r.n("carryOut")>0)Text("تسبيق مرحّل: "+dz(r.n("carryOut")),color=Lux.GoldLight)
                Row(horizontalArrangement=Arrangement.spacedBy(6.dp)){
                    TextButton(onClick={expanded=!expanded}){Text(if(expanded)"إخفاء التفاصيل" else "تفاصيل الأيام")}
                    TextButton(onClick={CounterPrint.printHtml(ctx,payrollHtml(r),"Salaire-"+r.s("id").take(8))}){Text("إعادة طباعة A4")}
                }
                if(expanded)(r["lines"] as? JsonArray).orEmpty().mapNotNull{it as? JsonObject}.forEach{day->
                    val mins=day.n("minutes").toInt()
                    Text(day.s("date")+" · "+(mins/60)+" س "+(mins%60)+" د · "+dz(day.n("amount")),color=Lux.Muted)
                }
            }
        }
    }
}
