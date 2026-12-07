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
    LaunchedEffect(vm.authReady,vm.me?.id,workerId,reload){
        if(!vm.authReady)return@LaunchedEffect
        try{
            val data=Pro.rpcJson(if(admin)"dtf_payroll_state" else "dtf_payroll_my_slips")
            val list=if(admin)(data as? JsonObject)?.get("slips") as? JsonArray else data as? JsonArray
            entries=list?.mapNotNull{it as? JsonObject}.orEmpty().filter{workerId==null||it.s("workerId")==workerId}
            error=null
        }catch(e:CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}
    }
    Column(if(scroll)Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp) else Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(10.dp)){
        LuxCard(Modifier.fillMaxWidth(),highlight=true){
            Text(if(admin)"سجل أجور العمال" else "مستحقاتي وكشوف الأجر",style=MaterialTheme.typography.headlineSmall)
            Text(if(admin)"الدفعات المسجلة في الخادم · إعادة الطباعة دون تسجيل دفعة" else "الكشوف الصادرة من الإدارة فقط",color=Lux.Muted)
            TextButton(onClick={reload++}){Text("تحديث")}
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
                Row(horizontalArrangement=Arrangement.spacedBy(6.dp)){
                    TextButton(onClick={expanded=!expanded}){Text(if(expanded)"إخفاء التفاصيل" else "تفاصيل الأيام")}
                    if(admin)TextButton(onClick={CounterPrint.printHtml(ctx,payrollHtml(r),"Salaire-"+r.s("id").take(8))}){Text("إعادة طباعة A4")}
                }
                if(expanded)(r["lines"] as? JsonArray).orEmpty().mapNotNull{it as? JsonObject}.forEach{day->
                    val mins=day.n("minutes").toInt()
                    Text(day.s("date")+" · "+(mins/60)+" س "+(mins%60)+" د · "+dz(day.n("amount")),color=Lux.Muted)
                }
            }
        }
    }
}
