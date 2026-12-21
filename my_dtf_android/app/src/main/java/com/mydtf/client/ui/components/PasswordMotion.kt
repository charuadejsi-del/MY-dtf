package com.mydtf.client.ui.components

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.zIndex
import androidx.compose.ui.unit.dp
import android.provider.Settings
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import com.mydtf.client.ui.theme.Lux
import com.mydtf.core.PasswordMotionGeometry as G
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.hypot

internal class PasswordMotionRequest(val success: Boolean, val field: Rect?) {
    val finished = CompletableDeferred<Unit>()
}

/** Only presentation state. Authentication, role checks and MFA are owned by existing code. */
class PasswordMotionState internal constructor(internal var enabled: Boolean) {
    private var fieldBounds: Rect? = null
    internal var request by mutableStateOf<PasswordMotionRequest?>(null)
        private set
    fun fieldModifier(): Modifier = Modifier
        .onGloballyPositioned { coordinates ->
            val p = coordinates.positionInRoot()
            fieldBounds = Rect(p.x, p.y, p.x + coordinates.size.width, p.y + coordinates.size.height)
        }
        .graphicsLayer { alpha = if (request == null) 1f else 0f }
    suspend fun play(success: Boolean) {
        if (!enabled || request != null) return
        // A closing keyboard or an unmeasured field must never silently suppress feedback.
        val b = fieldBounds?.takeIf { it.width >= 16f && it.height >= 10f && it.left.isFinite() && it.top.isFinite() }
        val next = PasswordMotionRequest(success, b)
        request = next
        try {
            // A lost frame clock, app backgrounding or rotation cannot trap the login.
            withTimeoutOrNull(2800L) { next.finished.await() }
        } finally {
            if (request === next) request = null
        }
    }
}
@Composable
fun rememberPasswordMotion(): PasswordMotionState {
    // Login feedback is intentionally independent from the app's background performance effects.
    // Honor Android's explicit accessibility setting to remove animations.
    val context = LocalContext.current
    val enabled = runCatching {
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) > 0f
    }.getOrDefault(true)
    val state = remember { PasswordMotionState(enabled) }
    SideEffect { state.enabled = enabled }
    return state
}

/** A network, role or MFA failure must not be represented as an invalid password. */
fun isPasswordRejected(error: Throwable): Boolean {
    var cause: Throwable? = error
    repeat(5) {
        val current = cause ?: return false
        val m = current.message.orEmpty()
        if (m.contains("invalid_credentials", true) || m.contains("Invalid login credentials", true) ||
            m.contains("weak_password", true) || m.contains("Password should be", true)) return true
        cause = current.cause
    }
    return false
}

@Composable
fun PasswordMotionOverlay(state: PasswordMotionState, modifier: Modifier = Modifier) {
    val event = state.request ?: return
    val progress = remember(event) { Animatable(0f) }
    var origin by remember(event) { mutableStateOf(Offset.Zero) }
    val accent = Color(0xFF5CC98A)
    val danger = Lux.Danger
    val night = Lux.Night
    val fieldColor = Lux.Night2
    val dotColor = Lux.Ivory
    LaunchedEffect(event) {
        try {
            progress.animateTo(1f, tween(if (event.success) 1460 else 1060, easing = LinearEasing))
        } finally { event.finished.complete(Unit) }
    }
    Canvas(modifier.zIndex(100f).testTag(if (event.success) "password-motion-success" else "password-motion-reject").onGloballyPositioned {
        val b = it.boundsInRoot()
        origin = Offset(b.left, b.top)
    }) {
        val t = progress.value
        if (size.width <= 0f || size.height <= 0f) return@Canvas
        val measured = event.field
        val valid = measured != null && measured.left - origin.x >= -size.width * .1f &&
            measured.right - origin.x <= size.width * 1.1f &&
            measured.top - origin.y >= 0f && measured.bottom - origin.y <= size.height
        val w = if (valid) measured!!.width else size.width * .78f
        val h = if (valid) measured!!.height else 56.dp.toPx()
        val x = if (valid) measured!!.left - origin.x else (size.width - w) / 2f
        val y = if (valid) measured!!.top - origin.y else (size.height * .55f - h / 2f).coerceAtLeast(0f)
        val cx = x + w / 2f
        val bottom = y + h - 4f
        val r = G.radius(size.width, size.height, w)
        val cy = (size.height * .45f).coerceIn(r, (size.height - r).coerceAtLeast(r))
        val sw = (w * .011f).coerceIn(3f, 9f)
        val bead = (w * .011f).coerceIn(3f, 8f)
        if (event.success) {
            val fade = G.phase(t, .01f, .20f)
            drawRect(night.copy(alpha = fade))
            if (t < .22f) drawRoundRect(fieldColor.copy(alpha = 1f - fade), Offset(x, y), Size(w, h), CornerRadius(18f))
            val curl = G.phase(t, .12f, .54f)
            val half = G.curl(t)
            val length = G.mix(w - 6f, (2 * PI * r).toFloat(), curl)
            val mid = G.mix(bottom + r * .25f * G.phase(t, 0f, .14f), cy + r, curl)
            val expand = G.phase(t, .79f, 1f)
            val path = Path()
            if (t < .79f) {
                for (i in 0..100) {
                    val (px, py) = G.arc(cx, mid, length, half, i / 100f)
                    if (i == 0) path.moveTo(px, py) else path.lineTo(px, py)
                }
                drawPath(path, accent.copy(alpha = .15f), style = Stroke(sw * 2.8f, cap = StrokeCap.Round, join = StrokeJoin.Round))
                drawPath(path, accent, style = Stroke(sw, cap = StrokeCap.Round, join = StrokeJoin.Round))
            } else {
                val far = hypot(maxOf(cx, size.width - cx), maxOf(cy, size.height - cy)) + sw * 2
                val radius = G.mix(r, far, expand)
                drawCircle(accent.copy(alpha = 1f - G.phase(t, .91f, 1f)), radius, Offset(cx, cy), style = Stroke(sw))
            }
            for (i in 0..15) {
                val u = .06f + .88f * i / 15f
                val (px, py) = G.arc(cx, mid, length, half, u)
                val join = G.phase(t, 0f, .16f)
                val orbit = G.phase(t, .53f, .73f)
                val a = u * (2 * PI).toFloat() + orbit * 2.2f
                val alpha = 1f - G.phase(t, .59f + i * .003f, .75f + i * .003f)
                drawCircle(dotColor.copy(alpha = alpha), bead * (1f - orbit * .3f),
                    Offset(G.mix(x + w * u, G.mix(px, cx + sin(a) * r * .91f, orbit), join),
                        G.mix(y + h / 2f, G.mix(py - 4f, cy - cos(a) * r * .91f, orbit), join)))
            }
            val check = G.phase(t, .57f, .74f) * 2f
            if (check > 0f) {
                val a = Offset(cx - r * .39f, cy)
                val m = Offset(cx - r * .12f, cy + r * .29f)
                val z = Offset(cx + r * .42f, cy - r * .36f)
                val line = Path().apply {
                    moveTo(a.x, a.y)
                    val v = check.coerceAtMost(1f)
                    lineTo(G.mix(a.x, m.x, v), G.mix(a.y, m.y, v))
                    if (check > 1f) lineTo(G.mix(m.x, z.x, check - 1f), G.mix(m.y, z.y, check - 1f))
                }
                drawPath(line, dotColor.copy(alpha = 1f - G.phase(t, .79f, .95f)), style = Stroke(sw * 1.5f, cap = StrokeCap.Round, join = StrokeJoin.Round))
            }
        } else {
            val a = minOf(w * .16f, size.height * .08f)
            val sag = a * G.sling(t)
            drawRoundRect(fieldColor, Offset(x, y), Size(w, h), CornerRadius(18f))
            val path = Path()
            for (i in 0..80) {
                val u = i / 80f
                val px = x + w * u
                val py = bottom + sin(PI.toFloat() * u) * sag
                if (i == 0) path.moveTo(px, py) else path.lineTo(px, py)
            }
            drawPath(path, danger.copy(alpha = 1f - G.phase(t, .74f, 1f)), style = Stroke(sw, cap = StrokeCap.Round))
            for (i in 0..15) {
                val u = .06f + .88f * i / 15f
                val px = x + w * u
                val f = ((t - .26f) / .74f).coerceIn(0f, 1f)
                val speed = .82f + .18f * sin(i * 2.3f)
                val py = if (t < .26f) G.mix(y + h / 2, bottom + sin(PI.toFloat() * u) * sag - bead, G.phase(t, 0f, .23f))
                    else bottom + sin(PI.toFloat() * u) * a * G.sling(.26f) - bead - size.height * .48f * speed * f + size.height * .62f * f * f
                drawCircle(dotColor.copy(alpha = 1f - G.phase(f, .63f, 1f)), bead * (1f - f * .2f), Offset(px + (u - .5f) * w * f, py))
            }
        }
    }
}
