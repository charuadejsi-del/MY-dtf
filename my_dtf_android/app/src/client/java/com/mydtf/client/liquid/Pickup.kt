package com.mydtf.client.liquid

import android.Manifest
import android.app.Activity
import android.content.ContextWrapper
import android.content.pm.PackageManager
import android.graphics.Matrix
import android.graphics.Paint
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateColorAsState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.animateRectAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.BiasAlignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.core.content.res.ResourcesCompat
import com.mydtf.client.R
import com.mydtf.client.data.BoxClaim
import com.mydtf.client.data.BoxInfo
import com.mydtf.client.data.Repo
import com.mydtf.client.data.friendlyError
import com.mydtf.client.ui.MainViewModel
import com.mydtf.client.ui.components.motionEnabled
import com.mydtf.core.ltr
import com.mydtf.core.tr
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.max
import kotlin.math.roundToInt

/** Dix chiffres sous le code ; chiffres arabes acceptés. */
internal fun boxCode(t: String): String? = Regex("""\d{10}""").find(t.map { if (it in '٠'..'٩') '0' + (it - '٠') else it }.joinToString(""))?.value

/** Coins de l'étiquette sur l'image de la boîte (fractions de largeur et de hauteur). */
private val LABEL = floatArrayOf(.51452f, .44505f, .72791f, .4574f, .71834f, .57628f, .51392f, .56227f)
private const val BOX_W = 720f
private const val BOX_H = 1558f

/** La boîte de l'atelier ; son étiquette porte le vrai numéro et le vrai code de la commande. */
@Composable
internal fun BoxScope.BoxScene(title: String, code: String?, open: Boolean = false, lift: Float = 0f) {
    val motion = motionEnabled()
    val qr = remember(code) { code?.let { qrOf(it)?.asAndroidBitmap() } }
    val context = LocalContext.current
    val face = remember { ResourcesCompat.getFont(context, R.font.alexandria_800) }
    val pen = remember { Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG) }
    val move = Modifier.fillMaxSize().graphicsLayer { translationY = -lift.dp.toPx() }
    Box(move) {
        Cover(if (open && !motion) R.drawable.box_open else R.drawable.box_closed)
        if (open && motion) OneShot(R.raw.box_open, BOX_W, BOX_H)
        Canvas(Modifier.fillMaxSize()) {
            val k = max(size.width / BOX_W, size.height / BOX_H)
            val ox = (size.width - BOX_W * k) / 2; val oy = (size.height - BOX_H * k) / 2
            val dst = FloatArray(8) { i -> if (i % 2 == 0) LABEL[i] * BOX_W * k + ox else LABEL[i] * BOX_H * k + oy }
            val m = Matrix().apply { setPolyToPoly(floatArrayOf(0f, 0f, 660f, 0f, 660f, 875f, 0f, 875f), 0, dst, 0, 4) }
            drawIntoCanvas { c ->
                val nc = c.nativeCanvas
                nc.save(); nc.concat(m)
                pen.color = 0xFF0B1A10.toInt(); pen.typeface = face; pen.textAlign = Paint.Align.CENTER
                pen.textSize = 100f; val w = pen.measureText(title); if (w > 580f) pen.textSize = 100f * 580f / w
                nc.drawText(title, 330f, 128f, pen)
                if (qr != null) {
                    pen.isFilterBitmap = false; nc.drawBitmap(qr, null, android.graphics.RectF(75f, 175f, 585f, 685f), pen); pen.isFilterBitmap = true
                    pen.textSize = 62f; nc.drawText(code!!.replace(Regex("^(\\d{5})(\\d+)$"), "$1 $2"), 330f, 768f, pen)
                }
                pen.color = 0xFF18A92C.toInt(); nc.drawRect(75f, 806f, 585f, 820f, pen)
                nc.restore()
            }
        }
    }
}

/** Curseur à tirer jusqu'au bout : un geste voulu, pas un appui par erreur. */
@Composable
internal fun SlideToConfirm(text: String, label: String, busy: Boolean, retry: Int, onDone: () -> Unit, modifier: Modifier = Modifier) {
    val scope = rememberCoroutineScope()
    val haptic = LocalHapticFeedback.current
    val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
    val at = remember { Animatable(0f) }
    val done by rememberUpdatedState(onDone)
    val locked by rememberUpdatedState(busy)
    LaunchedEffect(retry) { if (retry > 0) at.animateTo(0f, spring(dampingRatio = .6f, stiffness = 260f)) }
    BoxWithConstraints(modifier.fillMaxWidth().height(78.dp).glass(39.dp, Glass.Capsule)) {
        val run = with(LocalDensity.current) { (maxWidth - 78.dp).toPx() }
        val fill = maxWidth - 78.dp
        Box(Modifier.fillMaxHeight().width(78.dp + fill * at.value).clip(RoundedCornerShape(39.dp)).background(Color(0x9918A92C)))
        Box(Modifier.fillMaxSize().padding(start = 82.dp, end = 18.dp).graphicsLayer { alpha = (1f - at.value * 1.8f).coerceIn(0f, 1f) }, contentAlignment = Alignment.Center) { T(text, 17, FontWeight.SemiBold, align = TextAlign.Center, lines = 2, height = 1.3f) }
        Box(
            Modifier.offset { IntOffset((6.dp.toPx() + at.value * run).roundToInt(), 6.dp.roundToPx()) }.size(66.dp)
                .semantics { contentDescription = label; onClick(label) { if (!locked) done(); true } }
                .pointerInput(rtl, run) {
                    detectHorizontalDragGestures(
                        onDragCancel = { scope.launch { at.animateTo(0f) } },
                        onDragEnd = {
                            scope.launch {
                                if (at.value > .82f && !locked) { haptic.performHapticFeedback(HapticFeedbackType.LongPress); at.animateTo(1f, spring(stiffness = 700f)); done() }
                                else at.animateTo(0f, spring(dampingRatio = .55f, stiffness = 260f))
                            }
                        },
                    ) { c, dx -> c.consume(); if (!locked) scope.launch { at.snapTo((at.value + (if (rtl) -dx else dx) / run).coerceIn(0f, 1f)) } }
                }.gloss(null),
            contentAlignment = Alignment.Center,
        ) { if (busy) CircularProgressIndicator(Modifier.size(26.dp), color = Color.White, strokeWidth = 3.dp) else Icon(I.next, null, tint = Color.White, modifier = Modifier.size(28.dp)) }
    }
}

/** Caméra avec un cadre de verre qui se referme sur le code trouvé. */
@Composable
internal fun ScanView(message: String, error: String?, lock: Rect?, torch: Boolean, onTorch: () -> Unit, onType: () -> Unit, onBack: () -> Unit, camera: @Composable () -> Unit) {
    val motion = motionEnabled()
    val t = rememberInfiniteTransition(label = "sweep")
    val sweep by t.animateFloat(0f, if (motion) 1f else 0f, infiniteRepeatable(tween(1900, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "y")
    Stage({ camera() }) {
        BoxWithConstraints(Modifier.fillMaxSize()) {
            val d = LocalDensity.current
            val w = with(d) { maxWidth.toPx() }; val h = with(d) { maxHeight.toPx() }; val side = with(d) { minOf(270.dp, maxWidth - 96.dp).toPx() }
            val idle = Rect(Offset((w - side) / 2, h * .49f - side / 2), Size(side, side))
            val box by animateRectAsState(lock ?: idle, spring(dampingRatio = .62f, stiffness = 210f), label = "cadre")
            val rim by animateColorAsState(if (lock != null) C.Live else Color.White, tween(250), label = "bord")
            val corner by animateFloatAsState(with(d) { (if (lock != null) 26.dp else 62.dp).toPx() }, label = "coin")
            Canvas(Modifier.fillMaxSize()) {
                val r = CornerRadius(corner.coerceAtMost(box.minDimension / 2), corner.coerceAtMost(box.minDimension / 2))
                val hole = Path().apply { addRoundRect(RoundRect(box, r)) }
                drawPath(Path().apply { fillType = PathFillType.EvenOdd; addRect(Rect(Offset.Zero, size)); addPath(hole) }, Color(0x8C000C05))
                clipPath(hole) {
                    if (lock == null) {
                        val band = 70.dp.toPx(); val y = box.top - band + (box.height) * sweep
                        drawRect(Brush.verticalGradient(listOf(Color.Transparent, Color(0x8C5CF07C)), startY = y, endY = y + band), Offset(box.left, y), Size(box.width, band))
                        drawRect(Color(0xFFB8FFC6), Offset(box.left, y + band), Size(box.width, 2.dp.toPx()))
                    }
                    // épaisseur du verre
                    for (i in 1..7) drawRoundRect(rim.copy(alpha = .16f * (1f - i / 8f)), box.topLeft + Offset(i * 2.dp.toPx(), i * 2.dp.toPx()), Size(box.width - i * 4.dp.toPx(), box.height - i * 4.dp.toPx()), r, style = Stroke(3.dp.toPx()))
                }
                val line = (if (lock != null) 5.dp else 2.dp).toPx()
                drawRoundRect(rim, box.topLeft, box.size, r, style = Stroke(line))
            }
        }
        Row(Modifier.align(Alignment.TopCenter).statusBarsPadding().padding(horizontal = 16.dp).padding(top = 8.dp).fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            RoundGlass(I.back, tr("رجوع"), onBack)
            T(tr("امسح علبتك"), 20, FontWeight.Bold, modifier = Modifier.weight(1f), align = TextAlign.Center, lines = 1)
            Box(Modifier.tap(tr("ضوء الهاتف"), onClick = onTorch).size(52.dp).glass(26.dp, Glass.Round), contentAlignment = Alignment.Center) { Icon(I.Torch, null, tint = if (torch) C.Amber else Color.White, modifier = Modifier.size(25.dp)) }
        }
        Column(Modifier.align(Alignment.TopCenter).statusBarsPadding().padding(start = 30.dp, end = 30.dp, top = 118.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            T(message, 25, FontWeight.ExtraBold, align = TextAlign.Center)
            error?.let { T(it, 16, FontWeight.Medium, C.Gold, Modifier.padding(top = 6.dp), TextAlign.Center) }
        }
        Box(Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(horizontal = 16.dp).padding(bottom = 16.dp).fillMaxWidth().tap(onClick = onType).height(64.dp).glass(32.dp, Glass.Bar), contentAlignment = Alignment.Center) { T(tr("اكتب الرقم بدل المسح"), 17, FontWeight.SemiBold) }
    }
}

/** Saisie des dix chiffres, une case par chiffre. */
@Composable
internal fun TypeSheet(typed: String, onTyped: (String) -> Unit, busy: Boolean, error: String?, onOk: () -> Unit, onClose: () -> Unit) = Sheet(onClose, tr("اكتب رقم العلبة")) {
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { delay(350); runCatching { focus.requestFocus() } }
    T(tr("10 أرقام، تجدها تحت الكود."), 16, color = C.Soft)
    Spacer(Modifier.height(18.dp))
    val label = tr("رقم العلبة")
    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
        BasicTextField(
            typed, { v -> onTyped(com.mydtf.client.ui.components.numericText(v).filter { it.isDigit() }.take(10)) }, Modifier.fillMaxWidth().focusRequester(focus).semantics { contentDescription = label },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), singleLine = true, cursorBrush = SolidColor(Color.Transparent),
            decorationBox = {
                Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    repeat(10) { i ->
                        if (i == 5) Spacer(Modifier.width(3.dp))
                        val c = typed.getOrNull(i)
                        Box(
                            Modifier.weight(1f).height(56.dp).clip(RoundedCornerShape(14.dp)).background(if (c != null) Color.White else Color(0x29FFFFFF))
                                .drawWithContent { drawContent(); if (i == typed.length) drawRoundRect(C.Live, cornerRadius = CornerRadius(14.dp.toPx(), 14.dp.toPx()), style = Stroke(5.dp.toPx())) },
                            contentAlignment = Alignment.Center,
                        ) { if (c != null) T(c.toString(), 24, FontWeight.ExtraBold, C.Ink) }
                    }
                }
            },
        )
    }
    error?.let { T(it, 15, color = C.Gold, modifier = Modifier.padding(top = 10.dp)) }
    Spacer(Modifier.height(20.dp))
    GoButton(if (typed.length < 10) tr("بقي {0} أرقام", 10 - typed.length) else tr("اعرض العلبة"), onOk, Modifier.fillMaxWidth(), height = 68.dp, size = 19, enabled = typed.length == 10, busy = busy)
    Spacer(Modifier.height(10.dp))
    SoftButton(tr("ارجع إلى المسح"), onClose, Modifier.fillMaxWidth(), height = 62.dp)
}

@Composable
private fun BoxScope.BottomShade(h: Int) = Box(
    Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(h.dp).background(Brush.verticalGradient(0f to Color.Transparent, .3f to C.Scrim.copy(alpha = .9f), .6f to C.Scrim, 1f to C.Scrim))
)

@Composable
private fun BoxScope.BoxTop(onBack: () -> Unit, onChat: () -> Unit) = Row(Modifier.align(Alignment.TopCenter).statusBarsPadding().padding(horizontal = 16.dp).padding(top = 8.dp).fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
    Box(Modifier.tap(tr("إغلاق"), onClick = onBack).size(52.dp).glass(26.dp, Glass.Round), contentAlignment = Alignment.Center) { Icon(I.Close, null, tint = Color.White, modifier = Modifier.size(24.dp)) }
    RoundGlass(I.Chat, tr("راسل الورشة"), onChat)
}

/** La boîte trouvée : montant à déposer et geste de retrait, ou la raison pour laquelle on ne peut pas encore la prendre. */
@Composable
internal fun FoundView(info: BoxInfo, code: String, live: Float?, promised: String?, busy: Boolean, error: String?, retry: Int, onClaim: (Boolean) -> Unit, onTrack: (() -> Unit)?, onBack: () -> Unit, onChat: () -> Unit, onAgain: () -> Unit) {
    val many = info.count > 1 && info.orders.isNotEmpty()
    var debt by remember { mutableStateOf(false) }
    val printing = !info.canClaim && info.status == "printing"
    Stage({
        if (printing) MovingFilm() else BoxScene("MD ${info.code}" + if (many) " +${info.count - 1}" else "", code, lift = if (many) 44f else 0f)
        BottomShade(if (printing) 500 else if (many) 330 + 36 * info.orders.size.coerceAtMost(5) else 370)
    }) {
        if (!printing) Column(Modifier.align(Alignment.TopCenter).statusBarsPadding().padding(horizontal = 70.dp).padding(top = 72.dp).rise(), horizontalAlignment = Alignment.CenterHorizontally) {
            T(if (many) tr("{0} طلبيات معاً", info.count) else ltr("MD ${info.code}"), 38, FontWeight.ExtraBold, align = TextAlign.Center, height = 1.25f, lines = 1)
            T(if (many) tr("كلها في كيس واحد") else metres(info.meters) + tr("، ") + tr("{0} ملف", info.files), 17, color = C.Soft, align = TextAlign.Center, lines = 1)
        }
        Column(Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(horizontal = 16.dp).padding(bottom = 12.dp).widthIn(max = 520.dp).rise(from = 60.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            if (info.canClaim) {
                if (many) info.orders.take(5).forEach { o -> Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp)) { T(ltr("MD ${o.code}"), 17, FontWeight.Bold, modifier = Modifier.weight(1f)); T(da(o.due), 17, FontWeight.Bold) } }
                if (many && info.orders.size > 5) T(tr("و {0} أخرى", info.orders.size - 5), 15, color = C.Soft)
                Spacer(Modifier.height(8.dp))
                if (info.due > 0) {
                    T(tr("ضع في صندوق الورشة"), 17, color = C.Soft)
                    T(da(info.due), 50, FontWeight.ExtraBold, height = 1.2f, lines = 1)
                    if (info.paid > 0) T(tr("دفعت من قبل {0}", da(info.paid)), 15, color = C.Light)
                } else { T(tr("مدفوعة"), 44, FontWeight.ExtraBold, C.Light, height = 1.25f); T(tr("لا تدفع شيئاً"), 17, color = C.Soft) }
                error?.let { T(it, 15, color = C.Bad, align = TextAlign.Center, modifier = Modifier.padding(top = 6.dp)) }
                Spacer(Modifier.height(16.dp))
                SlideToConfirm(if (info.due > 0) tr("اسحب: وضعته وأخذتها") else tr("اسحب: أخذتها"), if (info.due > 0) tr("وضعت المبلغ وأخذت الطلبية") else tr("أخذت الطلبية"), busy, retry, { onClaim(false) })
                if (info.creditAllowed && info.due > 0) Box(Modifier.fillMaxWidth().tap(enabled = !busy) { debt = true }.height(54.dp), contentAlignment = Alignment.Center) { T(tr("لم أدفع الآن، سجّلها ديناً"), 16, FontWeight.SemiBold, C.Gold) }
                else Spacer(Modifier.height(10.dp))
            } else {
                val (title, sub) = when {
                    info.status == "delivered" -> tr("أخذتها من قبل") to tr("سُجّل استلام هذه الطلبية.")
                    info.status in setOf("cancelled", "rejected") -> tr("طلبية ملغاة") to tr("اسأل الورشة عنها.")
                    info.deliveryMode != "pickup" -> tr("تأتيك بالتوصيل") to tr("هذه الطلبية ليست في الصندوق.")
                    else -> tr("لم تجهز بعد") to (promised ?: stateOf(info.status).title)
                }
                Column(Modifier.fillMaxWidth().padding(horizontal = 6.dp)) {
                    if (printing) T(ltr("MD ${info.code}"), 20, FontWeight.SemiBold, C.Soft)
                    T(title, 38, FontWeight.ExtraBold, height = 1.25f)
                    T(sub, 18, color = C.Soft)
                }
                if (printing && live != null) { Spacer(Modifier.height(14.dp)); Tube(live) }
                Spacer(Modifier.height(20.dp))
                if (onTrack != null && info.status !in setOf("delivered", "cancelled", "rejected")) GoButton(tr("تابع الطلبية"), onTrack, Modifier.fillMaxWidth(), height = 72.dp, size = 19) else GoButton(tr("راسل الورشة"), onChat, Modifier.fillMaxWidth(), height = 72.dp, size = 19)
                Box(Modifier.fillMaxWidth().tap(onClick = onAgain).height(54.dp), contentAlignment = Alignment.Center) { T(tr("امسح علبة أخرى"), 16, FontWeight.SemiBold, C.Soft) }
            }
        }
        BoxTop(onBack, onChat)
    }
    if (debt) Sheet({ debt = false }, tr("تأخذها ولم تدفع؟")) {
        T(tr("نسجّل عليك {0} ديناً، تدفعه لاحقاً في الورشة.", da(info.due)), 17, color = C.Soft)
        Spacer(Modifier.height(20.dp))
        GoButton(tr("سجّلها ديناً"), { debt = false; onClaim(true) }, Modifier.fillMaxWidth(), height = 68.dp, size = 19)
        Spacer(Modifier.height(10.dp))
        SoftButton(tr("رجوع"), { debt = false }, Modifier.fillMaxWidth())
    }
}

/** Retrait enregistré : la boîte s'ouvre. */
@Composable
internal fun DoneView(title: String, code: String, claim: BoxClaim, onHome: () -> Unit, onChat: () -> Unit) {
    val haptic = LocalHapticFeedback.current
    LaunchedEffect(Unit) { delay(260); haptic.performHapticFeedback(HapticFeedbackType.LongPress) }
    Stage({ BoxScene(title, code, open = true); BottomShade(330) }) {
        Column(Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(horizontal = 16.dp).padding(bottom = 8.dp).widthIn(max = 520.dp).rise(from = 60.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            T(tr("أخذتها، شكراً"), 42, FontWeight.ExtraBold, height = 1.3f, lines = 1)
            if (claim.amount > 0) T(if (claim.state == "credit") tr("سجّلنا عليك {0} ديناً", da(claim.amount)) else tr("سجّلنا دفع {0}", da(claim.amount)), 18, color = if (claim.state == "credit") C.Gold else C.Soft, align = TextAlign.Center)
            Spacer(Modifier.height(20.dp))
            GoButton(tr("تمام"), onHome, Modifier.fillMaxWidth(), height = 72.dp, size = 20)
            Box(Modifier.fillMaxWidth().tap(onClick = onChat).height(54.dp), contentAlignment = Alignment.Center) { T(tr("لدي مشكلة في الطلبية"), 16, FontWeight.SemiBold, C.Soft) }
        }
        BoxTop(onHome, onChat)
    }
}

private tailrec fun android.content.Context.activity(): Activity? = when (this) { is Activity -> this; is ContextWrapper -> baseContext.activity(); else -> null }

/** Le code de retrait, présenté comme un ticket de film ; l'écran s'éclaire au maximum pour être lu facilement. */
@Composable
internal fun PassView(code: String, title: String, what: String, due: Double, look: Look, courier: Boolean, onBack: () -> Unit) {
    BackHandler(onBack = onBack)
    val context = LocalContext.current
    DisposableEffect(Unit) {
        val win = context.activity()?.window
        val old = win?.attributes?.screenBrightness
        win?.let { it.attributes = it.attributes.apply { screenBrightness = 1f } }
        onDispose { if (win != null && old != null) win.attributes = win.attributes.apply { screenBrightness = old } }
    }
    val qr = remember(code) { qrOf(code) }
    fun Modifier.notched(bottom: Boolean) = graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }.drawWithContent {
        drawContent(); val y = if (bottom) size.height else 0f
        drawCircle(Color.Black, 15.dp.toPx(), Offset(0f, y), blendMode = BlendMode.Clear); drawCircle(Color.Black, 15.dp.toPx(), Offset(size.width, y), blendMode = BlendMode.Clear)
    }
    Stage({ Cover(look.haze) }) {
        Row(Modifier.align(Alignment.TopCenter).statusBarsPadding().padding(horizontal = 16.dp).padding(top = 8.dp).fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            RoundGlass(I.back, tr("رجوع"), onBack)
            T(if (courier) tr("كود التسليم") else tr("كود الاستلام"), 20, FontWeight.Bold, modifier = Modifier.weight(1f), align = TextAlign.Center, lines = 1)
            Spacer(Modifier.size(52.dp))
        }
        Column(Modifier.align(Alignment.Center).padding(top = 40.dp).width(322.dp).rise(from = 120.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Box(Modifier.fillMaxWidth().height(186.dp).notched(true).clip(RoundedCornerShape(topStart = 44.dp, topEnd = 44.dp)).background(C.Sheet)) {
                Image(painterResource(look.film), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop, alignment = BiasAlignment(0f, -.62f))
                Box(Modifier.fillMaxSize().background(Brush.verticalGradient(.24f to Color.Transparent, .50f to C.Scrim.copy(alpha = .82f), .66f to C.Scrim)))
                Row(Modifier.align(Alignment.BottomCenter).fillMaxWidth().padding(horizontal = 24.dp, vertical = 14.dp), verticalAlignment = Alignment.Bottom) {
                    Column(Modifier.weight(1f)) { T(ltr(title), 32, FontWeight.ExtraBold, lines = 1, height = 1.25f); T(what, 15, color = C.Soft, lines = 1) }
                    if (due > 0) Column(horizontalAlignment = Alignment.End) { T(tr("للدفع"), 14, color = C.Soft); T(da(due), 21, FontWeight.Bold, lines = 1, height = 1.3f) }
                }
            }
            Column(Modifier.fillMaxWidth().notched(false).clip(RoundedCornerShape(bottomStart = 44.dp, bottomEnd = 44.dp)).background(Color.White).padding(top = 28.dp, bottom = 20.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Box(Modifier.size(224.dp)) { qr?.let { Image(it, tr("كود الاستلام"), Modifier.fillMaxSize(), filterQuality = FilterQuality.None) } }
                T(ltr(code.replace(Regex("^(\\d{5})(\\d+)$"), "$1 $2")), 24, FontWeight.Bold, C.Ink, Modifier.padding(top = 12.dp))
            }
            T(if (courier) tr("أظهره للموصّل، يمسحه وتأخذ طلبيتك.") else tr("أظهره للعامل، يمسحه وتأخذ طلبيتك."), 17, FontWeight.SemiBold, align = TextAlign.Center, modifier = Modifier.padding(top = 26.dp))
        }
    }
}

/** Retrait à la boîte : caméra, puis la commande trouvée, puis la confirmation. */
@Composable
internal fun BoxRoute(main: MainViewModel, live: Map<String, Float>, onBack: () -> Unit, onHome: () -> Unit, onTrack: (String) -> Unit, onChat: (String?) -> Unit) {
    val context = LocalContext.current
    val haptic = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    var info by remember { mutableStateOf<BoxInfo?>(null) }
    var claim by remember { mutableStateOf<BoxClaim?>(null) }
    var code by remember { mutableStateOf("") }
    var typed by remember { mutableStateOf("") }
    var typing by remember { mutableStateOf(false) }
    var lock by remember { mutableStateOf<Rect?>(null) }
    var busy by remember { mutableStateOf(false) }
    var torch by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var refused by remember { mutableStateOf("") }
    var retry by remember { mutableIntStateOf(0) }
    var camera by remember { mutableStateOf(ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) }

    fun lookup(c: String, scanned: Boolean) {
        if (busy) return
        busy = true; error = null
        scope.launch {
            try {
                val i = Repo.boxLookup(c)
                if (scanned) delay(650)
                code = c; info = i; typing = false
            } catch (e: CancellationException) { throw e } catch (e: Exception) { error = friendlyError(e); refused = c } finally { busy = false; lock = null }
        }
    }
    // Sans caméra (refusée ou absente) : lecteur de Google, sinon la saisie du numéro.
    fun google() {
        runCatching {
            com.google.mlkit.vision.codescanner.GmsBarcodeScanning.getClient(context).startScan()
                .addOnSuccessListener { b -> val c = b.rawValue?.let(::boxCode); if (c != null) lookup(c, false) else error = tr("هذا ليس كود طلبية") }
                .addOnCanceledListener { typing = true }.addOnFailureListener { typing = true }
        }.onFailure { typing = true }
    }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok -> camera = ok; if (!ok) google() }
    LaunchedEffect(Unit) { if (!camera) ask.launch(Manifest.permission.CAMERA) }
    LaunchedEffect(refused) { if (refused.isNotEmpty()) { delay(5000); refused = "" } }
    fun take(credit: Boolean) {
        if (busy) return
        busy = true; error = null
        scope.launch {
            try { claim = Repo.boxClaim(code, credit); main.refreshOrders() }
            catch (e: CancellationException) { throw e } catch (e: Exception) { error = friendlyError(e); retry++ } finally { busy = false }
        }
    }
    fun again() { info = null; error = null; refused = ""; typed = "" }
    BackHandler { if (claim != null) onHome() else if (info != null) again() else onBack() }

    AnimatedContent(if (claim != null) 2 else if (info != null) 1 else 0, transitionSpec = { fadeIn(tween(if (targetState == 2) 120 else 300)) togetherWith fadeOut(tween(if (targetState == 2) 120 else 220)) }, label = "retrait") { stage ->
        val i = info; val done = claim
        val order = i?.let { b -> main.orders.firstOrNull { it.code == b.code } }
        when {
            stage == 2 && done != null -> DoneView("MD ${i?.code ?: done.code}" + if ((i?.count ?: 0) > 1) " +${i!!.count - 1}" else "", code, done, onHome) { onChat(order?.id) }
            stage == 1 && i != null -> FoundView(i, code, order?.let { live[it.id] }, null, busy, error, retry, ::take, order?.let { o -> { onTrack(o.id) } }, onHome, { onChat(order?.id) }, ::again)
            else -> ScanView(
                if (lock != null || busy) tr("وجدتها، لحظة") else tr("وجّه الهاتف إلى الكود"), error, lock, torch, { torch = !torch }, { typing = true }, onBack,
            ) {
                if (camera) QrCamera(torch, { camera = false; google() }) { text, at ->
                    if (!busy && !typing && info == null) {
                        val c = boxCode(text)
                        if (c == null) error = tr("هذا ليس كود طلبية")
                        else if (c != refused) { haptic.performHapticFeedback(HapticFeedbackType.LongPress); lock = at; lookup(c, true) }
                    }
                } else Cover(R.drawable.haze_dtf)
            }
        }
    }
    if (typing && info == null) TypeSheet(typed, { typed = it; error = null }, busy, error, { lookup(typed, false) }) { typing = false; error = null; refused = "" }
}
