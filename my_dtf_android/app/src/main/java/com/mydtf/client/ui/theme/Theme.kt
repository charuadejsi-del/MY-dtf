package com.mydtf.client.ui.theme

import com.mydtf.core.tr

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mydtf.client.R

// ---------- Palette « Nuit & Or » (identique aux sites) ----------
// Bleu nuit profond, or pour l'action ; le violet reste réservé aux graphiques.
enum class AdminAppearance(val title: String, val subtitle: String) {
    NEXUS("Nexus Titanium", tr("أزرق سماوي · صناعي حديث")),
    GOLD("debieb Green", tr("أخضر · هوية debieb Graphic")),
    AMOLED("AMOLED Black", tr("أسود خالص · تباين مرتفع")),
    DAY("Platinum White", tr("أبيض · للعمل في النهار"))
}
private data class LuxPalette(val accent: Color, val light: Color, val deep: Color, val night: Color,
    val night2: Color, val surface: Color, val surface2: Color, val text: Color, val muted: Color,
    val danger: Color, val success: Color, val onAccent: Color, val top: Color, val outline: Color, val chart: Color)
// Identité debieb Graphic « Vert nuit » : fonds vert très sombre, vert du logo adouci (sans éblouir).
private val classic = LuxPalette(
    Color(0xFF5CC98A), Color(0xFFA8E2BF), Color(0xFF2FA463), Color(0xFF0B120E),
    Color(0xFF0E1612), Color(0xFF121B16), Color(0xFF18241D), Color(0xFFEEF4F0),
    Color(0xFFA6B7AD), Color(0xFFF05A5A), Color(0xFF34D399), Color(0xFF04140B),
    Color(0xFF0F1A14), Color(0xFF2A3D32), Color(0xFF7C6CF0))
private val nexus = LuxPalette(
    Color(0xFF00D4FF), Color(0xFF7DE7FF), Color(0xFF0097C2), Color(0xFF080D14),
    Color(0xFF0C141E), Color(0xFF14202E), Color(0xFF213142), Color(0xFFF1F6FA),
    Color(0xFFA6BACD), Color(0xFFFF7777), Color(0xFF00DFA2), Color(0xFF06212C),
    Color(0xFF101C2A), Color(0xFF304456), Color(0xFF8EA8FF))
private val oled = nexus.copy(night = Color.Black, night2 = Color(0xFF050505), surface = Color(0xFF121212),
    surface2 = Color(0xFF202020), top = Color.Black, outline = Color(0xFF363636))
private val day = LuxPalette(
    Color(0xFF1E7D46), Color(0xFF1B6E3E), Color(0xFF155C33), Color(0xFFF0F4F9),
    Color(0xFFE7EEF7), Color.White, Color(0xFFDCE6F1), Color(0xFF172B41),
    Color(0xFF4B5F75), Color(0xFFB4232A), Color(0xFF007A55), Color.White,
    Color(0xFFF7FAFD), Color(0xFFABBED0), Color(0xFF4F46A5))
// Application des clients, dessin « film et verre liquide » (activée seulement par LiquidActivity).
private val liquidPalette = LuxPalette(
    Color(0xFF7DF09A), Color(0xFFB9F9C8), Color(0xFF18A92C), Color(0xFF04100A),
    Color(0xFF08190F), Color(0xFF0E2A1A), Color(0xFF173D27), Color.White,
    Color(0xFFD2E6D7), Color(0xFFFFB4AC), Color(0xFF8CFFA6), Color(0xFF04140B),
    Color(0xFF082013), Color(0xFF2F5A40), Color(0xFF7C6CF0))
object Lux {
    var liquid = false
    private val selected = mutableStateOf(AdminAppearance.GOLD)
    val appearance get() = selected.value
        val isAdminLight get() = appearance == AdminAppearance.DAY
    fun selectAdminAppearance(mode: AdminAppearance) {
        selected.value = mode
    }
    private val p get() = when (appearance) {
        AdminAppearance.NEXUS -> nexus
        AdminAppearance.GOLD -> if (liquid) liquidPalette else classic
        AdminAppearance.AMOLED -> oled
        AdminAppearance.DAY -> day
    }
    val Gold get() = p.accent
    val GoldLight get() = p.light
    val GoldDeep get() = p.deep
    val Night get() = p.night
    val Night2 get() = p.night2
    val Surface get() = p.surface
    val Surface2 get() = p.surface2
    val Ivory get() = p.text
    val Muted get() = p.muted
    val Danger get() = p.danger
    val Success get() = p.success
    val Chart get() = p.chart
    val OnAccent get() = p.onAccent
    val outline get() = p.outline
    /** Texte posé sur [goldBrush]. */
    val OnBrush get() = if (liquid) Color.White else OnAccent
    val goldBrush get() = if (liquid) Brush.verticalGradient(listOf(Color(0xFF2FA33B), Color(0xFF0B7F17), Color(0xFF08690F))) else if (p == classic) Brush.linearGradient(listOf(Color(0xFF7ED9A5), Color(0xFF2FA463), Color(0xFF27904F)))
        else Brush.linearGradient(if (isAdminLight) listOf(Gold, GoldDeep) else listOf(GoldLight, Gold, GoldDeep))
    val nightBrush get() = Brush.verticalGradient(listOf(p.top, Night2, Night))
}
private fun adminScheme() = if (Lux.isAdminLight) lightColorScheme(
    primary = Lux.Gold, onPrimary = Lux.OnAccent, primaryContainer = Lux.Surface2, onPrimaryContainer = Lux.Ivory,
    secondary = Lux.GoldLight, onSecondary = Color.White, background = Lux.Night, onBackground = Lux.Ivory,
    surface = Lux.Surface, onSurface = Lux.Ivory, surfaceVariant = Lux.Surface2, onSurfaceVariant = Lux.Muted,
    surfaceContainer = Lux.Surface, surfaceContainerHigh = Lux.Surface2, surfaceContainerHighest = Lux.Surface2,
    surfaceContainerLow = Lux.Night2, outline = Lux.outline, outlineVariant = Lux.Surface2, error = Lux.Danger
) else darkColorScheme(
    primary = Lux.Gold, onPrimary = Lux.OnAccent, primaryContainer = Lux.Surface2, onPrimaryContainer = Lux.GoldLight,
    secondary = Lux.GoldLight, onSecondary = Lux.OnAccent, background = Lux.Night, onBackground = Lux.Ivory,
    surface = Lux.Surface, onSurface = Lux.Ivory, surfaceVariant = Lux.Surface2, onSurfaceVariant = Lux.Muted,
    surfaceContainer = Lux.Surface, surfaceContainerHigh = Lux.Surface2, surfaceContainerHighest = Lux.Surface2,
    surfaceContainerLow = Lux.Night2, outline = Lux.outline, outlineVariant = Lux.Surface2, error = Lux.Danger
)
private val DarkLux = darkColorScheme(
    primary = classic.accent, onPrimary = classic.onAccent, primaryContainer = Color(0xFF12301F),
    onPrimaryContainer = classic.light, secondary = classic.light, onSecondary = classic.onAccent,
    background = classic.night, onBackground = classic.text, surface = classic.surface, onSurface = classic.text,
    surfaceVariant = classic.surface2, onSurfaceVariant = classic.muted, surfaceContainer = classic.surface,
    surfaceContainerHigh = classic.surface2, surfaceContainerHighest = Color(0xFF1F2D25),
    surfaceContainerLow = classic.night2, outline = classic.outline, outlineVariant = Color(0xFF1F2E25), error = classic.danger
)

private val LightLux = lightColorScheme(
    primary = Color(0xFF1E7D46),
    onPrimary = Color.White,
    primaryContainer = Color(0xFFCDEFD9),
    onPrimaryContainer = Color(0xFF05301A),
    secondary = Color(0xFF2C8C55),
    background = Color(0xFFF5F9F6),
    onBackground = Color(0xFF1A1A1A),
    surface = Color.White,
    onSurface = Color(0xFF1A1A1A),
    surfaceVariant = Color(0xFFE6F0EA),
    onSurfaceVariant = Color(0xFF56665C),
    outline = Color(0xFFC5D6CB),
    error = Color(0xFFC0392B),
)

val Tajawal = FontFamily(
    Font(R.font.tajawal_regular, FontWeight.Normal),
    Font(R.font.tajawal_medium, FontWeight.Medium),
    Font(R.font.tajawal_bold, FontWeight.Bold),
    Font(R.font.tajawal_extrabold, FontWeight.ExtraBold),
)

private fun t(size: Int, w: FontWeight = FontWeight.Normal, lh: Int = (size * 1.45).toInt()) =
    TextStyle(fontFamily = Tajawal, fontWeight = w, fontSize = size.sp, lineHeight = lh.sp)

private val LuxTypography = Typography(
    displaySmall = t(34, FontWeight.ExtraBold),
    headlineMedium = t(28, FontWeight.ExtraBold),
    headlineSmall = t(24, FontWeight.Bold),
    titleLarge = t(21, FontWeight.Bold),
    titleMedium = t(17, FontWeight.Bold),
    titleSmall = t(15, FontWeight.Medium),
    bodyLarge = t(16),
    bodyMedium = t(15),
    bodySmall = t(14),
    labelLarge = t(15, FontWeight.Bold),
    labelMedium = t(14, FontWeight.Medium),
    labelSmall = t(13, FontWeight.Medium),
)

private val LuxShapes = Shapes(
    small = RoundedCornerShape(12.dp),
    medium = RoundedCornerShape(18.dp),
    large = RoundedCornerShape(26.dp),
    extraLarge = RoundedCornerShape(32.dp),
)

val LocalIsDark = staticCompositionLocalOf { true }

@Composable
fun MyDtfTheme(dark: Boolean = true, content: @Composable () -> Unit) {
    // Le thème « Nuit & Or » est la signature de l'app : sombre par défaut.
    val actualDark = !Lux.isAdminLight
    CompositionLocalProvider(
        LocalLayoutDirection provides if (com.mydtf.core.Lang.french) LayoutDirection.Ltr else LayoutDirection.Rtl,
        LocalIsDark provides actualDark,
    ) {
        val scheme = adminScheme()
        MaterialTheme(colorScheme = scheme, typography = LuxTypography, shapes = LuxShapes) {
            // Couleur de texte par défaut claire partout (sinon noir sur fond nuit hors d'une Surface).
            CompositionLocalProvider(androidx.compose.material3.LocalContentColor provides scheme.onBackground, content = content)
        }
    }
}
