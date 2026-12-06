package com.mydtf.pro

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.mydtf.client.data.Supa
import com.mydtf.client.ui.components.GhostButton
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.components.LuxField
import com.mydtf.client.ui.components.SectionTitle
import com.mydtf.client.ui.theme.Lux
import com.mydtf.core.formatDa
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.postgrest.query.Order as SortOrder
import kotlinx.coroutines.launch
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

/** Service d'impression (DTF, UV DTF, UV DTF TPU…). DTF garde les prix de « الأسعار » et le prix spécial client. */
@Serializable
data class SvcRow(
    val id: String,
    val name: String,
    val description: String? = null,
    val icon: String? = null,
    @SerialName("price_per_meter") val pricePerMeter: Double = 0.0,
    @SerialName("min_order_amount") val minOrderAmount: Double = 0.0,
    @SerialName("price_tiers") val priceTiers: List<SvcTier> = emptyList(),
    val active: Boolean = true,
    val sort: Int = 0,
)
@Serializable data class SvcTier(@SerialName("min_m") val minM: Double, val price: Double)
@Serializable data class MachineSvc(val id: String, val name: String = "", @SerialName("service_id") val serviceId: String? = null)

/** Cache partagé : services, service de chaque machine, service de chaque commande en cours. */
object Svc {
    private val sb get() = Supa.client
    var list by mutableStateOf<List<SvcRow>>(emptyList()); private set
    var machines by mutableStateOf<List<MachineSvc>>(emptyList()); private set
    var orders by mutableStateOf<Map<String, String>>(emptyMap()); private set
    fun name(id: String?): String = list.firstOrNull { it.id == (id ?: "dtf") }?.name ?: (id ?: "DTF")
    fun ofOrder(orderId: String): String = orders[orderId] ?: "dtf"
    fun ofMachine(machineId: String?): String = machines.firstOrNull { it.id == machineId }?.serviceId ?: "dtf"
    suspend fun load() {
        runCatching { list = sb.from("dtf_services").select { order("sort", SortOrder.ASCENDING) }.decodeList() }
        runCatching { machines = sb.from("dtf_machines").select(Columns.list("id", "name", "service_id")).decodeList() }
        loadOrders()
    }
    suspend fun loadOrders() {
        runCatching {
            val o = sb.postgrest.rpc("dtf_work_services").decodeAs<JsonObject>()
            orders = o.mapValues { it.value.jsonPrimitive.content }
        }
    }
    suspend fun save(v: SvcRow) {
        sb.from("dtf_services").update(buildJsonObject {
            put("name", v.name); put("icon", v.icon); put("description", v.description); put("active", v.active)
            put("price_per_meter", v.pricePerMeter); put("min_order_amount", v.minOrderAmount)
            put("price_tiers", JsonArray(v.priceTiers.sortedBy { it.minM }.map { t -> buildJsonObject { put("min_m", t.minM); put("price", t.price) } }))
        }) { filter { eq("id", v.id) } }
        load()
    }
    suspend fun setMachine(machine: String, service: String) {
        sb.postgrest.rpc("dtf_set_machine_service", buildJsonObject { put("p_machine", machine); put("p_service", service) })
        load()
    }
}

private fun parseTiers(s: String): List<SvcTier> = s.split(',', '\n', '؛', ';').mapNotNull { part ->
    val p = part.split(':', '=').map { it.trim().replace(',', '.') }
    if (p.size == 2) { val a = p[0].toDoubleOrNull(); val b = p[1].toDoubleOrNull(); if (a != null && b != null && a > 0 && b > 0) SvcTier(a, b) else null } else null
}

/** Réglages (application Admin) : services et machine de chaque service. */
@Composable
fun ServicesSettingsCard() {
    val scope = rememberCoroutineScope()
    var msg by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { Svc.load() }
    fun go(block: suspend () -> String) = scope.launch { busy = true; msg = runCatching { block() }.getOrElse { it.message }; busy = false }
    LuxCard(Modifier.fillMaxWidth()) {
        SectionTitle("الخدمات")
        Text("ما يختاره الزبون عند «طلبية جديدة» — لكل خدمة سعر المتر الخاص بها. أسعار DTF تُضبط في «الأسعار».", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
        Svc.list.forEach { v ->
            key(v.id) {
                var name by remember(v) { mutableStateOf(v.name) }
                var icon by remember(v) { mutableStateOf(v.icon.orEmpty()) }
                var desc by remember(v) { mutableStateOf(v.description.orEmpty()) }
                var price by remember(v) { mutableStateOf(if (v.pricePerMeter > 0) "%.0f".format(v.pricePerMeter) else "") }
                var min by remember(v) { mutableStateOf(if (v.minOrderAmount > 0) "%.0f".format(v.minOrderAmount) else "") }
                var tiers by remember(v) { mutableStateOf(v.priceTiers.joinToString(", ") { "%.0f:%.0f".format(it.minM, it.price) }) }
                var active by remember(v) { mutableStateOf(v.active) }
                Spacer(Modifier.height(10.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("${v.icon.orEmpty()} ${v.name}".trim(), style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f))
                    Text("مفعّلة", color = Lux.Muted, style = MaterialTheme.typography.bodySmall); Checkbox(active, { active = it })
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    LuxField(icon, { icon = it.take(4) }, "أيقونة", Modifier.weight(0.3f))
                    LuxField(name, { name = it }, "الاسم", Modifier.weight(0.7f))
                }
                LuxField(desc, { desc = it }, "وصف قصير يراه الزبون")
                if (v.id != "dtf") {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        LuxField(price, { price = it.filter { c -> c.isDigit() || c == '.' } }, "سعر المتر (دج)", Modifier.weight(1f), keyboard = KeyboardType.Number)
                        LuxField(min, { min = it.filter { c -> c.isDigit() || c == '.' } }, "الحد الأدنى (دج)", Modifier.weight(1f), keyboard = KeyboardType.Number)
                    }
                    LuxField(tiers, { tiers = it }, "الجملة: أمتار:سعر (مثلاً 10:320, 50:300)")
                }
                GhostButton("حفظ ${v.name}", {
                    val p = price.toDoubleOrNull() ?: 0.0
                    if (v.id != "dtf" && active && p <= 0) msg = "ضع سعر المتر قبل تفعيل ${v.name}"
                    else go { Svc.save(v.copy(name = name.trim().ifEmpty { v.id }, icon = icon.ifBlank { null }, description = desc.ifBlank { null }, active = active,
                        pricePerMeter = if (v.id == "dtf") v.pricePerMeter else p, minOrderAmount = if (v.id == "dtf") v.minOrderAmount else (min.toDoubleOrNull() ?: 0.0),
                        priceTiers = if (v.id == "dtf") v.priceTiers else parseTiers(tiers))); "حُفظت ${name.trim()}" }
                }, Modifier.fillMaxWidth().padding(top = 4.dp), enabled = !busy)
                if (v.id != "dtf" && v.pricePerMeter > 0) Text("مثال: 2 م = ${formatDa(maxOf(2 * v.pricePerMeter, v.minOrderAmount))}", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
            }
        }
        if (Svc.machines.isNotEmpty() && Svc.list.size > 1) {
            Spacer(Modifier.height(12.dp))
            Text("خدمة كل آلة", style = MaterialTheme.typography.titleSmall)
            Svc.machines.forEach { m ->
                Row(Modifier.padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(m.name, modifier = Modifier.weight(0.35f), style = MaterialTheme.typography.bodySmall)
                    Row(Modifier.weight(0.65f).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Svc.list.forEach { v -> ShipChip(v.name, (m.serviceId ?: "dtf") == v.id) { if (!busy && (m.serviceId ?: "dtf") != v.id) go { Svc.setMachine(m.id, v.id); "${m.name} ← ${v.name}" } } }
                    }
                }
            }
        }
        msg?.let { Text(it, color = Lux.GoldLight, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 6.dp)) }
    }
}
