package com.mydtf.pro

import com.mydtf.client.ui.components.LiquidAlertDialog
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.mydtf.client.data.friendlyError
import com.mydtf.client.ui.components.GhostButton
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.components.LuxField
import com.mydtf.client.ui.theme.Lux
import com.mydtf.core.formatDa
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable data class CancelPreview(val meters: Double = 0.0, @SerialName("price_per_meter") val ppm: Double? = null, val fee: Double = 0.0, val printing: Boolean = false)

private val CANCEL_REASONS = listOf("الزبون طلب الإلغاء", "الصور غير واضحة", "مشكل في الملف", "عطل في الآلة", "نفاد المادة")

/** Rejet / annulation (admin, gérant, imprimeur) jusqu'à « قيد الطباعة ». Le client paie l'imprimé seulement s'il a demandé l'annulation. */
@Composable
fun CancelOrderCard(vm: ProViewModel, orderId: String, status: String, onDone: (String?) -> Unit) {
    if (status !in setOf("new", "in_design", "ready_to_print", "printing") || vm.role !in setOf("admin", "manager", "printer")) return
    var open by remember(orderId) { mutableStateOf(false) }
    var pv by remember(orderId) { mutableStateOf<CancelPreview?>(null) }
    var pvErr by remember(orderId) { mutableStateOf<String?>(null) }
    var byClient by remember(orderId) { mutableStateOf(false) }
    var reason by remember(orderId) { mutableStateOf("") }
    var confirm by remember { mutableStateOf(false) }
    if (!open) { GhostButton(if (status == "printing") "إلغاء الطلبية" else "رفض / إلغاء الطلبية", { open = true }, Modifier.fillMaxWidth(), Icons.Rounded.Close); return }
    LaunchedEffect(orderId, open) { if (open && pv == null) runCatching { Pro.cancelPreview(orderId) }.onSuccess { pv = it }.onFailure { pvErr = friendlyError(it) } }
    val started = pv?.printing == true
    val fee = if (byClient) pv?.fee ?: 0.0 else 0.0
    LuxCard(Modifier.fillMaxWidth()) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(if (status == "printing") "إلغاء أثناء الطباعة" else "رفض / إلغاء الطلبية", fontWeight = FontWeight.Bold)
            pvErr?.let { Text(it, color = Lux.Danger) }
            val p = pv
            if (p == null && pvErr == null) Text("جارٍ حساب الأمتار المطبوعة…", color = Lux.Muted)
            if (p != null) {
                if (started) Text("طُبع حتى الآن: " + m2(p.meters) + " · سعر الزبون " + formatDa(p.ppm ?: 0.0) + "/م", color = Lux.Ivory)
                Text("من طلب الإلغاء؟", color = Lux.Muted, style = MaterialTheme.typography.labelMedium)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterPill("الورشة (لا يدفع)", !byClient) { byClient = false }
                    FilterPill(if (started) "الزبون (يدفع المطبوع)" else "الزبون", byClient) { byClient = true }
                }
                if (started) Text("المبلغ على الزبون: " + formatDa(fee), color = if (fee > 0) Lux.Danger else Lux.GoldLight, fontWeight = FontWeight.Bold)
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    CANCEL_REASONS.forEach { r -> FilterPill(r, reason == r) { reason = r } }
                }
                LuxField(reason, { reason = it }, "السبب (يظهر للزبون)")
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    GhostButton(if (started) "تأكيد الإلغاء" else "تأكيد الرفض", { if (reason.trim().length < 3) pvErr = "اكتب سبب الإلغاء" else confirm = true }, Modifier.weight(1f), enabled = !vm.busy)
                    GhostButton("تراجع", { open = false; pv = null; pvErr = null }, Modifier.weight(1f))
                }
            }
        }
    }
    if (confirm) LiquidAlertDialog(danger = true, onDismissRequest = { confirm = false },
        title = { Text(if (started) "إلغاء أثناء الطباعة؟" else "رفض الطلبية؟") },
        text = { Text(if (!started) "يصل السبب إلى الزبون." else if (fee > 0) "يُسجَّل على الزبون ${formatDa(fee)} عن ${m2(pv?.meters)} مطبوعة." else "لا يدفع الزبون شيئاً.") },
        confirmButton = { TextButton(onClick = { confirm = false; vm.actCancelOrder(onDone = { e -> if (e == null) open = false; onDone(e) }) { Pro.cancelOrder(orderId, reason.trim(), if (byClient) "client" else "workshop") } }) { Text("تأكيد", color = Lux.Danger) } },
        dismissButton = { TextButton(onClick = { confirm = false }) { Text("تراجع") } })
}
