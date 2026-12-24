package com.mydtf.client.ui.order

import com.mydtf.core.tr

import com.mydtf.client.ui.components.LiquidAlertDialog
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.QrCodeScanner
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mydtf.client.data.BoxInfo
import com.mydtf.client.data.Repo
import com.mydtf.client.ui.components.GhostButton
import com.mydtf.client.ui.components.GoldButton
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.components.LuxField
import com.mydtf.client.ui.theme.Lux
import com.mydtf.core.formatDa
import kotlinx.coroutines.launch

/** Boîte de retrait : le client scanne le QR collé sur sa commande, voit le montant, puis confirme le retrait. */
@Composable
fun BoxScreen(onBack: () -> Unit, onDone: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var typed by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    var info by remember { mutableStateOf<BoxInfo?>(null) }
    var err by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var done by remember { mutableStateOf<String?>(null) }
    var ask by remember { mutableStateOf<Boolean?>(null) }   // null = pas de confirmation, false = payé, true = dette

    fun clean(t: String) = Regex("""\d{10}""").find(t.map { if (it in '٠'..'٩') ('0' + (it - '٠')) else it }.joinToString(""))?.value
    fun lookup(raw: String) {
        val c = clean(raw); if (c == null) { err = tr("كود غير صحيح"); return }
        busy = true; err = null; info = null; done = null
        scope.launch {
            runCatching { Repo.boxLookup(c) }.onSuccess { info = it; code = c }.onFailure { err = com.mydtf.client.data.friendlyError(it) }
            busy = false
        }
    }
    fun scan() {
        runCatching {
            com.google.mlkit.vision.codescanner.GmsBarcodeScanning.getClient(context).startScan()
                .addOnSuccessListener { b -> b.rawValue?.let { lookup(it) } }
                .addOnFailureListener { err = tr("تعذّر فتح الماسح — اكتب الرقم الموجود تحت الكود") }
        }.onFailure { err = tr("تعذّر فتح الماسح — اكتب الرقم الموجود تحت الكود") }
    }
    fun claim(credit: Boolean) {
        busy = true; err = null
        scope.launch {
            runCatching { Repo.boxClaim(code, credit) }
                .onSuccess { r -> done = if (r.state == "credit") tr("سُجّل {0} دَيناً على حسابك.", formatDa(r.amount)) else if (r.amount > 0) tr("سُجّل دفع {0}. شكراً لك!", formatDa(r.amount)) else tr("شكراً لك!"); info = null; onDone() }
                .onFailure { err = com.mydtf.client.data.friendlyError(it) }
            busy = false
        }
    }
    LaunchedEffect(Unit) { scan() }

    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        Row(Modifier.fillMaxWidth().background(Lux.nightBrush).statusBarsPadding().padding(6.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, tr("رجوع"), tint = Lux.Ivory) }
            Text(tr("استلام من الصندوق"), style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
        }
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).imePadding().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            val d = done
            val i = info
            if (d != null) {
                LuxCard(Modifier.fillMaxWidth(), highlight = true) {
                    Text(tr("✅ تم تسجيل استلام طلبيتك"), style = MaterialTheme.typography.titleMedium)
                    Spacer(Modifier.height(6.dp)); Text(d, color = Lux.Muted)
                    Spacer(Modifier.height(12.dp)); GhostButton(tr("استلام طلبية أخرى"), { done = null; typed = ""; scan() }, Modifier.fillMaxWidth())
                }
            } else if (i != null) {
                LuxCard(Modifier.fillMaxWidth(), highlight = true) {
                    Text("MD${i.codes}", style = MaterialTheme.typography.titleLarge)
                    Text(tr("{0} م · {1} ملف", "%.2f".format(i.meters), i.files), color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                    Spacer(Modifier.height(12.dp))
                    when {
                        i.canClaim -> {
                            Text(tr("المبلغ الذي تضعه في الصندوق"), color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                            Text(formatDa(i.due), color = Lux.Gold, fontSize = 32.sp, fontWeight = FontWeight.ExtraBold)
                            if (i.paid > 0) Text(tr("مبلغ الطلبية {0} — دفعت من قبل {1}", formatDa(i.total), formatDa(i.paid)), color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                            Spacer(Modifier.height(14.dp))
                            GoldButton(if (i.due > 0) tr("وضعت {0} — استلمت الطلبية", formatDa(i.due)) else tr("استلمت الطلبية"),
                                { if (i.due > 0) ask = false else claim(false) }, Modifier.fillMaxWidth(), loading = busy)
                            if (i.creditAllowed && i.due > 0) { Spacer(Modifier.height(8.dp)); GhostButton(tr("استلمت — سجّلها دَيناً"), { ask = true }, Modifier.fillMaxWidth(), enabled = !busy) }
                            Spacer(Modifier.height(8.dp))
                            Text(tr("ضع المبلغ في الصندوق قبل الضغط. تتحقق الورشة من الصندوق كل صباح."), color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                        }
                        i.status == "delivered" -> Text(tr("استُلمت هذه الطلبية من قبل."), color = Lux.GoldLight)
                        i.deliveryMode != "pickup" -> Text(tr("هذه الطلبية تُرسل بالتوصيل، وليست في الصندوق."), color = Lux.GoldLight)
                        else -> Text(tr("الطلبية ليست جاهزة للاستلام بعد."), color = Lux.GoldLight)
                    }
                    Spacer(Modifier.height(10.dp)); GhostButton(tr("مسح كود آخر"), { info = null; scan() }, Modifier.fillMaxWidth())
                }
            } else {
                LuxCard(Modifier.fillMaxWidth()) {
                    Text(tr("امسح كود QR الملصق على طلبيتك لمعرفة المبلغ واستلامها."), color = Lux.Muted)
                    Spacer(Modifier.height(12.dp))
                    GoldButton(tr("مسح الكود"), { scan() }, Modifier.fillMaxWidth(), icon = Icons.Rounded.QrCodeScanner, loading = busy)
                    Spacer(Modifier.height(12.dp))
                    LuxField(typed, { typed = it }, tr("أو اكتب الرقم تحت الكود (10 أرقام)"), keyboard = KeyboardType.Number, modifier = Modifier.fillMaxWidth())
                    Spacer(Modifier.height(8.dp))
                    GhostButton(tr("متابعة"), { lookup(typed) }, Modifier.fillMaxWidth(), enabled = !busy && typed.filter { it.isDigit() }.length == 10)
                }
            }
            err?.let { Text(it, color = Lux.Danger) }
        }
    }
    val credit = ask
    val i = info
    if (credit != null && i != null) {
        LiquidAlertDialog(onDismissRequest = { ask = null },
            title = { Text(if (credit) tr("تسجيل دَين") else tr("تأكيد الدفع")) },
            text = { Text(if (credit) tr("استلام الطلبية MD{0} وتسجيل {1} دَيناً عليك؟", i.codes, formatDa(i.due)) else tr("هل وضعت {0} في الصندوق وأخذت طلبيتك MD{1}؟", formatDa(i.due), i.codes)) },
            confirmButton = { TextButton(onClick = { ask = null; claim(credit) }) { Text(tr("نعم"), color = Lux.Gold) } },
            dismissButton = { TextButton(onClick = { ask = null }) { Text(tr("لا")) } })
    }
}
