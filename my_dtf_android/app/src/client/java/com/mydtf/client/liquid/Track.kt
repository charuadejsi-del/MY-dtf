package com.mydtf.client.liquid

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.widget.Toast
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.mydtf.client.data.ClientDisplayReads
import com.mydtf.client.data.Order
import com.mydtf.client.data.OrderEvent
import com.mydtf.client.data.OrderImage
import com.mydtf.client.data.Repo
import com.mydtf.client.data.friendlyError
import com.mydtf.client.data.shipLabels
import com.mydtf.client.ui.MainViewModel
import com.mydtf.client.ui.components.LiquidFusion
import com.mydtf.client.ui.deliveryLabels
import com.mydtf.client.ui.formatDate
import com.mydtf.client.ui.order.OrderDesigns
import com.mydtf.client.ui.order.OrderRecoveryCard
import com.mydtf.client.ui.order.RatingCard
import com.mydtf.client.ui.order.ReadyConfetti
import com.mydtf.client.ui.order.withPreviews
import com.mydtf.core.ltr
import com.mydtf.core.tr
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

private fun JsonObject.s(k: String): String = (this[k] as? kotlinx.serialization.json.JsonPrimitive)?.contentOrNull.orEmpty()
private fun JsonObject.d(k: String): Double? = (this[k] as? kotlinx.serialization.json.JsonPrimitive)?.doubleOrNull

internal data class PrintLive(val percent: Double, val done: Double, val plan: Double)

internal fun JsonObject?.live(): PrintLive? {
    val l = this?.get("live") as? JsonObject ?: return null
    return PrintLive(l.d("progress") ?: return null, l.d("printed_m") ?: 0.0, l.d("planned_m") ?: 0.0)
}

internal data class TrackUi(
    val code: Long, val look: Look, val state: StateUi, val big: String?, val unit: String?, val bar: Float?, val left: String, val right: String?,
    val lastStep: String, val dueLabel: String, val due: Double, val action: String?,
)

internal fun trackOf(o: Order, live: PrintLive?, promised: String?): TrackUi {
    val s = stateOf(o.status, o.needsConfirmation)
    val left = when {
        o.status == "printing" && live != null -> tr("طُبع {0} من {1} م", num2(live.done), num2(live.plan))
        o.status == "rejected" -> o.rejectReason ?: tr("اسأل الورشة عن السبب")
        o.status == "cancelled" -> o.cancelReason ?: o.rejectReason ?: tr("أُلغيت هذه الطلبية")
        o.status == "new" -> tr("نراجع ملفك ثم نبدأ")
        o.status == "in_design" -> tr("نرتب تصاميمك على الفيلم")
        o.status == "ready_to_print" -> tr("ملفك جاهز وينتظر دوره")
        o.status == "printing" -> tr("الآلة تعمل على طلبيتك")
        o.status == "printed" -> if (o.optCut && o.cutDoneAt == null) tr("في مرحلة القصّ") else tr("نغلّف طلبيتك")
        o.status == "ready_pickup" -> tr("تعال لاستلامها من الورشة")
        o.status == "shipped" -> if (o.courierState == "arrived") tr("الموزّع أمام بابك") else tr("خرجت مع التوصيل")
        else -> tr("شكراً لثقتك")
    }
    val length = o.billedMeters > 0
    return TrackUi(
        o.code, lookOf(o.serviceId), s,
        if (o.status == "printing" && live != null) ltr("${live.percent.toInt()}%") else if (length) num2(o.billedMeters) else null,
        if (o.status == "printing" && live != null || !length) null else tr("متر"),
        if (o.status == "printing" && live != null) (live.percent / 100).toFloat() else if (s.step < 0 || o.status == "printing") null else s.progress,
        left, promised?.takeIf { o.status !in setOf("delivered", "rejected", "cancelled", "ready_pickup") },
        when (o.deliveryMode) { "pickup" -> tr("جاهزة"); else -> tr("في الطريق") },
        if (s.step < 0) tr("مبلغ الطلبية") else if (o.remaining > 0) tr("المتبقي للدفع") else tr("مدفوعة"), if (s.step >= 0 && o.remaining > 0) o.remaining else o.total,
        when {
            !o.pickupCode.isNullOrBlank() && ((o.deliveryMode == "pickup" && o.status == "ready_pickup") || (o.status == "shipped" && o.carrier == "livreur")) -> tr("كود الاستلام")
            o.status in setOf("delivered", "rejected", "cancelled") -> tr("أعد الطلبية")
            else -> null
        },
    )
}

/** Suivi : le film en fond, l'avancement en grand ; les détails viennent en faisant défiler. */
@Composable
internal fun TrackView(ui: TrackUi?, error: String?, onBack: () -> Unit, onChat: () -> Unit, onAction: () -> Unit, moving: Boolean = true, details: @Composable () -> Unit) {
    val scroll = rememberScrollState()
    val scope = rememberCoroutineScope()
    Stage({
        val look = ui?.look ?: Look.Dtf
        if (look == Look.Dtf && ui?.state?.step == 2) MovingFilm(playing = moving) else Cover(look.film)
        Scrim(560.dp, .30f)
        Box(Modifier.fillMaxSize().graphicsLayer { alpha = (scroll.value / (size.height * .5f)).coerceIn(0f, .86f) }.background(C.Scrim))
    }) {
        if (ui == null) Box(Modifier.fillMaxSize().padding(30.dp), contentAlignment = Alignment.Center) { if (error != null) T(error, 16, color = C.Bad, align = TextAlign.Center) else CircularProgressIndicator(color = C.Live) }
        else BoxWithConstraints(Modifier.fillMaxSize()) {
            val page = maxHeight
            Column(Modifier.fillMaxSize().verticalScroll(scroll)) {
                Box(Modifier.fillMaxWidth().heightIn(min = page), contentAlignment = Alignment.BottomCenter) {
                    Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 20.dp).padding(top = 90.dp, bottom = 12.dp).rise()) { Front(ui, onAction) { scope.launch { scroll.animateScrollTo((page.value * 2).toInt()) } } }
                }
                Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp).navigationBarsPadding().padding(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) { details() }
            }
        }
        Row(Modifier.align(Alignment.TopCenter).statusBarsPadding().padding(horizontal = 16.dp).padding(top = 8.dp).fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            RoundGlass(I.back, tr("رجوع"), onBack)
            RoundGlass(I.Chat, tr("راسل الورشة"), onChat)
        }
    }
}

@Composable
private fun Front(ui: TrackUi, onAction: () -> Unit, onDetails: () -> Unit) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Bottom) {
        Column(Modifier.weight(1f)) {
            T(ltr("MD ${ui.code}"), 20, FontWeight.SemiBold, C.Soft, lines = 1)
            T(ui.state.title, if (ui.state.title.length > 12) 28 else 34, FontWeight.ExtraBold, height = 1.35f)
        }
        ui.big?.let { b ->
            Row(verticalAlignment = Alignment.Bottom) {
                T(b, if (ui.unit == null) 68 else 50, FontWeight.ExtraBold, height = 1.05f, lines = 1)
                ui.unit?.let { T(it, 18, FontWeight.SemiBold, C.Soft, Modifier.padding(start = 6.dp, bottom = 6.dp)) }
            }
        }
    }
    Spacer(Modifier.height(18.dp))
    ui.bar?.let { Tube(it) }
    Row(Modifier.fillMaxWidth().padding(top = 8.dp)) {
        T(ui.left, 16, color = C.Soft, modifier = Modifier.weight(1f))
        ui.right?.let { T(it, 16, color = C.Soft) }
    }
    if (ui.state.step >= 0) Row(Modifier.fillMaxWidth().padding(vertical = 20.dp), horizontalArrangement = Arrangement.SpaceBetween) {
        listOf(tr("أُرسلت"), tr("الملف"), tr("الطباعة"), tr("التغليف"), ui.lastStep).forEachIndexed { i, t ->
            val done = i < ui.state.step || (i == 4 && ui.state.step == 4); val now = i == ui.state.step && i < 4
            Column(Modifier.width(66.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Box(
                    Modifier.size(44.dp).background(if (now) Color(0x4D5CF07C) else Color.Transparent, CircleShape).padding(5.dp).background(if (done) C.Go else if (now) C.Fill else Color(0x24FFFFFF), CircleShape),
                    contentAlignment = Alignment.Center,
                ) { Icon(if (done) I.Check else if (now) I.Clock else I.Dot, null, tint = Color.White, modifier = Modifier.size(18.dp)) }
                T(t, 14, FontWeight.SemiBold, if (done || now) Color.White else C.Dim, align = TextAlign.Center, lines = 1)
            }
        }
    } else Spacer(Modifier.height(20.dp))
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            T(ui.dueLabel, 15, color = C.Soft)
            T(da(ui.due), 26, FontWeight.Bold, height = 1.3f, lines = 1)
        }
        if (ui.action != null) GoButton(ui.action, onAction, Modifier.width(196.dp))
        else SoftButton(tr("التفاصيل"), onDetails, Modifier.width(170.dp), icon = I.Down)
    }
    if (ui.action != null) Box(Modifier.fillMaxWidth().tap(tr("التفاصيل"), onClick = onDetails).height(44.dp), contentAlignment = Alignment.BottomCenter) { Icon(I.Down, null, tint = C.Soft, modifier = Modifier.size(26.dp)) }
}

@Composable
internal fun TrackRoute(orderId: String, main: MainViewModel, onBack: () -> Unit, onReorder: (String) -> Unit, onChat: (String) -> Unit, onBox: () -> Unit) {
    var order by remember(orderId) { mutableStateOf(main.orders.firstOrNull { it.id == orderId }) }
    var events by remember(orderId) { mutableStateOf<List<OrderEvent>>(emptyList()) }
    var images by remember(orderId) { mutableStateOf<List<Pair<OrderImage, String>>>(emptyList()) }
    var insights by remember(orderId) { mutableStateOf<JsonObject?>(null) }
    var group by remember(orderId) { mutableStateOf<JsonObject?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var qr by remember { mutableStateOf<Pair<String, Boolean>?>(null) }
    var report by remember { mutableStateOf<Boolean?>(null) }
    var stopSent by remember { mutableStateOf(false) }
    var recovering by remember(orderId) { mutableStateOf(false) }
    val tick = ClientDisplayReads.tick("details")
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    LaunchedEffect(orderId, main.liveTick, tick) {
        group = try { ClientDisplayReads.read("details", "group:$orderId") { listOf(Repo.groupForOrder(orderId)) }.firstOrNull() } catch (e: CancellationException) { throw e } catch (_: Exception) { null }
    }
    val printing = order?.status == "printing"
    LaunchedEffect(orderId, main.liveTick, tick, printing, main.foreground) {
        if (!main.foreground) return@LaunchedEffect
        do {
            insights = try { if (printing) Repo.orderInsights(orderId) else ClientDisplayReads.read("details", "insights:$orderId") { Repo.orderInsights(orderId) } } catch (e: CancellationException) { throw e } catch (_: Exception) { insights }
            if (printing) delay(12000)
        } while (printing)
    }
    suspend fun load() {
        order = ClientDisplayReads.read("details", "order:$orderId") { listOf(Repo.order(orderId)) }.firstOrNull()
        events = ClientDisplayReads.read("details", "events:$orderId") { Repo.orderEvents(orderId) }
        images = ClientDisplayReads.read("details", "images:$orderId") { Repo.orderImages(orderId) }.withPreviews()
    }
    LaunchedEffect(orderId, main.liveTick, tick) { try { load(); error = null } catch (e: CancellationException) { throw e } catch (e: Exception) { error = friendlyError(e) } }

    val o = order
    val promised = insights?.s("promised_at")?.takeIf { it.isNotBlank() }?.let { tr("تجهز {0}", formatDate(it).let { d -> if (d.substringBefore(" ·") == formatDate(java.time.OffsetDateTime.now().toString()).substringBefore(" ·")) ltr(d.substringAfter("· ")) else ltr(d.substringBefore(" ·").take(5)) }) }
    Box(Modifier.fillMaxSize()) {
        TrackView(o?.let { trackOf(it, insights.live(), promised) }, error, onBack, { onChat(orderId) }, {
            if (o != null) { if (o.status in setOf("delivered", "rejected", "cancelled")) onReorder(o.id) else o.pickupCode?.let { qr = it to (o.status == "shipped") } }
        }) {
            if (o == null) return@TrackView
            error?.let { T(it, 15, color = C.Bad) }
            if (o.status == "new") OrderRecoveryCard(orderId, onAvailable = { recovering = it }, onDone = {
                scope.launch { try { order = Repo.order(orderId); images = Repo.orderImages(orderId).withPreviews(); Toast.makeText(context, tr("تم إرسال نفس الطلبية"), Toast.LENGTH_LONG).show() } catch (e: CancellationException) { throw e } catch (e: Exception) { error = friendlyError(e) } }
            })
            if (images.isNotEmpty()) Panel { OrderDesigns(images, o.code.toString()) }
            group?.let { g -> GroupPanel(g, { c -> qr = c to false }) { scope.launch { try { LiquidFusion.run(tr("إلغاء المسودة")) { Repo.cancelGroup(g.s("id")) }; group = Repo.groupForOrder(orderId); order = Repo.order(orderId) } catch (e: CancellationException) { throw e } catch (e: Exception) { error = friendlyError(e) } } } }
            Money(o, main, insights)
            Receive(o, context)
            if (o.status == "ready_pickup" && o.deliveryMode == "pickup") SoftButton(tr("استلمها من الصندوق بنفسك"), onBox, Modifier.fillMaxWidth())
            History(events, insights)
            if (o.status == "delivered") RatingCard(o.id)
            if (o.status !in setOf("new", "delivered", "rejected", "cancelled")) SoftButton(tr("أعد نفس الطلبية"), { onReorder(o.id) }, Modifier.fillMaxWidth())
            val taken = o.status in setOf("in_design", "ready_to_print", "printing")
            if (taken && (o.stopRequestedAt != null || stopSent)) T(if (o.status == "printing") tr("طلبت إيقاف الطباعة. الورشة توقفها الآن وتصلك النتيجة.") else tr("طلبت إلغاء الطلبية. الورشة تتعامل معها الآن وتصلك النتيجة."), 15, color = C.Bad)
            else if (taken) SoftButton(if (o.status == "printing") tr("مشكل؟ اطلب إيقاف الطباعة") else tr("مشكل؟ اطلب إلغاء الطلبية"), { report = true }, Modifier.fillMaxWidth(), color = C.Bad)
            else if (o.status !in setOf("new", "rejected", "cancelled")) SoftButton(tr("بلّغ عن مشكل في الطباعة"), { report = false }, Modifier.fillMaxWidth())
        }
        o?.let { ReadyConfetti(it.id, it.status) }
    }
    qr?.let { (code, courier) -> QrSheet(code, o?.remaining ?: 0.0, courier) { qr = null } }
    report?.let { stop -> ReportSheet(stop, { report = null }) { text ->
        if (stop) { LiquidFusion.run(tr("طلب الإلغاء")) { Repo.requestStop(orderId, text) }; stopSent = true; Toast.makeText(context, tr("وصل طلبك إلى الورشة"), Toast.LENGTH_LONG).show() }
        else { LiquidFusion.run(tr("إرسال التبليغ")) { Repo.reportIssue(orderId, text) }; Toast.makeText(context, tr("وصل تبليغك إلى الورشة"), Toast.LENGTH_LONG).show() }
    } }
}

@Composable
private fun GroupPanel(g: JsonObject, onQr: (String) -> Unit, onCancel: () -> Unit) = Panel(title = tr("مجموعة ") + g.s("code")) {
    val ready = g.s("ready") == "true"
    T(when (g.s("state")) { "draft" -> tr("مسودة غير مؤكدة"); "delivered" -> tr("تم الاستلام"); "cancelled" -> tr("ملغاة"); else -> if (ready) tr("كل الخدمات جاهزة للاستلام من الكونتوار") else tr("قيد الإنجاز — انتظر اكتمال كل الخدمات") }, 15, color = C.Soft)
    (g["orders"] as? JsonArray).orEmpty().forEach { e -> val l = e.jsonObject; val st = stateOf(l.s("status")); Line(l.s("service_name").ifBlank { l.s("service") } + " · " + ltr("MD " + l.s("code")), st.title, st.color) }
    if (g.s("reward_status") == "reserved") Line(tr("الخصم التقديري"), ltr("-") + da(g.d("reward_estimate") ?: 0.0), C.Light)
    else if ((g.d("reward_discount_amount") ?: 0.0) > 0) Line(tr("خصم المجموعة النهائي"), ltr("-") + da(g.d("reward_discount_amount") ?: 0.0), C.Light)
    Line(tr("المجموع"), da(g.d("total") ?: 0.0)); Line(tr("الباقي"), da(g.d("remaining") ?: 0.0))
    if (ready) SoftButton(tr("كود الاستلام"), { onQr(g.s("code")) }, Modifier.fillMaxWidth())
    if (g.s("state") == "draft") SoftButton(tr("إلغاء المسودة"), onCancel, Modifier.fillMaxWidth(), color = C.Bad)
}

@Composable
internal fun Money(o: Order, main: MainViewModel, insights: JsonObject?) = Panel(title = tr("الحساب")) {
    Line(tr("المجموع"), da(o.total), strong = true)
    if (insights?.s("order_type") == "products") Line(tr("عدد القطع"), ((insights["items"] as? JsonArray)?.sumOf { it.jsonObject["quantity"]?.jsonPrimitive?.intOrNull ?: 0 } ?: 0).toString())
    else Line(if (o.finalLengthCm != null) tr("الأمتار النهائية") else tr("الأمتار التقديرية"), metres(o.billedMeters))
    Line(tr("الخدمة"), shortName(o.serviceId ?: "dtf", main.serviceName(o.serviceId)))
    if (o.rewardDiscountAmount > 0) { Line(tr("سعر الطباعة قبل الخصم"), da(o.rewardGrossAmount ?: o.printAmount)); Line(tr("خصم المكافأة"), ltr("-") + da(o.rewardDiscountAmount), C.Light) }
    Line(tr("الطباعة"), da(o.printAmount))
    val free = main.settings?.freeShipMin ?: 0.0
    if (o.deliveryMode != "pickup") {
        if (o.deliveryFee <= 0.0 && free > 0 && (o.rewardGrossAmount ?: o.printAmount) > free) Line(tr("التوصيل"), tr("مجاني"))
        else if (o.deliveryFee <= 0.0 && o.shipFee != null) Line(tr("التوصيل (يُدفع للموزّع)"), da(o.shipFee!!))
        else Line(tr("التوصيل"), if (o.deliveryFee > 0) da(o.deliveryFee) else tr("يُحدَّد لاحقاً"))
    }
    if (o.amountPaid > 0) Line(tr("المدفوع"), da(o.amountPaid), C.Light)
    if (o.remaining > 0 && o.status !in setOf("rejected", "cancelled")) Line(tr("المبلغ المتبقي"), da(o.remaining), C.Gold)
    o.optLabel?.let { Line(tr("الخيارات"), it) }
    if (o.optCut && o.cutDoneAt == null && o.status in setOf("printing", "printed")) Line(tr("القصّ"), if (o.status == "printed") tr("في مرحلة القصّ") else tr("بعد الطباعة"), C.Gold)
    else if (o.optCut && o.cutDoneAt != null && o.status !in setOf("rejected", "cancelled")) Line(tr("القصّ"), tr("تمّ القصّ"), C.Light)
    if (o.status == "cancelled" && o.cancelFee > 0) { Line(tr("المطبوع قبل الإلغاء"), metres(o.cancelMeters)); Line(tr("المبلغ المستحق"), da(maxOf(0.0, o.cancelFee - o.amountPaid)), C.Bad) }
    o.clientNote?.takeIf { it.isNotBlank() }?.let { Line(tr("ملاحظة"), it) }
}

@Composable
internal fun Receive(o: Order, context: Context) = Panel(title = tr("الاستلام")) {
    if (o.status == "shipped" && o.carrier == "livreur") T(if (o.courierState == "arrived") tr("موزّع الورشة وصل لتسليم طلبيتك.") else tr("ستُسلَّم اليوم. سيتصل بك الموزّع عند الوصول."), 15, color = C.Light)
    Line(tr("الطريقة"), deliveryLabels[o.deliveryMode] ?: o.deliveryMode)
    o.shipWilaya?.let { Line(tr("الولاية"), it) }
    o.shipCommune?.let { Line(tr("البلدية"), it) }
    o.trackingNumber?.let { t ->
        Row(Modifier.fillMaxWidth().tap(tr("نسخ") + " " + t) {
            (context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("tracking", t))
            Toast.makeText(context, tr("تم النسخ"), Toast.LENGTH_SHORT).show()
        }, verticalAlignment = Alignment.CenterVertically) {
            T(tr("رقم التتبّع {0}", o.carrier?.uppercase() ?: ""), 15, color = C.Soft, modifier = Modifier.weight(1f)); T(ltr(t), 16, FontWeight.Bold, C.Light)
        }
    }
    o.shipStatus?.let { Line(tr("حالة الطرد"), shipLabels[it] ?: (o.shipStatusRaw ?: it), when (it) { "delivered" -> C.Light; "attempt", "returned" -> C.Bad; else -> C.Gold }) }
    o.shipCod?.let { Line(tr("تدفع للموزّع"), da(it)) }
    o.shipEvents?.reversed()?.take(6)?.forEach { e -> T("${e.d.orEmpty()} · ${e.s.orEmpty()}", 14, color = C.Dim) }
    Line(tr("تاريخ الطلب"), ltr(formatDate(o.createdAt)))
}

@Composable
internal fun History(events: List<OrderEvent>, insights: JsonObject?) {
    val items = (insights?.get("items") as? JsonArray).orEmpty()
    if (items.isNotEmpty()) Panel(title = tr("المنتجات")) {
        items.forEach { val i = it.jsonObject; Line(listOf(i.s("product_name"), i.s("variant_name")).filter { s -> s.isNotBlank() }.joinToString(" · "), i.s("quantity") + tr(" قطعة")) }
        val total = insights?.d("press_total") ?: 0.0
        if (total > 0) Line(tr("المكبوس"), ltr("${(insights?.d("press_done") ?: 0.0).toInt()} / ${total.toInt()}"))
    }
    val paid = (insights?.get("payments") as? JsonArray).orEmpty()
    if (paid.isNotEmpty()) Panel(title = tr("سجل الدفعات")) { paid.forEach { val p = it.jsonObject; Line(ltr(p.s("created_at").take(10)), da(p.d("amount") ?: 0.0)) } }
    val steps = events.filter { it.toStatus != null }.sortedBy { it.id }
    if (steps.isNotEmpty()) Panel(title = tr("مراحل الطلبية")) { steps.forEach { Line(stateOf(it.toStatus!!).title, ltr(formatDate(it.createdAt))) } }
}

private fun qrOf(code: String) = runCatching {
    val m = com.google.zxing.qrcode.QRCodeWriter().encode(code, com.google.zxing.BarcodeFormat.QR_CODE, 0, 0, mapOf(com.google.zxing.EncodeHintType.MARGIN to 0))
    val n = m.width
    android.graphics.Bitmap.createBitmap(IntArray(n * n) { if (m.get(it % n, it / n)) 0xFF04331A.toInt() else android.graphics.Color.WHITE }, n, n, android.graphics.Bitmap.Config.ARGB_8888).asImageBitmap()
}.getOrNull()

@Composable
internal fun QrSheet(code: String, due: Double, courier: Boolean, onClose: () -> Unit) = Sheet(onClose) {
    val qr = remember(code) { qrOf(code) }
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        T(if (courier) tr("كود التسليم") else tr("كود الاستلام"), 26, FontWeight.ExtraBold)
        T(if (courier) tr("أظهره للموزّع لتستلم طلبيتك.") else tr("أظهره في الورشة لتستلم طلبيتك."), 16, color = C.Soft, align = TextAlign.Center)
        Spacer(Modifier.height(18.dp))
        Box(Modifier.size(270.dp).background(Color.White, RoundedCornerShape(44.dp)).padding(26.dp)) { qr?.let { Image(it, tr("كود الاستلام"), Modifier.fillMaxSize(), filterQuality = FilterQuality.None) } }
        T(ltr(code.replace(Regex("^(\\d{5})(\\d+)$"), "$1 $2")), 26, FontWeight.Bold, modifier = Modifier.padding(top = 14.dp))
        if (due > 0) T(tr("المتبقي للدفع {0}", da(due)), 16, color = C.Gold)
        Spacer(Modifier.height(20.dp))
        SoftButton(tr("إغلاق"), onClose, Modifier.fillMaxWidth())
    }
}

@Composable
private fun ReportSheet(stop: Boolean, onClose: () -> Unit, send: suspend (String) -> Unit) {
    var text by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    Sheet({ if (!busy) onClose() }, if (stop) tr("طلب الإلغاء / الإيقاف") else tr("التبليغ عن مشكل")) {
        if (stop) T(tr("تُلغى الطلبية (وتُوقف طباعتها إن بدأت). إن كان المشكل منك يُحسب عليك ما طُبع فقط؛ إن كان من الورشة فلا تدفع شيئاً."), 15, color = C.Soft, modifier = Modifier.padding(bottom = 12.dp))
        TextInput(text, { text = it.take(1000) }, tr("صف المشكل (ألوان، مقاس، تقشّر...)"), lines = 5)
        error?.let { T(it, 15, color = C.Bad, modifier = Modifier.padding(top = 8.dp)) }
        Spacer(Modifier.height(16.dp))
        GoButton(if (stop) tr("أرسل الطلب") else tr("إرسال"), {
            busy = true; error = null
            scope.launch { try { send(text.trim()); onClose() } catch (e: CancellationException) { throw e } catch (e: Exception) { error = friendlyError(e) } finally { busy = false } }
        }, Modifier.fillMaxWidth(), enabled = text.isNotBlank(), busy = busy)
    }
}
