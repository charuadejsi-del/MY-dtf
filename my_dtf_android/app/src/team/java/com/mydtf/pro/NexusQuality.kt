package com.mydtf.pro

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.components.LuxField
import com.mydtf.client.ui.theme.Lux
import com.mydtf.client.data.friendlyError
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.json.*
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

private fun JsonObject.qs(k:String)=(get(k) as? JsonPrimitive)?.contentOrNull.orEmpty()
private fun JsonObject.qn(k:String)=qs(k).toBigDecimalOrNull()
private fun JsonObject.qpending()=qn("accepted_m")==null && qs("outcome") in setOf("cancelled","failed")
private fun qm(v:BigDecimal?)=v?.stripTrailingZeros()?.toPlainString()?.plus(" م")?:"—"

@Composable internal fun NexusQualityCard(vm:ProViewModel,machine:String?=null,compact:Boolean=false,autoPrompt:Boolean=false){
 val ctx=LocalContext.current;val scope=rememberCoroutineScope()
 val prefs=remember{ctx.getSharedPreferences("nexus_quality_prompt",0)}
 var rows by remember{mutableStateOf<List<JsonObject>>(emptyList())};var days by remember{mutableStateOf(7)}
 var loading by remember{mutableStateOf(true)};var error by remember{mutableStateOf<String?>(null)};var refresh by remember{mutableStateOf(0)}
 var selected by remember{mutableStateOf<JsonObject?>(null)}
 LaunchedEffect(vm.authReady,vm.tick,machine,refresh,days){
  if(!vm.authReady)return@LaunchedEffect
  try{
   val today=LocalDate.now(ZoneId.of("Africa/Algiers"))
   val result=Pro.rpcJson("dtf_quality_runs",buildJsonObject{put("p_from",today.minusDays((days-1).toLong()).toString());put("p_to",today.toString());if(machine!=null)put("p_machine",machine)})
   rows=(result as? JsonArray).orEmpty().mapNotNull{it as? JsonObject};error=null
   if(autoPrompt&&machine!=null&&selected==null){
    val recent=rows.firstOrNull{r->r.qpending()&&!prefs.getBoolean(r.qs("id"),false)&&runCatching{val age=java.time.Duration.between(Instant.parse(r.qs("created_at")),Instant.now()).seconds;age in 0L..600L}.getOrDefault(false)}
    if(recent!=null){prefs.edit().putBoolean(recent.qs("id"),true).apply();selected=recent}
   }
  }catch(e:CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}finally{loading=false}
 }
 LuxCard(Modifier.fillMaxWidth()){
  Text("NEXUS EXPERIENCE X",color=Lux.GoldLight)
  Text("جودة الإنتاج والاسترجاع",style=MaterialTheme.typography.titleLarge)
  Text("الصالح والهدر والمتبقي لكل طبعة؛ لا خصم جديد للفيلم.",color=Lux.Muted)
  Row(horizontalArrangement=Arrangement.spacedBy(4.dp)){
   if(!compact)listOf(1 to "اليوم",7 to "7 أيام",30 to "30 يوماً").forEach{(n,s)->FilterChip(selected=days==n,onClick={days=n},label={Text(s)})}
   TextButton(onClick={refresh++}){Text("تحديث")}
  }
  val pending=rows.filter{it.qpending()}
  if(pending.isNotEmpty())Text("تقييم مطلوب: "+pending.size,color=Lux.GoldLight)
  error?.let{Text(it,color=Lux.Danger)}
  if(loading)LinearProgressIndicator(Modifier.fillMaxWidth())
  else{
   val visible=if(compact)pending.take(5) else rows.sortedByDescending{it.qpending()}.take(30)
   if(visible.isEmpty()&&error==null)Text("لا توجد طبعات للمراجعة في الفترة",color=Lux.Muted)
   visible.forEach{r->
    HorizontalDivider()
    Text(r.qs("job_name"),fontWeight=FontWeight.Bold)
    val state=when(r.qs("outcome")){"cancelled"->"ملغاة";"failed"->"فاشلة";"completed"->"مكتملة";else->r.qs("outcome")}
    Text(r.qs("machine_name")+" · "+state+if(r.qs("order_code").isNotBlank())" · MD"+r.qs("order_code") else "",color=Lux.Muted)
    Text("المطبوع: "+qm(r.qn("reported_m"))+" · المطلوب: "+qm(r.qn("planned_m")))
    if(r.qn("accepted_m")==null)TextButton(onClick={selected=r}){Text("تقييم الصالح والتالف")}
    else{Text("صالح: "+qm(r.qn("accepted_m"))+" · هدر: "+qm(r.qn("waste_m"))+" · متبقٍ: "+qm(r.qn("remaining_m")),color=Lux.Success);Text(r.qs("reason"),color=Lux.Muted)}
   }
   if(!compact&&rows.size>30)Text("أحدث 30 نتيجة مع أولوية الطبعات الملغاة؛ اختر فترة أقصر.",color=Lux.Muted)
  }
 }
 selected?.let{r->key(r.qs("id")){QualityDialog(r,onClose={selected=null},onSaved={selected=null;refresh++})}}
}

@Composable private fun QualityDialog(run:JsonObject,onClose:()->Unit,onSaved:()->Unit){
 val scope=rememberCoroutineScope()
 val reported=run.qn("reported_m")?:BigDecimal.ZERO;val planned=run.qn("planned_m")
 var accepted by remember{mutableStateOf("")};var reason by remember{mutableStateOf("")};var busy by remember{mutableStateOf(false)};var err by remember{mutableStateOf<String?>(null)}
 var req by remember{mutableStateOf<Pair<String,String>?>(null)}
 val amount=accepted.trim().replace(',','.').toBigDecimalOrNull()
 val valid=amount!=null&&amount>=BigDecimal.ZERO&&amount<=reported&&amount.stripTrailingZeros().scale()<=3&&reason.trim().length in 3..450
 AlertDialog(onDismissRequest={if(!busy)onClose()},title={Text("تأكيد جودة الطباعة")},text={
  Column(verticalArrangement=Arrangement.spacedBy(8.dp)){
   Text(run.qs("job_name"),fontWeight=FontWeight.Bold)
   Text("المطبوع: "+qm(reported)+" · المطلوب: "+qm(planned))
   Text("هل الجزء المطبوع صالح؟ افحصه فعلياً. لا يخصم التقييم من الرولو مرة أخرى.")
   Row(horizontalArrangement=Arrangement.spacedBy(4.dp)){
    TextButton(enabled=!busy,onClick={accepted=reported.toPlainString();reason="الجزء المطبوع صالح بالكامل"}){Text("صالح")}
    TextButton(enabled=!busy,onClick={accepted="0";reason="الجزء المطبوع تالف بالكامل"}){Text("تالف")}
    TextButton(enabled=!busy,onClick={accepted="";reason=""}){Text("جزئي")}
   }
   LuxField(accepted,{if(!busy)accepted=it},"الأمتار الصالحة",keyboard=KeyboardType.Decimal)
   LuxField(reason,{if(!busy)reason=it.take(450)},"سبب التقييم")
   if(amount!=null&&amount>=BigDecimal.ZERO&&amount<=reported)Text("الهدر: "+qm(reported-amount)+(planned?.let{" · المتبقي لهذه الطبعة: "+qm((it-amount).max(BigDecimal.ZERO))}?:""))
   err?.let{Text(it,color=Lux.Danger)}
   Text("التقييم نهائي بعد الحفظ ولا يغلق الطلبية.",color=Lux.Muted)
  }
 },confirmButton={TextButton(enabled=valid&&!busy,onClick={
   val value=amount?:return@TextButton
   val key=value.stripTrailingZeros().toPlainString()+":"+reason.trim()
   val id=req?.takeIf{it.first==key}?.second?:UUID.randomUUID().toString().also{req=key to it}
   busy=true;err=null
   scope.launch{try{
    Pro.rpcJson("dtf_quality_assess",buildJsonObject{put("p_run",run.qs("id"));put("p_accepted",JsonPrimitive(value));put("p_reason",reason.trim());put("p_request",id)})
    onSaved()
   }catch(e:CancellationException){throw e}catch(e:Exception){err=friendlyError(e)}finally{busy=false}}
  }){Text(if(busy)"جارٍ الحفظ…" else "تأكيد التقييم")}},dismissButton={TextButton(enabled=!busy,onClick=onClose){Text("لاحقاً")}})
}
