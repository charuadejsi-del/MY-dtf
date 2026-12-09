package com.mydtf.livreur

import android.content.Intent
import android.net.Uri
import android.os.Bundle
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
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.Call
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Inventory2
import androidx.compose.material.icons.rounded.LocalShipping
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Mail
import androidx.compose.material.icons.rounded.Map
import androidx.compose.material.icons.rounded.PersonPinCircle
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.QrCodeScanner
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
    val collected: Double? = null, val note: String? = null,
    @SerialName("done_at") val doneAt: String? = null,
)

@Serializable
data class Settlement(val amount: Double, val note: String? = null, @SerialName("created_at") val createdAt: String)

@Serializable
data class MyRound(
    val name: String? = null, val balance: Double = 0.0,
    @SerialName("today_delivered") val todayDelivered: Int = 0,
    @SerialName("today_collected") val todayCollected: Double = 0.0,
    val orders: List<Delivery> = emptyList(), val history: List<Delivery> = emptyList(), val settlements: List<Settlement> = emptyList(),
)

@Serializable private data class Me(val id: String, val role: String, val active: Boolean = true)

private object Courier {
    private val sb get() = Supa.client
    val uid get() = sb.auth.currentUserOrNull()?.id
    suspend fun signIn(email: String, pass: String) {
        sb.auth.signInWith(Email) { this.email = email.trim(); password = pass }
        val me = sb.from("dtf_profiles").select { filter { eq("id", uid ?: "") } }.decodeSingleOrNull<Me>()
        if (me == null || me.role != "courier" || !me.active) { sb.auth.signOut(); throw IllegalStateException("هذا التطبيق خاص بموزّعي الورشة") }
    }
    suspend fun my(): MyRound = sb.postgrest.rpc("dtf_courier_my").decodeAs()
    suspend fun payroll(from:String,to:String):JsonObject=sb.postgrest.rpc("dtf_payroll_my_preview",buildJsonObject{put("p_from",from);put("p_to",to)}).decodeAs()
    suspend fun slips():JsonArray=sb.postgrest.rpc("dtf_payroll_my_slips").decodeAs()
    suspend fun step(order: String, step: String, amount: Double? = null, reason: String? = null): Delivery =
        sb.postgrest.rpc("dtf_courier_step", buildJsonObject { put("p_order", order); put("p_step", step); put("p_amount", amount); put("p_reason", reason) }).decodeAs()
    suspend fun signOut() = runCatching { sb.auth.signOut() }
}

private fun dz(v: Double) = formatDa(v)
private fun f0(v: Double) = if (v % 1.0 == 0.0) "%.0f".format(java.util.Locale.US, v) else "%.2f".format(java.util.Locale.US, v)

class LivreurActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(SystemBarStyle.dark(Lux.Night.toArgb()), SystemBarStyle.dark(Lux.Night.toArgb()))
        setContent { MyDtfTheme { LivreurRoot() } }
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
    val scope = rememberCoroutineScope()
    var email by remember { mutableStateOf("") }
    var pass by remember { mutableStateOf("") }
    var err by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize().statusBarsPadding().imePadding().padding(24.dp), verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
        com.mydtf.client.ui.components.BrandLogo(100.dp)
        Spacer(Modifier.height(18.dp))
        Text("debieb Graphic Livreur", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.ExtraBold)
        Text("تطبيق موزّعي الورشة", color = Lux.Muted)
        Spacer(Modifier.height(26.dp))
        LuxCard(Modifier.widthIn(max = 460.dp).fillMaxWidth()) {
            LuxField(email, { email = it }, "البريد الإلكتروني", leading = Icons.Rounded.Mail, keyboard = KeyboardType.Email, modifier = Modifier.fillMaxWidth())
            Spacer(Modifier.height(8.dp))
            LuxField(pass, { pass = it }, "كلمة السر", leading = Icons.Rounded.Lock, keyboard = KeyboardType.Password, visual = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth())
            err?.let { Text(it, color = Lux.Danger, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 8.dp)) }
            Spacer(Modifier.height(14.dp))
            GoldButton("دخول", {
                scope.launch {
                    busy = true; err = null
                    try { Courier.signIn(email, pass); onDone() }
                    catch (e: CancellationException) { throw e }
                    catch (e: Exception) { err = e.message?.takeIf { it.startsWith("هذا التطبيق") } ?: friendlyError(e) }
                    busy = false
                }
            }, Modifier.fillMaxWidth(), enabled = !busy && email.contains('@') && pass.length >= 6, loading = busy)
        }
    }
}

// ---------------- Tournée ----------------
@Composable
private fun Round(onOut: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var data by remember { mutableStateOf<MyRound?>(null) }
    var err by remember { mutableStateOf<String?>(null) }
    var tab by remember { mutableIntStateOf(0) }
    var reload by remember { mutableIntStateOf(0) }
    var busyId by remember { mutableStateOf<String?>(null) }
    var deliverFor by remember { mutableStateOf<Delivery?>(null) }
    var failFor by remember { mutableStateOf<Delivery?>(null) }
    var scanned by remember { mutableStateOf<Delivery?>(null) }
    // Scan du bon collé sur la commande (QR « MD125 ») → la commande et le montant à encaisser.
    fun scan() {
        runCatching {
            com.google.mlkit.vision.codescanner.GmsBarcodeScanning.getClient(context).startScan()
                .addOnSuccessListener { b ->
                    val code = Regex("MD\\s*0*(\\d+)", RegexOption.IGNORE_CASE).find(b.rawValue ?: "")?.groupValues?.get(1)?.toLongOrNull()
                    val o = data?.orders?.firstOrNull { it.code == code } ?: data?.history?.firstOrNull { it.code == code }
                    if (o != null) { scanned = o; err = null } else err = if (code == null) "كود غير معروف" else "الطلبية MD$code ليست مُسندة إليك"
                }
                .addOnFailureListener { err = "تعذّر فتح الماسح" }
        }.onFailure { err = "تعذّر فتح الماسح" }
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
            try { data = com.mydtf.client.data.retryRead { Courier.my() }; err = null }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) { err = friendlyError(e) }
            delay(if (err == null) 30_000L else 5000L)
        }
    }
    fun act(o: Delivery, block: suspend () -> Unit) = scope.launch {
        busyId = o.id
        try { block(); data = Courier.my(); err = null } catch (e: CancellationException) { throw e } catch (e: Exception) { err = friendlyError(e) }
        busyId = null
    }

    Column(Modifier.fillMaxSize()) {
        // En-tête
        Row(Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 18.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(44.dp).clip(CircleShape).background(Lux.goldBrush), contentAlignment = Alignment.Center) {
                Icon(Icons.Rounded.LocalShipping, null, tint = Lux.OnAccent)
            }
            Spacer(Modifier.width(10.dp))
            Column(Modifier.weight(1f)) {
                Text(data?.name ?: "…", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                Text("NEXUS EMERALD X · موزّع الورشة", style = MaterialTheme.typography.labelSmall, color = Lux.GoldLight)
            }
            RoundIcon(Icons.Rounded.QrCodeScanner, "مسح الوصل") { scan() }
            Spacer(Modifier.width(6.dp))
            RoundIcon(Icons.Rounded.Refresh, "تحديث") { reload++ }
            Spacer(Modifier.width(6.dp))
            RoundIcon(Icons.AutoMirrored.Rounded.Logout, "خروج", Lux.Danger) { scope.launch { Courier.signOut(); onOut() } }
        }

        LazyColumn(Modifier.weight(1f), contentPadding = PaddingValues(16.dp, 0.dp, 16.dp, 28.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            item { CashCard(data) }
            if (tab == 0 && data != null) item {
                val active = data!!
                LuxCard(Modifier.fillMaxWidth(), padding = PaddingValues(16.dp)) {
                    Text("جولة التوزيع", color = Lux.GoldLight, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleMedium)
                    Spacer(Modifier.height(8.dp))
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Column { Text("متبقية", color = Lux.Muted, style = MaterialTheme.typography.labelSmall); Text(active.orders.size.toString(), fontWeight = FontWeight.ExtraBold, fontSize = 24.sp) }
                        Column { Text("سُلّمت اليوم", color = Lux.Muted, style = MaterialTheme.typography.labelSmall); Text(active.todayDelivered.toString(), fontWeight = FontWeight.ExtraBold, fontSize = 24.sp, color = Lux.Success) }
                        Column { Text("التحصيل اليوم", color = Lux.Muted, style = MaterialTheme.typography.labelSmall); Text(dz(active.todayCollected), fontWeight = FontWeight.Bold, color = Lux.GoldLight) }
                    }
                    Spacer(Modifier.height(10.dp))
                    val total = active.todayDelivered + active.orders.size
                    val fraction = if(total>0) active.todayDelivered.toFloat()/total else 0f
                    Box(Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(6.dp)).background(Lux.Surface2)) { Box(Modifier.fillMaxWidth(fraction.coerceIn(0f,1f)).height(6.dp).background(Lux.Gold)) }
                    Text("المسلّمة اليوم مقابل المهام الحالية", color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
                }
            }
            item {
                Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf("مهامي · ${data?.orders?.size ?: 0}", "المسلّمة", "استلام المال", "أجري").forEachIndexed { i, t ->
                        FilterChip(selected = tab == i, onClick = { tab = i }, label = { Text(t) })
                    }
                }
            }
            err?.let { e -> item { Text(e, color = Lux.Danger, style = MaterialTheme.typography.bodySmall) } }
            val d = data
            when {
                tab==3 -> item { CourierPayroll(reload,foreground) }
                d == null -> item { Text("جارٍ التحميل…", color = Lux.Muted) }
                tab == 0 -> {
                    if (d.orders.isEmpty()) item { Empty("لا توجد طلبيات مسندة إليك الآن", "ستصلك إشعارات عند إسناد طلبيات جديدة") }
                    items(d.orders, key = { it.id }) { o ->
                        DeliveryCard(o, busyId == o.id,
                            onCall = { o.phone?.let { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + it.filter { c -> c.isDigit() || c == '+' }))) } },
                            onMap = {
                                val q = listOfNotNull(o.address, o.commune, o.wilaya, "Algérie").filter { it.isNotBlank() }.joinToString(", ")
                                runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=" + Uri.encode(q)))) }
                            },
                            onPick = { act(o) { Courier.step(o.id, "pick") } },
                            onArrive = { act(o) { Courier.step(o.id, "arrive") } },
                            onDeliver = { deliverFor = o },
                            onFail = { failFor = o })
                    }
                }
                tab == 1 -> {
                    if (d.history.isEmpty()) item { Empty("لا توجد طلبيات مسلّمة بعد", "") }
                    items(d.history, key = { "h" + it.id }) { o ->
                        LuxCard(Modifier.fillMaxWidth(), padding = PaddingValues(14.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text("#${o.code} · ${o.name ?: ""}", style = MaterialTheme.typography.titleSmall)
                                    Text(listOfNotNull(o.commune, o.doneAt?.let { com.mydtf.client.ui.formatDate(it) }).joinToString(" · "), color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
                                }
                                Text(dz(o.collected ?: 0.0), color = Lux.Success, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
                else -> {
                    if (d.settlements.isEmpty()) item { Empty("لم تسلّم مالاً للورشة بعد", "") }
                    items(d.settlements) { s ->
                        LuxCard(Modifier.fillMaxWidth(), padding = PaddingValues(14.dp)) {
                            Row { Text(com.mydtf.client.ui.formatDate(s.createdAt) + (s.note?.let { " · $it" } ?: ""), modifier = Modifier.weight(1f)); Text(dz(s.amount), fontWeight = FontWeight.Bold) }
                        }
                    }
                }
            }
        }
    }

    scanned?.let { o ->
        AlertDialog(onDismissRequest = { scanned = null }, containerColor = Lux.Surface,
            title = { Text("طلبية MD${o.code}") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(listOfNotNull(o.name, o.phone).joinToString(" · "), fontWeight = FontWeight.Bold)
                    Text(listOfNotNull(o.wilaya, o.commune, o.address).filter { it.isNotBlank() }.joinToString(" · "), color = Lux.Muted)
                    Text("المبلغ الذي تحصّله", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                    Text(dz(o.toCollect), style = MaterialTheme.typography.headlineMedium, color = Lux.GoldLight, fontWeight = FontWeight.Bold)
                    if (o.doneAt != null) Text("سُلّمت هذه الطلبية من قبل", color = Lux.Danger)
                }
            },
            confirmButton = { if (o.doneAt == null) TextButton(onClick = { scanned = null; deliverFor = o }) { Text("سلّمت الطلبية", color = Lux.GoldLight) } },
            dismissButton = { TextButton(onClick = { scanned = null }) { Text("إغلاق") } })
    }
    deliverFor?.let { o ->
        var amount by remember(o.id) { mutableStateOf(f0(o.toCollect)) }
        AlertDialog(onDismissRequest = { deliverFor = null }, containerColor = Lux.Surface,
            title = { Text("تسليم #${o.code}") },
            text = {
                Column {
                    Text("المبلغ المطلوب: ${dz(o.toCollect)}", color = Lux.Muted)
                    Spacer(Modifier.height(8.dp))
                    LuxField(amount, { amount = it }, "المبلغ الذي قبضته (دج)", keyboard = KeyboardType.Decimal, modifier = Modifier.fillMaxWidth())
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    val a = amount.replace(',', '.').trim().toDoubleOrNull()
                    if (a == null || a < 0) { err = "اكتب المبلغ الذي قبضته"; return@TextButton }
                    deliverFor = null; act(o) { Courier.step(o.id, "deliver", amount = a) }
                }) { Text("تأكيد التسليم", color = Lux.GoldLight, fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = { deliverFor = null }) { Text("إلغاء") } })
    }

    failFor?.let { o ->
        val reasons = listOf("لم يردّ على الهاتف", "رفض الاستلام", "طلب التأجيل", "العنوان خاطئ", "المحل أو المنزل مغلق")
        var reason by remember(o.id) { mutableStateOf("") }
        AlertDialog(onDismissRequest = { failFor = null }, containerColor = Lux.Surface,
            title = { Text("لم يتم تسليم #${o.code}") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    reasons.forEach { r -> FilterChip(selected = reason == r, onClick = { reason = r }, label = { Text(r) }) }
                    LuxField(reason, { reason = it }, "السبب", modifier = Modifier.fillMaxWidth())
                }
            },
            confirmButton = {
                TextButton(enabled = reason.trim().length >= 2, onClick = { failFor = null; act(o) { Courier.step(o.id, "fail", reason = reason.trim()) } }) {
                    Text("تأكيد", color = Lux.Danger, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = { TextButton(onClick = { failFor = null }) { Text("إلغاء") } })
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
private fun CashCard(d: MyRound?) {
    Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(26.dp)).background(Lux.goldBrush).padding(20.dp)) {
        Column {
            Text("المال الذي معي", color = Lux.OnAccent.copy(alpha = .8f), style = MaterialTheme.typography.labelLarge)
            Text(dz(d?.balance ?: 0.0), color = Lux.OnAccent, fontSize = 34.sp, fontWeight = FontWeight.ExtraBold)
            Spacer(Modifier.height(10.dp))
            Row {
                Column(Modifier.weight(1f)) {
                    Text("سلّمت اليوم", color = Lux.OnAccent.copy(alpha = .75f), style = MaterialTheme.typography.labelSmall)
                    Text("${d?.todayDelivered ?: 0} طلبية", color = Lux.OnAccent, fontWeight = FontWeight.Bold)
                }
                Column(Modifier.weight(1f)) {
                    Text("قبضت اليوم", color = Lux.OnAccent.copy(alpha = .75f), style = MaterialTheme.typography.labelSmall)
                    Text(dz(d?.todayCollected ?: 0.0), color = Lux.OnAccent, fontWeight = FontWeight.Bold)
                }
            }
        }
    }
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

@Composable
private fun DeliveryCard(o: Delivery, busy: Boolean, onCall: () -> Unit, onMap: () -> Unit, onPick: () -> Unit, onArrive: () -> Unit, onDeliver: () -> Unit, onFail: () -> Unit) {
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
            Text("#${o.code}", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.ExtraBold)
        }
        Spacer(Modifier.height(10.dp))
        Text(o.name ?: "", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
        Text(listOfNotNull(o.wilaya, o.commune).joinToString(" · "), color = Lux.GoldLight, style = MaterialTheme.typography.bodyMedium)
        o.address?.takeIf { it.isNotBlank() }?.let { Text(it, color = Lux.Muted, style = MaterialTheme.typography.bodySmall) }
        o.note?.takeIf { it.isNotBlank() }?.let { Text("ملاحظة: $it", color = Lux.Muted, style = MaterialTheme.typography.bodySmall) }
        Spacer(Modifier.height(10.dp))
        Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).border(1.dp, Lux.Gold.copy(alpha = .35f), RoundedCornerShape(16.dp)).padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("للقبض من الزبون", color = Lux.Muted, modifier = Modifier.weight(1f))
            Text(dz(o.toCollect), fontSize = 22.sp, fontWeight = FontWeight.ExtraBold, color = Lux.GoldLight)
        }
        Spacer(Modifier.height(10.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            GhostButton("اتصال", onCall, Modifier.weight(1f), Icons.Rounded.Call, enabled = !o.phone.isNullOrBlank())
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
            Icon(Icons.Rounded.Close, null, tint = Lux.Danger); Spacer(Modifier.width(4.dp)); Text("لم يتم التسليم", color = Lux.Danger)
        }
    }
}
