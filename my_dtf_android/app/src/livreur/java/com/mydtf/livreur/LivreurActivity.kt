package com.mydtf.livreur

import com.mydtf.client.ui.components.LiquidAlertDialog
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import com.mydtf.client.ui.components.PasswordMotionOverlay
import com.mydtf.client.ui.components.rememberPasswordMotion
import com.mydtf.client.ui.components.isPasswordRejected
import androidx.compose.ui.platform.LocalFocusManager
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.Call
import androidx.compose.material.icons.rounded.Chat
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.CloudOff
import androidx.compose.material.icons.rounded.Directions
import androidx.compose.material.icons.rounded.Inventory2
import androidx.compose.material.icons.rounded.LocalShipping
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Mail
import androidx.compose.material.icons.rounded.Map
import androidx.compose.material.icons.rounded.Payments
import androidx.compose.material.icons.rounded.PersonPinCircle
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.QrCodeScanner
import androidx.compose.material.icons.rounded.Verified
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.mydtf.client.data.Supa
import com.mydtf.client.data.friendlyError
import com.mydtf.client.ui.components.GhostButton
import com.mydtf.client.ui.components.GoldButton
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.components.LuxField
import com.mydtf.client.ui.theme.Lux
import com.mydtf.client.ui.theme.MyDtfTheme
import com.mydtf.core.formatDa
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.providers.builtin.Email
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.postgrest
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.*
import java.time.LocalDate
import java.time.ZoneId

// ---------------- Données ----------------
@Serializable
data class Delivery(
    val id: String, val code: Long, val status: String,
    @SerialName("courier_state") val state: String? = null,
    val name: String? = null, val phone: String? = null, val wilaya: String? = null, val commune: String? = null, val address: String? = null,
    @SerialName("billed_meters") val meters: Double = 0.0,
    @SerialName("to_collect") val toCollect: Double = 0.0,
    @SerialName("delivery_fee") val deliveryFee: Double = 0.0,
    val total: Double = 0.0, val paid: Double = 0.0,
    val collected: Double? = null, val note: String? = null,
    @SerialName("done_at") val doneAt: String? = null,
    @SerialName("postponed_to") val postponedTo: String? = null,
    @SerialName("fail_reason") val failReason: String? = null,
    val attempts: Int = 0, val verified: Boolean = false, val service: String? = null,
    val group: String? = null,
    @kotlinx.serialization.Transient val label: String? = null,
    @kotlinx.serialization.Transient val members: List<Delivery> = emptyList(),
)

/** Commandes du même bon commun (même client, même adresse) : un seul colis dans la tournée. */
fun mergeGroups(list: List<Delivery>): List<Delivery> {
    val out = mutableListOf<Delivery>(); val seen = mutableSetOf<String>()
    for (o in list) {
        val g = o.group
        if (g == null) { out += o; continue }
        if (!seen.add(g)) continue
        val ms = list.filter { it.group == g }.sortedBy { it.code }
        if (ms.size < 2 || ms.map { it.state }.toSet().size > 1 || ms.map { it.postponedTo }.toSet().size > 1) { out += ms; continue }
        val lead = ms.first()
        out += lead.copy(
            label = ms.joinToString(" + ") { "MD" + it.code },
            toCollect = ms.sumOf { it.toCollect }, deliveryFee = ms.sumOf { it.deliveryFee },
            total = ms.sumOf { it.total }, paid = ms.sumOf { it.paid }, meters = ms.sumOf { it.meters },
            note = ms.mapNotNull { it.note?.takeIf { n -> n.isNotBlank() } }.joinToString(" | ").ifBlank { null },
            attempts = ms.maxOf { it.attempts }, members = ms)
    }
    return out
}
private fun Delivery.all(): List<Delivery> = members.ifEmpty { listOf(this) }
private val Delivery.title: String get() = label ?: "MD$code"

@Serializable data class Settlement(val amount: Double, val note: String? = null, @SerialName("created_at") val createdAt: String)
@Serializable data class Handover(val id: Long, val amount: Double, val note: String? = null, val status: String, @SerialName("created_at") val createdAt: String)
@Serializable data class DayRow(val day: String, val delivered: Int = 0, val collected: Double = 0.0, val handed: Double = 0.0)

@Serializable
data class MyRound(
    val name: String? = null, val balance: Double = 0.0,
    @SerialName("pending_handover") val pendingHandover: Double = 0.0,
    @SerialName("today_delivered") val todayDelivered: Int = 0,
    @SerialName("today_collected") val todayCollected: Double = 0.0,
    @SerialName("today_handed") val todayHanded: Double = 0.0,
    @SerialName("week_delivered") val weekDelivered: Int = 0,
    @SerialName("week_failed") val weekFailed: Int = 0,
    @SerialName("success_rate") val successRate: Double? = null,
    val orders: List<Delivery> = emptyList(), val history: List<Delivery> = emptyList(), val settlements: List<Settlement> = emptyList(),
    val handovers: List<Handover> = emptyList(), val days: List<DayRow> = emptyList(),
)

@Serializable private data class Me(val id: String, val role: String, val active: Boolean = true)

/** Action en attente de réseau (mode hors ligne). */
@Serializable data class PendingStep(val order: String, val code: Long, val step: String, val amount: Double? = null, val reason: String? = null, val pin: String? = null, val date: String? = null)

private object Courier {
    private val sb get() = Supa.client
    val uid get() = sb.auth.currentUserOrNull()?.id
    suspend fun signIn(email: String, pass: String) {
        sb.auth.signInWith(Email) { this.email = email.trim(); password = pass }
        val owner=uid?:error("Session unavailable")
        check(com.mydtf.client.data.ClientSharedReads.awaitSession()&&uid==owner){"Session unavailable"}
        val me = sb.from("dtf_profiles").select { filter { eq("id", owner) } }.decodeSingleOrNull<Me>()
        check(uid==owner){"Session changed"}
        if (me == null || me.role != "courier" || !me.active) { sb.auth.signOut(); throw IllegalStateException("هذا التطبيق خاص بموزّعي الورشة") }
    }
    suspend fun my(): MyRound = sb.postgrest.rpc("dtf_courier_my").decodeAs()
    suspend fun payroll(from:String,to:String):JsonObject=sb.postgrest.rpc("dtf_payroll_my_preview",buildJsonObject{put("p_from",from);put("p_to",to)}).decodeAs()
    suspend fun slips():JsonArray=sb.postgrest.rpc("dtf_payroll_my_slips").decodeAs()
    suspend fun step(p: PendingStep) {
        sb.postgrest.rpc("dtf_courier_step", buildJsonObject {
            put("p_order", p.order); put("p_step", p.step); put("p_amount", p.amount); put("p_reason", p.reason); put("p_code", p.pin); put("p_date", p.date)
        })
    }
    suspend fun handover(amount: Double, note: String?) { sb.postgrest.rpc("dtf_courier_handover_request", buildJsonObject { put("p_amount", amount); put("p_note", note) }) }
    suspend fun signOut() = runCatching { sb.auth.signOut() }
}

/** File d'attente hors ligne, gardée sur le téléphone. */
private object Outbox {
    private const val KEY = "courier_outbox"
    private fun prefs(c: Context) = c.getSharedPreferences("mydtf_courier", Context.MODE_PRIVATE)
    fun all(c: Context): List<PendingStep> = runCatching { Json.decodeFromString<List<PendingStep>>(prefs(c).getString(KEY, "[]") ?: "[]") }.getOrDefault(emptyList())
    fun save(c: Context, l: List<PendingStep>) = prefs(c).edit().putString(KEY, Json.encodeToString(l)).apply()
    fun add(c: Context, p: PendingStep) = save(c, all(c).filterNot { it.order == p.order && it.step == p.step } + p)
}

private fun isOffline(e: Throwable): Boolean {
    var t: Throwable? = e
    while (t != null) {
        if (t is java.io.IOException || t.javaClass.simpleName.contains("HttpRequestException") || t.javaClass.simpleName.contains("Timeout")) return true
        t = t.cause
    }
    return false
}

private fun dz(v: Double) = formatDa(v)
private fun f0(v: Double) = if (v % 1.0 == 0.0) "%.0f".format(java.util.Locale.US, v) else "%.2f".format(java.util.Locale.US, v)
private fun today() = LocalDate.now(ZoneId.of("Africa/Algiers"))
private fun waNumber(phone: String): String { val d = phone.filter { it.isDigit() }; return if (d.startsWith("0")) "213" + d.drop(1) else d }

class LivreurActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(SystemBarStyle.dark(Lux.Night.toArgb()), SystemBarStyle.dark(Lux.Night.toArgb()))
        setContent { MyDtfTheme { com.mydtf.client.update.UpdateHost { LivreurRoot() } } }
    }
}

@Composable
private fun LivreurRoot() {
    var ready by remember { mutableStateOf(false) }
    var logged by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        runCatching { Supa.client.auth.awaitInitialization() }
        logged = Courier.uid != null
        ready = true
    }
    Box(Modifier.fillMaxSize().background(Lux.nightBrush)) {
        when {
            !ready -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { com.mydtf.client.ui.components.BrandLogo(120.dp) }
            !logged -> Login { logged = true }
            else -> Round { logged = false }
        }
    }
}

// ---------------- Connexion ----------------
@Composable
private fun Login(onDone: () -> Unit) {
    val passwordMotion = rememberPasswordMotion()
    val focus = LocalFocusManager.current
    val scope = rememberCoroutineScope()
    var email by remember { mutableStateOf("") }
    var pass by remember { mutableStateOf("") }
    var err by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    Box(Modifier.fillMaxSize()) {
    Column(Modifier.fillMaxSize().statusBarsPadding().imePadding().padding(24.dp), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
        com.mydtf.client.ui.components.BrandLogo(100.dp)
        Spacer(Modifier.height(18.dp))
        Text("debieb Graphic Livreur", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.ExtraBold)
        Text("تطبيق موزّعي الورشة", color = Lux.Muted)
        Spacer(Modifier.height(26.dp))
        LuxCard(Modifier.widthIn(max = 460.dp).fillMaxWidth()) {
            LuxField(email, { email = it }, "البريد الإلكتروني", leading = Icons.Rounded.Mail, keyboard = KeyboardType.Email, modifier = Modifier.fillMaxWidth())
            Spacer(Modifier.height(8.dp))
            LuxField(pass, { if (!busy) pass = it }, "كلمة السر", leading = Icons.Rounded.Lock, keyboard = KeyboardType.Password, visual = PasswordVisualTransformation(), modifier = passwordMotion.fieldModifier())
            err?.let { Text(it, color = Lux.Danger, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 8.dp)) }
            Spacer(Modifier.height(14.dp))
            GoldButton("دخول", {
                focus.clearFocus(force = true)
                scope.launch {
                    busy = true; err = null
                    try { Courier.signIn(email, pass); passwordMotion.play(true); onDone() }
                    catch (e: CancellationException) { throw e }
                    catch (e: Exception) {
                        err = e.message?.takeIf { it.startsWith("هذا التطبيق") } ?: friendlyError(e)
                        if (isPasswordRejected(e)) passwordMotion.play(false)
                    }
                    finally { busy = false }
                }
            }, Modifier.fillMaxWidth(), enabled = !busy && email.contains('@') && pass.length >= 6, loading = busy)
        }
    }
    PasswordMotionOverlay(passwordMotion, Modifier.matchParentSize())
    }
}

// ---------------- Tournée ----------------
@Composable
private fun Round(onOut: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var data by remember { mutableStateOf<MyRound?>(null) }
    var err by remember { mutableStateOf<String?>(null) }
    var info by remember { mutableStateOf<String?>(null) }
    var tab by remember { mutableIntStateOf(0) }
    var reload by remember { mutableIntStateOf(0) }
    var busyId by remember { mutableStateOf<String?>(null) }
    var deliverFor by remember { mutableStateOf<Delivery?>(null) }
    var failFor by remember { mutableStateOf<Delivery?>(null) }
    var scanned by remember { mutableStateOf<Delivery?>(null) }
    var handoverOpen by remember { mutableStateOf(false) }
    var outbox by remember { mutableStateOf(Outbox.all(context)) }

    fun scanCode(onCode: (String) -> Unit) {
        runCatching {
            com.google.mlkit.vision.codescanner.GmsBarcodeScanning.getClient(context).startScan()
                .addOnSuccessListener { b -> onCode(b.rawValue ?: "") }
                .addOnFailureListener { err = "تعذّر فتح الماسح" }
        }.onFailure { err = "تعذّر فتح الماسح" }
    }

    // Envoie une étape ; sans réseau, elle est gardée et renvoyée automatiquement.
    // Plusieurs commandes d'un même bon : chaque étape est envoyée pour chacune.
    fun sendMany(o: Delivery, steps: List<PendingStep>, ok: String) = scope.launch {
        busyId = o.id
        var offline = false; var failed = false
        for (p in steps) {
            try { Courier.step(p) }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) {
                if (isOffline(e)) { Outbox.add(context, p); outbox = Outbox.all(context); offline = true }
                else { err = (if (steps.size > 1) "MD${p.code}: " else "") + friendlyError(e); failed = true; break }
            }
        }
        if (offline) { info = "لا توجد شبكة — حُفظت العملية وستُرسل تلقائياً"; if (!failed) err = null }
        else if (!failed) { err = null; info = ok }
        runCatching { data = Courier.my() }
        busyId = null
    }
    fun send(o: Delivery, p: PendingStep, ok: String) = sendMany(o, listOf(p), ok)

    // Scan du bon collé sur la commande (QR « MD125 ») : prise en charge automatique si elle attend d'être récupérée.
    fun scanOrder() = scanCode { raw ->
        val code = Regex("MD\\s*0*(\\d+)", RegexOption.IGNORE_CASE).find(raw)?.groupValues?.get(1)?.toLongOrNull()
        val o = data?.orders?.firstOrNull { it.code == code } ?: data?.history?.firstOrNull { it.code == code }
        when {
            o == null -> err = if (code == null) "كود غير معروف" else "الطلبية MD$code ليست مُسندة إليك"
            o.state == "assigned" -> {
                val ms = o.group?.let { g -> data?.orders?.filter { it.group == g && it.state == "assigned" } }?.takeIf { it.size > 1 } ?: listOf(o)
                sendMany(o, ms.map { PendingStep(it.id, it.code, "pick") }, "✓ سُجّلت ${ms.joinToString(" + ") { "MD" + it.code }} عليك — في الطريق")
            }
            else -> { scanned = o; err = null }
        }
    }

    var foreground by remember { mutableStateOf(true) }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    DisposableEffect(lifecycle) {
        val o = LifecycleEventObserver { _, e -> if (e == Lifecycle.Event.ON_START) { foreground = true; reload++ } else if (e == Lifecycle.Event.ON_STOP) foreground = false }
        lifecycle.addObserver(o); onDispose { lifecycle.removeObserver(o) }
    }
    com.mydtf.client.push.PersonalPushEffect(Courier.uid, "courier")
    LaunchedEffect(reload, foreground) {
        if (!foreground) return@LaunchedEffect
        while (isActive) {
            // 1) renvoyer ce qui a été fait sans réseau
            val pending = Outbox.all(context)
            if (pending.isNotEmpty()) {
                val left = mutableListOf<PendingStep>()
                for (p in pending) {
                    try { Courier.step(p) }
                    catch (e: CancellationException) { throw e }
                    catch (e: Exception) { if (isOffline(e)) left += p else err = "MD${p.code}: " + friendlyError(e) }
                }
                Outbox.save(context, left); outbox = left
                if (left.isEmpty()) info = "✓ أُرسلت العمليات المحفوظة"
            }
            // 2) actualiser
            try { data = com.mydtf.client.data.retryRead { Courier.my() }; if (err?.startsWith("MD") != true) err = null }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { if (!isOffline(e) || data == null) err = friendlyError(e) }
            delay(if (err == null) 30_000L else 8000L)
        }
    }

    Column(Modifier.fillMaxSize()) {
        Row(Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 18.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(44.dp).clip(CircleShape).background(Lux.goldBrush), contentAlignment = Alignment.Center) { Icon(Icons.Rounded.LocalShipping, null, tint = Lux.OnAccent) }
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text(data?.name ?: "…", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                Text("موزّع الورشة", style = MaterialTheme.typography.labelSmall, color = Lux.Muted)
            }
            RoundIcon(Icons.Rounded.QrCodeScanner, "مسح الوصل") { scanOrder() }
            Spacer(Modifier.width(6.dp))
            RoundIcon(Icons.Rounded.Refresh, "تحديث") { reload++ }
            Spacer(Modifier.width(6.dp))
            RoundIcon(Icons.AutoMirrored.Rounded.Logout, "خروج", Lux.Danger) { scope.launch { Courier.signOut(); onOut() } }
        }

        LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(16.dp, 0.dp, 16.dp, 28.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item { MoneyCard(data) }
            if (outbox.isNotEmpty()) item {
                Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Color(0x33FBBF24)).padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Rounded.CloudOff, null, tint = Color(0xFFFBBF24)); Spacer(Modifier.width(8.dp))
                    Text("${outbox.size} عملية بانتظار الشبكة — تُرسل تلقائياً", color = Color(0xFFFBBF24), style = MaterialTheme.typography.bodySmall)
                }
            }
            item {
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("الجولة · ${mergeGroups(data?.orders.orEmpty()).size}", "المسلّمة", "المال", "إحصائياتي", "أجري").forEachIndexed { i, t ->
                        FilterChip(selected = tab == i, onClick = { tab = i }, label = { Text(t) })
                    }
                }
            }
            info?.let { m -> item { Text(m, color = Lux.Success, style = MaterialTheme.typography.bodySmall) } }
            err?.let { e -> item { Text(e, color = Lux.Danger, style = MaterialTheme.typography.bodySmall) } }
            val d = data
            when {
                tab == 4 -> item { CourierPayroll(reload, foreground) }
                d == null -> item { Text("جارٍ التحميل…", color = Lux.Muted) }
                tab == 0 -> {
                    val t = today()
                    fun later(o: Delivery) = o.postponedTo?.let { runCatching { LocalDate.parse(it) }.getOrNull()?.isAfter(t) } == true
                    val round = mergeGroups(d.orders)
                    val urgent = round.filter { !later(it) && (it.state == "arrived" || it.state == "picked" || it.postponedTo != null) }
                    val todayList = round.filter { !later(it) && it !in urgent }
                    val postponed = round.filter { later(it) }.sortedBy { it.postponedTo }
                    if (round.isEmpty()) item { Empty("لا توجد طلبيات مسندة إليك الآن", "ستصلك إشعارات عند إسناد طلبيات جديدة") }
                    else item {
                        val stops = (urgent + todayList).sortedBy { it.commune.orEmpty() }
                        GhostButton("افتح جولة اليوم في الخريطة (${stops.size})", { openRoute(context, stops) }, Modifier.fillMaxWidth(), Icons.Rounded.Directions, enabled = stops.isNotEmpty())
                    }
                    listOf(Triple("عاجل", urgent, Color(0xFFE5675F)), Triple("اليوم", todayList.sortedBy { it.commune.orEmpty() }, Lux.GoldLight), Triple("مؤجّل", postponed, Lux.Muted)).forEach { (title, list, color) ->
                        if (list.isNotEmpty()) {
                            item(key = "h$title") { Text("$title · ${list.size}", color = color, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleSmall) }
                            items(list, key = { it.id }) { o ->
                                DeliveryCard(o, busyId == o.id,
                                    onCall = { o.phone?.let { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + it.filter { c -> c.isDigit() || c == '+' }))) } },
                                    onWhatsApp = { o.phone?.let { p -> runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/" + waNumber(p) + "?text=" + Uri.encode("السلام عليكم، أنا موزّع debieb Graphic، طلبيتك MD${o.code} معي.")))) } } },
                                    onMap = { runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=" + Uri.encode(addressOf(o))))) } },
                                    onPick = { sendMany(o, o.all().map { PendingStep(it.id, it.code, "pick") }, "✓ في الطريق — أُبلغ الزبون") },
                                    onArrive = { sendMany(o, o.all().map { PendingStep(it.id, it.code, "arrive") }, "✓ أُبلغ الزبون أنك أمام بابه") },
                                    onDeliver = { deliverFor = o },
                                    onFail = { failFor = o })
                            }
                        }
                    }
                }
                tab == 1 -> {
                    if (d.history.isEmpty()) item { Empty("لا توجد طلبيات مسلّمة بعد", "") }
                    items(d.history, key = { "h" + it.id }) { o ->
                        LuxCard(Modifier.fillMaxWidth(), padding = PaddingValues(14.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Text("MD${o.code} · ${o.name ?: ""}", style = MaterialTheme.typography.titleSmall)
                                        if (o.verified) { Spacer(Modifier.width(4.dp)); Icon(Icons.Rounded.Verified, "مؤكَّد برمز الزبون", tint = Lux.Success, modifier = Modifier.size(16.dp)) }
                                    }
                                    Text(listOfNotNull(o.commune, o.doneAt?.let { com.mydtf.client.ui.formatDate(it) }).joinToString(" · "), color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
                                }
                                Text(dz(o.collected ?: 0.0), color = Lux.Success, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
                tab == 2 -> {
                    item { CashStatement(d) { handoverOpen = true } }
                    if (d.handovers.isNotEmpty()) {
                        item { Text("طلبات تسليم المال", fontWeight = FontWeight.Bold) }
                        items(d.handovers, key = { "ho" + it.id }) { h ->
                            val (lbl, col) = when (h.status) { "confirmed" -> "مؤكَّد" to Lux.Success; "rejected" -> "مرفوض" to Lux.Danger; else -> "بانتظار تأكيد المسيّر" to Color(0xFFFBBF24) }
                            LuxCard(Modifier.fillMaxWidth(), padding = PaddingValues(14.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Column(Modifier.weight(1f)) { Text(dz(h.amount), fontWeight = FontWeight.Bold); Text(com.mydtf.client.ui.formatDate(h.createdAt) + (h.note?.let { " · $it" } ?: ""), color = Lux.Muted, style = MaterialTheme.typography.labelSmall) }
                                    Text(lbl, color = col, style = MaterialTheme.typography.labelMedium)
                                }
                            }
                        }
                    }
                    item { Text("الأيام السابقة", fontWeight = FontWeight.Bold) }
                    items(d.days.filter { it.delivered > 0 || it.collected > 0 || it.handed > 0 }, key = { "d" + it.day }) { r ->
                        LuxCard(Modifier.fillMaxWidth(), padding = PaddingValues(14.dp)) {
                            Row { Text(r.day, modifier = Modifier.weight(1f), fontWeight = FontWeight.Bold); Text("${r.delivered} طلبية", color = Lux.Muted) }
                            Row { Text("قبضت ${dz(r.collected)}", modifier = Modifier.weight(1f), color = Lux.GoldLight); Text("سلّمت ${dz(r.handed)}", color = Lux.Success) }
                        }
                    }
                    if (d.settlements.isNotEmpty()) {
                        item { Text("المال الذي استلمته الورشة مني", fontWeight = FontWeight.Bold) }
                        items(d.settlements) { s ->
                            LuxCard(Modifier.fillMaxWidth(), padding = PaddingValues(14.dp)) {
                                Row { Text(com.mydtf.client.ui.formatDate(s.createdAt) + (s.note?.let { " · $it" } ?: ""), modifier = Modifier.weight(1f)); Text(dz(s.amount), fontWeight = FontWeight.Bold) }
                            }
                        }
                    }
                }
                else -> item { Stats(d) }
            }
        }
    }

    scanned?.let { o ->
        LiquidAlertDialog(onDismissRequest = { scanned = null }, containerColor = Lux.Surface,
            title = { Text("طلبية ${o.title}") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(listOfNotNull(o.name, o.phone).joinToString(" · "), fontWeight = FontWeight.Bold)
                    Text(addressOf(o, false), color = Lux.Muted)
                    Text("المبلغ الذي تحصّله", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                    Text(dz(o.toCollect), style = MaterialTheme.typography.headlineMedium, color = Lux.GoldLight, fontWeight = FontWeight.Bold)
                    if (o.doneAt != null) Text("سُلّمت هذه الطلبية من قبل", color = Lux.Danger)
                }
            },
            confirmButton = { if (o.doneAt == null) TextButton(onClick = { scanned = null; deliverFor = o }) { Text("سلّمت الطلبية", color = Lux.GoldLight) } },
            dismissButton = { TextButton(onClick = { scanned = null }) { Text("إغلاق") } })
    }

    deliverFor?.let { o ->
        var mode by remember(o.id) { mutableIntStateOf(0) } // 0 كامل · 1 ناقص · 2 دَين
        var amount by remember(o.id) { mutableStateOf(f0(o.toCollect)) }
        var reason by remember(o.id) { mutableStateOf("") }
        var pin by remember(o.id) { mutableStateOf("") }
        LiquidAlertDialog(onDismissRequest = { deliverFor = null }, containerColor = Lux.Surface,
            title = { Text("تسليم ${o.title}") },
            text = {
                Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("المطلوب: ${dz(o.toCollect)}", color = Lux.Muted)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("كامل", "ناقص", "دَين").forEachIndexed { i, t -> FilterChip(selected = mode == i, onClick = { mode = i; amount = when (i) { 0 -> f0(o.toCollect); 2 -> "0"; else -> "" } }, label = { Text(t) }) }
                    }
                    if (mode == 1) LuxField(amount, { amount = it }, "المبلغ الذي قبضته (دج)", keyboard = KeyboardType.Decimal, modifier = Modifier.fillMaxWidth())
                    if (mode != 0) LuxField(reason, { reason = it }, if (mode == 2) "سبب الدَّين (مثال: يدفع في الورشة)" else "سبب النقص", modifier = Modifier.fillMaxWidth())
                    Text("رمز التسليم من تطبيق الزبون (يُثبت الاستلام)", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        LuxField(pin, { pin = it }, "الرمز (اختياري)", modifier = Modifier.weight(1f))
                        Spacer(Modifier.width(6.dp))
                        RoundIcon(Icons.Rounded.QrCodeScanner, "مسح رمز الزبون") { scanCode { pin = it.trim() } }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    val a = if (mode == 0) o.toCollect else amount.replace(',', '.').trim().toDoubleOrNull()
                    if (a == null || a < 0) { err = "اكتب المبلغ الذي قبضته"; return@TextButton }
                    if (a < o.toCollect - 0.001 && reason.trim().length < 2) { err = "اكتب سبب المبلغ الناقص"; return@TextButton }
                    deliverFor = null
                    val ms = o.all(); var left = a
                    val steps = ms.mapIndexed { i, m ->
                        val share = if (i == ms.lastIndex) left else minOf(left, m.toCollect); left -= share
                        PendingStep(m.id, m.code, "deliver", amount = share, reason = reason.trim().ifBlank { null }, pin = if (i == 0) pin.trim().ifBlank { null } else null)
                    }
                    sendMany(o, steps, "✓ سُلّمت ${o.title}")
                }) { Text("تأكيد التسليم", color = Lux.GoldLight, fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = { deliverFor = null }) { Text("إلغاء") } })
    }

    failFor?.let { o ->
        val reasons = listOf("لم يردّ على الهاتف", "طلب التأجيل", "المحل أو المنزل مغلق", "رفض الاستلام", "العنوان خاطئ")
        var reason by remember(o.id) { mutableStateOf("") }
        var postpone by remember(o.id) { mutableStateOf(true) }
        var days by remember(o.id) { mutableIntStateOf(1) }
        LiquidAlertDialog(onDismissRequest = { failFor = null }, containerColor = Lux.Surface,
            title = { Text("لم يتم تسليم ${o.title}") },
            text = {
                Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        FilterChip(selected = postpone, onClick = { postpone = true }, label = { Text("تأجيل (تبقى معي)") })
                        FilterChip(selected = !postpone, onClick = { postpone = false }, label = { Text("إرجاع للورشة") })
                    }
                    if (postpone) Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf(0 to "اليوم لاحقاً", 1 to "غداً", 2 to "بعد غد", 3 to "+3 أيام").forEach { (n, t) -> FilterChip(selected = days == n, onClick = { days = n }, label = { Text(t) }) }
                    }
                    reasons.forEach { r -> FilterChip(selected = reason == r, onClick = { reason = r }, label = { Text(r) }) }
                    LuxField(reason, { reason = it }, "السبب", modifier = Modifier.fillMaxWidth())
                }
            },
            confirmButton = {
                TextButton(enabled = reason.trim().length >= 2, onClick = {
                    failFor = null
                    if (postpone) sendMany(o, o.all().map { PendingStep(it.id, it.code, "postpone", reason = reason.trim(), date = today().plusDays(days.toLong()).toString()) }, "✓ أُجّلت ${o.title} — أُبلغ الزبون")
                    else sendMany(o, o.all().map { PendingStep(it.id, it.code, "fail", reason = reason.trim()) }, "أُرجعت ${o.title} للورشة")
                }) { Text("تأكيد", color = Lux.Danger, fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = { failFor = null }) { Text("إلغاء") } })
    }

    if (handoverOpen) {
        val free = ((data?.balance ?: 0.0) - (data?.pendingHandover ?: 0.0)).coerceAtLeast(0.0)
        var amount by remember { mutableStateOf(f0(free)) }
        var note by remember { mutableStateOf("") }
        LiquidAlertDialog(onDismissRequest = { handoverOpen = false }, containerColor = Lux.Surface,
            title = { Text("سلّمت المال للورشة") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("يُرسل طلب تأكيد للمسيّر. لا يُخصم من المال الذي معك إلا بعد تأكيده.", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                    LuxField(amount, { amount = it }, "المبلغ (دج)", keyboard = KeyboardType.Decimal, modifier = Modifier.fillMaxWidth())
                    LuxField(note, { note = it }, "لمن سلّمته؟ (اختياري)", modifier = Modifier.fillMaxWidth())
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    val a = amount.replace(',', '.').trim().toDoubleOrNull()
                    if (a == null || a <= 0) { err = "اكتب المبلغ"; return@TextButton }
                    handoverOpen = false
                    scope.launch {
                        try { Courier.handover(a, note.trim().ifBlank { null }); data = Courier.my(); info = "✓ أُرسل طلب التأكيد للمسيّر"; err = null }
                        catch (e: CancellationException) { throw e } catch (e: Exception) { err = friendlyError(e) }
                    }
                }) { Text("إرسال", color = Lux.GoldLight, fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = { handoverOpen = false }) { Text("إلغاء") } })
    }
}

private fun addressOf(o: Delivery, country: Boolean = true) =
    listOfNotNull(o.address, o.commune, o.wilaya, if (country) "Algérie" else null).filter { it.isNotBlank() }.joinToString(", ")

/** Ouvre Google Maps avec toute la tournée (destination + jusqu'à 9 étapes). */
private fun openRoute(context: Context, stops: List<Delivery>) {
    if (stops.isEmpty()) return
    val list = stops.take(10).map { addressOf(it) }
    val url = "https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=" + Uri.encode(list.last()) +
        if (list.size > 1) "&waypoints=" + Uri.encode(list.dropLast(1).joinToString("|")) else ""
    runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
}

@Composable
private fun MoneyCard(d: MyRound?) {
    Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(26.dp)).background(Lux.goldBrush).padding(20.dp)) {
        Column {
            Text("المال الذي معي", color = Lux.OnAccent.copy(alpha = .8f), style = MaterialTheme.typography.labelLarge)
            Text(dz(d?.balance ?: 0.0), color = Lux.OnAccent, fontSize = 34.sp, fontWeight = FontWeight.ExtraBold)
            if ((d?.pendingHandover ?: 0.0) > 0) Text("منها ${dz(d!!.pendingHandover)} بانتظار تأكيد المسيّر", color = Lux.OnAccent.copy(alpha = .85f), style = MaterialTheme.typography.labelMedium)
            Spacer(Modifier.height(10.dp))
            Row {
                MiniStat("سلّمت اليوم", "${d?.todayDelivered ?: 0} طلبية", Modifier.weight(1f))
                MiniStat("قبضت اليوم", dz(d?.todayCollected ?: 0.0), Modifier.weight(1f))
                MiniStat("في الجولة", "${d?.orders?.size ?: 0}", Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun MiniStat(label: String, value: String, modifier: Modifier) {
    Column(modifier) {
        Text(label, color = Lux.OnAccent.copy(alpha = .75f), style = MaterialTheme.typography.labelSmall)
        Text(value, color = Lux.OnAccent, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun CashStatement(d: MyRound, onHandover: () -> Unit) {
    val free = (d.balance - d.pendingHandover).coerceAtLeast(0.0)
    LuxCard(Modifier.fillMaxWidth(), highlight = true) {
        Text("كشف اليوم", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(8.dp))
        listOf("قبضت من الزبائن" to dz(d.todayCollected), "سلّمت للورشة (مؤكَّد)" to dz(d.todayHanded), "بانتظار التأكيد" to dz(d.pendingHandover), "باقٍ معي" to dz(d.balance)).forEach { (l, v) ->
            Row(Modifier.fillMaxWidth().padding(vertical = 3.dp)) { Text(l, color = Lux.Muted, modifier = Modifier.weight(1f)); Text(v, fontWeight = FontWeight.Bold) }
        }
        Spacer(Modifier.height(10.dp))
        GoldButton("سلّمت المال للورشة", onHandover, Modifier.fillMaxWidth(), enabled = free > 0, icon = Icons.Rounded.Payments)
    }
}

@Composable
private fun Stats(d: MyRound) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        LuxCard(Modifier.fillMaxWidth(), highlight = true) {
            Text("آخر 7 أيام", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(8.dp))
            Row {
                Column(Modifier.weight(1f)) { Text("سُلّمت", color = Lux.Muted, style = MaterialTheme.typography.labelSmall); Text("${d.weekDelivered}", fontSize = 26.sp, fontWeight = FontWeight.ExtraBold, color = Lux.Success) }
                Column(Modifier.weight(1f)) { Text("لم تُسلَّم / أُجّلت", color = Lux.Muted, style = MaterialTheme.typography.labelSmall); Text("${d.weekFailed}", fontSize = 26.sp, fontWeight = FontWeight.ExtraBold, color = Lux.Danger) }
                Column(Modifier.weight(1f)) { Text("نسبة النجاح", color = Lux.Muted, style = MaterialTheme.typography.labelSmall); Text(d.successRate?.let { "${it.toInt()}%" } ?: "—", fontSize = 26.sp, fontWeight = FontWeight.ExtraBold, color = Lux.GoldLight) }
            }
        }
        LuxCard(Modifier.fillMaxWidth()) {
            Text("التوصيلات اليومية (14 يوماً)", fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(10.dp))
            val rows = d.days.reversed()
            val max = (rows.maxOfOrNull { it.delivered } ?: 0).coerceAtLeast(1)
            Row(Modifier.fillMaxWidth().height(110.dp), horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.Bottom) {
                rows.forEach { r ->
                    Column(Modifier.weight(1f).fillMaxHeight(), verticalArrangement = Arrangement.Bottom, horizontalAlignment = Alignment.CenterHorizontally) {
                        if (r.delivered > 0) Text("${r.delivered}", style = MaterialTheme.typography.labelSmall, color = Lux.Muted)
                        Box(Modifier.fillMaxWidth().height((80f * r.delivered / max).coerceAtLeast(2f).dp).clip(RoundedCornerShape(4.dp)).background(if (r.delivered > 0) Lux.Gold else Lux.Surface))
                    }
                }
            }
            Row(Modifier.fillMaxWidth()) { Text(rows.firstOrNull()?.day?.takeLast(5) ?: "", color = Lux.Muted, style = MaterialTheme.typography.labelSmall, modifier = Modifier.weight(1f)); Text("اليوم", color = Lux.Muted, style = MaterialTheme.typography.labelSmall) }
        }
    }
}

@Composable
private fun DeliveryCard(o: Delivery, busy: Boolean, onCall: () -> Unit, onWhatsApp: () -> Unit, onMap: () -> Unit, onPick: () -> Unit, onArrive: () -> Unit, onDeliver: () -> Unit, onFail: () -> Unit) {
    val (label, color) = when (o.state) {
        "assigned" -> "استلمها من الورشة" to Color(0xFFFBBF24)
        "picked" -> "في الطريق" to Color(0xFF60A5FA)
        "arrived" -> "عند الزبون" to Lux.Success
        else -> (o.state ?: "") to Lux.Muted
    }
    val pulse = rememberInfiniteTransition(label = "pulse").animateFloat(1f, 1.25f, infiniteRepeatable(tween(900), RepeatMode.Reverse), label = "p")
    LuxCard(Modifier.fillMaxWidth().animateContentSize(), highlight = o.state == "arrived") {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(10.dp).scale(if (o.state == "arrived") pulse.value else 1f).clip(CircleShape).background(color))
            Spacer(Modifier.width(8.dp))
            Text(label, color = color, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            Text(o.title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.ExtraBold)
        }
        if (o.postponedTo != null || o.attempts > 0) Text(
            listOfNotNull(o.postponedTo?.let { "مؤجّلة إلى $it" }, if (o.attempts > 0) "محاولة ${o.attempts + 1}" else null, o.failReason).joinToString(" · "),
            color = Color(0xFFFBBF24), style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(top = 4.dp))
        Spacer(Modifier.height(8.dp))
        Text(o.name ?: "", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        o.phone?.takeIf { it.isNotBlank() }?.let { Text(com.mydtf.core.ltr(it), color = Lux.Muted, style = MaterialTheme.typography.bodyMedium) }
        Text(listOfNotNull(o.wilaya, o.commune).joinToString(" · "), color = Lux.GoldLight, style = MaterialTheme.typography.bodyMedium)
        o.address?.takeIf { it.isNotBlank() }?.let { Text(it, color = Lux.Muted, style = MaterialTheme.typography.bodySmall) }
        o.note?.takeIf { it.isNotBlank() }?.let { Text("ملاحظة: $it", color = Lux.Muted, style = MaterialTheme.typography.bodySmall) }
        if (o.meters > 0) Text("الطول: " + f0(o.meters) + " م", color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
        Spacer(Modifier.height(10.dp))
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).border(1.dp, Lux.Gold.copy(alpha = .35f), RoundedCornerShape(16.dp)).padding(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("للقبض من الزبون", color = Lux.Muted, modifier = Modifier.weight(1f))
                Text(dz(o.toCollect), fontSize = 24.sp, fontWeight = FontWeight.ExtraBold, color = Lux.GoldLight)
            }
            Text(if (o.deliveryFee > 0) "منها التوصيل ${dz(o.deliveryFee)}" else "توصيل مجاني", color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
            if (o.paid > 0) Text("دفع من قبل ${dz(o.paid)}", color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
        }
        Spacer(Modifier.height(10.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            GhostButton("اتصال", onCall, Modifier.weight(1f), Icons.Rounded.Call, enabled = !o.phone.isNullOrBlank())
            GhostButton("واتساب", onWhatsApp, Modifier.weight(1f), Icons.Rounded.Chat, enabled = !o.phone.isNullOrBlank())
            GhostButton("الخريطة", onMap, Modifier.weight(1f), Icons.Rounded.Map)
        }
        Spacer(Modifier.height(8.dp))
        AnimatedVisibility(o.state == "assigned") {
            GoldButton("استلمت الطلبية من الورشة", onPick, Modifier.fillMaxWidth(), enabled = !busy, loading = busy, icon = Icons.Rounded.Inventory2)
        }
        AnimatedVisibility(o.state == "picked") {
            GoldButton("أنا عند الزبون", onArrive, Modifier.fillMaxWidth(), enabled = !busy, loading = busy, icon = Icons.Rounded.PersonPinCircle)
        }
        if (o.state == "picked" || o.state == "arrived") {
            Spacer(Modifier.height(8.dp))
            GoldButton("تم التسليم", onDeliver, Modifier.fillMaxWidth(), enabled = !busy, icon = Icons.Rounded.CheckCircle)
        }
        Spacer(Modifier.height(6.dp))
        TextButton(onClick = onFail, enabled = !busy, modifier = Modifier.align(Alignment.CenterHorizontally)) {
            Icon(Icons.Rounded.Close, null, tint = Lux.Danger); Spacer(Modifier.width(4.dp)); Text("لم يتم التسليم / تأجيل", color = Lux.Danger)
        }
    }
}

private fun JsonObject.payN(k:String)=(get(k) as? JsonPrimitive)?.longOrNull?:0L
private fun JsonObject.payS(k:String)=(get(k) as? JsonPrimitive)?.contentOrNull.orEmpty()
private fun JsonObject.payRows(k:String)=(get(k) as? JsonArray).orEmpty().mapNotNull{it as? JsonObject}
private fun payDa(v:Long)=formatDa(v/100.0)
@Composable
private fun CourierPayroll(refresh:Int,foreground:Boolean){
    val today=LocalDate.now(ZoneId.of("Africa/Algiers"))
    var from by remember{mutableStateOf(today.withDayOfMonth(1).toString())}
    var to by remember{mutableStateOf(today.toString())}
    var count by remember{mutableIntStateOf(0)}
    var report by remember{mutableStateOf<JsonObject?>(null)}
    var slips by remember{mutableStateOf<List<JsonObject>>(emptyList())}
    var error by remember{mutableStateOf<String?>(null)}
    LaunchedEffect(refresh,count,foreground){
        if(!foreground)return@LaunchedEffect
        error=null
        try{slips=com.mydtf.client.data.retryRead{Courier.slips()}.mapNotNull{it as? JsonObject};report=com.mydtf.client.data.retryRead{Courier.payroll(from,to)}}
        catch(e:CancellationException){throw e}catch(e:Exception){report=null;error=friendlyError(e)}
    }
    Column(verticalArrangement=Arrangement.spacedBy(10.dp)){
        LuxCard(Modifier.fillMaxWidth(),highlight=true){
            Text("NEXUS PAYROLL PRO",color=Lux.GoldLight)
            Text("أجري بالساعة",style=MaterialTheme.typography.titleLarge)
            LuxField(from,{from=it.take(10)},"من تاريخ YYYY-MM-DD")
            LuxField(to,{to=it.take(10)},"إلى تاريخ YYYY-MM-DD")
            TextButton(onClick={count++}){Text("عرض حسابي")}
            error?.let{Text(it,color=Lux.Danger)}
            report?.takeIf{it.payS("from")==from&&it.payS("to")==to}?.let{p->
                val m=p.payN("minutes")
                Text("الساعات المسجلة: "+(m/60)+" س "+(m%60)+" د")
                Text("الأجر: "+payDa(p.payN("gross")))
                Text("التسبيقات: "+payDa(p.payN("advance")),color=Lux.GoldLight)
                Text("الدفعات السابقة: "+payDa(p.payN("paid")))
                Text("المتبقي: "+payDa(p.payN("remaining")),style=MaterialTheme.typography.titleLarge,color=Lux.Success)
                if(p.payN("carryOut")>0)Text("فائض التسبيق: "+payDa(p.payN("carryOut")),color=Lux.GoldLight)
                if((p["issues"] as? JsonPrimitive)?.booleanOrNull==true)Text("توجد ساعات تحتاج مراجعة الإدارة",color=Lux.Danger)
                p.payRows("lines").forEach{d->Text(d.payS("date")+" · "+(d.payN("minutes")/60)+" س "+(d.payN("minutes")%60)+" د",color=Lux.Muted)}
            }
        }
        Text("كشوف التسديد",style=MaterialTheme.typography.titleMedium)
        slips.forEach{p->LuxCard(Modifier.fillMaxWidth()){
            Text(p.payS("from")+" — "+p.payS("to"),fontWeight=FontWeight.Bold)
            Text("الأجر: "+payDa(p.payN("gross")))
            Text("المدفوع: "+payDa(p.payN("amount")),color=Lux.Success)
            Text("المتبقي: "+payDa(p.payN("remaining")))
            if(p.payN("carryOut")>0)Text("فائض مرحّل: "+payDa(p.payN("carryOut")),color=Lux.GoldLight)
        }}
        if(slips.isEmpty())Text("لا توجد كشوف محفوظة بعد.",color=Lux.Muted)
    }
}

@Composable
private fun RoundIcon(icon: androidx.compose.ui.graphics.vector.ImageVector, desc: String, tint: Color = Lux.GoldLight, onClick: () -> Unit) {
    Box(Modifier.size(42.dp).clip(CircleShape).background(Lux.Surface).clickable(onClick = onClick), contentAlignment = Alignment.Center) { Icon(icon, desc, tint = tint) }
}

@Composable
private fun Empty(title: String, sub: String) {
    Column(Modifier.fillMaxWidth().padding(vertical = 40.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Icon(Icons.Rounded.Inventory2, null, tint = Lux.Muted, modifier = Modifier.size(48.dp))
        Spacer(Modifier.height(10.dp))
        Text(title, style = MaterialTheme.typography.titleMedium)
        if (sub.isNotEmpty()) Text(sub, color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
    }
}
