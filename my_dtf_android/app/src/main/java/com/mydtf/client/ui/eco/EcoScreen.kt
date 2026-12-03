package com.mydtf.client.ui.eco

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.mydtf.client.data.Supa
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.components.LuxField
import com.mydtf.client.ui.theme.Lux
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.storage.storage
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.Dispatchers
import kotlinx.serialization.json.*
import java.time.Instant
import java.util.Locale
import java.util.UUID
import kotlin.time.Duration.Companion.minutes

private fun JsonObject.rows(k:String)= (get(k) as? JsonArray)?.mapNotNull { it as? JsonObject }.orEmpty()
private fun JsonObject.str(k:String)= (get(k) as? JsonPrimitive)?.contentOrNull
private fun JsonObject.n(k:String)=str(k)?.toDoubleOrNull()?.takeIf{it.isFinite()}
private fun JsonObject.flag(k:String)=str(k)=="true"
private fun JsonObject.obj(k:String)=get(k) as? JsonObject
private fun fmt(v:Double?)=v?.let{String.format(Locale.US,"%.2f",it)}?:"—"
private fun recent(v:String?)=runCatching{val age=java.time.Duration.between(Instant.parse(v),Instant.now()).seconds;age in -15L..45L}.getOrDefault(false)
private val states=mapOf("new" to "جديدة","design" to "التصميم","approval" to "موافقة الزبون","ready" to "جاهزة للطباعة","printing" to "طباعة","finishing" to "تشطيبات","ready_pickup" to "جاهزة للتسليم","delivered" to "سُلّمت","cancelled" to "ملغاة")
private val next=mapOf("new" to "design","design" to "approval","approval" to "ready","ready" to "printing","printing" to "finishing","finishing" to "ready_pickup","ready_pickup" to "delivered")
private suspend fun board():JsonObject=Supa.client.postgrest.rpc("eco_board",buildJsonObject{}).decodeAs<JsonObject>()
private suspend fun rpc(name:String,args:JsonObject){Supa.client.postgrest.rpc(name,args)}

@Composable
fun EcoScreen(role:String,uid:String?,onBack:(()->Unit)?=null){
 val context=LocalContext.current
 val scope=rememberCoroutineScope()
 val manager=role in setOf("admin","manager")
 var data by remember(uid){mutableStateOf<JsonObject?>(null)}
 var error by remember(uid){mutableStateOf<String?>(null)}
 var message by remember(uid){mutableStateOf<String?>(null)}
 var busy by remember(uid){mutableStateOf(false)}
 var tab by remember(role){mutableStateOf(if(role=="client")"orders" else "live")}
 var orderQuery by remember{mutableStateOf("")}
 var material by remember{mutableStateOf("")}
 var width by remember{mutableStateOf("100")}
 var length by remember{mutableStateOf("100")}
 var quantity by remember{mutableStateOf("1")}
 var note by remember{mutableStateOf("")}
 var finish by remember{mutableStateOf("")}
 var file by remember{mutableStateOf<Uri?>(null)}
 var proofOrder by remember{mutableStateOf<String?>(null)}
 var confirm by remember{mutableStateOf<JsonObject?>(null)}
 var qualityId by remember{mutableStateOf<String?>(null)}
 var qualityNote by remember{mutableStateOf("")}
 var meters by remember{mutableStateOf("")}
 var waste by remember{mutableStateOf(false)}
 var edit by remember{mutableStateOf<JsonObject?>(null)}
 var editName by remember{mutableStateOf("")}
 var editWidth by remember{mutableStateOf("")}
 var editPc by remember{mutableStateOf("")}
 var editVerified by remember{mutableStateOf(false)}
 suspend fun load(){try{data=board();error=null}catch(e:CancellationException){throw e}catch(e:Exception){error=e.message?:"تعذّر التحميل"}}
 fun act(block:suspend ()->Unit){if(busy)return;busy=true;error=null;scope.launch{try{block();message="تم الحفظ";load()}catch(e:CancellationException){throw e}catch(e:Exception){error=e.message?:"تعذر التنفيذ"}finally{busy=false}}}
 suspend fun upload(uri:Uri):String{
   val user=uid?:throw IllegalStateException("جلسة غير متاحة")
   val bytes=withContext(Dispatchers.IO){
    context.contentResolver.openInputStream(uri)?.use{input->
     val output=java.io.ByteArrayOutputStream();val buffer=ByteArray(65536);var total=0
     while(true){val n=input.read(buffer);if(n<0)break;total+=n;if(total>50*1024*1024)throw IllegalArgumentException("الملف أكبر من 50 MB");output.write(buffer,0,n)}
     output.toByteArray()
    }?:throw IllegalArgumentException("تعذر فتح الملف")
   }
   val display=context.contentResolver.query(uri,arrayOf(android.provider.OpenableColumns.DISPLAY_NAME),null,null,null)?.use{if(it.moveToFirst())it.getString(0) else null}
   val name=(display?:"design").replace(Regex("[^a-zA-Z0-9._-]"),"_").take(120).ifBlank{"design"}
   val path="$user/${UUID.randomUUID()}/$name"
   Supa.client.storage.from("eco-designs").upload(path,bytes){upsert=false}
   return path
 }
 val picker=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()){uri->if(uri!=null){val o=proofOrder;if(o==null)file=uri else act{val path=upload(uri);rpc("eco_set_proof",buildJsonObject{put("p_id",o);put("p_path",path)});proofOrder=null}}else proofOrder=null}
 fun open(path:String){scope.launch{try{val url=Supa.client.storage.from("eco-designs").createSignedUrl(path,2.minutes);context.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse(url)))}catch(e:Exception){error=e.message}}}
 LaunchedEffect(uid,role){if(uid!=null)while(true){if(!busy)load();delay(5000)}}
 val d=data
 val materials=d?.rows("materials").orEmpty()
 val machines=d?.rows("machines").orEmpty()
 val orders=d?.rows("orders").orEmpty().filter{orderQuery.isBlank()||com.mydtf.core.TitaniumRules.matches(orderQuery,"ECO-"+it.str("code"),it.str("status"),it.str("note"),materials.firstOrNull{m->m.str("id")==it.str("material_id")}?.str("name"))}
 val selected=materials.firstOrNull{it.str("id")==material}
 val area=(width.toDoubleOrNull()?:0.0)*(length.toDoubleOrNull()?:0.0)*(quantity.toIntOrNull()?:0)/10000
 LazyColumn(Modifier.fillMaxSize().padding(12.dp),contentPadding=PaddingValues(bottom=48.dp),verticalArrangement=Arrangement.spacedBy(10.dp)){
  item{
   LuxCard(Modifier.fillMaxWidth()){
    if(onBack!=null) TextButton(onClick=onBack){Text("رجوع")}
    Text("NEXUS X V9.5 · ECO-SOLVENT",style=MaterialTheme.typography.titleLarge,color=Lux.Success)
    Text("قسم مستقل · Powered by Fares Kahoul",color=Lux.Muted)
    if(role!="client")Row(horizontalArrangement=Arrangement.spacedBy(4.dp)){
     listOf("live" to "الآلة","orders" to "المهام","runs" to "السجل","maintenance" to "الصيانة").forEach{(id,label)->TextButton(onClick={tab=id}){Text(label,color=if(tab==id)Lux.Success else Lux.Muted)}}
    }
    TextButton(onClick={scope.launch{load()}}){Text("تحديث")}
    error?.let{Text(it,color=Lux.Danger)}
    message?.let{Text(it,color=Lux.Success)}
   }
  }
  if(d==null)item{Text("جارٍ تحميل البيانات",color=Lux.Muted)}
  if(tab=="live"){
   items(machines){m->
    val l=m.obj("live");val roll=m.obj("roll");val fresh=l!=null&&recent(l.str("read_at"))&&recent(l.str("updated_at"))
    val active=fresh&&l!=null&&l.str("connection")=="connected"&&l.str("activity") in setOf("printing","paused")
    LuxCard(Modifier.fillMaxWidth()){
     Text(m.str("name").orEmpty(),style=MaterialTheme.typography.titleLarge)
     Text("العرض: ${fmt(m.n("width_cm"))} سم · "+if(m.flag("width_verified"))"مؤكد" else "مؤقت",color=Lux.Muted)
     Text(if(m.flag("reader_verified"))"قارئ معتمد يدوياً" else "وضع اختبار · لا خصم",color=Lux.GoldLight)
     Text(if(active)if(l?.str("activity")=="printing")"تطبع الآن" else "متوقفة مؤقتاً" else if(fresh)"الحالة: "+(l?.str("activity")?:"—") else "بانتظار قراءة حديثة",color=if(active)Lux.Success else Lux.Muted)
     if(active&&l!=null){
      Text(l.str("job_name")?:"اسم الملف غير متاح")
      Text("التقدم ${fmt(l.n("progress"))}%")
      val progress=l.n("progress");if(progress!=null&&progress in 0.0..100.0)LinearProgressIndicator(progress={ (progress/100).toFloat() },modifier=Modifier.fillMaxWidth())
      Text("المطبوع ${fmt(l.n("printed_m"))} / ${fmt(l.n("planned_m"))} م")
      val w=l.n("width_m");val p=l.n("printed_m");val n=l.n("planned_m")
      if(m.flag("width_verified")&&l.str("quality")=="consistent"&&w!=null&&p!=null&&n!=null&&w>0&&p>=0&&n>=p){Text("المطبوع ${fmt(w*p)} م² · المتبقي ${fmt(w*(n-p))} م²")}else Text("المساحة غير مؤكدة",color=Lux.Muted)
     }
     Text("الرولو: ${roll?.str("label")?:"—"} · ${fmt(roll?.n("remaining_m"))} م")
     if(manager){
      Text("PrintExp: ${m.str("printer_key")} · PC: ${m.str("collector")?:"غير مربوط"}")
      Button(onClick={edit=m;editName=m.str("name").orEmpty();editWidth=m.str("width_cm").orEmpty();editPc=m.str("collector").orEmpty();editVerified=m.flag("width_verified")}){Text("تعديل إعدادات الآلة")}
      Text("تعيين العمال وإدارة المواد بالكامل من الموقع الإداري.",color=Lux.Muted)
     }
    }
   }
   if(machines.isEmpty())item{Text("لا توجد آلة Eco-Solvent معيّنة لك",color=Lux.Muted)}
  }
  if(tab=="orders"){
   if(role=="client")item{
    LuxCard(Modifier.fillMaxWidth()){
     Text("طلبية إشهار جديدة",style=MaterialTheme.typography.titleMedium)
     materials.forEach{m->TextButton(onClick={material=m.str("id").orEmpty()},enabled=m.n("price_m2")!=null){Text((if(material==m.str("id"))"✓ " else "")+m.str("name")+" · "+(m.n("price_m2")?.let{fmt(it)+" دج/م²"}?:"السعر غير محدد"))}}
     LuxField(width,{width=it},"العرض سم");LuxField(length,{length=it},"الطول سم");LuxField(quantity,{quantity=it},"الكمية")
     Text("${fmt(area)} م² · ${fmt(selected?.n("price_m2")?.times(area))} دج")
     LuxField(finish,{finish=it},"التشطيبات");LuxField(note,{note=it},"ملاحظات")
     OutlinedButton(onClick={proofOrder=null;picker.launch(arrayOf("*/*"))}){Text(if(file==null)"اختيار ملف التصميم" else "تم اختيار الملف")}
     Button(enabled=!busy&&area.isFinite()&&area>0&&(quantity.toIntOrNull()?:0)>0&&selected?.n("price_m2")!=null,onClick={act{
      val path=file?.let{upload(it)}
      rpc("eco_order_create",buildJsonObject{put("p_material",material);put("p_width",width.toDouble());put("p_length",length.toDouble());put("p_qty",quantity.toInt());put("p_note",note);put("p_finish",finish);put("p_file",path)})
      file=null;note="";finish=""
     }}){Text("إرسال الطلبية")}
    }
   }
   item{LuxField(orderQuery,{orderQuery=it},"بحث في طلبيات Eco-Solvent")}
   items(orders){o->val st=o.str("status").orEmpty();val id=o.str("id").orEmpty()
    LuxCard(Modifier.fillMaxWidth()){
     Text("ECO-${o.str("code")} · ${states[st]?:st}",style=MaterialTheme.typography.titleMedium)
     Text("${o.str("width_cm")} × ${o.str("length_cm")} سم · ${o.str("quantity")} نسخة · ${fmt(o.n("area_m2"))} م²")
     val price=o.n("price_m2");if(price!=null)Text("السعر ${fmt((o.n("area_m2")?:0.0)*price+(o.n("extra_amount")?:0.0))} دج")
     o.str("note")?.let{Text(it)};o.str("finish_note")?.let{Text(it,color=Lux.Muted)}
     o.str("file_ref")?.let{path->TextButton(onClick={open(path)}){Text("فتح ملف الزبون")}}
     o.str("proof_ref")?.let{path->TextButton(onClick={open(path)}){Text("معاينة BAT")}}
     if(st=="design"&&(manager||role=="designer"))OutlinedButton(onClick={proofOrder=id;picker.launch(arrayOf("image/*","application/pdf"))}){Text("رفع المعاينة")}
     val target=next[st];val allowed=when(role){"client"->st=="approval"&&o.str("proof_ref")!=null;"designer"->st=="design";"printer"->st in setOf("ready","printing","finishing");else->manager&&st!="new"&&(st!="ready"||o.str("machine_id")!=null)}
     if(st=="finishing"&&(manager||role=="printer"))OutlinedButton(onClick={qualityId=id;qualityNote=""}){Text(if(o.str("quality_checked_at")==null)"فحص الجودة" else "تحديث فحص الجودة")}
     if(allowed&&target!=null)Button(enabled=!busy,onClick={act{rpc("eco_order_step",buildJsonObject{put("p_id",id);put("p_status",target)})}}){Text(if(role=="client")"أوافق على التصميم" else "انتقال: ${states[target]}")}
    }
   }
   if(orders.isEmpty())item{Text("لا توجد طلبيات Eco-Solvent",color=Lux.Muted)}
  }
  if(tab=="maintenance"){
   items(d?.rows("maintenance").orEmpty()){t->LuxCard(Modifier.fillMaxWidth()){Text(t.str("title").orEmpty());Text(t.str("due_date").orEmpty(),color=Lux.Muted);if(t.str("completed_at")!=null)Text("مكتملة",color=Lux.Success) else if(manager||role=="printer")Button(enabled=!busy,onClick={act{rpc("eco_maintenance_done",buildJsonObject{put("p_id",t.str("id"));put("p_note","")})}}){Text("تمت الصيانة")}}}
  }
  if(tab=="runs"){
   items(d?.rows("runs").orEmpty()){r->LuxCard(Modifier.fillMaxWidth()){
    Text(r.str("job_name")?:"ملف غير معروف",style=MaterialTheme.typography.titleMedium);Text("${fmt(r.n("reported_m"))} م · ${r.str("outcome")}")
    Text(if(r.str("dismissed_at")!=null)"مستبعد" else if(r.str("confirmed_at")!=null)"مؤكد" else "للمراجعة",color=Lux.Muted)
    val m=machines.firstOrNull{it.str("id")==r.str("machine_id")}
    if(manager&&r.str("confirmed_at")==null&&r.str("dismissed_at")==null&&m?.flag("reader_verified")==true&&m.obj("roll")!=null)Button(onClick={confirm=r;meters="";waste=false}){Text("تأكيد الأمتار")}
   }}
  }
 }
 edit?.let{m->AlertDialog(onDismissRequest={edit=null},title={Text("إعدادات Eco-Solvent")},text={Column{
  LuxField(editName,{editName=it},"الاسم");LuxField(editWidth,{editWidth=it},"العرض سم");LuxField(editPc,{editPc=it},"اسم الكمبيوتر")
  Row{Checkbox(editVerified,{editVerified=it});Text("تم التحقق من العرض")}
 }},confirmButton={TextButton(enabled=!busy&&(editWidth.toDoubleOrNull()?:0.0)>0,onClick={act{rpc("eco_configure",buildJsonObject{put("p_id",m.str("id"));put("p_name",editName);put("p_width",editWidth.toDouble());put("p_verified",editVerified);put("p_collector",editPc);put("p_operator",m.str("operator_id"));put("p_model",m.str("model"));put("p_head",m.str("printhead"));put("p_heads",m.n("heads")?.toInt())});edit=null}}){Text("حفظ")}},dismissButton={TextButton(onClick={edit=null}){Text("إلغاء")}})}
 qualityId?.let{id->AlertDialog(onDismissRequest={qualityId=null},title={Text("فحص الجودة")},text={LuxField(qualityNote,{qualityNote=it},"نتيجة الفحص")},confirmButton={TextButton(enabled=!busy&&qualityNote.trim().length>=3,onClick={act{rpc("eco_quality_confirm",buildJsonObject{put("p_id",id);put("p_note",qualityNote)});qualityId=null}}){Text("حفظ")}},dismissButton={TextButton(onClick={qualityId=null}){Text("إلغاء")}})}
 confirm?.let{r->val m=machines.firstOrNull{it.str("id")==r.str("machine_id")};AlertDialog(onDismissRequest={confirm=null},title={Text("خصم فعلي مرة واحدة")},text={Column{LuxField(meters,{meters=it},"الأمتار الفعلية");Row{Checkbox(waste,{waste=it});Text("هدر")}}},confirmButton={TextButton(enabled=!busy&&(meters.toDoubleOrNull()?:0.0)>0,onClick={act{rpc("eco_confirm_run",buildJsonObject{put("p_run",r.str("id"));put("p_roll",m?.obj("roll")?.str("id"));put("p_meters",meters.toDouble());put("p_kind",if(waste)"waste" else "print")});confirm=null}}){Text("تأكيد")}},dismissButton={TextButton(onClick={confirm=null}){Text("إلغاء")}})}
}
