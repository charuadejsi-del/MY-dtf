package com.mydtf.pro

import com.mydtf.client.ui.components.LiquidAlertDialog
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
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
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Call
import androidx.compose.material.icons.rounded.Payments
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.Switch
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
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
import com.mydtf.client.data.Supa
import com.mydtf.client.data.friendlyError
import com.mydtf.client.ui.components.GhostButton
import com.mydtf.client.ui.components.GoldButton
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.components.LuxField
import com.mydtf.client.ui.components.SectionTitle
import com.mydtf.client.ui.theme.Lux
import com.mydtf.core.formatDa
import io.github.jan.supabase.postgrest.postgrest
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

// ---------------- Données ----------------
@Serializable data class SupplierRow(val id: String, val name: String, val phone: String? = null, val address: String? = null, val note: String? = null,
    val active: Boolean = true, val purchased: Double = 0.0, val paid: Double = 0.0, val debt: Double = 0.0)
@Serializable data class SuppliersBoard(val suppliers: List<SupplierRow> = emptyList(), @SerialName("debt_total") val debtTotal: Double = 0.0)
@Serializable data class SupplierEvent(val type: String, val kind: String? = null, val label: String? = null, val qty: Double? = null,
    @SerialName("length_m") val lengthM: Double? = null, val total: Double? = null, val paid: Double? = null, val amount: Double? = null,
    val note: String? = null, val at: String)
@Serializable data class SupplierDetail(val debt: Double = 0.0, val history: List<SupplierEvent> = emptyList())

@Serializable data class ClientRow(val id: String, val name: String? = null, @SerialName("client_code") val clientCode: String? = null, val phone: String? = null, val orders: Int = 0, val spent: Double = 0.0,
    val debt: Double = 0.0, @SerialName("credit_allowed") val creditAllowed: Boolean = false, @SerialName("special_price") val specialPrice: Double? = null)
@Serializable data class ClientsBoard(val clients: List<ClientRow> = emptyList(), @SerialName("debt_total") val debtTotal: Double = 0.0,
    @SerialName("carrier_total") val carrierTotal: Double = 0.0)
@Serializable data class ClientOrder(val id: String, val code: Long, val status: String, val total: Double = 0.0, val paid: Double = 0.0, val due: Double = 0.0,
    @SerialName("created_at") val createdAt: String)
@Serializable data class ClientPay(val amount: Double, val method: String = "cash", val code: Long? = null, val at: String, val by: String? = null)
@Serializable data class ClientDetail(val id: String, val name: String? = null, @SerialName("client_code") val clientCode: String? = null, val phone: String? = null, val wilaya: String? = null, val commune: String? = null,
    @SerialName("special_price") val specialPrice: Double? = null, @SerialName("credit_allowed") val creditAllowed: Boolean = false,
    val debt: Double = 0.0, val orders: List<ClientOrder> = emptyList(), val payments: List<ClientPay> = emptyList())

private object Book {
    private val db get() = Supa.client.postgrest
    suspend fun suppliers(): SuppliersBoard = db.rpc("dtf_suppliers_board").decodeAs()
    suspend fun supplier(id: String): SupplierDetail = db.rpc("dtf_supplier_detail", buildJsonObject { put("p_supplier", id) }).decodeAs()
    suspend fun saveSupplier(id: String?, name: String, phone: String, address: String, note: String, active: Boolean = true) {
        db.rpc("dtf_supplier_save", buildJsonObject { put("p_id", id); put("p_name", name); put("p_phone", phone); put("p_address", address); put("p_note", note); put("p_active", active) })
    }
    suspend fun purchase(id: String, kind: String, qty: Double, total: Double, paid: Double, length: Double?, label: String?, note: String?) {
        db.rpc("dtf_supplier_purchase", buildJsonObject { put("p_supplier", id); put("p_kind", kind); put("p_qty", qty); put("p_total", total); put("p_paid", paid)
            put("p_length_m", length); put("p_label", label); put("p_note", note) })
    }
    suspend fun paySupplier(id: String, amount: Double, note: String?) { db.rpc("dtf_supplier_pay", buildJsonObject { put("p_supplier", id); put("p_amount", amount); put("p_note", note) }) }
    suspend fun clients(q: String?): ClientsBoard = db.rpc("dtf_clients_board", buildJsonObject { put("p_search", q) }).decodeAs()
    suspend fun client(id: String): ClientDetail = db.rpc("dtf_client_detail", buildJsonObject { put("p_client", id) }).decodeAs()
    suspend fun payDebt(id: String, amount: Double, method: String, note: String?): ClientDetail =
        db.rpc("dtf_client_pay_debt", buildJsonObject { put("p_client", id); put("p_amount", amount); put("p_method", method); put("p_note", note) }).decodeAs()
    suspend fun setPrice(id: String, price: Double?) { db.rpc("dtf_set_client_price", buildJsonObject { put("p_client", id); put("p_price", price) }) }
    suspend fun setCredit(id: String, allowed: Boolean) { db.rpc("dtf_set_credit_allowed", buildJsonObject { put("p_client", id); put("p_allowed", allowed) }) }
}

private fun num(s: String) = s.replace(',', '.').trim().toDoubleOrNull()
private val KINDS = listOf("film" to "فيلم", "ink" to "حبر (لتر)", "powder" to "بودرة (كغ)", "other" to "أخرى")

@Composable
private fun Msg(m: String?) { m?.let { Text(it, color = if (it.startsWith("✓")) Lux.Success else Lux.Danger, style = MaterialTheme.typography.bodySmall) } }

// ---------------- Fournisseurs ----------------
@Composable
fun SuppliersScreen(vm: ProViewModel) {
    val scope = rememberCoroutineScope()
    val ctx = LocalContext.current
    var board by remember { mutableStateOf<SuppliersBoard?>(null) }
    var sel by remember { mutableStateOf<SupplierRow?>(null) }
    var detail by remember { mutableStateOf<SupplierDetail?>(null) }
    var msg by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var reload by remember { mutableIntStateOf(0) }
    var editing by remember { mutableStateOf<SupplierRow?>(null) }
    var buying by remember { mutableStateOf(false) }
    var paying by remember { mutableStateOf(false) }
    LaunchedEffect(reload, vm.tick) {
        try { board = Book.suppliers(); sel = sel?.let { s -> board?.suppliers?.firstOrNull { it.id == s.id } }; sel?.let { detail = Book.supplier(it.id) } }
        catch (e: CancellationException) { throw e } catch (e: Exception) { msg = friendlyError(e) }
    }
    fun run(ok: String, block: suspend () -> Unit) = scope.launch {
        busy = true; msg = try { block(); reload++; "✓ $ok" } catch (e: CancellationException) { throw e } catch (e: Exception) { friendlyError(e) }; busy = false
    }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).imePadding().padding(16.dp, 4.dp, 16.dp, 30.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Msg(msg)
        if (board == null) { Text("جارٍ التحميل…", color = Lux.Muted); return@Column }
        val b = board!!
        LuxCard(Modifier.fillMaxWidth(), highlight = true) {
            Text("ديونك لكل الموردين", color = Lux.Muted, style = MaterialTheme.typography.labelMedium)
            Text(formatDa(b.debtTotal), style = MaterialTheme.typography.headlineSmall, color = if (b.debtTotal > 0) Lux.Danger else Lux.Success, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(8.dp))
            GhostButton("إضافة مورّد", { editing = SupplierRow("", "") }, Modifier.fillMaxWidth(), Icons.Rounded.Add)
        }
        sel?.let { s ->
            LuxCard(Modifier.fillMaxWidth()) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(s.name, style = MaterialTheme.typography.titleLarge)
                        Text(listOfNotNull(s.phone, s.address).joinToString(" · "), color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                    }
                    if (!s.phone.isNullOrBlank()) TextButton(onClick = { runCatching { ctx.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + s.phone))) } }) { Text("اتصال", color = Lux.GoldLight) }
                    TextButton(onClick = { editing = s }) { Text("تعديل", color = Lux.Muted) }
                }
                Text("المشتريات ${formatDa(s.purchased)} · المدفوع ${formatDa(s.paid)}", style = MaterialTheme.typography.bodySmall, color = Lux.Muted)
                Text("الدَّين: " + formatDa(s.debt), fontWeight = FontWeight.Bold, color = if (s.debt > 0) Lux.Danger else Lux.Success)
                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    GoldButton("تسجيل شراء", { buying = true }, Modifier.weight(1f), enabled = !busy, icon = Icons.Rounded.Add)
                    if (s.debt > 0) GhostButton("تسجيل دفعة", { paying = true }, Modifier.weight(1f), Icons.Rounded.Payments, enabled = !busy)
                }
                detail?.history?.forEach { h ->
                    Row(Modifier.fillMaxWidth().padding(top = 6.dp)) {
                        Text(com.mydtf.client.ui.formatDate(h.at) + " · " + if (h.type == "purchase") "شراء " + (KINDS.firstOrNull { it.first == h.kind }?.second ?: h.kind ?: "") + (h.label?.let { " · $it" } ?: "") else "دفعة" + (h.note?.let { " · $it" } ?: ""),
                            style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                        Text(if (h.type == "purchase") formatDa(h.total ?: 0.0) else "− " + formatDa(h.amount ?: 0.0), fontWeight = FontWeight.Bold, color = if (h.type == "purchase") Lux.Ivory else Lux.Success)
                    }
                }
            }
        }
        SectionTitle("الموردون · ${b.suppliers.size}")
        if (b.suppliers.isEmpty()) Text("لا يوجد موردون بعد", color = Lux.Muted)
        b.suppliers.forEach { s ->
            LuxCard(Modifier.fillMaxWidth(), onClick = { sel = s; detail = null; scope.launch { detail = runCatching { Book.supplier(s.id) }.getOrNull() } }, padding = PaddingValues(14.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) { Text(s.name + if (!s.active) " · موقوف" else "", style = MaterialTheme.typography.titleSmall); Text(s.phone ?: "", color = Lux.Muted, style = MaterialTheme.typography.labelSmall) }
                    Text(formatDa(s.debt), color = if (s.debt > 0) Lux.Danger else Lux.Muted, fontWeight = FontWeight.Bold)
                }
            }
        }
    }

    editing?.let { e ->
        var name by remember(e) { mutableStateOf(e.name) }; var phone by remember(e) { mutableStateOf(e.phone ?: "") }
        var addr by remember(e) { mutableStateOf(e.address ?: "") }; var note by remember(e) { mutableStateOf(e.note ?: "") }
        var active by remember(e) { mutableStateOf(e.active) }
        LiquidAlertDialog(onDismissRequest = { editing = null }, containerColor = Lux.Surface, title = { Text(if (e.id.isEmpty()) "مورّد جديد" else "تعديل المورّد") },
            text = { Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                LuxField(name, { name = it }, "الاسم", modifier = Modifier.fillMaxWidth()); LuxField(phone, { phone = it }, "الهاتف", keyboard = KeyboardType.Phone, modifier = Modifier.fillMaxWidth())
                LuxField(addr, { addr = it }, "العنوان", modifier = Modifier.fillMaxWidth()); LuxField(note, { note = it }, "ملاحظة", modifier = Modifier.fillMaxWidth())
                if (e.id.isNotEmpty()) FilterChip(selected = active, onClick = { active = !active }, label = { Text(if (active) "نشِط" else "موقوف") })
            } },
            confirmButton = { TextButton(onClick = { editing = null; run("حُفظ المورّد") { Book.saveSupplier(e.id.ifEmpty { null }, name, phone, addr, note, active) } }) { Text("حفظ", color = Lux.GoldLight) } },
            dismissButton = { TextButton(onClick = { editing = null }) { Text("إلغاء") } })
    }
    if (buying) sel?.let { s ->
        var kind by remember { mutableStateOf("film") }; var qty by remember { mutableStateOf("") }; var len by remember { mutableStateOf("100") }
        var total by remember { mutableStateOf("") }; var paid by remember { mutableStateOf("") }; var label by remember { mutableStateOf("") }; var note by remember { mutableStateOf("") }
        LiquidAlertDialog(onDismissRequest = { buying = false }, containerColor = Lux.Surface, title = { Text("شراء من ${s.name}") },
            text = { Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) { KINDS.forEach { (k, t) -> FilterChip(selected = kind == k, onClick = { kind = k }, label = { Text(t) }) } }
                LuxField(qty, { qty = it }, if (kind == "film") "عدد الرولوات" else "الكمية", keyboard = KeyboardType.Decimal, modifier = Modifier.fillMaxWidth())
                if (kind == "film") LuxField(len, { len = it }, "طول الرولو (م)", keyboard = KeyboardType.Decimal, modifier = Modifier.fillMaxWidth())
                if (kind == "other") LuxField(label, { label = it }, "ماذا اشتريت؟", modifier = Modifier.fillMaxWidth())
                LuxField(total, { total = it }, "المبلغ الإجمالي (دج)", keyboard = KeyboardType.Decimal, modifier = Modifier.fillMaxWidth())
                LuxField(paid, { paid = it }, "المدفوع الآن (دج)", keyboard = KeyboardType.Decimal, modifier = Modifier.fillMaxWidth())
                Text("الباقي يصبح دَيناً عليك. الفيلم والحبر والبودرة تدخل المخزون تلقائياً.", color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
                LuxField(note, { note = it }, "ملاحظة", modifier = Modifier.fillMaxWidth())
            } },
            confirmButton = { TextButton(onClick = {
                val t = num(total); if (t == null) { msg = "اكتب المبلغ"; return@TextButton }
                buying = false
                run("سُجّل الشراء ودخل المخزون") { Book.purchase(s.id, kind, num(qty) ?: 0.0, t, num(paid) ?: 0.0, if (kind == "film") num(len) else null, label.ifBlank { null }, note.ifBlank { null }) }
            }) { Text("تسجيل", color = Lux.GoldLight) } },
            dismissButton = { TextButton(onClick = { buying = false }) { Text("إلغاء") } })
    }
    if (paying) sel?.let { s ->
        var amount by remember { mutableStateOf("%.2f".format(java.util.Locale.US, s.debt)) }; var note by remember { mutableStateOf("") }
        LiquidAlertDialog(onDismissRequest = { paying = false }, containerColor = Lux.Surface, title = { Text("دفعة لـ ${s.name}") },
            text = { Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("الدَّين الحالي ${formatDa(s.debt)}", color = Lux.Muted)
                LuxField(amount, { amount = it }, "المبلغ (دج)", keyboard = KeyboardType.Decimal, modifier = Modifier.fillMaxWidth())
                LuxField(note, { note = it }, "ملاحظة", modifier = Modifier.fillMaxWidth())
            } },
            confirmButton = { TextButton(onClick = { val a = num(amount); if (a == null || a <= 0) { msg = "اكتب المبلغ"; return@TextButton }; paying = false; run("سُجّلت الدفعة") { Book.paySupplier(s.id, a, note.ifBlank { null }) } }) { Text("تأكيد", color = Lux.GoldLight) } },
            dismissButton = { TextButton(onClick = { paying = false }) { Text("إلغاء") } })
    }
}

// ---------------- Clients ----------------
@Composable
fun ClientsScreen(vm: ProViewModel) {
    val scope = rememberCoroutineScope()
    val ctx = LocalContext.current
    var q by remember { mutableStateOf("") }
    var onlyDebt by remember { mutableStateOf(false) }
    var onlyTrusted by remember { mutableStateOf(false) }
    var trustedIds by remember{mutableStateOf(emptyList<String>())}
    val canTrust=vm.role in listOf("admin","manager")
    var trustInfo by remember{mutableStateOf<com.mydtf.client.data.ClientTrustInfo?>(null)}
    var threshold by remember{mutableIntStateOf(10)}
    var editThreshold by remember{mutableStateOf("10")}
    var thresholdDialog by remember{mutableStateOf(false)}
    var board by remember { mutableStateOf<ClientsBoard?>(null) }
    var detail by remember { mutableStateOf<ClientDetail?>(null) }
    var msg by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var reload by remember { mutableIntStateOf(0) }
    var paying by remember { mutableStateOf(false) }
    var price by remember { mutableStateOf("") }
    val admin = vm.role == "admin"
    LaunchedEffect(reload, vm.tick, q) {
        kotlinx.coroutines.delay(300)
        try { board = Book.clients(q.ifBlank { null }); if(canTrust){trustedIds=Pro.trustedClients();threshold=Pro.trustThreshold();};detail = detail?.let { Book.client(it.id) } } catch (e: CancellationException) { throw e } catch (e: Exception) { msg = friendlyError(e) }
    }
    fun run(ok: String, block: suspend () -> Unit) = scope.launch {
        busy = true; msg = try { block(); reload++; "✓ $ok" } catch (e: CancellationException) { throw e } catch (e: Exception) { friendlyError(e) }; busy = false
    }

    LaunchedEffect(detail?.id,reload,vm.tick){trustInfo=null;val id=detail?.id;if(canTrust&&id!=null)try{trustInfo=Pro.clientTrust(id)}catch(e:CancellationException){throw e}catch(e:Exception){msg=friendlyError(e)}}
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).imePadding().padding(16.dp, 4.dp, 16.dp, 30.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Msg(msg)
        val b = board
        LuxCard(Modifier.fillMaxWidth(), highlight = true) {
            Text("ديون الزبائن", color = Lux.Muted, style = MaterialTheme.typography.labelMedium)
            Text(formatDa(b?.debtTotal ?: 0.0), style = MaterialTheme.typography.headlineSmall, color = if ((b?.debtTotal ?: 0.0) > 0) Lux.Danger else Lux.Success, fontWeight = FontWeight.Bold)
            if ((b?.carrierTotal ?: 0.0) > 0) Text("عند Yalidine (دفعها الزبائن ولم تصلك بعد): " + formatDa(b?.carrierTotal ?: 0.0), color = Lux.GoldLight, style = MaterialTheme.typography.bodySmall)
            Spacer(Modifier.height(8.dp))
            LuxField(q, { q = it }, "بحث بالاسم أو الهاتف", modifier = Modifier.fillMaxWidth())
            FilterChip(selected = onlyDebt, onClick = { onlyDebt = !onlyDebt }, label = { Text("عليهم دَين فقط") })
            if(canTrust){FilterChip(selected=onlyTrusted,onClick={onlyTrusted=!onlyTrusted},label={Text("المميّزون فقط ⭐")});Text("الترقية التلقائية بعد $threshold طلبيات مستلمة",color=Lux.Muted);if(admin)GhostButton("تغيير الحد",{editThreshold=threshold.toString();thresholdDialog=true},enabled=!busy)}
        }
        detail?.let { d ->
            LuxCard(Modifier.fillMaxWidth()) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text((if(d.id in trustedIds)"⭐ " else "")+(d.name?:""), style = MaterialTheme.typography.titleLarge)
                        Text(listOfNotNull(d.phone, d.wilaya, d.commune).joinToString(" · "), color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                    }
                    if (!d.phone.isNullOrBlank()) TextButton(onClick = { runCatching { ctx.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + d.phone))) } }) { Text("اتصال", color = Lux.GoldLight) }
                }
                if(canTrust){Row(verticalAlignment=Alignment.CenterVertically){Text("زبون مميّز ⭐",modifier=Modifier.weight(1f));Switch(checked=d.id in trustedIds,onCheckedChange={v->run("تم التحديث"){Pro.setTrusted(d.id,v)}},enabled=!busy&&trustInfo!=null)};trustInfo?.let{t->Text("${t.delivered} / ${t.threshold} طلبيات مستلمة",color=Lux.GoldLight);Text(when(t.mode){"manual_on"->"مفعّل يدوياً";"manual_off"->"متوقف يدوياً — لن يشتغل تلقائياً";else->if(t.trusted)"مفعّل تلقائياً" else "بانتظار الترقية التلقائية"},color=Lux.Muted);if(t.mode!="auto")GhostButton("العودة للنظام التلقائي",{run("تم التحديث"){Pro.resetTrust(d.id)}},enabled=!busy) else if(!t.trusted)GhostButton("منع الترقية التلقائية",{run("تم التحديث"){Pro.setTrusted(d.id,false)}},enabled=!busy)}}
                Text("الدَّين: " + formatDa(d.debt), fontWeight = FontWeight.Bold, color = if (d.debt > 0) Lux.Danger else Lux.Success)
                if (d.debt > 0) GoldButton("تسجيل تسديد دَين", { paying = true }, Modifier.fillMaxWidth().padding(top = 6.dp), enabled = !busy, icon = Icons.Rounded.Payments)
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 6.dp)) {
                    Text(if (d.creditAllowed) "مسموح له بالدَّين" else "غير مسموح له بالدَّين", color = if (d.creditAllowed) Lux.Success else Lux.Muted, modifier = Modifier.weight(1f))
                    if (admin) TextButton(onClick = { run("تم التحديث") { Book.setCredit(d.id, !d.creditAllowed) } }) { Text(if (d.creditAllowed) "إلغاء الإذن" else "السماح بالدَّين", color = Lux.GoldLight) }
                }
                ClientServicePrices(d.id)
                if (canTrust) ClientPasswordButton(d.id, d.name, d.phone)
                SectionTitle("الطلبيات · ${d.orders.size}")
                d.orders.forEach { o ->
                    Row(Modifier.fillMaxWidth().padding(top = 4.dp)) {
                        Text("#${o.code} · " + com.mydtf.client.ui.formatDate(o.createdAt) + " · " + (STATUS_AR[o.status] ?: o.status), style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f))
                        Text(formatDa(o.total) + if (o.due > 0 && o.status == "delivered") " · باقي " + formatDa(o.due) else "", style = MaterialTheme.typography.bodySmall,
                            color = if (o.due > 0 && o.status == "delivered") Lux.Danger else Lux.Ivory)
                    }
                }
                if (d.payments.isNotEmpty()) {
                    SectionTitle("الدفعات")
                    d.payments.forEach { p -> Row(Modifier.fillMaxWidth()) { Text(com.mydtf.client.ui.formatDate(p.at) + " · #${p.code ?: ""}" + (p.by?.let { " · $it" } ?: ""), style = MaterialTheme.typography.bodySmall, modifier = Modifier.weight(1f)); Text(formatDa(p.amount), fontWeight = FontWeight.Bold) } }
                }
                TextButton(onClick = { detail = null }) { Text("إغلاق", color = Lux.Muted) }
            }
        }
        val list = b?.clients.orEmpty().filter { (!onlyDebt || it.debt > 0)&&(!onlyTrusted||it.id in trustedIds) }
        SectionTitle("الزبائن · ${list.size}")
        if (b == null) Text("جارٍ التحميل…", color = Lux.Muted)
        list.forEach { c ->
            LuxCard(Modifier.fillMaxWidth(), onClick = { price = c.specialPrice?.let { "%.0f".format(java.util.Locale.US, it) } ?: ""; scope.launch { detail = runCatching { Book.client(c.id) }.getOrNull() } }, padding = PaddingValues(14.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text((if(c.id in trustedIds)"⭐ " else "")+listOfNotNull(c.clientCode, c.name).joinToString(" · "), style = MaterialTheme.typography.titleSmall)
                        Text((c.phone ?: "") + " · ${c.orders} طلبية · " + formatDa(c.spent), color = Lux.Muted, style = MaterialTheme.typography.labelSmall)
                    }
                    if (c.debt > 0) Text(formatDa(c.debt), color = Lux.Danger, fontWeight = FontWeight.Bold)
                }
            }
        }
    }

    if(thresholdDialog)LiquidAlertDialog(onDismissRequest={thresholdDialog=false},title={Text("عدد الطلبيات للترقية")},text={Column{Text("الزبائن المميّزون يحتفظون بامتيازهم.");LuxField(editThreshold,{editThreshold=it.filter(Char::isDigit).take(4)},"عدد الطلبيات")}},confirmButton={TextButton(enabled=editThreshold.toIntOrNull()?.let{it in 1..1000}==true&&!busy,onClick={val n=editThreshold.toIntOrNull()?:return@TextButton;thresholdDialog=false;run("حُفظ الحد"){Pro.setTrustThreshold(n)}}){Text("حفظ")}},dismissButton={TextButton(onClick={thresholdDialog=false}){Text("إلغاء")}})
    if (paying) detail?.let { d ->
        var amount by remember { mutableStateOf("%.2f".format(java.util.Locale.US, d.debt)) }
        var method by remember { mutableStateOf("cash") }
        var note by remember { mutableStateOf("") }
        LiquidAlertDialog(onDismissRequest = { paying = false }, containerColor = Lux.Surface, title = { Text("تسديد دَين ${d.name ?: ""}") },
            text = { Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("الدَّين ${formatDa(d.debt)} — يوزَّع على أقدم الطلبيات أولاً.", color = Lux.Muted)
                LuxField(amount, { amount = it }, "المبلغ (دج)", keyboard = KeyboardType.Decimal, modifier = Modifier.fillMaxWidth())
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) { listOf("cash" to "نقداً", "transfer" to "تحويل", "other" to "أخرى").forEach { (k, t) -> FilterChip(selected = method == k, onClick = { method = k }, label = { Text(t) }) } }
                LuxField(note, { note = it }, "ملاحظة", modifier = Modifier.fillMaxWidth())
            } },
            confirmButton = { TextButton(onClick = {
                val a = num(amount); if (a == null || a <= 0) { msg = "اكتب المبلغ"; return@TextButton }
                paying = false; run("سُجّل التسديد") { detail = Book.payDebt(d.id, a, method, note.ifBlank { null }) }
            }) { Text("تأكيد", color = Lux.GoldLight) } },
            dismissButton = { TextButton(onClick = { paying = false }) { Text("إلغاء") } })
    }
}

private val STATUS_AR = mapOf("new" to "جديدة", "rejected" to "مرفوضة", "in_design" to "في التصميم", "ready_to_print" to "تنتظر الطباعة", "printing" to "في الطباعة",
    "printed" to "مطبوعة", "ready_pickup" to "جاهزة للاستلام", "shipped" to "في التوصيل", "delivered" to "مسلّمة", "cancelled" to "ملغاة")

@Suppress("unused") private val unusedCall = Icons.Rounded.Call
