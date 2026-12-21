package com.mydtf.pro

// « مراقبة الضغط » — application administrateur uniquement (12/12/2026).
// Lit dtf_load_monitor() (statistiques Postgres, réservé au rôle admin) toutes les 30 s tant que l'écran est ouvert.
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.components.SectionTitle
import com.mydtf.client.ui.theme.Lux
import com.mydtf.core.ltr
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

private const val SUPABASE_USAGE = "https://supabase.com/dashboard/project/rgvstogngayhbyvijrbd/settings/infrastructure"
// Seuils (requêtes des applications par minute) : vert < 150, orange < 400, rouge au-delà.
private const val API_WARN = 150.0
private const val API_ALERT = 400.0

private fun JsonObject.num(k: String): Double? = this[k]?.jsonPrimitive?.doubleOrNull
private fun JsonObject.txt(k: String): String? = this[k]?.jsonPrimitive?.contentOrNull
private val hm: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm").withZone(ZoneId.of("Africa/Algiers"))
private fun Double.i() = ltr(Math.round(this).toString())

@Composable
fun LoadMonitorScreen(vm: ProViewModel) {
    var data by remember { mutableStateOf(vm.cachedLoadMonitor) }
    var error by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    var now by remember { mutableStateOf(Instant.now()) }
    var usedReload by remember { mutableIntStateOf(0) }
    LaunchedEffect(reload, vm.authReady, vm.foreground) {
        while (isActive && vm.authReady && vm.foreground) {
            try { data = vm.readLoadMonitor(force=reload!=usedReload);usedReload=reload;error = null }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { error = com.mydtf.client.data.friendlyError(e) }
            now=data?.txt("at")?.let{runCatching{Instant.parse(it)}.getOrNull()}?:now
            delay(if(error!=null)30_000L else com.mydtf.core.adminMonitorInterval(data?.num("api_pm")))
        }
    }
    val ctx = LocalContext.current
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp, 4.dp, 16.dp, 30.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        val d = data
        error?.let { Text(it, color = Lux.Danger) }
        if (d == null) { Text(if (error == null) "جارٍ القراءة…" else "", color = Lux.Muted); return@Column }

        val api = d.num("api_pm"); val reports = d.num("reports_pm"); val cronFail = d.num("cron_fail_1h") ?: 0.0
        val level = when { api == null -> 0; api >= API_ALERT -> 2; api >= API_WARN -> 1; else -> 0 }
        val color = when (level) { 2 -> Lux.Danger; 1 -> Color(0xFFFBBF24); else -> Lux.Success }
        LuxCard(Modifier.fillMaxWidth(), highlight = level == 2) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(12.dp).clip(CircleShape).background(color))
                Spacer(Modifier.size(8.dp))
                Text(when (level) { 2 -> "ضغط مرتفع"; 1 -> "ضغط متوسط"; else -> "الضغط عادي" }, style = MaterialTheme.typography.titleLarge, color = color)
            }
            Spacer(Modifier.height(10.dp))
            Text((api?.i() ?: "—") + " طلب/دقيقة", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
            Text("طلبات التطبيقات والحواسيب منذ آخر ${d.num("since_min")?.let { ltr("%.0f".format(it)) } ?: "—"} د", color = Lux.Muted)
            Spacer(Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                Mini("قراءات الآلات/د", reports?.let { ltr("%.1f".format(it)) } ?: "—")
                Mini("عمل داخلي/د", d.num("internal_pm")?.i() ?: "—")
                Mini("الاتصالات", "${d.num("conns")?.i() ?: "—"} (${d.num("active")?.i() ?: "—"} نشطة)")
            }
            Spacer(Modifier.height(6.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                Mini("المهام الفاشلة/ساعة", cronFail.i(), if (cronFail > 0) Lux.Danger else null)
                Mini("حجم القاعدة", "${d.num("db_mb")?.i() ?: "—"} MB")
                Mini("آخر تشغيل للخادم", d.txt("started_at")?.let { runCatching { hm.format(Instant.parse(it)) }.getOrNull() } ?: "—")
            }
            Text("آخر تحديث: " + hm.format(now) + " · يتجدد كل ${com.mydtf.core.adminMonitorInterval(api)/1000} ثانية", color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
        }

        SectionTitle("آخر 24 ساعة (طلب/دقيقة)")
        val series = (d["series"] as? JsonArray)?.mapNotNull { it as? JsonObject }.orEmpty()
        LuxCard(Modifier.fillMaxWidth()) {
            if (series.size < 2) Text("يبدأ الرسم بعد بضع دقائق (عيّنة كل 5 دقائق).", color = Lux.Muted)
            else {
                val pts = series.map { (it.num("api_pm") ?: 0.0) }
                val max = maxOf(pts.maxOrNull() ?: 0.0, API_WARN) * 1.1
                val warnColor = Color(0x66FBBF24); val line = Lux.Gold
                Canvas(Modifier.fillMaxWidth().height(160.dp)) {
                    val y = { v: Double -> (size.height - (v / max * size.height)).toFloat() }
                    drawLine(warnColor, Offset(0f, y(API_WARN)), Offset(size.width, y(API_WARN)), 2f)
                    if (API_ALERT < max) drawLine(Color(0x66F87171), Offset(0f, y(API_ALERT)), Offset(size.width, y(API_ALERT)), 2f)
                    val path = Path()
                    pts.forEachIndexed { i, v ->
                        // RTL : le plus récent à gauche
                        val x = size.width - i * size.width / (pts.size - 1)
                        if (i == 0) path.moveTo(x, y(v)) else path.lineTo(x, y(v))
                    }
                    drawPath(path, line, style = Stroke(width = 4f))
                }
                Row(Modifier.fillMaxWidth()) {
                    Text(series.first().txt("at")?.let { runCatching { hm.format(Instant.parse(it)) }.getOrNull() } ?: "", color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
                    Spacer(Modifier.weight(1f))
                    Text("الأعلى: ${(pts.maxOrNull() ?: 0.0).i()}", color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
                    Spacer(Modifier.weight(1f))
                    Text(series.last().txt("at")?.let { runCatching { hm.format(Instant.parse(it)) }.getOrNull() } ?: "", color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
                }
            }
        }

        SectionTitle("الآلات")
        val machines = (d["machines"] as? JsonArray)?.mapNotNull { it as? JsonObject }.orEmpty()
        machines.forEach { m ->
            val read = m.txt("read_at")?.let { runCatching { Instant.parse(it) }.getOrNull() }
            val age = read?.let { Duration.between(it, now).seconds } ?: Long.MAX_VALUE
            val printing = m.txt("activity") == "printing"
            val events = m["events"]?.jsonPrimitive?.booleanOrNull == true
            // En impression : au moins toutes les 90 s (mode événements). À l'arrêt : un relevé toutes les 10 min (bail 12 min).
            val stale = (printing && age > 150) || age > 780
            LuxCard(Modifier.fillMaxWidth(), highlight = stale && printing) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(10.dp).clip(CircleShape).background(if (stale) Lux.Danger else if (printing) Lux.Success else Lux.Muted))
                    Spacer(Modifier.size(8.dp))
                    Text(m.txt("name") ?: "—", fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                    Text(if (events) "وضع الأحداث ✓" else "إرسال عادي", color = if (events) Lux.Success else Lux.Muted, style = MaterialTheme.typography.labelSmall)
                }
                Text(when (m.txt("activity")) { "printing" -> "تطبع" + (m.txt("job")?.let { " · $it" } ?: ""); "idle" -> "متوقفة"; "paused" -> "موقوفة مؤقتاً"; else -> "غير متصلة / غير معروفة" }, color = Lux.Muted)
                Text("آخر قراءة: " + (read?.let { hm.format(it) + " (منذ " + ltr(if (age < 120) "${age} ث" else "${age / 60} د") + ")" } ?: "لا توجد"),
                    color = if (stale) Lux.Danger else Lux.Muted, style = MaterialTheme.typography.labelSmall)
            }
        }

        LuxCard(Modifier.fillMaxWidth()) {
            Text("الذاكرة وسرعة القرص والإرسال الشهري (Egress)", fontWeight = FontWeight.Bold)
            Text("هذه الأرقام تعرضها Supabase فقط في لوحتها.", color = Lux.Muted)
            TextButton(onClick = { runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(SUPABASE_USAGE))) } }) { Text("فتح لوحة Supabase") }
        }
        TextButton(onClick = { reload++ }) { Text("تحديث الآن") }
    }
}

@Composable
private fun Mini(label: String, value: String, color: Color? = null) {
    Column {
        Text(label, color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
        Text(value, fontWeight = FontWeight.Bold, color = color ?: Lux.Ivory)
    }
}
