package com.mydtf.pro

import com.mydtf.client.ui.components.LiquidAlertDialog
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.background
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.mydtf.client.data.friendlyError
import com.mydtf.client.ui.components.*
import com.mydtf.client.ui.theme.Lux
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerialName
import kotlinx.serialization.json.*

@Serializable data class BinInfo(val required:Boolean=false,val red:List<Int> = emptyList(),val green:List<Int> = emptyList())
@Serializable data class PhysicalBin(val id:String,val color:String,val number:Int,val code:String,@SerialName("assignment_id") val assignment:String?=null,@SerialName("order_id")val orderId:String?=null,@SerialName("order_code")val orderCode:Long?=null,@SerialName("client_name")val client:String?=null,val late:Boolean?=false,@SerialName("assigned_at") val assignedAt:String?=null)
@Serializable data class BinConfig(@SerialName("red_count")val red:Int=80,@SerialName("green_count")val green:Int=80,@SerialName("alert_days")val alert:Int=7)
@Serializable data class BinBoard(val bins:List<PhysicalBin> = emptyList(),val settings:BinConfig=BinConfig())
@Serializable data class BinReady(val id:String,val code:Long,val bins:BinInfo?=null)
private object BinApi{
 val json=Json{ignoreUnknownKeys=true}
 suspend inline fun<reified T> get(fn:String,args:JsonObject=buildJsonObject{}):T=json.decodeFromJsonElement(Pro.rpcJson(fn,args))
 suspend fun board()=get<BinBoard>("dtf_bins_board")
 suspend fun ready()=get<List<BinReady>>("dtf_bin_ready_queue")
 suspend fun put(order:String,codes:List<String>)=get<BinInfo>("dtf_bins_put_green",buildJsonObject{put("p_order",order);put("p_bin_codes",JsonArray(codes.map{JsonPrimitive(it)}))})
}
@Composable internal fun BinLocation(bins:BinInfo?,large:Boolean=false){
 if(bins?.required!=true)return
 val green=bins.green.isNotEmpty()
 Text(when{green->"🟩 الصندوق الأخضر "+bins.green.joinToString("، ");bins.red.isNotEmpty()->"🟥 أغراض الزبون في الصندوق الأحمر "+bins.red.joinToString("، ");else->"بانتظار تخصيص صندوق"},color=if(green)Lux.Success else Lux.Danger,style=if(large)MaterialTheme.typography.headlineSmall else MaterialTheme.typography.bodyMedium)
}
private fun parseBin(raw:String,color:String):String{
 val value=numericText(raw).trim().uppercase()
 val p=if(color=="red")"R" else "G"
 val m=Regex("^(?:DGBOX:)?([RG]):?([0-9]{1,3})$").matchEntire(value)
 val k=m?.groupValues?.get(1)?:p
 require(k==p){if(k=="G")"هذا صندوق أخضر — امسح صندوقاً أحمر" else "هذا صندوق أحمر — امسح صندوقاً أخضر"}
 val n=(m?.groupValues?.get(2)?:value).toIntOrNull()
 require(n!=null&&n in 1..999){"رقم الصندوق غير صحيح"}
 return "DGBOX:$p:$n"
}
@Composable internal fun BinCodePicker(color:String,selected:List<String>,onChange:(List<String>)->Unit,suggest:Boolean=false,enabled:Boolean=true){
 val ctx=LocalContext.current;var raw by remember{mutableStateOf("")};var error by remember{mutableStateOf("")};var rows by remember{mutableStateOf<List<PhysicalBin>>(emptyList())};var suggested by remember{mutableStateOf<String?>(null)}
 val latest by rememberUpdatedState(selected);val update by rememberUpdatedState(onChange)
 fun add(input:String){try{
  val code=parseBin(input,color);val row=rows.find{it.code==code}
  if(color=="red"&&rows.isNotEmpty()){require(row!=null){"الصندوق غير متاح"};require(row.assignment==null){"الصندوق مشغول بالطلبية MD"+row.orderCode}}
  if(suggested!=null&&latest.size==1&&latest.first()==suggested){update(listOf(code));suggested=null}else if(code !in latest)update(latest+code);raw="";error=""
 }catch(e:Exception){error=friendlyError(e)}}
 LaunchedEffect(color,OperationalReads.tick("bins")){if(color=="red")try{rows=BinApi.board().bins.filter{it.color==color};if(suggest&&latest.isEmpty())rows.firstOrNull{it.assignment==null}?.let{suggested=it.code;update(listOf(it.code))}}catch(e:CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}}
 LuxCard(Modifier.fillMaxWidth()){
 Text(if(color=="red")"🟥 الصناديق الحمراء" else "🟩 الصناديق الخضراء",style=MaterialTheme.typography.titleMedium)
 LuxField(raw,{raw=it},"رقم الصندوق أو QR",keyboard=KeyboardType.Text,readOnly=!enabled)
 Row(horizontalArrangement=Arrangement.spacedBy(6.dp)){
 OutlinedButton(enabled=enabled&&raw.isNotBlank(),onClick={add(raw)}){Text("إضافة الرقم")}
 OutlinedButton(enabled=enabled,onClick={runCatching{com.google.mlkit.vision.codescanner.GmsBarcodeScanning.getClient(ctx).startScan().addOnSuccessListener{it.rawValue?.let{v->add(v)}}.addOnFailureListener{error="تعذر المسح — اكتب الرقم يدوياً"}}.onFailure{error="تعذر المسح — اكتب الرقم يدوياً"}}){Text("مسح QR")}
 }
 if(color=="red"&&rows.isNotEmpty()&&enabled)ManualChoice("اختر صندوقاً فارغاً",rows.filter{it.assignment==null&&it.code !in selected}.map{it.code to it.number.toString()},""){add(it)}
 if(suggested!=null&&suggested in selected)TextButton(enabled=enabled,onClick={suggested=null}){Text("اعتماد الصندوق المقترح وإضافة آخر")}
 selected.chunked(4).forEach{row->Row{row.forEach{code->TextButton(enabled=enabled,onClick={update(latest.filter{it!=code});if(suggested==code)suggested=null}){Text(code.substringAfterLast(':')+" ×")}}}}
 if(error.isNotEmpty())Text(error,color=Lux.Danger)
 }
}
@Composable internal fun BinGreenQueue(tick:Int,onChange:()->Unit={}){
 val scope=rememberCoroutineScope();var rows by remember{mutableStateOf<List<BinReady>>(emptyList())};var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};var confirm by remember{mutableStateOf<BinReady?>(null)}
 val selected=remember{mutableStateMapOf<String,List<String>>()}
 suspend fun load(){try{rows=BinApi.ready();error=""}catch(e:CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}}
 LaunchedEffect(tick,OperationalReads.tick("ready"),OperationalReads.healthy){load();if(!OperationalReads.healthy)while(true){delay(30000);load()}}
 if(rows.isNotEmpty()||error.isNotEmpty())LuxCard(Modifier.fillMaxWidth()){
 Text("بانتظار وضعها في الصندوق الأخضر",style=MaterialTheme.typography.titleMedium)
 rows.forEach{o->key(o.id){
 Text("MD"+o.code);BinLocation(o.bins)
 BinCodePicker("green",selected[o.id].orEmpty(),{selected[o.id]=it},enabled=!busy)
 GoldButton("وضع في صندوق أخضر",{confirm=o},enabled=!busy&&selected[o.id].orEmpty().isNotEmpty(),modifier=Modifier.fillMaxWidth())
 }}
 if(error.isNotEmpty())Text(error,color=Lux.Danger)
 }
 confirm?.let{o->LiquidAlertDialog(onDismissRequest={confirm=null},title={Text("تأكيد وضع الطلبية")},text={Text("هل وضعت كل أغراض MD"+o.code+" في الصناديق المحددة؟")},confirmButton={TextButton(onClick={confirm=null;busy=true;scope.launch{try{BinApi.put(o.id,selected[o.id].orEmpty());selected.remove(o.id);load();onChange()}catch(e:CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}finally{busy=false}}}){Text("تأكيد")}},dismissButton={TextButton(onClick={confirm=null}){Text("إلغاء")}})}
}
private fun binsA4(rows:List<PhysicalBin>):String{
 val pages=rows.chunked(6).joinToString(""){page->"<section>"+page.joinToString(""){b->val k=if(b.color=="red")"R" else "G";"<article><header class='"+b.color+"'>"+(if(k=="R")"أحمر" else "أخضر")+"</header><main><strong>"+b.number+"</strong><img src='"+CounterPrint.groupQr(b.code)+"'></main><footer>"+k+"-"+b.number+" · debieb Graphic</footer></article>"}+"</section>"}
 return "<html dir='rtl'><meta charset='utf-8'><style>@page{size:A4 portrait;margin:5mm}*{box-sizing:border-box}body{margin:0;color:#000;background:#fff;font-family:Arial}section{width:200mm;height:285mm;display:grid;grid-template-columns:repeat(2,100mm);grid-template-rows:repeat(3,95mm);break-after:page}section:last-child{break-after:auto}article{height:95mm;padding:3mm;border:.25mm dashed #888;break-inside:avoid;display:flex;flex-direction:column;justify-content:space-between;text-align:center}header{font-size:17mm;font-weight:900;line-height:26mm;border:1.4mm solid #000}.red{background:#000;color:#fff;-webkit-print-color-adjust:exact}.green{background:#fff;color:#000}main{display:flex;align-items:center;justify-content:center;gap:1mm;direction:ltr}strong{font-size:54mm;line-height:1;font-weight:900;width:43mm;transform:scaleX(.72);flex-shrink:0}img{width:45mm;height:45mm}footer{font-size:4mm;font-weight:700}</style><body>"+pages+"</body></html>"
}
@Composable internal fun BinBoardScreen(role:String){
 val ctx=LocalContext.current;val scope=rememberCoroutineScope();var board by remember{mutableStateOf(BinBoard())};var picked by remember{mutableStateOf<PhysicalBin?>(null)}
 var error by remember{mutableStateOf("")};var busy by remember{mutableStateOf(false)};var scan by remember{mutableStateOf("")};var dest by remember{mutableStateOf("")};var reason by remember{mutableStateOf("")};var confirm by remember{mutableStateOf(false)}
 var color by remember{mutableStateOf("red")};var start by remember{mutableStateOf("1")};var end by remember{mutableStateOf("80")}
 var red by remember{mutableStateOf("80")};var green by remember{mutableStateOf("80")};var alert by remember{mutableStateOf("7")}
 val manage=role in listOf("admin","manager")
 var now by remember{mutableStateOf(java.time.Instant.now())}
 LaunchedEffect(Unit){while(true){delay(60000);now=java.time.Instant.now()}}
 fun late(b:PhysicalBin)=b.color=="green"&&b.assignment!=null&&(b.assignedAt?.let{runCatching{java.time.OffsetDateTime.parse(it).toInstant().isBefore(now.minusSeconds(board.settings.alert*86400L))}.getOrNull()}?: (b.late==true))
 suspend fun load(){board=BinApi.board();picked=picked?.let{p->board.bins.find{it.id==p.id}}}
 fun run(block:suspend()->Unit){if(busy)return;busy=true;error="";scope.launch{try{block();load()}catch(e:CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}finally{busy=false}}}
 fun find(raw:String){run{picked=BinApi.get<PhysicalBin>("dtf_bin_lookup",buildJsonObject{put("p_code",numericText(raw).trim())});scan=""}}
 LaunchedEffect(OperationalReads.tick("bins"),OperationalReads.healthy){try{load();red=board.settings.red.toString();green=board.settings.green.toString();alert=board.settings.alert.toString()}catch(e:CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}}
 ManualPage{
 Text("الصناديق",style=MaterialTheme.typography.headlineSmall)
 Text("الصناديق الحمراء للاستقبال والخضراء للطلبيات الجاهزة",color=Lux.Muted)
 LuxField(scan,{scan=it},"R21 / DGBOX:R:21")
 Row{TextButton(onClick={find(scan)},enabled=!busy){Text("بحث")};TextButton(onClick={runCatching{com.google.mlkit.vision.codescanner.GmsBarcodeScanning.getClient(ctx).startScan().addOnSuccessListener{it.rawValue?.let{v->find(v)}}}.onFailure{error="تعذر المسح — اكتب الرمز"}},enabled=!busy){Text("مسح QR")};TextButton(onClick={OperationalReads.invalidate("bins")},enabled=!busy){Text("تحديث")}}
 listOf("red","green").forEach{k->
 val bins=board.bins.filter{it.color==k}
 Text((if(k=="red")"🟥 الحمراء" else "🟩 الخضراء")+" · فارغ "+bins.count{it.assignment==null}+" / مشغول "+bins.count{it.assignment!=null}+(if(k=="green")" · متأخر "+bins.count{late(it)} else ""))
 bins.chunked(5).forEach{row->Row(horizontalArrangement=Arrangement.spacedBy(4.dp)){
 row.forEach{b->Surface(onClick={picked=b;dest="";reason=""},modifier=Modifier.weight(1f).height(66.dp),shape=RoundedCornerShape(7.dp),color=if(b.assignment==null)Color(0xFF424B49)else if(k=="red")Color(0xFF9E3535)else Color(0xFF216B43)){
 Column(Modifier.padding(3.dp)){Text(b.number.toString(),color=Color.White,style=MaterialTheme.typography.titleMedium);Text(if(b.assignment==null)"فارغ" else "MD"+b.orderCode,color=Color.White,style=MaterialTheme.typography.labelSmall);if(late(b))Text("متأخر",color=Color(0xFFFFD166),style=MaterialTheme.typography.labelSmall)}
 }}
 repeat(5-row.size){Spacer(Modifier.weight(1f))}
 }}
 }
 picked?.let{b->LuxCard(Modifier.fillMaxWidth()){Text((if(b.color=="red")"الأحمر " else "الأخضر ")+b.number,style=MaterialTheme.typography.titleLarge);Text(if(b.assignment==null)"فارغ" else "MD"+b.orderCode+" · "+b.client.orEmpty())
 if(manage&&b.assignment!=null){LuxField(dest,{dest=it},"رقم الصندوق الجديد");GoldButton("نقل",{run{Pro.rpcJson("dtf_bin_move",buildJsonObject{put("p_assignment",b.assignment);put("p_bin_code",dest)})}},enabled=!busy&&dest.isNotBlank(),modifier=Modifier.fillMaxWidth());LuxField(reason,{reason=it},"سبب التفريغ");TextButton(enabled=!busy&&reason.trim().length>=3,onClick={confirm=true}){Text("تفريغ",color=Lux.Danger)}}
 TextButton(onClick={picked=null}){Text("إغلاق")}
 }}
 LuxCard(Modifier.fillMaxWidth()){
 Text("طباعة ملصقات QR للصناديق — A4")
 ManualChoice("اللون",listOf("red" to "أحمر","green" to "أخضر"),color){color=it;start="1";end=(if(it=="red")board.settings.red else board.settings.green).toString()}
 LuxField(start,{start=it},"من",keyboard=KeyboardType.Number);LuxField(end,{end=it},"إلى",keyboard=KeyboardType.Number)
 GoldButton("طباعة ملصقات QR للصناديق",{run{val a=start.toIntOrNull();val b=end.toIntOrNull();require(a!=null&&b!=null&&a>=1&&b>=a){"مجال غير صحيح"};val list=board.bins.filter{it.color==color&&it.number in a..b};require(list.size==b-a+1){"اختر الأرقام المفعلة"};CounterPrint.printHtml(ctx,binsA4(list),"debieb Graphic — A4")}},enabled=!busy,modifier=Modifier.fillMaxWidth())
 }
 if(manage)LuxCard(Modifier.fillMaxWidth()){Text("الإعدادات");LuxField(red,{red=it},"عدد الأحمر",keyboard=KeyboardType.Number);LuxField(green,{green=it},"عدد الأخضر",keyboard=KeyboardType.Number);LuxField(alert,{alert=it},"أيام التنبيه",keyboard=KeyboardType.Number);GoldButton("حفظ الإعدادات",{run{Pro.rpcDo("dtf_bins_config",buildJsonObject{put("p_red",red.toInt());put("p_green",green.toInt());put("p_alert",alert.toInt())})}},enabled=!busy,modifier=Modifier.fillMaxWidth())}
 if(error.isNotEmpty())Text(error,color=Lux.Danger)
 }
 if(confirm)LiquidAlertDialog(onDismissRequest={confirm=false},title={Text("هل أفرغت الصندوق فعلياً؟")},confirmButton={TextButton(onClick={confirm=false;picked?.assignment?.let{id->run{Pro.rpcDo("dtf_bin_release",buildJsonObject{put("p_assignment",id);put("p_reason",reason)})}}}){Text("تأكيد")}},dismissButton={TextButton(onClick={confirm=false}){Text("إلغاء")}})
}
