package com.mydtf.client.ui.auth

import com.mydtf.core.tr

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.mydtf.client.data.Repo
import com.mydtf.client.data.friendlyError
import com.mydtf.client.ui.components.GoldButton
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.components.LuxField
import com.mydtf.client.ui.theme.Lux
import kotlinx.coroutines.launch

/** Après un mot de passe temporaire donné par la ورشة : le client choisit le sien. */
@Composable
fun SetPasswordScreen(onDone: () -> Unit) {
    val scope = rememberCoroutineScope()
    var p1 by remember { mutableStateOf("") }
    var p2 by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    Column(Modifier.fillMaxSize().background(Lux.nightBrush).statusBarsPadding().imePadding().padding(22.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
        com.mydtf.client.ui.components.BrandLogo(84.dp)
        Spacer(Modifier.height(14.dp))
        Text(tr("اختر كلمة سر جديدة"), style = MaterialTheme.typography.headlineSmall, color = Lux.Gold)
        Text(tr("دخلت بكلمة سر مؤقتة من الورشة — اختر الآن كلمة سر خاصة بك"), color = Lux.Muted, textAlign = TextAlign.Center, style = MaterialTheme.typography.bodyMedium)
        Spacer(Modifier.height(18.dp))
        LuxCard(Modifier.fillMaxWidth()) {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                LuxField(p1, { p1 = it }, tr("كلمة السر الجديدة"), leading = Icons.Rounded.Lock, keyboard = KeyboardType.Password, visual = PasswordVisualTransformation())
                LuxField(p2, { p2 = it }, tr("أعد كتابتها"), leading = Icons.Rounded.Lock, keyboard = KeyboardType.Password, visual = PasswordVisualTransformation())
                error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                GoldButton(tr("حفظ والمتابعة"), onClick = {
                    error = when {
                        p1.length < 6 -> tr("كلمة السر 6 أحرف على الأقل")
                        Regex("^DG-\\d{6}$", RegexOption.IGNORE_CASE).matches(p1) -> tr("اختر كلمة سر جديدة غير المؤقتة")
                        p1 != p2 -> tr("كلمتا السر غير متطابقتين")
                        else -> null
                    }
                    if (error == null) { busy = true; scope.launch { try { Repo.changePassword(p1); onDone() } catch (e: Exception) { error = friendlyError(e) }; busy = false } }
                }, loading = busy, modifier = Modifier.fillMaxWidth())
            }
        }
    }
}
