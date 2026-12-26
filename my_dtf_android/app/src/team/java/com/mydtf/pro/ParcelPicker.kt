package com.mydtf.pro

// Colis commun Yalidine : commandes du même client à la même adresse, et « سماح بالدين » (le client paie seulement la livraison).
// Le serveur recalcule les montants et vérifie les droits, le client, l'adresse et l'état de chaque commande.
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Checkbox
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.mydtf.client.data.friendlyError
import com.mydtf.client.ui.theme.Lux
import com.mydtf.core.formatDa
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

data class ParcelOrder(val id: String, val code: String, val service: String, val amount: Double, val blocker: String?)
/** Choix courant : commandes du colis (la principale en premier) et crédit. */
data class ParcelPick(val orders: List<String>, val credit: Boolean = false, val goods: Double = 0.0)

@Composable
fun ParcelPicker(orderId: String, fee: Double? = null, onPick: (ParcelPick?) -> Unit) {
    var list by remember(orderId) { mutableStateOf<List<ParcelOrder>?>(null) }
    var creditAllowed by remember(orderId) { mutableStateOf(false) }
    var savedFee by remember(orderId) { mutableStateOf<Double?>(null) }
    var chosen by remember(orderId) { mutableStateOf<Set<String>>(emptySet()) }
    var credit by remember(orderId) { mutableStateOf(false) }
    var err by remember(orderId) { mutableStateOf<String?>(null) }
    var attempt by remember(orderId) { mutableIntStateOf(0) }
    fun publish(all: List<ParcelOrder>, ids: Set<String>, cr: Boolean) {
        val picked = all.filter { it.id == orderId } + all.filter { it.id != orderId && it.blocker == null && it.id in ids }
        onPick(ParcelPick(picked.map { it.id }, cr, picked.sumOf { it.amount }))
    }
    LaunchedEffect(orderId, attempt) {
        err = null; onPick(null)
        try {
            val d: JsonObject = Pro.rpcJson("dtf_ship_siblings", buildJsonObject { put("p_order", orderId) }).jsonObject
            val all = d["orders"]?.jsonArray.orEmpty().map { it.jsonObject }.map {
                ParcelOrder(it.str("id").orEmpty(), it.str("code").orEmpty(), it.str("service").orEmpty(), it.str("amount")?.toDoubleOrNull() ?: 0.0, it.str("blocker"))
            }
            creditAllowed = d["credit_allowed"]?.jsonPrimitive?.booleanOrNull == true
            savedFee = d.str("fee")?.toDoubleOrNull()
            chosen = all.filter { it.blocker == null }.map { it.id }.toSet()
            list = all
            publish(all, chosen, credit)
        } catch (e: CancellationException) { throw e } catch (e: Exception) { err = friendlyError(e) }
    }
    val all = list
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        err?.let { Text(it, color = Lux.Danger); TextButton(onClick = { attempt++ }) { Text("إعادة المحاولة") } }
        if (all == null) { if (err == null) Text("جارٍ البحث عن طلبيات الزبون الأخرى…", color = Lux.Muted); return@Column }
        val ready = all.filter { it.blocker == null || it.id == orderId }
        val waiting = all.filter { it.blocker != null && it.id != orderId }
        if (ready.size > 1) Text("لهذا الزبون ${ready.size} طلبيات جاهزة لنفس العنوان — طرد واحد", color = Lux.Gold, fontWeight = FontWeight.Bold)
        ready.forEach { x ->
            val lead = x.id == orderId
            fun toggle() { chosen = if (x.id in chosen) chosen - x.id else chosen + x.id; publish(all, chosen, credit) }
            Row(Modifier.fillMaxWidth().clickable(enabled = !lead) { toggle() }, verticalAlignment = Alignment.CenterVertically) {
                Checkbox(checked = lead || x.id in chosen, onCheckedChange = if (lead) null else ({ _: Boolean -> toggle() }), enabled = !lead)
                Column(Modifier.weight(1f)) { Text("MD${x.code}", fontWeight = FontWeight.Bold); Text(x.service, color = Lux.Muted, style = MaterialTheme.typography.bodySmall) }
                Text(formatDa(x.amount), fontWeight = FontWeight.Bold)
            }
        }
        if (waiting.isNotEmpty()) {
            Text("طلبيات أخرى لنفس العنوان لم تجهز بعد، يمكنك انتظارها:", color = Lux.GoldLight, style = MaterialTheme.typography.bodySmall)
            waiting.forEach { x -> Text("MD${x.code} — ${x.blocker} · ${formatDa(x.amount)}", color = Lux.GoldLight, style = MaterialTheme.typography.bodySmall) }
        }
        val goods = ready.filter { it.id == orderId || it.id in chosen }.sumOf { it.amount }
        if (creditAllowed) {
            fun flip() { credit = !credit; publish(all, chosen, credit) }
            Row(Modifier.fillMaxWidth().clickable { flip() }, verticalAlignment = Alignment.CenterVertically) {
                Checkbox(checked = credit, onCheckedChange = { flip() })
                Column(Modifier.weight(1f)) {
                    Text("سماح بالدين", fontWeight = FontWeight.Bold, color = if (credit) Lux.Danger else Lux.Ivory)
                    Text("الزبون يدفع حق التوصيل فقط، و${formatDa(goods)} تُسجَّل ديناً عليه.", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                }
            }
        }
        val collect = if (credit) 0.0 else goods
        Text("تحصّل لك Yalidine: ${formatDa(collect)}", color = Lux.Gold, fontWeight = FontWeight.Bold)
        (fee ?: savedFee)?.let { Text("يدفع الزبون للموزّع تقريباً: ${formatDa(collect + it)} (منها التوصيل ${formatDa(it)})", color = Lux.Muted, style = MaterialTheme.typography.bodySmall) }
    }
}
