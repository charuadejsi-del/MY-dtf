package com.mydtf.pro

import android.content.Intent
import android.net.Uri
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
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.mydtf.client.data.Supa
import com.mydtf.client.data.friendlyError
import com.mydtf.client.ui.components.LiquidAlertDialog
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.components.SectionTitle
import com.mydtf.client.ui.theme.Lux
import com.mydtf.core.formatDa
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.postgrest.query.Order as SortOrder
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

// ياليدين : les colis créés via Yalidine — suivi des tentatives de livraison et de l'argent
// (pas encore disponible / prêt à payer / payé et versé automatiquement dans la trésorerie).

@Serializable
data class YalOrder(
    val id: String, val code: Long,
    @SerialName("client_id") val clientId: String,
    @SerialName("tracking_number") val trackingNumber: String? = null,
    @SerialName("ship_status") val shipStatus: String? = null,
    @SerialName("ship_status_raw") val shipStatusRaw: String? = null,
    @SerialName("ship_cod") val shipCod: Double? = null,
    @SerialName("ship_attempts") val shipAttempts: Int = 0,
    @SerialName("ship_reason") val shipReason: String? = null,
    @SerialName("shipped_at") val shippedAt: String? = null,
    @SerialName("ship_paid_at") val shipPaidAt: String? = null,
    @SerialName("ship_name") val shipName: String? = null,
    @SerialName("ship_commune") val shipCommune: String? = null,
)

private object YalidineApi {
    private val sb get() = Supa.client
    suspend fun list(): List<YalOrder> = sb.from("dtf_orders").select(
        Columns.list("id", "code", "client_id", "tracking_number", "ship_status", "ship_status_raw", "ship_cod", "ship_attempts", "ship_reason", "shipped_at", "ship_paid_at", "ship_name", "ship_commune")
    ) {
        filter { eq("carrier", "Yalidine") }
        order("shipped_at", SortOrder.DESCENDING)
        limit(300)
    }.decodeList()

    // Même fonction serveur que le site (fiche client : infos + ses commandes).
    suspend fun client(id: String): ClientDetail = sb.postgrest.rpc("dtf_client_detail", buildJsonObject { put("p_client", id) }).decodeAs()
}

private data class YalStatus(val label: String, val color: androidx.compose.ui.graphics.Color)
private fun ys(s: String?): YalStatus = when (s) {
    "created" -> YalStatus("قيد التحضير", Lux.Muted)
    "pending" -> YalStatus("بانتظار الاستلام", Lux.Muted)
    "picked", "transit", "hub" -> YalStatus("في الطريق", Lux.Muted)
    "out" -> YalStatus("خارج للتوصيل", Lux.Muted)
    "attempt" -> YalStatus("محاولة توصيل فاشلة", Lux.Danger)
    "hold" -> YalStatus("معلّق", Lux.Danger)
    "delivered" -> YalStatus("مُسلَّم — بانتظار الدفع", Lux.GoldLight)
    "paid" -> YalStatus("مدفوع من ياليدين", Lux.Success)
    "returned", "cancelled" -> YalStatus("مرتجع/ملغى", Lux.Danger)
    else -> YalStatus(s ?: "—", Lux.Muted)
}

/** صفحة ياليدين : كل الطرود المُنشأة عند ياليدين، التتبّع وحالة الأموال. */
@Composable
fun YalidineScreen(vm: ProViewModel) {
    val scope = rememberCoroutineScope()
    var list by remember { mutableStateOf<List<YalOrder>?>(null) }
    var msg by remember { mutableStateOf<String?>(null) }
    var tab by remember { mutableIntStateOf(0) }
    var selOrder by remember { mutableStateOf<YalOrder?>(null) }
    var selClient by remember { mutableStateOf<ClientDetail?>(null) }
    var clientBusy by remember { mutableStateOf(false) }

    LaunchedEffect(vm.tick) {
        try { list = YalidineApi.list() } catch (e: CancellationException) { throw e } catch (e: Exception) { msg = friendlyError(e) }
    }

    val rows = list.orEmpty()
    val paid = rows.filter { it.shipStatus == "paid" }
    val ready = rows.filter { it.shipStatus == "delivered" }
    val transit = rows.filter { it.shipStatus !in setOf("paid", "delivered", "returned", "cancelled") }
    val closed = rows.filter { it.shipStatus in setOf("returned", "cancelled") }
    fun sum(l: List<YalOrder>) = l.sumOf { it.shipCod ?: 0.0 }
    val visible = when (tab) { 1 -> paid; 2 -> ready; 3 -> transit; 4 -> closed; else -> rows }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).imePadding().padding(16.dp, 4.dp, 16.dp, 30.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        msg?.let { Text(it, color = Lux.Danger, style = MaterialTheme.typography.bodySmall) }
        if (list == null) { Text("جارٍ التحميل…", color = Lux.Muted); return@Column }

        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            LuxCard(Modifier.weight(1f), highlight = true) {
                Text("مدفوع من ياليدين", color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
                Text(formatDa(sum(paid)), style = MaterialTheme.typography.titleMedium, color = Lux.Success, fontWeight = FontWeight.Bold)
                Text("${paid.size} طرد", color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
            }
            LuxCard(Modifier.weight(1f)) {
                Text("بانتظار الدفع", color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
                Text(formatDa(sum(ready)), style = MaterialTheme.typography.titleMedium, color = Lux.GoldLight, fontWeight = FontWeight.Bold)
                Text("${ready.size} طرد", color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
            }
            LuxCard(Modifier.weight(1f)) {
                Text("قيد التوصيل", color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
                Text(formatDa(sum(transit)), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                Text("${transit.size} طرد", color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
            }
        }

        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            item { FilterChip(selected = tab == 0, onClick = { tab = 0 }, label = { Text("الكل · ${rows.size}") }) }
            item { FilterChip(selected = tab == 1, onClick = { tab = 1 }, label = { Text("مدفوع · ${paid.size}") }) }
            item { FilterChip(selected = tab == 2, onClick = { tab = 2 }, label = { Text("بانتظار الدفع · ${ready.size}") }) }
            item { FilterChip(selected = tab == 3, onClick = { tab = 3 }, label = { Text("قيد التوصيل · ${transit.size}") }) }
            item { FilterChip(selected = tab == 4, onClick = { tab = 4 }, label = { Text("مرتجع/ملغى · ${closed.size}") }) }
        }

        SectionTitle("الطرود · ${visible.size}")
        if (visible.isEmpty()) Text("لا توجد طرود في هذه الفئة", color = Lux.Muted)
        visible.forEach { o ->
            val s = ys(o.shipStatus)
            LuxCard(Modifier.fillMaxWidth(), padding = PaddingValues(14.dp), onClick = {
                selOrder = o; selClient = null; clientBusy = true
                scope.launch {
                    selClient = try { YalidineApi.client(o.clientId) } catch (e: CancellationException) { throw e } catch (e: Exception) { msg = friendlyError(e); null }
                    clientBusy = false
                }
            }) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("#${o.code} · ${o.shipName ?: ""}", style = MaterialTheme.typography.titleSmall)
                        Text(o.shipCommune ?: "", color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
                    }
                    Text(formatDa(o.shipCod ?: 0.0), fontWeight = FontWeight.Bold)
                }
                Text(s.label, color = s.color, style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(top = 4.dp))
                if (o.shipAttempts > 0) Text("${o.shipAttempts} محاولة" + (o.shipReason?.let { " · $it" } ?: ""), color = Lux.Danger, style = MaterialTheme.typography.labelSmall)
                Text("يحمل: ${o.trackingNumber ?: ""}" + (o.shipPaidAt?.let { " · دُفع " + com.mydtf.client.ui.formatDate(it) } ?: ""), color = Lux.Muted, style = MaterialTheme.typography.labelSmall, modifier = Modifier.padding(top = 2.dp))
            }
        }
        Spacer(Modifier.height(4.dp))
    }

    selOrder?.let { o ->
        val ctx = LocalContext.current
        LiquidAlertDialog(onDismissRequest = { selOrder = null }, containerColor = Lux.Surface,
            title = { Text("#${o.code} · ${o.shipName ?: ""}") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (clientBusy) Text("جارٍ التحميل…", color = Lux.Muted)
                    selClient?.let { c ->
                        Text(c.name ?: "", style = MaterialTheme.typography.titleMedium)
                        c.phone?.takeIf { it.isNotBlank() }?.let { ph ->
                            TextButton(onClick = { runCatching { ctx.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$ph"))) } }) { Text(ph, color = Lux.GoldLight) }
                        }
                        if (c.debt > 0) Text("الدَّين: " + formatDa(c.debt), color = Lux.Danger)
                        Spacer(Modifier.height(4.dp))
                        SectionTitle("طلبياته · ${c.orders.size}")
                        c.orders.forEach { co ->
                            Row(Modifier.fillMaxWidth()) {
                                Text("#${co.code}" + if (co.id == o.id) " ← هذه الطلبية" else "", style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                                Text(formatDa(co.total), style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                }
            },
            confirmButton = {}, dismissButton = { TextButton(onClick = { selOrder = null }) { Text("إغلاق") } })
    }
}
