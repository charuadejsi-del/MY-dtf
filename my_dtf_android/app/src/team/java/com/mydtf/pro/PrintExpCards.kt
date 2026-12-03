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
internal data class PxBinding(val id: String, @SerialName("printexp_id") val key: String? = null, @SerialName("assigned_operator_id") val operator: String? = null)

internal data class PxBoard(
    val bindings: List<PxBinding> = emptyList(),
    val live: List<PxLive> = emptyList(),
    val fetchedAt: Instant? = null,
    val error: Boolean = false,
) {
    fun card(machine: Machine, now: Instant): PxCard {
        val key = bindings.firstOrNull { it.id == machine.id }?.key
        val reading = live.firstOrNull { it.machineId == machine.id && it.key == key }
        val recent = !error && (fetchedAt?.let { Duration.between(it, now).seconds in -5L..25L } == true)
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
        return PxCard(state, key, reading)
    }
}

internal data class PxCard(val state: String, val key: String?, val reading: PxLive?) {
    val linked get() = key != null
    val printing get() = state == "printing"
    val activeJob get() = state == "printing" || state == "paused"
    val confirmed get() = state in listOf("printing", "paused", "idle", "error", "disconnected")
    val label get() = when (state) {
        "printing" -> "تطبع الآن"
        "paused" -> "متوقفة مؤقتاً"
        "idle" -> "متصلة — لا تطبع"
        "error" -> "خطأ في الآلة"
        "disconnected" -> "غير متصلة"
        "stale" -> if (reading == null) "بانتظار أول قراءة" else "القراءة غير حديثة"
        "unlinked" -> "غير مربوطة بـ PrintExp"
        "loading" -> "جارٍ التحقق من الربط"
        "unavailable" -> "تعذّر تحديث الاتصال"
        else -> "حالة الاتصال غير مؤكدة"
    }
    val color get() = when(state) {
        "printing", "idle" -> Lux.Success
        "error", "disconnected" -> Lux.Danger
        "paused", "stale", "unknown", "unavailable" -> if (Lux.isAdminLight) Color(0xFF946000) else Color(0xFFFBBF24)
        else -> Lux.Muted
    }
}

internal suspend fun loadPxBoard(): PxBoard = coroutineScope {
    val sb = Supa.client
    val bindings = async { sb.from("dtf_machines").select().decodeList<PxBinding>() }
    val live = async { sb.from("dtf_machine_live").select().decodeList<PxLive>() }
    PxBoard(bindings.await(), live.await(), Instant.now())
}

internal fun pxRemaining(planned:Double?,printed:Double?):Double? = if(planned!=null&&printed!=null&&planned.isFinite()&&printed.isFinite()&&planned>0&&printed>=0&&printed<=planned) planned-printed else null

private fun pxCardMeters(n: Double?): String = n?.takeIf { it.isFinite() && it >= 0.0 }?.let { String.format(Locale.US, "%.2f م", it) } ?: "—"

@Composable
internal fun PxCardPanel(px: PxCard) {
    val shape = RoundedCornerShape(14.dp)
    Column(Modifier.fillMaxWidth().background(Lux.Night2, shape).border(1.dp, px.color.copy(alpha = .35f), shape).padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text("PrintExp", fontWeight = FontWeight.Bold, color = Lux.GoldLight, modifier = Modifier.weight(1f))
            StatusDot(px.color, pulse = px.printing, size = 7)
            Text(px.label, modifier = Modifier.weight(1.5f), color = px.color, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
        }
        if (px.activeJob) {
            val r = px.reading
            Text(r?.job ?: "اسم الملف غير متاح", fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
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
        }
        if (px.state == "unavailable") Text("تعذّر الوصول إلى Supabase؛ لا يمكن تأكيد حالة الآلة.", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
        if (px.state == "unknown") Text("وصلت قراءة، لكن PrintExp لم يؤكد الاتصال بالطابعة.", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
        if (px.state == "disconnected") Text("تحقق من اتصال الطابعة ببرنامج PrintExp.", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
        if (px.reading != null) Text("آخر قراءة: " + (parseTs(px.reading.readAt)?.atZoneSameInstant(java.time.ZoneId.of("Africa/Algiers"))?.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM HH:mm:ss")) ?: "—"), color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
        if (px.state == "unlinked") Text("اربط الآلة من إعدادات PrintExp على الحاسوب.", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
        if (px.state == "stale") Text("تحقق من تشغيل PrintExp وMy DTF واتصال الحاسوب بالإنترنت.", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
    }
}
