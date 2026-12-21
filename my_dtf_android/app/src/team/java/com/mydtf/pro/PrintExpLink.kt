package com.mydtf.pro

import com.mydtf.client.ui.components.LiquidAlertDialog
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import com.mydtf.client.ui.components.GhostButton
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.theme.Lux
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive

/** Passes PrintExp en cours sans « MD<numéro> » dans le nom : les lier à une commande en un clic. */
@Composable
fun UnlinkedJobsCard(vm: ProViewModel) {
    var jobs by remember { mutableStateOf<List<UnlinkedJob>>(emptyList()) }
    var pickFor by remember { mutableStateOf<UnlinkedJob?>(null) }
    var msg by remember { mutableStateOf<String?>(null) }
    var reload by remember { mutableIntStateOf(0) }
    val admin=com.mydtf.client.BuildConfig.ADMIN&&vm.role=="admin"
    val mode=if(admin)vm.pxBoard.jobRead(vm.pxNow) else com.mydtf.core.AdminJobRead.UNKNOWN
    val activeKeys=if(admin)vm.pxBoard.live.filter{it.activity in listOf("printing","paused")}.map{Triple(it.key,it.job,it.liveRunKey)}.sortedBy{it.first} else emptyList()
    LaunchedEffect(reload,if(admin)mode else vm.tick,activeKeys,if(admin)vm.authReady else true,if(admin)vm.foreground else true) {
        if(admin&&!vm.foreground)return@LaunchedEffect
        if(admin)AdminSharedReads.observeUnlinkedJobs(activeKeys)
        if(admin&&mode==com.mydtf.core.AdminJobRead.IDLE){jobs=emptyList();return@LaunchedEffect}
        while(isActive&&(!admin||(vm.authReady&&vm.foreground))){
            if(admin||vm.pxBoard.anyOnline()) {
                try { jobs=Pro.printexpUnlinked() } catch(e:CancellationException){throw e}catch(_:Exception){if(!admin)jobs=emptyList()}
            }
            delay(if(admin&&mode==com.mydtf.core.AdminJobRead.UNKNOWN)120_000L else 60_000L)
        }
    }
    if (jobs.isEmpty() && msg == null) return
    LuxCard(Modifier.fillMaxWidth(), highlight = true) {
        Text("طبعة غير مربوطة في PrintExp", style = MaterialTheme.typography.titleMedium, color = Color(0xFFFBBF24))
        Text("اسم الملف لا يحتوي على رقم الطلبية (MD…). اختر الطلبية لتُتابَع تلقائياً.", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
        msg?.let { Text(it, color = if (it.startsWith("✓")) Lux.Success else Lux.Danger, style = MaterialTheme.typography.bodySmall) }
        jobs.forEach { j ->
            Column(Modifier.padding(top = 8.dp)) {
                Text((j.machine ?: "") + " · " + j.jobName, style = MaterialTheme.typography.bodyMedium)
                GhostButton("اختر الطلبية", { pickFor = j }, Modifier.fillMaxWidth())
            }
        }
    }
    pickFor?.let { j ->
        var queue by remember(j) { mutableStateOf(vm.work.filter { it.status == "ready_to_print" }) }
        LaunchedEffect(j) { runCatching { Pro.workOrders() }.getOrNull()?.let { l -> queue = l.filter { it.status == "ready_to_print" } } }
        LiquidAlertDialog(onDismissRequest = { pickFor = null }, containerColor = Lux.Surface,
            title = { Text("ربط «${j.jobName}»") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (queue.isEmpty()) Text("لا توجد طلبيات تنتظر الطباعة", color = Lux.Muted)
                    queue.forEach { o ->
                        GhostButton("#${o.code} · ${o.clientName ?: ""}", {
                            pickFor = null
                            vm.act(onDone = { e -> msg = e ?: "✓ رُبطت الطبعة بالطلبية #${o.code}"; reload++ }) { Pro.printexpLink(j.printerKey, j.jobName, o.id) }
                        }, Modifier.fillMaxWidth())
                    }
                }
            },
            confirmButton = {}, dismissButton = { TextButton(onClick = { pickFor = null }) { Text("إلغاء") } })
    }
}
