package com.mydtf.pro
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.mydtf.client.ui.components.GoldButton
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.theme.Lux
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.json.*

@Composable internal fun SmartDrawerAdmin(){
 val labels=mapOf("enabled" to "تفعيل النظام","payment" to "بعد الدفع النقدي","expense" to "بعد حركة نقدية","refund" to "تصحيح أو استرجاع","open" to "فتح جلسة الصندوق","close" to "إغلاق الجلسة","manual" to "فتح يدوي مع السبب")
 var rules by remember{mutableStateOf<JsonObject?>(null)}
 var rows by remember{mutableStateOf<List<JsonObject>>(emptyList())}
 var busy by remember{mutableStateOf(false)}
 var msg by remember{mutableStateOf("")}
 val scope=rememberCoroutineScope()
 suspend fun load(){
  val s=Pro.rpcJson("dtf_drawer_settings",buildJsonObject{}) as JsonObject
  rules=s["rules"] as JsonObject
  rows=(Pro.rpcJson("dtf_drawer_history",buildJsonObject{put("p_limit",100)}) as JsonArray).mapNotNull{it as? JsonObject}
 }
 fun refresh(){if(busy)return;busy=true;scope.launch{try{load();msg=""}catch(e:CancellationException){throw e}catch(_:Exception){msg="تعذر تحميل سجل الدرج"}finally{busy=false}}}
 LaunchedEffect(Unit){refresh()}
 Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(10.dp)){
  Text("NEXUS SMART DRAWER",style=MaterialTheme.typography.titleLarge)
  Text("الفتح المادي وإعداد المنفذ من برنامج Windows فقط.",color=Lux.Muted)
  TextButton(enabled=!busy,onClick={refresh()}){Text("تحديث")}
  rules?.let{r->
   LuxCard(Modifier.fillMaxWidth()){
    labels.forEach{(k,v)->Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){Text(v,Modifier.weight(1f));Switch(checked=(r[k] as? JsonPrimitive)?.booleanOrNull==true,enabled=!busy,onCheckedChange={checked->rules=JsonObject(r+(k to JsonPrimitive(checked)))})}}
    GoldButton("حفظ قواعد الفتح",enabled=!busy,modifier=Modifier.fillMaxWidth(),onClick={if(!busy){busy=true;scope.launch{try{val selected=rules?:return@launch;rules=Pro.rpcJson("dtf_drawer_set_rules",buildJsonObject{put("p_rules",selected)}) as JsonObject;msg="تم الحفظ"}catch(e:CancellationException){throw e}catch(_:Exception){msg="تعذر الحفظ"}finally{busy=false}}}})
   }
  }
  if(msg.isNotBlank())Text(msg)
  Text("آخر 100 أمر فتح",style=MaterialTheme.typography.titleMedium)
  Text("إرسال الأمر لا يثبت الفتح الفعلي للدرج.",color=Lux.Muted)
  rows.forEach{r->LuxCard(Modifier.fillMaxWidth()){
   fun value(k:String)=(r[k] as? JsonPrimitive)?.contentOrNull.orEmpty()
   Text(value("actor_name")+" · "+value("reason"))
   val st=when(value("state")){"sent"->"أُرسل الأمر";"failed"->"تعذر الإرسال";else->"النتيجة غير مؤكدة"}
   Text(st+" · "+value("port")+" · "+value("at").take(19),color=Lux.Muted)
   val amount=(r["amount"] as? JsonPrimitive)?.longOrNull
   if(amount!=null)Text((amount/100.0).toString()+" دج")
  }}
 }
}
