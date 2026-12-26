package com.mydtf.client.ui

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.mydtf.client.BuildConfig
import com.mydtf.client.ui.components.GoldButton
import com.mydtf.client.ui.theme.Lux
import com.mydtf.core.Lang

/** Langue choisie par le client, gardée sur l'appareil. Les applications de l'équipe restent en arabe. */
object AppLanguage {
    private fun prefs(c: Context) = c.getSharedPreferences("dg_language", Context.MODE_PRIVATE)
    private val client get() = BuildConfig.APPLICATION_ID.endsWith(".client")
    fun load(c: Context) { Lang.french = client && prefs(c).getString("lang", null) == "fr" }
    fun chosen(c: Context) = !client || prefs(c).contains("lang")
    /** Enregistre le choix puis redessine l'écran entier ; les envois en cours continuent. */
    fun choose(c: Context, french: Boolean) {
        prefs(c).edit().putString("lang", if (french) "fr" else "ar").commit()
        load(c)
        c.activity()?.recreate()
    }
    private tailrec fun Context.activity(): Activity? = when (this) {
        is Activity -> this
        is ContextWrapper -> baseContext.activity()
        else -> null
    }
}

/** Première ouverture : un seul écran, les deux langues. */
@Composable
fun LanguageGate() {
    val c = LocalContext.current
    Box(Modifier.fillMaxSize().background(Lux.nightBrush), contentAlignment = Alignment.Center) {
        Column(
            Modifier.widthIn(max = 420.dp).statusBarsPadding().navigationBarsPadding().verticalScroll(rememberScrollState()).padding(28.dp),
            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            com.mydtf.client.ui.components.BrandLogo(100.dp)
            Text(BuildConfig.APP_NAME, style = MaterialTheme.typography.headlineSmall, color = Lux.Gold)
            Text("اختر اللغة", style = MaterialTheme.typography.titleMedium, color = Lux.Ivory, textAlign = TextAlign.Center)
            Text("Choisissez la langue", style = MaterialTheme.typography.titleMedium, color = Lux.Muted, textAlign = TextAlign.Center)
            Spacer(Modifier.height(4.dp))
            GoldButton("العربية", { AppLanguage.choose(c, false) }, modifier = Modifier.fillMaxWidth())
            GoldButton("Français", { AppLanguage.choose(c, true) }, modifier = Modifier.fillMaxWidth())
        }
    }
}

/** Bascule العربية / Français (connexion et compte). */
@Composable
fun LanguageSwitch(modifier: Modifier = Modifier, enabled: Boolean = true) {
    val c = LocalContext.current
    Row(
        modifier.clip(RoundedCornerShape(18.dp)).background(MaterialTheme.colorScheme.surface)
            .border(1.dp, Lux.Gold.copy(alpha = .18f), RoundedCornerShape(18.dp)).padding(4.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        listOf(false to "العربية", true to "Français").forEach { (french, label) ->
            val on = Lang.french == french
            Box(
                Modifier.weight(1f).heightIn(min = 48.dp).clip(RoundedCornerShape(14.dp))
                    .background(if (on) Lux.Gold.copy(alpha = .2f) else androidx.compose.ui.graphics.Color.Transparent)
                    .selectable(selected = on, enabled = enabled, role = Role.RadioButton) { if (!on) AppLanguage.choose(c, french) },
                contentAlignment = Alignment.Center,
            ) { Text(label, color = if (on) Lux.GoldLight else Lux.Muted, style = MaterialTheme.typography.labelLarge) }
        }
    }
}
