package com.mydtf.pro

import com.mydtf.client.ui.components.LiquidAlertDialog
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ContentCut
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.mydtf.client.ui.components.GhostButton
import com.mydtf.client.ui.components.GoldButton
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.theme.Lux
import com.mydtf.core.formatDa
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable data class CutItem(
    val id: String, val code: Long, val status: String, val service: String? = null,
    @SerialName("service_name") val serviceName: String? = null, val label: String? = null,
    @SerialName("client_name") val clientName: String? = null, @SerialName("billed_meters") val billedMeters: Double = 0.0, val files: Int = 0,
)

/** Options de la commande, réservation « أنا أعملها » et bouton « تمّ القصّ » (fiche commande gérant). */
@Composable
fun OrderExtrasCard(vm: ProViewModel, o: MgrOrder, onDone: (String?) -> Unit) {
    val cutPending = o.optCut && o.cutDoneAt == null
    val claimed = o.status == "ready_to_print" && o.printerId != null && o.claimedAt != null
    if (o.optLabel == null && !cutPending && !claimed && o.cutDoneAt == null) return
    var confirm by remember(o.id) { mutableStateOf(false) }
    LuxCard(Modifier.fillMaxWidth()) {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            o.optLabel?.let { Text("خيارات الزبون: $it", color = Lux.GoldLight, fontWeight = FontWeight.Bold) }
            if (o.cutFeeApplied > 0) Text("منها سعر القصّ ${formatDa(o.cutFeeApplied)}", color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
            if (claimed) Row(verticalAlignment = Alignment.CenterVertically) {
                Text("✋ أخذها ${vm.name(o.printerId)}", modifier = Modifier.weight(1f))
                TextButton(onClick = { vm.act(onDone = onDone) { Pro.unclaim(o.id) } }, enabled = !vm.busy) { Text("إرجاع للطابور", color = Lux.Danger) }
            }
            if (cutPending) {
                Text(if (o.status == "printed") "✂️ بانتظار القصّ" else "✂️ تحتاج قصّاً بعد الطباعة", color = Lux.GoldLight)
                if (o.status == "printed") GoldButton("تمّ القصّ", { confirm = true }, Modifier.fillMaxWidth(), enabled = !vm.busy, icon = Icons.Rounded.ContentCut)
            } else if (o.optCut) Text("✓ تمّ القصّ", color = Lux.Success)
        }
    }
    if (confirm) LiquidAlertDialog(onDismissRequest = { confirm = false }, title = { Text("تمّ قصّ MD${o.code}؟") },
        text = { Text("يصل الإشعار للزبون وتصبح الطلبية جاهزة.") },
        confirmButton = { TextButton(onClick = { confirm = false; vm.actScopedOrder(onDone = onDone) { Pro.cutDone(o.id) } }) { Text("تأكيد", color = Lux.GoldLight) } },
        dismissButton = { TextButton(onClick = { confirm = false }) { Text("إلغاء") } })
}

/** Liste « للقصّ » (imprimeur et gérant). */
@Composable
fun CutQueueSection(vm: ProViewModel, show: (String) -> Unit) {
    var list by remember { mutableStateOf<List<CutItem>>(emptyList()) }
    var confirmFor by remember { mutableStateOf<CutItem?>(null) }
    val cutTick=if(com.mydtf.client.BuildConfig.ADMIN&&vm.role=="admin")OperationalReads.tick("cut") else vm.tick
    LaunchedEffect(cutTick) {
        try{list=Pro.cutQueue()}catch(e:kotlinx.coroutines.CancellationException){throw e}catch(_:Exception){}
    }
    if (list.isEmpty()) return
    Column(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("للقصّ ✂️ · ${list.size}", style = MaterialTheme.typography.titleMedium, color = Lux.GoldLight)
        list.forEach { c ->
            LuxCard(Modifier.fillMaxWidth()) {
                Text("MD${c.code} · ${c.serviceName ?: ""}", fontWeight = FontWeight.Bold)
                Text(listOfNotNull(c.label, c.clientName, m2(c.billedMeters)).joinToString(" · "), color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                if (c.status == "printed") GhostButton("تمّ القصّ", { confirmFor = c }, Modifier.fillMaxWidth().padding(top = 6.dp), Icons.Rounded.ContentCut, enabled = !vm.busy)
                else Text("قيد الطباعة", color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
            }
        }
    }
    confirmFor?.let { c ->
        LiquidAlertDialog(onDismissRequest = { confirmFor = null }, title = { Text("تمّ قصّ MD${c.code}؟") },
            text = { Text("يصل الإشعار للزبون وتصبح الطلبية جاهزة.") },
            confirmButton = { TextButton(onClick = { confirmFor = null; vm.actScopedOrder(onDone = { e -> show(e ?: "تمّ القصّ ✂️") }) { Pro.cutDone(c.id) } }) { Text("تأكيد", color = Lux.GoldLight) } },
            dismissButton = { TextButton(onClick = { confirmFor = null }) { Text("إلغاء") } })
    }
}
