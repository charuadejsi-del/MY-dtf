package com.mydtf.pro
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.theme.Lux
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.json.*
private fun JsonObject.s(k:String)=(get(k) as? JsonPrimitive)?.contentOrNull.orEmpty()
private fun JsonObject.obj(k:String)=get(k) as? JsonObject
private fun JsonObject.arr(k:String)=(get(k) as? JsonArray).orEmpty().mapNotNull{it as? JsonObject}
private fun JsonObject.n(k:String)=s(k).toBigDecimalOrNull()
@Composable internal fun SharedProductionCard(vm:ProViewModel){
 var days by remember{mutableStateOf(7)}
 var rows by remember{mutableStateOf<List<JsonObject>>(emptyList())}
 var error by remember{mutableStateOf(false)}
 LaunchedEffect(vm.authReady,vm.tick,days){if(vm.authReady)try{rows=(Pro.rpcJson("dtf_switch_production",buildJsonObject{put("p_days",days)}) as? JsonArray).orEmpty().mapNotNull{it as? JsonObject};error=false}catch(e:CancellationException){throw e}catch(_:Exception){error=true}}
 val segments=rows.flatMap{it.obj("allocation")?.arr("segments").orEmpty()}
 LuxCard(Modifier.fillMaxWidth()){
  Text("NEXUS LIVE HANDOVER X",color=Lux.GoldLight)
  Text("الإنتاج المشترك",style=MaterialTheme.typography.titleLarge)
  Row(horizontalArrangement=Arrangement.spacedBy(5.dp)){listOf(1,7,30).forEach{n->FilterChip(selected=days==n,onClick={days=n},label={Text(if(n==1)"اليوم" else "$n أيام")})}}
  Text("الأمتار المقروءة: "+segments.mapNotNull{it.n("meters")}.fold(java.math.BigDecimal.ZERO){a,b->a+b}.toPlainString()+" م")
  if(error)Text("تعذر تحميل سجل الإنتاج",color=Lux.Danger)
  rows.take(30).forEach{r->
   HorizontalDivider()
   Text(r.s("job_name")+" · "+r.s("machine_name"))
   val a=r.obj("allocation")
   if(a?.s("review")=="true")Text("تحتاج القراءة إلى مراجعة المدير",color=Lux.GoldLight)
   a?.arr("segments").orEmpty().forEach{v->Text("من "+v.s("from_m")+" إلى "+v.s("to_m")+" م · "+v.s("meters")+" م"+if(vm.role=="printer")" — مساهمتك" else if(v.s("worker_id").isBlank())" — دون عامل" else " — عامل مسجل")}
   if(a?.s("quality_review")=="true")Text("توزيع الجودة يحتاج إلى مراجعة",color=Lux.GoldLight)
  }
  if(rows.isEmpty()&&!error)Text("لا توجد طبعات مشتركة بعد",color=Lux.Muted)
 }
}
