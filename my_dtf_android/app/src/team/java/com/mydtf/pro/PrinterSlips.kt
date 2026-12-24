package com.mydtf.pro
import com.mydtf.client.ui.components.LiquidAlertDialog
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import com.mydtf.client.ui.components.*
import com.mydtf.client.ui.theme.Lux
import com.mydtf.client.data.friendlyError
import kotlinx.coroutines.launch
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.serialization.json.*
import java.util.UUID

@Composable fun PrinterSlipsCard(tick:Int,role:String,orderId:String?=null){
 val ctx=LocalContext.current;val scope=rememberCoroutineScope()
 var rows by remember{mutableStateOf<List<JsonObject>>(emptyList())};var busy by remember{mutableStateOf(false)};var err by remember{mutableStateOf("")};var open by remember{mutableStateOf<JsonObject?>(null)};var log by remember{mutableStateOf<JsonObject?>(null)}
 var choices by remember{mutableStateOf<Map<String,String>>(emptyMap())};var deliveryConfirm by remember{mutableStateOf<Pair<JsonObject,String>?>(null)}
 var pick by remember{mutableStateOf<ParcelPick?>(null)}
 var bagBoard by remember{mutableStateOf<JsonObject?>(null)};var bagOpen by remember{mutableStateOf<JsonObject?>(null)}
 fun codes(o:JsonObject)=(o["parcel_codes"] as? JsonArray)?.map{it.jsonPrimitive.content}.orEmpty().ifEmpty{listOf(o.str("code").orEmpty())}
 val names=mapOf("press" to "إلى محطة الضغط","counter" to "استلام من الكونتوار","box" to "استلام من الصندوق","livreur" to "بون الموزع","carrier" to "البوردرو الرسمي","waiting" to "بانتظار تجهيز الشحنة")
 suspend fun card(id:String)=Pro.rpcJson("dtf_printer_slip_card",buildJsonObject{put("p_order",id)}).jsonObject
 suspend fun load(){try{rows=if(orderId!=null)listOf(card(orderId)) else Pro.rpcJson("dtf_printer_slips").jsonArray.map{it.jsonObject};err=""}catch(e:CancellationException){throw e}catch(e:Exception){err=friendlyError(e)}
  if(orderId==null)bagBoard=try{Pro.rpcJson("dtf_pickup_bags_board").jsonObject}catch(e:CancellationException){throw e}catch(e:Exception){null}}
 fun run(block:suspend()->Unit){if(busy)return;busy=true;err="";scope.launch{try{block()}catch(e:CancellationException){throw e}catch(e:Exception){err=friendlyError(e)}finally{busy=false}}}
 suspend fun record(){val p=log?:return;Pro.rpcDo("dtf_printer_slip_log",p);log=null;open=null;load()}
 LaunchedEffect(tick,orderId){while(true){load();delay(45000)}}
 LuxCard(Modifier.fillMaxWidth()){
 Text("بونات الطلبيات المكتملة طباعة",style=MaterialTheme.typography.titleMedium)
 TextButton(onClick={run{load()}}){Text("تحديث")}
 if(rows.isEmpty())Text("لا توجد بونات متاحة بعد")
 // Un seul bon pour plusieurs commandes prêtes du même client (un sac).
 if(orderId==null)bagBoard?.let{bb->
  val free=!busy&&open==null&&log==null&&bagOpen==null
  (bb["bags"] as? JsonArray)?.mapNotNull{it as? JsonObject}.orEmpty().forEach{b->val cs=(b["orders"] as? JsonArray)?.mapNotNull{(it as? JsonObject)?.str("code")}.orEmpty()
   HorizontalDivider();Text("وصل واحد: "+cs.joinToString(" + "){c->"MD"+c}+" · "+b.str("client_name").orEmpty(),color=Lux.Gold)
   GoldButton("أعد طباعة الوصل الواحد",{run{val c=Pro.rpcJson("dtf_pickup_bag_card",buildJsonObject{put("p_bag",b.str("bag_id"))}).jsonObject;CounterPrint.bagSlip(ctx,c,Pro.counterShop());bagOpen=c}},enabled=free,modifier=Modifier.fillMaxWidth())}
  (bb["ready"] as? JsonArray)?.mapNotNull{it as? JsonObject}.orEmpty().filter{it.str("bag_id")==null}.groupBy{it.str("client_id").orEmpty()}.values.filter{it.size>1}.forEach{g->
   HorizontalDivider();Text(g.first().str("client_name").orEmpty()+" · "+g.joinToString(" + "){x->"MD"+x.str("code")})
   GoldButton("اطبع وصلاً واحداً لـ "+g.size+" طلبيات",{run{val c=Pro.rpcJson("dtf_pickup_bag_create",buildJsonObject{put("p_orders",buildJsonArray{g.forEach{x->add(x.str("order_id"))}})}).jsonObject;load();CounterPrint.bagSlip(ctx,c,Pro.counterShop());bagOpen=c}},enabled=free,modifier=Modifier.fillMaxWidth())}
 }
 bagOpen?.let{b->Text("هل تم طباعة الوصل الواحد فعلاً؟")
  GoldButton("نعم، تمت الطباعة",{run{Pro.rpcDo("dtf_pickup_bag_log",buildJsonObject{put("p_bag",b.str("bag_id"));put("p_request",UUID.randomUUID().toString());put("p_result","confirmed")});bagOpen=null;load()}},enabled=!busy,modifier=Modifier.fillMaxWidth());TextButton(onClick={bagOpen=null}){Text("إلغاء")}}
 val shown=rows.mapNotNull{it.str("order_id")}.toSet()
 rows.filter{o->orderId!=null||o.str("kind")!="carrier"||o.str("parcel_lead").let{l->l==null||l==o.str("order_id")||l !in shown}}.forEach{o->val id=o.str("order_id").orEmpty();val kind=o.str("kind").orEmpty()
 HorizontalDivider();Text(codes(o).joinToString(" + "){"MD$it"}+" · "+names[kind]);if(codes(o).size>1)Text("طرد واحد فيه ${codes(o).size} طلبيات — بوردرو واحد",color=Lux.Gold);if(o.str("ship_credit")=="true")Text("سماح بالدين: الزبون يدفع التوصيل فقط",color=Lux.Danger);Text("عمليات مسجلة: "+(o.str("slip_count")?:"0"),color=Lux.Muted)
 if(role in listOf("admin","manager")&&o.str("delivery_mode")=="pickup"&&o.str("status") !in listOf("delivered","shipped")){
 ManualChoice("مكان الاستلام",listOf("counter" to "الكونتوار","box" to "الصندوق"),o.str("pickup_destination").orEmpty()){v->run{Pro.rpcDo("dtf_printer_pickup_destination",buildJsonObject{put("p_order",id);put("p_destination",v)});load()}}
 }
 if(kind=="waiting"){
 if(o.str("creation_pending")=="true"){
 Text("إنشاء الشحنة قيد التحقق — لا تُعد الإرسال",color=Lux.Muted)
 if(role in listOf("admin","manager"))TextButton(enabled=!busy,onClick={deliveryConfirm=o to "reset"}){Text("إعادة فتح المحاولة بعد التحقق")}
 }else{
 GoldButton("Yalidine — إنشاء البوردرو",{pick=null;deliveryConfirm=o to "yalidine"},enabled=!busy&&open==null&&log==null,modifier=Modifier.fillMaxWidth())
 if(o.str("delivery_mode")=="home"){
 val cs=(o["couriers"] as? JsonArray)?.map{it.jsonObject}?.map{it.str("id").orEmpty() to it.str("name").orEmpty()}.orEmpty()
 ManualChoice("اختر الموزع",cs,choices[id].orEmpty()){v->choices=choices+(id to v)}
 GoldButton("إسناد وطباعة بون الموزع",{deliveryConfirm=o to "livreur"},enabled=!busy&&open==null&&log==null&&!choices[id].isNullOrBlank(),modifier=Modifier.fillMaxWidth())
 }
 }
 }
 else GoldButton(if(kind=="carrier")"طباعة البوردرو 10 × 15" else "طباعة البون 10 × 15",{
 run{val c=card(id);require(c.str("kind")==kind){"تغيرت حالة الطلبية"}
 if(kind=="carrier"){Ship.openLabel(ctx,id)}
 else CounterPrint.printerSlip(ctx,c,Pro.counterShop())
 open=c}
 },enabled=!busy&&open==null&&log==null,modifier=Modifier.fillMaxWidth())
 }
 open?.let{o->Text("MD"+o.str("code")+" — هل تم طباعة البون فعلاً؟")
 if(log==null){GoldButton("نعم، تمت الطباعة",{run{log=buildJsonObject{put("p_order",o.str("order_id"));put("p_request",UUID.randomUUID().toString());put("p_kind",o.str("kind"));put("p_result","confirmed")};record()}},enabled=!busy,modifier=Modifier.fillMaxWidth());TextButton(onClick={open=null}){Text("إلغاء")}}
 else GoldButton("إعادة تسجيل العملية (دون إعادة الطباعة)",{run{record()}},enabled=!busy,modifier=Modifier.fillMaxWidth())
 }
 deliveryConfirm?.let{(o,route)->LiquidAlertDialog(onDismissRequest={deliveryConfirm=null},title={Text("تأكيد العملية MD"+o.str("code"))},text={if(route=="yalidine")Column(Modifier.verticalScroll(rememberScrollState())){ParcelPicker(o.str("order_id").orEmpty()){pick=it}}else Text(when(route){"reset"->"أكد أنك تحققت لدى شركة التوصيل من عدم وجود الشحنة. لا تكرر الشحنة الموجودة.";else->"إسناد الطلبية للموزع المختار"})},confirmButton={TextButton(enabled=route!="yalidine"||pick!=null,onClick={val chosenParcel=pick;deliveryConfirm=null;run{
 val id=o.str("order_id").orEmpty()
 when(route){"reset"->Pro.rpcDo("dtf_ship_create_reset",buildJsonObject{put("p_order",id)});"yalidine"->{Ship.printerCreate(id,chosenParcel?:error("أعد فتح نافذة الشحنة"))};else->Pro.rpcDo("dtf_courier_assign",buildJsonObject{put("p_order",id);put("p_courier",choices[id])})}
 load()
 if(route!="reset"){val c=card(id);if(c.str("kind")=="carrier"){Ship.openLabel(ctx,id);open=c}else if(c.str("kind")=="livreur"){CounterPrint.printerSlip(ctx,c,Pro.counterShop());open=c}}
 }}){Text("تأكيد")}},dismissButton={TextButton(onClick={deliveryConfirm=null}){Text("إلغاء")}})}
 if(err.isNotEmpty())Text(err,color=Lux.Danger)
 }
}