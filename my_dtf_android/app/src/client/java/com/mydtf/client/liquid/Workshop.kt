package com.mydtf.client.liquid

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mydtf.client.data.friendlyError
import com.mydtf.client.ui.MainViewModel
import com.mydtf.client.ui.formatDate
import com.mydtf.client.ui.components.SupportWhatsAppDialog
import com.mydtf.core.ltr
import com.mydtf.core.tr
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

internal data class BubbleUi(val id: Long, val mine: Boolean, val text: String, val time: String, val order: OrderUi? = null)

/** Discussion avec l'atelier : une réponse liée à une commande montre son film. */
@Composable
internal fun WorkshopView(
    status: String, open: Boolean, bubbles: List<BubbleUi>, orders: List<OrderUi>, linked: OrderUi?, onLink: (OrderUi?) -> Unit,
    onSend: suspend (String) -> Unit, onOrder: (String) -> Unit, onWhatsApp: () -> Unit, onCall: (() -> Unit)?, tabs: Boolean, onBack: () -> Unit,
) {
    var text by rememberSaveable { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var choose by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val list = rememberLazyListState()
    val typing = WindowInsets.ime.getBottom(LocalDensity.current) > 0
    fun say(t: String, clear: Boolean) {
        if (busy || t.isBlank()) return
        busy = true; error = null
        scope.launch { try { onSend(t.trim()); if (clear) text = "" } catch (e: CancellationException) { throw e } catch (e: Exception) { error = friendlyError(e) } finally { busy = false } }
    }
    LaunchedEffect(bubbles.size, typing) { if (bubbles.isNotEmpty()) list.animateScrollToItem(bubbles.size - 1) }
    Stage({ Cover(Look.Dtf.haze) }) {
        Column(Modifier.fillMaxSize().statusBarsPadding().imePadding()) {
            Row(Modifier.fillMaxWidth().padding(start = 22.dp, end = 16.dp, top = 14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                if (!tabs) RoundGlass(I.back, tr("رجوع"), onBack)
                Column(Modifier.weight(1f)) {
                    T(tr("الورشة"), if (tabs) 38 else 28, FontWeight.ExtraBold, height = 1.25f)
                    T(status, 16, color = if (open) C.Soft else C.Gold)
                }
                onCall?.let { RoundGlass(I.Phone, tr("اتصل بالورشة"), it) }
                RoundGlass(I.WhatsApp, tr("واتساب"), onWhatsApp)
            }
            LazyColumn(Modifier.weight(1f).fillMaxWidth(), list, PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp, Alignment.Bottom)) {
                if (bubbles.isEmpty()) item { T(tr("اكتب لنا أو اختر سؤالاً، ونرد عليك هنا."), 16, color = C.Soft, modifier = Modifier.padding(6.dp)) }
                items(bubbles, key = { it.id }) { b -> Bubble(b, onOrder, Modifier.animateItem()) }
            }
            error?.let { T(it, 15, color = C.Bad, modifier = Modifier.padding(horizontal = 22.dp, vertical = 4.dp)) }
            if (!typing) Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 10.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(tr("أين وصلت طلبيتي؟"), tr("كم سعر المتر؟"), tr("أريد تعديل التصميم"), tr("لدي مشكلة في الطلبية")).forEach { q -> Pill(q, false, { say(q, false) }, enabled = !busy) }
            }
            if (linked != null) Row(Modifier.padding(horizontal = 16.dp).padding(bottom = 8.dp).tap(tr("بدون طلبية")) { onLink(null) }.clip(RoundedCornerShape(20.dp)).background(Color.White).padding(horizontal = 16.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                T(ltr("MD ${linked.code}"), 15, FontWeight.Bold, C.Ink); Icon(I.Close, null, tint = C.Ink, modifier = Modifier.size(15.dp))
            }
            Row(
                Modifier.navigationBarsPadding().padding(horizontal = 16.dp).padding(bottom = if (typing || !tabs) 12.dp else 96.dp).fillMaxWidth().heightIn(min = 64.dp).glass(32.dp, Glass.Bar).padding(horizontal = 7.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (orders.isNotEmpty()) Box(Modifier.tap(tr("ربط الرسالة بطلبية")) { choose = true }.size(48.dp), contentAlignment = Alignment.Center) { Icon(I.Orders, null, tint = if (linked != null) C.Mint else C.Soft, modifier = Modifier.size(24.dp)) }
                Box(Modifier.weight(1f).padding(horizontal = 10.dp, vertical = 14.dp), contentAlignment = Alignment.CenterStart) {
                    if (text.isEmpty()) T(tr("اكتب رسالتك"), 17, color = C.Soft)
                    BasicTextField(text, { text = it.take(2000) }, Modifier.fillMaxWidth().semantics { contentDescription = tr("اكتب رسالتك") }, maxLines = 4, textStyle = TextStyle(fontFamily = Alexandria, fontSize = 17.sp, lineHeight = 25.sp, color = Color.White), cursorBrush = SolidColor(C.Live))
                }
                Box(Modifier.tap(tr("أرسل"), text.isNotBlank() && !busy) { say(text, true) }.size(50.dp).background(if (text.isBlank()) Color(0x33FFFFFF) else C.Go, CircleShape), contentAlignment = Alignment.Center) {
                    if (busy) CircularProgressIndicator(Modifier.size(22.dp), color = Color.White, strokeWidth = 2.5.dp) else Icon(I.Up, null, tint = Color.White, modifier = Modifier.size(24.dp))
                }
            }
        }
    }
    if (choose) Sheet({ choose = false }, tr("ربط الرسالة بطلبية")) {
        Column(Modifier.heightIn(max = 460.dp).verticalScroll(rememberScrollState())) {
            orders.take(15).forEach { o ->
                Row(Modifier.fillMaxWidth().tap { onLink(o); choose = false }.padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    Strip(o.look, Modifier.size(84.dp, 52.dp), radius = 18, dead = o.state.step < 0)
                    Column { T(ltr("MD ${o.code}"), 17, FontWeight.Bold); T(o.state.title, 14, color = o.state.color) }
                }
            }
        }
    }
}

@Composable
private fun Bubble(b: BubbleUi, onOrder: (String) -> Unit, modifier: Modifier) {
    Box(modifier.fillMaxWidth(), contentAlignment = if (b.mine) Alignment.CenterStart else Alignment.CenterEnd) {
        val shape = if (b.mine) RoundedCornerShape(topStart = 8.dp, topEnd = 26.dp, bottomEnd = 26.dp, bottomStart = 26.dp) else RoundedCornerShape(topStart = 26.dp, topEnd = 8.dp, bottomEnd = 26.dp, bottomStart = 26.dp)
        Column(Modifier.widthIn(max = 300.dp).clip(shape).background(if (b.mine) C.Go else Color(0x33FFFFFF)).padding(horizontal = 18.dp, vertical = 12.dp)) {
            T(b.text, 16)
            b.order?.let { o ->
                if (b.mine) T(ltr("MD ${o.code}"), 14, FontWeight.Bold, C.Soft)
                else Box(Modifier.padding(top = 10.dp).tap(tr("طلبية #{0}", o.code)) { onOrder(o.id) }) {
                    Strip(o.look, Modifier.size(250.dp, 84.dp), printed = o.printed, radius = 22, dead = o.state.step < 0)
                    T(ltr("MD ${o.code}"), 15, FontWeight.Bold, modifier = Modifier.align(Alignment.BottomStart).padding(8.dp).background(Color(0xD904140A), CircleShape).padding(horizontal = 12.dp, vertical = 3.dp))
                }
            }
            T(b.time, 13, color = Color(0xCCE6F5E9), modifier = Modifier.padding(top = 2.dp))
        }
    }
}

@Composable
internal fun WorkshopRoute(main: MainViewModel, preset: String?, tabs: Boolean, live: Map<String, Float>, onBack: () -> Unit, onOrder: (String) -> Unit) {
    val context = LocalContext.current
    var wa by remember { mutableStateOf(false) }
    val cards = main.orders.map { it.ui(main.serviceName(it.serviceId), live[it.id]) }
    val byId = cards.associateBy { it.id }
    var link by rememberSaveable { mutableStateOf(preset) }
    LaunchedEffect(main.messages.size) { main.markChatRead() }
    val s = main.settings
    WorkshopView(
        if (s?.isOpen == false) s.openNote?.takeIf { it.isNotBlank() } ?: tr("مغلقة الآن، نرد عند الفتح") else tr("مفتوحة الآن"), s?.isOpen != false,
        main.messages.map { BubbleUi(it.id, !it.fromStaff, it.body, ltr(formatDate(it.createdAt)), it.orderId?.let(byId::get)) }, cards, link?.let(byId::get), { link = it?.id },
        { main.send(it, link?.takeIf { id -> byId.containsKey(id) }) }, onOrder, { wa = true },
        s?.workshopPhone?.takeIf { it.isNotBlank() }?.let { p -> { runCatching { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + p.replace(" ", "")))) }; Unit } }, tabs, onBack,
    )
    if (wa) SupportWhatsAppDialog { wa = false }
}
