package com.mydtf.pro

import com.mydtf.client.ui.components.LiquidAlertDialog
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.mydtf.client.data.Supa
import com.mydtf.client.data.friendlyError
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.components.LuxField
import com.mydtf.client.ui.theme.Lux
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Order as SortOrder
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

// PrintExp is collected on Windows only. Android consumes the existing read-only
// telemetry and uses the existing server-side, row-locked confirmation RPC.
@Serializable
internal data class PxLive(
    @SerialName("printer_key") val key: String,
    @SerialName("machine_id") val machineId: String? = null,
    @SerialName("printer_name") val name: String? = null,
    val connection: String = "unknown",
    val activity: String = "unknown",
    @SerialName("job_name") val job: String? = null,
    val progress: Double? = null,
    @SerialName("printed_m") val printed: Double? = null,
    @SerialName("planned_m") val planned: Double? = null,
    @SerialName("remaining_seconds") val remainingSeconds: Int? = null,
    @SerialName("copies_done") val copiesDone: Int? = null,
    @SerialName("copies_total") val copiesTotal: Int? = null,
    @SerialName("live_quality") val liveQuality: String = "unknown",
    @SerialName("live_run_key") val liveRunKey: String? = null,
    @SerialName("reader_diagnostic") val diagnostic: String? = null,
    @SerialName("speed_m_h") val speedMH: Double? = null,
    @SerialName("lease_until") val leaseUntil: String? = null,   // mode « événements » : relevé valable jusqu'à cette heure
    val source: String? = null,
    @SerialName("last_job_name") val lastJob: String? = null,
    @SerialName("last_job_progress") val lastProgress: Double? = null,
    @SerialName("last_job_printed_m") val lastPrinted: Double? = null,
    @SerialName("last_job_planned_m") val lastPlanned: Double? = null,
    @SerialName("last_job_read_at") val lastReadAt: String? = null,
    @SerialName("last_job_quality") val lastQuality: String? = null,
    @SerialName("read_at") val readAt: String,
    @SerialName("updated_at") val updatedAt: String,
)

@Serializable
internal data class PxRun(
    val id: String,
    @SerialName("printer_key") val key: String,
    @SerialName("machine_id") val machineId: String? = null,
    @SerialName("job_name") val job: String? = null,
    @SerialName("planned_m") val planned: Double? = null,
    @SerialName("reported_m") val reported: Double? = null,
    val outcome: String = "unknown",
    @SerialName("started_at") val startedAt: String? = null,
    @SerialName("ended_at") val endedAt: String,
    @SerialName("needs_review") val review: Boolean = false,
    @SerialName("review_note") val note: String? = null,
    @SerialName("counted_in_stock") val counted: Boolean = false,
    @SerialName("deducted_m") val deducted: Double? = null,
)

internal data class PxHistory(val runs:List<PxRun>,val pending:List<PxRun>,val month:List<PxRun>,val monthStart:LocalDate,val at:Instant)
private data class PxSnapshot(val live: List<PxLive>, val runs: List<PxRun>, val pending: List<PxRun>, val month: List<PxRun>, val machines: List<Machine>, val monthStart: LocalDate,val liveAt:Instant,val historyAt:Instant)
private val pxZone = ZoneId.of("Africa/Algiers")
private const val PX_MONTH_LIMIT = 1000
private const val PX_HISTORY_LIMIT = 100
private const val PX_POLL_MS = 30000L
private const val PX_STALE_SECONDS = 45L
// Lecteur qui signale une machine éteinte : battement toutes les 120 s, fraîcheur tolérée 180 s.
private const val PX_STALE_OFFLINE_SECONDS = 180L
private val pxAmber get() = if (Lux.isAdminLight) Color(0xFF946000) else Color(0xFFFBBF24)

private object PxRepo {
    private val sb get() = Supa.client
    suspend fun snapshot(): PxSnapshot = coroutineScope {
        if(com.mydtf.client.BuildConfig.ADMIN)check(Pro.awaitSession()){"Session unavailable"}
        val monthStart = LocalDate.now(pxZone).withDayOfMonth(1)
        val from = monthStart.atStartOfDay(pxZone).toInstant().toString()
        val live = async { if(AdminSharedReads.enabled())sharedAdminLive() else AdminSharedReads.LiveSnapshot(sb.from("dtf_machine_live").select { order("printer_key", SortOrder.ASCENDING) }.decodeList<PxLive>(),Instant.now()) }
        val history = async { AdminSharedReads.printHistory(monthStart){coroutineScope {
            val runs = async { sb.from("dtf_print_runs").select { order("ended_at", SortOrder.DESCENDING); limit(PX_HISTORY_LIMIT.toLong()) }.decodeList<PxRun>() }
            val pending = async { sb.from("dtf_print_runs").select { filter { eq("needs_review", true); eq("counted_in_stock", false) }; order("ended_at", SortOrder.DESCENDING); limit(PX_HISTORY_LIMIT.toLong()) }.decodeList<PxRun>() }
            val month = async { sb.from("dtf_print_runs").select { filter { gte("ended_at", from) }; order("ended_at", SortOrder.DESCENDING); limit(PX_MONTH_LIMIT.toLong()) }.decodeList<PxRun>() }
            PxHistory(runs.await(),pending.await(),month.await(),monthStart,Instant.now())
        }} }
        val machines = async { Pro.board() }
        val reading=live.await()
        val h=history.await()
        PxSnapshot(reading.rows.sortedBy{it.key}, h.runs,h.pending,h.month, machines.await(), monthStart,reading.at,h.at)
    }
    suspend fun confirm(id: String, meters: Double, completed: Boolean) {
        require(meters.isFinite() && meters > 0.0 && meters <= 500.0)
        sb.postgrest.rpc("dtf_confirm_print_run", buildJsonObject {
            put("p_run", id); put("p_meters", meters); put("p_completed", completed)
        })
        AdminSharedReads.invalidateHistory();AdminSharedReads.invalidateBoard()
    }
}

// Mode « événements » : entre deux relevés, l'avancement est estimé avec la vitesse du lecteur (jamais au-delà du bail).
internal fun pxEstimate(live: PxLive, now: Instant): PxLive {
    val lease = live.leaseUntil?.let { parseTs(it)?.toInstant() } ?: return live
    val speed = live.speedMH ?: return live
    val printed = live.printed ?: return live
    if (live.activity != "printing" || speed <= 0.0) return live
    val read = parseTs(live.readAt)?.toInstant() ?: return live
    val until = if (now.isBefore(lease)) now else lease
    val dt = Duration.between(read, until).toMillis() / 1000.0
    if (dt <= 0.0) return live
    val planned = live.planned
    var p = printed + speed * dt / 3600.0
    if (planned != null && planned > 0) p = minOf(p, planned)
    val progress = if (planned != null && planned > 0) minOf(100.0, p / planned * 100.0) else live.progress
    return live.copy(printed = p, progress = progress, remainingSeconds = live.remainingSeconds?.let { maxOf(0, it - dt.toInt()) })
}

internal fun pxFresh(live: PxLive, now: Instant): Boolean {
    val read = parseTs(live.readAt)?.toInstant() ?: return false
    val updated = parseTs(live.updatedAt)?.toInstant() ?: return false
    val lease = live.leaseUntil?.let { parseTs(it)?.toInstant() }
    if (lease != null && !lease.isBefore(now) && Duration.between(read, now).seconds >= -15L) return true
    val limit = if (live.connection == "connected") PX_STALE_SECONDS else PX_STALE_OFFLINE_SECONDS
    return listOf(read, updated).all { Duration.between(it, now).seconds in -15L..limit }
}

private fun pxMeters(n: Double?): String = n?.takeIf { it.isFinite() && it >= 0 }?.let { String.format(Locale.US, "%.2f م", it) } ?: "—"
private fun pxDate(s: String): String = parseTs(s)?.atZoneSameInstant(pxZone)?.format(DateTimeFormatter.ofPattern("dd/MM HH:mm")) ?: "—"
private fun pxOutcome(s: String) = when (s) {
    "completed" -> "مكتملة"
    "cancelled" -> "ملغاة"
    "failed" -> "فاشلة"
    else -> "غير مؤكدة"
}

@Composable
fun PrintExpScreen(vm: ProViewModel) {
    if (vm.role != "admin") return
    var data by remember { mutableStateOf<PxSnapshot?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var actionMessage by remember { mutableStateOf<String?>(null) }
    var actionError by remember { mutableStateOf(false) }
    var reload by remember { mutableIntStateOf(0) }
    var loading by remember { mutableStateOf(true) }
    var now by remember { mutableStateOf(Instant.now()) }
    var lastSuccess by remember { mutableStateOf<Instant?>(null) }
    var review by remember { mutableStateOf<PxRun?>(null) }
    var submitting by remember { mutableStateOf(false) }
    var onlyReview by remember { mutableStateOf(false) }
    var selectedMachine by remember { mutableStateOf<String?>(null) }
    var period by remember { mutableStateOf("today") }
    val scope = rememberCoroutineScope()
    LaunchedEffect(reload, vm.authReady, vm.foreground,AdminSharedReads.historyTick) {
        while (isActive && vm.authReady && vm.foreground) {
            try {
                val next = PxRepo.snapshot()
                data=next
                lastSuccess=next.liveAt
                error = null
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) { error = friendlyError(e) }
            finally { loading = false }
            delay(PX_POLL_MS)
        }
    }
    LaunchedEffect(Unit) {
        while (isActive) { now = Instant.now(); delay(1000L) }
    }
    val current = data
    val recent = vm.authReady && vm.foreground && lastSuccess?.let { Duration.between(it, now).seconds in -5L..30L } == true
    val historyRecent=current?.historyAt?.let{Duration.between(it,now).seconds in -5L..90L}==true
    val canReview = vm.authReady && vm.foreground && error == null && recent && historyRecent && !submitting
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item {
            LuxCard(Modifier.fillMaxWidth()) {
                Text("المراقبة المباشرة", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                Text("القراءة من حاسوب الورشة عبر Supabase — لا يتحكم الهاتف في الآلة.", color = Lux.Muted)
                Text("تحديث القراءة كل 30 ثانية تقريباً، وسجل الطباعة عند تغيّره", style = MaterialTheme.typography.bodySmall, color = Lux.Muted)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(if (loading) "جارٍ التحميل..." else if (error != null || !recent) "البيانات غير حديثة" else "تم تحديث البيانات", color = if (error != null || !recent) pxAmber else Lux.Success, modifier = Modifier.weight(1f))
                    TextButton(onClick = { AdminSharedReads.invalidateMachineReads();AdminSharedReads.invalidateHistory();reload++ }, enabled = !submitting) { Text("تحديث الآن", color = Lux.GoldLight) }
                }
                error?.let { Text("تعذّر الاتصال: " + it, color = Lux.Danger) }
                actionMessage?.let { Text(it, color = if (actionError) Lux.Danger else Lux.Success) }
            }
        }
        if (current == null && !loading) item { Text("لا توجد بيانات متاحة بعد", color = Lux.Muted) }
        if (current != null) {
            if (current.live.isEmpty()) item {
                LuxCard(Modifier.fillMaxWidth()) { Text("لا توجد قراءات PrintExp. افتح PrintExp وdebieb Graphic على حاسوب الورشة.", color = pxAmber) }
            }
            items(current.live, key = { "live:" + it.key }) { live ->
                PxMachineCard(live, current.machines.firstOrNull { it.id == live.machineId }, now, recent && error == null)
            }
            item {
                LuxCard(Modifier.fillMaxWidth()) {
                    Text("PrintExp Intelligence", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    Text("تحليل سجل الطبعات الفعلي", color = Lux.Muted)
                    androidx.compose.foundation.layout.Row(Modifier.horizontalScroll(rememberScrollState())) {
                        listOf(null to "كل الآلات").plus(current.machines.map { it.id to it.name }).forEach { (id, name) ->
                            TextButton(onClick = { selectedMachine = id }) { Text(if (selectedMachine == id) "✓ $name" else name, color = if (selectedMachine == id) Lux.GoldLight else Lux.Muted) }
                        }
                    }
                    Row {
                        TextButton(onClick = { period = "today" }) { Text(if (period == "today") "✓ اليوم" else "اليوم") }
                        TextButton(onClick = { period = "month" }) { Text(if (period == "month") "✓ هذا الشهر" else "هذا الشهر") }
                    }
                }
            }
            item { PxStatistics(current, now, recent && error == null, selectedMachine, period) }
            item {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(if (onlyReview) "الطبعات للمراجعة" else "آخر الطبعات", style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
                    TextButton(onClick = { onlyReview = !onlyReview }) {
                        Text(if (onlyReview) "كل الطبعات" else "للمراجعة (${current.pending.size}${if (current.pending.size == PX_HISTORY_LIMIT) "+" else ""})", color = Lux.GoldLight)
                    }
                }
                Text(if (onlyReview) "حتى 100 طبعة تحتاج مراجعة" else "آخر 100 طبعة مسجّلة", style = MaterialTheme.typography.labelSmall, color = Lux.Muted)
            }
            val shown = (if (onlyReview) current.pending else current.runs).filter { selectedMachine == null || it.machineId == selectedMachine }
            if (shown.isEmpty()) item { Text("لا توجد طبعات في هذا السجل", color = Lux.Muted) }
            items(shown, key = { "run:" + it.id }) { run ->
                LuxCard(Modifier.fillMaxWidth()) {
                    Text(run.job ?: "ملف غير معروف", fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Text(pxOutcome(run.outcome) + " • " + pxDate(run.endedAt) + " • " + run.key, color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                    Text("المقروء: ${pxMeters(run.reported)}  /  المطلوب: ${pxMeters(run.planned)}")
                    pxRunSeconds(run)?.let { Text("المدة المسجّلة: " + pxDuration(it), color = Lux.Muted, style = MaterialTheme.typography.bodySmall) }
                    if (run.counted) Text("خُصم من المخزون: ${pxMeters(run.deducted)}", color = Lux.Success)
                    else if (run.review) {
                        Text("تحتاج مراجعة — لم تُخصم بعد", color = pxAmber)
                        run.note?.let { Text(it, color = Lux.Muted, style = MaterialTheme.typography.bodySmall) }
                        TextButton(onClick = { review = run }, enabled = canReview && run.machineId != null) { Text("مراجعة وتأكيد الأمتار", color = Lux.GoldLight) }
                    } else Text("غير مخصومة", color = Lux.Muted)
                }
            }
        }
    }
    review?.let { run ->
        val latest = current?.pending?.firstOrNull { it.id == run.id && it.machineId == run.machineId && it.outcome == run.outcome }
        PxReviewDialog(run, current?.machines?.firstOrNull { it.id == run.machineId }, submitting, canReview && latest != null,
            onClose = { if (!submitting) review = null },
            onConfirm = { meters, completed ->
                if (!submitting && canReview && latest != null) {
                    submitting = true
                    scope.launch {
                        try {
                            PxRepo.confirm(run.id, meters, completed)
                            actionMessage = "تم تأكيد الطبعة وخصم الأمتار"; actionError = false
                            review = null; reload++
                        } catch (e: CancellationException) { throw e }
                        catch (e: Exception) { actionMessage = friendlyError(e); actionError = true; review = null; reload++ }
                        finally { submitting = false }
                    }
                }
            })
    }
}

@Composable
private fun PxMachineCard(live: PxLive, machine: Machine?, now: Instant, networkFresh: Boolean) {
    val fresh = networkFresh && pxFresh(live, now)
    val online = fresh && live.connection == "connected"
    val status = when {
        !fresh -> "انقطعت القراءة / بيانات قديمة"
        live.connection == "disconnected" -> "الآلة غير متصلة"
        !online -> "الاتصال غير مؤكد"
        live.activity == "printing" -> "تطبع الآن"
        live.activity == "paused" -> "الطباعة متوقفة مؤقتاً"
        live.activity == "error" -> "خطأ في الآلة"
        live.activity == "idle" -> "جاهزة / لا تطبع"
        else -> "الحالة غير مؤكدة"
    }
    val color = when {
        !fresh || live.connection == "disconnected" || live.activity == "error" -> Lux.Danger
        online && live.activity in listOf("printing", "idle") -> Lux.Success
        else -> pxAmber
    }
    LuxCard(Modifier.fillMaxWidth()) {
        Text(machine?.name ?: live.name ?: live.key, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        val state=when { !fresh -> "stale"; live.connection=="disconnected" -> "disconnected"; !online -> "unknown"; live.activity in listOf("printing","paused","idle","error") -> live.activity; else -> "unknown" }
        PxCardPanel(PxCard(state,live.key,live))
        if(machine==null)Text("لم تُربط هذه الطابعة بآلة debieb Graphic",color=pxAmber)
        if (machine != null) {
            Text("الرولو المسجّل: " + (machine.rollCode?.toString() ?: "—"))
            Text("المتبقي في المخزون: " + pxMeters(machine.rollRemaining), color = if (networkFresh) Lux.GoldLight else Lux.Muted)
            Text("رصيد مسجّل، وليس قياساً لحظياً للفيلم أثناء الطباعة.", color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
            val remaining = machine.rollRemaining
            val length = machine.rollLength
            if (remaining != null && length != null && length > 0) Gauge((remaining / length).toFloat(), remaining <= (machine.alertM ?: 0.0))
        }
    }
}

private fun pxRunSeconds(run: PxRun): Long? {
    val start = run.startedAt?.let { parseTs(it)?.toInstant() } ?: return null
    val end = parseTs(run.endedAt)?.toInstant() ?: return null
    return Duration.between(start, end).seconds.takeIf { it > 0 }
}

private fun pxDuration(seconds: Long): String = if (seconds >= 3600) "${seconds / 3600} س ${seconds % 3600 / 60} د" else "${seconds / 60} د ${seconds % 60} ث"

@Composable
private fun PxStatistics(data: PxSnapshot, now: Instant, fresh: Boolean, machineId: String?, period: String) {
    val today = now.atZone(pxZone).toLocalDate()
    val validMonth = data.monthStart == today.withDayOfMonth(1)
    val rows = data.month.filter { r ->
        val day = parseTs(r.endedAt)?.atZoneSameInstant(pxZone)?.toLocalDate()
        day != null && !day.isAfter(today) && day >= data.monthStart &&
            (machineId == null || r.machineId == machineId) && (period != "today" || day == today)
    }
    val counted = rows.filter { it.counted && it.deducted?.let { m -> m.isFinite() && m >= 0.0 } == true }
    val finished = rows.filter { it.outcome == "completed" }
    val failed = rows.filter { it.outcome == "cancelled" || it.outcome == "failed" }
    val produced = counted.filter { it.outcome == "completed" }.sumOf { it.deducted ?: 0.0 }
    val waste = counted.filter { it.outcome in listOf("cancelled", "failed") }.sumOf { it.deducted ?: 0.0 }
    val timed = rows.mapNotNull { r -> if (r.outcome == "completed" && r.counted && !r.review && r.reported?.let { it.isFinite() && it > 0.0 } == true) pxRunSeconds(r)?.let { r.reported!! to it } else null }
    val elapsed = timed.sumOf { it.second }
    val rate = if (elapsed > 0) timed.sumOf { it.first } * 3600.0 / elapsed else null
    val classified = finished.size + failed.size
    LuxCard(Modifier.fillMaxWidth()) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(if (period == "today") "أداء اليوم" else "أداء هذا الشهر", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            if (!fresh || !validMonth) Text("الإحصائيات ليست حديثة", color = pxAmber)
            if (!validMonth) return@Column
            Text("إنتاج مخصوم: ${pxMeters(produced)}", color = Lux.Success)
            Text("هدر مخصوم: ${pxMeters(waste)}", color = Lux.Danger)
            Text("مكتملة: ${finished.size} · ملغاة أو فاشلة: ${failed.size}")
            Text("غير مؤكدة: ${rows.size - classified} · للمراجعة: ${rows.count { it.review && !it.counted }}", color = Lux.Muted)
            Text("نسبة نجاح الطبعات المسجّلة: " + if (classified > 0) String.format(Locale.US, "%.1f%%", finished.size * 100.0 / classified) else "—")
            Text("متوسط معدل الطباعة المرصود: " + (rate?.let { String.format(Locale.US, "%.2f م/ساعة", it) } ?: "—"), color = Lux.GoldLight)
            Text("مدة الطبعات المكتملة ذات القياس الصالح: " + if (timed.isNotEmpty()) pxDuration(elapsed) else "—")
            Text("المعدل مبني على الأمتار المقروءة ومدة الطبعات المكتملة المؤكدة فقط؛ ليس سرعة لحظية أو ساعات تشغيل الآلة. الأمتار المخصومة قد تشمل هامش الفيلم. بتوقيت الجزائر.", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
            if (data.month.size >= PX_MONTH_LIMIT) Text("الإحصائيات جزئية: تم بلوغ حد 1000 سجل.", color = pxAmber)
        }
    }
}

@Composable
private fun PxReviewDialog(run: PxRun, machine: Machine?, submitting: Boolean, enabled: Boolean, onClose: () -> Unit, onConfirm: (Double, Boolean) -> Unit) {
    var input by remember(run.id) { mutableStateOf("") }
    var completed by remember(run.id) { mutableStateOf<Boolean?>(when (run.outcome) { "completed" -> true; "failed", "cancelled" -> false; else -> null }) }
    var checked by remember(run.id, machine?.rollCode) { mutableStateOf(false) }
    val meters = input.replace(',', '.').trim().toDoubleOrNull()
    LiquidAlertDialog(
        onDismissRequest = onClose, containerColor = Lux.Surface,
        title = { Text("تأكيد استهلاك الفيلم") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(run.job ?: "ملف غير معروف", maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text("قراءة PrintExp: " + pxMeters(run.reported), color = Lux.Muted)
                Text("الخصم من الرولو الحالي: " + (machine?.rollCode?.toString() ?: "غير مسجّل"), color = pxAmber)
                Text("تحقق من أن الرولو الحالي هو المستخدم في الطبعة. إذا تغيّر الرولو لا تؤكد هنا.", color = pxAmber)
                LuxField(input, { input = it; checked = false }, "الأمتار الفعلية", keyboard = KeyboardType.Decimal)
                if (run.outcome == "unknown") Row {
                    TextButton(onClick = { completed = true; checked = false }, enabled = !submitting) { Text(if (completed == true) "✓ مكتملة" else "مكتملة") }
                    TextButton(onClick = { completed = false; checked = false }, enabled = !submitting) { Text(if (completed == false) "✓ غير مكتملة" else "غير مكتملة") }
                }
                TextButton(onClick = { checked = !checked }, enabled = !submitting) { Text(if (checked) "✓ تحققت من الأمتار والرولو" else "أؤكد أن الأمتار والرولو صحيحان") }
                if (!enabled && !submitting) Text("حدّث البيانات قبل التأكيد", color = Lux.Danger)
            }
        },
        confirmButton = { TextButton(enabled = enabled && !submitting && checked && machine?.rollCode != null && completed != null && meters != null && meters.isFinite() && meters > 0.0 && meters <= 500.0,
            onClick = { if (meters != null && completed != null) onConfirm(meters, completed == true) }) { Text(if (submitting) "جارٍ التأكيد..." else "تأكيد الخصم") } },
        dismissButton = { TextButton(onClick = onClose, enabled = !submitting) { Text("إلغاء") } }
    )
}
