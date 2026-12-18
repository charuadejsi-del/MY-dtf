package com.mydtf.pro

import com.mydtf.client.ui.components.LiquidAlertDialog
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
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

private fun JsonObject.cashN(k:String)=(get(k) as? JsonPrimitive)?.longOrNull?:0L
private fun JsonObject.cashS(k:String)=(get(k) as? JsonPrimitive)?.contentOrNull.orEmpty()
private fun JsonObject.cashB(k:String)=(get(k) as? JsonPrimitive)?.booleanOrNull==true
private fun JsonObject.cashRows(k:String)=(get(k) as? JsonArray).orEmpty().mapNotNull{it as? JsonObject}
private fun cashDa(v:Long)=String.format(java.util.Locale.FRANCE,"%,.2f دج",v/100.0)
private fun cashCents(s:String)=runCatching{s.trim().replace(',','.').toBigDecimal().movePointRight(2).setScale(0,java.math.RoundingMode.HALF_UP).longValueExact()}.getOrNull()?.takeIf{it in 0..100000000000000L}

@Composable internal fun NexusCashboxAdmin(vm:ProViewModel){
    val today=LocalDate.now(ZoneId.of("Africa/Algiers"))
    val scope=rememberCoroutineScope()
    var from by remember{mutableStateOf(today.withDayOfMonth(1).toString())}
    var to by remember{mutableStateOf(today.toString())}
    var day by remember{mutableStateOf(today.toString())}
    var opening by remember{mutableStateOf("")}
    var amount by remember{mutableStateOf("")}
    var direction by remember{mutableStateOf("out")}
    var note by remember{mutableStateOf("")}
    var report by remember{mutableStateOf<JsonObject?>(null)}
    var msg by remember{mutableStateOf<String?>(null)}
    var busy by remember{mutableStateOf(false)}
    var reload by remember{mutableStateOf(0)}
    var pending by remember{mutableStateOf<Pair<String,String>?>(null)}
    var confirm by remember{mutableStateOf<Pair<String,()->Unit>?>(null)}
    LaunchedEffect(vm.authReady,reload,OperationalReads.tick("cashbox"),if(OperationalReads.healthy)0 else vm.tick){
        if(!vm.authReady)return@LaunchedEffect
        try{report=Pro.rpcJson("dtf_cashbox_report",buildJsonObject{put("p_from",from);put("p_to",to)}) as? JsonObject}
        catch(e:CancellationException){throw e}catch(e:Exception){msg=friendlyError(e)}
    }
    fun run(fn:String,args:JsonObject,withId:Boolean=false){
        if(busy)return
        val key=fn+args.toString()
        val full=if(withId){
            val id=pending?.takeIf{it.first==key}?.second?:UUID.randomUUID().toString().also{pending=key to it}
            JsonObject(args+("p_request" to JsonPrimitive(id)))
        }else args
        busy=true;msg=null
        scope.launch{
            try{Pro.rpcDo(fn,full);pending=null;msg="تم حفظ الحركة";reload++;if(fn=="dtf_cashbox_manual"){amount="";note=""}}
            catch(e:CancellationException){throw e}catch(e:Exception){msg=friendlyError(e)}
            finally{busy=false}
        }
    }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(10.dp)){
        LuxCard(Modifier.fillMaxWidth(),highlight=true){
            Text("NEXUS CASHBOX",color=Lux.GoldLight,style=MaterialTheme.typography.labelMedium)
            Text("الصندوق النقدي",style=MaterialTheme.typography.headlineSmall)
            Text("الأجور النقدية تُحتسب تلقائياً؛ بقية الحركات تُسوى دون تكرار.",color=Lux.Muted)
            LuxField(from,{if(!busy)from=it.take(10)},"بداية الفترة YYYY-MM-DD")
            LuxField(to,{if(!busy)to=it.take(10)},"نهاية الفترة YYYY-MM-DD")
            TextButton(onClick={OperationalReads.invalidate("cashbox");reload++},enabled=!busy){Text("عرض التقرير")}
        }
        msg?.let{Text(it,color=Lux.GoldLight)}
        if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
        val r=report?:return@Column
        if(!r.cashB("configured")){
            LuxCard(Modifier.fillMaxWidth()){
                Text("افتتاح الصندوق",style=MaterialTheme.typography.titleMedium)
                Text("أدخل النقد الموجود في بداية اليوم، قبل حركاته. لا يمكن استبدال الرصيد الافتتاحي بعد الحفظ.",color=Lux.Muted)
                LuxField(day,{day=it.take(10)},"تاريخ الافتتاح")
                LuxField(opening,{opening=it},"الرصيد الافتتاحي دج",keyboard=KeyboardType.Decimal)
                GoldButton("افتتاح الصندوق",enabled=!busy&&cashCents(opening)!=null,modifier=Modifier.fillMaxWidth(),onClick={
                    val value=cashCents(opening)?:return@GoldButton
                    val args=buildJsonObject{put("p_day",day);put("p_amount",value)}
                    confirm="تأكيد رصيد بداية يوم "+day+" بقيمة "+cashDa(value)+"؟" to {run("dtf_cashbox_open",args,true)}
                })
            }
            return@Column
        }
        if(r.cashB("beforeOpening")){Text("الفترة قبل افتتاح الصندوق: "+r.cashS("openingDay"),color=Lux.Muted);return@Column}
        LuxCard(Modifier.fillMaxWidth(),highlight=true){
            Text("الرصيد النقدي المسجل",color=Lux.Muted)
            Text(cashDa(r.cashN("closing")),style=MaterialTheme.typography.headlineMedium,color=Lux.Success)
            Text("بداية الفترة: "+cashDa(r.cashN("balanceBefore")))
            Text("المداخيل: "+cashDa(r.cashN("income")))
            Text("المصروفات: "+cashDa(r.cashN("outflow")))
            Text("منها الأجور النقدية: "+cashDa(r.cashN("payrollOut")),color=Lux.GoldLight)
            if(r.cashN("pendingCount")>0)Text("مصادر غير مصنفة: "+r.cashN("pendingCount")+" · الرصيد غير مكتمل قبل التسوية.",color=Lux.Danger)
        }
        LuxCard(Modifier.fillMaxWidth()){
            Text("حركة نقدية أخرى",style=MaterialTheme.typography.titleMedium)
            Text("لا تكرر تسبيقاً أو أجراً أو دفعة من المصادر أدناه.",color=Lux.Muted)
            LuxField(day,{day=it.take(10)},"تاريخ الحركة الفعلية")
            Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                FilterChip(selected=direction=="in",onClick={direction="in"},label={Text("دخول")})
                FilterChip(selected=direction=="out",onClick={direction="out"},label={Text("خروج")})
            }
            LuxField(amount,{amount=it},"المبلغ دج",keyboard=KeyboardType.Decimal)
            LuxField(note,{note=it.take(250)},"سبب الحركة")
            GoldButton("تسجيل الحركة",enabled=!busy&&(cashCents(amount)?:0)>0&&note.isNotBlank(),modifier=Modifier.fillMaxWidth(),onClick={
                val value=cashCents(amount)?:return@GoldButton
                val args=buildJsonObject{put("p_day",day);put("p_direction",direction);put("p_amount",value);put("p_note",note.trim())}
                confirm="تأكيد الحركة النقدية بقيمة "+cashDa(value)+"؟" to {run("dtf_cashbox_manual",args,true)}
            })
        }
        Text("تسوية المصادر",style=MaterialTheme.typography.titleMedium)
        Text("تاريخ الحركة المحدد أعلاه يُستخدم للتصنيف. اختر نقدي فقط إذا وصل المبلغ فعلاً للصندوق أو خرج منه.",color=Lux.Muted)
        r.cashRows("pending").forEach{s->LuxCard(Modifier.fillMaxWidth()){
            Text(s.cashS("description")+" #"+s.cashN("source_id"),fontWeight=FontWeight.Bold)
            Text(s.cashS("day")+" · "+cashDa(s.cashN("amount")),color=Lux.GoldLight)
            Row(horizontalArrangement=Arrangement.spacedBy(5.dp)){
                listOf("cash" to "نقدي","transfer" to "تحويل","other" to "غير نقدي").forEach{(k,v)->
                    TextButton(enabled=!busy,onClick={
                        val args=buildJsonObject{put("p_kind",s.cashS("kind"));put("p_source_id",s.cashN("source_id"));put("p_day",day);put("p_method",k)}
                        confirm="تصنيف "+cashDa(s.cashN("amount"))+" · "+v+"؟" to {run("dtf_cashbox_classify",args)}
                    }){Text(v)}
                }
            }
        }}
        if(r.cashRows("pending").isEmpty())Text("لا توجد مصادر معلقة",color=Lux.Muted)
        Text("سجل الحركات",style=MaterialTheme.typography.titleMedium)
        r.cashRows("movements").forEach{m->LuxCard(Modifier.fillMaxWidth()){
            Text(m.cashS("description"),fontWeight=FontWeight.Bold)
            Text(m.cashS("day")+" · "+(if(m.cashS("direction")=="in")"+" else "−")+cashDa(m.cashN("amount")),color=if(m.cashS("direction")=="in")Lux.Success else Lux.GoldLight)
        }}
        if(r.cashN("entries")>r.cashRows("movements").size)Text("الإجماليات تشمل كل الحركات؛ تُعرض آخر 200 حركة.",color=Lux.Muted)
    }
    confirm?.let{(label,action)->LiquidAlertDialog(onDismissRequest={confirm=null},title={Text("تأكيد الحركة")},text={Text(label)},confirmButton={TextButton(onClick={confirm=null;action()}){Text("تأكيد")}},dismissButton={TextButton(onClick={confirm=null}){Text("إلغاء")}})}
}
