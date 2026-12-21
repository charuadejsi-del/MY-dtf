package com.mydtf.pro

import com.mydtf.client.ui.components.LiquidAlertDialog
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.hardware.biometrics.BiometricManager
import android.hardware.biometrics.BiometricPrompt
import android.net.Uri
import android.os.Build
import android.os.CancellationSignal
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mydtf.client.ui.components.GhostButton
import com.mydtf.client.ui.theme.Lux
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Vérifie le propriétaire du téléphone (empreinte, visage ou code du téléphone).
 * Sans verrou configuré sur le téléphone, on demande une simple confirmation.
 */
fun verifyOwner(ctx: Context, title: String, onOk: () -> Unit, onNoLock: () -> Unit, onFail: (String) -> Unit) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) { onNoLock(); return }
    val cb = object : BiometricPrompt.AuthenticationCallback() {
        override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult?) = onOk()
        override fun onAuthenticationError(code: Int, msg: CharSequence?) {
            if (code in setOf(1, 11, 12, 14)) onNoLock() else if (code != 10 && code != 5) onFail(msg?.toString() ?: "لم يتم التحقق")
        }
    }
    val b = BiometricPrompt.Builder(ctx).setTitle(title).setSubtitle("ضع بصمتك للمتابعة")
    when {
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.R -> b.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_WEAK or BiometricManager.Authenticators.DEVICE_CREDENTIAL)
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q -> @Suppress("DEPRECATION") b.setDeviceCredentialAllowed(true)
        else -> b.setNegativeButton("إلغاء", ctx.mainExecutor) { _, _ -> }
    }
    runCatching { b.build().authenticate(CancellationSignal(), ctx.mainExecutor, cb) }.onFailure { onNoLock() }
}

private fun waNumber(phone: String): String { val d = phone.filter { it.isDigit() }; return if (d.startsWith("0")) "213" + d.drop(1) else d }

/** « كلمة سر جديدة » pour un client : empreinte → mot de passe temporaire affiché une fois → WhatsApp. */
@Composable
fun ClientPasswordButton(clientId: String, clientName: String?, clientPhone: String?) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var confirmNoLock by remember { mutableStateOf(false) }
    var result by remember { mutableStateOf<Pair<String, String>?>(null) } // (mot de passe, téléphone)
    var err by remember { mutableStateOf<String?>(null) }
    var left by remember { mutableIntStateOf(0) }
    fun generate() {
        busy = true; err = null
        scope.launch {
            try { val r = Admin.clientTempPassword(clientId); result = r.first to (r.second.ifBlank { clientPhone ?: "" }); left = 120 }
            catch (e: Exception) { err = e.message ?: "خطأ" }
            busy = false
        }
    }
    GhostButton(if (busy) "جارٍ…" else "كلمة سر جديدة", {
        verifyOwner(ctx, "كلمة سر مؤقتة لـ ${clientName ?: "الزبون"}", onOk = { generate() }, onNoLock = { confirmNoLock = true }, onFail = { err = it })
    }, Modifier.fillMaxWidth().padding(top = 6.dp), Icons.Rounded.Lock, enabled = !busy)
    err?.let { Text(it, color = Lux.Danger, style = MaterialTheme.typography.bodySmall) }
    if (confirmNoLock) LiquidAlertDialog(onDismissRequest = { confirmNoLock = false },
        title = { Text("لا توجد بصمة على هذا الهاتف") },
        text = { Text("أنشئ كلمة سر مؤقتة لـ ${clientName ?: "الزبون"}؟ (أنصح بتفعيل قفل الهاتف أو البصمة)") },
        confirmButton = { TextButton(onClick = { confirmNoLock = false; generate() }) { Text("متابعة", color = Lux.GoldLight) } },
        dismissButton = { TextButton(onClick = { confirmNoLock = false }) { Text("إلغاء") } })
    result?.let { (pw, phone) ->
        LaunchedEffect(pw) { while (left > 0) { delay(1000); left-- }; result = null }
        val msg = "السلام عليكم ${clientName ?: ""}، كلمة السر المؤقتة لحسابك في debieb Graphic هي: $pw\nادخل بها ثم اختر كلمة سر جديدة. صالحة 24 ساعة."
        LiquidAlertDialog(onDismissRequest = { result = null },
            title = { Text("كلمة السر المؤقتة") },
            text = { Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(pw, fontSize = 30.sp, fontWeight = FontWeight.ExtraBold, fontFamily = FontFamily.Monospace, color = Lux.GoldLight)
                Text("تختفي بعد $left ث · عند أول دخول يختار الزبون كلمة سر جديدة", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                TextButton(onClick = { (ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("pw", pw)) }) { Text("نسخ") }
            } },
            confirmButton = { if (phone.isNotBlank()) TextButton(onClick = { runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/" + waNumber(phone) + "?text=" + Uri.encode(msg)))) } }) { Text("إرسال واتساب", color = Lux.Success) } },
            dismissButton = { TextButton(onClick = { result = null }) { Text("إغلاق") } })
    }
}
