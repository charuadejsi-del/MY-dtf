package com.mydtf.pro

import com.mydtf.client.ui.components.LiquidAlertDialog
import android.content.Context
import android.graphics.Bitmap
import android.print.PrintAttributes
import android.print.PrintManager
import android.util.Base64
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Payments
import androidx.compose.material.icons.rounded.Print
import androidx.compose.material.icons.rounded.QrCodeScanner
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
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
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.common.BitMatrix
import com.google.zxing.oned.Code128Writer
import com.google.zxing.qrcode.QRCodeWriter
import com.mydtf.client.ui.components.GhostButton
import com.mydtf.client.ui.components.numericText
import com.mydtf.client.ui.components.GoldButton
import com.mydtf.client.ui.components.KeyValue
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.components.LuxField
import com.mydtf.client.ui.components.SectionTitle
import com.mydtf.client.ui.components.StatusChip
import com.mydtf.client.data.friendlyError
import com.mydtf.client.ui.theme.Lux
import com.mydtf.core.formatDa
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import java.io.ByteArrayOutputStream

private val METHODS = listOf("cash" to "نقداً", "transfer" to "تحويل", "other" to "أخرى")
private fun methodLabel(m: String) = METHODS.firstOrNull { it.first == m }?.second ?: m
private fun showCode(c: String?) = (c ?: "").replace(Regex("^(\\d{5})(\\d+)$"), "$1 $2")

/** Chiffres seulement : AZERTY sans Maj, chiffres arabes ou persans. */
fun normCounterCode(s: String): String {
    val az = mapOf('&' to '1', 'é' to '2', '"' to '3', '\'' to '4', '(' to '5', '-' to '6', 'è' to '7', '_' to '8', 'ç' to '9', 'à' to '0')
    return buildString {
        s.forEach { ch ->
            when {
                az.containsKey(ch) -> append(az[ch])
                ch in '٠'..'٩' -> append('0' + (ch - '٠'))
                ch in '۰'..'۹' -> append('0' + (ch - '۰'))
                ch.isDigit() && ch in '0'..'9' -> append(ch)
            }
        }
    }
}

/** Écran comptoir : scanner le code du client, encaisser (une ou plusieurs fois) et remettre la commande. */
@Composable
fun CounterScreen(vm: ProViewModel) {
    var treasury by remember { mutableStateOf(false) }
    if(treasury){NexusTreasuryAdmin(vm,counterOnly=true,onBack={treasury=false});return}
    var manual by remember { mutableStateOf(false) }
    if(manual){ ManualOrderScreen { manual=false }; return }
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var code by remember { mutableStateOf("") }
    var groupScan by remember{mutableStateOf<Pair<String,Int>?>(null)}
    var card by remember { mutableStateOf<CounterCard?>(null) }
    var list by remember { mutableStateOf<List<CounterCard>>(emptyList()) }
    var today by remember { mutableStateOf<CounterToday?>(null) }
    var shop by remember { mutableStateOf(CounterShop()) }
    var amount by remember { mutableStateOf("") }
    var method by remember { mutableStateOf("cash") }
    var note by remember { mutableStateOf("") }
    var msg by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var askDebt by remember { mutableStateOf(false) }
    var optionalPrint by remember { mutableStateOf<(() -> Unit)?>(null) }
    var reload by remember { mutableStateOf(0) }
    val prefs = remember { context.getSharedPreferences("counter_print", Context.MODE_PRIVATE) }
    var format by remember { mutableStateOf("t100") }
    val admin = vm.role == "admin"

    fun show(c: CounterCard) { card = c; amount = if (c.remaining > 0) fmt(c.remaining) else ""; method = "cash"; note = "" }
    fun run(block: suspend () -> Unit) {
        if(busy)return
        busy=true;msg=null
        scope.launch { try { block() } catch(e:CancellationException){throw e} catch(e:Exception){msg=friendlyError(e)} finally{busy=false} }
    }
    LaunchedEffect(reload,OperationalReads.tick("counter"),if(OperationalReads.healthy)0 else vm.tick) {
        runCatching { list = Pro.counterOrders(); today = Pro.counterToday(); card?.let { c -> list.firstOrNull { it.id == c.id }?.let { card = it } } }
            .onFailure { if (it is CancellationException) throw it; msg = friendlyError(it) }
    }
    LaunchedEffect(Unit) { runCatching { shop = Pro.counterShop() } }
    fun lookup(raw: String) {
        val groupCode=numericText(raw).trim().uppercase();if(groupCode.startsWith("DGBOX:")||Regex("^[RG]:?[0-9]+$").matches(groupCode)){msg="هذا رمز صندوق — امسح رمز الطلبية";code="";return};if(Regex("^MG[0-9]{1,18}$").matches(groupCode)){groupScan=groupCode to ((groupScan?.second?:0)+1);code="";card=null;return}
        val c = normCounterCode(raw); code = ""
        if (c.isEmpty()) return
        run {
            val found = Pro.counterLookup(c); show(found)
            // Un seul bon pour un sac : on prévient que d'autres commandes du même client sont dans le sac.
            val bag = try { (Pro.rpcJson("dtf_counter_bag", kotlinx.serialization.json.buildJsonObject { put("p_order", kotlinx.serialization.json.JsonPrimitive(found.id)) }) as? kotlinx.serialization.json.JsonArray)?.mapNotNull { (it as? kotlinx.serialization.json.JsonPrimitive)?.content }.orEmpty() } catch (e: CancellationException) { throw e } catch (e: Exception) { emptyList() }
            if (bag.size > 1) msg = "وصل واحد لكيس فيه ${bag.size} طلبيات: " + list.filter { it.id in bag }.joinToString(" + ") { "MD${it.code}" } + ". سلّمها واحدة بعد الأخرى."
        }
    }
    fun scan() {
        runCatching {
            com.google.mlkit.vision.codescanner.GmsBarcodeScanning.getClient(context).startScan()
                .addOnSuccessListener { b -> b.rawValue?.let { lookup(it) } }
                .addOnFailureListener { msg = "تعذّر فتح الماسح — اكتب الرمز يدوياً" }
        }.onFailure { msg = "تعذّر فتح الماسح — اكتب الرمز يدوياً" }
    }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).imePadding().padding(16.dp, 4.dp, 16.dp, 30.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        BinGreenQueue(if(OperationalReads.healthy)reload else vm.tick+reload,onChange={reload++})
        NexusGroupCounter(vm.tick+reload,scan=groupScan,onSelect={o->lookup(o)},onChange={reload++})
        GhostButton("الصندوق والمصاريف",{treasury=true},Modifier.fillMaxWidth())
        GoldButton("إدخال طلبية يدوية",{manual=true},Modifier.fillMaxWidth())
        LuxCard(Modifier.fillMaxWidth(), highlight = true) {
            Text("رمز الزبون", style = MaterialTheme.typography.titleMedium)
            Spacer(Modifier.height(8.dp))
            LuxField(code, { code = it }, "امسح أو اكتب الرمز", keyboard = KeyboardType.Text, modifier = Modifier.fillMaxWidth())
            Spacer(Modifier.height(10.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                GoldButton("مسح بالكاميرا", ::scan, Modifier.weight(1f), icon = Icons.Rounded.QrCodeScanner)
                GhostButton("بحث", { lookup(code) }, Modifier.weight(1f), Icons.Rounded.Search, enabled = !busy && code.isNotBlank())
            }
        }
        msg?.let { Text(it, color = if (it.startsWith("✓")) Lux.Success else Lux.Danger, style = MaterialTheme.typography.bodySmall) }

        card?.let { c ->
            LuxCard(Modifier.fillMaxWidth()) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("طلبية #${c.code}", style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
                    StatusChip(c.status)
                }
                BinLocation(c.bins,true)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(listOfNotNull(c.clientName, c.clientPhone).joinToString(" · "), color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                    CallChip(c.clientPhone)
                }
                Spacer(Modifier.height(8.dp))
                KeyValue("المبلغ", formatDa(c.total), strong = true)
                KeyValue("مدفوع", formatDa(c.paid), valueColor = Lux.Success)
                KeyValue("المتبقي", formatDa(c.remaining), valueColor = if (c.remaining > 0) Lux.Danger else Lux.Success)
                KeyValue("الأمتار", "%.2f م".format(java.util.Locale.US, c.billedMeters))
                KeyValue("رمز الاستلام", showCode(c.pickupCode))
                if(c.orderSource=="counter"){
                    c.promisedAt?.let { Text("موعد الاستلام: "+it.take(10),color=Lux.Muted) }
                    c.items.forEach { x -> Text(x.productName+" · "+x.variantName+" · "+x.quantity+" · "+if(x.origin=="customer") "سلعة الزبون — إرجاع "+x.customerReturned+"/"+x.customerReceived else "سلعة الورشة") }
                    if(c.pressQtyTotal>0) Text("الضغط: "+c.pressQtyDone+"/"+c.pressQtyTotal)
                    if(c.status in listOf("ready_pickup","cancelled")&&c.items.any{it.customerReceived>it.customerReturned}) TextButton(onClick={ run { ManualApi.confirmReturn(c);show(Pro.counterLookup(c.pickupCode!!)) } }){Text("تأكيد إرجاع سلع الزبون")}
                    if(c.status in listOf("new","in_design","ready_to_print")&&c.paid==0.0) TextButton(onClick={run{ManualApi.cancel(c.id);show(Pro.counterLookup(c.pickupCode!!))}}){Text("إلغاء الطلبية")}
                    TextButton(onClick={CounterPrint.manual(context,c)}){Text("طباعة وصل 10 × 15")}
                }
                c.clientNote?.let { KeyValue("ملاحظة", it) }
                Spacer(Modifier.height(6.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(if (c.creditAllowed) "مسموح له بالدَّين" else "غير مسموح له بالدَّين", color = if (c.creditAllowed) Lux.Success else Lux.Muted,
                        style = MaterialTheme.typography.labelMedium, modifier = Modifier.weight(1f))
                    if (admin) TextButton(onClick = { run { Pro.setCredit(c.clientId, !c.creditAllowed); card = c.copy(creditAllowed = !c.creditAllowed); msg = "✓ تم التحديث"; reload++ } }) {
                        Text(if (c.creditAllowed) "إلغاء إذن الدَّين" else "السماح بالدَّين", color = Lux.GoldLight)
                    }
                }

                if (c.remaining > 0 && c.status in setOf("ready_pickup", "delivered")) {
                    SectionTitle("تسجيل دفعة")
                    LuxField(amount, { amount = it }, "المبلغ (دج)", keyboard = KeyboardType.Decimal, modifier = Modifier.fillMaxWidth())
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        METHODS.forEach { (k, t) -> FilterChip(selected = method == k, onClick = { method = k }, label = { Text(t) }) }
                    }
                    LuxField(note, { note = it }, "ملاحظة (اختياري)", modifier = Modifier.fillMaxWidth())
                    Spacer(Modifier.height(8.dp))
                    GoldButton("تسجيل الدفع وطباعة الوصل", {
                        val a = amount.replace(',', '.').trim().toDoubleOrNull()
                        if (a == null || a <= 0) { msg = "اكتب المبلغ"; return@GoldButton }
                        run {
                            val paidMethod=method;val paidNote=note.ifBlank{null}
                            val r = Pro.counterPay(c.id, a, paidMethod, paidNote)
                            val receipt=CounterPayment(r.paymentId ?: 0,r.paymentAmount ?: a,paidMethod,paidNote,java.time.OffsetDateTime.now().toString(),vm.me?.fullName)
                            show(r);msg="✓ سُجّل الدفع";reload++
                            optionalPrint={CounterPrint.receipt(context,r,receipt,shop,format)}
                        }
                    }, Modifier.fillMaxWidth(), enabled = !busy, icon = Icons.Rounded.Payments)
                }
                if (c.status == "ready_pickup" && !c.pickupCode.isNullOrBlank()) {
                    Spacer(Modifier.height(8.dp))
                    GoldButton(if (c.remaining > 0) "تسليم الطلبية (بالدَّين)" else "تسليم الطلبية للزبون",
                        { if (c.remaining > 0) askDebt = true else run { val r = Pro.counterDeliver(c.id); show(r); optionalPrint={CounterPrint.pickupReceipt(context,r,shop,format)}; msg = "✓ سُلّمت الطلبية"; reload++ } },
                        Modifier.fillMaxWidth(), enabled = !busy && (c.remaining <= 0 || c.creditAllowed), icon = Icons.Rounded.CheckCircle)
                    if (c.remaining > 0 && !c.creditAllowed) Text("لا يمكن التسليم قبل الدفع الكامل إلا إذا سمح المدير لهذا الزبون بالدَّين.", color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
                    Spacer(Modifier.height(6.dp))
                    GhostButton("طباعة وصل الطلبية", { run { CounterPrint.slips(context, listOf(c), shop, format); Pro.counterLabel(c.id); reload++ } }, Modifier.fillMaxWidth(), Icons.Rounded.Print)
                }
                if (c.payments.isNotEmpty()) {
                    SectionTitle("الدفعات")
                    c.payments.forEach { p ->
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(com.mydtf.client.ui.formatDate(p.createdAt) + " · " + methodLabel(p.method) + (p.by?.let { " · $it" } ?: ""), style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                            Text(formatDa(p.amount), fontWeight = FontWeight.Bold)
                            TextButton(onClick = { CounterPrint.receipt(context, c, p, shop, format) }) { Text("وصل", color = Lux.GoldLight) }
                        }
                    }
                }
            }
        }

        today?.let { t ->
            SectionTitle("صندوق اليوم")
            LuxCard(Modifier.fillMaxWidth()) {
                KeyValue("المقبوض", formatDa(t.collected) + " · ${t.payments} دفعة", strong = true, valueColor = Lux.GoldLight)
                KeyValue("طلبيات سُلّمت", t.delivered.toString())
                KeyValue("تنتظر الاستلام", t.waiting.toString())
                KeyValue("ديون الزبائن", formatDa(t.debtsTotal) + " · ${t.debtsCount} طلبية", valueColor = if (t.debtsTotal > 0) Lux.Danger else null)
                if (t.byMethod.isNotEmpty()) Text(t.byMethod.entries.joinToString(" · ") { methodLabel(it.key) + ": " + formatDa(it.value) }, color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
            }
        }

        val waiting = list.filter { it.status == "ready_pickup" }
        val unprinted = waiting.filter { it.pickupLabelAt == null && !it.pickupCode.isNullOrBlank() }
        SectionTitle("جاهزة للاستلام · ${waiting.size}")
        if (unprinted.isNotEmpty()) GhostButton("طباعة الوصلات الجديدة (${unprinted.size})", {
            run { CounterPrint.slips(context, unprinted, shop, format); unprinted.forEach { Pro.counterLabel(it.id) }; reload++ }
        }, Modifier.fillMaxWidth(), Icons.Rounded.Print)
        if (waiting.isEmpty()) Text("لا توجد طلبيات تنتظر الاستلام", color = Lux.Muted)
        waiting.forEach { o ->
            LuxCard(Modifier.fillMaxWidth(), onClick = { show(o) }, padding = androidx.compose.foundation.layout.PaddingValues(14.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("#${o.code} · ${o.clientName ?: ""}", style = MaterialTheme.typography.titleSmall)
                        Text("المتبقي " + formatDa(o.remaining) + if (o.pickupLabelAt == null) " · الوصل لم يُطبع" else "", color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
                    }
                }
            }
        }
        val debts = list.filter { it.status == "delivered" }
        if (debts.isNotEmpty()) {
            SectionTitle("سُلّمت وعليها دَين · ${debts.size}")
            debts.forEach { o ->
                LuxCard(Modifier.fillMaxWidth(), onClick = { show(o) }, padding = androidx.compose.foundation.layout.PaddingValues(14.dp)) {
                    Row { Text("#${o.code} · ${o.clientName ?: ""}", modifier = Modifier.weight(1f)); Text(formatDa(o.remaining), color = Lux.Danger, fontWeight = FontWeight.Bold) }
                }
            }
        }

        SectionTitle("شكل الطباعة في هذا الجهاز")
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("t100" to "ملصق حراري 100 × 150 مم").forEach { (k, t) ->
                FilterChip(selected = format == k, onClick = { format = k; prefs.edit().putString("format", k).apply() }, label = { Text(t) })
            }
        }
        Spacer(Modifier.width(1.dp))
    }

    optionalPrint?.let{action->LiquidAlertDialog(onDismissRequest={optionalPrint=null},title={Text("تم حفظ العملية")},text={Text("هل تريد طباعة الوصل؟")},confirmButton={TextButton(onClick={optionalPrint=null;runCatching{action()}.onFailure{msg="العملية محفوظة؛ تعذرت الطباعة"}}){Text("طباعة")}},dismissButton={TextButton(onClick={optionalPrint=null}){Text("إنهاء دون طباعة")}})}
    if (askDebt) card?.let { c ->
        LiquidAlertDialog(onDismissRequest = { askDebt = false }, containerColor = Lux.Surface,
            title = { Text("التسليم بالدَّين؟") },
            text = { Text("سيأخذ الزبون طلبيته ويبقى عليه ${formatDa(c.remaining)}.") },
            confirmButton = { TextButton(onClick = { askDebt = false; run { val r = Pro.counterDeliver(c.id); show(r); optionalPrint={CounterPrint.pickupReceipt(context,r,shop,format)}; msg = "✓ سُلّمت الطلبية"; reload++ } }) { Text("تسليم", color = Lux.GoldLight) } },
            dismissButton = { TextButton(onClick = { askDebt = false }) { Text("إلغاء") } })
    }
}

private fun fmt(v: Double) = if (v % 1.0 == 0.0) "%.0f".format(java.util.Locale.US, v) else "%.2f".format(java.util.Locale.US, v)

/** Impression Android (imprimante réseau/Wi-Fi ou PDF) : bons générés en HTML avec QR et Code128. */
object CounterPrint {
    private val keep = mutableListOf<WebView>()

    private fun png(m: BitMatrix): String {
        val w = m.width; val h = m.height
        val px = IntArray(w * h) { i -> if (m.get(i % w, i / w)) android.graphics.Color.BLACK else android.graphics.Color.WHITE }
        val b = Bitmap.createBitmap(px, w, h, Bitmap.Config.ARGB_8888)
        val out = ByteArrayOutputStream(); b.compress(Bitmap.CompressFormat.PNG, 100, out)
        return "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
    }
    internal fun groupQr(t:String)=qr(t)
    private fun qr(t: String) = png(QRCodeWriter().encode(t, BarcodeFormat.QR_CODE, 360, 360, mapOf(EncodeHintType.MARGIN to 4)))
    private fun bar(t: String) = png(Code128Writer().encode(t, BarcodeFormat.CODE_128, 600, 120, mapOf(EncodeHintType.MARGIN to 4)))
    private fun esc(s: String?) = (s ?: "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;")
    private fun money(v: Double) = fmt(v) + " دج"
    private fun now() = java.time.LocalDateTime.now().format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm"))

    private fun shell(body: String, format: String): String {
        val t80 = true
        return """<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>
            @page { margin: ${if (t80) "3mm" else "14mm"}; } * { box-sizing: border-box; }
            body { margin: 0; font-family: sans-serif; color: #000; font-size: ${if (t80) "12px" else "14px"}; }
            .slip { width: ${if (t80) "72mm" else "120mm"}; margin: 0 auto; ${if (t80) "" else "border: 1px solid #000; border-radius: 4mm; padding: 8mm;"} page-break-after: always; }
            .slip:last-child { page-break-after: auto; }
            h1 { font-size: 16px; margin: 0; text-align: center; } .c, .sub { text-align: center; } .sub { font-size: .85em; }
            .big { font-size: 22px; font-weight: 700; text-align: center; direction: ltr; letter-spacing: 1px; }
            .tag { display: block; text-align: center; border: 2px solid #000; padding: 3px; margin: 6px 0; font-weight: 700; }
            table { width: 100%; border-collapse: collapse; margin: 6px 0; } td { padding: 2px 0; } td.v { text-align: left; direction: ltr; font-weight: 700; }
            hr { border: 0; border-top: 1px dashed #000; margin: 6px 0; }
            img.qr { display: block; width: 34mm; height: 34mm; margin: 4px auto; image-rendering: pixelated; }
            img.bar { display: block; width: 66mm; height: 14mm; margin: 4px auto 0; image-rendering: pixelated; }
            img.logo { display: block; width: 46mm; margin: 0 auto 4px; }
            .ccode { font-size: 30px; font-weight: 800; text-align: center; direction: ltr; letter-spacing: 3px; border: 2px solid #000; border-radius: 3mm; margin: 6px 0; }
            @page{size:100mm 150mm;margin:0}.slip{width:94mm;min-height:144mm;padding:3mm;margin:3mm;border:1.5px solid #000;border-radius:3mm;display:flex;flex-direction:column;justify-content:space-between;break-after:page}.slip:last-child{break-after:auto}img.logo{max-height:15mm;width:auto;max-width:46mm}img.qr{width:32mm;height:32mm;margin:2mm auto}img.bar{width:85mm;height:12mm}td{overflow-wrap:anywhere}.ccode{font-size:26px}hr{margin:4px 0}.slip.box-compact{height:139mm;min-height:0;margin:3mm 3mm 0;gap:1mm;break-inside:avoid;page-break-inside:avoid}.box-compact .tag{margin:1mm 0;padding:1mm}.box-compact .ccode{margin:1mm 0}.box-compact hr{margin:1mm 0}
            </style></head><body>$body</body></html>"""
    }
    /** Logo des bons et factures (assets/logo-bon.png), en data URI pour la page d'impression. */
    private var logoUri: String? = null
    fun logo(context: Context): String = logoUri ?: runCatching {
        "data:image/png;base64," + Base64.encodeToString(context.assets.open("logo-bon.png").use { it.readBytes() }, Base64.NO_WRAP)
    }.getOrDefault("").also { logoUri = it }
    private fun head(context: Context, s: CounterShop) = logo(context).let { if (it.isNotEmpty()) "<img class=\"logo\" src=\"$it\">" else "<h1>${esc(s.name ?: "debieb Graphic")}</h1>" }

    fun slips(context: Context, cards: List<CounterCard>, shop: CounterShop, format: String) {
        val body = cards.filter { !it.pickupCode.isNullOrBlank() }.joinToString("") { o ->
            val code = o.pickupCode!!
            """<div class="slip">${head(context, shop)}<hr><div class="c">كود الزبون</div><div class="ccode">${esc(o.clientCode ?: "—")}</div>
            <div class="big">MD${o.code}</div><span class="tag">${if (o.remaining <= 0) "خالص" else "استلام من الورشة / الصندوق"}</span>
            <img class="qr" src="${qr("https://mydtf.pages.dev/#/box/$code")}"><img class="bar" src="${bar(code)}"><div class="big" style="font-size:1.1em">${showCode(code)}</div>
            <hr><div class="sub">${now()}</div></div>"""
        }
        if (body.isNotEmpty()) print(context, shell(body, "t100"), "t100", "debieb Graphic — وصل طلبية")
    }

    /** Bon de fin d'impression (même contenu que le site) : nom, numéro, mode de retrait, QR de la boîte de retrait. Sans prix. */
    fun printerSlip(context:Context,o:kotlinx.serialization.json.JsonObject,shop:CounterShop){
        val kind=o.str("kind").orEmpty();val id="MD"+o.str("code");val pickup=o.str("pickup_code")
        val qrText=if(kind=="box")"https://mydtf.pages.dev/#/box/"+(pickup?:error("رمز الاستلام غير متاح")) else if(kind=="counter"&&!pickup.isNullOrBlank())"https://mydtf.pages.dev/#/box/"+pickup else id
        val barText=if(kind=="box"||kind=="counter")pickup?:id else id
        val html=ProfessionalBon.render(o,logo(context),shop,qr(qrText),bar(barText),if(kind=="box")showCode(barText) else barText,now())
        print(context,html,"t100","debieb Graphic — "+id)
    }
    /** Un seul bon pour plusieurs commandes du même client : il porte le code de retrait d'une d'elles. Sans prix. */
    fun bagSlip(context: Context, o: kotlinx.serialization.json.JsonObject, shop: CounterShop) {
        val pickup = o.str("pickup_code") ?: error("رمز الاستلام غير متاح")
        val codes = (o["orders"] as? kotlinx.serialization.json.JsonArray)?.mapNotNull { (it as? kotlinx.serialization.json.JsonObject)?.str("code") }.orEmpty()
        val list = codes.joinToString(" · ") { c -> "MD" + c }
        val place = if (o.str("kind") == "box") "استلام من الصندوق" else "استلام من الورشة"
        val body = "<div class=\"slip\">" + head(context, shop) + "<hr><div class=\"c\">كود الزبون</div><div class=\"ccode\">" + esc(o.str("client_code") ?: "—") + "</div>" +
            "<span class=\"tag\">وصل واحد لـ " + codes.size + " طلبيات</span><div class=\"big\" style=\"font-size:18px;overflow-wrap:anywhere\">" + esc(list) + "</div><span class=\"tag\">" + place + "</span>" +
            "<img class=\"qr\" src=\"" + qr("https://mydtf.pages.dev/#/box/" + pickup) + "\"><img class=\"bar\" src=\"" + bar(pickup) + "\"><div class=\"big\" style=\"font-size:1.1em\">" + showCode(pickup) + "</div><hr><div class=\"sub\">" + now() + "</div></div>"
        print(context, shell(body, "t100"), "t100", "debieb Graphic — وصل واحد")
    }
    fun autoSlip(context: Context, o: kotlinx.serialization.json.JsonObject, shop: CounterShop) {
        fun g(k: String) = o.str(k)
        val mode = g("delivery_mode") ?: "pickup"
        val ship = mode != "pickup"
        val how = when {
            !ship -> "استلام من الورشة / الصندوق"
            g("carrier") == "livreur" || g("courier_id") != null -> "موزّعو الورشة"
            g("carrier") != null -> g("carrier") + " — " + (if (mode == "stopdesk") "مكتب شركة التوصيل" else "توصيل إلى المنزل")
            else -> if (mode == "stopdesk") "مكتب شركة التوصيل" else "توصيل إلى المنزل"
        }
        val code = g("pickup_code")
        // Retrait : code client + QR seulement. Livreur de l'atelier : nom, téléphone, adresse + QR. Société : nom et lieu.
        val own = ship && (g("carrier") == "livreur" || g("courier_id") != null)
        val rows = if (!ship) "" else listOfNotNull(
            "الاسم" to (g("ship_name") ?: g("client_name")), "الهاتف" to (g("ship_phone") ?: g("client_phone")),
            "الولاية / البلدية" to listOfNotNull(g("ship_wilaya"), g("ship_commune")).joinToString(" / "),
            if (g("center_name") != null) "المكتب" to g("center_name") else null,
            if ((own || mode == "home") && g("ship_address") != null) "العنوان" to g("ship_address") else null,
        ).joinToString("") { (k, v) -> "<tr><td>${esc(k)}</td><td class=\"v\">${esc(v)}</td></tr>" }
        val qrText = if (own) "MD" + g("code") else if (code != null) "https://mydtf.pages.dev/#/box/$code" else "MD" + g("code")
        val body = """<div class="slip${if(ship) "" else " box-compact"}">${head(context, shop)}<hr>
            ${if (!ship) "<div class=\"c\">كود الزبون</div><div class=\"ccode\">${esc(g("client_code") ?: "—")}</div>" else ""}
            <div class="big" style="font-size:${if (ship) 30 else 22}px">MD${esc(g("code"))}</div><span class="tag">${esc(how)}</span>${g("service")?.takeIf { it.isNotBlank() }?.let { " <span class=\"tag\">${esc(it)}</span>" } ?: ""}
            ${if (rows.isNotEmpty()) "<table>$rows</table>" else ""}<img class="qr" src="${qr(qrText)}">
            ${if (own) "<div class=\"sub\">الموزّع: امسح الكود من تطبيقك لمعرفة المبلغ</div>" else ""}
            <hr><div class="sub">${now()}</div></div>"""
        print(context, shell(body, "t100"), "t100", "debieb Graphic — وصل MD" + g("code"))
    }

    fun receipt(context: Context, o: CounterCard, p: CounterPayment, shop: CounterShop, format: String) {
        val body = """<div class="slip">${head(context, shop)}<hr><div class="c">وصل دفع</div><div class="big">#${o.code}</div>
            <table><tr><td>الزبون</td><td class="v">${esc(o.clientName)}</td></tr><tr><td>الهاتف</td><td class="v">${esc(o.clientPhone)}</td></tr>
            ${o.service?.let { "<tr><td>الخدمة</td><td class=\"v\">${esc(it)}</td></tr>" } ?: ""}<tr><td>الأمتار</td><td class="v">${"%.2f".format(java.util.Locale.US, o.billedMeters)} م</td></tr></table><hr>
            <table><tr><td>مبلغ الطلبية</td><td class="v">${money(o.total)}</td></tr><tr><td>هذه الدفعة (${methodLabel(p.method)})</td><td class="v">${money(p.amount)}</td></tr>
            <tr><td>مجموع المدفوع</td><td class="v">${money(o.paid)}</td></tr><tr><td>المتبقي</td><td class="v">${money(o.remaining)}</td></tr></table>
            <span class="tag">${if (o.remaining <= 0) "خالص" else "بقي " + money(o.remaining)}</span>${p.note?.let { "<div class=\"sub\">${esc(it)}</div>" } ?: ""}
            <hr><div class="sub">${now()}${p.by?.let { " · " + esc(it) } ?: ""}${if (p.id > 0) " · N° ${p.id}" else ""}</div></div>"""
        print(context, shell(body, "t100"), "t100", "debieb Graphic — وصل دفع")
    }

    /** Reçu de remise au comptoir : montant, payé, reste à payer (crédit). */
    fun pickupReceipt(context: Context, o: CounterCard, shop: CounterShop, format: String) {
        val body = """<div class="slip">${head(context, shop)}<hr><div class="c">وصل استلام الطلبية</div>
            <div class="ccode">${esc(o.clientCode ?: "—")}</div><div class="big">MD${o.code}</div>
            <table><tr><td>الزبون</td><td class="v">${esc(o.clientName)}</td></tr>
            ${o.service?.let { "<tr><td>الخدمة</td><td class=\"v\">${esc(it)}</td></tr>" } ?: ""}<tr><td>الأمتار</td><td class="v">${"%.2f".format(java.util.Locale.US, o.billedMeters)} م</td></tr>
            <tr><td>مبلغ الطلبية</td><td class="v">${money(o.total)}</td></tr><tr><td>المدفوع</td><td class="v">${money(o.paid)}</td></tr>
            <tr><td><b>الباقي للدفع</b></td><td class="v">${money(o.remaining)}</td></tr></table>
            <span class="tag">${if (o.remaining <= 0) "خالص" else "الباقي للدفع: " + money(o.remaining)}</span>
            <hr><div class="sub">${now()}</div></div>"""
        print(context, shell(body, "t100"), "t100", "debieb Graphic — وصل استلام")
    }

    fun manual(context:Context,o:CounterCard){
        val code=o.pickupCode?:return
        val q=png(QRCodeWriter().encode(code,BarcodeFormat.QR_CODE,360,360,mapOf(EncodeHintType.MARGIN to 4)))
        val b=png(Code128Writer().encode(code,BarcodeFormat.CODE_128,600,120,mapOf(EncodeHintType.MARGIN to 20)))
        val parts=o.items.chunked(4).ifEmpty{listOf(emptyList())}
        val body=parts.mapIndexed { index,items ->
            """<section>${head(context,CounterShop())}<h2>وصل طلبية MD${o.code} · ${index+1}/${parts.size}</h2><p>${esc(o.clientName)} · ${esc(o.clientPhone)} · ${esc(o.clientCode)}</p><p>${esc(o.service)}</p>${if(o.bins?.red?.isNotEmpty()==true)"<b>الصندوق الأحمر "+esc(o.bins.red.joinToString("، "))+"</b>" else ""}<img class="bar" src="$b"><div style="text-align:center" dir="ltr">$code</div><table>${items.joinToString(""){x->"<tr><td>"+esc(x.productName)+" · "+esc(x.variantName)+"<br>"+(if(x.origin=="customer") "سلعة الزبون — مستلم: "+x.customerReceived else "سلعة الورشة")+"</td><td>"+x.quantity+" × "+money(x.articlePrice+x.printPrice+x.pressPrice)+"</td></tr>"}}</table>${if(o.items.isEmpty())"طباعة فقط · "+o.billedMeters+" م" else ""}<p>المجموع: ${money(o.total)} · المدفوع: ${money(o.paid)}</p><b>الباقي: ${money(o.remaining)}</b><p>${esc(o.promisedAt?.take(10))}</p><img class="qr" src="$q"></section>"""
        }.joinToString("")
        val html="""<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8"><style>@page{size:100mm 150mm;margin:0}*{box-sizing:border-box}body{margin:0;color:black;font:11px sans-serif}section{width:100mm;padding:3mm;break-after:page}section:last-child{break-after:auto}h2,p{margin:2px 0}img{display:block;margin:auto}.logo{max-width:42mm;max-height:13mm}.bar{width:85mm;height:12mm}.qr{width:24mm;height:24mm}table{table-layout:fixed;width:100%;border-collapse:collapse}td{border-bottom:1px solid black;overflow-wrap:anywhere}td:first-child{width:65%}</style><body>$body</body></html>"""
        print(context,html,"t100","debieb Graphic — MD"+o.code)
    }
    fun printThermalHtml(context:Context,html:String,job:String)=print(context,html,"t100",job)
    /** Impression d'un document HTML complet (facture A4…). */
    fun printHtml(context: Context, html: String, job: String) = print(context, html, "a4", job)

    private fun print(context: Context, html: String, format: String, job: String) {
        val wv = WebView(context)
        keep += wv
        wv.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView, url: String?) {
                val pm = context.getSystemService(Context.PRINT_SERVICE) as PrintManager
                val media = when(format){"a4"->PrintAttributes.MediaSize.ISO_A4;"t100"->PrintAttributes.MediaSize("mydtf_100x150","100 × 150 mm",3937,5906);else->PrintAttributes.MediaSize("mydtf_t80", "80 mm", 3150, 7874)}
                runCatching { pm.print(job, view.createPrintDocumentAdapter(job), PrintAttributes.Builder().setMediaSize(media).apply{if(format=="t100")setMinMargins(PrintAttributes.Margins.NO_MARGINS)}.build()) }
                view.postDelayed({ keep.remove(view) }, 60_000)
            }
        }
        wv.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
    }
}
