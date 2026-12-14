package com.mydtf.pro

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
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
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.serialization.json.*
import io.github.jan.supabase.postgrest.postgrest
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

private fun JsonObject.qs(k:String)=(get(k) as? JsonPrimitive)?.contentOrNull.orEmpty()
private fun JsonObject.qn(k:String)=qs(k).toBigDecimalOrNull()
private fun JsonObject.qactive()=qs("order_status") in setOf("ready_to_print","printing")
private fun JsonObject.qbool(k:String)=(get(k) as? JsonPrimitive)?.booleanOrNull==true
private fun JsonObject.qcandidates()=(get("recovery_candidates") as? JsonArray).orEmpty().mapNotNull{it as? JsonObject}
private fun JsonObject.qpending()=qn("accepted_m")==null && (qs("outcome") in setOf("cancelled","failed") || qs("recovery_job_id").isNotBlank() || qcandidates().isNotEmpty())
private fun JsonObject.qattention()=qpending() || (qactive()&&(qs("recovery_job_id").isNotBlank()||qcandidates().isNotEmpty()))
private fun qm(v:BigDecimal?)=v?.stripTrailingZeros()?.toPlainString()?.plus(" م")?:"—"

@Composable internal fun NexusQualityCard(vm:ProViewModel,machine:String?=null,compact:Boolean=false,autoPrompt:Boolean=false){
 val scope=rememberCoroutineScope()
 var rows by remember{mutableStateOf<List<JsonObject>>(emptyList())};var days by remember{mutableStateOf(7)}
 var loading by remember{mutableStateOf(true)};var error by remember{mutableStateOf<String?>(null)};var refresh by remember{mutableStateOf(0)}
 var selected by remember{mutableStateOf<JsonObject?>(null)}
 var action by remember{mutableStateOf<Pair<String,JsonObject>?>(null)}
 LaunchedEffect(vm.authReady,vm.tick,machine,refresh,days){
  if(!vm.authReady)return@LaunchedEffect
  try{
   val today=LocalDate.now(ZoneId.of("Africa/Algiers"))
   val result=Pro.rpcJson("dtf_quality_runs",buildJsonObject{put("p_from",today.minusDays((days-1).toLong()).toString());put("p_to",today.toString());if(machine!=null)put("p_machine",machine)})
   rows=(result as? JsonArray).orEmpty().mapNotNull{it as? JsonObject};error=null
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
  var onlyPending by remember{mutableStateOf(true)}
  error?.let{Text(it,color=Lux.Danger)}
  if(loading)LinearProgressIndicator(Modifier.fillMaxWidth())
  else{
   Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(10.dp)){
    SummaryStat(pending.size.toString(),"تقييم مطلوب",Modifier.weight(1f),warn=pending.isNotEmpty(),selected=onlyPending,onClick={onlyPending=true})
    SummaryStat(rows.size.toString(),"كل السجل",Modifier.weight(1f),selected=!onlyPending,onClick={onlyPending=false})
   }
   val base=if(onlyPending)pending else rows
   val visible=if(compact)base.filter{it.qattention()}.sortedByDescending{it.qpending()}.take(8) else base.sortedByDescending{it.qattention()}.take(30)
   if(visible.isEmpty()&&error==null)Text(if(onlyPending)"لا توجد طبعات تنتظر التقييم ✓" else "لا توجد طبعات في الفترة",color=Lux.Muted)
   visible.forEach{r->
    val outcome=r.qs("outcome")
    val state=when(outcome){"cancelled"->"ملغاة";"failed"->"فاشلة";"completed"->"مكتملة";else->outcome.ifBlank{"—"}}
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Lux.Surface).border(1.dp,Lux.outline,RoundedCornerShape(16.dp)).padding(12.dp),verticalArrangement=Arrangement.spacedBy(10.dp)){
     Row(verticalAlignment=Alignment.Top,horizontalArrangement=Arrangement.spacedBy(8.dp)){
      Column(Modifier.weight(1f)){
       FileTitle(r.qs("job_name"),Modifier.fillMaxWidth())
       Text(listOf(r.qs("machine_name"),r.qs("order_code").takeIf{it.isNotBlank()}?.let{"MD$it"}.orEmpty()).filter{it.isNotBlank()}.joinToString(" · "),color=Lux.Muted,fontSize=12.sp)
      }
      StatusBadge(state,when(outcome){"completed"->"ok";"cancelled","failed"->"bad";else->"gray"})
     }
     val rep=r.qn("reported_m");val plan=r.qn("planned_m")
     Metrics3(listOf("المطبوع" to qm(rep),"المطلوب" to qm(plan),"المتبقي" to if(rep!=null&&plan!=null)qm((plan-rep).max(BigDecimal.ZERO)) else "—"))
     if(r.qn("accepted_m")!=null){
      Metrics3(listOf("صالح" to qm(r.qn("accepted_m")),"هدر" to qm(r.qn("waste_m")),"متبقٍ" to qm(r.qn("remaining_m"))),listOf(Lux.Success,Tone.Bad,null))
      if(r.qs("reason").isNotBlank())Text(r.qs("reason"),color=Lux.Muted,fontSize=12.sp)
     }
     if(r.qs("recovery_job_id").isNotBlank()){
      Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Lux.Night2).padding(10.dp),verticalArrangement=Arrangement.spacedBy(6.dp)){
       Row(verticalAlignment=Alignment.CenterVertically){Text("استرجاع الملف",color=Lux.Muted,fontSize=12.sp,modifier=Modifier.weight(1f));if((r.qs("recovery_pending").toIntOrNull()?:0)>0)StatusBadge(r.qs("recovery_pending")+" تنتظر التقييم","warn")}
       FileTitle(r.qs("recovery_job"),Modifier.fillMaxWidth(),size=13)
       val target=r.qn("recovery_target_m");val acc=r.qn("recovery_accepted_m")?:BigDecimal.ZERO
       if(target!=null&&target>BigDecimal.ZERO){
        val f=(acc.toFloat()/target.toFloat()).coerceIn(0f,1f)
        Row{Text("صالح "+qm(acc)+" من "+qm(target),color=Lux.Muted,fontSize=12.sp,modifier=Modifier.weight(1f));Text("${(f*100).toInt()}%",color=Lux.Muted,fontSize=12.sp)}
        ThinBar(f)
       }
       Text("المتبقي: "+qm(r.qn("recovery_remaining_m")),color=Lux.Ivory,fontWeight=FontWeight.Bold,fontSize=13.sp)
       if(r.qactive()&&(r.qn("recovery_remaining_m")?:BigDecimal.ZERO)>BigDecimal.ZERO)Text("استكمل الطول المتبقي فقط بنفس اسم الملف أو اربط الاسم الجديد.",color=Lux.Muted,fontSize=12.sp)
       if(r.qactive()&&r.qbool("recovery_ready")&&!r.qbool("recovery_all_ready"))Text("باقي ملفات الطلبية لم تكتمل.",color=Tone.Warn,fontSize=12.sp)
      }
     }
     if(r.qbool("needs_review"))StatusBadge("قراءة تحتاج مراجعة — افحص قبل التقييم","warn")
     Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically){
      if(r.qn("accepted_m")==null)MainAction("تقييم الصالح والتالف",Modifier.weight(1f)){selected=r} else StatusBadge("تم التقييم","ok")
      if(r.qactive()&&r.qs("recovery_job_id").isNotBlank()&&r.qn("recovery_target_m")==null)SecondAction("تحديد الطول"){action="target" to r}
      if(r.qactive()&&r.qcandidates().isNotEmpty())SecondAction("ربط"){action="link" to r}
     }
     if(r.qactive()&&r.qbool("recovery_all_ready"))MainAction("تأكيد اكتمال جميع الملفات",Modifier.fillMaxWidth()){action="finish" to r}
    }
   }
   if(!compact&&rows.size>30)Text("أحدث 30 نتيجة مع أولوية الطبعات الملغاة؛ اختر فترة أقصر.",color=Lux.Muted)
  }
 }
 selected?.let{r->key(r.qs("id")){QualityDialog(r,onClose={selected=null},onSaved={selected=null;refresh++})}}
 action?.let{(kind,r)->key(kind,r.qs("id")){RecoveryActionDialog(kind,r,onClose={action=null},onSaved={action=null;refresh++;vm.refresh()})}}
}

@Composable private fun QualityDialog(run:JsonObject,onClose:()->Unit,onSaved:()->Unit,required:Boolean=false){
 val scope=rememberCoroutineScope()
 val cancelled=run.qs("outcome") in setOf("cancelled","failed")
 var cancelReason by remember{mutableStateOf("")}
 val reasons=listOf("عطل في الآلة","مشكلة الحبر أو الألوان","مشكلة الرولو","الملف غير صالح","إيقاف اختياري","سبب آخر")
 val reported=run.qn("reported_m")?:BigDecimal.ZERO;val planned=run.qn("planned_m")
 var accepted by remember{mutableStateOf("")};var reason by remember{mutableStateOf("")};var busy by remember{mutableStateOf(false)};var err by remember{mutableStateOf<String?>(null)}
 var req by remember{mutableStateOf<Pair<String,String>?>(null)}
 var needsReview by remember{mutableStateOf(run.qbool("needs_review"))}
 var readM by remember{mutableStateOf(reported.stripTrailingZeros().toPlainString())}
 val amount=accepted.trim().replace(',','.').toBigDecimalOrNull()
 val reasonText=if(!cancelled) reason.trim() else if(cancelReason=="سبب آخر") reason.trim() else cancelReason+(if(reason.isNotBlank()) " — "+reason.trim() else "")
 val valid=amount!=null&&amount>=BigDecimal.ZERO&&amount<=reported&&amount.stripTrailingZeros().scale()<=3&&reasonText.length in 3..450&&(!cancelled||cancelReason.isNotBlank())&&!needsReview
 AlertDialog(onDismissRequest={if(!busy&&!required)onClose()},title={Text(if(cancelled)"تقييم إلغاء الطباعة" else "تأكيد جودة الطباعة")},text={
  Column(Modifier.heightIn(max=520.dp).verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(10.dp)){
   FileTitle(run.qs("job_name"),Modifier.fillMaxWidth())
   Metrics3(listOf("المطبوع" to qm(reported),"المطلوب" to qm(planned),"المتبقي" to (planned?.let{qm((it-reported).max(BigDecimal.ZERO))}?:"—")))
   if(needsReview){
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Tone.WarnBg).border(1.dp,Tone.Warn.copy(alpha=.6f),RoundedCornerShape(12.dp)).padding(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
     Text("الخطوة 1: أكّد قراءة الأمتار",color=Tone.Warn,fontWeight=FontWeight.Bold)
     Text("قراءة الآلة لهذه الطبعة غير مؤكدة. اكتب الأمتار المطبوعة فعلياً ثم أكّد. ستُحدّث القائمة؛ افتح التقييم مجدداً بالأمتار المعتمدة.",fontSize=13.sp)
     LuxField(readM,{if(!busy)readM=it},"الأمتار المطبوعة فعلياً",keyboard=KeyboardType.Decimal)
     val rm=readM.trim().replace(',','.').toDoubleOrNull()
     MainAction(if(busy)"جارٍ التأكيد…" else "تأكيد القراءة",Modifier.fillMaxWidth(),enabled=!busy&&rm!=null&&rm>0.0&&rm<=500.0){
      busy=true;err=null
      scope.launch{try{
       Pro.rpcDo("dtf_confirm_print_run",buildJsonObject{put("p_run",run.qs("id"));put("p_meters",rm!!);put("p_completed",run.qs("outcome")=="completed")})
       // Never assess against the pre-confirmation meter snapshot; reload the authoritative row.
       onSaved()
      }catch(e:CancellationException){throw e}catch(e:Exception){err=friendlyError(e)}finally{busy=false}}
     }
     err?.let{Text(it,color=Lux.Danger,fontSize=13.sp)}
    }
   }
   Text(if(needsReview)"الخطوة 2: الجزء المطبوع" else "هل الجزء المطبوع صالح؟ افحصه فعلياً. لا يخصم التقييم من الرولو مرة أخرى.",color=if(needsReview)Lux.Muted else Lux.Ivory)
   Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(6.dp)){
    val choice=when{amount==null->"";amount.compareTo(reported)==0->"ok";amount.signum()==0->"bad";else->"part"}
    Box(Modifier.weight(1f)){FilterPill("صالح",choice=="ok"){if(!busy){accepted=reported.toPlainString();if(!cancelled)reason="الجزء المطبوع صالح بالكامل"}}}
    Box(Modifier.weight(1f)){FilterPill("تالف",choice=="bad"){if(!busy){accepted="0";if(!cancelled)reason="الجزء المطبوع تالف بالكامل"}}}
    Box(Modifier.weight(1f)){FilterPill("جزئي",choice=="part"){if(!busy){accepted="";reason=""}}}
   }
   LuxField(accepted,{if(!busy)accepted=it},"الأمتار الصالحة",keyboard=KeyboardType.Decimal)
   if(cancelled){Text("سبب الإلغاء (إجباري)");reasons.forEach{why->Row{RadioButton(selected=cancelReason==why,enabled=!busy,onClick={cancelReason=why});Text(why)}}}
   LuxField(reason,{if(!busy)reason=it.take(390)},if(cancelled)if(cancelReason=="سبب آخر")"اكتب السبب" else "تفاصيل إضافية" else "سبب التقييم")
   if(amount!=null&&amount>=BigDecimal.ZERO&&amount<=reported)run.qn("order_remaining_m")?.let{Text("المتبقي للزبون: "+qm((it-amount).max(BigDecimal.ZERO)),color=Lux.GoldLight)}
   if(amount!=null&&amount>=BigDecimal.ZERO&&amount<=reported)Text("الهدر: "+qm(reported-amount)+(planned?.let{" · المتبقي لهذه الطبعة: "+qm((it-amount).max(BigDecimal.ZERO))}?:""))
   if(!needsReview)err?.let{Text(it,color=Lux.Danger)}
   if(needsReview)Text("أكّد القراءة أولاً، ثم افتح التقييم من القائمة المحدّثة.",color=Tone.Warn,fontSize=13.sp)
   Text("التقييم نهائي بعد الحفظ ولا يغلق الطلبية.",color=Lux.Muted,fontSize=12.sp)
  }
 },confirmButton={TextButton(enabled=valid&&!busy,onClick={
   val value=amount?:return@TextButton
   val key=value.stripTrailingZeros().toPlainString()+":"+reasonText
   val id=req?.takeIf{it.first==key}?.second?:UUID.randomUUID().toString().also{req=key to it}
   busy=true;err=null
   scope.launch{try{
    Pro.rpcJson("dtf_quality_assess",buildJsonObject{put("p_run",run.qs("id"));put("p_accepted",JsonPrimitive(value));put("p_reason",reasonText);put("p_request",id)})
    onSaved()
   }catch(e:CancellationException){throw e}catch(e:Exception){err=friendlyError(e)}finally{busy=false}}
  }){Text(if(busy)"جارٍ الحفظ…" else "تأكيد التقييم")}},dismissButton={if(!required)TextButton(enabled=!busy,onClick=onClose){Text("لاحقاً")}})
}

@Composable private fun RecoveryActionDialog(kind:String,run:JsonObject,onClose:()->Unit,onSaved:()->Unit){
 val scope=rememberCoroutineScope()
 var value by remember{mutableStateOf("")};var cm by remember{mutableStateOf(false)};var chosen by remember{mutableStateOf("")}
 var confirm by remember{mutableStateOf(false)};var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf<String?>(null)}
 val target=value.trim().replace(',','.').toBigDecimalOrNull()?.let{if(cm)it.movePointLeft(2) else it}
 val valid=confirm&&when(kind){"target"->target!=null&&target>BigDecimal.ZERO&&target<=BigDecimal("100000")&&target.stripTrailingZeros().scale()<=3;"link"->chosen.isNotBlank();else->true}
 AlertDialog(onDismissRequest={if(!busy)onClose()},title={Text(when(kind){"target"->"تحديد طول الملف الأصلي";"link"->"ربط طبعة الاستكمال";else->"تأكيد انتهاء الطلبية"})},text={
  Column(verticalArrangement=Arrangement.spacedBy(7.dp)){
   Text("MD"+run.qs("order_code")+" · "+run.qs("job_name"))
   when(kind){
    "target"->{Text("الطول الكامل المطلوب لهذا الملف، وليس المتبقي");Row(horizontalArrangement=Arrangement.spacedBy(5.dp)){FilterChip(selected=!cm,onClick={if(!busy)cm=false},label={Text("متر")});FilterChip(selected=cm,onClick={if(!busy)cm=true},label={Text("سنتيمتر")})};LuxField(value,{if(!busy)value=it},"الطول",keyboard=KeyboardType.Decimal);target?.let{Text("الطول المعتمد: "+qm(it))}}
    "link"->{Text("اختر الملف الذي تكمله فعلياً، لا تربط ملفاً مختلفاً.");run.qcandidates().forEach{c->Row{RadioButton(selected=chosen==c.qs("job_id"),enabled=!busy,onClick={chosen=c.qs("job_id")});Text(c.qs("job_key")+" · "+qm(c.qn("remaining_m")))}}}
    else->Text("تأكد من اكتمال جميع ملفات الطلبية وصلاحيتها قبل إتاحة البون.")
   }
   Row{Checkbox(checked=confirm,onCheckedChange={confirm=it},enabled=!busy);Text("أؤكد صحة المعلومات بعد الفحص الفعلي")}
   error?.let{Text(it,color=Lux.Danger)}
  }
 },confirmButton={TextButton(enabled=valid&&!busy,onClick={
  busy=true;error=null
  scope.launch{try{
   when(kind){
    "target"->Pro.rpcDo("dtf_recovery_target",buildJsonObject{put("p_job",run.qs("recovery_job_id"));put("p_target",JsonPrimitive(target!!))})
    "link"->Pro.rpcDo("dtf_recovery_link",buildJsonObject{put("p_job",chosen);put("p_run",run.qs("id"))})
    else->Pro.finishPrinting(run.qs("order_id"))
   };onSaved()
  }catch(e:CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}finally{busy=false}}
 }){Text(if(busy)"جارٍ الحفظ…" else "تأكيد")}},dismissButton={TextButton(enabled=!busy,onClick=onClose){Text("إلغاء")}})
}

internal data class RecoveryQueueRow(val raw:JsonObject){
 val allReady get()=raw.qbool("all_ready")
 val pending get()=raw.qs("pending").toIntOrNull()?:0
 val unknown get()=raw.qs("unknown_targets").toIntOrNull()?:0
 val other get()=raw.qs("other_files").toIntOrNull()?:0
 val autoStock get()=raw.qbool("auto_stock")
 val remaining get()=raw.qn("remaining_m")
 val canStart get()=pending==0&&unknown==0&&autoStock
 fun queueMeters(fallback:Double)=if(other==0&&pending==0&&unknown==0)remaining?.toDouble()?:fallback else fallback
}
@Composable internal fun rememberRecoveryQueue(vm:ProViewModel):Map<String,RecoveryQueueRow>{
 var data by remember{mutableStateOf<Map<String,RecoveryQueueRow>>(emptyMap())}
 LaunchedEffect(vm.authReady,vm.tick){if(vm.authReady)try{
  data=(Pro.rpcJson("dtf_recovery_queue") as? JsonArray).orEmpty().mapNotNull{it as? JsonObject}.associate{it.qs("order_id") to RecoveryQueueRow(it)}
 }catch(e:CancellationException){throw e}catch(_:Exception){data=emptyMap()}}
 return data
}
@Composable internal fun RecoveryQueueInfo(rec:RecoveryQueueRow){
 Text("SMART RECOVERY",color=Lux.GoldLight,fontWeight=FontWeight.Bold)
 Text(if(rec.allReady)"كل الملفات جاهزة للتأكيد" else "المتبقي من ملفات الاسترجاع: "+qm(rec.remaining))
 (rec.raw["jobs"] as? JsonArray).orEmpty().mapNotNull{it as? JsonObject}.forEach{j->Text(j.qs("job_key")+" — "+qm(j.qn("remaining_m"))+" متبقية",color=Lux.Muted)}
 if(rec.other>0)Text("ملفات أخرى لم تكتمل: "+rec.other,color=Lux.GoldLight)
 if(rec.pending>0||rec.unknown>0)Text("راجع التقييم أو الطول من تبويب جودة الإنتاج.",color=Lux.GoldLight)
 if(!rec.autoStock&&!rec.allReady)Text("راجع المدير: الخصم التلقائي غير مفعّل.",color=Lux.Danger)
}

@Composable internal fun MandatoryCancelPrompt(vm:ProViewModel){
 var selected by remember(vm.me?.id){mutableStateOf<JsonObject?>(null)}
 LaunchedEffect(vm.authReady,vm.foreground,vm.role,vm.me?.id){
  if(!vm.authReady||!vm.foreground||vm.role!="printer")return@LaunchedEffect
  while(isActive){
   if(vm.pxBoard.anyOnline())try{   // un arrêt à évaluer ne naît que d'une impression
    val rows=(Pro.rpcJson("dtf_pending_cancel_assessments") as? JsonArray).orEmpty().mapNotNull{it as? JsonObject}
    if(selected==null||rows.none{it.qs("id")==selected?.qs("id")})selected=rows.firstOrNull()
   }catch(e:CancellationException){throw e}catch(_:Exception){}
   delay(30000)
  }
 }
 if(vm.authReady&&vm.foreground&&vm.role=="printer")selected?.let{r->key(r.qs("id")){QualityDialog(r,onClose={},onSaved={selected=null;vm.refresh()},required=true)}}
}
