package com.mydtf.client.liquid

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.BiasAlignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.mydtf.client.data.Order
import com.mydtf.client.ui.formatDate
import com.mydtf.core.ltr
import com.mydtf.core.tr

/** État affiché d'une commande : mots courts et couleur. */
internal data class StateUi(val title: String, val short: String, val color: Color, val step: Int, val progress: Float)

internal fun stateOf(status: String, waiting: Boolean = false): StateUi = when {
    waiting && status !in setOf("rejected", "cancelled", "delivered") -> StateUi(tr("بانتظار تأكيد الورشة"), tr("بانتظار التأكيد"), C.Gold, 0, .08f)
    status == "new" -> StateUi(tr("وصلت إلى الورشة"), tr("وصلت"), C.Light, 0, .12f)
    status == "in_design" -> StateUi(tr("عند المصمم"), tr("عند المصمم"), C.Violet, 1, .28f)
    status == "ready_to_print" -> StateUi(tr("تنتظر الطباعة"), tr("تنتظر"), C.Gold, 1, .42f)
    status == "printing" -> StateUi(tr("تُطبع الآن"), tr("تُطبع"), C.Light, 2, .5f)
    status == "printed" -> StateUi(tr("انتهت الطباعة"), tr("طُبعت"), C.Light, 3, .85f)
    status == "ready_pickup" -> StateUi(tr("جاهزة للاستلام"), tr("جاهزة"), C.Gold, 4, 1f)
    status == "shipped" -> StateUi(tr("في الطريق إليك"), tr("في الطريق"), C.Gold, 4, .95f)
    status == "delivered" -> StateUi(tr("استلمتها"), tr("استلمتها"), C.Soft, 5, 1f)
    status == "rejected" -> StateUi(tr("مرفوضة"), tr("مرفوضة"), C.Bad, -1, 0f)
    status == "cancelled" -> StateUi(tr("ملغاة"), tr("ملغاة"), C.Bad, -1, 0f)
    else -> StateUi(status, status, C.Soft, 0, 0f)
}

internal data class OrderUi(
    val id: String, val code: Long, val look: Look, val what: String, val price: Double, val state: StateUi, val status: String,
    val date: String, val printed: Float? = null, val reason: String? = null,
)

internal fun Order.ui(serviceName: String, live: Float?): OrderUi {
    val s = stateOf(status, needsConfirmation)
    val name = shortName(serviceId ?: "dtf", serviceName)
    return OrderUi(id, code, lookOf(serviceId), if (billedMeters > 0) name + tr("، ") + metres(billedMeters) else name, total, s, status, formatDate(createdAt).substringBefore(" ·"),
        printed = if (status == "printing") live else null, reason = (if (status == "rejected") rejectReason else if (status == "cancelled") cancelReason ?: rejectReason else null)?.takeIf { it.isNotBlank() })
}

private val PAST = setOf("delivered", "rejected", "cancelled")

/** Bande de film d'une commande ; la partie pas encore imprimée reste sombre. */
@Composable
internal fun Strip(look: Look, modifier: Modifier = Modifier, printed: Float? = null, dead: Boolean = false, radius: Int = 36, waiting: Boolean = false) {
    val grey = remember(waiting) { ColorFilter.colorMatrix(ColorMatrix().apply { setToSaturation(if (waiting) .45f else 0f) }) }
    Box(modifier.clip(RoundedCornerShape(radius.dp)).background(C.Sheet).drawWithContent { drawContent(); rim(radius.dp.toPx().coerceAtMost(size.height / 2), .7f, .4f) }) {
        Image(
            painterResource(look.film), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop,
            alignment = BiasAlignment(0f, if (dead) -.70f else look.bias), colorFilter = if (dead || waiting) grey else null, alpha = if (dead) .7f else if (waiting) .75f else 1f,
        )
        if (printed != null && printed < 1f) Row(Modifier.align(Alignment.CenterEnd).fillMaxHeight().fillMaxWidth((1f - printed).coerceIn(.02f, 1f))) {
            Box(Modifier.width(4.dp).fillMaxHeight().background(C.Live)); Box(Modifier.fillMaxSize().background(Color(0xC7020C06)))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun OrdersView(orders: List<OrderUi>, loading: Boolean, offline: Boolean, refreshing: Boolean, onRefresh: () -> Unit, onOpen: (String) -> Unit, owed: Double = 0.0, kept: List<KeptUi> = emptyList(), onResume: (String) -> Unit = {}) {
    var filter by rememberSaveable { mutableIntStateOf(0) }
    var search by rememberSaveable { mutableStateOf(false) }
    var q by rememberSaveable { mutableStateOf("") }
    val list = orders.filter { o ->
        when (filter) { 1 -> o.status !in PAST && o.status != "ready_pickup"; 2 -> o.status == "ready_pickup"; 3 -> o.status in PAST; else -> true } && (q.isBlank() || o.code.toString().contains(q.trim()))
    }
    val saved = if (filter < 2 && q.isBlank()) kept else emptyList()
    Box(Modifier.fillMaxSize().background(C.Bg)) {
        PullToRefreshBox(refreshing, onRefresh, Modifier.fillMaxSize()) {
            LazyColumn(Modifier.fillMaxSize().statusBarsPadding(), contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 14.dp, bottom = 130.dp)) {
                item(key = "head") {
                    Row(Modifier.fillMaxWidth().padding(horizontal = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                        T(tr("طلبياتي"), 38, FontWeight.ExtraBold, modifier = Modifier.weight(1f), height = 1.25f)
                        if (owed > 0) Column(horizontalAlignment = Alignment.End) { T(tr("الباقي عليك"), 14, color = C.Soft, lines = 1); T(da(owed), 21, FontWeight.Bold, C.Gold, lines = 1, height = 1.3f) }
                        Box(Modifier.tap(tr("بحث برقم الطلبية")) { search = !search; if (!search) q = "" }.size(52.dp), contentAlignment = Alignment.Center) {
                            Icon(if (search) I.Close else I.Search, null, tint = Color.White, modifier = Modifier.size(26.dp))
                        }
                    }
                    if (search) TextInput(q, { v -> q = com.mydtf.client.ui.components.numericText(v).filter { it.isDigit() }.take(9) }, tr("رقم الطلبية"), Modifier.padding(top = 10.dp), keyboard = KeyboardType.Number)
                    Row(Modifier.fillMaxWidth().padding(top = 14.dp, bottom = 22.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        listOf(tr("الكل"), tr("الجارية"), tr("جاهزة"), tr("السابقة")).forEachIndexed { i, t ->
                            Box(
                                Modifier.weight(1f).tap { filter = i }.height(46.dp).clip(RoundedCornerShape(23.dp)).background(if (i == filter) Color.White else Color(0x1FFFFFFF)),
                                contentAlignment = Alignment.Center,
                            ) { T(t, 15, FontWeight.SemiBold, if (i == filter) C.Ink else Color.White, lines = 1) }
                        }
                    }
                    if (offline) T(tr("بدون إنترنت، هذه آخر نسخة محفوظة."), 15, color = C.Gold, modifier = Modifier.padding(start = 8.dp, end = 8.dp, bottom = 16.dp))
                }
                items(saved, key = { "kept-" + it.id }) { k -> KeptRow(k, Modifier.animateItem()) { onResume(k.id) } }
                if (list.isEmpty() && saved.isEmpty()) item(key = "none") {
                    T(if (loading) tr("لحظة…") else if (orders.isEmpty()) tr("لا طلبيات بعد. أول طلبية لك تظهر هنا.") else tr("لا توجد طلبية هنا."), 16, color = C.Dim, align = TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(vertical = 60.dp))
                }
                items(list, key = { it.id }) { o -> OrderCard(o, Modifier.animateItem()) { onOpen(o.id) } }
            }
        }
    }
}

@Composable
private fun OrderCard(o: OrderUi, modifier: Modifier, onClick: () -> Unit) {
    Column(modifier.fillMaxWidth().tap(onClick = onClick).padding(bottom = 24.dp)) {
        Strip(o.look, Modifier.fillMaxWidth().height(138.dp), printed = o.printed, dead = o.state.step < 0)
        Row(Modifier.fillMaxWidth().padding(start = 8.dp, end = 8.dp, top = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            T(ltr("MD ${o.code}"), 21, FontWeight.Bold, modifier = Modifier.weight(1f), lines = 1)
            T(da(o.price), 17, FontWeight.Bold, lines = 1)
        }
        Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp), verticalAlignment = Alignment.Top) {
            T(o.state.title + (o.reason?.let { tr("، ") + it } ?: if (o.status == "delivered") " " + o.date else ""), 16, FontWeight.SemiBold, o.state.color, modifier = Modifier.weight(1f), lines = 2)
            Spacer(Modifier.width(10.dp))
            T(o.what, 16, color = C.Dim, lines = 1)
        }
    }
}
