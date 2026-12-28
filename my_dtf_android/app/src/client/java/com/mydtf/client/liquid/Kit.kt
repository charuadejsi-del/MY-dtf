package com.mydtf.client.liquid

import androidx.annotation.DrawableRes
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mydtf.client.R
import com.mydtf.client.ui.components.bouncyClick
import com.mydtf.client.ui.components.motionEnabled
import com.mydtf.client.ui.components.numericText
import com.mydtf.core.ltr
import com.mydtf.core.tr
import java.util.Locale

internal object C {
    val Bg = Color(0xFF04100A)
    val Scrim = Color(0xFF020A05)
    val Soft = Color(0xFFD2E6D7)
    val Dim = Color(0xFFB4CBBB)
    val Go = Color(0xFF0B7F17)
    val Fill = Color(0xFF18A92C)
    val Live = Color(0xFF5CF07C)
    val Light = Color(0xFF7DF09A)
    val Mint = Color(0xFF8CFFA6)
    val Amber = Color(0xFFFFC93C)
    val Gold = Color(0xFFFFD24D)
    val Violet = Color(0xFFD9B8FF)
    val Bad = Color(0xFFFFB4AC)
    val Ink = Color(0xFF04331A)
    val Veil = Color(0x26FFFFFF)
    val Sheet = Color(0xFF0B2215)
}

internal val Alexandria = FontFamily(
    Font(R.font.alexandria_400, FontWeight.Normal),
    Font(R.font.alexandria_500, FontWeight.Medium),
    Font(R.font.alexandria_600, FontWeight.SemiBold),
    Font(R.font.alexandria_700, FontWeight.Bold),
    Font(R.font.alexandria_800, FontWeight.ExtraBold),
)

internal fun stroke(d: String, w: Float = 2f): ImageVector =
    ImageVector.Builder(defaultWidth = 24.dp, defaultHeight = 24.dp, viewportWidth = 24f, viewportHeight = 24f)
        .addPath(addPathNodes(d), stroke = SolidColor(Color.White), strokeLineWidth = w, strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round)
        .build()

internal object I {
    val Print = stroke("M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7z")
    val Orders = stroke("M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6")
    val Ink = stroke("M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z")
    val Chat = stroke("M4 5h16v11h-9l-5 4v-4H4z")
    val Bell = stroke("M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7M10 20a2 2 0 0 0 4 0")
    val Up = stroke("M12 19V5M6 11l6-6 6 6", 2.6f)
    val OutRtl = stroke("M17 17 7 7M7 15V7h8", 2.4f)
    val OutLtr = stroke("M7 17 17 7M17 15V7H9", 2.4f)
    val BackRtl = stroke("m9 5 7 7-7 7", 2.4f)
    val BackLtr = stroke("m15 5-7 7 7 7", 2.4f)
    val Plus = stroke("M12 5v14M5 12h14", 2.6f)
    val Minus = stroke("M5 12h14", 2.6f)
    val Check = stroke("m5 12 5 5 9-10", 3f)
    val Clock = stroke("M12 7v5l3 3", 3f)
    val Dot = stroke("M12 12h.01", 3f)
    val Down = stroke("m6 9 6 6 6-6", 2.4f)
    val Link = stroke("M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1", 2.2f)
    val Unlink = stroke("M16 14l3-3a4 4 0 0 0-6-6M8 10l-3 3a4 4 0 0 0 6 6M4 4l16 16", 2.2f)
    val Search = stroke("M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M20 20l-4-4", 2.2f)
    val Trash = stroke("M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13", 2f)
    val Phone = stroke("M6 3h4l2 5-3 2a11 11 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 4 5a2 2 0 0 1 2-2", 2f)
    val WhatsApp = stroke("M4 20l1.2-4A8.5 8.5 0 1 1 8.3 19zM9.2 8.5c-.4 2.6 3.200 6.3 6 6l.8-1.7-2.2-1.1-1 .9c-1-.4-1.9-1.3-2.3-2.300l.9-1-1-2.1z", 1.8f)
    val Scan = stroke("M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M8 9v6M12 9v6M16 9v6", 2.2f)
    val Cut = stroke("M8.5 8.2 20 19M8.5 15.8 20 5M6 3.5a2.7 2.7 0 1 0 0 5.4 2.7 2.7 0 0 0 0-5.4M6 15.1a2.7 2.7 0 1 0 0 5.4 2.7 2.7 0 0 0 0-5.4", 2f)
    val Torch = stroke("M13 3 5 13h6l-1 8 8-10h-6z", 2.2f)
    val Pen = stroke("M4 20l1-5L16 4l4 4L9 19z", 2.4f)
    val NextRtl = stroke("m13 6-6 6 6 6M19 6l-6 6 6 6", 2.6f)
    val NextLtr = stroke("m11 6 6 6-6 6M5 6l6 6-6 6", 2.6f)
    val Close = stroke("M6 6l12 12M18 6 6 18", 2.4f)
    val back: ImageVector get() = if (com.mydtf.core.Lang.french) BackLtr else BackRtl
    val next: ImageVector get() = if (com.mydtf.core.Lang.french) NextLtr else NextRtl
    val out: ImageVector get() = if (com.mydtf.core.Lang.french) OutLtr else OutRtl
}

/** « 3200 دج » : sans espace dans le nombre. */
internal fun da(v: Double): String = ltr(Math.round(v).toString()) + tr(" دج")
internal fun num2(v: Double): String = ltr(String.format(Locale.US, "%.2f", v))
internal fun metres(v: Double): String = num2(v) + tr(" م")

/** [fit] : sur un écran étroit le texte rapetisse au lieu d'être coupé. */
@Composable
internal fun T(
    text: String, size: Int = 16, weight: FontWeight = FontWeight.Normal, color: Color = Color.White,
    modifier: Modifier = Modifier, align: TextAlign? = null, lines: Int = Int.MAX_VALUE, height: Float = 1.45f, fit: Boolean = false,
) {
    var s by remember(text, size) { mutableIntStateOf(size) }
    Text(
        text, modifier = modifier, color = color, textAlign = align, maxLines = lines, overflow = TextOverflow.Ellipsis,
        style = TextStyle(fontFamily = Alexandria, fontWeight = weight, fontSize = s.sp, lineHeight = (size * height).sp),
        onTextLayout = { if (fit && it.hasVisualOverflow && s > size * .7f) s-- },
    )
}

/** Écran : un fond que les verres dévient, et le contenu par-dessus. */
@Composable
internal fun Stage(background: @Composable BoxScope.() -> Unit, content: @Composable BoxScope.() -> Unit) {
    val back = rememberBackdrop()
    Box(Modifier.fillMaxSize().background(C.Bg)) {
        Box(Modifier.fillMaxSize().backdropSource(back)) { Box(Modifier.fillMaxSize().background(C.Bg)); background() }
        CompositionLocalProvider(LocalBackdrop provides back) { content() }
    }
}

@Composable
internal fun Cover(@DrawableRes res: Int, modifier: Modifier = Modifier, alpha: Float = 1f, label: String? = null) =
    Image(painterResource(res), label, modifier.fillMaxSize(), contentScale = ContentScale.Crop, alpha = alpha)

@Composable
internal fun BoxScope.Scrim(height: Dp, solid: Float = .34f, dense: Boolean = false) = Box(
    Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(height).background(
        if (dense) Brush.verticalGradient(0f to Color.Transparent, .07f to C.Scrim.copy(alpha = .4f), .16f to C.Scrim.copy(alpha = .86f), .32f to C.Scrim.copy(alpha = .95f), .55f to C.Scrim, 1f to C.Scrim)
        else Brush.verticalGradient(0f to Color.Transparent, .16f to C.Scrim.copy(alpha = .56f), .40f to C.Scrim.copy(alpha = .92f), 1f - solid to C.Scrim, 1f to C.Scrim)
    )
)

/** Le bas d'une zone qui défile s'efface au lieu d'être coupé net. */
internal fun Modifier.fadeBottom(h: Dp = 28.dp): Modifier = graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }.drawWithContent {
    drawContent()
    drawRect(Brush.verticalGradient(listOf(Color.Black, Color.Transparent), startY = size.height - h.toPx(), endY = size.height), topLeft = Offset(0f, size.height - h.toPx()), size = Size(size.width, h.toPx()), blendMode = BlendMode.DstIn)
}

/** Entrée en ressort depuis le bas. */
internal fun Modifier.rise(key: Any? = Unit, from: Dp = 34.dp): Modifier = composed {
    val motion = motionEnabled()
    val a = remember(key) { Animatable(if (motion) 1f else 0f) }
    LaunchedEffect(key) { a.animateTo(0f, spring(dampingRatio = .62f, stiffness = 210f)) }
    graphicsLayer { translationY = a.value * from.toPx(); alpha = (1f - a.value).coerceIn(0f, 1f) }
}

internal fun Modifier.tap(label: String? = null, enabled: Boolean = true, onClick: () -> Unit): Modifier =
    (if (label != null) semantics { contentDescription = label } else this).bouncyClick(enabled = enabled, pressedScale = .95f, onClick = onClick)

@Composable
internal fun RoundGlass(icon: ImageVector, label: String, onClick: () -> Unit, modifier: Modifier = Modifier, dot: Boolean = false, busy: Boolean = false) {
    Box(modifier.tap(label, !busy, onClick).size(52.dp).glass(26.dp, Glass.Round), contentAlignment = Alignment.Center) {
        if (busy) CircularProgressIndicator(Modifier.size(22.dp), color = C.Live, strokeWidth = 2.5.dp)
        else Icon(icon, null, tint = Color.White, modifier = Modifier.size(25.dp))
        if (dot) Box(Modifier.align(Alignment.TopEnd).padding(top = 11.dp, end = 12.dp).size(11.dp).background(C.Amber, CircleShape))
    }
}

/** Matière pleine et brillante : reflet en haut, ombre en bas, halo autour. */
internal fun Modifier.gloss(radius: Dp?, enabled: Boolean = true, color: Color = C.Go, light: Color = Color(0x8CAAFFB4), dark: Color = Color(0x8C002808), halo: Color = Color(0x73087818)): Modifier = drawBehind {
    val r = radius?.toPx() ?: (size.height / 2)
    val path = roundPath(size, r)
    if (enabled) outerShadow(path, r, halo, 26.dp.toPx(), 10.dp.toPx())
    drawPath(path, if (enabled) color else Color(0xFF22382A))
    if (enabled) clipPath(path) {
        val h = if (radius == null) size.height * .34f else 34.dp.toPx()
        drawRect(Brush.verticalGradient(listOf(light, Color.Transparent), endY = h), size = Size(size.width, h))
        drawRect(Brush.verticalGradient(listOf(Color.Transparent, dark), startY = size.height - h * 1.1f, endY = size.height), topLeft = Offset(0f, size.height - h * 1.1f), size = Size(size.width, h * 1.1f))
    }
    rim(r, if (enabled) .85f else .3f, if (enabled) .35f else .15f)
}

/** Bouton vert plein, avec reflet et halo. */
@Composable
internal fun GoButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, height: Dp = 66.dp, size: Int = 18, icon: ImageVector? = null, enabled: Boolean = true, busy: Boolean = false, sun: Boolean = false) {
    Row(
        modifier.tap(null, enabled && !busy, onClick).heightIn(min = height).then(if (sun) Modifier.gloss(null, color = C.Amber, light = Color(0xA6FFFFFF), dark = Color(0x66BE6000), halo = Color(0x66000000)) else Modifier.gloss(null, enabled)).padding(horizontal = 20.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center,
    ) {
        if (busy) { CircularProgressIndicator(Modifier.size(22.dp), color = Color.White, strokeWidth = 2.5.dp); Spacer(Modifier.width(10.dp)) }
        else if (icon != null) { Icon(icon, null, tint = Color.White, modifier = Modifier.size(26.dp)); Spacer(Modifier.width(12.dp)) }
        T(text, size, FontWeight.Bold, if (sun) Color(0xFF2B1D00) else if (enabled) Color.White else C.Dim, align = TextAlign.Center)
    }
}

/** Bouton discret, fond clair translucide. */
@Composable
internal fun SoftButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, color: Color = Color.White, height: Dp = 58.dp, icon: ImageVector? = null, enabled: Boolean = true) {
    Row(
        modifier.tap(null, enabled, onClick).heightIn(min = height).clip(RoundedCornerShape(height / 2)).background(Color(0x24FFFFFF)).padding(horizontal = 20.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center,
    ) {
        if (icon != null) { Icon(icon, null, tint = color, modifier = Modifier.size(22.dp)); Spacer(Modifier.width(10.dp)) }
        T(text, 16, FontWeight.SemiBold, if (enabled) color else C.Dim, align = TextAlign.Center)
    }
}

@Composable
internal fun Pill(text: String, on: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true, height: Dp = 46.dp, dot: Color? = null) {
    Row(
        modifier.tap(null, enabled, onClick).heightIn(min = height).clip(RoundedCornerShape(height / 2))
            .background(if (on) Color.White else C.Veil).padding(horizontal = 17.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center,
    ) {
        if (dot != null) { Box(Modifier.size(16.dp).background(Color(0x66FFFFFF), CircleShape).padding(1.5.dp).background(dot, CircleShape)); Spacer(Modifier.width(8.dp)) }
        T(text, 15, FontWeight.SemiBold, if (on) C.Ink else if (enabled) Color.White else C.Dim, lines = 1)
    }
}

/** Tube de progression. */
@Composable
internal fun Tube(fraction: Float, modifier: Modifier = Modifier) {
    val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
    Box(modifier.fillMaxWidth().height(26.dp).drawBehind {
        val r = size.height / 2
        drawRoundRect(Color(0x29FFFFFF), cornerRadius = CornerRadius(r, r))
        drawRoundRect(Brush.verticalGradient(listOf(Color(0x59000000), Color.Transparent)), cornerRadius = CornerRadius(r, r))
        val p = 3.dp.toPx(); val w = (size.width - 2 * p) * fraction.coerceIn(0f, 1f)
        if (w > 0f) {
            val h = size.height - 2 * p; val ww = w.coerceAtLeast(h)
            val at = Offset(if (rtl) size.width - p - ww else p, p)
            drawRoundRect(C.Fill, at, Size(ww, h), CornerRadius(h / 2, h / 2))
            drawRoundRect(Brush.verticalGradient(listOf(Color(0xB3FFFFFF), Color.Transparent), startY = p, endY = p + h * .5f), at + Offset(3f, 1f), Size(ww - 6f, h * .5f), CornerRadius(h / 4, h / 4))
        }
        rim(r, .15f, .4f)
    })
}

/** Panneau de verre sombre, pour les détails. */
@Composable
internal fun Panel(modifier: Modifier = Modifier, title: String? = null, content: @Composable ColumnScope.() -> Unit) {
    Column(
        modifier.fillMaxWidth().clip(RoundedCornerShape(32.dp)).background(Color(0xC20C2416)).drawBehind { rim(32.dp.toPx(), .5f, .25f) }.padding(horizontal = 20.dp, vertical = 18.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (title != null) T(title, 19, FontWeight.Bold)
        content()
    }
}

@Composable
internal fun Line(k: String, v: String, color: Color = Color.White, strong: Boolean = false) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        T(k, 15, color = C.Soft, modifier = Modifier.weight(1f))
        Spacer(Modifier.width(12.dp))
        T(v, if (strong) 22 else 16, if (strong) FontWeight.ExtraBold else FontWeight.SemiBold, color, align = TextAlign.End, modifier = Modifier.weight(1.2f))
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun Sheet(onClose: () -> Unit, title: String? = null, content: @Composable ColumnScope.() -> Unit) {
    ModalBottomSheet(
        onDismissRequest = onClose, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        shape = RoundedCornerShape(topStart = 44.dp, topEnd = 44.dp), containerColor = C.Sheet, contentColor = Color.White, tonalElevation = 0.dp,
        scrimColor = Color(0x99000803),
        dragHandle = { Box(Modifier.padding(top = 14.dp, bottom = 10.dp).size(46.dp, 6.dp).background(Color(0x59FFFFFF), CircleShape)) },
    ) {
        Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 22.dp).padding(bottom = 20.dp)) {
            if (title != null) { T(title, 27, FontWeight.ExtraBold); Spacer(Modifier.height(10.dp)) }
            content()
        }
    }
}

/** Saisie d'un nombre : tout est sélectionné au toucher, les chiffres arabes sont acceptés. */
@Composable
internal fun NumberInput(value: String, onChange: (String) -> Unit, label: String, modifier: Modifier = Modifier, size: Int = 24, color: Color = C.Ink, decimal: Boolean = true, enabled: Boolean = true, placeholder: String = "") {
    var field by remember { mutableStateOf(TextFieldValue(value)) }
    var focused by remember { mutableStateOf(false) }
    if (field.text != value) field = TextFieldValue(value, TextRange(value.length))
    LaunchedEffect(focused) { if (focused) { kotlinx.coroutines.delay(60); field = field.copy(selection = TextRange(0, field.text.length)) } }
    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
        BasicTextField(
            field, { v -> val t = numericText(v.text); val changed = t != field.text; field = v.copy(text = t); if (changed) onChange(t) },
            modifier = modifier.semantics { contentDescription = label }.onFocusChanged { focused = it.isFocused },
            enabled = enabled, singleLine = true,
            textStyle = TextStyle(fontFamily = Alexandria, fontWeight = FontWeight.Bold, fontSize = size.sp, color = color, textAlign = TextAlign.Center),
            keyboardOptions = KeyboardOptions(keyboardType = if (decimal) KeyboardType.Decimal else KeyboardType.Number, imeAction = ImeAction.Done),
            cursorBrush = SolidColor(C.Go),
            decorationBox = { inner -> Box(contentAlignment = Alignment.Center) { if (value.isEmpty()) T(placeholder, size, FontWeight.Bold, color.copy(alpha = .35f)); inner() } },
        )
    }
}

/** Champ de texte simple, sur fond translucide. */
@Composable
internal fun TextInput(value: String, onChange: (String) -> Unit, hint: String, modifier: Modifier = Modifier, keyboard: KeyboardType = KeyboardType.Text, lines: Int = 1) {
    Box(
        modifier.fillMaxWidth().heightIn(min = 58.dp).clip(RoundedCornerShape(28.dp)).background(Color(0x24FFFFFF)).padding(horizontal = 20.dp, vertical = 16.dp),
        contentAlignment = Alignment.CenterStart,
    ) {
        if (value.isEmpty()) T(hint, 16, color = C.Soft)
        BasicTextField(
            value, onChange, Modifier.fillMaxWidth().semantics { contentDescription = hint }, singleLine = lines == 1, maxLines = lines,
            textStyle = TextStyle(fontFamily = Alexandria, fontWeight = FontWeight.Medium, fontSize = 16.sp, color = Color.White, lineHeight = 24.sp),
            keyboardOptions = KeyboardOptions(keyboardType = keyboard), cursorBrush = SolidColor(C.Live),
        )
    }
}
