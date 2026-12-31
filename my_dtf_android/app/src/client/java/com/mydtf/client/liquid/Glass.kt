package com.mydtf.client.liquid

import android.graphics.RenderEffect
import android.graphics.RuntimeShader
import android.graphics.Shader
import android.os.Build
import androidx.annotation.RequiresApi
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlurEffect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.ClipOp
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.TileMode
import androidx.compose.ui.graphics.asComposeRenderEffect
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.toIntSize

/*
 * Verre liquide natif : ce qui est derrière est réellement dévié sur les bords (AGSL, Android 13+),
 * flouté sur Android 12, et remplacé par une teinte unie plus dense avant.
 */

/** Ce que voit le verre : un calque qui enregistre l'écran placé derrière. */
internal class Backdrop(val layer: GraphicsLayer) {
    var pos by mutableStateOf(Offset.Zero)
}

internal val LocalBackdrop = compositionLocalOf<Backdrop?> { null }

@Composable
internal fun rememberBackdrop(): Backdrop {
    val layer = rememberGraphicsLayer()
    return remember(layer) { Backdrop(layer) }
}

internal fun Modifier.backdropSource(b: Backdrop): Modifier = this
    .onGloballyPositioned { b.pos = it.positionInWindow() }
    .drawWithContent {
        b.layer.record { this@drawWithContent.drawContent() }
        drawLayer(b.layer)
    }

internal data class GlassStyle(
    val tint: Color = Color(0x570E2618),
    val blur: Dp = 3.dp,
    /** Force de la déviation au bord. */
    val bend: Dp = 22.dp,
    /** Largeur de la zone courbe. */
    val edge: Dp = 18.dp,
    val shadow: Boolean = true,
)

internal object Glass {
    val Round = GlassStyle(blur = 2.dp, bend = 18.dp, edge = 16.dp)
    val Capsule = GlassStyle(tint = Color(0x8F04140A), blur = 4.dp, bend = 20.dp, edge = 16.dp)
    val Bar = GlassStyle(blur = 4.dp, bend = 28.dp, edge = 20.dp)
    val Dock = GlassStyle(tint = Color(0xB306180E), blur = 14.dp, bend = 34.dp, edge = 26.dp)
    val Rest = GlassStyle(tint = Color(0x24FFFFFF), blur = 0.dp, bend = 0.dp, edge = 20.dp)
    val Lens = GlassStyle(tint = Color(0x1AFFFFFF), blur = 0.dp, bend = 9.dp, edge = 20.dp)
}

private const val AGSL = """
uniform shader content;
uniform float2 size;
uniform float radius;
uniform float edge;
uniform float bend;
half4 main(float2 xy) {
    float2 h = size * 0.5;
    float2 c = xy - h;
    float2 q = abs(c) - h + radius;
    float d = min(max(q.x, q.y), 0.0) + length(max(q, float2(0.0))) - radius;
    float t = clamp(1.0 + d / edge, 0.0, 1.0);
    float k = 1.0 - sqrt(max(0.0, 1.0 - t * t));
    float2 s = float2(c.x < 0.0 ? -1.0 : 1.0, c.y < 0.0 ? -1.0 : 1.0);
    float2 n = (q.x > 0.0 && q.y > 0.0) ? normalize(q) * s : (q.x > q.y ? float2(s.x, 0.0) : float2(0.0, s.y));
    float2 off = -n * k * bend;
    half3 col = half3(content.eval(xy + off * 1.10).r, content.eval(xy + off).g, content.eval(xy + off * 0.90).b);
    half l = dot(col, half3(0.30, 0.59, 0.11));
    col = clamp(half3(l) + (col - half3(l)) * 1.35, half3(0.0), half3(1.0));
    return half4(col, 1.0);
}
"""

@RequiresApi(33)
private class LensShader {
    private val shader = RuntimeShader(AGSL)
    fun effect(size: Size, radius: Float, edge: Float, bend: Float, blur: Float): androidx.compose.ui.graphics.RenderEffect {
        shader.setFloatUniform("size", size.width, size.height)
        shader.setFloatUniform("radius", radius)
        shader.setFloatUniform("edge", edge)
        shader.setFloatUniform("bend", bend)
        val lens = RenderEffect.createRuntimeShaderEffect(shader, "content")
        val all = if (blur > 0f) RenderEffect.createChainEffect(lens, RenderEffect.createBlurEffect(blur, blur, Shader.TileMode.CLAMP)) else lens
        return all.asComposeRenderEffect()
    }
}

/** Ombre portée dessinée seulement à l'extérieur, pour ne pas ternir le verre. */
internal fun DrawScope.outerShadow(path: Path, radius: Float, shade: Color, blur: Float, dy: Float) {
    clipPath(path, ClipOp.Difference) {
        drawIntoCanvas {
            val p = android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply {
                this.color = android.graphics.Color.BLACK
                setShadowLayer(blur, 0f, dy, shade.toArgb())
            }
            it.nativeCanvas.drawRoundRect(0f, 0f, size.width, size.height, radius, radius, p)
        }
    }
}

internal fun roundPath(size: Size, r: Float) = Path().apply { addRoundRect(RoundRect(Rect(Offset.Zero, size), CornerRadius(r, r))) }

/** Liseré lumineux : clair en haut à gauche, plus doux en bas à droite. */
internal fun DrawScope.rim(r: Float, a: Float = .8f, b: Float = .5f) {
    val w = 1.2.dp.toPx()
    drawRoundRect(
        Brush.linearGradient(
            0f to Color.White.copy(alpha = a), .32f to Color.White.copy(alpha = .10f),
            .68f to Color.White.copy(alpha = .06f), 1f to Color.White.copy(alpha = b),
            start = Offset.Zero, end = Offset(size.width, size.height),
        ),
        topLeft = Offset(w / 2, w / 2), size = Size(size.width - w, size.height - w),
        cornerRadius = CornerRadius(r - w / 2, r - w / 2), style = Stroke(w),
    )
}

@Composable
internal fun Modifier.glass(radius: Dp, style: GlassStyle = Glass.Round): Modifier {
    val back = LocalBackdrop.current
    val layer = rememberGraphicsLayer()
    val pos = remember { mutableStateOf(Offset.Zero) }
    val lens = remember<Any?> { if (Build.VERSION.SDK_INT >= 33) LensShader() else null }
    return this.onGloballyPositioned { pos.value = it.positionInWindow() }.drawWithCache {
        val r = radius.toPx().coerceAtMost(size.minDimension / 2)
        val path = roundPath(size, r)
        val blur = style.blur.toPx()
        val sees = back != null && Build.VERSION.SDK_INT >= 31 && size.minDimension > 0f
        if (sees) layer.renderEffect = if (Build.VERSION.SDK_INT >= 33) (lens as LensShader).effect(size, r, style.edge.toPx(), style.bend.toPx(), blur)
            else BlurEffect(blur + 1f, blur + 1f, TileMode.Clamp)
        val glow = Brush.verticalGradient(listOf(Color.White.copy(alpha = .10f), Color.Transparent, Color.White.copy(alpha = .04f)))
        onDrawBehind {
            if (style.shadow) outerShadow(path, r, Color(0x66000000), 30.dp.toPx(), 12.dp.toPx())
            if (sees) {
                val d = pos.value - back!!.pos
                layer.record(size.toIntSize()) { translate(-d.x, -d.y) { drawLayer(back.layer) } }
                clipPath(path) { drawLayer(layer) }
                drawPath(path, style.tint)
            } else drawPath(path, if (style.tint.red > .5f) style.tint else Color(0xE60B2215))
            drawPath(path, glow)
            rim(r)
        }
    }
}
