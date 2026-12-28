package com.mydtf.client.liquid

import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.mydtf.client.R
import com.mydtf.client.ui.components.motionEnabled
import com.mydtf.core.ltr
import com.mydtf.core.tr
import kotlin.math.abs

internal data class LiveUi(val id: String, val code: Long, val label: String, val progress: Float)

/** Message court au-dessus du film (fichier manquant, hors ligne, atelier fermé). */
internal data class NoticeUi(val text: String, val action: String?, val urgent: Boolean, val onClick: () -> Unit)

@Composable
internal fun HomeView(
    services: List<SvcUi>, selected: Int, onService: (Int) -> Unit, live: LiveUi?, initial: String, news: Boolean, notices: List<NoticeUi>,
    onProfile: () -> Unit, onLive: (String) -> Unit, onBell: () -> Unit, onReady: () -> Unit, onPhotos: () -> Unit, onProducts: () -> Unit, moving: Boolean = true,
    kept: KeptUi? = null, onResume: (String) -> Unit = {}, onDrop: (String) -> Unit = {},
) {
    val svc = services.getOrNull(selected.coerceIn(0, (services.size - 1).coerceAtLeast(0)))
    val look = svc?.look ?: Look.Dtf
    val motion = motionEnabled()
    var prices by remember { mutableStateOf(false) }
    var asking by remember { mutableStateOf<(() -> Unit)?>(null) }
    var dropping by remember { mutableStateOf(false) }
    fun start(go: () -> Unit) { if (kept != null) asking = go else go() }
    Stage({
        Look.entries.forEach { k ->
            val o by animateFloatAsState(if (k == look) 1f else 0f, tween(if (motion) 600 else 0), label = "o")
            val z by animateFloatAsState(if (k == look) 1f else 1.12f, spring(dampingRatio = .9f, stiffness = 60f), label = "z")
            if (o > 0f || k == look) Box(Modifier.fillMaxSize().graphicsLayer { alpha = o; scaleX = z; scaleY = z }) {
                if (k == Look.Dtf) MovingFilm(playing = moving) else Cover(k.film)
            }
        }
        Scrim(690.dp, dense = true)
    }) {
        val pick by rememberUpdatedState(onService)
        val now by rememberUpdatedState(selected)
        Box(Modifier.fillMaxSize().pointerInput(services.size) {
            var sum = 0f
            detectHorizontalDragGestures(onDragStart = { sum = 0f }, onDragEnd = {
                if (abs(sum) > 40.dp.toPx() && services.isNotEmpty()) pick((now + (if (sum > 0) 1 else services.size - 1)) % services.size)
            }) { c, dx -> c.consume(); sum += dx }
        })
        Column(Modifier.align(Alignment.TopCenter).statusBarsPadding().padding(horizontal = 16.dp).padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                Box(Modifier.tap(tr("حسابي"), onClick = onProfile).size(52.dp).glass(26.dp, Glass.Round), contentAlignment = Alignment.Center) { T(initial, 20, FontWeight.Bold) }
                if (live != null) LiveCapsule(live) { onLive(live.id) } else Box(Modifier.height(52.dp).glass(26.dp, Glass.Capsule).padding(horizontal = 22.dp), contentAlignment = Alignment.Center) { T("debieb Graphic", 16, FontWeight.Bold, lines = 1) }
                RoundGlass(I.Bell, tr("الإشعارات"), onBell, dot = news)
            }
            if (kept != null) KeptCard(kept, { onResume(kept.id) }, { dropping = true }, Modifier.rise(from = 20.dp))
            notices.forEach { n ->
                Row(
                    Modifier.fillMaxWidth().tap(onClick = n.onClick).clip(RoundedCornerShape(24.dp)).background(if (n.urgent) Color(0xF08C1D18) else Color(0xD9082013)).padding(horizontal = 18.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    T(n.text, 15, FontWeight.Medium, modifier = Modifier.weight(1f))
                    n.action?.let { Spacer(Modifier.width(12.dp)); T(it, 15, FontWeight.Bold, if (n.urgent) C.Gold else C.Light) }
                }
            }
        }
        val insets = WindowInsets.systemBars.asPaddingValues()
        // Petit écran avec une commande gardée : les cartes se resserrent pour que rien ne se chevauche.
        BoxWithConstraints(Modifier.align(Alignment.BottomCenter)) {
        val room = maxHeight - insets.calculateTopPadding() - insets.calculateBottomPadding()
        val tight = kept != null && room < 690.dp; val tiny = kept != null && room < 640.dp
        Column(Modifier.navigationBarsPadding().padding(bottom = 98.dp).rise()) {
            if (!tiny) Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp), verticalAlignment = Alignment.Bottom) {
                Column(Modifier.weight(1f)) {
                    val name = svc?.name ?: "DTF"
                    T(name, if (name.length > 8) 38 else 54, FontWeight.ExtraBold, height = 1.1f, lines = 1)
                    T(svc?.about.orEmpty(), 16, color = C.Soft, modifier = Modifier.padding(top = 4.dp))
                }
                if (svc != null) Column(Modifier.tap(enabled = svc.tiers.isNotEmpty() || svc.price < svc.base) { prices = true }, horizontalAlignment = Alignment.CenterHorizontally) {
                    T(ltr(Math.round(svc.price).toString()), 30, FontWeight.Bold, height = 1.3f)
                    T(tr("دج للمتر"), 16, color = C.Soft)
                }
            }
            val row = rememberLazyListState()
            LaunchedEffect(selected) { if (services.isNotEmpty()) row.animateScrollToItem((selected - 1).coerceAtLeast(0)) }
            LazyRow(state = row, contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(top = 12.dp, bottom = 6.dp)) {
                itemsIndexed(services, key = { _, s -> s.id }) { i, s -> Pill(s.name, i == selected, { onService(i) }) }
            }
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                WayCard(tr("ملف جاهز"), tr("إلى الآلة مباشرة"), R.drawable.o_ready, 134.dp, false, 0, { start(onReady) }, Modifier.weight(1f), tight)
                WayCard(tr("صور للتصميم"), tr("المصمم يجهزها لك"), R.drawable.o_photos, 168.dp, true, 1250, { start(onPhotos) }, Modifier.weight(1f), tight)
            }
            Row(
                Modifier.padding(horizontal = 16.dp).padding(top = 10.dp).fillMaxWidth().tap(onClick = onProducts).height(64.dp).glass(32.dp, Glass.Bar).padding(start = 7.dp, end = 20.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Image(painterResource(R.drawable.objets), null, Modifier.size(50.dp).clip(CircleShape), contentScale = ContentScale.Crop)
                T(tr("الطباعة على المنتجات"), 17, FontWeight.SemiBold, modifier = Modifier.weight(1f), lines = 1)
                Icon(I.out, null, tint = Color.White, modifier = Modifier.size(22.dp))
            }
        }
        }
    }
    if (kept != null) {
        asking?.let { go -> KeptSheet(kept, { asking = null; onResume(kept.id) }, { asking = null; go() }, { asking = null }) }
        if (dropping) DropSheet(kept, { dropping = false; onDrop(kept.id) }, { dropping = false })
    }
    if (prices && svc != null) Sheet({ prices = false }, svc.name) {
        if (svc.price < svc.base) { T(tr("سعر خاص بحسابك"), color = C.Light, weight = FontWeight.SemiBold); Line(tr("السعر العادي"), da(svc.base)) }
        Line(tr("سعر المتر"), da(svc.price), strong = true)
        svc.tiers.forEach { (m, p) -> Line(tr("من {0} م", ltr(if (m % 1.0 == 0.0) m.toInt().toString() else m.toString())), da(p)) }
        Spacer(Modifier.height(16.dp))
        SoftButton(tr("إغلاق"), { prices = false }, Modifier.fillMaxWidth())
    }
}

/** Un des deux chemins : son objet 3D sort de la carte et flotte doucement. */
@Composable
private fun WayCard(title: String, sub: String, @androidx.annotation.DrawableRes art: Int, wide: androidx.compose.ui.unit.Dp, sun: Boolean, late: Int, onClick: () -> Unit, modifier: Modifier, tight: Boolean = false) {
    val motion = motionEnabled()
    val t = androidx.compose.animation.core.rememberInfiniteTransition(label = "float")
    val y by t.animateFloat(
        0f, if (motion) 1f else 0f,
        androidx.compose.animation.core.infiniteRepeatable(tween(2500, easing = androidx.compose.animation.core.FastOutSlowInEasing), androidx.compose.animation.core.RepeatMode.Reverse, androidx.compose.animation.core.StartOffset(late)), label = "y",
    )
    val ink = if (sun) Color(0xFF2B1D00) else Color.White
    Box(modifier.tap(title + tr("، ") + sub, onClick = onClick).height(if (tight) 176.dp else 222.dp)) {
        Box(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(if (tight) 146.dp else 178.dp).then(
                if (sun) Modifier.gloss(40.dp, color = C.Amber, light = Color(0xA6FFFFFF), dark = Color(0x66BE6000), halo = Color(0x66000000)) else Modifier.gloss(40.dp)
            ),
        )
        Image(
            painterResource(art), null, Modifier.align(Alignment.TopCenter).padding(top = if (sun) 8.dp else 0.dp).width(if (tight) wide * .74f else wide).graphicsLayer { translationY = -6.dp.toPx() * y; rotationZ = -1.2f * y },
            contentScale = ContentScale.FillWidth,
        )
        Column(Modifier.align(Alignment.BottomStart).padding(start = 18.dp, end = 10.dp, bottom = 13.dp)) {
            T(title, 21, FontWeight.Bold, ink, lines = 1, height = 1.35f, fit = true)
            T(sub, 14, color = ink, lines = 1, fit = true)
        }
    }
}

@Composable
private fun LiveCapsule(o: LiveUi, onClick: () -> Unit) {
    Row(
        Modifier.tap(tr("طلبية #{0}", o.code) + " " + o.label, onClick = onClick).height(52.dp).glass(26.dp, Glass.Capsule).padding(horizontal = 18.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Canvas(Modifier.size(26.dp)) {
            val w = 4.dp.toPx(); val s = Stroke(w, cap = StrokeCap.Round)
            val box = androidx.compose.ui.geometry.Size(size.width - w, size.height - w); val o0 = androidx.compose.ui.geometry.Offset(w / 2, w / 2)
            drawArc(Color(0x4DFFFFFF), 0f, 360f, false, o0, box, style = s)
            drawArc(C.Live, -90f, 360f * o.progress.coerceIn(.04f, 1f), false, o0, box, style = s)
        }
        T(ltr("MD ${o.code}"), 16, FontWeight.SemiBold, lines = 1)
        T(o.label, 16, FontWeight.SemiBold, lines = 1)
    }
}
