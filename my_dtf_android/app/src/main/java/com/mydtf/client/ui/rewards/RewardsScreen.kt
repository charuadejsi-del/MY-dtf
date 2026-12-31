package com.mydtf.client.ui.rewards

import com.mydtf.core.tr

import com.mydtf.client.ui.components.LiquidAlertDialog
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.graphics.graphicsLayer
import com.mydtf.client.data.Supa
import com.mydtf.client.ui.theme.Lux
import io.github.jan.supabase.postgrest.postgrest
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.json.*

private suspend fun readRewards(admin:Boolean):JsonObject =
    if(admin)Supa.client.postgrest.rpc("dtf_rewards_admin_summary",buildJsonObject{}).decodeAs<JsonObject>() else com.mydtf.client.data.ClientSharedReads.rewards { Supa.client.postgrest.rpc("dtf_rewards_my_snapshot",buildJsonObject{}).decodeAs<JsonObject>() }
suspend fun loadRewardSnapshot():JsonObject = readRewards(false)
suspend fun rewardsEnabled():Boolean = readRewards(false)["enabled"]?.jsonPrimitive?.booleanOrNull == true
private fun JsonObject.num(key:String, fallback:Int=0):Int = this[key]?.jsonPrimitive?.intOrNull ?: fallback
private fun JsonObject.txt(key:String):String = this[key]?.jsonPrimitive?.contentOrNull.orEmpty()
private fun JsonObject.arr(key:String):List<JsonElement> = (this[key] as? JsonArray)?.toList().orEmpty()

@Composable
fun RewardsScreen(admin:Boolean,onBack:()->Unit,onNew:()->Unit,showBack:Boolean=true){
    var data by remember { mutableStateOf<JsonObject?>(null) }
    var error by remember { mutableStateOf(false) }
    var loading by remember { mutableStateOf(true) }
    var refresh by remember { mutableIntStateOf(0) }
    var fr by remember { mutableStateOf(com.mydtf.core.Lang.french) }
    var section by remember { mutableStateOf(0) }
    var selected by remember { mutableStateOf<JsonObject?>(null) }
    var opening by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    val context=androidx.compose.ui.platform.LocalContext.current
    var celebrate by remember { mutableStateOf(false) }
    var reveal by remember { mutableStateOf<String?>(null) }
    var lidOpen by remember { mutableStateOf(false) }
    val lid by androidx.compose.animation.core.animateFloatAsState(if(lidOpen)1f else 0f,animationSpec=androidx.compose.animation.core.tween(700),label="lid")
    LaunchedEffect(reveal){lidOpen=false;if(reveal!=null){kotlinx.coroutines.delay(100);lidOpen=true}}
    val pulse by androidx.compose.animation.core.animateFloatAsState(if(celebrate)1.12f else 1f,label="gift")
    LaunchedEffect(celebrate){if(celebrate){kotlinx.coroutines.delay(600);celebrate=false}}
    val rewardRevision=com.mydtf.client.data.ClientSharedReads.rewardsRevision.collectAsState().value
    LaunchedEffect(admin,refresh,rewardRevision){
        loading=true; error=false
        try{ data=readRewards(admin); selected=null }
        catch(e:CancellationException){throw e}
        catch(_:Exception){error=true}
        finally{loading=false}
    }
    reveal?.let{rate->
        LiquidAlertDialog(onDismissRequest={reveal=null},title={Text(if(fr)"Félicitations !" else tr("تهانينا!"))},text={
            Column(Modifier.fillMaxWidth(),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(10.dp)){
                RewardChest(Modifier.size(180.dp),lid)
                Text("$rate%",style=MaterialTheme.typography.displayMedium,color=Lux.Gold)
                Text(if(fr)"Votre récompense est maintenant disponible dans votre portefeuille." else tr("مكافأتك الآن في محفظتك. اخترها عند طلبية مؤهلة."))
            }
        },confirmButton={Button(onClick={reveal=null}){Text(if(fr)"Continuer" else tr("متابعة"))}})
    }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically){
            if(showBack) TextButton(onClick=onBack){Text(if(fr)"Retour" else tr("رجوع"))}
            if(admin) TextButton(onClick={fr=!fr}){Text(if(fr)tr("العربية") else "Français")}
            TextButton(onClick={if(!admin)com.mydtf.client.data.ClientSharedReads.invalidateRewards();refresh++},enabled=!loading){Text(if(fr)"Actualiser" else tr("تحديث"))}
        }
        if(!admin) Text("NEXUS REWARDS CENTER",color=Lux.Gold)
        if(loading) CircularProgressIndicator()
        if(error) Text(if(fr)"Impossible de charger les données" else tr("تعذّر تحميل المكافآت"),color=MaterialTheme.colorScheme.error)
        val d=data
        if(d!=null){
            val enabled=d["enabled"]?.jsonPrimitive?.booleanOrNull==true
            val target=d.num("target",30).coerceIn(1,1000)
            val progress=d.num("progress").coerceIn(0,target)
            RewardHero(d,fr,admin)
            if(admin){
                val tabs=if(fr)listOf("Vue globale","Paramètres","Campagnes","Clients","Contrôles","Audit")else listOf(tr("نظرة عامة"),tr("الإعدادات"),tr("الحملات"),tr("الزبائن"),tr("التفعيل"),tr("المراجعة"))
                tabs.chunked(3).forEachIndexed { row, labels ->
                    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(6.dp)){
                        labels.forEachIndexed { col,label -> val i=row*3+col
                            FilterChip(selected=section==i,onClick={section=i},label={Text(label,style=MaterialTheme.typography.labelSmall)},modifier=Modifier.weight(1f))
                        }
                    }
                }
                if(section==0){
                listOf(
                    (if(fr)"Participants" else tr("الزبائن")) to "participants",
                    (if(fr)"Coupons émis" else tr("المكافآت الموزعة")) to "issued",
                    (if(fr)"Disponibles" else tr("المتاحة")) to "available",
                    (if(fr)"Utilisés" else tr("المستخدمة")) to "used",
                    (if(fr)"Remises (DA)" else tr("الخصومات (دج)")) to "discount_total",
                    (if(fr)"À vérifier" else tr("للمراجعة")) to "review_count"
                ).chunked(2).forEach{pair->
                    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(10.dp)){
                        pair.forEach{(label,key)->Card(Modifier.weight(1f),colors=CardDefaults.cardColors(containerColor=Lux.Surface2)){Column(Modifier.padding(14.dp),verticalArrangement=Arrangement.spacedBy(5.dp)){Text(label,color=Lux.Muted,style=MaterialTheme.typography.labelMedium);Text(d.txt(key).ifBlank{"0"},color=Lux.GoldLight,style=MaterialTheme.typography.headlineSmall)}}}
                    }
                }
                }else if(section==1) RewardSettings(fr) { refresh++ }
                else RewardOperations(fr,d,section) { refresh++ }
            }else {
                if(!enabled) Text(if(fr)"Aperçu : les commandes ne sont pas encore comptabilisées et les coupons ne sont pas utilisables." else tr("معاينة البرنامج: لا تُحتسب الطلبيات ولا تُستعمل القسائم قبل التفعيل."),color=Lux.Muted)
                Box(Modifier.fillMaxWidth(),contentAlignment=Alignment.Center){RewardChest(Modifier.size(150.dp).graphicsLayer(scaleX=pulse,scaleY=pulse))}
                Text("$progress / $target · ${progress*100/target}%")
                LinearProgressIndicator(progress={progress.toFloat()/target},modifier=Modifier.fillMaxWidth(),color=Lux.Gold)
                Text(if(fr)"Commandes restantes : ${target-progress}" else tr("بقيت {0} طلبية", target-progress))
                val minCreditV=d.txt("minimum_credit").toDoubleOrNull()?.toLong()?:0L
                if(minCreditV>0) Text(if(fr)"Chaque commande d'au moins $minCreditV DA fait avancer la récompense ; une commande inférieure ne compte pas." else tr("كل طلبية بمبلغ {0} دج أو أكثر تتقدّم في المكافأة، والطلبية الأقل من ذلك لا تتقدّم", minCreditV),color=Lux.Muted,style=MaterialTheme.typography.bodySmall)
                val credits=d.arr("credits")
                (0 until target).chunked(6).forEach{ row ->
                    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(6.dp)){
                        row.forEach{i->OutlinedButton(onClick={selected=credits.getOrNull(i) as? JsonObject},enabled=i<progress,modifier=Modifier.weight(1f),contentPadding=PaddingValues(0.dp),shape=RoundedCornerShape(10.dp)){Text(if(i<progress)"✓" else if(i==target-1)"🎁" else (i+1).toString())}}
                        repeat(6-row.size){Spacer(Modifier.weight(1f))}
                    }
                }
                selected?.let{Text("${it.txt("amount")} DA · ${it.txt("credited_at").take(10)}")}
                Text(if(fr)"Portefeuille" else tr("محفظة المكافآت"),style=MaterialTheme.typography.titleLarge)
                d.arr("coupons").forEach { e ->
                    val c=e as? JsonObject
                    if(c!=null) Card(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
                            Text("${c.txt("discount_pct")}% · ${c.txt("status")}")
                            if(enabled && c.txt("status")=="available" && c.txt("opened_at").isBlank()){
                                Button(enabled=opening==null,onClick={
                                    opening=c.txt("id")
                                    scope.launch {
                                        try{
                                            val opened=Supa.client.postgrest.rpc("dtf_rewards_open_coupon", buildJsonObject { put("p_coupon",c.txt("id")) }).decodeAs<JsonObject>()
                                             com.mydtf.client.data.ClientSharedReads.invalidateRewards()
                                            if(opened["first_opened"]?.jsonPrimitive?.booleanOrNull==true){
                                                celebrate=true
                                                reveal=c.txt("discount_pct")
                                                if(android.media.AudioManager.RINGER_MODE_NORMAL==(context.getSystemService(android.content.Context.AUDIO_SERVICE) as? android.media.AudioManager)?.ringerMode){
                                                    val tone=runCatching{android.media.ToneGenerator(android.media.AudioManager.STREAM_MUSIC,35)}.getOrNull()
                                                    if(tone!=null){try{tone.startTone(android.media.ToneGenerator.TONE_PROP_ACK,180);kotlinx.coroutines.delay(220)}finally{tone.release()}}
                                                }
                                            }
                                            refresh++
                                        }catch(e:CancellationException){throw e}catch(_:Exception){error=true}finally{opening=null}
                                    }
                                }){Text(if(fr)"🎁 Ouvrir mon cadeau" else tr("🎁 افتح هديتك"))}
                            }else Text(c.txt("code"))
                            if(c.txt("expires_at").isNotBlank()) Text(c.txt("expires_at").take(10))
                        }
                    }
                }
                Text(if(fr)"Cycles terminés" else tr("الدورات المكتملة"))
                d.arr("cycles").forEach{e->val c=e as? JsonObject;if(c!=null)Text("#${c.txt("cycle_no")} · ${c.txt("completed_at").take(10)}")}
                RewardEmailPreference(fr)
                if(enabled) Button(onClick=onNew,modifier=Modifier.fillMaxWidth()){Text(if(fr)"Nouvelle commande" else tr("طلبية جديدة"))}
            }
        }
    }
}

@Composable
private fun RewardSettings(fr:Boolean, onSaved:()->Unit){
    var config by remember { mutableStateOf<JsonObject?>(null) }
    var target by remember { mutableStateOf("") }
    var pct by remember { mutableStateOf("") }
    var minCredit by remember { mutableStateOf("") }
    var minUse by remember { mutableStateOf("") }
    var cap by remember { mutableStateOf("") }
    var days by remember { mutableStateOf("") }
    var services by remember { mutableStateOf(setOf<String>()) }
    var reason by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf(false) }
    var saved by remember { mutableStateOf(false) }
    var reload by remember { mutableIntStateOf(0) }
    val scope=rememberCoroutineScope()
    LaunchedEffect(reload){
        busy=true;error=false
        try {
            val c=Supa.client.postgrest.rpc("dtf_rewards_admin_config",buildJsonObject{}).decodeAs<JsonObject>()
            config=c;target=c.txt("target");pct=c.txt("discount_pct");minCredit=c.txt("minimum_credit");minUse=c.txt("minimum_use");cap=c.txt("discount_cap");days=c.txt("valid_days")
            services=c.arr("services").mapNotNull{(it as? JsonPrimitive)?.contentOrNull}.toSet()
        }catch(e:CancellationException){throw e}catch(_:Exception){error=true}finally{busy=false}
    }
    Text(if(fr)"Paramètres du programme" else tr("إعدادات برنامج المكافآت"),style=MaterialTheme.typography.titleLarge)
    if(error)Text(if(fr)"Opération impossible" else tr("تعذّر تنفيذ العملية"),color=MaterialTheme.colorScheme.error)
    if(config==null){TextButton(onClick={reload++},enabled=!busy){Text(if(fr)"Réessayer" else tr("إعادة المحاولة"))};return}
    Text(if(fr)"Version "+config?.txt("version") else tr("الإصدار ")+config?.txt("version"))
    OutlinedTextField(target,{target=it},label={Text(if(fr)"Nombre de commandes" else tr("عدد الطلبيات"))},enabled=!busy,modifier=Modifier.fillMaxWidth(),singleLine=true)
    OutlinedTextField(pct,{pct=it},label={Text(if(fr)"Remise (%)" else tr("نسبة الخصم (%)"))},enabled=!busy,modifier=Modifier.fillMaxWidth(),singleLine=true)
    OutlinedTextField(minCredit,{minCredit=it},label={Text(if(fr)"Minimum commande (DA)" else tr("أقل مبلغ للطلبية"))},enabled=!busy,modifier=Modifier.fillMaxWidth(),singleLine=true)
    OutlinedTextField(minUse,{minUse=it},label={Text(if(fr)"Minimum utilisation (DA)" else tr("أقل مبلغ لاستعمال الخصم"))},enabled=!busy,modifier=Modifier.fillMaxWidth(),singleLine=true)
    OutlinedTextField(cap,{cap=it},label={Text(if(fr)"Plafond (facultatif)" else tr("السقف (اختياري)"))},enabled=!busy,modifier=Modifier.fillMaxWidth(),singleLine=true)
    OutlinedTextField(days,{days=it},label={Text(if(fr)"Validité (jours, facultatif)" else tr("الصلاحية بالأيام (اختياري)"))},enabled=!busy,modifier=Modifier.fillMaxWidth(),singleLine=true)
    listOf("dtf" to "DTF","uvdtf" to "UV DTF","uvtpu" to "UV DTF TPU").forEach{(id,label)->
        Row(verticalAlignment=Alignment.CenterVertically){Checkbox(id in services,{checked->services=if(checked)services+id else services-id},enabled=!busy);Text(label)}
    }
    OutlinedTextField(reason,{reason=it},label={Text(if(fr)"Motif obligatoire" else tr("سبب التعديل (إجباري)"))},enabled=!busy,modifier=Modifier.fillMaxWidth())
    val n=target.toIntOrNull();val rate=pct.toDoubleOrNull();val mc=minCredit.toDoubleOrNull();val mu=minUse.toDoubleOrNull();val limit=cap.toDoubleOrNull();val validDays=days.toIntOrNull()
    val valid=n!=null&&n in 1..1000&&rate!=null&&rate.isFinite()&&rate>0&&rate<=100&&mc!=null&&mc.isFinite()&&mc>=0&&mu!=null&&mu.isFinite()&&mu>=0&&(cap.isBlank()||(limit!=null&&limit.isFinite()&&limit>0))&&(days.isBlank()||(validDays!=null&&validDays>0))&&services.isNotEmpty()&&reason.isNotBlank()
    Button(enabled=valid&&!busy,onClick={
        busy=true;error=false;saved=false
        scope.launch{
            try {
                Supa.client.postgrest.rpc("dtf_rewards_admin_settings",buildJsonObject{
                    put("p_target",n!!);put("p_pct",rate!!);put("p_min_credit",mc!!);put("p_min_use",mu!!)
                    put("p_cap",limit?.let{JsonPrimitive(it)}?:JsonNull);put("p_days",validDays?.let{JsonPrimitive(it)}?:JsonNull)
                    put("p_services",JsonArray(services.sorted().map{JsonPrimitive(it)}));put("p_reason",reason.trim())
                })
                reason="";saved=true;reload++;onSaved()
            }catch(e:CancellationException){throw e}catch(_:Exception){error=true}finally{busy=false}
        }
    },modifier=Modifier.fillMaxWidth()){Text(if(fr)"Enregistrer une nouvelle version" else tr("حفظ إصدار جديد"))}
    if(saved)Text(if(fr)"Paramètres enregistrés." else tr("تم حفظ الإعدادات."),color=Lux.Gold)
}

@Composable
internal fun RewardEmailPreference(fr:Boolean){
    var pref by remember { mutableStateOf<JsonObject?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf(false) }
    var reload by remember { mutableIntStateOf(0) }
    val scope=rememberCoroutineScope()
    LaunchedEffect(reload){
        busy=true;error=false
        try{pref=Supa.client.postgrest.rpc("dtf_rewards_email_preference",buildJsonObject{}).decodeAs<JsonObject>()}
        catch(e:CancellationException){throw e}catch(_:Exception){error=true}finally{busy=false}
    }
    val available=pref?.get("available")?.jsonPrimitive?.booleanOrNull==true
    val opted=pref?.get("opted_in")?.jsonPrimitive?.booleanOrNull==true
    val ready=pref?.get("ready")?.jsonPrimitive?.booleanOrNull==true
    Card(Modifier.fillMaxWidth()){
        Column(Modifier.padding(14.dp),verticalArrangement=Arrangement.spacedBy(6.dp)){
            Row(verticalAlignment=Alignment.CenterVertically){
                Column(Modifier.weight(1f)){
                    Text(if(fr)"Alertes par e-mail" else tr("إشعارات البريد الإلكتروني"),style=MaterialTheme.typography.titleMedium)
                    Text(if(fr)"Uniquement pour une nouvelle récompense." else tr("رسالة فقط عند حصولك على مكافأة جديدة."),color=Lux.Muted,style=MaterialTheme.typography.bodySmall)
                }
                if(pref!=null&&available) Switch(checked=opted,enabled=!busy,onCheckedChange={enabled->
                    if(!busy){
                        busy=true;error=false
                        scope.launch{
                            try{pref=Supa.client.postgrest.rpc("dtf_rewards_email_set",buildJsonObject{put("p_enabled",enabled)}).decodeAs<JsonObject>()}
                            catch(e:CancellationException){throw e}catch(_:Exception){error=true}finally{busy=false}
                        }
                    }
                })
            }
            if(pref!=null)Text(when{
                !available->if(fr)"Une adresse vérifiée est nécessaire." else tr("يلزم بريد إلكتروني مؤكّد.")
                !ready->if(fr)"Service e-mail pas encore en service." else tr("خدمة البريد غير مفعّلة بعد.")
                opted->if(fr)"Alertes activées." else tr("الإشعارات مفعّلة.")
                else->if(fr)"Alertes désactivées." else tr("الإشعارات متوقفة.")
            },color=Lux.Muted,style=MaterialTheme.typography.bodySmall)
            if(error){Text(if(fr)"Impossible d’enregistrer ou charger la préférence." else tr("تعذّر تحميل أو حفظ التفضيل."),color=MaterialTheme.colorScheme.error);TextButton(onClick={reload++},enabled=!busy){Text(if(fr)"Réessayer" else tr("إعادة المحاولة"))}}
        }
    }
}
