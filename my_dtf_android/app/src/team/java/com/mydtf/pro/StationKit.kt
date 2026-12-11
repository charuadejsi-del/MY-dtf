package com.mydtf.pro

import android.content.Context
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mydtf.client.ui.theme.Lux
import java.util.Locale

private val Amber = Color(0xFFFBBF24)

internal fun hms(sec: Double): String { val s = sec.toLong().coerceAtLeast(0); return String.format(Locale.US, "%02d:%02d:%02d", s / 3600, (s % 3600) / 60, s % 60) }
internal fun meters(v: Double, d: Int = 2): String = String.format(Locale.US, "%.${d}f م", v)

/** Anneau de progression (mètres imprimés / objectif). */
@Composable
internal fun ProgressRing(fraction: Float, diameter: Dp, label: String, sub: String?) {
    val f by animateFloatAsState(fraction.coerceIn(0f, 1f), tween(700), label = "ring")
    Box(Modifier.size(diameter), contentAlignment = Alignment.Center) {
        Canvas(Modifier.size(diameter)) {
            val w = this.size.minDimension * 0.09f
            drawArc(Color(0x22FFFFFF), -90f, 360f, false, style = Stroke(w, cap = StrokeCap.Round))
            drawArc(Lux.Gold, -90f, 360f * f, false, style = Stroke(w, cap = StrokeCap.Round))
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(label, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold, color = Lux.Ivory)
            sub?.let { Text(it, style = MaterialTheme.typography.labelSmall, color = Lux.Muted) }
        }
    }
}

/** Petite étiquette colorée. */
@Composable
internal fun Tag(text: String, color: Color = Lux.GoldLight) {
    Text(text, color = color, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold,
        modifier = Modifier.clip(RoundedCornerShape(999.dp)).background(color.copy(alpha = .14f)).border(1.dp, color.copy(alpha = .3f), RoundedCornerShape(999.dp)).padding(horizontal = 9.dp, vertical = 3.dp))
}

@Composable
internal fun TagRow(content: @Composable () -> Unit) {
    Row(Modifier.horizontalScroll(rememberScrollState()).padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) { content() }
}

/** Bandeau compact de la machine : état, fichier lu, avancement, rouleau. */
@Composable
internal fun MachineStrip(m: Machine, px: PxCard?, onClick: () -> Unit) {
    val r = px?.reading
    val (stateLabel, stateColor) = when {
        m.status == "down" -> "عطل" to Lux.Danger
        m.status == "maintenance" -> "صيانة" to Amber
        px?.printing == true -> "تطبع الآن" to Lux.Success
        px?.state == "paused" -> "متوقفة مؤقتاً" to Amber
        px == null || px.reading == null -> "بدون قراءة" to Lux.Muted
        px?.confirmed == true -> "جاهزة" to Lux.GoldLight
        else -> "قراءة غير حديثة" to Amber
    }
    val roll = m.rollRemaining
    val rollLen = m.rollLength?.takeIf { it > 0 }
    val rollLow = roll != null && m.alertM != null && roll <= m.alertM
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Lux.Surface).border(1.dp, stateColor.copy(alpha = .45f), RoundedCornerShape(18.dp)).clickable { onClick() }.padding(14.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(10.dp).clip(CircleShape).background(stateColor))
            Spacer(Modifier.width(8.dp))
            Text(m.name, fontWeight = FontWeight.ExtraBold, modifier = Modifier.weight(1f))
            Text(stateLabel, color = stateColor, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
        }
        if (r?.job != null) {
            Text(r.job, color = Lux.Ivory, style = MaterialTheme.typography.bodySmall, maxLines = 1, modifier = Modifier.padding(top = 6.dp))
            val p = (r.progress ?: 0.0).let { if (it > 1.0) it / 100.0 else it }.toFloat()
            ThinProgress(p, Lux.Gold)
            Row { Text(listOfNotNull(r.printed?.let { meters(it) }, r.planned?.let { "من " + meters(it) }).joinToString(" "), color = Lux.Muted, style = MaterialTheme.typography.labelSmall, modifier = Modifier.weight(1f))
                r.remainingSeconds?.takeIf { it > 0 }?.let { Text("ينتهي بعد " + hms(it.toDouble()), color = Lux.GoldLight, style = MaterialTheme.typography.labelSmall) } }
        }
        if (roll != null) {
            Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("الرولو" + (m.rollCode?.let { " $it" } ?: ""), color = Lux.Muted, style = MaterialTheme.typography.labelSmall, modifier = Modifier.width(64.dp))
                Box(Modifier.weight(1f)) { ThinProgress(if (rollLen != null) (roll / rollLen).toFloat() else 1f, if (rollLow) Lux.Danger else Lux.Success) }
                Text(" " + meters(roll, 1), color = if (rollLow) Lux.Danger else Lux.Ivory, style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
            }
        }
    }
}

@Composable
internal fun ThinProgress(f: Float, color: Color) {
    val v by animateFloatAsState(f.coerceIn(0f, 1f), tween(500), label = "bar")
    Box(Modifier.fillMaxWidth().padding(vertical = 5.dp).height(6.dp).clip(RoundedCornerShape(99.dp)).background(Color(0x22FFFFFF))) {
        Box(Modifier.fillMaxWidth(v).height(6.dp).clip(RoundedCornerShape(99.dp)).background(color))
    }
}

/** Bloc « SMART PRODUCTION » : imprimé / objectif, reste, temps. */
@Composable
internal fun ProductionBlock(p: ProductionProgress, compact: Boolean = false) {
    if (!p.on) return
    Column(Modifier.fillMaxWidth().padding(top = 8.dp).clip(RoundedCornerShape(14.dp)).background(Lux.Gold.copy(alpha = .08f)).border(1.dp, Lux.Gold.copy(alpha = .25f), RoundedCornerShape(14.dp)).padding(10.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("طُبع " + meters(p.acceptedM) + " من " + meters(p.targetM), fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            Text("${(p.fraction * 100).toInt()}%", color = Lux.GoldLight, fontWeight = FontWeight.ExtraBold)
        }
        ThinProgress(p.fraction.toFloat(), Lux.Gold)
        Row {
            Text("المتبقي ", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
            Text(meters(p.remainingM), color = Lux.GoldLight, fontWeight = FontWeight.ExtraBold, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
            if (!compact && p.elapsedSeconds > 0) Text("⏱ " + hms(p.elapsedSeconds), color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
        }
        if (p.pendingRuns > 0) Text("طبعات تحتاج تقييم الجودة: ${p.pendingRuns}", color = Amber, style = MaterialTheme.typography.labelSmall)
    }
}

/** Petit tableau du jour de l'imprimeur. */
@Composable
internal fun DayStats(items: List<Triple<String, String, String?>>) {
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Lux.Surface).padding(vertical = 12.dp), horizontalArrangement = Arrangement.SpaceEvenly) {
        items.forEach { (label, value, sub) ->
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(value, fontSize = 22.sp, fontWeight = FontWeight.ExtraBold, color = Lux.Ivory)
                Text(label, color = Lux.Muted, style = MaterialTheme.typography.labelSmall, textAlign = TextAlign.Center)
                sub?.let { Text(it, color = Lux.GoldLight, style = MaterialTheme.typography.labelSmall) }
            }
        }
    }
}

/** Son + vibration discrets à l'arrivée d'une nouvelle commande dans la file. */
internal fun newOrderAlert(ctx: Context) {
    runCatching { ToneGenerator(AudioManager.STREAM_NOTIFICATION, 70).startTone(ToneGenerator.TONE_PROP_BEEP2, 220) }
    runCatching {
        val v = ctx.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 80, 90, 80), -1)) else @Suppress("DEPRECATION") v.vibrate(160)
    }
}

/** Avertissement : le rouleau monté suffit-il pour cette commande ? */
@Composable
internal fun RollWarning(m: Machine?, need: Double) {
    val roll = m?.rollRemaining ?: return
    if (need <= 0 || roll >= need) return
    Text("⚠️ الرولو فيه " + meters(roll, 1) + " — الطلبية تحتاج " + meters(need, 1) + " · جهّز رولو آخر", color = Amber,
        style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(top = 6.dp).animateContentSize())
}
