package com.mydtf.pro

// Application Admin : boîte de retrait (confirmation du matin) et factures mensuelles.
// Mêmes fonctions serveur que le site d'administration et le programme Windows.

import com.mydtf.client.ui.components.LiquidAlertDialog
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Print
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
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
import com.mydtf.client.data.friendlyError
import com.mydtf.client.ui.components.GhostButton
import com.mydtf.client.ui.components.GoldButton
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.components.LuxField
import com.mydtf.client.ui.theme.Lux
import com.mydtf.core.formatDa
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

private fun JsonElement?.arr(): List<JsonObject> = (this as? JsonArray)?.mapNotNull { it as? JsonObject } ?: emptyList()
private fun JsonObject.num(k: String) = str(k)?.toDoubleOrNull() ?: 0.0
private fun JsonObject.bool(k: String) = (this[k] as? kotlinx.serialization.json.JsonPrimitive)?.booleanOrNull == true
private fun JsonObject.obj(k: String) = this[k] as? JsonObject
private fun day(iso: String?) = iso?.take(10)?.split("-")?.reversed()?.joinToString("/") ?: "—"

// =========================== Boîte de retrait ===========================
@Composable
fun AdminBoxScreen(vm: ProViewModel) {
    val scope = rememberCoroutineScope()
    var list by remember { mutableStateOf<List<BoxPending>?>(null) }
    var msg by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var reload by remember { mutableIntStateOf(0) }
    val got = remember { mutableStateMapOf<String, String>() }
    var askAll by remember { mutableStateOf(false) }
    LaunchedEffect(reload, vm.tick) {
        try { list = Pro.boxPending() } catch (e: CancellationException) { throw e } catch (e: Exception) { msg = friendlyError(e) }
    }
    fun confirm(b: BoxPending, amount: Double?, ok: String) = scope.launch {
        busy = true
        runCatching { Pro.boxConfirm(b.orderId, amount) }.onSuccess { msg = ok; got.remove(b.orderId); reload++ }.onFailure { msg = friendlyError(it) }
        busy = false
    }
    val declared = list?.filter { it.state == "declared" } ?: emptyList()
    val sum = declared.sumOf { it.declared ?: 0.0 }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).imePadding().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        LuxCard(Modifier.fillMaxWidth(), highlight = true) {
            Text("طلبيات استلمها الزبائن من الصندوق ولم تُؤكَّد بعد. عُدّ المال وراجع الكاميرا، ثم أكّد.", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
            Spacer(Modifier.height(6.dp))
            Text("المجموع المصرّح به: ${formatDa(sum)}", style = MaterialTheme.typography.titleMedium)
            if (!list.isNullOrEmpty()) GhostButton("تأكيد الكل كما صُرّح", { askAll = true }, Modifier.fillMaxWidth().padding(top = 8.dp), enabled = !busy)
        }
        msg?.let { Text(it, color = Lux.GoldLight, style = MaterialTheme.typography.bodySmall) }
        val l = list
        if (l == null) Text("...", color = Lux.Muted)
        else if (l.isEmpty()) Text("لا شيء بانتظار التأكيد", color = Lux.Muted)
        else l.forEach { b ->
            LuxCard(Modifier.fillMaxWidth()) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("MD${b.code}", fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                    Text(if (b.state == "credit") "دَين — لم يدفع" else "صرّح بدفع ${formatDa(b.declared ?: 0.0)}", color = if (b.state == "credit") Lux.Danger else Lux.GoldLight)
                }
                Text(listOfNotNull(b.clientCode, b.client, b.phone).joinToString(" · "), color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                Text("استُلمت ${b.at?.take(16)?.replace('T', ' ') ?: ""} · مبلغ الطلبية ${formatDa(b.total)}", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                Spacer(Modifier.height(8.dp))
                if (b.state == "credit") GhostButton("تأكيد (يبقى دَيناً)", { confirm(b, null, "أُكّد الدَّين") }, Modifier.fillMaxWidth(), enabled = !busy)
                else {
                    val v = got[b.orderId] ?: "%.0f".format(b.declared ?: 0.0)
                    LuxField(v, { got[b.orderId] = it.filter { c -> c.isDigit() || c == '.' } }, "وُجد في الصندوق (دج)", keyboard = KeyboardType.Number)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 6.dp)) {
                        GhostButton("تأكيد", { val a = v.toDoubleOrNull() ?: 0.0; confirm(b, a, if (a >= (b.declared ?: 0.0)) "أُكّد الدفع" else "سُجّل الناقص دَيناً على الزبون") }, Modifier.weight(1f), enabled = !busy)
                        GhostButton("لم يدفع", { confirm(b, 0.0, "سُجّل المبلغ دَيناً على الزبون") }, Modifier.weight(1f), enabled = !busy)
                    }
                }
            }
        }
        Spacer(Modifier.height(30.dp))
    }
    if (askAll) LiquidAlertDialog(onDismissRequest = { askAll = false }, containerColor = Lux.Surface,
        title = { Text("تأكيد الكل؟") }, text = { Text("تأكيد ${declared.size} مبلغ مصرّح به (${formatDa(sum)}) والديون كما هي.") },
        confirmButton = { TextButton(onClick = {
            askAll = false
            scope.launch { busy = true; list?.forEach { b -> runCatching { Pro.boxConfirm(b.orderId, null) }.onFailure { msg = friendlyError(it) } }; got.clear(); reload++; busy = false; msg = "أُكّد الكل" }
        }) { Text("تأكيد", color = Lux.GoldLight) } },
        dismissButton = { TextButton(onClick = { askAll = false }) { Text("إلغاء") } })
}

// =========================== Factures ===========================
@Composable
fun AdminInvoicesScreen(vm: ProViewModel) {
    val scope = rememberCoroutineScope()
    var open by remember { mutableStateOf<String?>(null) }
    var clients by remember { mutableStateOf<List<JsonObject>>(emptyList()) }
    var list by remember { mutableStateOf<List<JsonObject>>(emptyList()) }
    var msg by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var reload by remember { mutableIntStateOf(0) }
    var showAll by remember { mutableStateOf(false) }
    var newClient by remember { mutableStateOf<String?>(null) }
    var month by remember { mutableStateOf(java.time.LocalDate.now().toString().take(7)) }
    var date by remember { mutableStateOf("") }
    LaunchedEffect(reload) {
        try { clients = Pro.rpcJson("dtf_invoice_clients").arr(); list = Pro.rpcJson("dtf_invoice_list", buildJsonObject { }).arr() }
        catch (e: CancellationException) { throw e } catch (e: Exception) { msg = friendlyError(e) }
    }
    fun go(ok: String?, block: suspend () -> Unit) = scope.launch {
        busy = true; runCatching { block() }.onSuccess { ok?.let { msg = it }; reload++ }.onFailure { msg = friendlyError(it) }; busy = false
    }
    val id = open
    if (id != null) { InvoiceDetail(id, onBack = { open = null; reload++ }); return }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).imePadding().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        msg?.let { Text(it, color = Lux.GoldLight, style = MaterialTheme.typography.bodySmall) }
        val enabled = clients.filter { it.bool("invoice_enabled") }
        LuxCard(Modifier.fillMaxWidth(), highlight = true) {
            Text("فاتورة جديدة", style = MaterialTheme.typography.titleMedium)
            if (enabled.isEmpty()) Text("لا يوجد زبون «له فاتورة» بعد — فعّله من القائمة أدناه.", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
            else {
                enabled.forEach { c -> FilterChip(selected = newClient == c.str("id"), onClick = { newClient = c.str("id") },
                    label = { Text((c.str("name") ?: "") + (c.num("open_orders").toInt().takeIf { it > 0 }?.let { " · $it غير مفوترة" } ?: "")) }) }
                LuxField(month, { month = it.take(7) }, "الشهر (YYYY-MM)")
                LuxField(date, { date = it.take(10) }, "تاريخ الفاتورة (YYYY-MM-DD) — فارغ = آخر الشهر")
                GoldButton("إنشاء — تُضاف طلبيات الشهر غير المفوترة", {
                    val c = newClient ?: run { msg = "اختر الزبون"; return@GoldButton }
                    scope.launch {
                        busy = true
                        runCatching { Pro.rpcJson("dtf_invoice_create", buildJsonObject { put("p_client", c); put("p_period", "$month-01"); put("p_date", date.ifBlank { null }) }) }
                            .onSuccess { r -> open = r.jsonPrimitive.content; reload++ }.onFailure { msg = friendlyError(it) }
                        busy = false
                    }
                }, Modifier.fillMaxWidth(), loading = busy)
            }
        }
        LuxCard(Modifier.fillMaxWidth()) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("الزبائن · من له فاتورة", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                TextButton(onClick = { showAll = !showAll }) { Text(if (showAll) "من لهم فاتورة" else "كل الزبائن", color = Lux.Gold) }
            }
            clients.filter { showAll || it.bool("invoice_enabled") }.forEach { c ->
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 4.dp)) {
                    Column(Modifier.weight(1f)) { Text(c.str("name") ?: ""); Text(c.str("phone") ?: "", color = Lux.Muted, style = MaterialTheme.typography.bodySmall) }
                    val on = c.bool("invoice_enabled")
                    TextButton(onClick = { go(if (on) "أُلغيت الفاتورة لهذا الزبون" else "أصبح لهذا الزبون فاتورة") {
                        Pro.rpcDo("dtf_set_invoice_enabled", buildJsonObject { put("p_client", c.str("id")); put("p_on", !on) }) } }, enabled = !busy) {
                        Text(if (on) "له فاتورة ✓" else "تفعيل الفاتورة", color = if (on) Lux.Success else Lux.Gold)
                    }
                }
            }
        }
        Text("الفواتير · ${list.size}", style = MaterialTheme.typography.titleMedium)
        list.forEach { v ->
            LuxCard(Modifier.fillMaxWidth(), onClick = { open = v.str("id") }) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(v.str("number") ?: "", fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                    Text(formatDa(v.num("total")), color = Lux.GoldLight)
                }
                Text("${v.str("client") ?: ""} · ${day(v.str("invoice_date"))} · ${v.num("orders").toInt()} طلبية" + (if (v.bool("tva_enabled")) " · TVA" else "") + " · " + (if (v.str("status") == "locked") "مقفلة" else "مسودة"),
                    color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
            }
        }
        Spacer(Modifier.height(30.dp))
    }
}

@Composable
private fun InvoiceDetail(id: String, onBack: () -> Unit) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var d by remember { mutableStateOf<JsonObject?>(null) }
    var msg by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var reload by remember { mutableIntStateOf(0) }
    var label by remember { mutableStateOf("") }
    var amount by remember { mutableStateOf("") }
    var note by remember { mutableStateOf<String?>(null) }
    var dateEdit by remember { mutableStateOf<String?>(null) }
    var ask by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(reload) {
        try { d = Pro.rpcJson("dtf_invoice_detail", buildJsonObject { put("p_inv", id) }).jsonObject } catch (e: CancellationException) { throw e } catch (e: Exception) { msg = friendlyError(e) }
    }
    fun go(ok: String?, fn: String, args: JsonObject) = scope.launch {
        busy = true; runCatching { Pro.rpcDo(fn, args) }.onSuccess { ok?.let { msg = it }; reload++ }.onFailure { msg = friendlyError(it) }; busy = false
    }
    val x = d
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).imePadding().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, "رجوع") }
            Text(x?.obj("invoice")?.str("number") ?: "...", style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
        }
        msg?.let { Text(it, color = Lux.GoldLight, style = MaterialTheme.typography.bodySmall) }
        if (x == null) return@Column
        val inv = x.obj("invoice")!!; val cl = x.obj("client"); val t = x.obj("totals")
        val edit = inv.str("status") == "draft"
        val tva = inv.bool("tva_enabled")
        LuxCard(Modifier.fillMaxWidth(), highlight = true) {
            Text("${cl?.str("name") ?: ""} · ${cl?.str("phone") ?: ""}", fontWeight = FontWeight.Bold)
            Text("الفترة ${day(inv.str("period")).drop(3)} · تاريخ الفاتورة ${day(inv.str("invoice_date"))} · ${if (edit) "مسودة" else "مقفلة"}", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
            if (edit) {
                Spacer(Modifier.height(6.dp))
                LuxField(dateEdit ?: inv.str("invoice_date").orEmpty(), { dateEdit = it.take(10) }, "تاريخ الفاتورة (YYYY-MM-DD)")
                if (dateEdit != null) GhostButton("حفظ التاريخ", { go("حُفظ التاريخ", "dtf_invoice_update", buildJsonObject { put("p_inv", id); put("p_date", dateEdit); put("p_tva", null as Boolean?); put("p_note", null as String?) }); dateEdit = null }, Modifier.fillMaxWidth(), enabled = !busy)
                GhostButton("TVA ${inv.num("tva_rate").toInt()}% : ${if (tva) "مشغّلة — اضغط للإطفاء" else "مطفأة — اضغط للتشغيل"}",
                    { go(if (tva) "أُطفئت الضريبة" else "شُغّلت الضريبة", "dtf_invoice_update", buildJsonObject { put("p_inv", id); put("p_date", null as String?); put("p_tva", !tva); put("p_note", null as String?) }) },
                    Modifier.fillMaxWidth().padding(top = 6.dp), enabled = !busy)
            } else Text("TVA: ${if (tva) "مشغّلة" else "مطفأة"}", color = Lux.Muted)
        }
        Text("الطلبيات", style = MaterialTheme.typography.titleMedium)
        x["orders"].arr().forEach { o ->
            LuxCard(Modifier.fillMaxWidth()) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("MD${o.str("code")}", fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                    Text(formatDa(o.num("amount")), color = if (o.bool("free_redo")) Lux.Muted else Lux.GoldLight)
                }
                Text("${day(o.str("created_at"))} · ${"%.2f".format(o.num("meters"))} م" + (o.str("files")?.let { " · $it" } ?: ""), color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                if (o.bool("duplicate")) Text("مكرّرة؟", color = Lux.Danger, style = MaterialTheme.typography.labelLarge)
                if (o.bool("free_redo")) Text("إعادة مجانية — لا تُحسب", color = Lux.GoldLight, style = MaterialTheme.typography.labelLarge)
                if(o.num("reward_discount_amount")>0) Text("🎁 خصم مكافأة − "+formatDa(o.num("reward_discount_amount")),color=Lux.Success)
                if (edit) Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 6.dp)) {
                    GhostButton(if (o.bool("free_redo")) "احتسابها" else "إعادة مجانية", { go(null, "dtf_invoice_set_free", buildJsonObject { put("p_inv", id); put("p_order", o.str("order_id")); put("p_free", !o.bool("free_redo")) }) }, Modifier.weight(1f), enabled = !busy&&o.num("reward_discount_amount")<=0)
                    GhostButton("إزالة", { go("أُزيلت من الفاتورة", "dtf_invoice_remove_order", buildJsonObject { put("p_inv", id); put("p_order", o.str("order_id")) }) }, Modifier.weight(1f), enabled = !busy)
                }
            }
        }
        val lines = x["lines"].arr()
        if (lines.isNotEmpty()) Text("أسطر يدوية", style = MaterialTheme.typography.titleMedium)
        lines.forEach { l ->
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(l.str("label") ?: "", modifier = Modifier.weight(1f)); Text(formatDa(l.num("amount")))
                if (edit) IconButton(onClick = { go(null, "dtf_invoice_remove_line", buildJsonObject { put("p_line", l.str("id")?.toLongOrNull()) }) }) { Icon(Icons.Rounded.Delete, "حذف", tint = Lux.Danger) }
            }
        }
        if (edit) LuxCard(Modifier.fillMaxWidth()) {
            LuxField(label, { label = it }, "سطر يدوي (وصف)")
            LuxField(amount, { amount = it.filter { c -> c.isDigit() || c == '.' || c == '-' } }, "المبلغ (دج)", keyboard = KeyboardType.Number)
            GhostButton("إضافة سطر", {
                val a = amount.toDoubleOrNull(); if (label.isBlank() || a == null) { msg = "اكتب الوصف والمبلغ"; return@GhostButton }
                go("أُضيف السطر", "dtf_invoice_add_line", buildJsonObject { put("p_inv", id); put("p_label", label.trim()); put("p_amount", a) }); label = ""; amount = ""
            }, Modifier.fillMaxWidth().padding(top = 6.dp), Icons.Rounded.Add, enabled = !busy)
        }
        LuxCard(Modifier.fillMaxWidth(), highlight = true) {
            if (t != null) {
                if (tva) { Text("دون ضريبة (HT): ${formatDa(t.num("base"))}"); Text("TVA ${inv.num("tva_rate").toInt()}%: ${formatDa(t.num("tva"))}") }
                Text((if (tva) "مع الضريبة (TTC): " else "المجموع: ") + formatDa(t.num("total")), style = MaterialTheme.typography.titleMedium)
                if(t.num("reward_discount_amount")>0) Text("خصومات المكافآت (مدرجة في الصافي): − "+formatDa(t.num("reward_discount_amount")),color=Lux.Success)
                Text("المدفوع: ${formatDa(t.num("paid"))} · الباقي: ${formatDa(t.num("remaining"))}", color = Lux.Muted)
            }
            if (edit) {
                LuxField(note ?: inv.str("note").orEmpty(), { note = it }, "ملاحظة على الفاتورة", singleLine = false)
                if (note != null) GhostButton("حفظ الملاحظة", { go("حُفظت الملاحظة", "dtf_invoice_update", buildJsonObject { put("p_inv", id); put("p_date", null as String?); put("p_tva", null as Boolean?); put("p_note", note) }); note = null }, Modifier.fillMaxWidth(), enabled = !busy)
            } else inv.str("note")?.let { Text(it, color = Lux.Muted) }
        }
        GhostButton("طباعة / PDF", { CounterPrint.printHtml(ctx, invoiceHtml(x, CounterPrint.logo(ctx)), inv.str("number") ?: "facture") }, Modifier.fillMaxWidth(), Icons.Rounded.Print)
        if (edit) {
            GoldButton("إقفال نهائي", { ask = "lock" }, Modifier.fillMaxWidth(), icon = Icons.Rounded.Lock, enabled = !busy)
            GhostButton("حذف المسودة", { ask = "delete" }, Modifier.fillMaxWidth(), Icons.Rounded.Delete, enabled = !busy)
            val cands = x["candidates"].arr()
            if (cands.isNotEmpty()) {
                Text("طلبيات أخرى غير مفوترة لهذا الزبون (أي تاريخ)", style = MaterialTheme.typography.titleMedium)
                cands.forEach { o ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("MD${o.str("code")} · ${day(o.str("created_at"))}", modifier = Modifier.weight(1f)); Text(formatDa(o.num("amount")), color = Lux.Muted)
                        TextButton(onClick = { go("أُضيفت للفاتورة", "dtf_invoice_add_order", buildJsonObject { put("p_inv", id); put("p_order", o.str("order_id")) }) }, enabled = !busy) { Text("إضافة", color = Lux.Gold) }
                    }
                }
            }
        }
        Spacer(Modifier.height(30.dp))
    }
    val a = ask
    if (a != null && x != null) LiquidAlertDialog(onDismissRequest = { ask = null }, containerColor = Lux.Surface,
        title = { Text(if (a == "lock") "إقفال نهائي؟" else "حذف المسودة؟") },
        text = { Text(if (a == "lock") "لن يمكن تعديل الفاتورة بعد الإقفال." else "تعود طلبياتها غير مفوترة.") },
        confirmButton = { TextButton(onClick = {
            ask = null
            if (a == "lock") go("أُقفلت الفاتورة نهائياً", "dtf_invoice_lock", buildJsonObject { put("p_inv", id) })
            else scope.launch { runCatching { Pro.rpcDo("dtf_invoice_delete", buildJsonObject { put("p_inv", id) }) }.onSuccess { onBack() }.onFailure { msg = friendlyError(it) } }
        }) { Text("تأكيد", color = Lux.Danger) } },
        dismissButton = { TextButton(onClick = { ask = null }) { Text("إلغاء") } })
}

/** Facture A4 (même mise en page que le site). */
private fun invoiceHtml(d: JsonObject, logo: String): String {
    fun esc(s: String?) = (s ?: "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    fun money(v: Double) = "%,.2f".format(java.util.Locale.FRANCE, v).replace(",00", "") + " دج"
    val v = d.obj("invoice")!!; val c = d.obj("client"); val t = d.obj("totals")
    val tva = v.bool("tva_enabled")
    val rows = d["orders"].arr().joinToString("") { o ->
        "<tr><td>MD${esc(o.str("code"))}</td><td>${day(o.str("created_at"))}</td><td>${o.str("service")?.takeIf { it != "DTF" }?.let { "<b>${esc(it)}</b> · " } ?: ""}${esc(o.str("files"))}${if (o.bool("free_redo")) " <b>(إعادة مجانية)</b>" else ""}${if(o.num("reward_discount_amount")>0) " <b>(خصم مكافأة − "+money(o.num("reward_discount_amount"))+")</b>" else ""}</td><td class=n>${"%.2f".format(java.util.Locale.US, o.num("meters"))}</td><td class=n>${money(o.num("amount"))}</td></tr>"
    } + d["lines"].arr().joinToString("") { l -> "<tr><td></td><td></td><td>${esc(l.str("label"))}</td><td></td><td class=n>${money(l.num("amount"))}</td></tr>" }
    val tot = if (t == null) "" else (if (tva) "<tr><td>المجموع دون ضريبة (HT)</td><td class=n>${money(t.num("base"))}</td></tr><tr><td>TVA ${v.num("tva_rate").toInt()}%</td><td class=n>${money(t.num("tva"))}</td></tr><tr class=g><td>المجموع مع الضريبة (TTC)</td><td class=n>${money(t.num("total"))}</td></tr>"
        else "<tr class=g><td>المجموع</td><td class=n>${money(t.num("total"))}</td></tr>") +
        "<tr><td>المدفوع</td><td class=n>${money(t.num("paid"))}</td></tr><tr><td><b>الباقي</b></td><td class=n><b>${money(t.num("remaining"))}</b></td></tr>"
    return """<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>
        @page { size: A4; margin: 14mm; } body { font-family: sans-serif; color: #111; font-size: 13px; }
        .top { display: flex; justify-content: space-between; border-bottom: 3px solid #1E7D46; padding-bottom: 10px; } .top h1 { margin: 0; color: #1E7D46; }
        .meta { text-align: left; direction: ltr; } .meta b { font-size: 18px; color: #1E7D46; }
        .box { margin: 12px 0; padding: 8px; border: 1px solid #cfd8d2; border-radius: 6px; background: #f5f9f6; }
        table { width: 100%; border-collapse: collapse; margin-top: 8px; } th { background: #1E7D46; color: #fff; padding: 6px; } td { padding: 6px; border-bottom: 1px solid #e3e9e5; }
        td.n { text-align: left; direction: ltr; white-space: nowrap; } .tot { width: 60%; margin-right: auto; } .tot td { border: 0; } .tot tr.g td { font-weight: 700; font-size: 16px; border-top: 2px solid #1E7D46; }
        </style></head><body>
        <div class="top">${if (logo.isNotEmpty()) "<img src=\"$logo\" style=\"width:55mm\">" else "<h1>debieb Graphic</h1>"}<div class="meta">FACTURE · فاتورة<br><b>${esc(v.str("number"))}</b><br>${day(v.str("invoice_date"))}</div></div>
        <div class="box"><b>الزبون:</b> ${esc(c?.str("name"))} · ${esc(c?.str("phone"))}<br>${esc(listOfNotNull(c?.str("address"), c?.str("commune"), c?.str("wilaya")).joinToString(" · "))}<br><b>الفترة:</b> ${day(v.str("period")).drop(3)}</div>
        <table><tr><th>الطلبية</th><th>التاريخ</th><th>البيان</th><th>الأمتار</th><th>المبلغ</th></tr>$rows</table>
        <table class="tot">$tot</table>${v.str("note")?.let { "<div class=box>${esc(it)}</div>" } ?: ""}
        </body></html>"""
}
