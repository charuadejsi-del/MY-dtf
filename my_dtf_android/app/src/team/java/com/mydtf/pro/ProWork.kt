package com.mydtf.pro

import com.mydtf.client.ui.components.LiquidAlertDialog
import androidx.compose.animation.animateContentSize
import android.content.ContentValues
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Build
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ContentCut
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.material3.TextButton
import androidx.compose.material3.IconButton
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.imePadding
import androidx.compose.ui.text.style.TextOverflow
import coil.compose.AsyncImage
import com.mydtf.client.ui.components.EmptyState
import com.mydtf.client.ui.components.FilmPreview
import com.mydtf.client.ui.components.GhostButton
import com.mydtf.client.ui.components.GoldButton
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.components.LuxField
import com.mydtf.client.ui.components.SectionTitle
import com.mydtf.client.ui.components.Shimmer
import com.mydtf.client.ui.components.bouncyClick
import com.mydtf.client.ui.components.previewPalette
import com.mydtf.client.ui.components.staggerIn
import com.mydtf.client.ui.theme.Lux
import com.mydtf.core.NestItem
import com.mydtf.core.NestingEngine
import kotlinx.coroutines.launch
import android.content.Intent
import android.net.Uri
import androidx.compose.material.icons.rounded.Call

/** زر صغير للاتصال المباشر بالزبون (يظهر فقط إذا توفّر رقم الهاتف). */
@Composable
fun CallChip(phone: String?) {
    if (phone.isNullOrBlank()) return
    val ctx = LocalContext.current
    IconButton(onClick = { runCatching { ctx.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:$phone"))) } }) {
        Icon(Icons.Rounded.Call, contentDescription = "اتصال بالزبون", tint = Lux.GoldLight)
    }
}

// ---------------- Miniatures (cache mémoire) ----------------
object Thumbs {
    val imgs = mutableStateMapOf<String, List<Img>>()
    val urls = mutableStateMapOf<String, String>()
    suspend fun load(ids: List<String>) {
        for (id in ids.filter { it !in imgs }) {
            val l = runCatching { Pro.images(id) }.getOrNull() ?: continue
            imgs[id] = l
            urls.putAll(Pro.signed(l.mapNotNull { it.thumbPath ?: it.storagePath.takeIf { _ -> !it.isReady } }.filter { it !in urls }))
        }
    }
}

@Composable
fun ThumbStrip(orderId: String, size: Int = 56, max: Int = 4) {
    val list = Thumbs.imgs[orderId].orEmpty()
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        list.take(max).forEach { im ->
            Box(Modifier.size(size.dp).clip(RoundedCornerShape(12.dp)).background(Lux.Surface2).border(1.dp, Lux.Gold.copy(alpha = 0.12f), RoundedCornerShape(12.dp))) {
                if (im.isReady && im.thumbPath == null) Text(im.ext, color = Lux.Gold, fontWeight = FontWeight.Bold, modifier = Modifier.align(Alignment.Center))
                else AsyncImage(Thumbs.urls[im.thumbPath ?: im.storagePath], null, contentScale = ContentScale.Fit, modifier = Modifier.fillMaxSize().padding(3.dp))
                Text("×${im.quantity}", style = MaterialTheme.typography.labelSmall, color = Color.White,
                    modifier = Modifier.align(Alignment.BottomStart).clip(RoundedCornerShape(6.dp)).background(Color(0xAA000000)).padding(horizontal = 4.dp))
            }
        }
        if (list.size > max) Box(Modifier.size(size.dp).clip(RoundedCornerShape(12.dp)).background(Lux.Surface2), contentAlignment = Alignment.Center) { Text("+${list.size - max}", color = Lux.Muted) }
        if (list.isEmpty()) Shimmer(Modifier.size(size.dp), RoundedCornerShape(12.dp))
    }
}

/** Message éphémère simple. */
@Composable
fun rememberSnack(): Pair<String?, (String?) -> Unit> {
    var msg by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(msg) { if (msg != null) { kotlinx.coroutines.delay(3200); msg = null } }
    return msg to { m: String? -> msg = m }
}

@Composable
fun Snack(msg: String?, modifier: Modifier = Modifier) {
    androidx.compose.animation.AnimatedVisibility(msg != null, modifier, enter = androidx.compose.animation.slideInVertically { it } + androidx.compose.animation.fadeIn(),
        exit = androidx.compose.animation.fadeOut()) {
        Box(Modifier.padding(16.dp).fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Lux.Surface2).border(1.dp, Lux.Gold.copy(alpha = 0.4f), RoundedCornerShape(16.dp)).padding(14.dp)) {
            Text(msg ?: "", color = Lux.Ivory)
        }
    }
}

// =========================== Poste d'impression ===========================
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PrinterStation(vm: ProViewModel) {
    val ctx = LocalContext.current
    val prefs = remember { ctx.getSharedPreferences("pro", 0) }
    var myMachine by remember { mutableStateOf(prefs.getString("machine", null)) }
    var soundOn by remember { mutableStateOf(prefs.getBoolean("queue_sound", true)) }
    val machines = vm.board.filter { it.active }
    val cur = machines.firstOrNull { it.id == myMachine } ?: machines.firstOrNull()
    var search by remember{mutableStateOf("")}
    val recovery=rememberRecoveryQueue(vm)
    val queue = vm.work.filter { it.status == "ready_to_print" && (it.machineId==null||it.machineId==cur?.id) && Svc.can(cur?.id, Svc.ofOrder(it.id)) }
    var measureOrder by remember{mutableStateOf<WorkOrder?>(null)};var measureLength by remember{mutableStateOf("")}
    LaunchedEffect(vm.work) { if (Svc.list.isEmpty()) Svc.load() else Svc.loadOrders() }
    val mine = vm.work.filter { it.status == "printing" && it.printerId == Pro.uid && it.machineId==cur?.id }
    val claimed = queue.filter { it.printerId == Pro.uid }
    // Commandes à concevoir (photos sans fichier prêt) : le designer OU l'imprimeur peut la prendre.
    val designAvail = vm.work.filter { it.status == "new" && it.designerId == null && (it.orderKind == "design" || it.returnReason != null) }
    val designMine = vm.work.filter { it.status == "in_design" && it.designerId == Pro.uid }
    var releaseFor by remember { mutableStateOf<WorkOrder?>(null) }; var releaseWhy by remember { mutableStateOf("") }
    val today = java.time.LocalDate.now()
    val done = vm.work.filter { it.status in setOf("printed", "ready_pickup") && it.printerId == Pro.uid && parseTs(it.updatedAt)?.toLocalDate() == today }
    var stationTab by remember{mutableStateOf(if (mine.isNotEmpty()) "mine" else "queue")}
    val (snack, show) = rememberSnack()
    var sheetMachine by remember { mutableStateOf<String?>(null) }
    val printerOrderIds = (queue + mine).map { it.id }
    LaunchedEffect(vm.tick, printerOrderIds) { Thumbs.load(printerOrderIds) }
    // Son à l'arrivée d'une nouvelle commande dans la file partagée.
    var knownQueue by remember { mutableStateOf<Set<String>?>(null) }
    LaunchedEffect((queue + designAvail).map { it.id }.toSet()) {
        val ids = (queue + designAvail).map { it.id }.toSet()
        val before = knownQueue
        if (before != null && soundOn && (ids - before).isNotEmpty()) newOrderAlert(ctx)
        knownQueue = ids
    }

    Box(Modifier.fillMaxSize()) {
        LazyColumn(contentPadding = PaddingValues(16.dp, 4.dp, 16.dp, 90.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (cur==null) { item { EmptyState(Icons.Rounded.Build, "بانتظار تعيين الآلة", "سجّل دخولك على حاسوب الطباعة الموثق أو اطلب الإسناد من المدير"); GhostButton("تحديث",{vm.refresh()},Modifier.fillMaxWidth()) }; return@LazyColumn }
            // 1) Machine : choix + bandeau en direct
            if(machines.size>1) item {
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    machines.forEach { m ->
                        val on = m.id == cur.id
                        Row(Modifier.clip(CircleShape).background(if (on) Lux.Gold.copy(alpha = 0.16f) else Lux.Surface).border(1.dp, if (on) Lux.Gold else Lux.Surface2, CircleShape)
                            .bouncyClick { myMachine = m.id; prefs.edit().putString("machine", m.id).apply() }.padding(horizontal = 14.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                            StatusDot(mstate(m.status).color, m.status == "running" || m.status == "down", 6)
                            Text(m.name, fontWeight = FontWeight.Bold, color = if (on) Lux.GoldLight else Lux.Ivory)
                        }
                    }
                }
            }
            item { MachineStrip(cur, vm.pxCard(cur)) { stationTab = "machine" } }
            // 2) Onglets
            item {
                Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(6.dp)){
                    listOf("queue" to "الطابور · ${queue.size}","mine" to "عندي · ${mine.size + claimed.size}","design" to "تصميم 🎨 · ${designAvail.size + designMine.size}","cut" to "للقصّ ✂️","machine" to "الآلة","slips" to "البونات","quality" to "الجودة","history" to "اليوم · ${done.size}").forEach{(id,label)->androidx.compose.material3.FilterChip(selected=stationTab==id,onClick={stationTab=id},label={Text(label)})}
                }
            }
            when (stationTab) {
                "slips" -> { item{PrinterSlipsCard(vm.tick,vm.role)}; return@LazyColumn }
                "design" -> {
                    if (designMine.isNotEmpty()) {
                        item { SectionTitle("تنتظر تصميمك") }
                        item { Text("صمّمها في Photoshop على الحاسوب، ثم ارفع الملف النهائي من برنامج PC أو الموقع. بعدها تصبح جاهزة للطباعة عندك أنت.", color = Lux.Muted, style = MaterialTheme.typography.bodySmall) }
                        itemsIndexed(designMine, key = { _, o -> "dm" + o.id }) { _, o ->
                            LuxCard(Modifier.fillMaxWidth()) {
                                Text("MD${o.code} · ${o.clientName ?: ""}", fontWeight = FontWeight.Bold)
                                o.returnReason?.let { Text("ملف مُرجَع: $it", color = Lux.GoldLight, style = MaterialTheme.typography.bodySmall) }
                                o.clientNote?.takeIf { it.isNotBlank() }?.let { Text(it, color = Lux.Muted, style = MaterialTheme.typography.bodySmall) }
                                GhostButton("إرجاع إلى قائمة التصميم", onClick = { releaseWhy = ""; releaseFor = o }, modifier = Modifier.fillMaxWidth().padding(top = 8.dp))
                            }
                        }
                    }
                    item { SectionTitle("تحتاج تصميم") }
                    item { Text("طلبيات فيها صور فقط. إذا أخذتها تبقى عندك: تصمّمها ثم تطبعها، وتختفي من عند المصمم.", color = Lux.Muted, style = MaterialTheme.typography.bodySmall) }
                    itemsIndexed(designAvail, key = { _, o -> "da" + o.id }) { _, o ->
                        LuxCard(Modifier.fillMaxWidth()) {
                            Text("MD${o.code} · ${o.clientName ?: ""}", fontWeight = FontWeight.Bold)
                            o.returnReason?.let { Text("ملف مُرجَع: $it", color = Lux.GoldLight, style = MaterialTheme.typography.bodySmall) }
                            o.clientNote?.takeIf { it.isNotBlank() }?.let { Text(it, color = Lux.Muted, style = MaterialTheme.typography.bodySmall) }
                            GoldButton("أنا أصممها وأطبعها", icon = Icons.Rounded.CheckCircle, enabled = !vm.busy, modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
                                onClick = { vm.act(onDone = { e -> show(e ?: "MD${o.code} عندك: صمّمها ثم ارفع الملف") }) { Pro.claim(o.id) } })
                        }
                    }
                    if (designAvail.isEmpty()) item { EmptyState(Icons.Rounded.CheckCircle, "لا شيء يحتاج تصميماً", "تظهر هنا الطلبيات التي فيها صور فقط") }
                    item { releaseFor?.let { o -> LiquidAlertDialog(onDismissRequest = { releaseFor = null }, title = { Text("إرجاع MD${o.code} إلى قائمة التصميم") },
                        text = { androidx.compose.material3.OutlinedTextField(releaseWhy, { releaseWhy = it }, label = { Text("السبب") }, modifier = Modifier.fillMaxWidth()) },
                        confirmButton = { TextButton(enabled = releaseWhy.trim().length >= 3, onClick = { val why = releaseWhy.trim(); releaseFor = null; vm.act(onDone = { e -> show(e ?: "رجعت إلى قائمة «تحتاج تصميم»") }) { Pro.release(o.id, why) } }) { Text("إرجاع") } },
                        dismissButton = { TextButton(onClick = { releaseFor = null }) { Text("إلغاء") } }) } }
                    return@LazyColumn
                }
                "quality" -> { item{SharedProductionCard(vm)};item{NexusQualityCard(vm)}; return@LazyColumn }
                "cut" -> { item { CutQueueSection(vm, show) }; item { Text("تظهر هنا الطلبيات «مع القصّ» بعد طباعتها.", color = Lux.Muted, style = MaterialTheme.typography.bodySmall) }; return@LazyColumn }
                "machine" -> {
                    item { BinGreenQueue(vm.tick,onChange={vm.refresh()});UnlinkedJobsCard(vm); ManualPrintReleaseCard(vm.tick); NexusQualityCard(vm,cur.id,compact=true,autoPrompt=true) }
                    item { MachineCard(cur,big=true,px=vm.pxCard(cur)){sheetMachine=cur.id};IndustrialLiveDetails(vm,cur) }
                    if(vm.role!="printer") item { LuxCard(Modifier.fillMaxWidth()) { vm.supplies.forEach { s ->
                        val low = s.stock <= s.alert
                        Row(Modifier.padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(if (s.kind == "ink") "الحبر" else "البودرة", style = MaterialTheme.typography.labelMedium, modifier = Modifier.width(56.dp))
                            Gauge((s.stock / maxOf(s.alert * 4, s.stock, 1.0)).toFloat(), low, Modifier.weight(1f))
                            Text(com.mydtf.core.ltr("%.2f".format(s.stock.coerceAtLeast(0.0) / 1000)) + if (s.kind == "ink") " ل" else " كغ", style = MaterialTheme.typography.labelMedium, color = if (low) Lux.Danger else Lux.Muted, modifier = Modifier.padding(start = 8.dp))
                        }
                    } } }
                    item { Row(verticalAlignment = Alignment.CenterVertically) { Text("صوت عند وصول طلبية جديدة", modifier = Modifier.weight(1f)); androidx.compose.material3.Switch(soundOn, { soundOn = it; prefs.edit().putBoolean("queue_sound", it).apply(); if (it) newOrderAlert(ctx) }) } }
                    return@LazyColumn
                }
                "history" -> {
                    item { DayStats(listOf(Triple("طبعت اليوم", "${done.size}", m2(done.sumOf { it.billedMeters })), Triple("في الطابور", "${queue.size}", m2(queue.sumOf { it.production?.takeIf { p -> p.on }?.remainingM ?: it.billedMeters })), Triple("عندي الآن", "${mine.size}", null))) }
                    item { SectionTitle("الطلبيات المكتملة اليوم") }
                    itemsIndexed(done,key={_,o->"d"+o.id}){_,o->LuxCard(Modifier.fillMaxWidth()){Row{Text("MD"+o.code+" · "+(o.clientName?:""),fontWeight=FontWeight.Bold,modifier=Modifier.weight(1f));Text(m2(o.billedMeters),color=Lux.GoldLight)}}}
                    if (done.isEmpty()) item { EmptyState(Icons.Rounded.CheckCircle, "لا شيء بعد اليوم", "تظهر هنا الطلبيات التي أنهيتها") }
                    return@LazyColumn
                }
            }
            // 3) « عندي » : impression en cours (grand anneau) + commandes réservées
            if (stationTab == "mine") {
                if (mine.isEmpty() && claimed.isEmpty()) item { EmptyState(Icons.Rounded.PlayArrow, "لا توجد طلبية عندك", "اضغط «أنا أعملها» على طلبية من الطابور") }
                itemsIndexed(mine, key = { _, o -> "m" + o.id }) { i, o ->
                    val p = o.production
                    val live = vm.pxCard(cur)?.reading
                    LuxCard(Modifier.fillMaxWidth().staggerIn(i), highlight = true) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text("الآن أطبع", color = Lux.Success, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
                                Text("طلبية ${o.code}", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.ExtraBold)
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    o.clientName?.let{Text(it,fontWeight=FontWeight.Bold,color=Lux.GoldLight)}
                                    CallChip(o.clientPhone)
                                }
                                BinLocation(o.bins)
                                TagRow { Tag(Svc.name(Svc.ofOrder(o.id))); o.optLabel?.let { Tag(it, Color(0xFFC4B5FD)) } }
                            }
                            if (p?.on == true) ProgressRing(p.fraction.toFloat(), 104.dp, "${(p.fraction * 100).toInt()}%", meters(p.acceptedM, 1))
                            else LiveClock(o.printStartedAt ?: o.updatedAt, MaterialTheme.typography.headlineSmall)
                        }
                        if (p?.on == true) {
                            Row(Modifier.fillMaxWidth().padding(top = 10.dp), horizontalArrangement = Arrangement.SpaceEvenly) {
                                Stat("المطلوب", m2(p.targetM), null); Stat("المتبقي", m2(p.remainingM), null, Lux.GoldLight)
                                val eta = if (p.acceptedM > 0.2 && p.elapsedSeconds > 60) p.remainingM / (p.acceptedM / p.elapsedSeconds) else null
                                Stat("الوقت", hms(p.elapsedSeconds), eta?.let { "يبقى ≈ " + hms(it) })
                            }
                            if (p.pendingRuns > 0) Text("طبعات تحتاج تقييم الجودة: ${p.pendingRuns}", color = Color(0xFFFBBF24), style = MaterialTheme.typography.labelMedium)
                        } else Text(m2(o.billedMeters) + (live?.job?.let { " · $it" } ?: ""), color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                        Spacer(Modifier.height(10.dp)); ThumbStrip(o.id)
                        if (!com.mydtf.client.BuildConfig.ADMIN) WorkforceTimer(vm,o.id)
                        Spacer(Modifier.height(10.dp))
                        var ok by remember { mutableStateOf(false) };var finishConfirm by remember{mutableStateOf(false)}
                        GoldButton("انتهت الطباعة", icon = Icons.Rounded.CheckCircle, success = ok, loading = vm.busy && !ok, enabled = p == null || !p.on || p.ready == true, modifier = Modifier.fillMaxWidth(), onClick = {finishConfirm=true})
                        if (p?.on == true && p.ready != true) Text("يُفعَّل الزر عند اكتمال الأمتار الصالحة وتقييم الطبعات", color = Lux.Muted, style = MaterialTheme.typography.labelSmall, modifier = Modifier.padding(top = 4.dp))
                        var more by remember(o.id) { mutableStateOf(false) }
                        TextButton(onClick = { more = !more }) { Text(if (more) "إخفاء الخيارات" else "خيارات أخرى ⋯", color = Lux.Muted) }
                        if (more) CancelOrderCard(vm, o.id, "printing") { e -> show(e ?: "أُلغيت الطلبية") }
                        if(finishConfirm)LiquidAlertDialog(onDismissRequest={finishConfirm=false},title={Text("تأكيد انتهاء الطباعة")},text={Text("هل انتهت طباعة جميع ملفات MD"+o.code+"؟")},confirmButton={TextButton(onClick={finishConfirm=false;vm.act(onDone={e->if(e==null)ok=true else show(e)}){Pro.finishPrinting(o.id)}}){Text("تأكيد")}},dismissButton={TextButton(onClick={finishConfirm=false}){Text("إلغاء")}})
                    }
                }
                if (claimed.isNotEmpty()) item { SectionTitle("حجزتها — جاهزة للبدء") }
            }
            // 4) File (ou commandes réservées dans « عندي »)
            val list = if (stationTab == "mine") claimed else queue.filter{("MD"+it.code+" "+it.clientName.orEmpty()).contains(search,true)}
            if (stationTab == "queue") {
                item { DayStats(listOf(Triple("في الطابور", "${queue.size}", m2(queue.sumOf { it.production?.takeIf { p -> p.on }?.remainingM ?: it.billedMeters })), Triple("عندي", "${mine.size + claimed.size}", null), Triple("طبعت اليوم", "${done.size}", m2(done.sumOf { it.billedMeters })))) }
                if (queue.size > 3) item { LuxField(search,{search=it},"بحث برقم الطلبية أو الزبون") }
                if (list.isEmpty()) item { EmptyState(Icons.Rounded.CheckCircle, "الطابور فارغ", "ستظهر هنا الملفات الجاهزة للطباعة مباشرة") }
            }
            itemsIndexed(list, key = { _, o -> "q" + o.id }) { i, o ->
                val blocked = cur.status == "down" || cur.status == "maintenance"
                val rec=recovery[o.id]
                val p = o.production?.takeIf { it.on }
                var recoveryConfirm by remember{mutableStateOf(false)}
                var details by remember(o.id) { mutableStateOf(false) }
                val osvc = Svc.ofOrder(o.id)
                LuxCard(Modifier.fillMaxWidth().staggerIn(i).animateContentSize(), highlight = i == 0 && stationTab == "queue") {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("طلبية ${o.code}", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.ExtraBold)
                            Text("${if (o.trusted) "⭐ " else ""}${o.clientName ?: ""} · ينتظر ${dur(minsSince(o.updatedAt))}", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                        }
                        CallChip(o.clientPhone)
                        Column(horizontalAlignment = Alignment.End) {
                            Text(if (p != null) m2(p.remainingM) else if(o.billedMeters>0)m2(o.billedMeters) else "الطول الفعلي", color = Lux.GoldLight, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.ExtraBold)
                            if (p != null) Text("متبقٍ من " + m2(p.targetM), color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
                        }
                    }
                    BinLocation(o.bins)
                    TagRow {
                        Tag(Svc.name(osvc), if (!Svc.can(cur.id, osvc)) Lux.Danger else Lux.GoldLight)
                        o.optLabel?.let { Tag(it, Color(0xFFC4B5FD)) }
                        if (o.orderKind == "ready") Tag("ملف جاهز", Lux.Muted)
                        if (o.printerId == Pro.uid && o.claimedAt != null) Tag("✋ عندك", Lux.Success)
                        if (o.needsConfirmation) Tag("تحتاج تأكيداً", Color(0xFFFBBF24))
                    }
                    p?.let { ProductionBlock(it, compact = true) }
                    RollWarning(cur, p?.remainingM ?: o.billedMeters)
                    Spacer(Modifier.height(8.dp)); ThumbStrip(o.id)
                    if (o.needsConfirmation) WorkConfirmation(vm,o)
                    TextButton(onClick = { details = !details }, modifier = Modifier.fillMaxWidth()) { Text(if (details) "إخفاء التفاصيل ▲" else "التفاصيل والملفات ▼", color = Lux.Muted) }
                    if (details) {
                        o.clientNote?.let { Text("ملاحظة: $it", color = Lux.Muted, style = MaterialTheme.typography.bodySmall) }
                        ReadyFilesRow(o.id, o.code)
                        rec?.let{RecoveryQueueInfo(it)}
                        if (!o.needsConfirmation) WorkConfirmation(vm,o)
                        if(!o.needsConfirmation)ReturnToDesign(vm, o) { e -> show(e ?: "أُرسلت الطلبية إلى المصممين") }
                        CancelOrderCard(vm, o.id, "ready_to_print") { e -> show(e ?: "رُفضت الطلبية") }
                    }
                    Spacer(Modifier.height(6.dp))
                    if (!o.needsConfirmation && o.printerId == null && rec == null) {
                        GoldButton("أنا أعملها", icon = Icons.Rounded.CheckCircle, enabled = !blocked && !vm.busy, modifier = Modifier.fillMaxWidth(),
                            onClick = { vm.act(onDone = { e -> show(e ?: "الطلبية MD${o.code} عندك الآن"); if (e == null) stationTab = "mine" }) { Pro.claimPrint(o.id) } })
                    } else {
                        GoldButton(if(o.needsConfirmation)"أكّد مع الزبون أولاً" else if(rec?.allReady==true)"تأكيد اكتمال الملفات" else if(rec!=null)"استكمل المتبقي" else "اطبع على ${cur.name}", icon = Icons.Rounded.PlayArrow, enabled = (!blocked||rec?.allReady==true) && !vm.busy && !o.needsConfirmation && (rec==null||rec.allReady||rec.canStart), modifier = Modifier.fillMaxWidth(),
                            onClick = { if(rec!=null)recoveryConfirm=true else if(o.billedMeters<=0.0){measureLength="";measureOrder=o}else vm.act(onDone = { e -> show(e ?: "سُجّل بدء الطباعة — الخصم حسب إعداد PrintExp"); if (e == null) stationTab = "mine" }) { Pro.startPrinting(o.id, cur.id) } })
                        if (o.printerId == Pro.uid && o.claimedAt != null) TextButton(onClick = { vm.act(onDone = { e -> show(e ?: "أُرجعت إلى الطابور") }) { Pro.unclaim(o.id) } }, enabled = !vm.busy, modifier = Modifier.fillMaxWidth()) { Text("إرجاع للطابور", color = Lux.Danger) }
                    }
                    if(recoveryConfirm&&rec!=null)LiquidAlertDialog(onDismissRequest={recoveryConfirm=false},title={Text(if(rec.allReady)"تأكيد اكتمال الطلبية" else "استكمال الطباعة")},text={Text(if(rec.allReady)"تأكد من اكتمال جميع الملفات وصلاحيتها قبل البون." else "جهز فقط الأمتار المتبقية لكل ملف ولا تعد طباعة الجزء الصالح.")},confirmButton={TextButton(onClick={recoveryConfirm=false;vm.act(onDone={e->show(e?:"تم تسجيل العملية")}){if(rec.allReady)Pro.finishPrinting(o.id) else Pro.startPrinting(o.id,cur.id)}}){Text("تأكيد")}},dismissButton={TextButton(onClick={recoveryConfirm=false}){Text("إلغاء")}})
                }
            }
        }
        Snack(snack, Modifier.align(Alignment.BottomCenter))
    }
    measureOrder?.let{o->LiquidAlertDialog(onDismissRequest={measureOrder=null},title={Text("طول الطباعة الفعلي")},text={Column{Text("إذا كان الخصم تلقائياً عبر PrintExp اترك الحقل فارغاً");LuxField(measureLength,{measureLength=it},"الطول بالسنتيمتر")}},confirmButton={TextButton(onClick={val cm=measureLength.toDoubleOrNull();val mid=cur?.id?:return@TextButton;measureOrder=null;vm.act(onDone={e->show(e?:"بدأت الطباعة")}){if(cm!=null&&cm>0)Pro.startPrintingMeasured(o.id,mid,cm) else Pro.startPrinting(o.id,mid)}}){Text("بدء الطباعة")}},dismissButton={TextButton(onClick={measureOrder=null}){Text("إلغاء")}})}
    sheetMachine?.let { id -> MachineSheet(vm, id) { sheetMachine = null } }
}

/** Carte vivante d'une machine. */
@Composable
internal fun MachineCard(m: Machine, big: Boolean = false, px: PxCard? = null, onClick: () -> Unit) {
    val st = mstate(m.status); val rd = readiness(m)
    LuxCard(Modifier.fillMaxWidth(), highlight = px?.printing == true || (px == null && m.status == "running"), onClick = onClick) {
      Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            StatusDot(px?.takeIf { it.linked }?.color ?: st.color, px?.printing == true || (px == null && m.status == "running") || m.status == "down")
            Column(Modifier.weight(1f)) {
                Text(m.name, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text("${m.model ?: "DTF"} · الحالة الإدارية: ${st.label}", style = MaterialTheme.typography.labelMedium, color = Lux.Muted)
            }
            val physical = px?.takeIf { it.state != "unlinked" && !rd.block }
            val badgeColor = physical?.color ?: rd.color
            if (px == null || rd.block || px.state == "unlinked") Text(rd.label, color = badgeColor, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.labelSmall,
                modifier = Modifier.weight(.85f).clip(RoundedCornerShape(12.dp)).background(badgeColor.copy(alpha = .14f)).padding(horizontal = 8.dp, vertical = 6.dp))
        }
        if (px != null) PxCardPanel(px)
        if (px == null || px.state == "unlinked" || rd.block || rd.why != null || (m.status == "running" && m.jobCode != null)) {
        Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Lux.Night2).padding(12.dp)) {
            when {
                m.status == "running" && m.jobCode != null -> Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("طلبية قيد الطباعة (إدارياً)", style = MaterialTheme.typography.labelSmall, color = Lux.Muted)
                        Text("طلبية ${m.jobCode} · ${m2(m.jobMeters)}", fontWeight = FontWeight.Bold)
                    }
                    LiveClock(m.jobStarted, if (big) MaterialTheme.typography.headlineMedium else MaterialTheme.typography.titleLarge)
                }
                rd.why != null -> Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.Warning, null, tint = rd.color); Spacer(Modifier.width(8.dp))
                    Text(rd.why, color = rd.color, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                    if (rd.block) Text("منذ ${dur(minsSince(m.statusSince))}", color = Lux.Muted, style = MaterialTheme.typography.labelMedium)
                }
                else -> Text("جاهزة — في انتظار ملف · منذ ${dur(minsSince(m.statusSince))}", color = Lux.Ivory, style = MaterialTheme.typography.bodyMedium)
            }
        }
        }
        val low = m.rollCode != null && (m.rollRemaining ?: 0.0) <= (m.alertM ?: 0.0)
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Lux.Night2).padding(12.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
            Text(if (m.rollCode != null) "الرولو ${m.rollCode} · رصيد المخزون" else "لا يوجد رولو مركّب", style = MaterialTheme.typography.labelMedium, color = Lux.Muted)
            if (m.rollCode != null) Text(com.mydtf.core.ltr("%.1f / %.0f م".format(m.rollRemaining ?: 0.0, m.rollLength ?: 0.0)), style = MaterialTheme.typography.titleMedium, color = if (low) Lux.Danger else Lux.Ivory)
            Gauge(if (m.rollCode != null) ((m.rollRemaining ?: 0.0) / (m.rollLength?.takeIf { it > 0 } ?: 1.0)).toFloat() else 0f, low)
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Column(Modifier.weight(1f)) { Text("إنتاج اليوم", color = Lux.Muted, style = MaterialTheme.typography.labelSmall); Text(m2(m.metersToday), color = Lux.Success, fontWeight = FontWeight.Bold) }
            Column(Modifier.weight(1f)) { Text("الهدر", color = Lux.Muted, style = MaterialTheme.typography.labelSmall); Text(m2(m.wasteToday), color = if (m.wasteToday > 0) Lux.Danger else Lux.Ivory, fontWeight = FontWeight.Bold) }
        }
        if (!m.operatorName.isNullOrBlank()) Text("المشغّل: ${m.operatorName}", color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
      }
    }
}

/** Fiche machine : état, rouleau, gâche. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MachineSheet(vm: ProViewModel, id: String, onEdit: ((Machine) -> Unit)? = null, onClose: () -> Unit) {
    val m = vm.board.firstOrNull { it.id == id } ?: return
    var mode by remember { mutableStateOf("") }
    var note by remember { mutableStateOf("") }
    var meters by remember { mutableStateOf("") }
    var faultType by remember { mutableStateOf("أخرى") }
    var err by remember { mutableStateOf<String?>(null) }
    val detail: @Composable () -> Unit = {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp).navigationBarsPadding().imePadding(), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            MachineCard(m, big = true, px = vm.pxCard(m)) {}
            if(com.mydtf.client.BuildConfig.ADMIN && vm.role=="admin") IndustrialAssignment(vm,m)
            IndustrialLiveDetails(vm,m)
            IndustrialHistory(vm,m)
            if (com.mydtf.client.BuildConfig.ADMIN) {
                SectionTitle("إنتاج الآلة")
                LuxCard(Modifier.fillMaxWidth()) {
                    Text("آخر 7 أيام", color = Lux.Muted)
                    Text(m2(m.meters7d), style = MaterialTheme.typography.headlineSmall, color = Lux.GoldLight)
                    Text("إنتاج اليوم: ${m2(m.metersToday)} · هدر: ${m2(m.wasteToday)}", color = Lux.Muted)
                }
                SectionTitle("إدارة الآلة")
            }
            if (com.mydtf.client.BuildConfig.ADMIN && onEdit != null) GhostButton("تعديل الآلة (الاسم، العرض، الموديل)", { onEdit(m) }, Modifier.fillMaxWidth())
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (m.status == "down" || m.status == "maintenance")
                    GoldButton("عادت للعمل", modifier = Modifier.weight(1f), onClick = { vm.act(onDone = { err = it }) { Pro.machineStatus(id, "idle", null) } })
                else GhostButton("صيانة", { mode = "maintenance" }, Modifier.weight(1f), Icons.Rounded.Build)
                GhostButton("عطل", { mode = "down" }, Modifier.weight(1f), Icons.Rounded.Warning)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                GhostButton("تركيب رولو", { mode = "roll" }, Modifier.weight(1f), Icons.Rounded.Refresh)
                GhostButton("هدر", { mode = "waste" }, Modifier.weight(1f), Icons.Rounded.ContentCut)
            }
            when (mode) {
                "maintenance", "down" -> {
                    Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(6.dp)){
                        listOf("الحبر","رأس الطباعة","الفيلم","الحرارة","الاتصال","تنظيف","أخرى").forEach{t->TextButton(onClick={faultType=t}){Text(t,color=if(faultType==t)Lux.GoldLight else Lux.Muted)}}
                    }
                    LuxField(note, { note = it }, "وصف المشكلة")
                    GoldButton("تأكيد", enabled = note.isNotBlank(), modifier = Modifier.fillMaxWidth(),
                        onClick = { vm.act(onDone = { e -> err = e; if (e == null) { mode = ""; note = "" } }) { Pro.machineStatus(id, mode, "$faultType: $note") } })
                }
                "roll" -> {
                    Text(if (m.rollCode != null) "الرولو ${m.rollCode} الحالي سيُعتبر منتهياً، ويُركَّب أقدم رولو من المخزون." else "يُركَّب أقدم رولو من المخزون.", color = Lux.Muted)
                    GoldButton("تركيب الرولو التالي", modifier = Modifier.fillMaxWidth(), onClick = { vm.act(onDone = { e -> err = e; if (e == null) mode = "" }) { Pro.mountRoll(id) } })
                }
                "waste" -> {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf("0.5", "1", "2").forEach { v -> GhostButton("$v م", { meters = v }, Modifier.weight(1f)) }
                    }
                    LuxField(meters, { meters = it }, "الأمتار", keyboard = KeyboardType.Decimal)
                    LuxField(note, { note = it }, "السبب (تجربة، خطأ، تنظيف...)")
                    val v = meters.replace(',', '.').toDoubleOrNull() ?: 0.0
                    GoldButton("تسجيل الهدر · ${m.name}", enabled = v.isFinite() && v > 0 && v<=500 && !vm.busy, modifier = Modifier.fillMaxWidth(),
                        onClick = { vm.act(onDone = { e -> err = e; if (e == null) { mode = ""; meters = ""; note = "" } }) { Pro.waste(v, note.ifBlank { null }, id) } })
                }
            }
            err?.let { Text(it, color = Lux.Danger) }
            Spacer(Modifier.height(20.dp))
        }
    }
    if (com.mydtf.client.BuildConfig.ADMIN) {
        Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
            Column(Modifier.fillMaxSize().background(Lux.nightBrush).statusBarsPadding()) {
                Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) { Text(m.name, style = MaterialTheme.typography.titleLarge); Text("مركز مراقبة الآلة", color = Lux.Muted) }
                    TextButton(onClick = onClose) { Text("رجوع", color = Lux.GoldLight) }
                }
                Box(Modifier.weight(1f)) { detail() }
            }
        }
    } else ModalBottomSheet(onDismissRequest = onClose, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = Lux.Night2) { detail() }
}

@Composable
fun MachinesScreen(vm: ProViewModel,initialId:String?=null,onOpened:()->Unit={}) {
    var sheet by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(initialId){if(initialId!=null){sheet=vm.board.firstOrNull{it.id==initialId}?.id;onOpened()}}
    var form by remember { mutableStateOf<Machine?>(null) }
    var adding by remember { mutableStateOf(false) }
    LazyColumn(contentPadding = PaddingValues(16.dp, 4.dp, 16.dp, 24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (com.mydtf.client.BuildConfig.ADMIN) item { GoldButton("إضافة آلة", onClick = { adding = true }, modifier = Modifier.fillMaxWidth()) }
        if (vm.role != "printer") item { UnlinkedJobsCard(vm) }
        if (vm.board.isEmpty()) item { EmptyState(Icons.Rounded.Build, "لا توجد آلات", if (com.mydtf.client.BuildConfig.ADMIN) "أضف أول آلة بالزر أعلاه" else if(vm.role=="printer") "بانتظار تعيين المدير" else "تُضاف الآلات من الموقع الإداري") }
        itemsIndexed(vm.board, key = { _, m -> m.id }) { i, m ->
            Column(Modifier.staggerIn(i),verticalArrangement=Arrangement.spacedBy(12.dp)) {
                if(vm.role=="printer")SectionTitle("LIVE PRINTING · V7")
                MachineCard(m,big=vm.role=="printer",px=vm.pxCard(m)){sheet=m.id}
                if(vm.role=="printer"){
                    IndustrialLiveDetails(vm,m)
                    GhostButton("سجل الطباعة والصيانة وتفاصيل الآلة",{sheet=m.id},Modifier.fillMaxWidth())
                }
            }
        }
    }
    sheet?.let { MachineSheet(vm, it, onEdit = { m -> sheet = null; form = m }) { sheet = null } }
    if (adding || form != null) MachineFormDialog(vm, form) { adding = false; form = null }
}

// =========================== Bureau du designer ===========================
@Composable
fun DesignerDesk(vm: ProViewModel,initialId:String?=null,onOpened:()->Unit={}) {
    var query by remember { mutableStateOf("") }
    var oldest by remember { mutableStateOf(true) }
    val all = vm.work.filter { it.status == "in_design" }
    val pool = vm.work.filter { it.status == "new" }.sortedBy { it.createdAt }
    val (poolMsg, showPool) = rememberSnack()
    val todo = all.filter { query.isBlank() || com.mydtf.core.TitaniumRules.matches(query,it.code.toString(),it.clientName) }
        .let { if(oldest)it.sortedBy{it.updatedAt} else it.sortedByDescending{it.updatedAt} }
    val today = java.time.LocalDate.now()
    val sent = vm.work.filter { it.status != "in_design" && parseTs(it.updatedAt)?.toLocalDate() == today }
    var open by remember { mutableStateOf<WorkOrder?>(null) }
    LaunchedEffect(initialId){if(initialId!=null){open=all.firstOrNull{it.id==initialId};onOpened()}}
    LaunchedEffect(vm.tick) { Thumbs.load((todo + pool).map { it.id }) }
    Box(Modifier.fillMaxSize()) {
    LazyColumn(contentPadding = PaddingValues(16.dp, 4.dp, 16.dp, 24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item {
            LuxCard(Modifier.fillMaxWidth(), highlight = true) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    val total = sent.size + all.size
                    Box(Modifier.size(84.dp), contentAlignment = Alignment.Center) {
                        androidx.compose.material3.CircularProgressIndicator(
                            progress = { if (total == 0) 0f else sent.size.toFloat() / total }, modifier = Modifier.size(84.dp), color = Lux.Gold, trackColor = Lux.Surface2, strokeWidth = 8.dp)
                        Text("${sent.size}/$total", fontWeight = FontWeight.ExtraBold)
                    }
                    Spacer(Modifier.width(14.dp))
                    Column {
                        Text("تقدّم اليوم", style = MaterialTheme.typography.titleLarge)
                        Text("أرسلت ${sent.size} ملف (${m2(sent.sumOf { it.billedMeters })}) · بقي ${all.size}", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }
        item { SectionTitle("طلبيات متاحة · ${pool.size}")
            Text("أول من يأخذ الطلبية تصبح باسمه، ولا يستطيع غيره أخذها.", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
        }
        if (pool.isEmpty()) item { Text("لا توجد طلبيات متاحة الآن", color = Lux.Muted) }
        itemsIndexed(pool, key = { _, o -> "p" + o.id }) { i, o ->
            LuxCard(Modifier.fillMaxWidth().staggerIn(i)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("طلبية ${o.code}", style = MaterialTheme.typography.titleMedium)
                        BinLocation(o.bins)
                        Text("${o.clientName ?: ""} · منذ ${dur(minsSince(o.createdAt))}", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                    }
                    CallChip(o.clientPhone)
                    if (o.returnReason != null) Text("أرجعه الطابع", color = Color(0xFFFB923C), style = MaterialTheme.typography.labelMedium)
                }
                Spacer(Modifier.height(10.dp)); ThumbStrip(o.id, 62)
                o.returnReason?.let { Text(it, color = Color(0xFFFB923C), style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 6.dp)) }
                o.clientNote?.let { Text(it, color = Lux.GoldLight, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 6.dp)) }
                Spacer(Modifier.height(10.dp))
                WorkConfirmation(vm,o)
                GoldButton(if(o.needsConfirmation)"أكّد مع الزبون أولاً" else "آخذ هذه الطلبية", icon = Icons.Rounded.CheckCircle, enabled = !vm.busy && !o.needsConfirmation, modifier = Modifier.fillMaxWidth(),
                    onClick = { vm.act(onDone = { e -> showPool(e ?: "الطلبية ${o.code} عندك الآن"); if (e == null) open = o.copy(status = "in_design", designerId = Pro.uid) }) { Pro.claim(o.id) } })   // designer : dtf_claim_order (pas la réservation imprimeur)
            }
        }
        item { SectionTitle("طلبياتي قيد التصميم · ${all.size}")
            LuxField(query,{query=it},"بحث برقم الطلبية أو اسم الزبون")
            TextButton(onClick={oldest=!oldest}){Text(if(oldest)"الأقدم أولاً" else "الأحدث أولاً")}
        }
        if (todo.isEmpty()) item { EmptyState(Icons.Rounded.CheckCircle, if (all.isEmpty()) "لا توجد ملفات" else "لا توجد نتائج", if (all.isEmpty()) "ستظهر الملفات الجديدة هنا مباشرة" else "جرّب البحث برقم آخر أو امسح البحث") }
        itemsIndexed(todo, key = { _, o -> o.id }) { i, o ->
            val w = minsSince(o.updatedAt)
            val c = when { w > 240 -> Lux.Danger; w > 120 -> Color(0xFFFBBF24); else -> Lux.Success }
            LuxCard(Modifier.fillMaxWidth().staggerIn(i), onClick = { open = o }) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("طلبية ${o.code}", style = MaterialTheme.typography.titleMedium)
                        BinLocation(o.bins)
                        Text("${o.clientName ?: ""} · تقديري ${com.mydtf.core.ltr("%.1f".format(o.estimatedLengthCm))} سم", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                    }
                    CallChip(o.clientPhone)
                    Box(Modifier.size(52.dp), contentAlignment = Alignment.Center) {
                        androidx.compose.material3.CircularProgressIndicator(progress = { (w / 240f).coerceIn(0f, 1f) }, modifier = Modifier.size(52.dp), color = c, trackColor = Lux.Surface2, strokeWidth = 5.dp)
                        Text(dur(w), style = MaterialTheme.typography.labelSmall, color = c)
                    }
                }
                Spacer(Modifier.height(10.dp)); ThumbStrip(o.id, 62)
                o.clientNote?.let { Text(it, color = Lux.GoldLight, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 6.dp)) }
            }
        }
    }
    Snack(poolMsg, Modifier.align(Alignment.BottomCenter))
    }
    open?.let { DesignSheet(vm, it) { open = null } }
}

/** Boutons de téléchargement des fichiers prêts (stockés dans R2). */
@Composable
fun ReadyFilesRow(orderId: String, code: Long? = null) {
    var workflow by remember(orderId){ mutableStateOf<ProductionWorkflow?>(null) }
    var workflowError by remember(orderId){ mutableStateOf(false) }
    var showWorkflow by remember(orderId){mutableStateOf(false)}
    TextButton(onClick={showWorkflow=!showWorkflow}){Text(if(showWorkflow)"إخفاء نسخ الإنتاج" else "عرض نسخ الإنتاج")}
    LaunchedEffect(orderId,showWorkflow){if(showWorkflow){workflowError=false;try{workflow=Pro.productionWorkflow(orderId)}catch(e:kotlinx.coroutines.CancellationException){throw e}catch(_:Exception){workflowError=true}}}
    if(showWorkflow&&workflowError) Text("تعذر تحميل سجل ملفات الإنتاج؛ تحقق من Windows", color=Lux.GoldLight, style=MaterialTheme.typography.bodySmall)
    if(showWorkflow&&workflow?.active==false) Text("لا توجد نسخ إنتاج محفوظة بعد",color=Lux.Muted,style=MaterialTheme.typography.bodySmall)
    if(showWorkflow&&workflow?.active==true){
      Text("ملفات الإنتاج · NEXUS",fontWeight=FontWeight.Bold)
      workflow?.files?.filter { it.state=="published" }?.forEach { f ->
        Text("V${f.version} · ${f.name}",color=Lux.Muted,style=MaterialTheme.typography.bodySmall)
        f.reason?.let { Text(it,color=Lux.GoldLight,style=MaterialTheme.typography.bodySmall) }
        Text(if(f.downloaded) "محفوظ على ${f.host ?: "Windows"}" else "التنزيل اليدوي من Windows فقط",color=Lux.GoldLight,style=MaterialTheme.typography.bodySmall)
      }
    }
    val ready = Thumbs.imgs[orderId].orEmpty().filter { it.isReady }
    ready.forEach { im ->
        Text(im.fileName ?: im.ext, fontWeight=FontWeight.Bold)
        if (!im.pcHost.isNullOrBlank()) Text("تم حفظ الملف على الحاسوب: "+im.pcHost, color=Lux.Muted, style=MaterialTheme.typography.bodySmall)
        else Text("تنزيل الملف الأصلي يدوياً من برنامج Windows فقط",color=Lux.GoldLight,style=MaterialTheme.typography.bodySmall)
    }
}

/** L'imprimeur renvoie un fichier non valide aux designers, avec le motif. */
@Composable
fun ReturnToDesign(vm: ProViewModel, o: WorkOrder, onDone: (String?) -> Unit) {
    var openForm by remember(o.id) { mutableStateOf(false) }
    TextButton(onClick = { openForm = !openForm }) { Text("الملف غير صالح؟", color = Lux.Muted) }
    if (openForm) {
        Text("يجب رفع الملف الأصلي وسبب الرفض قبل إرساله للمصمم. استعمل برنامج Windows أو الموقع الإداري. رقم الطلبية يبقى نفسه.",color=Lux.GoldLight,style=MaterialTheme.typography.bodySmall)
        val uri=androidx.compose.ui.platform.LocalUriHandler.current
        GhostButton("فتح الموقع الإداري", { uri.openUri("https://mydtf-admin.pages.dev") }, Modifier.fillMaxWidth())
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DesignSheet(vm: ProViewModel, o: WorkOrder, onClose: () -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val imgs = Thumbs.imgs[o.id].orEmpty()
    var len by remember { mutableStateOf("") }
    var err by remember { mutableStateOf<String?>(null) }
    var dl by remember { mutableStateOf<String?>(null) }
    var ok by remember { mutableStateOf(false) }
    val result = remember(imgs) {
        if (!com.mydtf.client.BuildConfig.ADMIN || imgs.isEmpty()) null else runCatching { NestingEngine(58.0, 0.3, true).nest(imgs.mapIndexed { i, im -> NestItem("$i", im.widthCm, im.heightCm, im.quantity) }) }.getOrNull()
    }
    LaunchedEffect(result) { if (len.isEmpty() && result != null) len = "%.1f".format(java.util.Locale.US, result.lengthCm) }
    ModalBottomSheet(onDismissRequest = onClose, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = Lux.Night2) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(16.dp).navigationBarsPadding(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("طلبية ${o.code}", style = MaterialTheme.typography.headlineSmall)
            o.clientNote?.let { Text("ملاحظة الزبون: $it", color = Lux.GoldLight) }
            result?.let { r ->
                Text("ترتيب مقترح · ${com.mydtf.core.ltr("%.1f".format(r.lengthCm))} سم · امتلاء ${com.mydtf.core.ltr("${(r.fillRatio * 100).toInt()}%")}", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                FilmPreview(r, { previewPalette[(it.toIntOrNull() ?: 0) % previewPalette.size] }, { "${(it.toIntOrNull() ?: 0) + 1}" }, height = 300.dp)
            }
            if (!com.mydtf.client.BuildConfig.ADMIN) {
                Text("ملفات الطلبية الأصلية · التصميم وفحص الجودة في Photoshop على الكمبيوتر",color=Lux.Muted)
                WorkforceTimer(vm,o.id)
            }
            imgs.forEachIndexed { i, im ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(70.dp).clip(RoundedCornerShape(12.dp)).background(Lux.Surface2)) {
                        AsyncImage(Thumbs.urls[im.thumbPath ?: im.storagePath], null, contentScale = ContentScale.Fit, modifier = Modifier.fillMaxSize().padding(3.dp))
                    }
                    Spacer(Modifier.width(10.dp))
                    Column(Modifier.weight(1f)) {
                        Text("صورة ${i + 1}", fontWeight = FontWeight.Bold)
                        Text(com.mydtf.client.ui.sizeCm("%.1f".format(im.widthCm), "%.1f".format(im.heightCm)) + " × ${im.quantity}", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
            if (imgs.isEmpty()) Text("بانتظار تحميل الملفات الأصلية",color=Lux.Muted)
            o.returnReason?.let { Text("أرجعه الطابع: $it", color = Color(0xFFFB923C)) }
            ReadyFilesRow(o.id, o.code)
            val clip = androidx.compose.ui.platform.LocalClipboardManager.current
            TextButton(onClick = { clip.setText(androidx.compose.ui.text.AnnotatedString(("MD${o.code} " + (o.clientName ?: "")).trim())); err = null; dl = "نُسخ اسم الملف: MD${o.code}" }) {
                Text("نسخ اسم الملف (MD${o.code}) — احفظ اللوحة بهذا الاسم ليتعرّف عليها PrintExp", color = Lux.GoldLight, style = MaterialTheme.typography.bodySmall)
            }
            GhostButton(dl ?: "تحميل كل الصور الأصلية", {
                scope.launch {
                    val clientFolder=try{Pro.downloadClientName(o.id)}catch(e:kotlinx.coroutines.CancellationException){throw e}catch(e:Exception){dl="تعذر تحديد اسم الزبون";return@launch}
                    var n = 0
                    imgs.forEachIndexed { i, im ->
                        dl = "تحميل ${i + 1}/${imgs.size}..."
                        if (!im.isReady) runCatching {
                            val bytes = Pro.download(im.storagePath)
                            val name = Pro.printName(o.code, im.fileName?.substringBeforeLast('.')?.ifBlank{null}?:clientFolder, (im.fileName?:im.storagePath).substringAfterLast('.',"jpg"), i, if(im.fileName.isNullOrBlank())imgs.size else 1)
                            val cv = ContentValues().apply {
                                put(MediaStore.MediaColumns.DISPLAY_NAME, name)
                                put(MediaStore.MediaColumns.MIME_TYPE, if (name.endsWith(".png", true)) "image/png" else "image/jpeg")
                                if (Build.VERSION.SDK_INT >= 29) put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/MyDTF/"+Pro.safeClientFolder(clientFolder))
                            }
                            ctx.contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, cv)?.let { uri -> ctx.contentResolver.openOutputStream(uri)?.use { it.write(bytes) }; n++ }
                        }
                    }
                    dl = "حُفظت $n صورة في Pictures/MyDTF/"+Pro.safeClientFolder(clientFolder)
                }
            }, Modifier.fillMaxWidth(), Icons.Rounded.Download)
            LuxField(len, { len = it }, "الطول الحقيقي بعد فوتوشوب (سم)", keyboard = KeyboardType.Decimal)
            if (!com.mydtf.client.BuildConfig.ADMIN) Text("أدخل القياس الحقيقي بعد إنهاء التصميم على الكمبيوتر، ثم أرسل الطلبية للطباعة.",color=Lux.Muted,style=MaterialTheme.typography.bodySmall)
            val L = len.replace(',', '.').toDoubleOrNull() ?: 0.0
            err?.let { Text(it, color = Lux.Danger) }
            if(o.orderKind=="design"||!o.returnReason.isNullOrBlank()){
                Text("ارفع الملف النهائي بعد Photoshop وأرسله للطباعة من برنامج Windows أو الموقع الإداري. لا يكفي إدخال الطول وحده.",color=Lux.GoldLight,style=MaterialTheme.typography.bodySmall)
                val uri=androidx.compose.ui.platform.LocalUriHandler.current
                GhostButton("فتح الموقع الإداري", { uri.openUri("https://mydtf-admin.pages.dev") }, Modifier.fillMaxWidth())
            }else{
                GoldButton("جاهز للطباعة", icon = Icons.Rounded.CheckCircle, success = ok, enabled = L > 0 && !o.needsConfirmation, loading = vm.busy && !ok, modifier = Modifier.fillMaxWidth(),
                    onClick = { vm.act(onDone = { e -> err = e; if (e == null) { ok = true; scope.launch { kotlinx.coroutines.delay(900); onClose() } } }) { Pro.designDone(o.id, L) } })
            }
            if (o.status == "in_design") {
                var why by remember { mutableStateOf("") }
                var showRelease by remember { mutableStateOf(false) }
                TextButton(onClick = { showRelease = !showRelease }) { Text("التخلي عن الطلبية", color = Lux.Muted) }
                if (showRelease) {
                    LuxField(why, { why = it }, "السبب (يصل إلى المسيّر)")
                    GhostButton("إرجاع إلى الطلبيات المتاحة", { vm.act(onDone = { e -> err = e; if (e == null) onClose() }) { Pro.release(o.id, why.trim()) } }, Modifier.fillMaxWidth())
                }
            }
            Spacer(Modifier.height(20.dp))
        }
    }
}
