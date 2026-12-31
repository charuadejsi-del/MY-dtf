package com.mydtf.pro

import com.mydtf.client.data.Supa
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.providers.builtin.Email
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Order as SortOrder
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.realtime.PostgresAction
import io.github.jan.supabase.realtime.channel
import io.github.jan.supabase.realtime.postgresChangeFlow
import io.github.jan.supabase.realtime.realtime
import io.github.jan.supabase.storage.storage
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlin.time.Duration.Companion.hours

internal enum class ProRefresh { MACHINES, ORDERS, CHAT, SETTINGS, SUPPLIES, SERVICES, COLORS, OPERATIONAL, POLL, ALL }

// ---------------- Modèles (équipe) ----------------

@Serializable
data class StaffMe(
    val id: String,
    val role: String,
    @SerialName("full_name") val fullName: String = "",
    val active: Boolean = true,
)

@Serializable
data class StaffLite(val id: String, val role: String, @SerialName("full_name") val fullName: String = "", val active: Boolean = true)

@Serializable
data class PinStatus(
    @SerialName("has_pin") val hasPin: Boolean,
    @SerialName("clocked_in") val clockedIn: Boolean,
    val since: String? = null,
    @SerialName("work_end") val workEnd: String? = null,
)

@Serializable
data class Attendance(@SerialName("clock_in") val clockIn: String? = null, @SerialName("clock_out") val clockOut: String? = null, val minutes: Int? = null)

@Serializable
data class ProductionFile(val id:String,val version:Int,val kind:String,val name:String,val size:Long,val state:String,val downloaded:Boolean=false,val host:String?=null,val reason:String?=null)
@Serializable
data class ProductionWorkflow(val active:Boolean=false,val files:List<ProductionFile> = emptyList())

@Serializable
data class WorkOrder(
    val id: String,
    val code: Long,
    val status: String,
    @SerialName("billed_meters") val billedMeters: Double = 0.0,
    @SerialName("estimated_length_cm") val estimatedLengthCm: Double = 0.0,
    @SerialName("final_length_cm") val finalLengthCm: Double? = null,
    @SerialName("client_note") val clientNote: String? = null,
    @SerialName("delivery_mode") val deliveryMode: String = "pickup",
    @SerialName("designer_id") val designerId: String? = null,
    @SerialName("printer_id") val printerId: String? = null,
    @SerialName("machine_id") val machineId: String? = null,
    @SerialName("print_started_at") val printStartedAt: String? = null,
    @SerialName("created_at") val createdAt: String,
    @SerialName("updated_at") val updatedAt: String,
    @SerialName("client_name") val clientName: String? = null,
    @SerialName("order_kind") val orderKind: String = "design",
    @SerialName("return_reason") val returnReason: String? = null,
    @SerialName("needs_confirmation") val needsConfirmation:Boolean=false,
    val trusted:Boolean=false,
    @SerialName("can_confirm") val canConfirm:Boolean=false,
    @SerialName("confirmation_has_files") val confirmationHasFiles:Boolean?=null,
    @SerialName("client_phone") val clientPhone:String?=null,
    @SerialName("client_code") val clientCode:String?=null,
    @SerialName("confirmation_total") val confirmationTotal:Double?=null,
    @SerialName("service_id") val serviceId:String?=null,
    @SerialName("confirmed_at") val confirmedAt:String?=null,
    @SerialName("confirmed_name") val confirmedName:String?=null,
    val bins: BinInfo?=null,
    @SerialName("opt_label") val optLabel:String?=null,
    @SerialName("opt_cut") val optCut:Boolean=false,
    @SerialName("cut_done_at") val cutDoneAt:String?=null,
    @SerialName("claimed_at") val claimedAt:String?=null,
    val production: ProductionProgress? = null,
)

/** Production suivie (SMART PRODUCTION) : mètres acceptés / objectif, reste, temps des tirages. */
@Serializable data class ProductionProgress(
    val enabled: Boolean? = null,
    @SerialName("accepted_m") private val acceptedRaw: Double? = null,
    @SerialName("target_m") private val targetRaw: Double? = null,
    @SerialName("remaining_m") private val remainingRaw: Double? = null,
    @SerialName("elapsed_seconds") private val elapsedRaw: Double? = null,
    private val pending: Int? = null,
    val ready: Boolean? = null,
) {
    val on get() = enabled == true
    val acceptedM get() = acceptedRaw ?: 0.0
    val targetM get() = targetRaw ?: 0.0
    val remainingM get() = remainingRaw ?: (targetM - acceptedM).coerceAtLeast(0.0)
    val elapsedSeconds get() = elapsedRaw ?: 0.0
    val pendingRuns get() = pending ?: 0
    val fraction get() = if (targetM > 0) (acceptedM / targetM).coerceIn(0.0, 1.0) else 0.0
}

/** Commande complète (gérant / administrateur — prix visibles). */
@Serializable
data class MgrOrder(
    val id: String,
    val code: Long,
    val status: String,
    @SerialName("client_id") val clientId: String,
    @SerialName("billed_meters") val billedMeters: Double = 0.0,
    @SerialName("print_amount") val printAmount: Double = 0.0,
    @SerialName("delivery_fee") val deliveryFee: Double = 0.0,
    @SerialName("delivery_mode") val deliveryMode: String = "pickup",
    @SerialName("estimated_length_cm") val estimatedLengthCm: Double = 0.0,
    @SerialName("client_note") val clientNote: String? = null,
    @SerialName("ship_name") val shipName: String? = null,
    @SerialName("ship_phone") val shipPhone: String? = null,
    @SerialName("ship_wilaya") val shipWilaya: String? = null,
    @SerialName("ship_commune") val shipCommune: String? = null,
    @SerialName("ship_address") val shipAddress: String? = null,
    @SerialName("ship_wilaya_code") val shipWilayaCode: Int? = null,
    @SerialName("amount_paid") val amountPaid: Double = 0.0,
    val carrier: String? = null,
    @SerialName("tracking_number") val trackingNumber: String? = null,
    @SerialName("ship_status") val shipStatus: String? = null,
    @SerialName("ship_status_raw") val shipStatusRaw: String? = null,
    @SerialName("ship_cod") val shipCod: Double? = null,
    @SerialName("machine_id") val machineId: String? = null,
    @SerialName("industrial_priority") val priority: Int = 0,
    @SerialName("designer_id") val designerId: String? = null,
    // Livraison Yalidine / livreurs de l'atelier, bon et boîte de retrait
    @SerialName("ship_attempts") val shipAttempts: Int = 0,
    @SerialName("ship_reason") val shipReason: String? = null,
    @SerialName("ship_label_url") val shipLabelUrl: String? = null,
    @SerialName("ship_fee") val shipFee: Double? = null,
    @SerialName("ship_events") val shipEvents: kotlinx.serialization.json.JsonArray? = null,
    @SerialName("courier_id") val courierId: String? = null,
    @SerialName("courier_state") val courierState: String? = null,
    @SerialName("slip_printed_at") val slipPrintedAt: String? = null,
    @SerialName("box_state") val boxState: String? = null,
    @SerialName("pickup_code") val pickupCode: String? = null,
    @SerialName("service_id") val serviceId: String? = null,
    @SerialName("order_source") val orderSource:String="app",
    @SerialName("order_type") val orderType:String="print",
    @SerialName("promised_at") val promisedAt:String?=null,
    @SerialName("press_qty_done") val pressQtyDone:Int=0,
    @SerialName("press_qty_total") val pressQtyTotal:Int=0,
    @SerialName("needs_confirmation") val needsConfirmation:Boolean=false,
    @SerialName("confirmed_at") val confirmedAt:String?=null,
    @SerialName("confirmed_by") val confirmedBy:String?=null,
    @SerialName("opt_label") val optLabel:String?=null,
    @SerialName("opt_cut") val optCut:Boolean=false,
    @SerialName("cut_done_at") val cutDoneAt:String?=null,
    @SerialName("cut_fee_applied") val cutFeeApplied:Double=0.0,
    @SerialName("claimed_at") val claimedAt:String?=null,
    @SerialName("printer_id") val printerId:String?=null,
    @SerialName("created_at") val createdAt: String,
    @SerialName("updated_at") val updatedAt: String,
    val client: ClientPhoneRef? = null,
) {
    /** رقم هاتف الزبون للاتصال المباشر : رقم التوصيل إن وُجد وإلا رقم حسابه. */
    val clientPhone: String? get() = shipPhone?.takeIf { it.isNotBlank() } ?: client?.phone
}

@Serializable
data class ClientPhoneRef(val phone: String? = null)

@Serializable
data class Img(
    @SerialName("storage_path") val storagePath: String,
    @SerialName("thumb_path") val thumbPath: String? = null,
    @SerialName("width_cm") val widthCm: Double,
    @SerialName("height_cm") val heightCm: Double,
    val quantity: Int,
    val storage: String = "supabase",
    @SerialName("file_name") val fileName: String? = null,
    @SerialName("file_size") val fileSize: Long? = null,
    @SerialName("pc_path") val pcPath: String? = null,
    @SerialName("pc_host") val pcHost: String? = null,
    @SerialName("r2_deleted_at") val r2DeletedAt: String? = null,
) {
    val isReady: Boolean get() = storage == "r2"
    val ext: String get() = (fileName ?: storagePath).substringAfterLast('.', "").uppercase()
}

@Serializable
data class Machine(
    val id: String,
    val code: Long = 0,
    val name: String,
    @SerialName("width_cm") val widthCm: Double = 60.0,
    val model: String? = null,
    val status: String = "idle",
    @SerialName("status_note") val statusNote: String? = null,
    @SerialName("status_since") val statusSince: String? = null,
    val active: Boolean = true,
    @SerialName("operator_name") val operatorName: String? = null,
    @SerialName("roll_code") val rollCode: Long? = null,
    @SerialName("roll_remaining") val rollRemaining: Double? = null,
    @SerialName("roll_length") val rollLength: Double? = null,
    @SerialName("alert_m") val alertM: Double? = null,
    @SerialName("job_id") val jobId: String? = null,
    @SerialName("job_code") val jobCode: Long? = null,
    @SerialName("job_meters") val jobMeters: Double? = null,
    @SerialName("job_started") val jobStarted: String? = null,
    @SerialName("meters_today") val metersToday: Double = 0.0,
    @SerialName("waste_today") val wasteToday: Double = 0.0,
    @SerialName("meters_7d") val meters7d: Double = 0.0,
)

@Serializable
data class Conversation(
    @SerialName("client_id") val clientId: String,
    @SerialName("full_name") val fullName: String? = null,
    val phone: String? = null,
    @SerialName("last_at") val lastAt: String? = null,
    @SerialName("last_body") val lastBody: String? = null,
    val unread: Int = 0,
)

@Serializable
data class Msg(
    val id: Long,
    @SerialName("client_id") val clientId: String,
    @SerialName("from_staff") val fromStaff: Boolean,
    val body: String,
    @SerialName("created_at") val createdAt: String,
    @SerialName("read_by_staff") val readByStaff:Boolean=false,
)

@Serializable
data class Supply(val kind: String, val stock: Double, val alert: Double)

@Serializable
data class ShopState(@SerialName("is_open") val isOpen: Boolean = true, @SerialName("open_note") val openNote: String? = null, @SerialName("price_per_meter") val pricePerMeter: Double = 1400.0)

@Serializable
data class UnlinkedJob(@SerialName("machine_id") val machineId: String, val machine: String? = null, @SerialName("printer_key") val printerKey: String,
    @SerialName("job_name") val jobName: String, val activity: String? = null)

// ---------------- Comptoir (retrait à l'atelier) ----------------
@Serializable
data class CounterPayment(val id: Long, val amount: Double, val method: String = "cash", val note: String? = null,
    @SerialName("created_at") val createdAt: String, val by: String? = null)

@Serializable
data class CounterCard(
    val id: String, val code: Long, val status: String,
    @SerialName("pickup_code") val pickupCode: String? = null,
    @SerialName("pickup_label_at") val pickupLabelAt: String? = null,
    @SerialName("billed_meters") val billedMeters: Double = 0.0,
    val total: Double = 0.0, val paid: Double = 0.0, val remaining: Double = 0.0,
    @SerialName("client_note") val clientNote: String? = null,
    @SerialName("client_id") val clientId: String,
    @SerialName("client_name") val clientName: String? = null,
    @SerialName("client_phone") val clientPhone: String? = null,
    @SerialName("client_code") val clientCode: String? = null,
    val service: String? = null,
    @SerialName("credit_allowed") val creditAllowed: Boolean = false,
    val payments: List<CounterPayment> = emptyList(),
    @SerialName("payment_id") val paymentId: Long? = null,
    @SerialName("payment_amount") val paymentAmount: Double? = null,
    @SerialName("order_source") val orderSource:String="app",
    @SerialName("order_type") val orderType:String="print",
    @SerialName("promised_at") val promisedAt:String?=null,
    @SerialName("press_qty_done") val pressQtyDone:Int=0,
    @SerialName("press_qty_total") val pressQtyTotal:Int=0,
    val items:List<ManualItem> = emptyList(),
    val bins: BinInfo?=null,
)

@Serializable
data class CounterToday(
    val collected: Double = 0.0, val payments: Int = 0, val delivered: Int = 0, val waiting: Int = 0,
    @SerialName("debts_total") val debtsTotal: Double = 0.0, @SerialName("debts_count") val debtsCount: Int = 0,
    @SerialName("by_method") val byMethod: Map<String, Double> = emptyMap(),
)

@Serializable
data class CounterShop(@SerialName("workshop_name") val name: String? = null, @SerialName("workshop_phone") val phone: String? = null,
    @SerialName("workshop_address") val address: String? = null)

// ---------------- Accès aux données ----------------

@Serializable
internal data class AdminMfaFactor(val id:String,val type:String)
@Serializable
internal data class AdminMfaStatus(val aal:String,val factors:List<AdminMfaFactor> = emptyList())

object Pro {
    private val sb get() = Supa.client
    val uid: String? get() = sb.auth.currentUserOrNull()?.id
    suspend fun awaitAuthInitialization() { sb.auth.awaitInitialization() }
    internal suspend fun adminMfaStatus(owner:String):AdminMfaStatus {
        check(uid==owner&&awaitSession()&&uid==owner){"Session unavailable"}
        return sb.postgrest.rpc("dtf_admin_mfa_status").decodeAs<AdminMfaStatus>().also {
            check(uid==owner&&it.aal in setOf("aal1","aal2")){"Session changed"}
        }
    }
    internal suspend fun verifyAdminMfa(owner:String,factor:String,code:String){
        require(code.matches(Regex("[0-9]{6}"))){"رمز غير صالح"}
        val before=adminMfaStatus(owner)
        check(before.factors.any{it.id==factor&&it.type=="totp"}){"عامل غير متاح"}
        val challenge=sb.auth.mfa.createChallenge(factorId=factor)
        check(uid==owner){"Session changed"}
        sb.auth.mfa.verifyChallenge(factorId=factor,challengeId=challenge.id,code=code)
        check(adminMfaStatus(owner).aal=="aal2"){"لم يكتمل التحقق بخطوتين"}
    }
    internal fun usableSession():Boolean {
        val session=sb.auth.currentSessionOrNull()?:return false
        if(uid==null)return false
        return com.mydtf.core.adminSessionUsable(session.expiresAt.toEpochMilliseconds(),System.currentTimeMillis())
    }
    suspend fun awaitSession(): Boolean {
        sb.auth.awaitInitialization()
        // Let the SDK own token rotation; never start concurrent refresh-token requests.
        return kotlinx.coroutines.withTimeoutOrNull(8000L) {
            while (!usableSession()) kotlinx.coroutines.delay(200L)
            true
        } ?: false
    }
    const val NOT_STAFF = "هذا الحساب خاص بالزبائن — استعمل تطبيق debieb Graphic"

    private suspend fun requireCurrentSession():String {
        val owner=uid?:error("Session unavailable")
        check(awaitSession()&&uid==owner){"Session unavailable"}
        return owner
    }
    private suspend inline fun <reified T : Any> call(fn: String, args: JsonObject = buildJsonObject { }): T {
        if(OperationalReads.section(fn)!=null)return Json{ignoreUnknownKeys=true}.decodeFromJsonElement<T>(rpcJson(fn,args))
        val owner=requireCurrentSession()
        val result=sb.postgrest.rpc(fn,args).decodeAs<T>()
        check(uid==owner){"Session changed"}
        OperationalReads.changedBy(fn)
        return result
    }
    private suspend fun exec(fn: String, args: JsonObject = buildJsonObject { }) {
        val owner=requireCurrentSession()
        sb.postgrest.rpc(fn, args)
        check(uid==owner){"Session changed"}
        OperationalReads.changedBy(fn)
    }

    suspend fun signIn(email: String, password: String): StaffMe {
        AdminSharedReads.clearSession()
        sb.auth.signInWith(Email) { this.email = email; this.password = password }
        val me = me()
        if (me == null || me.role == "client" || !me.active) { sb.auth.signOut(); throw IllegalStateException(NOT_STAFF) }
        return me
    }
    suspend fun changeOwnPassword(ownerId: String, current: String, next: String, confirmation: String) {
        require(current.isNotEmpty() && next.length >= 12 && next != current && next == confirmation) { "تحقق من كلمة المرور الجديدة وتأكيدها (12 حرفاً على الأقل)" }
        val user = sb.auth.currentUserOrNull()
        require(user?.id == ownerId && !user.email.isNullOrBlank()) { "انتهت الجلسة — أعد تسجيل الدخول" }
        val address = requireNotNull(user?.email)
        val profile = me()
        require(profile?.id == ownerId && profile.role == "admin" && profile.active) { "غير مسموح" }
        sb.auth.signInWith(Email) { email = address; password = current }
        check(uid == ownerId) { "تغيّر الحساب — أعد تسجيل الدخول" }
        sb.auth.updateUser { password = next }
    }
    suspend fun signOut() = runCatching { AdminSharedReads.clearSession();sb.auth.signOut() }
    internal suspend fun readOwnProfile():StaffMe? {
        val owner=uid?:return null
        check(awaitSession()&&uid==owner){"Session unavailable"}
        val p=if(com.mydtf.client.BuildConfig.ADMIN) sb.from("dtf_profiles").select(Columns.list("id","role","full_name","active")){filter{eq("id",owner)}}.decodeSingleOrNull<StaffMe>() else sb.from("dtf_profiles").select{filter{eq("id",owner)}}.decodeSingleOrNull<StaffMe>()
        check(uid==owner){"Session changed"}
        return p
    }
    suspend fun me(): StaffMe? = readOwnProfile().also { AdminSharedReads.verifiedProfile(it) }
    suspend fun staff(): List<StaffLite> {
        val owner=uid?:error("Session unavailable")
        check(awaitSession()&&uid==owner){"Session unavailable"}
        return AdminSharedReads.staff {
            check(usableSession()&&uid==owner){"Session changed"}
            sb.from("dtf_profiles").select(columns = Columns.list("id", "role", "full_name", "active")) { filter { neq("role", "client") }; order("full_name", SortOrder.ASCENDING) }.decodeList()
        }.also { check(uid==owner){"Session changed"} }
    }

    suspend fun pinStatus(): PinStatus = call<List<PinStatus>>("dtf_pin_status").first()
    suspend fun pinSet(pin: String) = exec("dtf_pin_set", buildJsonObject { put("p_new", pin) })
    suspend fun clockIn(pin: String): Attendance = call("dtf_clock_in", buildJsonObject { put("p_pin", pin) })
    suspend fun clockOut(pin: String): Attendance = call("dtf_clock_out", buildJsonObject { put("p_pin", pin) })

    suspend fun productionWorkflow(orderId:String):ProductionWorkflow=call("dtf_design_workflow",buildJsonObject { put("p_order",orderId) })
    suspend fun workOrders(): List<WorkOrder> = call("dtf_work_orders_confirmation")
    suspend fun confirmOrder(id:String,note:String?)=exec("dtf_confirm_order",buildJsonObject{put("p_order",id);put("p_note",note)})
    suspend fun rejectUnconfirmed(id:String,reason:String)=exec("dtf_reject_unconfirmed",buildJsonObject{put("p_order",id);put("p_reason",reason)})
    suspend fun confirmationInfo(id:String):ConfirmationInfo=call("dtf_confirmation_info",buildJsonObject{put("p_order",id)})
    suspend fun trustedClients():List<String> = call("dtf_trusted_clients")
    suspend fun clientTrust(id:String):com.mydtf.client.data.ClientTrustInfo = call("dtf_client_trust_info",buildJsonObject{put("p_client",id)})
    suspend fun resetTrust(id:String)=exec("dtf_reset_client_trust_auto",buildJsonObject{put("p_client",id)})
    suspend fun trustThreshold():Int=call("dtf_trust_threshold")
    suspend fun setTrustThreshold(n:Int)=exec("dtf_set_trust_threshold",buildJsonObject{put("p_threshold",n)})
    suspend fun setTrusted(id:String,value:Boolean)=exec("dtf_set_client_trusted",buildJsonObject{put("p_client",id);put("p_trusted",value)})
    suspend fun board(): List<Machine> = AdminSharedReads.board { call("dtf_machine_board") }
    suspend fun assignMachine(machine:String,operator:String?) = exec("dtf_industrial_assign",buildJsonObject{put("p_machine",machine);put("p_operator",operator)})
    suspend fun setQueue(order:String,machine:String?,priority:Int) = exec("dtf_industrial_queue",buildJsonObject{put("p_order",order);put("p_machine",machine);put("p_priority",priority)})
    suspend fun images(orderId: String): List<Img> = sb.from("dtf_order_images").select { filter { eq("order_id", orderId) } }.decodeList()
    suspend fun signed(paths: List<String>): Map<String, String> =
        paths.distinct().associateWith { if(it.isBlank()) "" else runCatching { sb.storage.from(Supa.BUCKET).createSignedUrl(it, 2.hours) }.getOrDefault("") }
    suspend fun download(path: String): ByteArray = sb.storage.from(Supa.BUCKET).downloadAuthenticated(path)

    suspend fun startPrintingMeasured(order:String,machine:String,cm:Double)=exec("dtf_start_printing_measured",buildJsonObject{put("p_order",order);put("p_machine",machine);put("p_length_cm",cm)})
    suspend fun startPrinting(order: String, machine: String?) = exec("dtf_start_printing", buildJsonObject { put("p_order", order); put("p_machine", machine) })
    suspend fun finishPrinting(order: String) = exec("dtf_finish_printing", buildJsonObject { put("p_order", order) })
    /** Commandes disponibles : un designer prend une commande (verrou), la rend avec un motif ; l'imprimeur renvoie un fichier non valide. */
    suspend fun claim(order: String) = exec("dtf_claim_order", buildJsonObject { put("p_order", order) })
    suspend fun release(order: String, reason: String) = exec("dtf_release_order", buildJsonObject { put("p_order", order); put("p_reason", reason) })
    suspend fun returnToDesign(order: String, reason: String) = exec("dtf_return_to_design", buildJsonObject { put("p_order", order); put("p_reason", reason) })
    /** Lien de téléchargement d'un fichier prêt (R2), protégé par la session. */
    fun readyUrl(key: String, name: String = ""): String = com.mydtf.client.data.ReadyFiles.fileUrl(key, sb.auth.currentAccessTokenOrNull().orEmpty(), name)
    suspend fun downloadClientName(order:String):String=rpcJson("dtf_order_download_context",buildJsonObject{put("p_order",order)}).jsonObject["client_name"]?.jsonPrimitive?.contentOrNull?:error("اسم الزبون غير متاح")
    fun safeClientFolder(name:String):String=name.map{if(it in "\\/:*?\"<>|"||it.code<32)' ' else it}.joinToString("").trim().trimEnd('.',' ').take(100).ifBlank{"client"}
    /** Nom de fichier reconnu par PrintExp : « MD125 Fares pro.tif ». */
    fun printName(code: Long, base: String?, ext: String, index: Int = 0, count: Int = 1): String {
        val b = (base ?: "client").replace(Regex("[\\\\/:*?\"<>|#]"), " ").replace(Regex("\\s+"), " ").trim().ifEmpty { "client" }
        val prefix="MD$code ";val suffix=if(count>1)" (${index+1})" else "";val extension="."+ext.lowercase().filter{it.isLetterOrDigit()}.take(12).ifBlank{"png"}
        return prefix+b.take((180-prefix.length-suffix.length-extension.length).coerceAtLeast(1))+suffix+extension
    }
    suspend fun printexpUnlinked(): List<UnlinkedJob> = AdminSharedReads.unlinked{call("dtf_printexp_unlinked")}
    suspend fun printexpLink(printer: String, job: String, order: String) { exec("dtf_printexp_link", buildJsonObject { put("p_printer", printer); put("p_job", job); put("p_order", order) });AdminSharedReads.invalidateUnlinked() }
    suspend fun designDone(order: String, lengthCm: Double) = exec("dtf_design_done", buildJsonObject { put("p_order", order); put("p_final_length_cm", lengthCm) })
    suspend fun waste(meters: Double, note: String?, machine: String) = exec("dtf_record_waste", buildJsonObject { put("p_meters", meters); put("p_note", note); put("p_machine", machine) })
    suspend fun mountRoll(machine: String) = exec("dtf_activate_roll", buildJsonObject { put("p_machine", machine) })
    suspend fun machineStatus(machine: String, status: String, note: String?) =
        exec("dtf_set_machine_status", buildJsonObject { put("p_machine", machine); put("p_status", status); put("p_note", note) })

    suspend fun mgrOrders(): List<MgrOrder> = sb.from("dtf_orders").select(columns = Columns.raw("*, client:dtf_profiles!dtf_orders_client_id_fkey(phone)")) {
        filter { isIn("status", listOf("new", "in_design", "ready_to_print", "printing", "printed", "ready_pickup", "shipped")) }
        order("created_at", SortOrder.ASCENDING)
    }.decodeList()
    suspend fun assign(order: String, designer: String) = exec("dtf_assign_designer", buildJsonObject { put("p_order", order); put("p_designer", designer) })
    suspend fun reject(order: String, reason: String) = exec("dtf_reject_order", buildJsonObject { put("p_order", order); put("p_reason", reason) })
    suspend fun claimPrint(order: String) = exec("dtf_order_claim", buildJsonObject { put("p_order", order) })
    suspend fun unclaim(order: String) = exec("dtf_order_unclaim", buildJsonObject { put("p_order", order) })
    suspend fun cutDone(order: String) = exec("dtf_order_cut_done", buildJsonObject { put("p_order", order) })
    suspend fun cutQueue(): List<CutItem> = call("dtf_cut_queue")
    suspend fun cancelPreview(order: String): CancelPreview = call("dtf_order_cancel_preview", buildJsonObject { put("p_order", order) })
    suspend fun cancelOrder(order: String, reason: String, by: String) = exec("dtf_order_cancel", buildJsonObject { put("p_order", order); put("p_reason", reason); put("p_by", by) })
    suspend fun shipped(order: String, carrier: String, tracking: String) =
        exec("dtf_mark_shipped", buildJsonObject { put("p_order", order); put("p_carrier", carrier); put("p_tracking", tracking) })
    suspend fun delivered(order: String, paid: Double) = exec("dtf_mark_delivered", buildJsonObject { put("p_order", order); put("p_amount_paid", paid) })
    // Bon de commande, livreurs, boîte de retrait, factures (mêmes fonctions serveur que le site)
    suspend fun slipCard(order: String): JsonObject = sb.postgrest.rpc("dtf_slip_card", buildJsonObject { put("p_order", order) }).decodeAs()
    suspend fun slipDone(order: String) = exec("dtf_slip_done", buildJsonObject { put("p_order", order) })
    suspend fun courierAssign(order: String, courier: String?) = exec("dtf_courier_assign", buildJsonObject { put("p_order", order); put("p_courier", courier) })
    suspend fun shipSettings(): ShipSettings = sb.from("dtf_settings").select(Columns.list("free_ship_min", "courier_wilayas")) { filter { eq("id", 1) } }.decodeSingle()
    suspend fun saveShipSettings(min: Double, wilayas: List<Int>) = sb.from("dtf_settings").update(buildJsonObject {
        put("free_ship_min", min); put("courier_wilayas", kotlinx.serialization.json.JsonArray(wilayas.map { kotlinx.serialization.json.JsonPrimitive(it) }))
    }) { filter { eq("id", 1) } }
    suspend fun boxPending(): List<BoxPending> = call("dtf_box_pending")
    suspend fun boxConfirm(order: String, received: Double?) = exec("dtf_box_confirm", buildJsonObject { put("p_order", order); put("p_received", received) })
    suspend fun rpcJson(fn: String, args: JsonObject = buildJsonObject { }): JsonElement {
        val owner=requireCurrentSession()
        if(OperationalReads.section(fn)!=null)return OperationalReads.read(fn,args.toString()){
            check(usableSession()&&uid==owner){"Session unavailable"}
            sb.postgrest.rpc(fn,args).decodeAs<JsonElement>()
        }.also{check(uid==owner){"Session changed"}}
        val result=sb.postgrest.rpc(fn,args).decodeAs<JsonElement>()
        check(uid==owner){"Session changed"};OperationalReads.changedBy(fn);return result
    }
    suspend fun rpcDo(fn: String, args: JsonObject) = exec(fn, args)
    suspend fun setOpen(open: Boolean, note: String?) = exec("dtf_set_open", buildJsonObject { put("p_open", open); put("p_note", note) })
    // Comptoir
    suspend fun counterLookup(code: String): CounterCard = call("dtf_counter_lookup", buildJsonObject { put("p_code", code) })
    suspend fun counterOrders(): List<CounterCard> = call("dtf_counter_orders")
    suspend fun counterToday(): CounterToday = call("dtf_counter_today")
    suspend fun counterPay(order: String, amount: Double, method: String, note: String?): CounterCard =
        call("dtf_counter_pay", buildJsonObject { put("p_order", order); put("p_amount", amount); put("p_method", method); put("p_note", note) })
    suspend fun counterDeliver(order: String): CounterCard = call("dtf_counter_deliver", buildJsonObject { put("p_order", order) })
    suspend fun counterLabel(order: String) = exec("dtf_counter_label_printed", buildJsonObject { put("p_order", order) })
    suspend fun setCredit(client: String, allowed: Boolean) = exec("dtf_set_credit_allowed", buildJsonObject { put("p_client", client); put("p_allowed", allowed) })
    suspend fun counterShop(): CounterShop = sb.from("dtf_settings").select(Columns.list("workshop_name", "workshop_phone", "workshop_address")) { filter { eq("id", 1) } }.decodeSingle()
    suspend fun shop(): ShopState = sb.from("dtf_settings").select { filter { eq("id", 1) } }.decodeSingle()
    suspend fun supplies(): List<Supply> = sb.from("dtf_supplies").select().decodeList()

    suspend fun conversations(): List<Conversation> = sb.from("dtf_conversations").select { order("last_at", SortOrder.DESCENDING) }.decodeList()
    suspend fun messages(client: String): List<Msg> = AdminSharedReads.thread(client){sb.from("dtf_messages").select {
        filter { eq("client_id", client) }; order("created_at", SortOrder.ASCENDING); limit(300)
    }.decodeList()}
    suspend fun reply(client: String, body: String) {
        sb.from("dtf_messages").insert(buildJsonObject { put("client_id", client); put("sender_id", uid); put("from_staff", true); put("body", body) });AdminSharedReads.invalidateChat()
    }
    suspend fun markRead(client: String) = runCatching { exec("dtf_chat_mark_read", buildJsonObject { put("p_client", client) }) }

    @kotlinx.serialization.Serializable internal data class AdminCheckpoint(val cursor:JsonObject,val reset:Boolean,val sections:List<String> = emptyList())
    internal suspend fun adminCheckpoint(cursor:JsonObject?):AdminCheckpoint{
        val owner=uid?:error("Session unavailable")
        check(awaitSession()&&uid==owner){"Session unavailable"}
        return sb.postgrest.rpc("dtf_admin_sync_checkpoint",buildJsonObject{put("p_cursor",cursor?:kotlinx.serialization.json.JsonNull)}).decodeAs<AdminCheckpoint>()
    }
    private val adminChannelMutex=kotlinx.coroutines.sync.Mutex()
    private var adminChannel:io.github.jan.supabase.realtime.RealtimeChannel?=null
    @OptIn(FlowPreview::class)
    internal suspend fun live(adminDashboard: Boolean): Flow<ProRefresh> {
        val ch = sb.channel("pro-${uid}-${System.currentTimeMillis()}")
        if(com.mydtf.client.BuildConfig.ADMIN)adminChannelMutex.withLock{adminChannel?.let{sb.realtime.removeChannel(it)};adminChannel=ch}
        fun changes(tables: List<String>, refresh: ProRefresh): Flow<ProRefresh> =
            merge(*tables.map { source ->
                ch.postgresChangeFlow<PostgresAction>(schema = "public") { table = source }.onEach { if(source=="dtf_orders"){OperationalReads.serverChanged("counter","ready","confirmations");if(adminDashboard){Svc.invalidateMappings(orders=true);AdminSharedReads.invalidateArchive()}};if(adminDashboard){when(source){"dtf_machines"->{AdminSharedReads.invalidateBindings();Svc.invalidateMappings(machines=true)};"dtf_rolls","dtf_machine_events","dtf_settings"->AdminSharedReads.invalidateBoard();"dtf_messages"->AdminSharedReads.invalidateChat();"dtf_orders"->{val update=it as? PostgresAction.Update;val before=update?.oldRecord?.get("status")?.jsonPrimitive?.contentOrNull;val after=update?.record?.get("status")?.jsonPrimitive?.contentOrNull;if(before=="printing"||after in setOf("printing","printed","ready_to_print")||it is PostgresAction.Delete)AdminSharedReads.invalidateOrders()}}} }
            }.toTypedArray()).debounce(500L).map { refresh }

        val workshopTables = listOf("dtf_settings", "dtf_rolls", "dtf_supplies")
        val machineTables = listOf("dtf_machines", "dtf_machine_events")
        val machines = changes(if (adminDashboard) machineTables + "dtf_rolls" else machineTables, ProRefresh.MACHINES)
        val updates=if(adminDashboard)merge(
            changes(listOf("dtf_settings"),ProRefresh.SETTINGS),
            changes(listOf("dtf_supplies"),ProRefresh.SUPPLIES),
            changes(listOf("dtf_orders"),ProRefresh.ORDERS),
            changes(listOf("dtf_messages"),ProRefresh.CHAT)
        ) else changes(workshopTables+listOf("dtf_orders","dtf_messages"),ProRefresh.ALL)
        val allUpdates=if(com.mydtf.client.BuildConfig.ADMIN)
            merge(machines,updates,changes(listOf("dtf_services"),ProRefresh.SERVICES),changes(listOf("dtf_option_colors"),ProRefresh.COLORS))
        else merge(machines,updates)
        val operationEvents=ch.postgresChangeFlow<PostgresAction.Insert>(schema="public"){table="dtf_section_events"}
            .map { change ->
                change.record["section"]?.jsonPrimitive?.contentOrNull?.let{section->OperationalReads.serverChanged(section);if(adminDashboard&&section=="attendance")AdminSharedReads.invalidateRoster()}
                ProRefresh.OPERATIONAL
            }
        val printEvents=if(adminDashboard)ch.postgresChangeFlow<PostgresAction>(schema="public"){table="dtf_print_runs"}.onEach{AdminSharedReads.invalidateBoard()}.debounce(600L).map{
            AdminSharedReads.invalidateHistory();ProRefresh.OPERATIONAL
        }else kotlinx.coroutines.flow.emptyFlow()
        var wasConnected=false
        val connection=ch.status.map { status ->
            val connected=status.name=="SUBSCRIBED"
            val recover=connected&&!wasConnected
            wasConnected=connected;OperationalReads.connected(connected)
            if(recover)ProRefresh.POLL else ProRefresh.OPERATIONAL
        }
        ch.subscribe()
        return merge(allUpdates,operationEvents,printEvents,connection)
    }
    suspend fun stopLive() = runCatching { if(com.mydtf.client.BuildConfig.ADMIN)adminChannelMutex.withLock{adminChannel?.let{sb.realtime.removeChannel(it)};adminChannel=null}else sb.realtime.removeAllChannels() }
}

@Serializable
data class ShipSettings(@SerialName("free_ship_min") val freeShipMin: Double = 0.0, @SerialName("courier_wilayas") val courierWilayas: List<Int> = listOf(9, 16))

@Serializable
data class BoxPending(
    @SerialName("order_id") val orderId: String, val code: Long, val client: String? = null, val phone: String? = null,
    @SerialName("client_code") val clientCode: String? = null,
    val state: String, val declared: Double? = null, val at: String? = null, val total: Double = 0.0, val paid: Double = 0.0,
)
