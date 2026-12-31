package com.mydtf.client.ui.components

import com.mydtf.core.tr

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ProvideTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.mydtf.client.ui.theme.Lux
import kotlinx.coroutines.delay
import kotlin.math.PI
import kotlin.math.sin

/*
 * « Liquid » natif (Compose) : île de progression avec eau animée, et boîte de
 * confirmation sous forme de goutte. Même langage visuel que les sites debieb Graphic.
 */

private val Water = Color(0xFF2FA463)
private val WaterLight = Color(0xFFA8E2BF)
private val WaterDeep = Color(0xFF197340)
private val Glass1 = Color(0xF5203A2C)
private val Glass2 = Color(0xF5080E0B)
private val Rim = Color(0x665CC98A)
private val Red = Color(0xFFF05A5A)

enum class LiquidKind { Upload, Download, Action }
enum class LiquidState { Active, Success, Error }

class LiquidJob internal constructor(val id: Int, val kind: LiquidKind, val label: String?, total: Long?, val showBytes: Boolean = true) {
    var total by mutableLongStateOf(if (total != null && total > 0) total else 0L); internal set
    var bytes by mutableLongStateOf(0L); private set
    var state by mutableStateOf(LiquidState.Active); private set
    val fraction: Float? get() = if (total > 0) (bytes.toFloat() / total).coerceIn(0f, 1f) else null
    fun bytes(n: Long) { if (state == LiquidState.Active && n >= 0) bytes = maxOf(bytes, if (total > 0) minOf(n, total) else n) }
    fun finish() { if (state == LiquidState.Active) state = LiquidState.Success }
    fun fail() { if (state == LiquidState.Active) state = LiquidState.Error }
    fun drop() { LiquidFusion.remove(this) }
}

object LiquidFusion {
    val jobs = mutableStateListOf<LiquidJob>()
    private var seq = 0
    fun begin(kind: LiquidKind, label: String? = null, total: Long? = null, showBytes: Boolean = true): LiquidJob {
        val j = LiquidJob(++seq, kind, label, total, showBytes)
        val keep = jobs.filter { it.state == LiquidState.Active }
        jobs.clear(); jobs.add(j); jobs.addAll(keep)
        return j
    }
    internal fun remove(j: LiquidJob) { jobs.remove(j) }
    /** Exécute un bloc en l'affichant dans l'île (succès ✓ / erreur !). */
    suspend fun <T> run(label: String, block: suspend () -> T): T {
        val j = begin(LiquidKind.Action, label)
        return try { block().also { j.finish() } } catch (e: Throwable) { j.fail(); throw e }
    }
}

private fun title(j: LiquidJob) = j.label ?: when (j.kind) { LiquidKind.Upload -> tr("رفع الملفات"); LiquidKind.Download -> tr("تنزيل الملفات"); LiquidKind.Action -> tr("تنفيذ العملية") }
private fun status(j: LiquidJob) = when {
    j.state == LiquidState.Success -> tr("تمت العملية بنجاح")
    j.state == LiquidState.Error -> tr("تعذّرت العملية")
    j.fraction == 1f -> tr("جارٍ التحقق النهائي…")
    j.kind == LiquidKind.Upload -> tr("جارٍ رفع الملفات…")
    j.kind == LiquidKind.Download -> tr("جارٍ التنزيل…")
    else -> tr("جارٍ التنفيذ…")
}
private fun mb(n: Long) = String.format(java.util.Locale.US, "%.1f MB", n / 1048576.0)

/** Dessine l'eau (deux vagues) jusqu'au niveau [level] (0..1). */
private fun DrawScope.water(level: Float, phase: Float, amp: Float, front: Color = Water, back: Color = WaterLight.copy(alpha = .48f)) {
    val h = size.height; val w = size.width
    val top = h * (1f - level.coerceIn(0f, 1.08f))
    fun wave(shift: Float, a: Float, color: Color) {
        val p = Path().apply {
            moveTo(0f, h)
            var x = 0f
            while (x <= w) { lineTo(x, top + sin((x / w * 2f * PI.toFloat()) + phase + shift) * a); x += w / 24f }
            lineTo(w, h); close()
        }
        drawPath(p, color)
    }
    wave(PI.toFloat() * .7f, amp * 1.25f, back)
    wave(0f, amp, front)
}

@Composable
private fun wavePhase(active: Boolean, millis: Int = 1800): Float {
    if (!active || !motionEnabled()) return 0f
    val t = rememberInfiniteTransition(label = "wave")
    val v by t.animateFloat(0f, (2 * PI).toFloat(), infiniteRepeatable(tween(millis, easing = LinearEasing), RepeatMode.Restart), label = "phase")
    return v
}

@Composable
private fun Orb(j: LiquidJob, dim: Dp) {
    val target = when (j.state) { LiquidState.Success -> 1.08f; LiquidState.Error -> 0f; else -> j.fraction ?: .32f }
    val level by animateFloatAsState(target, spring(dampingRatio = .7f, stiffness = Spring.StiffnessLow), label = "level")
    val phase = wavePhase(j.state == LiquidState.Active)
    val failed = j.state == LiquidState.Error
    Box(Modifier.size(dim).clip(CircleShape).background(if (failed) Color(0xFF5B252C) else Color(0xFF0B1A11))
        .border(1.dp, if (failed) Red else WaterLight.copy(alpha = .6f), CircleShape), contentAlignment = Alignment.Center) {
        if (!failed) Canvas(Modifier.fillMaxSize()) { water(level, phase, size.minDimension * .05f) }
        Text(when { j.state == LiquidState.Success -> "✓"; failed -> "!"; j.kind == LiquidKind.Download -> "↓"; j.kind == LiquidKind.Upload -> "↑"; else -> "✓" },
            color = Color(0xFFF0FFF5), fontWeight = FontWeight.Bold, fontSize = (dim.value * .5f).sp)
    }
}

@Composable
private fun Tank(j: LiquidJob) {
    val target = when (j.state) { LiquidState.Success -> 1.08f; LiquidState.Error -> 0f; else -> j.fraction ?: .28f }
    val level by animateFloatAsState(target, spring(dampingRatio = .65f, stiffness = Spring.StiffnessVeryLow), label = "tank")
    val phase = wavePhase(j.state == LiquidState.Active, 2400)
    val failed = j.state == LiquidState.Error
    Box(Modifier.size(118.dp).clip(CircleShape).background(if (failed) Color(0xFF4B222A) else Color(0xFF0B1710))
        .border(1.dp, if (failed) Red else WaterLight.copy(alpha = .6f), CircleShape), contentAlignment = Alignment.Center) {
        if (!failed) Canvas(Modifier.fillMaxSize()) { water(level, phase, size.minDimension * .045f) }
        Box(Modifier.fillMaxSize().background(Brush.radialGradient(listOf(Color.White.copy(alpha = .22f), Color.Transparent), center = Offset(90f, 50f), radius = 160f)))
        Text(when { j.state == LiquidState.Success -> "✓"; failed -> "!"; else -> j.fraction?.let { "${(it * 100).toInt()}%" } ?: "…" },
            color = Color(0xFFF0FFF5), fontWeight = FontWeight.Bold, fontSize = 28.sp)
    }
}

/** Île flottante en haut de l'écran ; à placer une seule fois au-dessus du contenu. */
@Composable
fun BoxScope.LiquidIsland() {
    val jobs = LiquidFusion.jobs
    val current = jobs.firstOrNull { it.state == LiquidState.Active } ?: jobs.firstOrNull()
    var expanded by remember { mutableStateOf(false) }
    val haptic = LocalHapticFeedback.current
    if (current != null) {
        LaunchedEffect(current.id, current.state) {
            when (current.state) {
                LiquidState.Success -> { haptic.performHapticFeedback(HapticFeedbackType.LongPress); delay(2600); if (!expanded) current.drop() }
                LiquidState.Error -> { delay(6000); if (!expanded) current.drop() }
                else -> Unit
            }
        }
    } else expanded = false
    AnimatedVisibility(current != null, Modifier.align(Alignment.TopCenter).statusBarsPadding().padding(top = 58.dp, start = 12.dp, end = 12.dp),
        enter = fadeIn() + scaleIn(spring(dampingRatio = .55f, stiffness = Spring.StiffnessMediumLow), initialScale = .82f),
        exit = fadeOut() + scaleOut(targetScale = .86f)) {
        val j = current ?: return@AnimatedVisibility
        val active = jobs.count { it.state == LiquidState.Active }
        Column(Modifier.widthIn(max = if (expanded) 380.dp else 300.dp).animateContentSize(spring(dampingRatio = .75f))
            .clip(RoundedCornerShape(if (expanded) 24.dp else 32.dp))
            .background(Brush.linearGradient(listOf(Glass1, Glass2)))
            .border(1.dp, if (j.state == LiquidState.Error) Red.copy(alpha = .6f) else Rim, RoundedCornerShape(if (expanded) 24.dp else 32.dp))
            .clickable(remember { MutableInteractionSource() }, null) { expanded = !expanded }) {
            Row(Modifier.padding(horizontal = 10.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(9.dp)) {
                Orb(j, 34.dp)
                Column(Modifier.weight(1f, fill = false)) {
                    Text(title(j) + if (active > 1) " · $active" else "", color = Color(0xFFEEF4F0), fontWeight = FontWeight.Bold, fontSize = 13.sp, maxLines = 1)
                    if (expanded || j.fraction == null || j.state != LiquidState.Active) Text(status(j), color = Color(0xFFB3C8BA), fontSize = 11.sp, maxLines = 1)
                }
                if (j.state == LiquidState.Active) j.fraction?.let { Text("${(it * 100).toInt()}%", color = WaterLight, fontWeight = FontWeight.Bold) }
                Text(if (expanded) "⌃" else "⌄", color = Color(0xFFB3C8BA))
            }
            if (expanded) Column(Modifier.padding(start = 13.dp, end = 13.dp, bottom = 12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Spacer(Modifier.height(6.dp)); Tank(j); Spacer(Modifier.height(10.dp))
                jobs.forEach { x ->
                    Column(Modifier.fillMaxWidth().padding(vertical = 5.dp)) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(title(x), color = Color(0xFFEEF4F0), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            Text(status(x), color = Color(0xFFB3C8BA), fontSize = 11.sp)
                        }
                        val f = x.fraction
                        if (x.state == LiquidState.Active && f != null) {
                            val shown by animateFloatAsState(f, tween(350), label = "bar")
                            Box(Modifier.padding(top = 5.dp).fillMaxWidth().height(8.dp).clip(RoundedCornerShape(8.dp)).background(Color(0xFF293B31))) {
                                Box(Modifier.fillMaxWidth(shown).height(8.dp).clip(RoundedCornerShape(8.dp)).background(Brush.horizontalGradient(listOf(WaterDeep, Color(0xFF5CC98A), WaterLight))))
                            }
                            if (x.showBytes) Text("${mb(x.bytes)} / ${mb(x.total)}", color = Color(0xFFB3C8BA), fontSize = 11.sp)
                        } else if (x.state != LiquidState.Active) {
                            Text(tr("إغلاق"), color = WaterLight, fontSize = 12.sp, modifier = Modifier.clickable { x.drop() })
                        }
                    }
                }
            }
        }
    }
}

/** Goutte animée (verte, ou rouge pour une action dangereuse). */
@Composable
fun LiquidDrop(danger: Boolean = false, size: Dp = 44.dp) {
    val anim = motionEnabled()
    val t = rememberInfiniteTransition(label = "drop")
    val w by t.animateFloat(0f, 1f, infiniteRepeatable(tween(1200), RepeatMode.Reverse), label = "wobble")
    val k = if (anim) w else 0f
    val light = if (danger) Color(0xFFFFB7BD) else WaterLight
    val mid = if (danger) Color(0xFFD8495A) else Water
    val deep = if (danger) Color(0xFF6E2632) else Color(0xFF16502F)
    Box(Modifier.size(size).graphicsLayer { scaleX = 1f + k * .05f; scaleY = 1f - k * .05f; translationY = -k * 4f }
        .clip(CircleShape).background(Brush.radialGradient(listOf(light, mid, deep), center = Offset(size.value * .9f, size.value * .8f), radius = size.value * 2.2f)))
}

/**
 * Remplaçant « Liquid » d'AlertDialog (mêmes paramètres) : carte en verre, goutte,
 * entrée élastique. Les boutons fournis par l'appelant gardent leur comportement.
 */
@Composable
fun LiquidAlertDialog(
    onDismissRequest: () -> Unit,
    confirmButton: @Composable () -> Unit,
    modifier: Modifier = Modifier,
    dismissButton: (@Composable () -> Unit)? = null,
    icon: (@Composable () -> Unit)? = null,
    title: (@Composable () -> Unit)? = null,
    text: (@Composable () -> Unit)? = null,
    shape: Shape = RoundedCornerShape(28.dp),
    containerColor: Color = Lux.Surface,
    iconContentColor: Color = Lux.GoldLight,
    titleContentColor: Color = Lux.Ivory,
    textContentColor: Color = Lux.Muted,
    tonalElevation: Dp = 0.dp,
    properties: DialogProperties = DialogProperties(),
    danger: Boolean = false,
) {
    Dialog(onDismissRequest = onDismissRequest, properties = properties) {
        val motion = motionEnabled()
        val pop = remember { Animatable(if (motion) .86f else 1f) }
        LaunchedEffect(Unit) { pop.animateTo(1f, spring(dampingRatio = .55f, stiffness = Spring.StiffnessMediumLow)) }
        val rim = if (danger) Red.copy(alpha = .5f) else Rim
        Column(modifier.widthIn(min = 280.dp, max = 560.dp).graphicsLayer { scaleX = pop.value; scaleY = pop.value; alpha = ((pop.value - .86f) / .14f).coerceIn(0f, 1f) }
            .clip(shape).background(Brush.linearGradient(listOf(containerColor.copy(alpha = .97f), Color(0xF5080E0B))))
            .border(1.dp, rim, shape).padding(start = 22.dp, end = 22.dp, top = 20.dp, bottom = 16.dp),
            horizontalAlignment = Alignment.CenterHorizontally) {
            if (icon != null) CompositionLocalProvider(LocalContentColor provides iconContentColor) { icon() } else LiquidDrop(danger)
            Spacer(Modifier.height(10.dp))
            if (title != null) {
                CompositionLocalProvider(LocalContentColor provides titleContentColor) {
                    ProvideTextStyle(MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)) { title() }
                }
                Spacer(Modifier.height(8.dp))
            }
            if (text != null) {
                Box(Modifier.weight(1f, fill = false).fillMaxWidth()) {
                    CompositionLocalProvider(LocalContentColor provides textContentColor) {
                        ProvideTextStyle(LocalTextStyle.current.merge(MaterialTheme.typography.bodyMedium)) { text() }
                    }
                }
                Spacer(Modifier.height(14.dp))
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally), verticalAlignment = Alignment.CenterVertically) {
                if (dismissButton != null) LiquidPill(danger = true, modifier = Modifier.weight(1f)) { dismissButton() }
                LiquidPill(danger = danger, modifier = Modifier.weight(1f)) { confirmButton() }
            }
        }
    }
}

/** Fond « goutte » autour d'un bouton fourni (TextButton…), avec rebond à l'apparition. */
@Composable
private fun LiquidPill(danger: Boolean, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    val motion = motionEnabled()
    val s = remember { Animatable(if (motion) .7f else 1f) }
    LaunchedEffect(Unit) { s.animateTo(1f, spring(dampingRatio = .5f, stiffness = Spring.StiffnessMedium)) }
    val shape = RoundedCornerShape(50)
    val bg = if (danger) Brush.linearGradient(listOf(Color(0xFF70313C), Color(0xFF3B2027))) else Brush.linearGradient(listOf(Color(0xFF276540), Color(0xFF163F29)))
    Box(modifier.graphicsLayer { scaleX = s.value; scaleY = 1f + (1f - s.value) * .4f }.clip(shape).background(bg)
        .border(1.dp, if (danger) Red.copy(alpha = .6f) else Color(0x995CC98A), shape).height(48.dp), contentAlignment = Alignment.Center) {
        CompositionLocalProvider(LocalContentColor provides Color(0xFFEEFCF3)) { content() }
    }
}
