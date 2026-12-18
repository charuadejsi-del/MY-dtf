package com.mydtf.client.ui.rewards
import com.mydtf.client.ui.components.LiquidAlertDialog
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.mydtf.client.data.Supa
import com.mydtf.client.ui.theme.Lux
import io.github.jan.supabase.postgrest.postgrest
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.json.*
import java.time.OffsetDateTime
import java.util.UUID
private fun JsonObject.s(k:String)=this[k]?.jsonPrimitive?.contentOrNull.orEmpty()
private fun JsonObject.list(k:String)=(this[k] as? JsonArray).orEmpty().mapNotNull{it as? JsonObject}
@Composable
internal fun RewardOperations(fr:Boolean,summary:JsonObject,section:Int,onChanged:()->Unit){
    var catalog by remember {mutableStateOf<JsonObject?>(null)}
    var busy by remember {mutableStateOf(false)}
    var error by remember {mutableStateOf("")}
    var query by remember {mutableStateOf("")}
    var customers by remember {mutableStateOf(emptyList<JsonObject>())}
    var selected by remember {mutableStateOf<JsonObject?>(null)}
    var preview by remember {mutableStateOf("")}
    var reason by remember {mutableStateOf("")}
    var groupCode by remember {mutableStateOf("")}
    var rewardGroup by remember {mutableStateOf<JsonObject?>(null)}
    var releaseConfirm by remember {mutableStateOf(false)}
    var label by remember {mutableStateOf("")}
    var start by remember {mutableStateOf(OffsetDateTime.now(java.time.ZoneOffset.ofHours(1)).toString().take(16)+"+01:00")}
    var end by remember {mutableStateOf(OffsetDateTime.now(java.time.ZoneOffset.ofHours(1)).plusDays(7).toString().take(16)+"+01:00")}
    var target by remember {mutableStateOf("30")}
    var pct by remember {mutableStateOf("20")}
    var campaignReason by remember {mutableStateOf("")}
    var awardReason by remember {mutableStateOf("")}
    val requestIds=remember { mutableMapOf<String,Pair<String,String>>() }
    val scope=rememberCoroutineScope()
    fun tr(f:String,a:String)=if(fr)f else a
    fun request(key:String,args:JsonObject):String{
        val sig=args.toString()
        val old=requestIds[key]
        if(old!=null&&old.first==sig)return old.second
        return UUID.randomUUID().toString().also{requestIds[key]=sig to it}
    }
    suspend fun rpc(name:String,args:JsonObject=buildJsonObject{})=Supa.client.postgrest.rpc(name,args)
    suspend fun load(){catalog=rpc("dtf_rewards_admin_catalog",buildJsonObject{put("p_client",selected?.s("id")?.let{JsonPrimitive(it)}?:JsonNull)}).decodeAs<JsonObject>()}
    fun run(block:suspend()->Unit){if(busy)return;busy=true;error="";scope.launch{try{block()}catch(e:CancellationException){throw e}catch(e:Exception){error=e.message.orEmpty().take(250).ifBlank{tr("Opération impossible","تعذّر تنفيذ العملية")}}finally{busy=false}}}
    fun action(name:String,args:JsonObject){run{rpc(name,JsonObject(args+("p_reason" to JsonPrimitive(reason.trim()))));reason="";load();onChanged()}}
    LaunchedEffect(Unit){run{load()}}
    val enabled=summary["enabled"]?.jsonPrimitive?.booleanOrNull==true
    val financial=summary["financial_ready"]?.jsonPrimitive?.booleanOrNull==true
    if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
    OutlinedTextField(reason,{reason=it},label={Text(tr("Motif de l’action","سبب الإجراء"))},enabled=!busy,modifier=Modifier.fillMaxWidth())
    if(section==4){
    Text(tr("Activation et contrôles","التفعيل والرقابة"),style=MaterialTheme.typography.titleLarge)
    if(!financial)Text(tr("Validation financière finale requise.","التفعيل محجوب حتى اعتماد الاختبارات المالية النهائية."))
    Button(enabled=!busy&&reason.isNotBlank()&&(enabled||financial),onClick={action("dtf_rewards_admin_set_enabled",buildJsonObject{put("p_enabled",!enabled)})}){Text(if(enabled)tr("Mettre en pause","إيقاف مؤقت")else tr("Activer","تفعيل"))}
    }
    if(section==2){
    Text(tr("Campagnes promotionnelles","الحملات الترويجية"),style=MaterialTheme.typography.titleLarge)
    OutlinedTextField(label,{label=it},label={Text(tr("Nom","الاسم"))},enabled=!busy,modifier=Modifier.fillMaxWidth())
    RewardDateField(tr("Début de campagne","بداية الحملة"),start,!busy){start=it}
    RewardDateField(tr("Fin de campagne","نهاية الحملة"),end,!busy){end=it}
    OutlinedTextField(target,{target=it},label={Text(tr("Commandes","الطلبيات"))},enabled=!busy,modifier=Modifier.fillMaxWidth())
    OutlinedTextField(pct,{pct=it},label={Text(tr("Remise %","الخصم %"))},enabled=!busy,modifier=Modifier.fillMaxWidth())
    OutlinedTextField(campaignReason,{campaignReason=it},label={Text(tr("Motif","السبب"))},enabled=!busy,modifier=Modifier.fillMaxWidth())
    Button(enabled=!busy&&label.isNotBlank()&&campaignReason.isNotBlank()&&target.toIntOrNull()?.let{it in 1..1000}==true&&pct.toDoubleOrNull()?.let{it.isFinite()&&it>0&&it<=100}==true,onClick={run{
        val a=OffsetDateTime.parse(start);val b=OffsetDateTime.parse(end);require(b.isAfter(a))
        val args=buildJsonObject{put("p_label",label.trim());put("p_starts",a.toString());put("p_ends",b.toString());put("p_target",target.toInt());put("p_pct",pct.toDouble());put("p_reason",campaignReason.trim())}
        rpc("dtf_rewards_campaign_create",JsonObject(args+("p_request" to JsonPrimitive(request("campaign",args)))));requestIds.remove("campaign");label="";campaignReason="";load();onChanged()
    }}){Text(tr("Programmer","برمجة الحملة"))}
    catalog?.list("campaigns").orEmpty().forEach{c->
        Card(Modifier.fillMaxWidth()){Column(Modifier.padding(12.dp)){Text(c.s("label")+" · "+c.s("target")+" / "+c.s("discount_pct")+"%");Text(c.s("starts_at")+" — "+c.s("ends_at")+" · "+c.s("status"))
        if(c.s("status") in listOf("active","scheduled"))TextButton(enabled=!busy&&reason.isNotBlank(),onClick={action("dtf_rewards_campaign_cancel",buildJsonObject{put("p_campaign",c.s("id"))})}){Text(tr("Annuler","إلغاء"))}}}
    }
    }
    if(section==3){
    Text(tr("Récompenses individuelles","مكافآت الزبائن"),style=MaterialTheme.typography.titleLarge)
    OutlinedTextField(query,{query=it},label={Text(tr("Nom ou code client","اسم أو رمز الزبون"))},enabled=!busy,modifier=Modifier.fillMaxWidth())
    Button(enabled=!busy&&query.trim().length>=2,onClick={run{customers=rpc("dtf_rewards_admin_clients",buildJsonObject{put("p_query",query.trim())}).decodeAs<JsonArray>().mapNotNull{it as? JsonObject}}}){Text(tr("Rechercher","بحث"))}
    customers.forEach{c->TextButton(enabled=!busy,onClick={selected=c;preview="";run{load()}}){Text(c.s("full_name")+" · "+c.s("client_code"))}}
    selected?.let{c->
        Text(c.s("full_name"),style=MaterialTheme.typography.titleMedium)
        TextButton(enabled=!busy,onClick={run{preview=rpc("dtf_rewards_historical_preview",buildJsonObject{put("p_client",c.s("id"))}).decodeAs<JsonObject>().s("eligible_orders")}}){Text(tr("Vérifier les anciennes commandes","معاينة الطلبيات القديمة"))}
        if(preview.isNotBlank())Text(tr("Éligibles, sans attribution automatique : ","مؤهلة دون منح آلي: ")+preview)
        OutlinedTextField(awardReason,{awardReason=it},label={Text(tr("Motif du cadeau","سبب الهدية"))},enabled=!busy,modifier=Modifier.fillMaxWidth())
        Button(enabled=!busy&&enabled&&financial&&awardReason.isNotBlank(),onClick={run{
            val args=buildJsonObject{put("p_client",c.s("id"));put("p_reason",awardReason.trim())}
            rpc("dtf_rewards_admin_award",JsonObject(args+("p_request" to JsonPrimitive(request("award",args)))));requestIds.remove("award");awardReason="";load();onChanged()
        }}){Text(tr("Accorder une récompense","منح مكافأة"))}
        TextButton(enabled=!busy,onClick={selected=null;preview="";run{load()}}){Text(tr("Tous les clients","كل الزبائن"))}
    }
    catalog?.list("coupons").orEmpty().forEach{c->Card(Modifier.fillMaxWidth()){Column(Modifier.padding(12.dp)){Text(c.s("full_name")+" · "+c.s("discount_pct")+"% · "+c.s("status"));if(c.s("status")=="available")TextButton(enabled=!busy&&reason.isNotBlank(),onClick={action("dtf_rewards_admin_revoke",buildJsonObject{put("p_coupon",c.s("id"))})}){Text(tr("Révoquer","إلغاء القسيمة"))}}}}
    }
    if(section==5){
    Text(tr("Libération d’une remise de groupe","تحرير قسيمة المجموعة"),style=MaterialTheme.typography.titleLarge)
    Text(tr("Uniquement avant paiement et facturation.","فقط قبل أي دفع أو إصدار فاتورة."),color=Lux.Muted)
    OutlinedTextField(groupCode,{groupCode=it;rewardGroup=null},label={Text("MG123")},modifier=Modifier.fillMaxWidth(),enabled=!busy)
    Button(enabled=!busy&&Regex("^MG[0-9]{1,18}$").matches(groupCode.trim().uppercase()),onClick={run{rewardGroup=rpc("dtf_group_by_code",buildJsonObject{put("p_code",groupCode.trim().uppercase())}).decodeAs<JsonObject>()}}){Text(tr("Rechercher","بحث"))}
    rewardGroup?.let{g->Text(g.s("code")+" · "+g.s("reward_status")+" · "+g.s("reward_discount_amount")+" DA");if(g.s("reward_status") in listOf("reserved","allocated"))Button(enabled=!busy&&reason.isNotBlank(),onClick={releaseConfirm=true}){Text(tr("Libérer la remise","تحرير القسيمة"))}}
    if(releaseConfirm)LiquidAlertDialog(onDismissRequest={releaseConfirm=false},title={Text(tr("Libérer la remise ?","تحرير القسيمة؟"))},text={Text(tr("Le montant brut sera restauré.","سيُعاد السعر الأصلي."))},confirmButton={TextButton(onClick={releaseConfirm=false;val g=rewardGroup;if(g!=null)run{rewardGroup=rpc("dtf_rewards_admin_release_group",buildJsonObject{put("p_group",g.s("id"));put("p_reason",reason.trim())}).decodeAs<JsonObject>();reason="";load();onChanged()}}){Text(tr("Confirmer","تأكيد"))}},dismissButton={TextButton(onClick={releaseConfirm=false}){Text(tr("Annuler","إلغاء"))}})
    Text(tr("Dossiers à examiner","حالات للمراجعة"),style=MaterialTheme.typography.titleLarge)
    if(catalog?.list("reviews").orEmpty().isEmpty())Text(tr("Aucun dossier à examiner","لا توجد حالات للمراجعة"))
    catalog?.list("reviews").orEmpty().forEach{r->Text(r.s("reason")+" · "+r.s("created_at"))}
    }
}
@Composable
private fun RewardDateField(label:String,value:String,enabled:Boolean,onChange:(String)->Unit){
    val ctx=androidx.compose.ui.platform.LocalContext.current
    val zone=java.time.ZoneOffset.ofHours(1)
    val d=runCatching{OffsetDateTime.parse(value)}.getOrElse{OffsetDateTime.now(zone)}
    val text=d.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy  HH:mm"))
    OutlinedButton(enabled=enabled,modifier=Modifier.fillMaxWidth(),onClick={
        android.app.DatePickerDialog(ctx,{_,year,month,day->
            android.app.TimePickerDialog(ctx,{_,hour,minute->
                onChange(OffsetDateTime.of(year,month+1,day,hour,minute,0,0,zone).toString())
            },d.hour,d.minute,true).show()
        },d.year,d.monthValue-1,d.dayOfMonth).show()
    }){Column(Modifier.fillMaxWidth()){Text(label,style=MaterialTheme.typography.labelSmall);Text(text,style=MaterialTheme.typography.titleMedium)}}
}

