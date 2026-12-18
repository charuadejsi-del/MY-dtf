package com.mydtf.pro
import com.mydtf.client.ui.components.LiquidAlertDialog
import androidx.compose.runtime.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.mydtf.client.data.friendlyError
import com.mydtf.client.ui.components.*
import com.mydtf.client.ui.theme.Lux
import kotlinx.coroutines.launch
import kotlinx.coroutines.delay
import kotlinx.coroutines.CancellationException
import java.util.UUID
private data class PressRequest(val request:String,val item:String?,val qty:Int,val expected:Int,val all:Boolean)
private val pressStages=listOf("design" to "عند المصمم","print" to "في الطباعة","collect" to "جاهزة للاستلام من الطابع","press" to "قيد الضغط","finished" to "مكتملة اليوم")
private fun pressGroup(o:ManualPress)=when{ o.done==o.total->"finished";o.status in listOf("new","in_design")->"design";!o.printReady->"print";!o.received->"collect";else->"press" }
private fun pressLabel(o:ManualPress)=when(o.status){"ready_to_print"->"تنتظر الطباعة";"printing"->"قيد الطباعة";else->if(o.status=="printed"&&!o.printReady)"بانتظار تأكيد طباعة جميع الملفات" else pressStages.first{it.first==pressGroup(o)}.second}
@Composable fun PressScreen(){
 val scope=rememberCoroutineScope();var queue by remember{mutableStateOf<List<ManualPress>>(emptyList())};var stats by remember{mutableStateOf(PressStats())};var busy by remember{mutableStateOf(false)};var err by remember{mutableStateOf("")}
 var filter by remember{mutableStateOf("all")};var search by remember{mutableStateOf("")};var history by remember{mutableStateOf(false)}
 val pending=remember{mutableStateMapOf<String,PressRequest>()};val amounts=remember{mutableStateMapOf<String,String>()}
 var finish by remember{mutableStateOf<ManualPress?>(null)};var seq by remember{mutableIntStateOf(0)}
 suspend fun load(){val id=++seq;try{val q=ManualApi.queue();val s=ManualApi.pressStats();if(id==seq){queue=q;stats=s}}catch(e:CancellationException){throw e}catch(e:Exception){if(id==seq)err=friendlyError(e)}}
 fun run(block:suspend()->Unit){if(busy)return;busy=true;err="";scope.launch{try{block();load()}catch(e:CancellationException){throw e}catch(e:Exception){err=friendlyError(e);OperationalReads.invalidate("ready");load()}finally{busy=false}}}
 fun submit(o:ManualPress,req:PressRequest){if(busy)return;pending[o.id]=req;run{ManualApi.pressRecord(o.id,req.request,req.item,req.qty,req.expected,req.all);pending.remove(o.id);req.item?.let{amounts.remove(it)}}}
 val readyTick=OperationalReads.tick("ready")
 val healthy=OperationalReads.healthy
 LaunchedEffect(readyTick,healthy){load();if(!healthy)while(true){delay(30000);load()}}
 LaunchedEffect(Unit){var day=java.time.LocalDate.now(java.time.ZoneId.of("Africa/Algiers"));while(true){delay(60_000);val next=java.time.LocalDate.now(java.time.ZoneId.of("Africa/Algiers"));if(next!=day){day=next;OperationalReads.invalidate("ready")}}}
 ManualPage{
  Text("محطة الضغط",style=MaterialTheme.typography.titleLarge)
  Text("متابعة الطلبيات من التصميم إلى التسليم",color=Lux.Muted)
  BinGreenQueue(0,onChange={scope.launch{load()}})
  pressStages.chunked(2).forEach{g->Row(horizontalArrangement=Arrangement.spacedBy(6.dp)){g.forEach{(id,label)->FilterChip(selected=filter==id,onClick={filter=if(filter==id)"all" else id},label={Text(label+" · "+queue.count{pressGroup(it)==id})},modifier=Modifier.weight(1f))}}}
  LuxField(search,{search=it},"بحث برقم الطلبية أو المنتج")
  Row{TextButton(onClick={filter="all"}){Text("كل الطلبيات")};TextButton(onClick={OperationalReads.invalidate("ready")}){Text("تحديث")};TextButton(onClick={history=!history}){Text("السجل")}}
  LuxCard(Modifier.fillMaxWidth()){
   Text("إنتاج العمال",style=MaterialTheme.typography.titleMedium)
   stats.workers.forEach{Text(it.name+" · اليوم "+it.today+" · الشهر "+it.month+" قطعة")}
   if(history)stats.recent.forEach{Text("MD"+it.code+" · "+it.name+" · "+it.qty+" قطعة · "+it.createdAt.take(16).replace("T"," "))}
  }
  val visible=queue.filter{o->(filter=="all"||pressGroup(o)==filter)&&("MD"+o.code+" "+o.items.joinToString(" "){it.productName+" "+it.variantName}).contains(search,true)}
  if(visible.isEmpty())Text("لا توجد طلبيات في هذه المرحلة")
  visible.forEach{o->key(o.id){
   LuxCard(Modifier.fillMaxWidth()){
    Text("MD"+o.code,style=MaterialTheme.typography.titleLarge);BinLocation(o.bins);Text(pressLabel(o),color=if(pressGroup(o) in listOf("collect","finished"))Lux.Success else Lux.GoldLight)
    Text("موعد الاستلام: "+o.promised.orEmpty().take(16).replace("T"," "))
    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){Text("المطلوب "+o.total);Text("تم "+o.done,color=Lux.Success);Text("باقي "+(o.total-o.done))}
    LinearProgressIndicator(progress={if(o.total>0)o.done.toFloat()/o.total else 0f},modifier=Modifier.fillMaxWidth())
    if(o.received)Text("استلمها "+o.receivedByName.orEmpty(),color=Lux.Muted)
    if(pressGroup(o)=="collect"){Text("انتهت طباعة جميع الملفات — اذهب لاستلام DTF");GoldButton("تأكيد استلام DTF",{run{ManualApi.receive(o.id)}},enabled=!busy,modifier=Modifier.fillMaxWidth())}
    if(o.legacyUnallocated>0)Text("قطع قديمة غير موزعة على المنتجات: "+o.legacyUnallocated,color=Lux.Danger)
    o.items.forEach{i->key(i.id){
     HorizontalDivider();Text(i.productName+" · "+i.variantName);Text(if(i.origin=="customer")"سلعة الزبون" else "سلعة الورشة",color=Lux.Muted)
     Text("المطلوب "+i.quantity+" · المنجز "+i.pressDone+" · المتبقي "+(i.quantity-i.pressDone))
     if(pressGroup(o)=="press"&&i.pressDone<i.quantity&&o.legacyUnallocated==0&&pending[o.id]==null){
      val n=amounts[i.id].orEmpty().toIntOrNull()?:0
      OutlinedTextField(value=amounts[i.id].orEmpty(),onValueChange={amounts[i.id]=numericText(it).filter{c->c in '0'..'9'}},label={Text("عدد القطع المنجزة")},keyboardOptions=androidx.compose.foundation.text.KeyboardOptions(keyboardType=androidx.compose.ui.text.input.KeyboardType.Number),singleLine=true,modifier=Modifier.fillMaxWidth(),enabled=!busy)
      GoldButton("تسجيل الكمية",{submit(o,PressRequest(UUID.randomUUID().toString(),i.id,n,i.pressDone,false))},enabled=!busy&&n in 1..(i.quantity-i.pressDone),modifier=Modifier.fillMaxWidth())
     }
    }}
    val req=pending[o.id]
    if(req!=null){Text("عملية تسجيل غير مؤكدة");GoldButton("إعادة محاولة التسجيل",{submit(o,req)},enabled=!busy,modifier=Modifier.fillMaxWidth());TextButton(enabled=!busy,onClick={pending.remove(o.id);OperationalReads.invalidate("ready");scope.launch{load()}}){Text("إلغاء المحاولة وتحديث")}}
    else if(pressGroup(o)=="press")GoldButton("ضغطت جميع القطع المتبقية ("+(o.total-o.done)+")",{finish=o},enabled=!busy,modifier=Modifier.fillMaxWidth())
    else if(pressGroup(o)=="finished")Text("اكتمل الضغط — جاهزة للاستلام",color=Lux.Success)
    else if(pressGroup(o)!="collect")Text("بانتظار إتمام الطباعة قبل بدء الضغط",color=Lux.Muted)
   }
  }}
  if(err.isNotEmpty())Text(err,color=Lux.Danger)
 }
 finish?.let{o->LiquidAlertDialog(onDismissRequest={finish=null},title={Text("تأكيد إنهاء جميع القطع")},text={Text("هل ضغطت فعلاً كل القطع المتبقية؟ عددها "+(o.total-o.done))},confirmButton={TextButton(onClick={finish=null;submit(o,PressRequest(UUID.randomUUID().toString(),null,0,o.done,true))}){Text("تأكيد")}},dismissButton={TextButton(onClick={finish=null}){Text("إلغاء")}})}
}
@Composable fun ManualPrintReleaseCard(tick:Int){
 val scope=rememberCoroutineScope();var rows by remember{mutableStateOf<List<ManualPress>>(emptyList())};var err by remember{mutableStateOf("")};var busy by remember{mutableStateOf(false)}
 LaunchedEffect(tick){try{rows=ManualApi.pendingPrints()}catch(e:CancellationException){throw e}catch(e:Exception){err=friendlyError(e)}}
 rows.forEach{o->var confirm by remember(o.id){mutableStateOf(false)}
 LuxCard(Modifier.fillMaxWidth()){Text("MD"+o.code+" — تأكيد انتهاء الطباعة");GoldButton("كل الملفات مطبوعة",{confirm=true},enabled=!busy,modifier=Modifier.fillMaxWidth())}
 if(confirm)LiquidAlertDialog(onDismissRequest={confirm=false},title={Text("هل انتهت جميع الملفات؟")},confirmButton={TextButton(onClick={confirm=false;busy=true;scope.launch{try{ManualApi.confirmPrint(o.id);rows=ManualApi.pendingPrints()}catch(e:CancellationException){throw e}catch(e:Exception){err=friendlyError(e)}finally{busy=false}}}){Text("تأكيد")}},dismissButton={TextButton(onClick={confirm=false}){Text("إلغاء")}})
 }
 if(err.isNotEmpty())Text(err,color=Lux.Danger)
}
