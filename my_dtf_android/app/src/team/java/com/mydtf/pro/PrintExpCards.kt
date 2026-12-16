package com.mydtf.pro

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.mydtf.client.data.Supa
import com.mydtf.client.ui.theme.Lux
import io.github.jan.supabase.postgrest.from
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import java.time.Instant
import java.time.Duration
import java.util.Locale

@Serializable
internal data class PxBinding(val id: String, @SerialName("printexp_id") val key: String? = null, @SerialName("assigned_operator_id") val operator: String? = null, val name:String="", @SerialName("service_id") val serviceId:String?=null,val services:List<String> = emptyList())

@Serializable internal data class ActivePrintClient(@SerialName("machine_id") val machineId:String,@SerialName("printer_key") val printerKey:String,@SerialName("job_name") val jobName:String,@SerialName("order_code") val orderCode:Long,@SerialName("client_name") val clientName:String,@SerialName("read_at") val readAt:String)

internal data class PxBoard(
    val bindings: List<PxBinding> = emptyList(),
    val live: List<PxLive> = emptyList(),
    val fetchedAt: Instant? = null,
    val error: Boolean = false,
    val clients: List<ActivePrintClient> = emptyList(),
) {
    fun card(machine: Machine, now: Instant): PxCard {
        val key = bindings.firstOrNull { it.id == machine.id }?.key
        val reading = live.firstOrNull { it.machineId == machine.id && it.key == key }
        val recent = !error && (fetchedAt?.let { Duration.between(it, now).seconds in -5L..75L } == true)
        if (error) return PxCard("unavailable", key, reading)
        if (fetchedAt == null || (key == null && !recent))
            return PxCard(if (error) "unavailable" else "loading", key, null)
        if (key == null) return PxCard("unlinked", null, null)
        if (!recent || reading == null || !pxFresh(reading, now)) return PxCard("stale", key, reading)
        val state = when {
            reading.connection == "disconnected" -> "disconnected"
            reading.connection != "connected" -> "unknown"
            reading.activity in listOf("printing", "paused", "idle", "error") -> reading.activity
            else -> "unknown"
        }
        val client=clients.firstOrNull{it.machineId==machine.id&&it.printerKey==key&&it.jobName==reading.job&&runCatching{ kotlin.math.abs(Duration.between(parseTs(it.readAt),parseTs(reading.readAt)).seconds)<=15 }.getOrDefault(false)}
        return PxCard(state, key, pxEstimate(reading, now), client)
    }
}

internal data class PxCard(val state: String, val key: String?, val reading: PxLive?, val client:ActivePrintClient?=null) {
    val linked get() = key != null
    val printing get() = state == "printing"
    val activeJob get() = state == "printing" || state == "paused"
    val confirmed get() = state in listOf("printing", "paused", "idle", "error", "disconnected")
    val preparing get() = state == "printing" && reading?.diagnostic == "preparing"
    val label get() = when (state) {
        "printing" -> if (preparing) "في التحضير — لم تبدأ الطباعة بعد" else "تطبع الآن"
        "paused" -> if (reading?.diagnostic == "maintenance_cleaning") "تنظيف رؤوس الماكينة" else "متوقفة مؤقتاً"
        "idle" -> "متصلة — لا تطبع"
        "error" -> "خطأ في الآلة"
        "disconnected" -> "غير متصلة"
        "stale" -> if (reading == null) "بانتظار أول قراءة" else "القراءة غير حديثة"
        "unlinked" -> "غير مربوطة بـ PrintExp"
        "loading" -> "جارٍ التحقق من الربط"
        "unavailable" -> "تعذّر تحديث الاتصال"
        else -> "جارٍ التحقق من القراءة"
    }
    val color get() = when(state) {
        "printing" -> if (preparing) (if (Lux.isAdminLight) Color(0xFF946000) else Color(0xFFFBBF24)) else Lux.Success
        "idle" -> Lux.Success
        "error", "disconnected" -> Lux.Danger
        "paused", "stale", "unknown", "unavailable" -> if (Lux.isAdminLight) Color(0xFF946000) else Color(0xFFFBBF24)
        else -> Lux.Muted
    }
}

// Rythme de lecture des machines : impression 10 s, allumée sans impression 30 s, aucune machine en ligne 60 s.
internal fun PxBoard.pace(now: Instant = Instant.now(), fast: Long = 10_000L): Long {
    if (error || fetchedAt == null) return fast
    val fresh = live.filter { it.connection == "connected" && pxFresh(it, now) }
    return when {
        // mode « événements » : l'écran estime l'avancement, inutile de relire toutes les 10 s
        fresh.any { (it.activity == "printing" || it.activity == "paused") && it.leaseUntil == null } -> fast
        fresh.any { it.activity == "printing" || it.activity == "paused" } -> 30_000L
        fresh.isNotEmpty() -> 30_000L
        else -> 60_000L
    }
}
internal fun PxBoard.anyOnline(now: Instant = Instant.now()): Boolean = error || fetchedAt == null || live.any { it.connection == "connected" && pxFresh(it, now) }
internal fun PxBoard.jobRead(now:Instant):com.mydtf.core.AdminJobRead {
    val fresh=!error&&fetchedAt?.let{Duration.between(it,now).seconds in -5L..75L}==true
    val linked=bindings.filter{it.key!=null}
    val known=fresh&&linked.all{b->live.any{it.machineId==b.id&&it.key==b.key&&pxFresh(it,now)&&it.connection in listOf("connected","disconnected")&&it.activity in listOf("idle","printing","paused","error","offline")}}
    val active=live.any{it.activity in listOf("printing","paused")&&pxFresh(it,now)&&!it.job.isNullOrBlank()}
    return com.mydtf.core.adminJobRead(known,active)
}

internal suspend fun sharedAdminBindings():List<PxBinding> = AdminSharedReads.bindings{
    Supa.client.from("dtf_machines").select(io.github.jan.supabase.postgrest.query.Columns.list("id","printexp_id","assigned_operator_id","name","service_id","services")).decodeList<PxBinding>()
}
internal suspend fun sharedAdminLive():AdminSharedReads.LiveSnapshot = AdminSharedReads.live{
    Supa.client.from("dtf_machine_live").select().decodeList<PxLive>()
}
internal suspend fun loadPxBoard(includeClients: Boolean = true): PxBoard = coroutineScope {
    val sb = Supa.client
    if(AdminSharedReads.enabled()){
        val bindings=async { sharedAdminBindings() }
        val live=sharedAdminLive()
        val active=live.rows.any{it.activity in listOf("printing","paused")}
        val clients=if(includeClients&&active)try{
            AdminSharedReads.clients{ kotlinx.serialization.json.Json{ignoreUnknownKeys=true}.decodeFromJsonElement(kotlinx.serialization.builtins.ListSerializer(ActivePrintClient.serializer()),Pro.rpcJson("dtf_active_print_clients")) }
        }catch(e:kotlinx.coroutines.CancellationException){throw e}catch(_:Exception){emptyList<ActivePrintClient>()}else emptyList()
        return@coroutineScope PxBoard(bindings.await(),live.rows,live.at,clients=clients)
    }
    val bindings = async { sb.from("dtf_machines").select().decodeList<PxBinding>() }
    val live = async { sb.from("dtf_machine_live").select().decodeList<PxLive>() }
    val clients = if (includeClients) async {
        try {
            kotlinx.serialization.json.Json { ignoreUnknownKeys = true }.decodeFromJsonElement(
                kotlinx.serialization.builtins.ListSerializer(ActivePrintClient.serializer()),
                Pro.rpcJson("dtf_active_print_clients")
            )
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (_: Exception) {
            emptyList<ActivePrintClient>()
        }
    } else null
    PxBoard(bindings.await(), live.await(), Instant.now(), clients = clients?.await().orEmpty())
}

internal fun pxRemaining(planned:Double?,printed:Double?):Double? = if(planned!=null&&printed!=null&&planned.isFinite()&&printed.isFinite()&&planned>0&&printed>=0&&printed<=planned) planned-printed else null

internal fun pxDiagnostic(code:String?):String? = when(code){
    "maintenance_cleaning" -> "تنظيف رؤوس الماكينة — محفوظة الأمتار والطبعة الحالية."
    "maintenance_pause" -> "توقف مؤقت — استئناف نفس الطبعة دون إعادة احتساب."
    "preparing" -> "الطبعة مُطلقة: الآلة تسخّن أو تنظّف أو تستقبل البيانات؛ النسبة والأمتار تبدأ عند أول تمريرة."
    "finish_pending" -> "توقف غير مؤكد — يُحفظ سجل الطبعة حتى التحقق من النهاية."
    "status_missing" -> "خانة حالة الجهاز غير متاحة؛ تحقق من نافذة PrintExp."
    "controls_missing" -> "خانات التحكم ناقصة؛ لا يمكن تأكيد حالة الطباعة."
    "window_fields_missing", "reader_unavailable" -> "قارئ Windows لم يحصل على خانات الطباعة."
    "device_disconnected" -> "أبلغ PrintExp عن انقطاع اتصال الجهاز."
    "viewing_other_job" -> "الطابع يتصفح ملفاً آخر في PrintExp — آخر قراءة صحيحة."
    "meters_ambiguous" -> "الطول والتقدم أو عدد النسخ غير متسق؛ لا يعتمد المتبقي."
    "name_missing" -> "لم يتأكد اسم الملف."
    "counter_not_moving" -> "لم يتغير عداد الأمتار خلال دقيقة؛ تحقق من الطباعة."
    else -> null
}
internal fun pxEstimatedSeconds(r:PxLive?):Long? {
    if(r==null||r.liveQuality!="consistent"||r.diagnostic=="counter_not_moving")return null
    val speed=r.speedMH?.takeIf{it.isFinite()&&it>0&&it<=500}?:return null
    val left=pxRemaining(r.planned,r.printed)?:return null
    return (left/speed*3600).takeIf{it.isFinite()&&it in 0.0..604800.0}?.toLong()
}
private fun pxTimeLabel(s:Long):String=String.format(Locale.US,"%02d:%02d:%02d",s/3600,(s/60)%60,s%60)
private fun pxCardMeters(n: Double?): String = n?.takeIf { it.isFinite() && it >= 0.0 }?.let { String.format(Locale.US, "%.2f م", it) } ?: "—"

@Composable
internal fun PxCardPanel(px: PxCard) {
    val shape = RoundedCornerShape(14.dp)
    Column(Modifier.fillMaxWidth().background(Lux.Night2, shape).border(1.dp, px.color.copy(alpha = .35f), shape).padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(if (px.reading?.source == "printermanager") "PrinterManager" else "PrintExp", fontWeight = FontWeight.Bold, color = Lux.GoldLight, modifier = Modifier.weight(1f))
            StatusDot(px.color, pulse = px.printing, size = 7)
            Text(px.label, modifier = Modifier.weight(1.5f), color = px.color, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
        }
        if (px.activeJob) {
            val r = px.reading
            Text("الملف الجاري",color=Lux.Muted,style=MaterialTheme.typography.labelSmall)
            Text(r?.job ?: "اسم الملف غير متاح", fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
            px.client?.let{Text("اسم الزبون: "+it.clientName,fontWeight=FontWeight.Bold,color=Lux.GoldLight);Text("MD"+it.orderCode,color=Lux.Muted)}
            val progress = r?.progress?.takeIf { it.isFinite() && it in 0.0..100.0 }
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                Box(Modifier.size(88.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(progress = { (progress ?: 0.0).toFloat() / 100f }, modifier = Modifier.size(88.dp), color = Lux.Gold, trackColor = Lux.Surface2, strokeWidth = 7.dp)
                    Text(progress?.let { String.format(Locale.US, "%.0f%%", it) } ?: "—", color = Lux.GoldLight, fontWeight = FontWeight.Bold)
                }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    Text("المطبوع", color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
                    Text(pxCardMeters(r?.printed), style = MaterialTheme.typography.titleMedium)
                    Text("المطلوب: " + pxCardMeters(r?.planned), color = Lux.Muted)
                    val remaining = if(r?.liveQuality != "ambiguous") pxRemaining(r?.planned,r?.printed) else null
                    Text("المتبقي: " + pxCardMeters(remaining), color = Lux.GoldLight, fontWeight = FontWeight.Bold)
                    if (remaining == null) Text("القراءات غير كافية لحساب المتبقي", color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
                    if(r?.liveQuality=="unknown") Text("قراءة قديمة الصيغة؛ المتبقي تقديري",color=Lux.Muted,style=MaterialTheme.typography.labelSmall)
                    if(r?.liveQuality=="ambiguous") Text("القراءة غير متسقة أو متعددة النسخ",color=Lux.Danger,style=MaterialTheme.typography.labelSmall)
                }
            }
            if(px.printing&&r?.liveQuality=="consistent"){
                val rate=r.speedMH?.takeIf{it.isFinite()&&it>0&&it<=500}
                Text("السرعة المقدّرة: "+(rate?.let{String.format(Locale.US,"%.2f م/ساعة",it)}?:"—"),color=Lux.GoldLight)
                val native=r.remainingSeconds?.takeIf{it>=0&&r.diagnostic!="counter_not_moving"}?.toLong()
                val estimated=pxEstimatedSeconds(r)
                Text(if(native!=null)(if(r.source=="printermanager")"الوقت المتبقي: " else "وقت PrintExp: ")+pxTimeLabel(native) else if(estimated!=null)"وقت متبقٍ تقديري: "+pxTimeLabel(estimated) else "الوقت المتبقي: غير متاح",color=Lux.Muted)
            }
            if(r?.copiesDone!=null&&r.copiesTotal!=null)Text("النسخ: ${r.copiesDone} / ${r.copiesTotal}",color=Lux.Muted)
        }
        val saved=px.reading
        if((!px.activeJob||saved?.job.isNullOrBlank())&&!saved?.lastJob.isNullOrBlank()){
            Text("آخر ملف معروف · قراءة محفوظة",color=Lux.Muted,style=MaterialTheme.typography.labelSmall)
            Text(saved?.lastJob.orEmpty(),fontWeight=FontWeight.Bold,maxLines=2,overflow=TextOverflow.Ellipsis)
            val p=saved?.lastProgress?.takeIf{it.isFinite()&&it in 0.0..100.0}
            Text("التقدم المسجل: "+(p?.let{String.format(Locale.US,"%.1f%%",it)}?:"—")+" · "+pxCardMeters(saved?.lastPrinted)+" / "+pxCardMeters(saved?.lastPlanned),color=Lux.Muted)
            val lastAt=parseTs(saved?.lastReadAt)?.atZoneSameInstant(java.time.ZoneId.of("Africa/Algiers"))?.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM HH:mm:ss"))?:"—"
            Text("وقت القراءة: "+lastAt+" — لا تعني أن الطباعة مستمرة.",color=Lux.Muted,style=MaterialTheme.typography.labelSmall)
        }
        pxDiagnostic(px.reading?.diagnostic)?.let{Text(it,color=Lux.Muted,style=MaterialTheme.typography.bodySmall)}
        if (px.state == "unavailable") Text("تعذّر الوصول إلى Supabase؛ لا يمكن تأكيد حالة الآلة.", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
        if (px.state == "unknown") Text("وصلت قراءة، لكن PrintExp لم يؤكد الاتصال بالطابعة.", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
        if (px.state == "disconnected") Text("تحقق من اتصال الطابعة ببرنامج PrintExp.", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
        if (px.reading != null) Text("آخر قراءة: " + (parseTs(px.reading.readAt)?.atZoneSameInstant(java.time.ZoneId.of("Africa/Algiers"))?.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM HH:mm:ss")) ?: "—"), color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
        if (px.state == "unlinked") Text("اربط الآلة من إعدادات PrintExp على الحاسوب.", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
        if (px.state == "stale") Text("تحقق من تشغيل PrintExp وdebieb Graphic واتصال الحاسوب بالإنترنت.", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
    }
}
