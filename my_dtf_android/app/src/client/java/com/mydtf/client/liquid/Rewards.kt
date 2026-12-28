package com.mydtf.client.liquid

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.foundation.Canvas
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.imageResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.core.content.res.ResourcesCompat
import com.mydtf.client.R
import com.mydtf.client.data.ClientSharedReads
import com.mydtf.client.data.Supa
import com.mydtf.client.data.friendlyError
import com.mydtf.client.ui.components.motionEnabled
import com.mydtf.client.ui.rewards.RewardEmailPreference
import com.mydtf.client.ui.rewards.loadRewardSnapshot
import com.mydtf.core.ltr
import com.mydtf.core.tr
import io.github.jan.supabase.postgrest.postgrest
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.put
import kotlin.math.max
import kotlin.math.roundToInt

internal data class CouponUi(val id: String, val percent: String, val code: String, val status: String, val opened: Boolean, val expires: String)
internal data class RewardsUi(val on: Boolean, val target: Int, val done: Int, val percent: String, val minimum: Double, val coupons: List<CouponUi>, val cycles: List<String>)

private fun JsonObject.t(k: String): String = (this[k] as? JsonPrimitive)?.contentOrNull.orEmpty()
private fun trim0(v: String): String = v.toDoubleOrNull()?.let { if (it % 1.0 == 0.0) it.toInt().toString() else it.toString() } ?: v

internal fun rewardsOf(d: JsonObject): RewardsUi {
    val target = (d.t("target").toIntOrNull() ?: 30).coerceIn(1, 1000)
    return RewardsUi(
        d.t("enabled") == "true", target, (d.t("progress").toIntOrNull() ?: 0).coerceIn(0, target), trim0(d.t("discount_pct")), d.t("minimum_credit").toDoubleOrNull() ?: 0.0,
        (d["coupons"] as? JsonArray).orEmpty().mapNotNull { it as? JsonObject }.map { CouponUi(it.t("id"), trim0(it.t("discount_pct")), it.t("code"), it.t("status"), it.t("opened_at").isNotBlank(), it.t("expires_at").take(10)) },
        (d["cycles"] as? JsonArray).orEmpty().mapNotNull { it as? JsonObject }.map { it.t("completed_at").take(10) },
    )
}

/** Hauteur du niveau sur le rendu 390 × 844, du vide au plein. */
private fun levelY(f: Float): Float = 628f - 388f * f.coerceIn(0f, 1f)
private const val SHIFT = 34f

/** Le flacon : rendu vide, rendu plein découpé au niveau, et la surface du liquide. */
@Composable
private fun Bottle(level: Float, tilt: Float, target: Int) {
    val empty = ImageBitmap.imageResource(R.drawable.ink_empty)
    val full = ImageBitmap.imageResource(R.drawable.ink_full)
    val context = LocalContext.current
    val pen = remember { android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply { color = android.graphics.Color.WHITE; typeface = ResourcesCompat.getFont(context, R.font.alexandria_600); textAlign = android.graphics.Paint.Align.RIGHT } }
    Canvas(Modifier.fillMaxSize()) {
        val k = max(size.width / 390f, size.height / 844f)
        val ox = (size.width - 390f * k) / 2; val oy = -SHIFT * k
        fun DrawScope.full(b: ImageBitmap) = drawImage(b, dstOffset = IntOffset(ox.roundToInt(), oy.roundToInt()), dstSize = IntSize((390 * k).roundToInt(), (844 * k).roundToInt()))
        full(empty)
        if (level >= .985f) full(full)
        else if (level > .004f) {
            val y = oy + levelY(level) * k
            val cx = ox + 195f * k; val rx = 128f * k
            val ry = (rx * ((2.5f - (.39f + level * 2.35f)) / 7.2f)).coerceAtLeast(2f * k)
            val lean = tilt * 14f * k
            val body = Path().apply {
                moveTo(0f, size.height); lineTo(0f, y - lean)
                lineTo(cx - rx, y - lean)
                cubicTo(cx - rx, y - lean + ry * 1.33f, cx + rx, y + lean + ry * 1.33f, cx + rx, y + lean)
                lineTo(size.width, y + lean); lineTo(size.width, size.height); close()
            }
            clipPath(body) { full(full) }
            val top = Path().apply {
                moveTo(cx - rx, y - lean)
                cubicTo(cx - rx, y - lean + ry * 1.33f, cx + rx, y + lean + ry * 1.33f, cx + rx, y + lean)
                cubicTo(cx + rx, y + lean - ry * 1.33f, cx - rx, y - lean - ry * 1.33f, cx - rx, y - lean); close()
            }
            drawPath(top, Brush.horizontalGradient(listOf(Color(0xFF0E8A1E), Color(0xFF39D153), Color(0xFF14A029), Color(0xFF0A6E17)), startX = cx - rx, endX = cx + rx))
            drawPath(top, Color(0x66C8FFD0), style = Stroke(1.2.dp.toPx()))
        }
        drawIntoCanvas { c ->
            pen.textSize = 15f * k
            for (i in 1..6) c.nativeCanvas.drawText("${(target * i / 6f).roundToInt()}", ox + 170f * k, oy + (levelY(i / 6f) + 5f) * k, pen)
        }
    }
}

@Composable
internal fun RewardsView(ui: RewardsUi?, error: String?, opening: Boolean, onOpen: (CouponUi) -> Unit, onRetry: () -> Unit, extra: @Composable () -> Unit = {}) {
    val motion = motionEnabled()
    val goal = if (ui == null) 0f else ui.done / ui.target.toFloat()
    val level = remember { Animatable(0f) }
    val tilt = remember { Animatable(0f) }
    LaunchedEffect(goal, motion) {
        if (!motion) { level.snapTo(goal); return@LaunchedEffect }
        launch { tilt.snapTo(1f); tilt.animateTo(0f, spring(dampingRatio = .16f, stiffness = 55f)) }
        level.animateTo(goal, spring(dampingRatio = .7f, stiffness = 40f))
    }
    val scroll = rememberScrollState()
    val gift = ui?.coupons?.firstOrNull { ui.on && it.status == "available" && !it.opened }
    Stage({
        Bottle(level.value, tilt.value, ui?.target ?: 30)
        Scrim(360.dp)
        Box(Modifier.fillMaxSize().graphicsLayer { alpha = (scroll.value / (size.height * .5f)).coerceIn(0f, .86f) }.background(C.Scrim))
    }) {
        BoxWithConstraints(Modifier.fillMaxSize()) {
            val page = maxHeight
            Column(Modifier.fillMaxSize().verticalScroll(scroll)) {
                Box(Modifier.fillMaxWidth().heightIn(min = page), contentAlignment = Alignment.BottomCenter) {
                    Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 22.dp).padding(bottom = 104.dp).rise()) {
                        if (ui == null) { if (error != null) { T(error, 16, color = C.Bad); Spacer(Modifier.height(10.dp)); SoftButton(tr("أعد المحاولة"), onRetry, Modifier.fillMaxWidth()) } }
                        else {
                            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Bottom) {
                                val left = ui.target - ui.done
                                T(if (left <= 0) tr("امتلأ، لك خصم {0}%", ui.percent) else tr("بقيت {0} طلبية", left), 27, FontWeight.ExtraBold, modifier = Modifier.weight(1f), height = 1.35f)
                                CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                                    Row(verticalAlignment = Alignment.Bottom) {
                                        T("${ui.done}", 58, FontWeight.ExtraBold, height = 1f, lines = 1)
                                        T("/${ui.target}", 25, FontWeight.SemiBold, C.Soft, height = 1.2f, lines = 1)
                                    }
                                }
                            }
                            T(tr("عند {0} طلبية تربح خصم {1}%.", ui.target, ui.percent) + if (ui.minimum > 0) " " + tr("تُحسب كل طلبية بمبلغ {0} أو أكثر.", da(ui.minimum)) else "", 16, color = C.Soft, modifier = Modifier.padding(top = 10.dp))
                            if (!ui.on) T(tr("البرنامج غير مفعّل حالياً، لا تُحسب الطلبيات بعد."), 15, color = C.Gold, modifier = Modifier.padding(top = 6.dp))
                            gift?.let { g -> Spacer(Modifier.height(14.dp)); GoButton(tr("افتح هديتك"), { onOpen(g) }, Modifier.fillMaxWidth(), busy = opening) }
                        }
                    }
                }
                if (ui != null) Column(Modifier.padding(horizontal = 16.dp).navigationBarsPadding().padding(bottom = 110.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Panel(title = tr("قسائمك")) {
                        if (ui.coupons.isEmpty()) T(tr("لا قسيمة بعد. تظهر هنا عندما يمتلئ الخزان."), 15, color = C.Soft)
                        ui.coupons.forEach { c ->
                            val fresh = c.status == "available"
                            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                T(ltr("${c.percent}%"), 26, FontWeight.ExtraBold, if (fresh) C.Light else C.Dim)
                                Spacer(Modifier.width(14.dp))
                                Column(Modifier.weight(1f)) {
                                    T(when (c.status) { "available" -> if (c.opened) tr("اخترها عند تأكيد الطلبية") else tr("هدية لم تُفتح بعد"); "reserved" -> tr("محجوزة لطلبية"); "used", "redeemed" -> tr("استُعملت"); "expired" -> tr("انتهت صلاحيتها"); else -> c.status }, 15, color = C.Soft)
                                    if (c.opened && c.code.isNotBlank()) T(ltr(c.code), 15, FontWeight.SemiBold)
                                    if (c.expires.isNotBlank()) T(tr("صالحة حتى {0}", ltr(c.expires)), 14, color = C.Dim)
                                }
                            }
                        }
                    }
                    if (ui.cycles.isNotEmpty()) Panel(title = tr("خزانات ملأتها")) { ui.cycles.forEachIndexed { i, d -> Line(tr("الخزان {0}", ui.cycles.size - i), ltr(d)) } }
                    extra()
                }
            }
        }
    }
}

@Composable
internal fun RewardsRoute() {
    var ui by remember { mutableStateOf<RewardsUi?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var opening by remember { mutableStateOf(false) }
    var won by remember { mutableStateOf<String?>(null) }
    var again by remember { mutableIntStateOf(0) }
    val revision = ClientSharedReads.rewardsRevision.collectAsState().value
    val scope = rememberCoroutineScope()
    val haptic = LocalHapticFeedback.current
    LaunchedEffect(revision, again) { try { ui = rewardsOf(loadRewardSnapshot()); error = null } catch (e: CancellationException) { throw e } catch (e: Exception) { error = tr("تعذّر تحميل المكافآت") } }
    RewardsView(ui, error, opening, { c ->
        opening = true
        scope.launch {
            try {
                val r = Supa.client.postgrest.rpc("dtf_rewards_open_coupon", buildJsonObject { put("p_coupon", c.id) }).decodeAs<JsonObject>()
                ClientSharedReads.invalidateRewards(); again++
                if (r.t("first_opened") == "true") { haptic.performHapticFeedback(HapticFeedbackType.LongPress); won = c.percent }
            } catch (e: CancellationException) { throw e } catch (e: Exception) { error = friendlyError(e) } finally { opening = false }
        }
    }, { again++ }) { RewardEmailPreference(com.mydtf.core.Lang.french) }
    won?.let { p ->
        Sheet({ won = null }) {
            Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
                T(tr("مبروك"), 24, FontWeight.Bold)
                T(ltr("$p%"), 84, FontWeight.ExtraBold, C.Light, height = 1.15f)
                T(tr("خصم لك. اختره عند تأكيد طلبيتك القادمة."), 16, color = C.Soft)
                Spacer(Modifier.height(20.dp))
                GoButton(tr("حسناً"), { won = null }, Modifier.fillMaxWidth())
            }
        }
        com.mydtf.client.ui.components.Confetti()
    }
}
