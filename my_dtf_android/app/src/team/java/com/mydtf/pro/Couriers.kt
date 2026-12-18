package com.mydtf.pro

import com.mydtf.client.ui.components.LiquidAlertDialog
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.LocalShipping
import androidx.compose.material.icons.rounded.Payments
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.mydtf.client.data.Supa
import com.mydtf.client.data.friendlyError
import com.mydtf.client.ui.components.GhostButton
import com.mydtf.client.ui.components.GoldButton
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.components.LuxField
import com.mydtf.client.ui.components.SectionTitle
import com.mydtf.client.ui.theme.Lux
import com.mydtf.core.formatDa
import io.github.jan.supabase.postgrest.postgrest
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

@Serializable
data class CourierOrder(
    val id: String, val code: Long, @SerialName("courier_state") val state: String? = null,
    val name: String? = null, val phone: String? = null, val wilaya: String? = null, val commune: String? = null, val address: String? = null,
    @SerialName("to_collect") val toCollect: Double = 0.0,
    @SerialName("fail_reason") val failReason: String? = null, val attempts: Int = 0,
    @SerialName("postponed_to") val postponedTo: String? = null,
)

@Serializable
data class CourierHandover(val id: Long, val amount: Double, val note: String? = null, @SerialName("created_at") val createdAt: String = "")

@Serializable
data class CourierRow(
    val id: String, val name: String = "", val phone: String? = null, val active: Boolean = true, val balance: Double = 0.0,
    @SerialName("today_delivered") val todayDelivered: Int = 0, @SerialName("today_collected") val todayCollected: Double = 0.0,
    @SerialName("today_failed") val todayFailed: Int = 0, val orders: List<CourierOrder> = emptyList(),
    val handovers: List<CourierHandover> = emptyList(),
)

@Serializable
data class CourierSettleRow(val id: Long, val courier: String? = null, val amount: Double, val note: String? = null, @SerialName("created_at") val createdAt: String)

@Serializable
data class CourierBoard(val couriers: List<CourierRow> = emptyList(), val ready: List<CourierOrder> = emptyList(), val settlements: List<CourierSettleRow> = emptyList())

private object CourierApi {
    private val sb get() = Supa.client
    suspend fun board(): CourierBoard = sb.postgrest.rpc("dtf_courier_board").decodeAs()
    suspend fun assign(order: String, courier: String?) { sb.postgrest.rpc("dtf_courier_assign", buildJsonObject { put("p_order", order); put("p_courier", courier) }) }
    suspend fun rejectHandover(id: Long, note: String?) { sb.postgrest.rpc("dtf_courier_handover_reject", buildJsonObject { put("p_id", id); put("p_note", note) }) }
    suspend fun settle(courier: String, amount: Double, note: String?) { sb.postgrest.rpc("dtf_courier_settle", buildJsonObject { put("p_courier", courier); put("p_amount", amount); put("p_note", note) }) }
}

private fun stateLabel(s: String?) = when (s) { "assigned" -> "بانتظار الاستلام" ; "picked" -> "في الطريق"; "arrived" -> "عند الزبون"; else -> s ?: "" }

/** Onglet « التسليم » du gérant : comptoir et livreurs. */
@Composable
fun DeliveryHub(vm: ProViewModel) {
    var tab by remember { mutableIntStateOf(0) }
    Column(Modifier.fillMaxSize()) {
        Row(Modifier.padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(selected = tab == 0, onClick = { tab = 0 }, label = { Text("الكونتوار") })
            FilterChip(selected = tab == 1, onClick = { tab = 1 }, label = { Text("الموزّعون") })
        }
        if (tab == 0) CounterScreen(vm) else CouriersScreen(vm)
    }
}

/** Livreurs de l'atelier : affectation des commandes prêtes, suivi et argent détenu. */
@Composable
fun CouriersScreen(vm: ProViewModel) {
    val scope = rememberCoroutineScope()
    var board by remember { mutableStateOf<CourierBoard?>(null) }
    var msg by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var reload by remember { mutableIntStateOf(0) }
    var assignFor by remember { mutableStateOf<CourierOrder?>(null) }
    var settleFor by remember { mutableStateOf<CourierRow?>(null) }
    var settleAmountHint by remember { mutableStateOf<Double?>(null) }
    LaunchedEffect(reload, vm.tick) {
        try { board = CourierApi.board() } catch (e: CancellationException) { throw e } catch (e: Exception) { msg = friendlyError(e) }
    }
    fun run(ok: String, block: suspend () -> Unit) = scope.launch {
        busy = true
        msg = try { block(); reload++; "✓ $ok" } catch (e: CancellationException) { throw e } catch (e: Exception) { friendlyError(e) }
        busy = false
    }
    val b = board
    val active = b?.couriers?.filter { it.active }.orEmpty()

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).imePadding().padding(16.dp, 4.dp, 16.dp, 30.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        msg?.let { Text(it, color = if (it.startsWith("✓")) Lux.Success else Lux.Danger, style = MaterialTheme.typography.bodySmall) }
        if (b == null) { Text("جارٍ التحميل…", color = Lux.Muted); return@Column }

        SectionTitle("طلبيات جاهزة للتوصيل · ${b.ready.size}")
        if (active.isEmpty()) Text("أضف موزّعاً من «الفريق» (الدور: موزّع) ليظهر هنا.", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
        if (b.ready.isEmpty()) Text("لا توجد طلبيات مطبوعة تنتظر التوصيل", color = Lux.Muted)
        b.ready.forEach { o ->
            LuxCard(Modifier.fillMaxWidth(), padding = PaddingValues(14.dp)) {
                Text("#${o.code} · ${o.name ?: ""}", style = MaterialTheme.typography.titleSmall)
                Text(listOfNotNull(o.wilaya, o.commune, o.address).filter { it.isNotBlank() }.joinToString(" · "), color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
                Text("للقبض: " + formatDa(o.toCollect), style = MaterialTheme.typography.bodySmall)
                o.failReason?.let { Text("لم يُسلَّم (${o.attempts}): $it", color = Lux.Danger, style = MaterialTheme.typography.labelSmall) }
                if (active.isNotEmpty()) GhostButton("إسناد لموزّع", { assignFor = o }, Modifier.fillMaxWidth().padding(top = 6.dp), Icons.Rounded.LocalShipping, enabled = !busy)
            }
        }

        SectionTitle("الموزّعون")
        if (b.couriers.isEmpty()) Text("لا يوجد موزّعون بعد", color = Lux.Muted)
        b.couriers.forEach { c ->
            LuxCard(Modifier.fillMaxWidth()) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(c.name + if (!c.active) " · موقوف" else "", style = MaterialTheme.typography.titleMedium)
                        Text(c.phone ?: "", color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
                    }
                    Column(horizontalAlignment = Alignment.End) {
                        Text("المال الذي معه", color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
                        Text(formatDa(c.balance), color = if (c.balance > 0) Lux.GoldLight else Lux.Muted, fontWeight = FontWeight.Bold)
                    }
                }
                Text("سلّم اليوم ${c.todayDelivered} · قبض ${formatDa(c.todayCollected)} · لم يُسلَّم ${c.todayFailed}", style = MaterialTheme.typography.bodySmall, color = Lux.Muted, modifier = Modifier.padding(top = 6.dp))
                c.orders.forEach { o ->
                    Row(Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("#${o.code} · ${o.name ?: ""}", style = MaterialTheme.typography.bodyMedium)
                            Text(stateLabel(o.state) + " · " + (o.commune ?: "") + " · " + formatDa(o.toCollect) + (o.postponedTo?.let { " · مؤجّلة إلى $it" } ?: ""), color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
                        }
                        if (o.state == "assigned") TextButton(onClick = { run("سُحبت الطلبية") { CourierApi.assign(o.id, null) } }, enabled = !busy) { Text("سحب", color = Lux.Danger) }
                    }
                }
                c.handovers.forEach { h ->
                    LuxCard(Modifier.fillMaxWidth().padding(top = 8.dp), padding = PaddingValues(12.dp)) {
                        Text("${c.name} يقول إنه سلّم ${formatDa(h.amount)}" + (h.note?.let { " · $it" } ?: ""), color = Lux.GoldLight, fontWeight = FontWeight.Bold)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            TextButton(onClick = { settleAmountHint = h.amount; settleFor = c }, enabled = !busy) { Text("تأكيد الاستلام", color = Lux.Success) }
                            TextButton(onClick = { run("رُفض الطلب") { CourierApi.rejectHandover(h.id, "لم يستلم المسيّر المبلغ") } }, enabled = !busy) { Text("لم أستلم", color = Lux.Danger) }
                        }
                    }
                }
                if (c.balance > 0) GoldButton("استلمت المال من ${c.name}", { settleAmountHint = null; settleFor = c }, Modifier.fillMaxWidth().padding(top = 10.dp), enabled = !busy, icon = Icons.Rounded.Payments)
            }
        }

        if (b.settlements.isNotEmpty()) {
            SectionTitle("سجل استلام المال")
            b.settlements.forEach { s ->
                Row(Modifier.fillMaxWidth()) {
                    Text(com.mydtf.client.ui.formatDate(s.createdAt) + " · " + (s.courier ?: "") + (s.note?.let { " · $it" } ?: ""), style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                    Text(formatDa(s.amount), fontWeight = FontWeight.Bold)
                }
            }
        }
        Spacer(Modifier.height(4.dp))
    }

    assignFor?.let { o ->
        LiquidAlertDialog(onDismissRequest = { assignFor = null }, containerColor = Lux.Surface,
            title = { Text("إسناد #${o.code}") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    active.forEach { c ->
                        GhostButton(c.name + " · معه ${c.orders.size}", { assignFor = null; run("أُسندت الطلبية لـ ${c.name}") { CourierApi.assign(o.id, c.id) } }, Modifier.fillMaxWidth())
                    }
                }
            },
            confirmButton = {}, dismissButton = { TextButton(onClick = { assignFor = null }) { Text("إلغاء") } })
    }
    settleFor?.let { c ->
        val base = settleAmountHint ?: c.balance
        var amount by remember(c.id, settleAmountHint) { mutableStateOf(if (base % 1.0 == 0.0) "%.0f".format(java.util.Locale.US, base) else "%.2f".format(java.util.Locale.US, base)) }
        var note by remember(c.id) { mutableStateOf("") }
        LiquidAlertDialog(onDismissRequest = { settleFor = null }, containerColor = Lux.Surface,
            title = { Text("استلام المال من ${c.name}") },
            text = {
                Column {
                    Text("معه الآن ${formatDa(c.balance)}", color = Lux.Muted)
                    Spacer(Modifier.height(8.dp))
                    LuxField(amount, { amount = it }, "المبلغ (دج)", keyboard = KeyboardType.Decimal, modifier = Modifier.fillMaxWidth())
                    Spacer(Modifier.height(6.dp))
                    LuxField(note, { note = it }, "ملاحظة (اختياري)", modifier = Modifier.fillMaxWidth())
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    val a = amount.replace(',', '.').trim().toDoubleOrNull()
                    if (a == null || a <= 0) { msg = "اكتب المبلغ"; return@TextButton }
                    settleFor = null; run("سُجّل استلام المال") { CourierApi.settle(c.id, a, note.ifBlank { null }) }
                }) { Text("تأكيد", color = Lux.GoldLight, fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = { settleFor = null }) { Text("إلغاء") } })
    }
}

@Suppress("unused") private val Unused = Color.Transparent
