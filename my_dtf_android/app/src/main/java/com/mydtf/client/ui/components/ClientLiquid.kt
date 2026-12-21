package com.mydtf.client.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.mydtf.client.BuildConfig
import com.mydtf.client.ui.theme.Lux

/** Client-only, native Compose glass. No web surface, sensor, timer or network call. */
internal val isClientLiquid: Boolean get() = BuildConfig.FLAVOR == "client"

internal fun clientLiquidRim(highlight: Boolean): Brush = Brush.linearGradient(
    listOf(Lux.GoldLight.copy(alpha = if (highlight) .85f else .32f),
        Lux.Gold.copy(alpha = if (highlight) .40f else .12f),
        Lux.GoldDeep.copy(alpha = if (highlight) .68f else .34f))
)

internal fun Modifier.clientLiquidFinish(highlight: Boolean = false): Modifier = drawWithCache {
    val accent = Lux.Gold
    val light = Lux.isAdminLight
    val reduced = TitaniumPrefs.reduced
    val width = size.width.coerceAtLeast(1f)
    val height = size.height.coerceAtLeast(1f)
    val sheen = Brush.linearGradient(
        listOf(accent.copy(alpha = if (highlight) .17f else .065f), Color.Transparent,
            accent.copy(alpha = if (highlight) .065f else .025f)),
        start = Offset.Zero, end = Offset(width, height)
    )
    val ribbon = Path().apply {
        moveTo(0f, 0f); lineTo(width * .73f, 0f)
        cubicTo(width * .35f, height * .07f, width * .33f, height * .31f, 0f, height * .46f)
        close()
    }
    val ribbonBrush = Brush.linearGradient(listOf(accent.copy(alpha = .17f), Color.Transparent),
        start = Offset.Zero, end = Offset(width * .72f, height * .55f))
    onDrawBehind {
        drawRect(sheen)
        if (highlight && !reduced && !light) drawPath(ribbon, ribbonBrush)
    }
}

@Composable
internal fun ClientLiquidEmblem(icon: ImageVector, size: Dp = 48.dp) {
    val shape = RoundedCornerShape(size * .32f)
    Box(Modifier.size(size).clip(shape)
        .background(Brush.linearGradient(listOf(Lux.Gold.copy(alpha = .28f), Lux.Surface)))
        .border(1.dp, clientLiquidRim(false), shape).clientLiquidFinish(true),
        contentAlignment = Alignment.Center) {
        Icon(icon, contentDescription = null, tint = Lux.GoldLight, modifier = Modifier.size(size * .54f))
    }
}

/** Scalable native vector illustration for the Print Studio hero. */
@Composable
internal fun ClientPrinterArt(modifier: Modifier = Modifier) {
    val accent = Lux.Gold
    val pale = Lux.GoldLight
    val dark = Lux.Night
    val deep = Lux.GoldDeep
    val surface = Lux.Surface2
    Canvas(modifier) {
        val w = size.width; val h = size.height
        fun p(x: Float, y: Float) = Offset(w*x,h*y)
        fun s(x: Float, y: Float) = Size(w*x,h*y)
        fun c(r: Float) = CornerRadius(w*r)
        drawCircle(Brush.radialGradient(listOf(accent.copy(alpha=.34f), Color.Transparent), p(.5f,.55f), w*.52f), w*.52f, p(.5f,.55f))
        drawOval(Color.Black.copy(alpha=.24f),p(.08f,.86f),s(.84f,.09f))
        drawRoundRect(Brush.verticalGradient(listOf(pale,deep)),p(.23f,.10f),s(.54f,.29f),c(.045f))
        drawRoundRect(Brush.linearGradient(listOf(surface,pale.copy(alpha=.60f),surface)),p(.07f,.27f),s(.86f,.46f),c(.08f))
        drawRoundRect(dark,p(.13f,.41f),s(.74f,.21f),c(.035f))
        drawCircle(accent,w*.025f,p(.81f,.35f))
        drawRoundRect(deep,p(.20f,.58f),s(.60f,.06f),c(.02f))
        val film=Path().apply { moveTo(w*.27f,h*.60f);lineTo(w*.73f,h*.60f);cubicTo(w*.70f,h*.72f,w*.83f,h*.80f,w*.89f,h*.90f);lineTo(w*.35f,h*.90f);cubicTo(w*.31f,h*.81f,w*.22f,h*.72f,w*.27f,h*.60f);close() }
        drawPath(film,Brush.linearGradient(listOf(pale,accent,deep)))
        drawLine(dark.copy(alpha=.60f),p(.36f,.70f),p(.64f,.70f),w*.025f)
        drawLine(dark.copy(alpha=.45f),p(.40f,.77f),p(.70f,.77f),w*.025f)
    }
}
