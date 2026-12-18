package com.mydtf.pro

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.mydtf.client.data.Supa
import com.mydtf.client.data.friendlyError
import com.mydtf.core.formatDa
import com.mydtf.client.ui.components.LiquidAlertDialog
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.launch
import kotlinx.coroutines.delay
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

@Serializable
internal data class StopRequest(
    val id: String,
    val code: Long,
    @SerialName("stop_request_reason") val reason: String? = null,
    @SerialName("stop_requested_at") val requestedAt: String? = null,
    @SerialName("printer_id") val printerId: String? = null,
    @SerialName("designer_id") val designerId: String? = null,
    val status: String = "printing",
)

private suspend fun loadStopRequests(): List<StopRequest> =
    Supa.client.postgrest.rpc("dtf_stop_requests_mine").decodeList<StopRequest>().filter { it.requestedAt != null }

/**
 * Alerte « Liquid » native : le client demande l'arrêt d'une impression en cours.
 * L'imprimeur/designer de la commande (et admin/gérant) arrête la machine puis choisit
 * faute client (mètres imprimés facturés, modifiables) ou faute atelier (0 DA).
 */
@Composable
internal fun PrintStopHost(vm: ProViewModel) {
    val me = vm.me ?: return
    if (me.role !in setOf("admin", "manager", "printer", "designer")) return
    var list by remember(me.id, me.role) { mutableStateOf<List<StopRequest>>(emptyList()) }
    val snooze = remember(me.id, me.role) { mutableStateMapOf<String, Long>() }
    var now by remember(me.id, me.role) { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(me.id, me.role) {
        coroutineScope {
            // A real-time tick starts a read immediately. If one is already running,
            // keep exactly one trailing refresh instead of cancelling/restarting it.
            val requests = Channel<Unit>(Channel.CONFLATED)
            launch { snapshotFlow { vm.tick to vm.ordersTick }.collect { requests.trySend(Unit) } }
            launch { while (true) { delay(30_000); requests.trySend(Unit) } }
            try {
                for (request in requests) {
                    try {
                        val rows = loadStopRequests()
                        if (vm.me?.id == me.id && vm.me?.role == me.role) {
                            list = rows.filter { me.role == "admin" || me.role == "manager" || it.printerId == me.id || it.designerId == me.id }
                        }
                    } catch (e: CancellationException) { throw e }
                    catch (_: Exception) { /* Retry on the next tick or 30s fallback. */ }
                    now = System.currentTimeMillis()
                }
            } finally { requests.cancel() }
        }
    }
    val cur = list.firstOrNull { (snooze[it.id] ?: 0L) < now } ?: return
    val haptic = LocalHapticFeedback.current
    val printing = cur.status == "printing"
    var stage by remember(cur.id) { mutableStateOf(if (printing) 0 else 1) }
    var meters by remember(cur.id) { mutableStateOf(if (printing) "" else "0") }
    var ppm by remember(cur.id) { mutableStateOf(0.0) }
    var err by remember(cur.id) { mutableStateOf<String?>(null) }
    var busy by remember(cur.id) { mutableStateOf(false) }
    LaunchedEffect(cur.id) { haptic.performHapticFeedback(HapticFeedbackType.LongPress) }
    LaunchedEffect(cur.id, stage) {
        if (stage == 1) runCatching { Pro.rpcJson("dtf_order_cancel_preview", buildJsonObject { put("p_order", cur.id) }).jsonObject }
            .onSuccess { p ->
                val m = p["meters"]?.jsonPrimitive?.doubleOrNull ?: 0.0
                if (printing) meters = (Math.round(m * 100) / 100.0).toString(); ppm = p["price_per_meter"]?.jsonPrimitive?.doubleOrNull ?: 0.0
            }.onFailure { if (printing) { meters = "0"; err = friendlyError(it) } }
    }
    val m = meters.replace(',', '.').toDoubleOrNull()?.coerceAtLeast(0.0) ?: 0.0
    val fee = Math.round(m * ppm)
    fun decide(by: String) {
        if (busy) return
        busy = true; err = null
        vm.act(onDone = { e -> busy = false; if (e == null) list = list.filter { it.id != cur.id } else err = e }) {
            Pro.rpcJson("dtf_order_stop_print", buildJsonObject { put("p_order", cur.id); put("p_by", by); put("p_meters", m) })
        }
    }
    LiquidAlertDialog(
        danger = true,
        onDismissRequest = {},
        title = { Text(if (printing) "⛔ الزبون يطلب إيقاف الطباعة" else "⛔ الزبون يطلب إلغاء الطلبية") },
        text = {
            Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("MD${cur.code}", fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleLarge, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth(), color = Color(0xFFFDEEEE))
                Text(cur.reason ?: "—", style = MaterialTheme.typography.bodyMedium, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
                if (!printing) Text(if (cur.status == "in_design") "الطلبية في التصميم — لم تُطبع بعد" else "الطلبية تنتظر الطباعة — لا تبدأ طباعتها", style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
                if (stage == 0) Text("أوقف الآلة الآن، ثم أكّد هنا.", style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
                else {
                    OutlinedTextField(meters, { meters = it }, label = { Text(if (printing) "الأمتار المطبوعة (يمكنك تعديلها)" else "الأمتار المطبوعة (لم تبدأ الطباعة)") }, singleLine = true, enabled = !busy,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), modifier = Modifier.fillMaxWidth())
                    TextButton(onClick = { decide("client") }, enabled = !busy, modifier = Modifier.fillMaxWidth()) { Text("المشكل من الزبون — مستحق ${formatDa(fee.toDouble())}", color = Color(0xFFFFB4B4), fontWeight = FontWeight.Bold) }
                    TextButton(onClick = { decide("workshop") }, enabled = !busy, modifier = Modifier.fillMaxWidth()) { Text("المشكل من الورشة — 0 دج على الزبون", color = Color(0xFFA8E2BF), fontWeight = FontWeight.Bold) }
                    Text("تُلغى الطلبية نهائياً ويصل الزبون إشعار بالمبلغ.", style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
                }
                err?.let { Text(it, color = Color(0xFFFFB4B4), style = MaterialTheme.typography.bodySmall) }
            }
        },
        confirmButton = {
            if (stage == 0) TextButton(onClick = { stage = 1 }) { Text("✋ أوقفت الطباعة", fontWeight = FontWeight.Bold) }
            else if (printing) TextButton(onClick = { stage = 0 }, enabled = !busy) { Text("رجوع") }
            else TextButton(onClick = { snooze[cur.id] = System.currentTimeMillis() + 120_000; now = System.currentTimeMillis() }) { Text("لاحقاً") }
        },
        dismissButton = if (printing) ({ TextButton(onClick = { snooze[cur.id] = System.currentTimeMillis() + 120_000; now = System.currentTimeMillis() }) { Text("لاحقاً") } }) else null,
    )
}

/** Supprime dans R2 les fichiers des commandes annulées/refusées (appelé après chaque action réussie). */
internal suspend fun purgeCancelledR2() = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
    runCatching {
        val keys = Pro.rpcJson("dtf_r2_cancelled_keys") as? kotlinx.serialization.json.JsonArray ?: return@runCatching
        if (keys.isEmpty()) return@runCatching
        val token = Supa.client.auth.currentAccessTokenOrNull() ?: return@runCatching
        keys.forEach { k ->
            val key = k.jsonPrimitive.content
            runCatching {
                val c = java.net.URL(com.mydtf.client.BuildConfig.FILES_URL + "/file?key=" + java.net.URLEncoder.encode(key, "UTF-8")).openConnection() as java.net.HttpURLConnection
                try { c.requestMethod = "DELETE"; c.connectTimeout = 15_000; c.readTimeout = 30_000; c.setRequestProperty("Authorization", "Bearer $token"); c.responseCode } finally { c.disconnect() }
            }
        }
    }
}
