package com.mydtf.client.liquid

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BlurMaskFilter
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.pdf.PdfRenderer
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.exponentialDecay
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.imageResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import com.mydtf.client.ui.MainViewModel
import com.mydtf.client.ui.components.CommunePicker
import com.mydtf.client.ui.components.WilayaPicker
import com.mydtf.client.ui.components.motionEnabled
import com.mydtf.client.ui.order.NewOrderViewModel
import com.mydtf.client.ui.order.PickedImage
import com.mydtf.core.Placement
import com.mydtf.core.ltr
import com.mydtf.core.tr
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlin.math.max
import kotlin.math.roundToInt

private const val PLANE_W = 580f
private const val PLANE_H = 841f
/** Coins du film à plat sur le rendu 390 × 844. */
private val CORNERS = floatArrayOf(66.81f, 275.81f, 323.19f, 275.81f, 370f, 638.19f, 20f, 638.19f)

/** Un dessin prêt à être posé sur le film, avec son contour flouté (ombre et sélection). */
internal class Art(val bitmap: Bitmap?, val halo: Bitmap?, val margin: Float, val ext: String)

private fun halo(b: Bitmap): Pair<Bitmap, Float> {
    val k = 220f / max(b.width, b.height)
    val small = Bitmap.createScaledBitmap(b, (b.width * k).roundToInt().coerceAtLeast(1), (b.height * k).roundToInt().coerceAtLeast(1), true)
    val m = 14
    val out = Bitmap.createBitmap(small.width + 2 * m, small.height + 2 * m, Bitmap.Config.ARGB_8888)
    val at = IntArray(2)
    val a = small.extractAlpha(Paint().apply { maskFilter = BlurMaskFilter(7f, BlurMaskFilter.Blur.NORMAL) }, at)
    android.graphics.Canvas(out).drawBitmap(a, (m + at[0]).toFloat(), (m + at[1]).toFloat(), Paint().apply { color = android.graphics.Color.WHITE })
    return out to m / max(small.width, small.height).toFloat()
}

private fun fit(w: Int, h: Int, side: Int): Int { var s = 1; while (max(w, h) / (s * 2) >= side) s *= 2; return s }

internal fun loadArt(context: Context, img: PickedImage): Art {
    val ext = img.name.substringAfterLast('.', "").uppercase().take(4)
    val bmp = runCatching {
        when {
            img.bytes.isNotEmpty() && img.pxW > 0 && ext !in setOf("PDF", "AI") ->
                BitmapFactory.decodeByteArray(img.bytes, 0, img.bytes.size, BitmapFactory.Options().apply { inSampleSize = fit(img.pxW, img.pxH, 700) })
            ext in setOf("PDF", "AI") -> context.contentResolver.openFileDescriptor(img.uri, "r")?.use { fd ->
                PdfRenderer(fd).use { r -> r.openPage(0).use { p ->
                    val k = 900f / max(p.width, p.height)
                    Bitmap.createBitmap((p.width * k).roundToInt().coerceAtLeast(1), (p.height * k).roundToInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888)
                        .also { p.render(it, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY) }
                } }
            }
            ext in setOf("PNG", "JPG", "JPEG", "WEBP") -> {
                val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                context.contentResolver.openInputStream(img.uri)?.use { BitmapFactory.decodeStream(it, null, o) }
                context.contentResolver.openInputStream(img.uri)?.use { BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = fit(o.outWidth, o.outHeight, 700) }) }
            }
            else -> null
        }
    }.getOrNull()
    val h = bmp?.let { runCatching { halo(it) }.getOrNull() }
    return Art(bmp, h?.first, h?.second ?: 0f, ext)
}

private class Spot(val key: String, val id: String, val box: RectF, val turned: Boolean)

private fun spots(list: List<Placement>, u: Float): List<Spot> {
    val n = HashMap<String, Int>()
    return list.map { p ->
        val k = n.merge(p.itemId, 1, Int::plus)!!
        Spot("${p.itemId}#$k", p.itemId, RectF((p.x * u).toFloat(), (p.y * u).toFloat(), ((p.x + p.width) * u).toFloat(), ((p.y + p.height) * u).toFloat()), p.rotated)
    }
}

/** Transformation du film à plat vers l'écran, avec le même recadrage que la photo. */
private fun planeTo(size: Size): Matrix {
    val k = max(size.width / 390f, size.height / 844f)
    val ox = (size.width - 390f * k) / 2; val oy = (size.height - 844f * k) / 2
    val dst = FloatArray(8) { i -> CORNERS[i] * k + if (i % 2 == 0) ox else oy }
    return Matrix().apply { setPolyToPoly(floatArrayOf(0f, 0f, PLANE_W, 0f, PLANE_W, PLANE_H, 0f, PLANE_H), 0, dst, 0, 4) }
}

private fun DrawScope.photo(img: ImageBitmap, alpha: Float = 1f, mode: BlendMode = BlendMode.SrcOver) {
    val k = max(size.width / img.width, size.height / img.height)
    val w = (img.width * k).roundToInt(); val h = (img.height * k).roundToInt()
    drawImage(img, dstOffset = IntOffset(((size.width - w) / 2).roundToInt(), ((size.height - h) / 2).roundToInt()), dstSize = IntSize(w, h), alpha = alpha, blendMode = mode)
}

/** Le film posé devant le client : ses fichiers y sont rangés à l'échelle, au vrai calcul de l'atelier. */
@Composable
private fun FilmBoard(vm: NewOrderViewModel, look: Look, art: Map<String, Art>, selected: String?, onPick: (String) -> Unit, leaving: Boolean) {
    val r = vm.nestState.result
    val widthCm = vm.filmWidth
    val u = (PLANE_W / widthCm).toFloat()
    val list = remember(r, u) { spots(r?.placements.orEmpty(), u) }
    val flat = ImageBitmap.imageResource(look.flat)
    val motion = motionEnabled()
    val scope = rememberCoroutineScope()
    val old = remember { HashMap<String, RectF>() }
    val from = remember { HashMap<String, RectF?>() }
    val move = remember { Animatable(1f) }
    LaunchedEffect(list) {
        from.clear()
        list.forEach { from[it.key] = old[it.key] }
        old.clear(); list.forEach { old[it.key] = it.box }
        if (motion) { move.snapTo(0f); move.animateTo(1f, spring(dampingRatio = .72f, stiffness = 170f)) } else move.snapTo(1f)
    }
    val scroll = remember { Animatable(0f) }
    val lengthU = ((r?.lengthCm ?: 0.0) * u).toFloat()
    val min = -(lengthU - 520f).coerceAtLeast(0f)
    LaunchedEffect(min) { if (scroll.value < min) scroll.animateTo(min) }
    LaunchedEffect(vm.images.size) { if (vm.images.size > 1) scroll.animateTo(min, spring(stiffness = 120f)) }
    LaunchedEffect(leaving) { if (leaving) scroll.animateTo(1400f, tween(950, easing = CubicBezierEasing(.6f, 0f, .9f, .5f))) }
    val pick by rememberUpdatedState(onPick)
    val now by rememberUpdatedState(list)
    val low by rememberUpdatedState(min)
    val white = remember { Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG) }
    val tint = remember { Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG) }
    val pen = remember { Paint(Paint.ANTI_ALIAS_FLAG) }
    val ghost = remember { Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply { colorFilter = android.graphics.ColorMatrixColorFilter(android.graphics.ColorMatrix().apply { setSaturation(0f) }) } }
    val lost = vm.images.filter { it.missing }.map { it.id }.toSet()
    val dash = remember { android.graphics.DashPathEffect(floatArrayOf(20f, 13f), 0f) }
    Canvas(
        Modifier.fillMaxSize()
            .draggable(rememberDraggableState { dy -> scope.launch { scroll.snapTo((scroll.value + dy * 780f / 1000f).coerceIn(low, 0f)) } }, Orientation.Vertical,
                onDragStopped = { v -> scroll.updateBounds(low, 0f); scroll.animateDecay(v * .78f, exponentialDecay(frictionMultiplier = 1.4f)); scroll.updateBounds(null, null) })
            .pointerInput(Unit) {
                detectTapGestures { p ->
                    val inv = Matrix(); if (!planeTo(Size(size.width.toFloat(), size.height.toFloat())).invert(inv)) return@detectTapGestures
                    val a = floatArrayOf(p.x, p.y); inv.mapPoints(a)
                    now.lastOrNull { it.box.contains(a[0], a[1] - scroll.value) }?.let { pick(it.id) }
                }
            },
    ) {
        photo(flat)
        val t = move.value
        drawIntoCanvas { c ->
            val nc = c.nativeCanvas
            nc.save(); nc.concat(planeTo(size))
            nc.save(); nc.clipRect(0f, 0f, PLANE_W, PLANE_H); nc.translate(0f, scroll.value)
            val box = RectF()
            list.forEach { s ->
                val f = from[s.key]
                val fresh = f == null
                if (fresh) box.set(s.box.left, s.box.top - 260f * (1 - t), s.box.right, s.box.bottom - 260f * (1 - t))
                else box.set(f!!.left + (s.box.left - f.left) * t, f.top + (s.box.top - f.top) * t, f.right + (s.box.right - f.right) * t, f.bottom + (s.box.bottom - f.bottom) * t)
                if (box.bottom + scroll.value < -40f || box.top + scroll.value > PLANE_H + 40f) return@forEach
                val a = if (fresh) t.coerceIn(0f, 1f) else 1f
                nc.save()
                val gone = s.id in lost
                val w: Float; val h: Float
                if (s.turned) { nc.translate(box.right, box.top); nc.rotate(90f); w = box.height(); h = box.width() } else { nc.translate(box.left, box.top); w = box.width(); h = box.height() }
                val g = art[s.id]
                val b = g?.bitmap
                val on = s.id == selected
                if (g?.halo != null) {
                    val m = g.margin * max(w, h)
                    tint.colorFilter = android.graphics.PorterDuffColorFilter(if (on) 0xFF5CF07C.toInt() else android.graphics.Color.BLACK, android.graphics.PorterDuff.Mode.SRC_IN)
                    tint.alpha = ((if (on) 255 else 110) * a).toInt()
                    val e = if (on) 1.6f else 1f
                    nc.drawBitmap(g.halo, null, RectF(-m * e, -m * e + if (on) 0f else 3f, w + m * e, h + m * e + if (on) 0f else 3f), tint)
                }
                if (gone) {
                    if (b != null) { ghost.alpha = (72 * a).toInt(); nc.drawBitmap(b, null, RectF(0f, 0f, w, h), ghost) }
                    val e = minOf(5f, w * .06f, h * .06f); val c0 = minOf(24f, w * .2f, h * .2f)
                    pen.style = Paint.Style.FILL; pen.color = 0xFF04140A.toInt(); pen.alpha = (115 * a).toInt(); nc.drawRoundRect(e, e, w - e, h - e, c0, c0, pen)
                    pen.style = Paint.Style.STROKE; pen.strokeWidth = if (on) 8f else 6f; pen.color = 0xFFFFC93C.toInt(); pen.alpha = (255 * a).toInt(); pen.pathEffect = dash
                    nc.drawRoundRect(e, e, w - e, h - e, c0, c0, pen); pen.pathEffect = null; pen.style = Paint.Style.FILL
                }
                else if (b != null) { white.alpha = (255 * a).toInt(); nc.drawBitmap(b, null, RectF(0f, 0f, w, h), white) }
                else {
                    pen.style = Paint.Style.FILL; pen.color = android.graphics.Color.WHITE; pen.alpha = (235 * a).toInt()
                    nc.drawRoundRect(2f, 2f, w - 2f, h - 2f, 14f, 14f, pen)
                    if (on) { pen.style = Paint.Style.STROKE; pen.strokeWidth = 7f; pen.color = 0xFF18A92C.toInt(); nc.drawRoundRect(4f, 4f, w - 4f, h - 4f, 14f, 14f, pen); pen.style = Paint.Style.FILL }
                    pen.color = 0xFF04331A.toInt(); pen.typeface = Typeface.DEFAULT_BOLD; pen.textAlign = Paint.Align.CENTER; pen.textSize = (minOf(w * .3f, h * .5f)).coerceIn(8f, 90f)
                    nc.drawText(g?.ext ?: "…", w / 2, h / 2 + pen.textSize * .35f, pen)
                }
                nc.restore()
            }
            if (list.isNotEmpty()) {
                pen.color = 0xFFFFC93C.toInt(); pen.style = Paint.Style.FILL
                var x = 0f
                while (x < PLANE_W) { nc.drawRect(x, lengthU - 2f, x + 16f, lengthU + 3f, pen); x += 26f }
            }
            nc.restore()
            // graduations tous les 10 cm, à l'extérieur du bord gauche
            nc.save(); nc.clipRect(-46f, 0f, 0f, PLANE_H); nc.translate(0f, scroll.value)
            pen.style = Paint.Style.FILL; pen.color = android.graphics.Color.WHITE; pen.alpha = 230; pen.textAlign = Paint.Align.LEFT; pen.textSize = 20f; pen.typeface = Typeface.DEFAULT_BOLD
            val marks = max(((r?.lengthCm ?: 0.0) / 10).toInt() + 6, 9)
            for (i in 0..marks) { val y = i * 10 * u; if (y + scroll.value > PLANE_H) break; nc.drawRect(-38f, y, -4f, y + 3f, pen); if (i > 0) nc.drawText("${i * 10}", -36f, y + 24f, pen) }
            nc.restore(); nc.restore()
        }
        if (look != Look.Sub) clipRect(top = size.height * .32f) { photo(flat, .13f, BlendMode.Screen) }
    }
}

@Composable
internal fun NewOrderRoute(main: MainViewModel, service: String?, fromOrder: String?, kind: String?, draft: String?, onClose: () -> Unit, onCreated: (String) -> Unit) {
    val vm: NewOrderViewModel = viewModel()
    val context = LocalContext.current
    // Le même numéro revient si Android a fermé l'application entre-temps : la commande est alors relue sur le téléphone.
    val id = androidx.compose.runtime.saveable.rememberSaveable { draft ?: java.util.UUID.randomUUID().toString() }
    remember(vm) { vm.keep(context, id, kind); id }
    val life = androidx.lifecycle.compose.LocalLifecycleOwner.current.lifecycle
    androidx.compose.runtime.DisposableEffect(life, vm) {
        val watch = androidx.lifecycle.LifecycleEventObserver { _, e -> if (e == androidx.lifecycle.Lifecycle.Event.ON_STOP) { vm.save(); com.mydtf.client.ui.order.Drafts.settle() } }
        life.addObserver(watch); onDispose { life.removeObserver(watch) }
    }
    LaunchedEffect(main.settings, main.profile) {
        if (vm.settings == null) vm.settings = main.settings
        vm.prefill(main.profile)
        if (main.settings == null) main.reloadSettings()
    }
    LaunchedEffect(com.mydtf.client.data.ClientDisplayReads.tick("colors")) {
        try { vm.colors = com.mydtf.client.data.ClientDisplayReads.read("colors") { com.mydtf.client.data.Repo.optionColors() } } catch (e: CancellationException) { throw e } catch (_: Exception) { }
    }
    LaunchedEffect(main.services) {
        vm.services = main.services
        val open = vm.activeServices
        if (open.isEmpty()) return@LaunchedEffect
        if (!vm.placed) { vm.placed = true; if (service != null && open.any { it.id == service }) vm.service = service }
        if (open.none { it.id == vm.service }) vm.service = open.first().id
    }
    LaunchedEffect(fromOrder) { fromOrder?.takeIf { !vm.restored }?.let { id -> main.orders.firstOrNull { it.id == id }?.let { o -> o.serviceId?.let { vm.placed = true; vm.service = it }; o.orderKind?.let { vm.chooseKind(it) } }; vm.loadFrom(context, id) } }
    NewOrderView(vm, main.settings?.isOpen != false, main.settings?.openNote, { vm.save(); onClose() }, onCreated)
}

@Composable
internal fun NewOrderView(vm: NewOrderViewModel, open: Boolean, openNote: String?, onClose: () -> Unit, onCreated: (String) -> Unit) {
    val context = LocalContext.current
    val haptic = LocalHapticFeedback.current
    var optionsOf by remember { mutableStateOf(vm.service) }
    LaunchedEffect(vm.service) { if (optionsOf != vm.service) { optionsOf = vm.service; vm.resetOptions() } }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { vm.addReadyFiles(context, it) }
    val pick = { picker.launch(arrayOf("*/*")) }
    var replacing by remember { mutableStateOf<PickedImage?>(null) }
    val replacer = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { u -> replacing?.let { vm.replace(context, it, u) }; replacing = null }
    val again = { p: PickedImage -> replacing = p; replacer.launch(arrayOf("*/*")) }
    LaunchedEffect(vm.canResume) { if (vm.canResume) vm.send(context) }
    var current by remember { mutableStateOf<String?>(null) }
    val img = vm.images.firstOrNull { it.id == current } ?: vm.images.lastOrNull()
    LaunchedEffect(vm.images.size) { current = (vm.images.firstOrNull { it.missing } ?: vm.images.lastOrNull())?.id }
    LaunchedEffect(vm.focus) { vm.focus?.let { current = it; vm.focus = null } }
    val art = remember { mutableStateMapOf<String, Art>() }
    val ids = vm.images.map { it.id }
    LaunchedEffect(ids) {
        art.keys.filter { it !in ids }.forEach { art.remove(it) }
        vm.images.filter { it.id !in art }.forEach { p -> val a = withContext(Dispatchers.IO) { if (p.missing) vm.thumb(p)?.let { Art(it, null, 0f, "") } ?: Art(null, null, 0f, "") else loadArt(context, p) }; art[p.id] = a; a.bitmap?.let { vm.keepThumb(p, it) } }
    }
    var leaving by remember { mutableStateOf(false) }
    LaunchedEffect(vm.created) {
        vm.created?.let { vm.step = 0; leaving = true; haptic.performHapticFeedback(HapticFeedbackType.LongPress); delay(1000); onCreated(it.id) }
    }
    val locked = vm.sending || vm.created != null
    fun back() { if (locked) return; if (vm.step > 0 && vm.groupRequest == null) vm.step = 0 else onClose() }
    BackHandler { back() }
    val look = lookOf(vm.service)
    val name = shortName(vm.service, vm.currentService?.name)
    var files by remember { mutableStateOf(false) }
    var wishing by remember { mutableStateOf<PickedImage?>(null) }
    val ready = vm.kind == "ready"

    AnimatedContent(if (vm.step == 0) 0 else 1, transitionSpec = { fadeIn(tween(280)) togetherWith fadeOut(tween(220)) }, label = "step") { step ->
        if (step == 1) ConfirmPage(vm, look, open, openNote, ::back)
        else Stage({ FilmBoard(vm, look, art, img?.id, { current = it }, leaving) }) {
            Row(Modifier.align(Alignment.TopCenter).statusBarsPadding().padding(horizontal = 16.dp).padding(top = 8.dp).fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                RoundGlass(I.back, tr("رجوع"), ::back)
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                    T(if (ready) tr("ملف جاهز") else tr("صور للتصميم"), 20, FontWeight.Bold, lines = 1, height = 1.35f)
                    T(name + if (ready) tr("، إلى الآلة مباشرة") else tr("، المصمم ثم الآلة"), 14, color = C.Soft, lines = 1)
                }
                if (vm.images.isNotEmpty()) RoundGlass(I.Plus, tr("أضف ملفاً"), pick, busy = vm.importing) else Spacer(Modifier.size(52.dp))
            }
            if (!leaving && !(vm.opening && img == null)) Box(Modifier.align(Alignment.BottomCenter).imePadding().navigationBarsPadding().padding(horizontal = 16.dp).padding(bottom = 14.dp).rise(from = 320.dp)) {
                if (img == null) Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    androidx.compose.foundation.Image(androidx.compose.ui.res.painterResource(if (ready) com.mydtf.client.R.drawable.o_ready else com.mydtf.client.R.drawable.o_photos), null, Modifier.height(210.dp).padding(bottom = 18.dp))
                    StartDock(vm, pick)
                } else Column(Modifier.fillMaxWidth()) {
                    if (!ready) Row(
                        Modifier.padding(bottom = 10.dp).tap(tr("اطلب من المصمم")) { wishing = img }.height(50.dp).clip(RoundedCornerShape(25.dp)).background(Color.White).padding(horizontal = 20.dp),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Icon(I.Pen, null, tint = C.Ink, modifier = Modifier.size(20.dp))
                        T(img.wishLabel().let { if (it.isEmpty()) tr("اطلب من المصمم") else tr("للمصمم: {0}", it) }, 16, FontWeight.Bold, C.Ink, lines = 1)
                    }
                    SizeDock(vm, img, { files = true }, { again(img) }) { current = it }
                }
            }
        }
    }
    wishing?.let { w -> WishSheet(w) { wishing = null } }
    if (files) FilesSheet(vm, img?.id, { current = it }, { files = false }, pick)
}

private fun PickedImage.wishLabel() = (wishes.sorted().map { tr(com.mydtf.client.ui.order.WISHES[it]) } + wish.trim()).filter { it.isNotEmpty() }.joinToString(tr("، "))

/** Ce que le designer doit faire pour cette image. */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
private fun WishSheet(img: PickedImage, onClose: () -> Unit) = Sheet(onClose, tr("ماذا يفعل المصمم؟")) {
    Column(Modifier.imePadding()) {
        T(ltr(img.name), 16, color = C.Soft, lines = 1)
        Spacer(Modifier.height(14.dp))
        androidx.compose.foundation.layout.FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            com.mydtf.client.ui.order.WISHES.forEachIndexed { i, t -> Pill(tr(t), i in img.wishes, { img.wishes = if (i in img.wishes) img.wishes - i else img.wishes + i }, height = 48.dp) }
        }
        Spacer(Modifier.height(14.dp))
        TextInput(img.wish, { img.wish = it.take(300) }, tr("اكتب له ما تريد، مثال: الاسم أمين والرقم 10"), lines = 4)
        Spacer(Modifier.height(18.dp))
        GoButton(tr("تمام"), onClose, Modifier.fillMaxWidth())
    }
}

@Composable
private fun Dock(content: @Composable () -> Unit) {
    Column(Modifier.fillMaxWidth().glass(40.dp, Glass.Dock).padding(horizontal = 16.dp, vertical = 14.dp)) { content() }
}

/** Avant le premier fichier : service, puis dessins séparés ou fichier déjà monté. */
@Composable
private fun StartDock(vm: NewOrderViewModel, pick: () -> Unit) = Dock {
    if (vm.activeServices.size > 1) Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        vm.activeServices.filter { v -> vm.basket.none { it.service == v.id } && !(vm.basket.isNotEmpty() && v.hasOptions) }.forEach { v ->
            Pill(shortName(v.id, v.name), v.id == vm.service, { if (!vm.sending && vm.groupRequest == null) vm.service = v.id })
        }
    }
    Spacer(Modifier.height(14.dp))
    val ready = vm.kind == "ready"
    GoButton(if (ready) tr("اختر ملفك") else tr("اختر صورك"), pick, Modifier.fillMaxWidth(), icon = I.Up, busy = vm.importing)
    T(if (ready) tr("ملف مرتب بعرض الفيلم، نطبعه كما هو.") else tr("تكتب مقاس كل صورة وعدد نسخها، والمصمم يرتبها."), 14, color = C.Soft, modifier = Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 12.dp), align = TextAlign.Center)
    SoftButton(if (ready) tr("عندي صور تحتاج المصمم") else tr("عندي ملف جاهز للطباعة"), { vm.chooseKind(if (ready) "design" else "ready") }, Modifier.fillMaxWidth(), enabled = !vm.importing)
    T(ltr("PNG  JPG  PSD  TIFF  AI  PDF  WEBP"), 13, color = C.Dim, modifier = Modifier.fillMaxWidth().padding(top = 10.dp), align = TextAlign.Center)
    vm.error?.let { T(it, 14, color = C.Bad, modifier = Modifier.padding(top = 8.dp)) }
}

private fun fmt(d: Double): String { val r = (d * 10).roundToInt() / 10.0; return if (r % 1.0 == 0.0) r.toInt().toString() else r.toString() }

/** Message sous le nom du fichier, et s'il s'agit d'une erreur. */
private fun state(vm: NewOrderViewModel, img: PickedImage): Pair<String, Boolean> {
    val w = img.w ?: 0.0; val h = img.h ?: 0.0; val max = vm.filmWidth
    return when {
        img.missing -> tr("لم تعد في هاتفك") to true
        w <= 0 || h <= 0 -> tr("اكتب المقاس بالسنتيمتر") to true
        w > max && (h > max || vm.settings?.allowRotation == false) -> tr("أقصى عرض {0} سم", fmt(max)) to true
        (img.q ?: 0) < 1 -> tr("اكتب عدد النسخ") to true
        img.fixed -> tr("المقاس مأخوذ من الملف") to false
        img.lockRatio -> tr("الشكل محفوظ") to false
        else -> tr("العرض والطول منفصلان") to false
    }
}

@Composable
private fun SizeDock(vm: NewOrderViewModel, img: PickedImage, onFiles: () -> Unit, onAgain: () -> Unit, onPick: (String) -> Unit) = Dock {
    val focus = LocalFocusManager.current
    val (msg, bad) = state(vm, img)
    key(img.id) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f).tap(tr("ملفات الطلبية"), onClick = onFiles).padding(start = 6.dp, end = 8.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    T(ltr(img.name), 17, FontWeight.Bold, lines = 1, modifier = Modifier.weight(1f, fill = false))
                    Icon(I.Down, null, tint = C.Soft, modifier = Modifier.padding(start = 4.dp).size(18.dp))
                }
                T(msg, 14, color = if (bad) C.Gold else C.Soft, lines = 1)
            }
            CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
            Row(Modifier.height(50.dp).clip(RoundedCornerShape(25.dp)).background(Color(0x24FFFFFF)), verticalAlignment = Alignment.CenterVertically) {
                val n = img.q ?: 0
                Box(Modifier.tap(tr("انقص نسخة")) { if (n > 1) img.qty = "${n - 1}" }.size(46.dp, 50.dp), contentAlignment = Alignment.Center) { Icon(I.Minus, null, tint = Color.White, modifier = Modifier.size(20.dp)) }
                NumberInput(img.qty, { v -> img.qty = v.filter { it.isDigit() }.take(4) }, tr("عدد النسخ"), Modifier.width(52.dp), size = 20, color = Color.White, decimal = false, placeholder = "0")
                Box(Modifier.tap(tr("زد نسخة")) { img.qty = "${(n + 1).coerceAtMost(9999)}" }.size(46.dp, 50.dp), contentAlignment = Alignment.Center) { Icon(I.Plus, null, tint = Color.White, modifier = Modifier.size(20.dp)) }
            }
            }
        }
        Row(Modifier.fillMaxWidth().padding(top = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Measure(tr("العرض بالسنتيمتر"), img.width, img::updateWidth, !img.fixed, Modifier.weight(1f))
            Box(
                Modifier.tap(if (img.lockRatio) tr("افصل العرض عن الطول") else tr("احفظ الشكل"), !img.fixed && img.pxW > 0) { img.lockRatio = !img.lockRatio }
                    .size(46.dp).background(if (img.lockRatio) C.Go else Color(0x29FFFFFF), CircleShape),
                contentAlignment = Alignment.Center,
            ) { Icon(if (img.lockRatio) I.Link else I.Unlink, null, tint = Color.White, modifier = Modifier.size(22.dp)) }
            Measure(tr("الطول بالسنتيمتر"), img.height, img::updateHeight, !img.fixed, Modifier.weight(1f))
        }
        if (vm.kind == "ready") Checks(vm, img)
        else if (!img.fixed) Ruler(img.w ?: 0.0, vm.filmWidth, { img.updateWidth(fmt(it)) }, Modifier.padding(vertical = 8.dp)) else Spacer(Modifier.height(16.dp))
    }
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        val q = vm.quote
        Column(Modifier.weight(1f).padding(start = 6.dp)) {
            T(if (q != null) da(vm.totalPrint) else "—", 26, FontWeight.Bold, lines = 1, height = 1.25f)
            T(if (q != null) metres(q.billedMeters) else tr("أكمل المقاسات"), 15, color = C.Soft, lines = 1)
        }
        // Un fichier effacé du téléphone : le bouton mène à lui, puis le fait choisir de nouveau.
        if (vm.lost) GoButton(if (vm.kind == "ready") tr("اختر الملف") else tr("اختر الصورة"), { focus.clearFocus(); if (img.missing) onAgain() else vm.images.firstOrNull { it.missing }?.let { onPick(it.id) } }, Modifier.width(186.dp), height = 62.dp, busy = vm.importing, sun = true)
        else {
        val ok = vm.images.isNotEmpty() && vm.images.all { it.valid } && vm.nestState.error == null && q != null && vm.basket.none { it.service == vm.service }
        GoButton(if (vm.kind == "ready") tr("أرسل إلى الآلة") else tr("أرسل للمصمم"), { focus.clearFocus(); vm.step = 1 }, Modifier.width(186.dp), height = 62.dp, enabled = ok && !vm.importing)
        }
    }
}

/** Contrôles simples d'un fichier prêt : largeur du film et finesse d'impression. */
@Composable
private fun Checks(vm: NewOrderViewModel, img: PickedImage) {
    val w = img.w ?: 0.0; val h = img.h ?: 0.0; val max = vm.filmWidth
    val fits = w > 0 && h > 0 && (w <= max || (h <= max && vm.settings?.allowRotation != false))
    val dpi = if (img.pxW > 0 && w > 0) (img.pxW / (w / 2.54)).roundToInt() else img.dpi
    Row(Modifier.fillMaxWidth().padding(vertical = 14.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        @Composable fun mark(ok: Boolean, t: String) = Row(
            Modifier.weight(1f).height(46.dp).clip(RoundedCornerShape(23.dp)).background(if (ok) Color(0x295CF07C) else Color(0x33FFC93C)).padding(horizontal = 10.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center,
        ) { Icon(if (ok) I.Check else I.Dot, null, tint = if (ok) C.Live else C.Amber, modifier = Modifier.size(18.dp)); Spacer(Modifier.width(7.dp)); T(t, 14, FontWeight.SemiBold, if (ok) Color.White else C.Gold, lines = 1) }
        mark(fits, if (fits) tr("يناسب الفيلم") else tr("أعرض من الفيلم"))
        if (dpi > 0) mark(dpi >= 145, if (dpi >= 145) tr("الدقة {0} dpi", dpi) else tr("ضعيفة {0} dpi", dpi))
    }
}

@Composable
private fun Measure(label: String, value: String, onChange: (String) -> Unit, enabled: Boolean, modifier: Modifier) {
    Column(
        modifier.clip(RoundedCornerShape(26.dp)).background(if (enabled) Color.White else Color(0xFFC9D8CD)).padding(top = 6.dp, bottom = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        T(label, 13, color = C.Ink, lines = 1, height = 1.35f)
        NumberInput(value, onChange, label, Modifier.fillMaxWidth().height(34.dp), enabled = enabled, placeholder = "0")
    }
}

/** Règle à faire glisser : un pas = un demi-centimètre. */
@Composable
private fun Ruler(value: Double, max: Double, onChange: (Double) -> Unit, modifier: Modifier = Modifier) {
    val haptic = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    val pos = remember { Animatable(value.coerceIn(0.0, max).toFloat()) }
    var held by remember { mutableStateOf(false) }
    LaunchedEffect(value) { if (!held) pos.animateTo(value.coerceIn(0.0, max).toFloat(), spring(dampingRatio = .75f, stiffness = 260f)) }
    val pen = remember { Paint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER; color = 0xFFCFE3D4.toInt() } }
    val label = tr("عرض التصميم بالسنتيمتر")
    val dp1 = androidx.compose.ui.platform.LocalDensity.current.density
    val state = rememberDraggableState { dx ->
        val perCm = 18f * dp1
        val next = (pos.value - dx / perCm).coerceIn(1f, max.toFloat())
        val was = (pos.value * 2).roundToInt(); val now = (next * 2).roundToInt()
        scope.launch { pos.snapTo(next) }
        if (was != now) { haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove); onChange(now / 2.0) }
    }
    Canvas(
        modifier.fillMaxWidth().height(56.dp).semantics { contentDescription = label }
            .draggable(state, Orientation.Horizontal, onDragStarted = { held = true }, onDragStopped = { held = false })
            .graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen },
    ) {
        val d = dp1
        val cm = 18f * d; val mid = size.width / 2; val base = size.height - 6 * d
        var k = ((pos.value - mid / cm) * 2).toInt().coerceAtLeast(2)
        while (k <= max * 2) {
            val x = mid + (k / 2f - pos.value) * cm
            if (x > size.width + cm) break
            val five = k % 10 == 0; val one = k % 2 == 0
            val h = (if (five) 26 else if (one) 18 else 10) * d
            drawRoundRect(Color.White.copy(alpha = if (five) .95f else .5f), Offset(x - d, base - h), Size(2 * d, h), CornerRadius(d, d))
            if (five) drawIntoCanvas { pen.textSize = 14 * d; it.nativeCanvas.drawText("${k / 2}", x, 13 * d, pen) }
            k++
        }
        drawRect(Brush.horizontalGradient(0f to Color.Transparent, .22f to Color.Black, .78f to Color.Black, 1f to Color.Transparent), blendMode = BlendMode.DstIn)
        drawRoundRect(C.Live, Offset(mid - 3 * d, size.height - 36 * d), Size(6 * d, 34 * d), CornerRadius(3 * d, 3 * d))
    }
}

@Composable
private fun FilesSheet(vm: NewOrderViewModel, current: String?, onPick: (String) -> Unit, onClose: () -> Unit, pick: () -> Unit) = Sheet(onClose, tr("ملفات الطلبية")) {
    Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState())) {
        vm.images.toList().forEach { img ->
            Row(Modifier.fillMaxWidth().padding(vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(
                    Modifier.weight(1f).tap { onPick(img.id); onClose() }.clip(RoundedCornerShape(24.dp)).background(if (img.id == current) Color(0x4018A92C) else Color(0x14FFFFFF)).padding(horizontal = 18.dp, vertical = 11.dp),
                ) {
                    T(ltr(img.name), 16, FontWeight.SemiBold, lines = 1)
                    T(if (img.valid && !img.missing) ltr("${img.width} × ${img.height}") + tr(" سم") + tr("، ") + tr("{0} نسخة", img.qty) else state(vm, img).first, 14, color = if (img.valid && !img.missing) C.Soft else C.Gold)
                }
                Box(Modifier.tap(tr("حذف الملف"), !vm.sending) { vm.remove(img); if (vm.images.isEmpty()) onClose() }.size(52.dp), contentAlignment = Alignment.Center) { Icon(I.Trash, null, tint = C.Bad, modifier = Modifier.size(24.dp)) }
            }
        }
    }
    vm.nestState.error?.let { T(it, 15, color = C.Gold, modifier = Modifier.padding(top = 8.dp)) }
    Spacer(Modifier.height(14.dp))
    SoftButton(tr("أضف ملفاً"), { onClose(); pick() }, Modifier.fillMaxWidth(), icon = I.Plus)
}

// ---------------------------------------------------------------- confirmation

@Composable
private fun ConfirmPage(vm: NewOrderViewModel, look: Look, open: Boolean, openNote: String?, onBack: () -> Unit) {
    val context = LocalContext.current
    LaunchedEffect(vm) { vm.loadRewards() }
    val locked = vm.sending || vm.created != null || vm.groupRequest != null
    Stage({ Cover(look.haze) }) {
        Column(Modifier.fillMaxSize().imePadding()) {
            Row(Modifier.statusBarsPadding().padding(horizontal = 16.dp).padding(top = 8.dp).fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                RoundGlass(I.back, tr("رجوع"), onBack)
                T(tr("تأكيد الطلبية"), 21, FontWeight.Bold, modifier = Modifier.weight(1f), align = TextAlign.Center, lines = 1)
                Spacer(Modifier.size(52.dp))
            }
            Column(Modifier.weight(1f).fadeBottom().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 34.dp).rise(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Panel {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            T(shortName(vm.service, vm.currentService?.name), 26, FontWeight.ExtraBold, lines = 1)
                            T((if (vm.kind == "ready") tr("ملف مرتب جاهز للطباعة") else tr("{0} تصميم", vm.images.size)) + tr("، ") + tr("{0} نسخة", vm.copies), 15, color = C.Soft)
                        }
                        vm.quote?.let { Column(horizontalAlignment = Alignment.End) { T(da(it.printAmount), 20, FontWeight.Bold); T(metres(it.billedMeters), 15, color = C.Soft) } }
                    }
                    vm.pricing?.let { p -> vm.quote?.let { q -> p.nextTier(q.billedMeters)?.let { n -> T(tr("من {0} م يصبح المتر {1}", ltr(if (n.first % 1.0 == 0.0) n.first.toInt().toString() else n.first.toString()), da(n.second)), 14, color = C.Light) } } }
                    if (vm.basket.isNotEmpty()) vm.basket.toList().forEachIndexed { i, l ->
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            T(shortName(l.service, l.name), 16, FontWeight.SemiBold, modifier = Modifier.weight(1f)); T(da(l.amount), 16)
                            Box(Modifier.tap(tr("حذف"), !locked) { vm.removeSaved(i) }.size(44.dp), contentAlignment = Alignment.Center) { Icon(I.Trash, null, tint = C.Bad, modifier = Modifier.size(20.dp)) }
                        }
                    }
                }
                Options(vm, locked)
                Delivery(vm, locked)
                Coupon(vm)
                Panel(title = tr("ملاحظة للورشة")) { TextInput(vm.note, { vm.note = it }, tr("اكتبها هنا إن احتجت"), lines = 4) }
                if (vm.currentService?.hasOptions != true && vm.activeServices.any { v -> v.id != vm.service && vm.basket.none { it.service == v.id } && !v.hasOptions })
                    SoftButton(tr("أضف خدمة أخرى لنفس الطلبية"), { vm.addService() }, Modifier.fillMaxWidth(), icon = I.Plus, enabled = !locked && vm.stepValid(0))
                if (!open) T(openNote?.takeIf { it.isNotBlank() } ?: tr("الورشة مغلقة الآن، نبدأ طلبيتك عند الفتح."), 15, color = C.Gold, modifier = Modifier.padding(horizontal = 6.dp))
                T(tr("هذا سعر تقديري. إذا تغيّر عدد الأمتار بعد الترتيب تصلك رسالة بالسعر النهائي."), 14, color = C.Dim, modifier = Modifier.padding(horizontal = 6.dp))
            }
            Column(Modifier.background(Brush.verticalGradient(listOf(Color.Transparent, C.Scrim))).navigationBarsPadding().padding(horizontal = 20.dp).padding(top = 10.dp, bottom = 16.dp)) {
                vm.error?.let { T(it, 15, color = C.Bad, modifier = Modifier.padding(bottom = 8.dp)) }
                val f = vm.uploadFraction
                if (vm.sending) { Tube(f ?: 0f); T(tr("لا تغلق التطبيق حتى يكتمل الرفع"), 14, color = C.Soft, modifier = Modifier.padding(vertical = 8.dp)) }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        T(tr("المجموع"), 15, color = C.Soft)
                        T(da(vm.totalPrint - vm.rewardDiscountEstimate + vm.feeInTotal), 26, FontWeight.ExtraBold, lines = 1, height = 1.25f)
                    }
                    GoButton(
                        if (vm.sending) (if (f != null) ltr("${(f * 100).toInt()}%") else tr("لحظة")) else tr("تأكيد الإرسال"), { vm.send(context) }, Modifier.width(196.dp),
                        enabled = vm.stepValid(0) && vm.stepValid(1) && vm.stepValid(2) && vm.created == null, busy = vm.sending,
                    )
                }
            }
        }
    }
}

@Composable
private fun Options(vm: NewOrderViewModel, locked: Boolean) {
    val s = vm.currentService ?: return
    if (!s.hasOptions) return
    Panel(title = if (s.hasMaterial) tr("نوع المادة") else tr("القصّ")) {
        if (s.hasMaterial) {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("clear" to tr("ترانسبارون"), "matte" to tr("مات"), "gloss" to tr("بريون")).forEach { (k, t) -> Pill(t, vm.optMaterial == k, { vm.optMaterial = k }, enabled = !locked) }
            }
            if (vm.optMaterial != null && vm.optMaterial != "clear") {
                T(tr("اللون"), 16, FontWeight.SemiBold)
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    vm.colors.forEach { c -> Pill(c.name, vm.optColor == c.name, { vm.optColor = c.name }, enabled = !locked, dot = runCatching { Color(android.graphics.Color.parseColor(c.hex)) }.getOrDefault(C.Dim)) }
                }
                if (vm.colors.isEmpty()) T(tr("لا توجد ألوان متوفرة الآن"), 15, color = C.Gold)
            }
            if (!vm.optionsOk) T(if (vm.optMaterial == null) tr("اختر المادة قبل الإرسال") else tr("اختر اللون قبل الإرسال"), 14, color = C.Gold)
        }
        if (s.cutMode != "none") {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Pill(tr("بدون قصّ"), !(vm.optCut && vm.cutAllowed), { vm.optCut = false }, enabled = !locked)
                Pill(if (s.cutMode == "paid") tr("مع القصّ، {0}", da(s.cutFee)) else tr("مع القصّ، مجاني"), vm.optCut && vm.cutAllowed, { vm.optCut = true }, enabled = vm.cutAllowed && !locked)
            }
            if (s.cutMode == "free_single" && vm.images.size != 1) T(tr("القصّ المجاني لملف واحد فقط."), 14, color = C.Dim)
        }
    }
}

@Composable
private fun Delivery(vm: NewOrderViewModel, locked: Boolean) = Panel(title = tr("الاستلام")) {
    val w = vm.wilaya
    @Composable fun row(mode: String, title: String, sub: String, enabled: Boolean) {
        val on = vm.mode == mode
        Row(
            Modifier.fillMaxWidth().tap(title, enabled && !locked) { vm.chooseMode(mode) }.clip(RoundedCornerShape(26.dp)).background(if (on) Color.White else Color(0x17FFFFFF)).padding(horizontal = 18.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                T(title, 16, FontWeight.Bold, if (on) C.Ink else if (enabled) Color.White else C.Dim)
                T(sub, 14, color = if (on) C.Ink else C.Soft)
            }
            if (on) Box(Modifier.size(28.dp).background(C.Go, CircleShape), contentAlignment = Alignment.Center) { Icon(I.Check, null, tint = Color.White, modifier = Modifier.size(16.dp)) }
        }
    }
    row("pickup", tr("من الورشة"), vm.settings?.workshopAddress?.takeIf { it.isNotBlank() } ?: tr("مجاناً"), true)
    if (vm.basket.isEmpty()) {
        row("home", tr("إلى المنزل"), w?.home?.let { tr("ابتداءً من {0}", da(it.toDouble())) } ?: tr("يوصلها عامل التوصيل إلى بابك"), true)
        row("stopdesk", tr("مكتب التوصيل"), if (vm.deskUnavailable) tr("لا يوجد مكتب في ولايتك") else w?.desk?.let { tr("ابتداءً من {0}", da(it.toDouble())) } ?: tr("تستلمها من مكتب في ولايتك"), !vm.deskUnavailable)
    } else T(tr("الطلبية بعدة خدمات تُستلم من الورشة."), 14, color = C.Soft)
    if (vm.mode != "pickup") {
        TextInput(vm.name, { vm.name = it }, tr("اسم المستلم"))
        TextInput(vm.phone, { v -> vm.phone = com.mydtf.client.ui.components.numericText(v).filter { it.isDigit() || it == ' ' }.take(12) }, tr("هاتف المستلم"), keyboard = KeyboardType.Phone)
        WilayaPicker(vm.wilaya, { vm.wilaya = it; vm.commune = null })
        CommunePicker(vm.wilaya, vm.commune, { vm.commune = it }, deskOnly = vm.mode == "stopdesk")
        if (vm.mode == "home") TextInput(vm.address, { vm.address = it }, tr("العنوان الكامل"), lines = 3)
        val fee = vm.deliveryFee
        T(
            when {
                vm.freeShip -> tr("التوصيل مجاني لهذه الطلبية.")
                fee == null -> tr("اختر الولاية لرؤية سعر التوصيل.")
                vm.courierPays -> tr("التوصيل {0}، تدفعه للموزّع عند الاستلام.", da(fee.toDouble()))
                else -> tr("التوصيل {0}، محسوب في المجموع.", da(fee.toDouble()))
            }, 15, color = C.Light,
        )
        if (!vm.stepValid(2)) T(tr("أكمل معلومات المستلم قبل الإرسال"), 14, color = C.Gold)
    }
}

@Composable
private fun Coupon(vm: NewOrderViewModel) {
    if (!vm.rewardsActive) return
    val stale = vm.selectedRewardId != null && vm.selectedReward == null
    if (vm.eligibleRewards.isEmpty() && !stale) return
    Panel(title = tr("قسيمة خصم")) {
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Pill(tr("بدون قسيمة"), vm.selectedRewardId == null, { vm.selectedRewardId = null }, enabled = !vm.sending)
            vm.eligibleRewards.forEach { c -> Pill(tr("خصم {0}%", if (c.percent % 1.0 == 0.0) c.percent.toInt() else c.percent), vm.selectedRewardId == c.id, { vm.selectedRewardId = c.id }, enabled = !vm.sending) }
        }
        if (stale) T(tr("القسيمة لم تعد مناسبة. أزلها قبل الإرسال."), 14, color = C.Gold)
        if (vm.selectedReward != null) {
            Line(tr("الخصم التقديري"), ltr("-") + da(vm.rewardDiscountEstimate), C.Light)
            T(if (vm.basket.isNotEmpty()) tr("يُثبّت الخصم النهائي للمجموعة عند جاهزية كل الخدمات، قبل الدفع.") else tr("يُعاد حساب الخصم على سعر الطباعة النهائي دون التوصيل."), 14, color = C.Dim)
        }
    }
}
