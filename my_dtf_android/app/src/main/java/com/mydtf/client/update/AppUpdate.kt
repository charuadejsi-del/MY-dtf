package com.mydtf.client.update

import com.mydtf.core.tr

import com.mydtf.client.ui.components.LiquidIsland
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.compose.runtime.DisposableEffect
import com.mydtf.client.BuildConfig
import com.mydtf.client.ui.theme.Lux
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/**
 * Mise à jour en un clic, sans désinstaller.
 * Le CI publie android-version.json dans la Release fixe « my-dtf-android-latest ».
 * L'application compare son versionCode, télécharge l'APK de SA variante,
 * puis ouvre l'écran système « Mettre à jour ? » (Android exige cette confirmation hors Play Store).
 * La mise à jour passe par-dessus l'ancienne version tant que la clé de signature est la même.
 */
object AppUpdate {
    private const val REPO = "https://github.com/charuadejsi-del/MY-dtf/releases/download"
    private const val MANIFEST = "$REPO/my-dtf-android-latest/android-version.json"
    // Au retour dans l'application : nouvelle vérification au plus toutes les 2 minutes.
    private const val CHECK_EVERY_MS = 2L * 60 * 1000

    sealed interface State {
        data object Idle : State
        data class Available(val version: String, val code: Int, val url: String) : State
        data class Downloading(val version: String, val progress: Float) : State
        data class Ready(val version: String, val file: File) : State
        data class Failed(val message: String, val retry: Available?) : State
    }

    var state by mutableStateOf<State>(State.Idle)
        private set
    private var lastCheck = 0L
    private var dismissedCode = 0

    /** Nom du fichier APK publié pour la variante en cours. */
    fun apkName(flavor: String = BuildConfig.FLAVOR): String = when (flavor) {
        "pro" -> "My-DTF-Pro.apk"
        "admin" -> "My-DTF-Admin.apk"
        "livreur" -> "My-DTF-Livreur.apk"
        "discipline" -> "debieb-Discipline.apk"
        else -> "My-DTF.apk"
    }

    /** Pur, testable : la version distante est-elle plus récente et valide ? */
    fun parse(json: String, currentCode: Int, flavor: String = BuildConfig.FLAVOR): State.Available? {
        val o = JSONObject(json)
        val code = o.optInt("versionCode", 0)
        val version = o.optString("version", "")
        if (code <= currentCode || version.isBlank() || !Regex("^[0-9.]{3,20}$").matches(version)) return null
        val name = apkName(flavor)
        val custom = o.optJSONObject("apks")?.optString(name).orEmpty()
        val url = if (custom.startsWith("$REPO/")) custom else "$REPO/my-dtf-android-v1.0.$code/$name"
        return State.Available(version, code, url)
    }

    suspend fun check(force: Boolean = false) {
        val now = SystemClock.elapsedRealtime()
        if (!force && lastCheck != 0L && now - lastCheck < CHECK_EVERY_MS) return
        if (state is State.Downloading || state is State.Ready) return
        lastCheck = now
        val json = withContext(Dispatchers.IO) {
            runCatching {
                val c = (URL(MANIFEST).openConnection() as HttpURLConnection).apply {
                    connectTimeout = 10_000; readTimeout = 10_000; instanceFollowRedirects = true
                    useCaches = false
                    setRequestProperty("Cache-Control", "no-cache, no-store, max-age=0")
                }
                try { if (c.responseCode == 200) c.inputStream.bufferedReader().use { it.readText() } else null } finally { c.disconnect() }
            }.getOrNull()
        } ?: return // A network failure must not hide a previously detected update.
        val found = runCatching { parse(json, BuildConfig.VERSION_CODE) }.getOrElse { return }
        if (state is State.Downloading || state is State.Ready) return
        val previous = state as? State.Available
        if (found != null && found.code != dismissedCode && (previous == null || found.code >= previous.code)) {
            state = found
        }
    }

    fun dismiss() { (state as? State.Available)?.let { dismissedCode = it.code }; state = State.Idle }

    suspend fun download(ctx: Context, a: State.Available) {
        state = State.Downloading(a.version, 0f)
        val dir = File(ctx.cacheDir, "updates").apply { mkdirs() }
        dir.listFiles()?.forEach { it.delete() }
        val out = File(dir, "update-${a.code}.apk")
        val ok = withContext(Dispatchers.IO) {
            runCatching {
                val c = (URL(a.url).openConnection() as HttpURLConnection).apply {
                    connectTimeout = 15_000; readTimeout = 30_000; instanceFollowRedirects = true
                }
                try {
                    if (c.responseCode != 200) error("HTTP ${c.responseCode}")
                    val total = c.contentLengthLong
                    var done = 0L; var lastEmit = 0L
                    c.inputStream.use { input -> out.outputStream().use { o ->
                        val buf = ByteArray(64 * 1024)
                        while (true) {
                            val n = input.read(buf); if (n < 0) break
                            o.write(buf, 0, n); done += n
                            val t = System.currentTimeMillis()
                            if (total > 0 && t - lastEmit > 150) { lastEmit = t; val p = (done.toFloat() / total).coerceIn(0f, 1f); withContext(Dispatchers.Main) { state = State.Downloading(a.version, p) } }
                        }
                    } }
                    if (total > 0 && done != total) error(tr("تنزيل غير مكتمل"))
                    if (done < 1_000_000) error(tr("ملف غير صالح"))
                } finally { c.disconnect() }
            }
        }
        state = if (ok.isSuccess) State.Ready(a.version, out)
        else { out.delete(); State.Failed(tr("تعذّر تنزيل التحديث. تحقق من الإنترنت ثم أعد المحاولة."), a) }
        (state as? State.Ready)?.let { install(ctx, it) }
    }

    /** Ouvre l'écran système d'installation ; demande d'abord l'autorisation si besoin. */
    fun install(ctx: Context, r: State.Ready) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !ctx.packageManager.canRequestPackageInstalls()) {
            runCatching {
                ctx.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${ctx.packageName}")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
            return
        }
        val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.files", r.file)
        val i = Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        runCatching { ctx.startActivity(i) }.onFailure { state = State.Failed(tr("تعذّر فتح شاشة التثبيت."), null) }
    }
}

/** Enveloppe chaque écran racine : vérifie au démarrage, au retour dans l'app (≥ 2 min) et toutes les 15 min. */
@Composable
fun UpdateHost(content: @Composable BoxScope.() -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    val owner = LocalLifecycleOwner.current
    LaunchedEffect(Unit) { while (!BuildConfig.TRIAL) { AppUpdate.check(); delay(15 * 60 * 1000L) } }
    DisposableEffect(owner) {
        val obs = LifecycleEventObserver { _, e -> if (e == Lifecycle.Event.ON_RESUME && !BuildConfig.TRIAL) scope.launch { AppUpdate.check() } }
        owner.lifecycle.addObserver(obs); onDispose { owner.lifecycle.removeObserver(obs) }
    }
    Box(Modifier.fillMaxSize()) {
        content()
        LiquidIsland()
        val s = AppUpdate.state
        AnimatedVisibility(
            visible = s !is AppUpdate.State.Idle,
            enter = slideInVertically { -it } + fadeIn(),
            exit = slideOutVertically { -it } + fadeOut(),
            modifier = Modifier.align(Alignment.TopCenter).statusBarsPadding().padding(horizontal = 12.dp, vertical = 6.dp)
        ) {
            Column(
                Modifier.widthIn(max = 520.dp).fillMaxWidth().shadow(12.dp, RoundedCornerShape(18.dp)).clip(RoundedCornerShape(18.dp))
                    .background(Lux.Surface2).border(1.dp, Lux.Gold.copy(alpha = .55f), RoundedCornerShape(18.dp)).padding(horizontal = 14.dp, vertical = 10.dp)
            ) {
                when (s) {
                    is AppUpdate.State.Available -> Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Column(Modifier.weight(1f)) {
                            Text(tr("تحديث جديد متوفر"), color = Lux.Ivory, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                            Text(tr("النسخة {0} — بدون حذف التطبيق", s.version), color = Lux.Muted, fontSize = 12.sp)
                        }
                        Text(tr("لاحقاً"), color = Lux.Muted, fontSize = 13.sp, modifier = Modifier.clip(RoundedCornerShape(10.dp)).clickable { AppUpdate.dismiss() }.padding(horizontal = 10.dp, vertical = 12.dp))
                        Box(Modifier.clip(RoundedCornerShape(12.dp)).background(Lux.goldBrush).clickable { scope.launch { AppUpdate.download(ctx, s) } }.padding(horizontal = 16.dp, vertical = 12.dp)) {
                            Text(tr("تحديث الآن"), color = Lux.OnAccent, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        }
                    }
                    is AppUpdate.State.Downloading -> Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(tr("جارٍ تنزيل النسخة {0}… {1}%", s.version, (s.progress * 100).toInt()), color = Lux.Ivory, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                        LinearProgressIndicator(progress = { s.progress }, modifier = Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(3.dp)), color = Lux.Gold, trackColor = Lux.Night2)
                    }
                    is AppUpdate.State.Ready -> Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Column(Modifier.weight(1f)) {
                            Text(tr("التحديث جاهز"), color = Lux.Ivory, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                            Text(tr("اضغط «تحديث» في نافذة Android. إن طُلب منك، اسمح بالتثبيت من هذا التطبيق ثم ارجع."), color = Lux.Muted, fontSize = 12.sp)
                        }
                        Box(Modifier.clip(RoundedCornerShape(12.dp)).background(Lux.goldBrush).clickable { AppUpdate.install(ctx, s) }.padding(horizontal = 16.dp, vertical = 12.dp)) {
                            Text(tr("تثبيت"), color = Lux.OnAccent, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        }
                    }
                    is AppUpdate.State.Failed -> Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text(s.message, color = Lux.Danger, fontSize = 13.sp, modifier = Modifier.weight(1f))
                        val retry = s.retry
                        if (retry != null) Box(Modifier.clip(RoundedCornerShape(12.dp)).background(Lux.goldBrush).clickable { scope.launch { AppUpdate.download(ctx, retry) } }.padding(horizontal = 14.dp, vertical = 12.dp)) {
                            Text(tr("إعادة"), color = Lux.OnAccent, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        }
                        Text(tr("إغلاق"), color = Lux.Muted, fontSize = 13.sp, modifier = Modifier.clip(RoundedCornerShape(10.dp)).clickable { AppUpdate.dismiss() }.padding(horizontal = 10.dp, vertical = 12.dp))
                    }
                    AppUpdate.State.Idle -> Spacer(Modifier.width(0.dp))
                }
            }
        }
    }
}
