package com.mydtf.pro

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.mydtf.client.data.Supa
import com.mydtf.client.data.friendlyError
import com.mydtf.client.ui.components.*
import com.mydtf.client.ui.theme.Lux
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Order as SortOrder
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerialName
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.time.Duration

@Serializable internal data class IndustrialHandover(
 val id:String,@SerialName("operator_name")val name:String,
 @SerialName("started_at")val start:String,@SerialName("ended_at")val end:String?=null,
 @SerialName("start_roll_m")val startRoll:Double?=null,@SerialName("end_roll_m")val endRoll:Double?=null,
 @SerialName("completed_runs")val completed:Long=0,@SerialName("confirmed_m")val meters:Double=0.0,
 @SerialName("failed_runs")val failed:Long=0,@SerialName("logged_waste_m")val waste:Double=0.0
)
@Serializable internal data class IndustrialSample(val id:Long,@SerialName("job_name")val job:String?=null,val activity:String,val progress:Double?=null,@SerialName("printed_m")val printed:Double?=null,@SerialName("planned_m")val planned:Double?=null,@SerialName("read_at")val at:String)
@Serializable internal data class IndustrialEvent(val id:Long,val kind:String,@SerialName("to_status")val status:String?=null,val note:String?=null,@SerialName("created_at")val at:String)
private object IndustrialData {
 private val sb get()=Supa.client
 suspend fun reports(id:String):List<IndustrialHandover> = sb.postgrest.rpc("dtf_industrial_report",buildJsonObject{put("p_machine",id)}).decodeAs()
 suspend fun runs(id:String):List<PxRun> = sb.from("dtf_print_runs").select{filter{eq("machine_id",id)};order("ended_at",SortOrder.DESCENDING);limit(50L)}.decodeList()
 suspend fun samples(id:String):List<IndustrialSample> = sb.from("dtf_industrial_samples").select{filter{eq("machine_id",id)};order("read_at",SortOrder.DESCENDING);limit(100L)}.decodeList()
 suspend fun events(id:String):List<IndustrialEvent> = sb.from("dtf_machine_events").select{filter{eq("machine_id",id)};order("created_at",SortOrder.DESCENDING);limit(100L)}.decodeList()
}
private fun im(n:Double?):String=n?.takeIf{it.isFinite()&&it>=0}?.let{m2(it)}?:"—"
private fun itime(s:String?):String=parseTs(s)?.atZoneSameInstant(java.time.ZoneId.of("Africa/Algiers"))?.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM HH:mm:ss"))?:"—"

@Composable internal fun IndustrialAssignment(vm:ProViewModel,m:Machine){
 val binding=vm.pxBoard.bindings.firstOrNull{it.id==m.id}
 var selected by remember(m.id,binding?.operator){mutableStateOf(binding?.operator)}
 var error by remember(m.id){mutableStateOf<String?>(null)}
 var confirm by remember{mutableStateOf(false)}
 val scope=rememberCoroutineScope()
 LaunchedEffect(m.id,vm.authReady){if(vm.authReady){vm.reloadStaff();vm.pollPrintExp()}}
 val choices=vm.staff.filter{it.active&&it.role=="printer"}
 LuxCard(Modifier.fillMaxWidth(),highlight=true){
  SectionTitle("تعيين المشغّل · Smart Handover")
  Text("المسؤول الحالي: "+(m.operatorName?:"غير معيّن"),color=Lux.GoldLight,fontWeight=FontWeight.Bold)
  if(binding==null||vm.pxBoard.error)Text("تعذّر تأكيد التعيين؛ حدّث البيانات",color=Lux.Muted)
  if(vm.staffLoading)Text("تحميل العمال…",color=Lux.Muted)
  vm.staffError?.let{Text(it,color=Lux.Danger)}
  TextButton(onClick={scope.launch{vm.reloadStaff();vm.pollPrintExp()}}){Text("تحديث")}
  Row(horizontalArrangement=Arrangement.spacedBy(6.dp)){
   RadioButton(selected==null,{selected=null});Text("بدون عامل",modifier=Modifier.padding(top=13.dp))
  }
  choices.forEach{p->
   val other=vm.pxBoard.bindings.firstOrNull{it.id!=m.id&&it.operator==p.id}
   Row(horizontalArrangement=Arrangement.spacedBy(6.dp)){
    RadioButton(selected==p.id,{selected=p.id},enabled=other==null)
    Column(Modifier.padding(top=6.dp)){Text(p.fullName);if(other!=null)Text("معيّن على آلة أخرى",color=Lux.Muted,style=MaterialTheme.typography.bodySmall)}
   }
  }
  GoldButton("حفظ التعيين",enabled=binding!=null&&!vm.pxBoard.error&&!vm.busy&&vm.authReady&&!vm.staffLoading&&vm.staffError==null&&selected!=binding?.operator,modifier=Modifier.fillMaxWidth(),onClick={confirm=true})
  error?.let{Text(it,color=Lux.Danger)}
  Text("لا يُسمح بتغيير العامل أثناء الطباعة الجارية. يجب إلغاء تعيينه من آلته السابقة أولاً.",color=Lux.Muted,style=MaterialTheme.typography.bodySmall)
 }
 if(confirm)AlertDialog(onDismissRequest={confirm=false},title={Text("تأكيد تغيير المسؤول؟")},text={Text("سيُغلق سجل الاستلام السابق ويُسجل رصيد الرولو الحالي.")},confirmButton={TextButton(onClick={confirm=false;vm.act(onDone={e->error=e;if(e==null)scope.launch{vm.pollPrintExp()}}){Pro.assignMachine(m.id,selected)}}){Text("تأكيد")}},dismissButton={TextButton(onClick={confirm=false}){Text("إلغاء")}})
}

@Composable internal fun IndustrialQueue(vm:ProViewModel,o:MgrOrder){
 var pick by remember(o.id){mutableStateOf(o.machineId)}
 var priority by remember(o.id){mutableIntStateOf(o.priority)}
 var err by remember{mutableStateOf<String?>(null)}
 LuxCard(Modifier.fillMaxWidth()){
  SectionTitle("توجيه الطباعة والأولوية")
  Row{RadioButton(pick==null,{pick=null});Text("طابور مشترك للآلات المعيّنة",modifier=Modifier.padding(top=12.dp))}
  vm.board.filter{it.active}.forEach{m->Row{RadioButton(pick==m.id,{pick=m.id});Text(m.name+" · "+(m.operatorName?:"غير معيّن"),modifier=Modifier.padding(top=12.dp))}}
  Row(Modifier.horizontalScroll(rememberScrollState())){listOf("عادي","مهم","عاجل").forEachIndexed{i,t->TextButton(onClick={priority=i}){Text(t,color=if(priority==i)Lux.GoldLight else Lux.Muted)}}}
  GoldButton("حفظ الطابور",enabled=!vm.busy&&vm.authReady,modifier=Modifier.fillMaxWidth(),onClick={vm.act(onDone={e->err=e?:"✓ تم حفظ التوجيه والأولوية"}){Pro.setQueue(o.id,pick,priority)}})
  err?.let{Text(it,color=if(it.startsWith("✓"))Lux.Success else Lux.Danger)}
 }
}

@Composable internal fun IndustrialLiveDetails(vm:ProViewModel,m:Machine){
 val px=vm.pxCard(m)
 if(px==null)return
 val r=px.reading
 val remain=if(px.activeJob&&r?.liveQuality!="ambiguous")pxRemaining(r?.planned,r?.printed) else null
 LuxCard(Modifier.fillMaxWidth()){
  SectionTitle("Roll Intelligence · V6")
  Text("رصيد المخزون المسجل: "+im(m.rollRemaining),color=Lux.GoldLight,fontWeight=FontWeight.Bold)
  Text("المتبقي من الملف: "+im(remain),color=Lux.Ivory)
  if(remain!=null&&m.rollRemaining!=null){
   Text(if(m.rollRemaining<remain)"تنبيه: الرصيد المسجل أقل من طول الملف المتبقي" else "الرصيد المسجل يكفي حسابياً قبل احتساب الهدر",color=if(m.rollRemaining<remain)Lux.Danger else Lux.Success)
   Text("رصيد المخزون قد يتضمن خصماً مسبقاً أو خصماً عند نهاية الطباعة؛ تحقق من الرولو الفعلي.",color=Lux.Muted,style=MaterialTheme.typography.bodySmall)
  }
  if(px.activeJob){
   Text("الملف الجاري: "+(r?.job?:"غير متاح"),fontWeight=FontWeight.Bold)
   Text("معاينة الملف الأصلي غير متاحة من PrintExp حالياً؛ لا نعرض صورة غير مؤكدة.",color=Lux.Muted,style=MaterialTheme.typography.bodySmall)
   val secs=r?.remainingSeconds?.takeIf{it>=0&&r.liveQuality=="consistent"&&px.printing}
   Text("وقت متبقٍ من PrintExp: "+(secs?.let{"%02d:%02d:%02d".format(it/3600,(it/60)%60,it%60)}?:"غير متاح"),color=Lux.GoldLight)
   if(r?.copiesTotal!=null&&r.copiesDone!=null)Text("النسخ: ${r.copiesDone} / ${r.copiesTotal}",color=Lux.Muted)
   Text("السرعة اللحظية: غير متاحة من القراءة الحالية",color=Lux.Muted,style=MaterialTheme.typography.bodySmall)
  }
 }
}

@Composable internal fun IndustrialHistory(vm:ProViewModel,m:Machine){
 var mode by remember(m.id){mutableStateOf("")}
 var reports by remember(m.id){mutableStateOf<List<IndustrialHandover>?>(null)}
 var runs by remember(m.id){mutableStateOf<List<PxRun>?>(null)}
 var samples by remember(m.id){mutableStateOf<List<IndustrialSample>?>(null)}
 var events by remember(m.id){mutableStateOf<List<IndustrialEvent>?>(null)}
 var error by remember(m.id){mutableStateOf<String?>(null)}
 var reload by remember{mutableIntStateOf(0)}
 LaunchedEffect(m.id,mode,reload,vm.authReady){
  if(!vm.authReady||mode.isEmpty())return@LaunchedEffect
  try{error=null;when(mode){"handover"->reports=IndustrialData.reports(m.id);"runs"->runs=IndustrialData.runs(m.id);"replay"->samples=IndustrialData.samples(m.id);"events"->events=IndustrialData.events(m.id)}}catch(e:CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}
 }
 SectionTitle("سجل الآلة")
 Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(5.dp)){
  listOf("handover" to "الاستلام","runs" to "الطبعات","replay" to "التقدّم","events" to "الأعطال").forEach{(key,label)->TextButton(onClick={mode=if(mode==key)"" else key}){Text(label,color=if(mode==key)Lux.GoldLight else Lux.Muted)}}
 }
 if(mode.isNotEmpty())TextButton(onClick={reload++}){Text("تحديث السجل")}
 error?.let{Text(it,color=Lux.Danger)}
 when(mode){
  "handover"->{
   Text("الإنتاج المؤكد من PrintExp خلال فترة الاستلام فقط، وليس إجمالي الدوام.",color=Lux.Muted,style=MaterialTheme.typography.bodySmall)
   if(reports==null)Text("بانتظار البيانات") else if(reports!!.isEmpty())Text("لا توجد فترات استلام")
   reports.orEmpty().take(20).forEach{h->LuxCard(Modifier.fillMaxWidth()){
    Text(h.name,fontWeight=FontWeight.Bold);Text(itime(h.start)+" ← "+(h.end?.let{itime(it)}?:"مستمر"),color=Lux.Muted)
    Text("الرولو: "+im(h.startRoll)+" ← "+im(h.endRoll))
    Text("طبعات مؤكدة: "+h.completed+" · "+im(h.meters),color=Lux.Success)
    Text("فشل / إلغاء: "+h.failed+" · هدر مسجل: "+im(h.waste),color=Lux.Muted)
   }}
  }
  "runs"->{
   if(runs==null)Text("بانتظار البيانات") else if(runs!!.isEmpty())Text("لا توجد طبعات")
   runs.orEmpty().take(30).forEachIndexed{i,r->
    val duplicate=r.outcome=="completed"&&r.job!=null&&runs.orEmpty().drop(i+1).any{prev->prev.job==r.job&&prev.outcome=="completed"&&prev.planned==r.planned}
    LuxCard(Modifier.fillMaxWidth()){
     Text(r.job?:"اسم غير متاح",fontWeight=FontWeight.Bold)
     Text(itime(r.endedAt)+" · "+im(r.reported),color=Lux.Muted)
     Text(when(r.outcome){"completed"->"مكتملة";"failed"->"فشلت";"cancelled"->"ملغاة";else->"غير مؤكدة"},color=if(r.outcome=="completed")Lux.Success else Lux.Danger)
     if(r.review)Text("تحتاج مراجعة",color=Lux.Danger)
     if(duplicate)Text("ملف مطابق بالاسم والطول — احتمال تكرار، تحقق قبل اتخاذ إجراء.",color=Lux.GoldLight,style=MaterialTheme.typography.bodySmall)
    }
   }
  }
  "replay"->{
   Text("آخر 100 قراءة متباعدة (حتى 30 يوماً). لا تمثل فيديو.",color=Lux.Muted,style=MaterialTheme.typography.bodySmall)
   if(samples==null)Text("بانتظار البيانات") else if(samples!!.isEmpty())Text("لا توجد قراءات محفوظة بعد")
   samples.orEmpty().take(30).forEach{s->LuxCard(Modifier.fillMaxWidth()){
    Text(s.job?:"—",fontWeight=FontWeight.Bold);Text(itime(s.at)+" · "+s.activity,color=Lux.Muted)
    Text("التقدّم: "+(s.progress?.let{"%.1f%%".format(it)}?:"—")+" · المطبوع: "+im(s.printed)+" · المتبقي: "+im(pxRemaining(s.planned,s.printed)))
   }}
  }
  "events"->{
   if(events==null)Text("بانتظار البيانات") else if(events!!.isEmpty())Text("لا توجد أحداث")
   events.orEmpty().take(30).forEach{e->LuxCard(Modifier.fillMaxWidth()){
    Text(when(e.status){"down"->"عطل";"maintenance"->"صيانة";"idle"->"انتظار";"running"->"طباعة";else->e.kind},fontWeight=FontWeight.Bold)
    Text(e.note?:"—",color=Lux.Muted);Text(itime(e.at),color=Lux.Muted)
   }}
  }
 }
}
