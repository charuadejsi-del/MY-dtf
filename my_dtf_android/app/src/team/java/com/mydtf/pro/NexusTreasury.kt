package com.mydtf.pro

import com.mydtf.client.ui.components.LiquidAlertDialog
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.components.LuxField
import com.mydtf.client.ui.components.GoldButton
import com.mydtf.client.ui.theme.Lux
import com.mydtf.client.data.friendlyError
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.json.*
import java.util.UUID

private fun JsonObject.txN(k:String)=(get(k) as? JsonPrimitive)?.longOrNull?:0L
private fun JsonObject.txS(k:String)=(get(k) as? JsonPrimitive)?.contentOrNull.orEmpty()
private fun JsonObject.txB(k:String)=(get(k) as? JsonPrimitive)?.booleanOrNull==true
private fun JsonObject.txRows(k:String)=(get(k) as? JsonArray).orEmpty().mapNotNull{it as? JsonObject}
private fun txDa(v:Long)=String.format(java.util.Locale.FRANCE,"%,.2f دج",v/100.0)
private fun txCents(s:String)=runCatching{s.trim().replace(',','.').toBigDecimal().movePointRight(2).setScale(0,java.math.RoundingMode.HALF_UP).longValueExact()}.getOrNull()?.takeIf{it in 0..100000000000000L}
private val txAccounts=listOf("reception" to "Caisse Réception","vault1" to "Coffre-fort 01","vault2" to "Coffre-fort 02")
private val txKinds=listOf("expense" to "مصروف مباشر","withdrawal" to "سحب مال","deposit" to "إيداع","transfer" to "تحويل داخلي")
private val txCats=listOf("cleaning" to "تنظيف","maintenance" to "صيانة","parts" to "قطع غيار","packaging" to "تغليف","transport" to "نقل","utilities" to "خدمات","food" to "مشروبات وأكل","other" to "أخرى")
private fun txEsc(s:String)=s.replace("&","&amp;").replace("<","&lt;").replace(">","&gt;").replace("\"","&quot;").replace("'","&#39;")
private fun txReceipt(type:String,r:JsonObject):String{
 val rows=if(type=="move")listOf("المرجع" to r.txS("id"),"نوع الحركة" to (txKinds.toMap()[r.txS("kind")]?:r.txS("kind")),"المصدر" to (txAccounts.toMap()[r.txS("source")]?:"—"),"الوجهة" to (txAccounts.toMap()[r.txS("destination")]?:"—"),"المبلغ" to txDa(r.txN("amount")),"السبب" to r.txS("reason"),"التاريخ" to r.txS("at"))
 else listOf("الجلسة" to r.txS("id"),"التاريخ" to r.txS("day"),"المتوقع" to txDa(r.txN(if(type=="close")"closing_expected" else "opening_expected")),"الجرد" to txDa(r.txN(if(type=="close")"closing_actual" else "opening_actual")),"الباقي للغد" to if(type=="close")txDa(r.txN("retained")) else "—","الخزنة 01" to if(type=="close")txDa(r.txN("vault1")) else "—","الخزنة 02" to if(type=="close")txDa(r.txN("vault2")) else "—","السبب" to r.txS(if(type=="close")"closing_reason" else "opening_reason"),"فرق الجرد" to txDa(r.txN(if(type=="close")"closing_actual" else "opening_actual")-r.txN(if(type=="close")"closing_expected" else "opening_expected")),"تسويات معلقة عند الإغلاق" to if(type=="close")r.txS("closing_pending_count") else "—")
 return "<!doctype html><html dir='rtl'><meta charset='utf-8'><style>body{font:15px sans-serif;padding:14px}table{width:100%;border-collapse:collapse}td{padding:8px;border-bottom:1px solid #ccc}</style><h1>debieb Graphic</h1><h2>TREASURY X</h2><table>"+rows.joinToString(""){(k,v)->"<tr><td>"+txEsc(k)+"</td><td>"+txEsc(v)+"</td></tr>"}+"</table><p>إمضاء المسؤول: ____________</p></html>"
}
@Composable private fun TxSelect(items:List<Pair<String,String>>,value:String,onSelect:(String)->Unit,enabled:Boolean=true){
 items.chunked(2).forEach{row->Row(horizontalArrangement=Arrangement.spacedBy(5.dp)){row.forEach{(k,v)->FilterChip(selected=value==k,onClick={onSelect(k)},enabled=enabled,label={Text(v)})}}}
}
@Composable internal fun NexusTreasuryAdmin(vm:ProViewModel,counterOnly:Boolean=false,onBack:(()->Unit)?=null){
 val context=LocalContext.current;val scope=rememberCoroutineScope()
 var report by remember{mutableStateOf<JsonObject?>(null)};var pending by remember{mutableStateOf<JsonObject?>(null)}
 var msg by remember{mutableStateOf<String?>(null)};var busy by remember{mutableStateOf(false)};var reload by remember{mutableStateOf(0)}
 var request by remember{mutableStateOf<Pair<String,String>?>(null)}
 var confirmation by remember{mutableStateOf<Pair<String,()->Unit>?>(null)}
 var receipt by remember{mutableStateOf<Pair<String,JsonObject>?>(null)}
 var initialR by remember{mutableStateOf("")};var initial1 by remember{mutableStateOf("")};var initial2 by remember{mutableStateOf("")}
 var actual by remember{mutableStateOf("")};var keep by remember{mutableStateOf("500")};var one by remember{mutableStateOf("")};var two by remember{mutableStateOf("")};var why by remember{mutableStateOf("")}
 var kind by remember{mutableStateOf("expense")};var source by remember{mutableStateOf("reception")};var dest by remember{mutableStateOf("vault1")};var cat by remember{mutableStateOf("other")};var amount by remember{mutableStateOf("")};var reason by remember{mutableStateOf("")}
 var allocation by remember{mutableStateOf<Map<String,String>>(emptyMap())};var limit by remember{mutableStateOf("")}
 LaunchedEffect(vm.authReady,reload,OperationalReads.tick("treasury"),if(OperationalReads.healthy)0 else vm.tick){
  if(!vm.authReady)return@LaunchedEffect
  try{report=Pro.rpcJson("dtf_treasury_report",buildJsonObject{}) as? JsonObject;pending=Pro.rpcJson("dtf_treasury_pending",buildJsonObject{}) as? JsonObject}
  catch(e:CancellationException){throw e}catch(e:Exception){msg=friendlyError(e)}
 }
 fun run(fn:String,args:JsonObject,receiptType:String?=null,withId:Boolean=true){
  if(busy)return
  val key=fn+args.toString();val id=request?.takeIf{it.first==key}?.second?:UUID.randomUUID().toString().also{request=key to it}
  val full=if(withId)JsonObject(args+("p_request" to JsonPrimitive(id))) else args
  busy=true;msg=null
  scope.launch{try{if(receiptType!=null){val r=Pro.rpcJson(fn,full) as JsonObject;receipt=receiptType to r}else Pro.rpcDo(fn,full);request=null;msg="تم تسجيل العملية";reload++;when(fn){"dtf_treasury_move"->{amount="";reason=""};"dtf_treasury_open","dtf_treasury_close"->{actual="";why="";one="";two=""}}}catch(e:CancellationException){throw e}catch(e:Exception){msg=friendlyError(e)}finally{busy=false}}
 }
 Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(10.dp)){
  if(onBack!=null)TextButton(onClick=onBack){Text("العودة إلى الكونتوار")}
  LuxCard(Modifier.fillMaxWidth(),highlight=true){Text("NEXUS TREASURY X",color=Lux.GoldLight);Text("الخزنات والكونتوار",style=MaterialTheme.typography.headlineSmall);TextButton(onClick={OperationalReads.invalidate("treasury");reload++},enabled=!busy){Text("تحديث الحسابات")}}
  msg?.let{Text(it,color=Lux.GoldLight)};if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
  val r=report?:return@Column;val admin=r.txS("role")=="admin"&&!counterOnly
  val accounts=r.txRows("accounts").filter{!counterOnly||it.txS("code")=="reception"};val drawer=accounts.firstOrNull{it.txS("code")=="reception"}?.txN("balance")?:0L
  if(!r.txB("configured")){
   LuxCard(Modifier.fillMaxWidth()){Text("الجرد الافتتاحي",style=MaterialTheme.typography.titleMedium);Text("ابدأ بالأرصدة الموجودة فعلياً؛ لا تُنقل أرصدة السجل القديم تلقائياً.",color=Lux.Muted)
    if(admin){LuxField(initialR,{initialR=it},"الكونتوار (دج)",keyboard=KeyboardType.Decimal);LuxField(initial1,{initial1=it},"الخزنة 01 (دج)",keyboard=KeyboardType.Decimal);LuxField(initial2,{initial2=it},"الخزنة 02 (دج)",keyboard=KeyboardType.Decimal)
     GoldButton("تهيئة الخزنات الثلاث",enabled=!busy&&listOf(initialR,initial1,initial2).all{txCents(it)!=null},modifier=Modifier.fillMaxWidth(),onClick={val args=buildJsonObject{put("p_reception",txCents(initialR));put("p_vault1",txCents(initial1));put("p_vault2",txCents(initial2))};confirmation="تأكيد الجرد الفعلي وبدء السجل الجديد؟" to {run("dtf_treasury_initialize",args)}})
    }else Text("اطلب من المدير تهيئة الخزنات.")
   };return@Column
  }
  Text(if(admin)"إجمالي النقد: "+txDa(accounts.sumOf{it.txN("balance")}) else "رصيد الكونتوار",style=MaterialTheme.typography.titleLarge)
  accounts.forEach{a->LuxCard(Modifier.fillMaxWidth()){Text(a.txS("label"),color=Lux.Muted);Text(txDa(a.txN("balance")),style=MaterialTheme.typography.headlineSmall,color=Lux.GoldLight)}}
  val session=r["session"] as? JsonObject
  val unresolved=pending?.txN("count")?:0L
  LuxCard(Modifier.fillMaxWidth()){
   Text(if(session==null)"فتح الكونتوار" else "إغلاق الكونتوار · "+session.txS("day"),style=MaterialTheme.typography.titleMedium)
   Text("المتوقع: "+txDa(drawer));LuxField(actual,{actual=it},"المبلغ الموجود فعلياً",keyboard=KeyboardType.Decimal)
   txCents(actual)?.let{Text("فرق الجرد: "+txDa(it-drawer),color=if(it==drawer)Lux.Success else Lux.Danger)}
   LuxField(why,{why=it.take(500)},if(session!=null&&txCents(actual)!=null&&txCents(actual)!=drawer)"سبب فرق الجرد (إجباري)" else "سبب الفرق إن وجد")
   if(session==null)GoldButton("فتح الصندوق",enabled=!busy&&txCents(actual)!=null,modifier=Modifier.fillMaxWidth(),onClick={val args=buildJsonObject{put("p_actual",txCents(actual));put("p_reason",why)};confirmation="تأكيد فتح الصندوق؟" to {run("dtf_treasury_open",args,"open")}})
   else{
    LuxField(keep,{keep=it},"يبقى للغد (دج)",keyboard=KeyboardType.Decimal);LuxField(one,{one=it},"إلى Coffre 01",keyboard=KeyboardType.Decimal);LuxField(two,{two=it},"إلى Coffre 02",keyboard=KeyboardType.Decimal)
    val rest=(txCents(actual)?:0)-(txCents(keep)?:0)
    Row{TextButton(enabled=rest>=0&&txCents(actual)!=null&&txCents(keep)!=null,onClick={one=(rest/100.0).toString();two="0"}){Text("الكل إلى 01")};TextButton(enabled=rest>=0&&txCents(actual)!=null&&txCents(keep)!=null,onClick={one="0";two=(rest/100.0).toString()}){Text("الكل إلى 02")}}
    val split=listOf(keep,one,two,actual).all{txCents(it)!=null}&&((txCents(keep)?:0)+(txCents(one)?:0)+(txCents(two)?:0)==txCents(actual))
    if(unresolved>0)Text("تسويات معلقة: "+unresolved+" · ستبقى للمتابعة بعد الإغلاق.",color=Lux.Muted)
     if(!split)Text("يجب أن يطابق توزيع النقد الجرد الفعلي.",color=Lux.Muted)
     else if(txCents(actual)!=drawer&&why.isBlank())Text("اكتب سبب فرق الجرد للإغلاق دون انتظار الموافقة.",color=Lux.Danger)
     GoldButton("إغلاق وتحويل الأموال",enabled=!busy&&split&&(txCents(actual)==drawer||why.isNotBlank()),modifier=Modifier.fillMaxWidth(),onClick={val args=buildJsonObject{put("p_session",session.txS("id"));put("p_actual",txCents(actual));put("p_keep",txCents(keep));put("p_vault1",txCents(one));put("p_vault2",txCents(two));put("p_reason",why)};confirmation="تأكيد الإغلاق وتوزيع النقد؟" to {run("dtf_treasury_close",args,"close")}})
   }
  }
  LuxCard(Modifier.fillMaxWidth()){
   Text("SMART EXPENSES",style=MaterialTheme.typography.titleMedium)
   if(admin)TxSelect(txKinds,kind,{kind=it},!busy)
   if(kind!="deposit"){Text("مصدر المال");TxSelect(if(admin)txAccounts else txAccounts.take(1),source,{source=it},!busy)}
   if(admin&&(kind=="transfer"||kind=="deposit")){Text("الوجهة");TxSelect(txAccounts,dest,{dest=it},!busy)}
   if(kind=="expense")TxSelect(txCats,cat,{cat=it},!busy)
   LuxField(reason,{reason=it.take(500)},"ماذا اشتريت أو سبب الحركة؟")
   LuxField(amount,{amount=it},"المبلغ دج",keyboard=KeyboardType.Decimal)
   GoldButton("تسجيل الحركة",enabled=!busy&&(txCents(amount)?:0)>0&&reason.isNotBlank()&&(kind!="transfer"||source!=dest),modifier=Modifier.fillMaxWidth(),onClick={val args=buildJsonObject{put("p_kind",kind);put("p_source",if(kind=="deposit")null else source);put("p_destination",if(kind=="deposit"||kind=="transfer")dest else null);put("p_amount",txCents(amount));put("p_reason",reason);put("p_category",if(kind=="expense")cat else null)};confirmation="تأكيد الحركة النقدية؟" to {run("dtf_treasury_move",args,"move")}})
  }
  if(admin)LuxCard(Modifier.fillMaxWidth()){Text("سقف المصروفات");LuxField(limit,{limit=it},"المبلغ دج · فارغ لإلغاء السقف",keyboard=KeyboardType.Decimal);TextButton(enabled=!busy&&(limit.isBlank()||(txCents(limit)?:0)>0),onClick={run("dtf_treasury_expense_limit",buildJsonObject{put("p_limit",if(limit.isBlank())null else txCents(limit))},withId=false)}){Text("حفظ السقف")}}
  if(unresolved>0){Text("التسويات المعلقة: "+unresolved,color=Lux.Danger)
    Text("يمكن الإغلاق وتسويتها لاحقاً. راجع فرق الجرد السابق قبل تسجيل النقد لتجنب احتسابه مرتين.",color=Lux.Muted)
   if(admin)pending?.txRows("items").orEmpty().forEach{s->val k=s.txS("kind")+":"+s.txN("source_id");LuxCard(Modifier.fillMaxWidth()){Text(k+" · "+txDa(s.txN("amount")));Text(s.txS("note"));TxSelect(txAccounts,allocation[k].orEmpty(),{allocation=allocation+(k to it)},!busy)
    Row{listOf("cash" to "نقدي","transfer" to "تحويل","other" to "أخرى").forEach{(m,v)->TextButton(enabled=!busy&&(m!="cash"||!allocation[k].isNullOrBlank()),onClick={val args=buildJsonObject{put("p_kind",s.txS("kind"));put("p_source_id",s.txN("source_id"));put("p_method",m);put("p_account",if(m=="cash")allocation[k] else null)};confirmation="تأكيد تسوية "+txDa(s.txN("amount"))+"؟" to {run("dtf_treasury_resolve",args)}}){Text(v)}}}
   }}else Text("ستبقى هذه العمليات للمدير بعد الإغلاق.")
  }
  Text("سجل الحركات",style=MaterialTheme.typography.titleMedium)
  r.txRows("movements").filter{!counterOnly||it.txS("source")=="reception"||it.txS("destination")=="reception"}.forEach{m->LuxCard(Modifier.fillMaxWidth()){Text(m.txS("reason"),fontWeight=FontWeight.Bold);Text(txDa(m.txN("amount"))+" · "+m.txS("at").take(16));Text((txAccounts.toMap()[m.txS("source")]?:"—")+" → "+(txAccounts.toMap()[m.txS("destination")]?:"—"),color=Lux.Muted);TextButton(onClick={runCatching{CounterPrint.printHtml(context,txReceipt("move",m),"Treasury-"+m.txS("id").take(8))}.onFailure{msg="تعذرت الطباعة"}}){Text("طباعة وصل")}}}
  Text("جلسات الكونتوار",style=MaterialTheme.typography.titleMedium)
  r.txRows("sessions").forEach{s->LuxCard(Modifier.fillMaxWidth()){Text(s.txS("day")+" · "+if(s.txS("closed_at").isBlank())"مفتوحة" else "مغلقة");if(s.txS("closed_at").isNotBlank()){if(s.txN("closing_actual")!=s.txN("closing_expected"))Text("فرق الجرد: "+txDa(s.txN("closing_actual")-s.txN("closing_expected")),color=Lux.Danger);if(s.txS("closing_reason").isNotBlank())Text("السبب: "+s.txS("closing_reason"));if(s.txN("closing_pending_count")>0)Text("تسويات معلقة عند الإغلاق: "+s.txN("closing_pending_count"),color=Lux.Muted)};TextButton(onClick={runCatching{CounterPrint.printHtml(context,txReceipt(if(s.txS("closed_at").isBlank())"open" else "close",s),"Caisse-"+s.txS("day"))}.onFailure{msg="تعذرت الطباعة"}}){Text("طباعة تقرير")}}}
 }
 confirmation?.let{(label,action)->LiquidAlertDialog(onDismissRequest={confirmation=null},title={Text("تأكيد العملية")},text={Text(label)},confirmButton={TextButton(onClick={confirmation=null;action()}){Text("تأكيد")}},dismissButton={TextButton(onClick={confirmation=null}){Text("إلغاء")}})}
 receipt?.let{(type,r)->LiquidAlertDialog(onDismissRequest={receipt=null},title={Text("تم حفظ العملية")},text={Text("الطباعة اختيارية ويمكن إعادة طباعة الوصل من السجل.")},confirmButton={TextButton(onClick={receipt=null;runCatching{CounterPrint.printHtml(context,txReceipt(type,r),"Treasury-"+r.txS("id").take(8))}.onFailure{msg="العملية محفوظة؛ تعذرت الطباعة"}}){Text("طباعة")}},dismissButton={TextButton(onClick={receipt=null}){Text("إنهاء دون طباعة")}})}
}
