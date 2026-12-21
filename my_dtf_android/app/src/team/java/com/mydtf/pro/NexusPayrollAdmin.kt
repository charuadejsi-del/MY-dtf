package com.mydtf.pro

import com.mydtf.client.ui.components.LiquidAlertDialog
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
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
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

private fun JsonObject.txt(k:String)=(get(k) as? JsonPrimitive)?.contentOrNull.orEmpty()
private fun JsonObject.num(k:String)=(get(k) as? JsonPrimitive)?.longOrNull ?: 0L
private fun JsonObject.flag(k:String)=(get(k) as? JsonPrimitive)?.booleanOrNull==true
private fun JsonObject.arr(k:String)=(get(k) as? JsonArray).orEmpty().mapNotNull{it as? JsonObject}
private fun da(v:Long)=String.format(java.util.Locale.FRANCE,"%,.2f دج",v/100.0)
private fun cents(v:String)=runCatching{v.replace(',','.').toBigDecimal().movePointRight(2).setScale(0,java.math.RoundingMode.HALF_UP).longValueExact()}.getOrNull()?.takeIf{it in 0..10000000000L}
private fun escapeHtml(v:String)=v.replace("&","&amp;").replace("<","&lt;").replace(">","&gt;").replace("\"","&quot;").replace("'","&#39;")
private fun payrollClock(v:String):String=runCatching{java.time.OffsetDateTime.parse(v).atZoneSameInstant(ZoneId.of("Africa/Algiers")).format(java.time.format.DateTimeFormatter.ofPattern("HH:mm"))}.getOrDefault("—")
private fun duration(v:Long)="${v/60} س ${v%60} د"
internal fun payrollHtml(p:JsonObject):String {
    val rows=p.arr("lines").joinToString(""){d->"<tr><td>"+escapeHtml(d.txt("date"))+"</td><td>"+payrollClock(d.txt("in"))+"</td><td>"+payrollClock(d.txt("out"))+"</td><td>"+duration(d.num("minutes"))+"</td><td>"+da(d.num("rate"))+"</td><td>"+da(d.num("amount"))+"</td></tr>"}
    val advanceRows=p.arr("advances").joinToString(""){d->"<tr><td>"+escapeHtml(d.txt("date"))+"</td><td>"+escapeHtml(d.txt("note"))+"</td><td>"+da(d.num("amount"))+"</td></tr>"}
    val totals=listOf("مجموع الساعات" to duration(p.num("minutes")),"الأجر الإجمالي" to da(p.num("gross")),"التسبيقات المحتسبة" to da(p.num("advance")),"منها رصيد مرحّل سابقاً" to da(p.num("carryIn")),"الدفعات السابقة" to da(p.num("previous")),"المدفوع الآن" to da(p.num("amount")),"المتبقي" to da(p.num("remaining")),"فائض مرحّل للفترة التالية" to da(p.num("carryOut"))).joinToString(""){(k,v)->"<tr><td>"+k+"</td><td>"+v+"</td></tr>"}
    return """<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><style>@page{size:A4;margin:15mm}body{font:14px sans-serif;color:#152219}h1,h2{text-align:center}table{width:100%;border-collapse:collapse;margin:12px 0}td,th{padding:8px;border-bottom:1px solid #ddd;text-align:right}th{background:#e8f0e9}tr{break-inside:avoid}.sign{display:flex;justify-content:space-around;margin-top:40px}</style><h1>debieb Graphic</h1><h2>كشف تسديد الأجر</h2><p>العامل: ${escapeHtml(p.txt("workerName"))} · ${escapeHtml(p.txt("from"))} — ${escapeHtml(p.txt("to"))}</p><p>رقم الكشف: ${escapeHtml(p.txt("id"))}</p><table><tr><th>اليوم</th><th>الدخول</th><th>الخروج</th><th>المدة</th><th>سعر الساعة</th><th>الأجر</th></tr>$rows</table><h3>التسبيقات</h3><table>$advanceRows</table><table>$totals</table><div class="sign"><span>إمضاء المدير</span><span>إمضاء العامل</span></div></html>"""
}
@Composable private fun TreasurySourcePicker(selected:String,onSelect:(String)->Unit,enabled:Boolean){
    Text("مصدر النقد",color=Lux.Muted)
    listOf("reception" to "Caisse Réception","vault1" to "Coffre-fort 01","vault2" to "Coffre-fort 02").forEach{(k,v)->
        FilterChip(selected=selected==k,onClick={onSelect(k)},enabled=enabled,label={Text(v)})
    }
}
private data class PayrollBatchCandidate(val worker:TeamMember,val preview:JsonObject?,val error:String?)
@Composable internal fun NexusPayrollAdmin(vm:ProViewModel){
    val scope=rememberCoroutineScope()
    val ctx=LocalContext.current
    val today=remember{LocalDate.now(ZoneId.of("Africa/Algiers")).toString()}
    var workers by remember{mutableStateOf<List<TeamMember>>(emptyList())}
    var selected by remember{mutableStateOf<TeamMember?>(null)}
    var selectOpen by remember{mutableStateOf(false)}
    var from by remember{mutableStateOf(today.take(7)+"-01")}
    var to by remember{mutableStateOf(today)}
    var day by remember{mutableStateOf(today)}
    var rate by remember{mutableStateOf("")}
    var advance by remember{mutableStateOf("")}
    var advanceMethod by remember{mutableStateOf("cash")}
    var treasuryActive by remember{mutableStateOf(false)}
    var advanceSource by remember{mutableStateOf("")}
    var paySource by remember{mutableStateOf("")}
    var batchSource by remember{mutableStateOf("")}
    var reason by remember{mutableStateOf("")}
    var hours by remember{mutableStateOf("8")}
    var minutes by remember{mutableStateOf("0")}
    var payment by remember{mutableStateOf("")}
    var method by remember{mutableStateOf("cash")}
    var preview by remember{mutableStateOf<JsonObject?>(null)}
    var report by remember{mutableStateOf<JsonObject?>(null)}
    var reportError by remember{mutableStateOf<String?>(null)}
    var search by remember{mutableStateOf("")}
    var batch by remember{mutableStateOf<List<PayrollBatchCandidate>>(emptyList())}
    var batchSelected by remember{mutableStateOf<Set<String>>(emptySet())}
    var batchPeriod by remember{mutableStateOf<Pair<String,String>?>(null)}
    var batchMethod by remember{mutableStateOf("cash")}
    var batchRequest by remember{mutableStateOf<Pair<String,JsonArray>?>(null)}
    var busy by remember{mutableStateOf(false)}
    var msg by remember{mutableStateOf<String?>(null)}
    var tab by remember{mutableStateOf("statement")}
    var reload by remember{mutableStateOf(0)}
    var confirm by remember{mutableStateOf<(() -> Unit)?>(null)}
    var savedSlip by remember{mutableStateOf<JsonObject?>(null)}
    var pendingRequest by remember{mutableStateOf<Pair<String,String>?>(null)}
    val request:(String)->String={key->pendingRequest?.takeIf{it.first==key}?.second ?: UUID.randomUUID().toString().also{pendingRequest=key to it}}
    LaunchedEffect(vm.authReady){if(vm.authReady)try{workers=Admin.team().filter{it.role!="admin"&&it.role!="client"}}catch(e:CancellationException){throw e}catch(e:Exception){msg=friendlyError(e)}}
    LaunchedEffect(vm.authReady,from,to,reload){
        report=null;reportError=null
        if(!vm.authReady)return@LaunchedEffect
        if(runCatching{LocalDate.parse(from)<=LocalDate.parse(to)&&LocalDate.parse(to)<=LocalDate.parse(today)}.getOrDefault(false)){
            try{treasuryActive=(Pro.rpcJson("dtf_treasury_report",buildJsonObject{}) as? JsonObject)?.flag("configured")==true;report=Pro.rpcJson("dtf_payroll_cost_report",buildJsonObject{put("p_from",from);put("p_to",to)}) as? JsonObject}
            catch(e:CancellationException){throw e}catch(e:Exception){reportError=friendlyError(e)}
        }else reportError="اختر فترة صالحة"
    }
    LaunchedEffect(vm.authReady,selected?.id,from,to,reload,tab){
        preview=null
        val w=selected?:return@LaunchedEffect
        if(tab!="statement"||!vm.authReady)return@LaunchedEffect
        try{preview=Pro.rpcJson("dtf_payroll_preview",buildJsonObject{put("p_worker",w.id);put("p_from",from);put("p_to",to)}) as? JsonObject;msg=null}catch(e:CancellationException){throw e}catch(e:Exception){msg=friendlyError(e)}
    }
    fun mutate(fn:String,args:JsonObject,print:Boolean=false){
        if(busy)return
        busy=true;msg=null
        scope.launch{
            try{
                if(print){val slip=Pro.rpcJson(fn,args) as JsonObject;pendingRequest=null;savedSlip=slip}
                else {Pro.rpcDo(fn,args);pendingRequest=null}
                msg="تم الحفظ في الخادم";reload++
            }catch(e:CancellationException){throw e}catch(e:Exception){msg=friendlyError(e);reload++}
            finally{busy=false}
        }
    }
    fun loadBatch(){
        if(busy||!vm.authReady)return
        val a=from;val b=to
        busy=true;msg=null;batch=emptyList();batchSelected=emptySet();batchPeriod=null
        scope.launch{
            try{
                val result=mutableListOf<PayrollBatchCandidate>()
                workers.filter{it.active}.forEach{w->
                    try{
                        val p=Pro.rpcJson("dtf_payroll_preview",buildJsonObject{put("p_worker",w.id);put("p_from",a);put("p_to",b)}) as JsonObject
                        val ok=!p.flag("issues")&&(p.arr("lines").isNotEmpty()||p.num("advance")>0)&&(!p.flag("locked")||p.num("remaining")>0)
                        result.add(PayrollBatchCandidate(w,if(ok)p else null,if(ok)null else "لا مستحقات أو يحتاج مراجعة"))
                    }catch(e:CancellationException){throw e}catch(e:Exception){result.add(PayrollBatchCandidate(w,null,friendlyError(e)))}
                }
                batch=result;batchPeriod=a to b
            }finally{busy=false}
        }
    }
    fun settleBatch(){
        if(busy||batchPeriod!=Pair(from,to)||batchSelected.isEmpty())return
        val selectedRows=batch.filter{it.worker.id in batchSelected&&it.preview!=null}
        val values=buildJsonArray{selectedRows.forEach{x->val p=x.preview!!;add(buildJsonObject{
            put("worker",x.worker.id);put("from",p.txt("from"));put("to",p.txt("to"));put("amount",p.num("remaining"));put("method",batchMethod)
            put("gross",p.num("gross"));put("advance",p.num("advance"));put("paid",p.num("paid"));put("minutes",p.num("minutes"))
        })}}
        val batchFund=if(treasuryActive&&batchMethod=="cash"&&selectedRows.any{(it.preview?.num("remaining")?:0L)>0})batchSource else null
        if(batchFund==""){msg="اختر مصدر النقد";return}
        val k=values.toString()+batchFund.orEmpty()
        val requests=batchRequest?.takeIf{it.first==k}?.second?:JsonArray(values.map{v->JsonObject(v.jsonObject+("request" to JsonPrimitive(UUID.randomUUID().toString())))}).also{batchRequest=k to it}
        confirm={
            if(!busy){
                busy=true;msg=null
                scope.launch{
                    try{val slips=Pro.rpcJson("dtf_treasury_payroll_batch",buildJsonObject{put("p_items",requests);put("p_source",batchFund)}) as JsonArray;batchRequest=null;batch=emptyList();batchSelected=emptySet();batchPeriod=null;msg="تم تسجيل "+slips.size+" كشوف؛ اطبع كل كشف من سجل العامل.";reload++}
                    catch(e:CancellationException){throw e}catch(e:Exception){msg=friendlyError(e)}
                    finally{busy=false}
                }
            }
        }
    }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(10.dp)){
        LuxCard(Modifier.fillMaxWidth(),highlight=true){
            Text("NEXUS PAYROLL PRO",color=Lux.GoldLight,style=MaterialTheme.typography.labelMedium)
            Text("مركز إدارة أجور العمال",style=MaterialTheme.typography.headlineSmall)
            Text("جميع الأجور بالساعة · حساب موحد من الخادم",color=Lux.Muted)
            LuxField(from,{if(!busy)from=it.take(10)},"بداية الفترة YYYY-MM-DD")
            LuxField(to,{if(!busy)to=it.take(10)},"نهاية الفترة YYYY-MM-DD")
            Text("عدد العمال النشطين: "+workers.count{it.active},color=Lux.GoldLight)
            report?.let{r->
                Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(10.dp)){
                    Column(Modifier.weight(1f)){Text("الأجر المحتسب",style=MaterialTheme.typography.labelSmall,color=Lux.Muted);Text(da(r.num("gross")),fontWeight=FontWeight.Bold)}
                    Column(Modifier.weight(1f)){Text("التسبيقات المسجلة",style=MaterialTheme.typography.labelSmall,color=Lux.Muted);Text(da(r.num("advances")),fontWeight=FontWeight.Bold)}
                }
                Text("التسديدات المسجلة: "+da(r.num("payments")),color=Lux.Success)
                Text("الخروج النقدي للأجور: "+da(r.num("cash_advances")+r.num("cash_payments")),color=Lux.GoldLight)
                if(r.num("workers_without_rate")>0)Text("عمال دون سعر ساعة: "+r.num("workers_without_rate"),color=Lux.Danger)
                if(r.num("pending")>0)Text("أيام عمل تحتاج مراجعة: "+r.num("pending"),color=Lux.Danger)
                Text("التسبيقات والدفعات حسب تاريخ تسجيلها",style=MaterialTheme.typography.labelSmall,color=Lux.Muted)
            }
            reportError?.let{Text(it,color=Lux.Danger)}
            if(report==null&&reportError==null)Text("جارٍ تحميل التقرير...",color=Lux.Muted)
            TextButton(onClick={reload++},enabled=!busy){Text("تحديث الملخص")}
            LuxField(search,{search=it},"البحث عن عامل")
            Box{
                TextButton(onClick={selectOpen=true},enabled=!busy){Text(selected?.fullName?:"اختر العامل")}
                DropdownMenu(expanded=selectOpen,onDismissRequest={selectOpen=false}){workers.filter{it.fullName.contains(search,ignoreCase=true)}.forEach{w->DropdownMenuItem(text={Text(w.fullName+if(w.active)"" else " · موقوف")},onClick={selected=w;selectOpen=false;payment="";rate="";advance="";reason="";msg=null;preview=null})}}
            }
        }
        msg?.let{Text(it,color=Lux.GoldLight)}
        if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
        LuxCard(Modifier.fillMaxWidth()){
            Text("التسديد الجماعي",style=MaterialTheme.typography.titleMedium)
            Text("راجع المبالغ وحدد العمال الذين دفعت لهم فعلاً.",color=Lux.Muted)
            TextButton(onClick={loadBatch()},enabled=!busy){Text("تحضير كشوف الفترة")}
            if(batchPeriod==Pair(from,to)&&batch.isNotEmpty()){
                batch.forEach{x->Row(verticalAlignment=Alignment.CenterVertically){
                    Checkbox(checked=x.worker.id in batchSelected,enabled=!busy&&x.preview!=null,onCheckedChange={v->batchSelected=if(v)batchSelected+x.worker.id else batchSelected-x.worker.id})
                    Column(Modifier.weight(1f)){Text(x.worker.fullName);Text(x.preview?.let{da(it.num("remaining"))}?:x.error.orEmpty(),color=Lux.Muted,style=MaterialTheme.typography.labelSmall)}
                }}
                Row(horizontalArrangement=Arrangement.spacedBy(5.dp)){listOf("cash" to "نقداً","transfer" to "تحويل","other" to "أخرى").forEach{(k,v)->FilterChip(selected=batchMethod==k,onClick={if(!busy)batchMethod=k},label={Text(v)})}}
                if(treasuryActive&&batchMethod=="cash")TreasurySourcePicker(batchSource,{batchSource=it},!busy)
                Text("المجموع: "+da(batch.filter{it.worker.id in batchSelected}.sumOf{it.preview?.num("remaining")?:0L}),fontWeight=FontWeight.Bold)
                GoldButton("تسجيل التسديد المحدد ("+batchSelected.size+")",enabled=!busy&&batchSelected.isNotEmpty(),modifier=Modifier.fillMaxWidth(),onClick={settleBatch()})
            }
        }
        val w=selected
        if(w==null){Text("اختر عاملاً للمتابعة",color=Lux.Muted);return@Column}
        listOf("statement" to "كشف الأجر","rate" to "سعر الساعة","day" to "تصحيح الساعات","advance" to "التسبيقات","history" to "سجل الكشوف").chunked(3).forEach{row->
            Row(horizontalArrangement=Arrangement.spacedBy(5.dp)){row.forEach{(k,v)->FilterChip(selected=tab==k,onClick={if(!busy)tab=k},label={Text(v)})}}
        }
        if(tab=="history"){NexusPayrollRead(vm,admin=true,scroll=false,workerId=w.id);return@Column}
        if(tab!="statement")LuxField(day,{day=it.take(10)},"التاريخ YYYY-MM-DD")
        when(tab){
            "rate"->{LuxField(rate,{rate=it},"سعر الساعة دج",keyboard=KeyboardType.Decimal);GoldButton("حفظ السعر",enabled=!busy&&(cents(rate)?:0)>0,modifier=Modifier.fillMaxWidth(),onClick={val value=cents(rate)?:return@GoldButton;mutate("dtf_payroll_rate",buildJsonObject{put("p_worker",w.id);put("p_from",day);put("p_rate",value)})})}
            "day"->{LuxField(hours,{hours=it},"عدد الساعات",keyboard=KeyboardType.Number);LuxField(minutes,{minutes=it},"الدقائق",keyboard=KeyboardType.Number);LuxField(reason,{reason=it},"سبب التصحيح");GoldButton("حفظ مدة العمل",enabled=!busy&&reason.isNotBlank()&&(hours.toIntOrNull()?:-1) in 0..24&&(minutes.toIntOrNull()?:-1) in 0..59&&((hours.toIntOrNull()?:0)*60+(minutes.toIntOrNull()?:0))<=1440,modifier=Modifier.fillMaxWidth(),onClick={val h=hours.toIntOrNull()?:return@GoldButton;val m=minutes.toIntOrNull()?:return@GoldButton;mutate("dtf_payroll_day",buildJsonObject{put("p_worker",w.id);put("p_day",day);put("p_minutes",h*60+m);put("p_reason",reason.trim())})})}
            "advance"->{LuxField(advance,{advance=it},"التسبيق دج",keyboard=KeyboardType.Decimal);Row(horizontalArrangement=Arrangement.spacedBy(5.dp)){listOf("cash" to "نقداً","transfer" to "تحويل","other" to "أخرى").forEach{(k,v)->FilterChip(selected=advanceMethod==k,onClick={advanceMethod=k},label={Text(v)})}};if(treasuryActive&&advanceMethod=="cash")TreasurySourcePicker(advanceSource,{advanceSource=it},!busy);LuxField(reason,{reason=it},"ملاحظة");GoldButton("تسجيل التسبيق",enabled=!busy&&(cents(advance)?:0)>0&&(!treasuryActive||advanceMethod!="cash"||advanceSource.isNotBlank()),modifier=Modifier.fillMaxWidth(),onClick={val value=cents(advance)?:return@GoldButton;val args=buildJsonObject{put("p_worker",w.id);put("p_day",day);put("p_amount",value);put("p_note",reason.trim());put("p_method",advanceMethod);put("p_source",if(treasuryActive&&advanceMethod=="cash")advanceSource else null)};confirm={mutate("dtf_treasury_payroll_advance",JsonObject(args+("p_request" to JsonPrimitive(request(args.toString())))));advance=""}})}
            "statement"->{
                TextButton(onClick={reload++},enabled=!busy){Text("تحديث الكشف")}
                preview?.takeIf{it.txt("workerId")==w.id&&it.txt("from")==from&&it.txt("to")==to}?.let{p->
                    LuxCard(Modifier.fillMaxWidth(),highlight=true){
                        Text("إجمالي الساعات: "+duration(p.num("minutes")));Text("الأجر: "+da(p.num("gross")));Text("التسبيقات: "+da(p.num("advance")));Text("الدفعات السابقة: "+da(p.num("paid")));if(p.num("carryIn")>0)Text("تسبيق مرحّل سابقاً: "+da(p.num("carryIn")),color=Lux.GoldLight);if(p.num("carryOut")>0)Text("فائض يُرحّل عند إغلاق الفترة: "+da(p.num("carryOut")),color=Lux.GoldLight);Text("المتبقي: "+da(p.num("remaining")),style=MaterialTheme.typography.titleLarge,color=if(p.num("remaining")<0)Lux.Danger else Lux.Success)
                    }
                    p.arr("lines").forEach{line->LuxCard(Modifier.fillMaxWidth()){
                        Text(line.txt("date"),fontWeight=FontWeight.Bold)
                        Text("الدخول: "+payrollClock(line.txt("in"))+" · الخروج: "+payrollClock(line.txt("out")),color=Lux.Muted)
                        Text(duration(line.num("minutes"))+" · "+if(line.flag("review")||line["amount"]==JsonNull)"تحتاج مراجعة" else da(line.num("amount")),color=Lux.Muted)
                        if(line["rate"]!=JsonNull)Text("سعر الساعة: "+da(line.num("rate")),style=MaterialTheme.typography.labelSmall)
                    }}
                    p.arr("advances").forEach{a->LuxCard(Modifier.fillMaxWidth()){Text("تسبيق · "+a.txt("date"),color=Lux.GoldLight);Text(da(a.num("amount")));if(a.txt("note").isNotBlank())Text(a.txt("note"),color=Lux.Muted)}}
                    if(p.flag("issues"))Text("صحح الساعات والأسعار قبل التسديد",color=Lux.Danger)
                    else if((p.arr("lines").isNotEmpty()||p.num("advance")>0)&&p.num("remaining")>=0&&(!p.flag("locked")||p.num("remaining")>0)){
                        Row(horizontalArrangement=Arrangement.spacedBy(5.dp)){listOf("cash" to "نقداً","transfer" to "تحويل","other" to "أخرى").forEach{(k,v)->FilterChip(selected=method==k,onClick={method=k},label={Text(v)})}}
                        if(treasuryActive&&method=="cash"&&p.num("remaining")>0)TreasurySourcePicker(paySource,{paySource=it},!busy)
                        LuxField(payment,{payment=it},"مبلغ جزئي (دج)",keyboard=KeyboardType.Decimal)
                        fun pay(value:Long){
                            if(treasuryActive&&method=="cash"&&value>0&&paySource.isBlank()){msg="اختر مصدر النقد";return}
                            val args=buildJsonObject{put("p_worker",w.id);put("p_from",from);put("p_to",to);put("p_amount",value);put("p_method",method);put("p_expected_gross",p.num("gross"));put("p_expected_advance",p.num("advance"));put("p_expected_paid",p.num("paid"));put("p_expected_minutes",p.num("minutes"));put("p_source",if(treasuryActive&&method=="cash"&&value>0)paySource else null)}
                            confirm={mutate("dtf_treasury_payroll_settle",JsonObject(args+("p_request" to JsonPrimitive(request(args.toString())))),true)}
                        }
                        GoldButton(if(p.num("carryOut")>0)"إغلاق وترحيل" else "تسديد الكل",enabled=!busy,modifier=Modifier.fillMaxWidth(),onClick={pay(p.num("remaining"))})
                        TextButton(enabled=!busy&&(cents(payment)?:0)>0&&(cents(payment)?:0)<=p.num("remaining"),onClick={cents(payment)?.let{pay(it)}}){Text("تسجيل دفعة جزئية")}
                    }
                }
            }
        }
    }
    savedSlip?.let{slip->LiquidAlertDialog(onDismissRequest={savedSlip=null},title={Text("تم حفظ كشف الأجر")},text={Text("الطباعة اختيارية. يمكنك إعادة طباعة الكشف من السجل.")},confirmButton={TextButton(onClick={savedSlip=null;runCatching{CounterPrint.printHtml(ctx,payrollHtml(slip),"Salaire-"+slip.txt("id").take(8))}.onFailure{msg="الكشف محفوظ؛ تعذرت الطباعة"}}){Text("طباعة الوصل")}},dismissButton={TextButton(onClick={savedSlip=null}){Text("إنهاء دون طباعة")}})}
    confirm?.let{action->LiquidAlertDialog(onDismissRequest={confirm=null},title={Text("تأكيد العملية المالية")},text={Text("هل سلّمت المبلغ فعلاً للعامل؟ البرنامج يسجل العملية ولا يحوّل الأموال.")},confirmButton={TextButton(onClick={confirm=null;action()}){Text("تأكيد")}},dismissButton={TextButton(onClick={confirm=null}){Text("إلغاء")}})}
}
@Composable internal fun NexusStaffPermissions(worker:TeamMember,onClose:()->Unit){
    val scope=rememberCoroutineScope()
    var labels by remember(worker.id){mutableStateOf<Map<String,String>>(emptyMap())}
    var values by remember(worker.id){mutableStateOf<Map<String,Boolean>>(emptyMap())}
    var error by remember{mutableStateOf<String?>(null)}
    var busy by remember{mutableStateOf(false)}
    LaunchedEffect(worker.id){try{val r=Pro.rpcJson("dtf_staff_action_permissions",buildJsonObject{put("p_worker",worker.id)}) as JsonObject;labels=r.mapValues{(_,v)->(v as JsonObject).txt("label")};values=r.mapValues{(_,v)->(v as JsonObject).flag("allowed")}}catch(e:CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}}
    LiquidAlertDialog(onDismissRequest={if(!busy)onClose()},title={Text("صلاحيات "+worker.fullName)},text={
        Column(Modifier.heightIn(max=440.dp).verticalScroll(rememberScrollState())){
            Text("تقييد العمليات حسب الوظيفة. السماح لا يرفع صلاحيات الدور الأساسي.",color=Lux.Muted)
            error?.let{Text(it,color=Lux.Danger)}
            labels.forEach{(k,label)->Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){Text(label,Modifier.weight(1f));Switch(values[k]==true,{v->values=values+(k to v)},enabled=!busy)}}
        }
    },confirmButton={TextButton(enabled=!busy&&labels.isNotEmpty(),onClick={busy=true;scope.launch{try{Pro.rpcDo("dtf_set_staff_action_permissions",buildJsonObject{put("p_worker",worker.id);put("p_values",JsonObject(values.mapValues{JsonPrimitive(it.value)}))});onClose()}catch(e:CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}finally{busy=false}}}){Text("حفظ")}},dismissButton={TextButton(enabled=!busy,onClick=onClose){Text("إغلاق")}})
}
