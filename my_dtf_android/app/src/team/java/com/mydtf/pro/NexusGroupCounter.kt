package com.mydtf.pro
import com.mydtf.client.ui.components.LiquidAlertDialog
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.mydtf.client.ui.components.*
import com.mydtf.client.ui.theme.Lux
import com.mydtf.client.data.friendlyError
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.json.*

@Composable internal fun NexusGroupCounter(tick:Int,scan:Pair<String,Int>?=null,onSelect:(String)->Unit,onChange:()->Unit){
 val ctx=LocalContext.current;val scope=rememberCoroutineScope()
 var exact by remember{mutableStateOf<JsonObject?>(null)}
 var groups by remember{mutableStateOf<List<JsonObject>>(emptyList())};var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};var search by remember{mutableStateOf("")};var confirm by remember{mutableStateOf<JsonObject?>(null)}
 suspend fun lookup(code:String){if(Regex("^MG[0-9]{1,18}$").matches(code))exact=Pro.rpcJson("dtf_group_by_code",buildJsonObject{put("p_code",code)}).jsonObject}
 suspend fun load(){try{groups=Pro.rpcJson("dtf_group_list").jsonArray.map{it.jsonObject};if(Regex("^MG[0-9]{1,18}$").matches(search.trim().uppercase()))lookup(search.trim().uppercase());error=""}catch(e:CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}}
 fun run(block:suspend()->Unit){if(busy)return;busy=true;scope.launch{try{block()}catch(e:CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}finally{busy=false}}}
 LaunchedEffect(tick){load()}
 LaunchedEffect(scan){scan?.let{search=it.first;try{lookup(it.first);error=""}catch(e:CancellationException){throw e}catch(e:Exception){exact=null;error=friendlyError(e)}}}
 fun esc(s:String?)=s.orEmpty().replace("&","&amp;").replace("<","&lt;").replace(">","&gt;").replace("\"","&quot;")
 LuxCard(Modifier.fillMaxWidth()){
 Text("الطلبيات متعددة الخدمات",style=MaterialTheme.typography.titleMedium)
 LuxField(search,{search=it},"بحث MG أو اسم الزبون")
 TextButton(onClick={run{load()}}){Text("بحث / تحديث")}
 (listOfNotNull(exact?.takeIf{it.str("code")==search.trim().uppercase()})+groups).distinctBy{it.str("id")}.filter{it.str("state") in listOf("submitted","delivered")&&((it.str("code").orEmpty()+" "+it.str("client_name").orEmpty()).contains(search,true))}.take(30).forEach{g->
 val ready=g.str("ready")=="true";val delivered=g.str("state")=="delivered";val id=g.str("id").orEmpty()
 HorizontalDivider();Text(g.str("code").orEmpty()+" · "+g.str("client_name").orEmpty());Text(if(delivered)"مستلمة" else if(ready)"كل الخدمات جاهزة" else "بانتظار بقية الخدمات",color=Lux.GoldLight)
 Text("المجموع: "+g.str("total")+" دج · المتبقي: "+g.str("remaining")+" دج")
 if(g.str("reward_status")=="reserved")Text("🎁 قسيمة محجوزة — انتظر تثبيت الخصم قبل الدفع",color=Lux.Muted) else if((g.str("reward_discount_amount")?.toDoubleOrNull()?:0.0)>0)Text("🎁 خصم المجموعة النهائي: − "+g.str("reward_discount_amount")+" دج",color=Lux.Success)
 (g["orders"] as? JsonArray).orEmpty().forEach{v->val o=v.jsonObject;Text("MD"+o.str("code")+" · "+o.str("service_name")+" · "+o.str("status"))
 if(g.str("reward_status")!="reserved"&&o.str("status") in listOf("ready_pickup","delivered")&&(o.str("total")?.toDoubleOrNull()?:0.0)>(o.str("paid")?.toDoubleOrNull()?:0.0))TextButton(onClick={onSelect(o.str("code").orEmpty())}){Text("تسجيل الدفع")}}
 if(ready||delivered)TextButton(enabled=!busy,onClick={run{
 val c=Pro.rpcJson("dtf_group_bon",buildJsonObject{put("p_group",id)}).jsonObject
 val rows=(c["orders"] as? JsonArray).orEmpty().joinToString(""){v->val o=v.jsonObject;"<tr><td>"+esc(o.str("service_name"))+"</td><td>MD"+esc(o.str("code"))+"</td><td>"+esc(o.str("meters"))+" م</td><td>"+esc(o.str("total"))+" دج</td></tr>"}
 val html="<html dir='rtl'><meta charset='utf-8'><style>@page{size:100mm 150mm;margin:4mm}body{font:12px Arial}h1,h2,p{text-align:center}table{width:100%;border-collapse:collapse}td,th{border:1px solid;padding:5px}</style><h1>debieb Graphic</h1><h2>وصل مجموعة "+esc(c.str("code"))+"</h2><p>"+esc(c.str("client_name"))+"</p><table>"+rows+"</table><p>المجموع "+esc(c.str("total"))+" دج · المدفوع "+esc(c.str("paid"))+" · المتبقي "+esc(c.str("remaining"))+"</p><img style='display:block;width:35mm;margin:6px auto' src='"+CounterPrint.groupQr(c.str("code").orEmpty())+"'><p>استلام جماعي من الكونتوار</p></html>"
 CounterPrint.printThermalHtml(ctx,html,"debieb Graphic — "+c.str("code"));load()
 }}){Text("طباعة البون الموحد")}
 if(ready)GoldButton("تسليم المجموعة",{confirm=g},enabled=!busy,modifier=Modifier.fillMaxWidth())
 }
 if(error.isNotEmpty())Text(error,color=Lux.Danger)
 }
 confirm?.let{g->LiquidAlertDialog(onDismissRequest={confirm=null},title={Text("تأكيد التسليم الجماعي")},text={Text("هل سلّمت كل خدمات "+g.str("code")+" للزبون؟")},confirmButton={TextButton(onClick={confirm=null;run{Pro.rpcJson("dtf_group_deliver",buildJsonObject{put("p_group",g.str("id"))});load();onChange()}}){Text("تأكيد")}},dismissButton={TextButton(onClick={confirm=null}){Text("إلغاء")}})}
}
