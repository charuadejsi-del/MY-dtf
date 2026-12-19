package com.mydtf.pro
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.horizontalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.theme.Lux
import com.mydtf.client.data.friendlyError
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.json.*
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

private fun JsonObject.ds(k:String)=(get(k) as? JsonPrimitive)?.contentOrNull.orEmpty()
private fun JsonObject.dn(k:String)=(get(k) as? JsonPrimitive)?.longOrNull?:0L
private fun JsonObject.dr(k:String)=(get(k) as? JsonArray).orEmpty().mapNotNull{it as? JsonObject}
private fun dMoney(v:Long)=String.format(java.util.Locale.FRANCE,"%,.2f دج",v/100.0)
private fun dStatus(s:String)=when(s){"pending"->"قيد المراجعة";"approved"->"معتمد";"rejected"->"مرفوض";"paid"->"تم الدفع";"resolved"->"تمت المعالجة";"cancelled"->"ملغى";else->s}
private fun dToday()=LocalDate.now(ZoneId.of("Africa/Algiers")).toString()
@Composable internal fun DisciplineBoard(admin:Boolean,onLogout:(()->Unit)?=null){
 val scope=rememberCoroutineScope()
 var data by remember{mutableStateOf<JsonObject?>(null)}
 var err by remember{mutableStateOf("")};var busy by remember{mutableStateOf(false)}
 var page by remember{mutableStateOf("new")};var worker by remember{mutableStateOf("")};var search by remember{mutableStateOf("")}
 var kind by remember{mutableStateOf("reward")};var reason by remember{mutableStateOf("")};var mins by remember{mutableStateOf("30")}
 var day by remember{mutableStateOf(dToday())};var note by remember{mutableStateOf("")}
 var req by remember{mutableStateOf(UUID.randomUUID().toString())}
 var decision by remember{mutableStateOf<Triple<String,String,String>?>(null)}
 var decisionNote by remember{mutableStateOf("")};var method by remember{mutableStateOf("cash")};var source by remember{mutableStateOf("reception")}
 fun action(block:suspend ()->Unit){if(busy)return;scope.launch{busy=true;err="";try{block();data=Pro.rpcJson("chronos_discipline_board") as? JsonObject}catch(e:CancellationException){throw e}catch(e:Exception){err=friendlyError(e)}finally{busy=false}}}
 LaunchedEffect(Unit){action{}}
 Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(10.dp)){
  LuxCard(Modifier.fillMaxWidth(),highlight=true){Text("debieb Discipline",style=MaterialTheme.typography.headlineSmall);Text("المكافآت والانضباط · "+(if(admin)"المدير" else "المسيّر"));Row{TextButton(onClick={action{}},enabled=!busy){Text("تحديث")};if(onLogout!=null)TextButton(onClick=onLogout){Text("خروج")}}}
  Row(Modifier.horizontalScroll(rememberScrollState())){(listOf("new" to "عملية جديدة","events" to "السجل")+if(admin)listOf("requests" to "طلبات العمال")else emptyList()).forEach{(k,v)->TextButton(onClick={page=k}){Text(v,color=if(page==k)Lux.Success else Lux.Muted)}}}
  if(err.isNotEmpty())Text(err,color=Lux.Danger)
  if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
  val d=data
  if(d!=null&&page=="new"){
   OutlinedTextField(search,{search=it},label={Text("ابحث عن عامل")},modifier=Modifier.fillMaxWidth())
   d.dr("workers").filter{it.ds("name").contains(search,true)}.forEach{w->TextButton(onClick={worker=w.ds("id")}){Text((if(worker==w.ds("id"))"✓ " else "")+w.ds("name"))}}
   if(worker.isNotEmpty()){
    Row{TextButton(onClick={kind="reward";reason=""}){Text("مكافأة",color=Lux.Success)};TextButton(onClick={kind="penalty";reason=""}){Text("مخالفة",color=Lux.Danger)}}
    d.dr("reasons").filter{it.ds("kind")==kind}.forEach{r->TextButton(onClick={reason=r.ds("code")}){Text((if(reason==r.ds("code"))"✓ " else "")+r.ds("category")+" · "+r.ds("label"))}}
    Row(Modifier.horizontalScroll(rememberScrollState())){listOf(15,30,60,90,120,180).forEach{m->TextButton(onClick={mins=m.toString()}){Text("$m د",color=if(mins==m.toString())Lux.Success else Lux.Muted)}}}
    OutlinedTextField(mins,{mins=it.filter{c->c.isDigit()}.take(3)},label={Text("الدقائق")})
    OutlinedTextField(day,{day=it.take(10)},label={Text("التاريخ YYYY-MM-DD")})
    OutlinedTextField(note,{note=it.take(500)},label={Text("ملاحظات")})
    Button(enabled=!busy&&reason.isNotEmpty()&&(mins.toIntOrNull()?:0) in 1..480,onClick={val args=buildJsonObject{put("p_id",req);put("p_worker",worker);put("p_day",day);put("p_code",reason);put("p_minutes",mins.toInt());put("p_note",note)};action{Pro.rpcJson("chronos_discipline_add",args);req=UUID.randomUUID().toString();reason="";note="";page="events"}}){Text("إرسال للاعتماد")}
   }
  }
  if(d!=null&&page=="events")d.dr("events").forEach{e->
   LuxCard(Modifier.fillMaxWidth()){
    Text(e.ds("worker_name")+" · "+e.ds("day"));Text(e.ds("reason_label"),color=if(e.ds("kind")=="reward")Lux.Success else Lux.Danger);Text(e.dn("minutes").toString()+" د · "+dStatus(e.ds("status")));Text("المسؤول: "+e.ds("actor_name")+" · "+e.ds("note"));if(e.dn("amount")>0)Text(dMoney(e.dn("amount")))
    if(admin)Row(Modifier.horizontalScroll(rememberScrollState())){if(e.ds("status")=="pending"){TextButton(onClick={decision=Triple("event",e.ds("id"),"approved");decisionNote=""}){Text("اعتماد")};TextButton(onClick={decision=Triple("event",e.ds("id"),"rejected");decisionNote=""}){Text("رفض")}}else if(e.ds("status")=="approved")TextButton(onClick={decision=Triple("event",e.ds("id"),"cancelled");decisionNote=""}){Text("إلغاء")}}
   }
  }
  if(d!=null&&admin&&page=="requests")d.dr("requests").forEach{r->
   LuxCard(Modifier.fillMaxWidth()){
    Text(r.ds("worker_name")+" · "+dStatus(r.ds("status")));Text(if(r.ds("kind")=="advance")"تسبيق "+dMoney(r.dn("amount")) else "طلب مراجعة");Text(r.ds("note"))
    Row(Modifier.horizontalScroll(rememberScrollState())){if(r.ds("status")=="pending"){TextButton(onClick={decision=Triple("request",r.ds("id"),if(r.ds("kind")=="advance")"approved" else "resolved");decisionNote=""}){Text(if(r.ds("kind")=="advance")"موافقة" else "معالجة")};TextButton(onClick={decision=Triple("request",r.ds("id"),"rejected");decisionNote=""}){Text("رفض")}};if(r.ds("status")=="approved"){TextButton(onClick={decision=Triple("request",r.ds("id"),"paid");decisionNote=""}){Text("تأكيد التسليم الفعلي")};TextButton(onClick={decision=Triple("request",r.ds("id"),"rejected");decisionNote=""}){Text("رفض")}}}
   }
  }
  Text("المخالفات تسجل للمراجعة ولا تخصم الأجر تلقائياً. المكافآت المعتمدة تضاف للأجر بالسعر العادي.",color=Lux.Muted)
 }
 decision?.let{d->AlertDialog(onDismissRequest={if(!busy)decision=null},title={Text(dStatus(d.third))},text={
  Column(Modifier.verticalScroll(rememberScrollState())){
   OutlinedTextField(decisionNote,{decisionNote=it.take(200)},label={Text("سبب القرار")})
   if(d.third=="paid"){Text("أكد فقط بعد تسليم المال فعلياً");Row{listOf("cash","transfer","other").forEach{m->TextButton(onClick={method=m}){Text(m,color=if(method==m)Lux.Success else Lux.Muted)}}};if(method=="cash")listOf("reception","vault1","vault2","none").forEach{s->TextButton(onClick={source=s}){Text(s,color=if(source==s)Lux.Success else Lux.Muted)}}}
  }
 },confirmButton={TextButton(enabled=!busy&&decisionNote.isNotBlank(),onClick={val args=buildJsonObject{put("p_id",d.second);put("p_status",d.third);put("p_note",decisionNote);if(d.first=="request"){put("p_method",if(d.third=="paid")JsonPrimitive(method) else JsonNull);put("p_source",if(d.third=="paid"&&method=="cash"&&source!="none")JsonPrimitive(source) else JsonNull)}};action{Pro.rpcJson(if(d.first=="event")"chronos_discipline_decide" else "chronos_workforce_decide",args);decision=null}}){Text("تأكيد")}},dismissButton={TextButton(onClick={decision=null},enabled=!busy){Text("رجوع")}})}
}
@Composable internal fun WorkerDiscipline(vm:ProViewModel){
 val scope=rememberCoroutineScope();var data by remember(vm.me?.id){mutableStateOf<JsonObject?>(null)}
 var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};var kind by remember{mutableStateOf("advance")}
 var amount by remember{mutableStateOf("5000")};var note by remember{mutableStateOf("")};var req by remember{mutableStateOf(UUID.randomUUID().toString())}
 fun run(block:suspend ()->Unit){if(busy)return;scope.launch{busy=true;error="";try{block();data=Pro.rpcJson("chronos_workforce_my") as? JsonObject}catch(e:CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}finally{busy=false}}}
 LaunchedEffect(vm.me?.id){run{}}
 LuxCard(Modifier.fillMaxWidth(),highlight=true){Text("مساحتي المهنية",style=MaterialTheme.typography.titleLarge);TextButton(onClick={run{}},enabled=!busy){Text("تحديث")};if(error.isNotEmpty())Text(error,color=Lux.Danger)
 Row{TextButton(onClick={kind="advance"}){Text("طلب تسبيق")};TextButton(onClick={kind="review"}){Text("طلب مراجعة")}}
 if(kind=="advance"){Row(Modifier.horizontalScroll(rememberScrollState())){listOf(1000,2000,5000,10000).forEach{a->TextButton(onClick={amount=a.toString()}){Text(a.toString())}}};OutlinedTextField(amount,{amount=it.filter{c->c.isDigit()}.take(7)},label={Text("المبلغ بالدينار")})}
 OutlinedTextField(note,{note=it.take(500)},label={Text("ملاحظة / سبب المراجعة")})
 Button(enabled=!busy&&(if(kind=="advance")(amount.toLongOrNull()?:0)>0 else note.isNotBlank()),onClick={val args=buildJsonObject{put("p_id",req);put("p_kind",kind);put("p_amount",if(kind=="advance")amount.toLong()*100 else 0L);put("p_note",note)};run{Pro.rpcJson("chronos_workforce_request",args);req=UUID.randomUUID().toString();note=""}}){Text("إرسال الطلب")}
 }
 data?.dr("events").orEmpty().forEach{e->LuxCard(Modifier.fillMaxWidth()){Text((if(e.ds("kind")=="reward")"+" else "−")+e.dn("minutes")+" د · "+dStatus(e.ds("status")),color=if(e.ds("kind")=="reward")Lux.Success else Lux.Danger);Text(e.ds("reason_label"));Text(e.ds("day")+" · "+e.ds("note"));if(e.dn("amount")>0)Text(dMoney(e.dn("amount")));Text(e.ds("decision_note"),color=Lux.Muted)}}
 data?.dr("requests").orEmpty().forEach{r->LuxCard(Modifier.fillMaxWidth()){Text((if(r.ds("kind")=="advance")"تسبيق "+dMoney(r.dn("amount")) else "طلب مراجعة")+" · "+dStatus(r.ds("status")));Text(r.ds("note"));Text(r.ds("decision_note"),color=Lux.Muted)}}
}
