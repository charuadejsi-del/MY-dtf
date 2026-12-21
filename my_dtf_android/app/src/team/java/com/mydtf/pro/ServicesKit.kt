package com.mydtf.pro

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.TextButton
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.mydtf.client.data.Supa
import com.mydtf.client.ui.components.GhostButton
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.components.LuxField
import com.mydtf.client.ui.components.SectionTitle
import com.mydtf.client.ui.theme.Lux
import com.mydtf.core.formatDa
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.postgrest.query.Order as SortOrder
import kotlinx.coroutines.launch
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import android.os.SystemClock
import com.mydtf.client.BuildConfig
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put

/** Service d'impression (DTF, UV DTF, UV DTF TPU…). DTF garde les prix de « الأسعار » et le prix spécial client. */
@Serializable
data class SvcRow(
    val id: String,
    val name: String,
    val description: String? = null,
    val icon: String? = null,
    @SerialName("price_per_meter") val pricePerMeter: Double = 0.0,
    @SerialName("min_order_amount") val minOrderAmount: Double = 0.0,
    @SerialName("price_tiers") val priceTiers: List<SvcTier> = emptyList(),
    val active: Boolean = true,
    val sort: Int = 0,
    @SerialName("has_material") val hasMaterial: Boolean = false,
    @SerialName("cut_mode") val cutMode: String = "none",
    @SerialName("cut_fee") val cutFee: Double = 0.0,
)
@Serializable data class SvcTier(@SerialName("min_m") val minM: Double, val price: Double)
@Serializable data class MachineSvc(val id: String, val name: String = "", @SerialName("service_id") val serviceId: String? = null, val services: List<String> = emptyList())
@Serializable data class OptColor(val id: Int, val name: String, val hex: String = "#000000", val active: Boolean = true, val sort: Int = 0)

/** Cache partagé : services, service de chaque machine, service de chaque commande en cours. */
object Svc {
    private val sb get() = Supa.client
    var list by mutableStateOf<List<SvcRow>>(emptyList()); private set
    var machines by mutableStateOf<List<MachineSvc>>(emptyList()); private set
    var orders by mutableStateOf<Map<String, String>>(emptyMap()); private set
    fun name(id: String?): String = list.firstOrNull { it.id == (id ?: "dtf") }?.name ?: (id ?: "DTF")
    fun ofOrder(orderId: String): String = orders[orderId] ?: "dtf"
    fun ofMachine(machineId: String?): String = machines.firstOrNull { it.id == machineId }?.serviceId ?: "dtf"
    var colors by mutableStateOf<List<OptColor>>(emptyList()); private set
    /** Tous les services d'une machine (principal inclus). */
    fun servicesOf(machineId: String?): List<String> = machines.firstOrNull { it.id == machineId }?.let { (listOfNotNull(it.serviceId) + it.services).distinct() } ?: listOf("dtf")
    fun can(machineId: String?, service: String?): Boolean = (service ?: "dtf") in servicesOf(machineId)
    // Admin flavor only. Machine mappings and order services remain on the original live read path.
    private val displayMutex=Mutex()
    private var displayOwner: String?=null
    private var displayRole: String?=null
    private var displayEpoch=0L
    private var displayRevision=0L
    private var displayUsed=false
    private var servicesAt:Long?=null
    private var colorsAt:Long?=null
    private val mappingMutex=Mutex()
    private var machineAt:Long?=null
    private var ordersAt:Long?=null
    private var mappingRevision=0L
    fun invalidateMappings(machines:Boolean=false,orders:Boolean=false){if(BuildConfig.ADMIN){mappingRevision++;if(machines)machineAt=null;if(orders)ordersAt=null}}
    fun setSession(owner:String?,role:String?){
        if(!BuildConfig.ADMIN || (owner==displayOwner && role==displayRole))return
        displayOwner=owner;displayRole=role;displayEpoch++;displayUsed=false;invalidateDisplay();invalidateMappings(machines=true,orders=true)
        list=emptyList();colors=emptyList();machines=emptyList();orders=emptyMap()
    }
    fun invalidateDisplay(section:String?=null){if(BuildConfig.ADMIN){displayRevision++;if(section==null||section=="services")servicesAt=null;if(section==null||section=="colors")colorsAt=null}}
    private fun fresh(at:Long?)=at!=null && SystemClock.elapsedRealtime()-at<300_000L
    private fun current(owner:String,epoch:Long)=displayOwner==owner && Pro.uid==owner && displayEpoch==epoch
    suspend fun loadDisplay(force:Boolean=false,onlyUsed:Boolean=false,section:String?=null){
        if(!BuildConfig.ADMIN||(onlyUsed&&!displayUsed))return
        val owner=displayOwner?:return
        val epoch=displayEpoch
        if(force)invalidateDisplay(section)
        displayMutex.withLock {
            if(!current(owner,epoch))return@withLock
            while(current(owner,epoch)){
                val revision=displayRevision
                if((section==null||section=="services")&&!fresh(servicesAt)){
                    try{
                        val rows=sb.from("dtf_services").select{order("sort",SortOrder.ASCENDING)}.decodeList<SvcRow>()
                        if(current(owner,epoch)&&revision==displayRevision){list=rows;servicesAt=SystemClock.elapsedRealtime()}
                    }catch(e:CancellationException){throw e}catch(_:Exception){}
                }
                if((section==null||section=="colors")&&!fresh(colorsAt)){
                    try{
                        val rows=sb.from("dtf_option_colors").select{order("sort",SortOrder.ASCENDING)}.decodeList<OptColor>()
                        if(current(owner,epoch)&&revision==displayRevision){colors=rows;colorsAt=SystemClock.elapsedRealtime()}
                    }catch(e:CancellationException){throw e}catch(_:Exception){}
                }
                if(revision==displayRevision)break
            }
        }
    }
    suspend fun load(force:Boolean=false) {
        if(!BuildConfig.ADMIN){
            runCatching { list = sb.from("dtf_services").select { order("sort", SortOrder.ASCENDING) }.decodeList() }
            runCatching { machines = sb.from("dtf_machines").select(Columns.list("id", "name", "service_id", "services")).decodeList() }
            runCatching { colors = sb.from("dtf_option_colors").select { order("sort", SortOrder.ASCENDING) }.decodeList() }
            loadOrders()
            return
        }
        val owner=displayOwner?:return;val epoch=displayEpoch
        displayUsed=true;loadDisplay(force)
        if(!current(owner,epoch))return
        if(force){invalidateMappings(machines=true,orders=true);if(AdminSharedReads.enabled())AdminSharedReads.invalidateBindings()}
        mappingMutex.withLock {
            if(!current(owner,epoch))return@withLock
            val rev=mappingRevision
            if(displayRole!="admin"||!fresh(machineAt)){
                try{
                    val rows=if(AdminSharedReads.enabled())sharedAdminBindings().map{MachineSvc(it.id,it.name,it.serviceId,it.services)} else sb.from("dtf_machines").select(Columns.list("id","name","service_id","services")).decodeList<MachineSvc>()
                    if(current(owner,epoch)&&rev==mappingRevision){machines=rows;machineAt=SystemClock.elapsedRealtime()}
                }catch(e:CancellationException){throw e}catch(_:Exception){}
            }
        }
        if(current(owner,epoch))loadOrders()
    }
    suspend fun loadOrders() {
        if(!BuildConfig.ADMIN){
            runCatching {
                val o=sb.postgrest.rpc("dtf_work_services").decodeAs<JsonObject>()
                orders=o.mapValues{it.value.jsonPrimitive.content}
            }
            return
        }
        val owner=displayOwner?:return;val epoch=displayEpoch
        mappingMutex.withLock{
            if(!current(owner,epoch))return@withLock
            if(displayRole=="admin"&&ordersAt?.let{SystemClock.elapsedRealtime()-it in 0L until 30_000L}==true)return@withLock
            val rev=mappingRevision
            try{
                val o=sb.postgrest.rpc("dtf_work_services").decodeAs<JsonObject>()
                if(current(owner,epoch)&&rev==mappingRevision){orders=o.mapValues{it.value.jsonPrimitive.content};ordersAt=SystemClock.elapsedRealtime()}
            }catch(e:CancellationException){throw e}catch(_:Exception){}
        }
    }
    suspend fun save(v: SvcRow) {
        sb.from("dtf_services").update(buildJsonObject {
            put("name", v.name); put("icon", v.icon); put("description", v.description); put("active", v.active)
            put("price_per_meter", v.pricePerMeter); put("min_order_amount", v.minOrderAmount)
            put("price_tiers", JsonArray(v.priceTiers.sortedBy { it.minM }.map { t -> buildJsonObject { put("min_m", t.minM); put("price", t.price) } }))
        }) { filter { eq("id", v.id) } }
        load(force=true)
    }
    suspend fun setMachineServices(machine: String, services: List<String>) {
        sb.postgrest.rpc("dtf_set_machine_services", buildJsonObject { put("p_machine", machine); put("p_services", JsonArray(services.map { JsonPrimitive(it) })) })
        load(force=true)
    }
    suspend fun saveOptions(service: String, hasMaterial: Boolean, cutMode: String, cutFee: Double) {
        sb.postgrest.rpc("dtf_service_options_save", buildJsonObject { put("p_service", service); put("p_has_material", hasMaterial); put("p_cut_mode", cutMode); put("p_cut_fee", cutFee) })
        load(force=true)
    }
    suspend fun saveColor(id: Int?, name: String, hex: String, active: Boolean, sort: Int) {
        sb.postgrest.rpc("dtf_option_color_save", buildJsonObject { put("p_id", id); put("p_name", name); put("p_hex", hex); put("p_active", active); put("p_sort", sort) })
        load(force=true)
    }
    suspend fun setMachine(machine: String, service: String) {
        sb.postgrest.rpc("dtf_set_machine_service", buildJsonObject { put("p_machine", machine); put("p_service", service) })
        load(force=true)
    }
}

private fun parseTiers(s: String): List<SvcTier> = s.split(',', '\n', '؛', ';').mapNotNull { part ->
    val p = part.split(':', '=').map { it.trim().replace(',', '.') }
    if (p.size == 2) { val a = p[0].toDoubleOrNull(); val b = p[1].toDoubleOrNull(); if (a != null && b != null && a > 0 && b > 0) SvcTier(a, b) else null } else null
}

/** Réglages (application Admin) : services et machine de chaque service. */
@Composable
fun ServicesSettingsCard() {
    val scope = rememberCoroutineScope()
    var msg by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { Svc.load() }
    fun go(block: suspend () -> String) = scope.launch { busy = true; msg = runCatching { block() }.getOrElse { it.message }; busy = false }
    LuxCard(Modifier.fillMaxWidth()) {
        SectionTitle("الخدمات")
        Text("ما يختاره الزبون عند «طلبية جديدة» — لكل خدمة سعر المتر الخاص بها. أسعار DTF تُضبط في «الأسعار».", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
        Svc.list.forEach { v ->
            key(v.id) {
                var name by remember(v) { mutableStateOf(v.name) }
                var icon by remember(v) { mutableStateOf(v.icon.orEmpty()) }
                var desc by remember(v) { mutableStateOf(v.description.orEmpty()) }
                var price by remember(v) { mutableStateOf(if (v.pricePerMeter > 0) "%.0f".format(v.pricePerMeter) else "") }
                var min by remember(v) { mutableStateOf(if (v.minOrderAmount > 0) "%.0f".format(v.minOrderAmount) else "") }
                var tiers by remember(v) { mutableStateOf(v.priceTiers.joinToString(", ") { "%.0f:%.0f".format(it.minM, it.price) }) }
                var active by remember(v) { mutableStateOf(v.active) }
                Spacer(Modifier.height(10.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("${v.icon.orEmpty()} ${v.name}".trim(), style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f))
                    Text("مفعّلة", color = Lux.Muted, style = MaterialTheme.typography.bodySmall); Checkbox(active, { active = it })
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    LuxField(icon, { icon = it.take(4) }, "أيقونة", Modifier.weight(0.3f))
                    LuxField(name, { name = it }, "الاسم", Modifier.weight(0.7f))
                }
                LuxField(desc, { desc = it }, "وصف قصير يراه الزبون")
                if (v.id != "dtf") {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        LuxField(price, { price = it.filter { c -> c.isDigit() || c == '.' } }, "سعر المتر (دج)", Modifier.weight(1f), keyboard = KeyboardType.Number)
                        LuxField(min, { min = it.filter { c -> c.isDigit() || c == '.' } }, "الحد الأدنى (دج)", Modifier.weight(1f), keyboard = KeyboardType.Number)
                    }
                    LuxField(tiers, { tiers = it }, "الجملة: أمتار:سعر (مثلاً 10:320, 50:300)")
                }
                GhostButton("حفظ ${v.name}", {
                    val p = price.toDoubleOrNull() ?: 0.0
                    if (v.id != "dtf" && active && p <= 0) msg = "ضع سعر المتر قبل تفعيل ${v.name}"
                    else go { Svc.save(v.copy(name = name.trim().ifEmpty { v.id }, icon = icon.ifBlank { null }, description = desc.ifBlank { null }, active = active,
                        pricePerMeter = if (v.id == "dtf") v.pricePerMeter else p, minOrderAmount = if (v.id == "dtf") v.minOrderAmount else (min.toDoubleOrNull() ?: 0.0),
                        priceTiers = if (v.id == "dtf") v.priceTiers else parseTiers(tiers))); "حُفظت ${name.trim()}" }
                }, Modifier.fillMaxWidth().padding(top = 4.dp), enabled = !busy)
                if (v.id != "dtf" && v.pricePerMeter > 0) Text("مثال: 2 م = ${formatDa(maxOf(2 * v.pricePerMeter, v.minOrderAmount))}", color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                var hasMat by remember(v) { mutableStateOf(v.hasMaterial) }
                var cutMode by remember(v) { mutableStateOf(v.cutMode) }
                var cutFee by remember(v) { mutableStateOf(if (v.cutFee > 0) "%.0f".format(v.cutFee) else "") }
                Row(verticalAlignment = Alignment.CenterVertically) { Checkbox(hasMat, { hasMat = it }); Text("يختار الزبون المادة واللون", style = MaterialTheme.typography.bodySmall) }
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("القصّ:", style = MaterialTheme.typography.bodySmall)
                    listOf("none" to "بدون", "free_single" to "مجاني — لوجو واحد", "paid" to "مدفوع").forEach { (k, t) -> ShipChip(t, cutMode == k) { cutMode = k } }
                }
                if (cutMode == "paid") LuxField(cutFee, { cutFee = it.filter { c -> c.isDigit() || c == '.' } }, "سعر القصّ للطلبية (دج)", keyboard = KeyboardType.Number)
                GhostButton("حفظ خيارات ${v.name}", { go { Svc.saveOptions(v.id, hasMat, cutMode, if (cutMode == "paid") cutFee.toDoubleOrNull() ?: 0.0 else 0.0); "حُفظت خيارات ${v.name}" } }, Modifier.fillMaxWidth(), enabled = !busy)
            }
        }
        if (Svc.machines.isNotEmpty() && Svc.list.size > 1) {
            Spacer(Modifier.height(12.dp))
            Text("خدمات كل آلة (يمكن اختيار أكثر من خدمة)", style = MaterialTheme.typography.titleSmall)
            Svc.machines.forEach { m ->
                val cur = Svc.servicesOf(m.id)
                Row(Modifier.padding(top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(m.name, modifier = Modifier.weight(0.35f), style = MaterialTheme.typography.bodySmall)
                    Row(Modifier.weight(0.65f).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        Svc.list.forEach { v -> ShipChip(v.name, v.id in cur) {
                            val next = if (v.id in cur) cur - v.id else cur + v.id
                            if (!busy) { if (next.isEmpty()) msg = "اختر خدمة واحدة على الأقل" else go { Svc.setMachineServices(m.id, next); "${m.name}: " + next.joinToString(" + ") { Svc.name(it) } } }
                        } }
                    }
                }
            }
        }
        Spacer(Modifier.height(12.dp))
        Text("ألوان الأوتوكولون", style = MaterialTheme.typography.titleSmall)
        Svc.colors.forEach { c ->
            key("c${c.id}") {
                var cn by remember(c) { mutableStateOf(c.name) }
                Row(Modifier.padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(18.dp).clip(CircleShape).background(runCatching { Color(android.graphics.Color.parseColor(c.hex)) }.getOrDefault(Color.Gray)))
                    Spacer(Modifier.width(6.dp))
                    LuxField(cn, { cn = it }, "الاسم", Modifier.weight(1f))
                    Checkbox(c.active, { a -> go { Svc.saveColor(c.id, cn, c.hex, a, c.sort); if (a) "✓ $cn متوفر" else "أُوقف $cn" } })
                    TextButton(onClick = { go { Svc.saveColor(c.id, cn, c.hex, c.active, c.sort); "حُفظ $cn" } }, enabled = !busy) { Text("حفظ") }
                }
            }
        }
        var newColor by remember { mutableStateOf("") }
        Row(verticalAlignment = Alignment.CenterVertically) {
            LuxField(newColor, { newColor = it }, "لون جديد", Modifier.weight(1f))
            TextButton(onClick = { if (newColor.isNotBlank()) go { Svc.saveColor(null, newColor.trim(), "#888888", true, Svc.colors.size + 1); newColor = ""; "أُضيف اللون" } }, enabled = !busy) { Text("+ إضافة") }
        }
        msg?.let { Text(it, color = Lux.GoldLight, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 6.dp)) }
    }
}
