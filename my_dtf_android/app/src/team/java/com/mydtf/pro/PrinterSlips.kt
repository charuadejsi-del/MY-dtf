package com.mydtf.pro
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.*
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
 val names=mapOf("press" to "إلى محطة الضغط","counter" to "استلام من الكونتوار","box" to "استلام من الصندوق","livreur" to "بون الموزع","carrier" to "البوردرو الرسمي","waiting" to "بانتظار تجهيز الشحنة")
 suspend fun card(id:String)=Pro.rpcJson("dtf_printer_slip_card",buildJsonObject{put("p_order",id)}).jsonObject
 suspend fun load(){try{rows=if(orderId!=null)listOf(card(orderId)) else Pro.rpcJson("dtf_printer_slips").jsonArray.map{it.jsonObject};err=""}catch(e:CancellationException){throw e}catch(e:Exception){err=friendlyError(e)}}
 fun run(block:suspend()->Unit){if(busy)return;busy=true;err="";scope.launch{try{block()}catch(e:CancellationException){throw e}catch(e:Exception){err=friendlyError(e)}finally{busy=false}}}
 suspend fun record(){val p=log?:return;Pro.rpcDo("dtf_printer_slip_log",p);log=null;open=null;load()}
 LaunchedEffect(tick,orderId){while(true){load();delay(15000)}}
 LuxCard(Modifier.fillMaxWidth()){
 Text("بونات الطلبيات المكتملة طباعة",style=MaterialTheme.typography.titleMedium)
 TextButton(onClick={run{load()}}){Text("تحديث")}
 if(rows.isEmpty())Text("لا توجد بونات متاحة بعد")
 rows.forEach{o->val id=o.str("order_id").orEmpty();val kind=o.str("kind").orEmpty()
 HorizontalDivider();Text("MD"+o.str("code")+" · "+names[kind]);Text("عمليات مسجلة: "+(o.str("slip_count")?:"0"),color=Lux.Muted)
 if(role in listOf("admin","manager")&&o.str("delivery_mode")=="pickup"&&o.str("status") !in listOf("delivered","shipped")){
 ManualChoice("مكان الاستلام",listOf("counter" to "الكونتوار","box" to "الصندوق"),o.str("pickup_destination").orEmpty()){v->run{Pro.rpcDo("dtf_printer_pickup_destination",buildJsonObject{put("p_order",id);put("p_destination",v)});load()}}
 }
 if(kind=="waiting")Text("يجب تحديد شركة التوصيل أو الموزع أولاً",color=Lux.Muted)
 else GoldButton(if(kind=="carrier")"فتح البوردرو الرسمي" else "طباعة البون 10 × 15",{
 run{val c=card(id);require(c.str("kind")==kind){"تغيرت حالة الطلبية"}
 if(kind=="carrier"){val u=c.str("label_url");if(u!=null)ctx.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse(u))) else Ship.openLabel(ctx,id)}
 else CounterPrint.printerSlip(ctx,c,Pro.counterShop())
 open=c}
 },enabled=!busy&&open==null&&log==null,modifier=Modifier.fillMaxWidth())
 }
 open?.let{o->Text("MD"+o.str("code")+" — هل تم طباعة البون فعلاً؟")
 if(log==null){GoldButton("نعم، تمت الطباعة",{run{log=buildJsonObject{put("p_order",o.str("order_id"));put("p_request",UUID.randomUUID().toString());put("p_kind",o.str("kind"));put("p_result","confirmed")};record()}},enabled=!busy,modifier=Modifier.fillMaxWidth());TextButton(onClick={open=null}){Text("إلغاء")}}
 else GoldButton("إعادة تسجيل العملية (دون إعادة الطباعة)",{run{record()}},enabled=!busy,modifier=Modifier.fillMaxWidth())
 }
 if(err.isNotEmpty())Text(err,color=Lux.Danger)
 }
}