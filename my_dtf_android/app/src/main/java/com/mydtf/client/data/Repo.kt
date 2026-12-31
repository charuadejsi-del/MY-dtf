package com.mydtf.client.data

import com.mydtf.core.tr

import io.github.jan.supabase.auth.Auth
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.providers.builtin.Email
import io.github.jan.supabase.createSupabaseClient
import io.github.jan.supabase.postgrest.Postgrest
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Order as SortOrder
import io.github.jan.supabase.postgrest.query.filter.FilterOperator
import io.github.jan.supabase.realtime.PostgresAction
import io.github.jan.supabase.realtime.Realtime
import io.github.jan.supabase.realtime.channel
import io.github.jan.supabase.realtime.postgresChangeFlow
import io.github.jan.supabase.realtime.realtime
import io.github.jan.supabase.storage.Storage
import io.github.jan.supabase.storage.storage
import io.ktor.http.ContentType
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.mapNotNull
import kotlinx.coroutines.flow.merge
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.int
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import kotlin.time.Duration.Companion.hours

object Supa {
    // Valeurs de l'installation, injectées au build (voir app/build.gradle.kts, cfg()).
    private const val URL = com.mydtf.client.BuildConfig.SUPABASE_URL
    // Clé publique « anon » : sans danger côté client, la sécurité est assurée par RLS.
    private const val ANON_KEY = com.mydtf.client.BuildConfig.SUPABASE_ANON_KEY
    const val BUCKET = "dtf-images"

    val client by lazy {
        createSupabaseClient(supabaseUrl = URL, supabaseKey = ANON_KEY) {
            install(Auth) {
                // Admin periodic checks use the same SDK-managed session.
                enableLifecycleCallbacks = false
            }
            install(Postgrest)
            install(Storage)
            install(Realtime)
            install(io.github.jan.supabase.functions.Functions)
        }
    }
}

data class GroupLine(val service:String,val name:String,val kind:String,val lengthCm:Double,val amount:Double,val images:List<ImageUpload>)

class ImageUpload(
    val fileName: String,
    val bytes: ByteArray,
    val mime: String,
    val widthCm: Double,
    val heightCm: Double,
    val quantity: Int,
    /** Fichier prêt (gros fichier) : lu en flux depuis l'Uri au lieu d'être chargé en mémoire. */
    val uri: android.net.Uri? = null,
    val size: Long = bytes.size.toLong(),
    /** Suivi des morceaux arrivés d'un gros fichier, gardé avec la commande en préparation. */
    val track: java.io.File? = null,
)

data class ShipInfo(
    val name: String,
    val phone: String,
    val wilaya: String? = null,
    val commune: String? = null,
    val address: String? = null,
)

@kotlinx.serialization.Serializable
private data class ShipRateRow(@kotlinx.serialization.SerialName("wilaya_code") val w: Int, val home: Double? = null, val desk: Double? = null, val carrier: String? = null)
@kotlinx.serialization.Serializable
private data class ShipCommuneRow(
    @kotlinx.serialization.SerialName("wilaya_code") val w: Int, val name: String,
    @kotlinx.serialization.SerialName("has_desk") val hasDesk: Boolean = false,
    @kotlinx.serialization.SerialName("code_postal") val code: String? = null,
    val home: Double? = null, val desk: Double? = null,
)

/** Prix spéciaux du client connecté par service (« dtf » → 1300…), lus depuis le serveur. */
object MyPrices {
    var map by androidx.compose.runtime.mutableStateOf<Map<String, Double>>(emptyMap())
    /** Prix au mètre spécial pour ce service, ou null (prix normal). */
    fun of(service: String?, legacyDtf: Double? = null): Double? = map[service ?: "dtf"] ?: if ((service ?: "dtf") == "dtf") legacyDtf else null
}

internal enum class ClientRefresh { ORDERS, NOTIFICATIONS, CHAT, SETTINGS, PRICES, CATALOG, COLORS, QUOTES, DETAILS, POLL, ALL, CONNECTED, DISCONNECTED }
@kotlinx.serialization.Serializable internal data class ClientSyncCheckpoint(val cursor:JsonObject,val reset:Boolean,val sections:List<String> = emptyList())
internal fun clientSection(section:String):ClientRefresh?=when(section){"orders"->ClientRefresh.ORDERS;"messages"->ClientRefresh.CHAT;"notifications"->ClientRefresh.NOTIFICATIONS;"profile","pricing"->ClientRefresh.PRICES;"config"->ClientRefresh.SETTINGS;"catalog"->ClientRefresh.CATALOG;"colors"->ClientRefresh.COLORS;"quotes"->ClientRefresh.QUOTES;"details"->ClientRefresh.DETAILS;else->null}

object Repo {
    suspend fun myServicePricesStrict(): Map<String, Double> = sb.postgrest.rpc("dtf_my_service_prices").decodeAs<JsonObject>().mapNotNull { (k, v) -> (v as? kotlinx.serialization.json.JsonPrimitive)?.content?.toDoubleOrNull()?.let { k to it } }.toMap()
    suspend fun myServicePrices(): Map<String, Double> = runCatching { myServicePricesStrict() }.getOrDefault(emptyMap())
    /** Wilayas, communes et tarifs de la société de livraison (lisibles même avant connexion). */
    suspend fun loadShipping() {
        try { ClientSharedReads.shipping {
            val rates = sb.from("dtf_ship_rates").select().decodeList<ShipRateRow>()
            val coms = mutableListOf<ShipCommuneRow>()
            var from = 0L
            while (true) {
                check(uid==null||ClientSharedReads.usableSession()){"Session unavailable"}
                val part = sb.from("dtf_ship_communes").select { range(from, from + 999) }.decodeList<ShipCommuneRow>()
                coms += part
                if (part.size < 1000) break
                from += 1000
            }
            if(ClientSharedReads.enabled)require(rates.isNotEmpty()&&coms.isNotEmpty()){"Shipping unavailable"}
            com.mydtf.core.Algeria.applyShipping(
                rates.map { com.mydtf.core.ShipRate(it.w, it.home?.toInt(), it.desk?.toInt(), it.carrier) },
                coms.map { com.mydtf.core.ShipCommune(it.w, it.name, it.hasDesk, it.code, it.home?.toInt(), it.desk?.toInt()) },
            )
        } } catch(e:kotlinx.coroutines.CancellationException){throw e}catch(_:Exception){/* Keep last successful shipping data. */}
    }

    private val sb get() = Supa.client

    val uid: String? get() = sb.auth.currentUserOrNull()?.id

    // ---------------- Compte ----------------

    /** @return true si une session est ouverte, false si l'e-mail doit être confirmé. */
    suspend fun signUp(email: String, password: String, p: NewProfileInput): Boolean {
        sb.auth.signUpWith(Email) {
            this.email = email
            this.password = password
            data = buildJsonObject {
                put("dtf", buildJsonObject {
                    put("full_name", p.fullName)
                    put("phone", p.phone)
                    put("wilaya", p.wilaya)
                    put("commune", p.commune)
                    put("address", p.address)
                })
            }
        }
        val logged = sb.auth.currentSessionOrNull() != null
        if (logged) ensureProfile()
        return logged
    }

    /** « نسيت كلمة السر؟ » : prévient la ورشة ; avec un e-mail, envoie aussi le lien de réinitialisation. */
    suspend fun passwordHelp(contact: String) {
        sb.postgrest.rpc("dtf_password_help", buildJsonObject { put("p_contact", contact) })
    }
    suspend fun passwordReset(email: String) {
        sb.auth.resetPasswordForEmail(email, redirectUrl = "https://debiebgraphicpro.com/")
    }
    suspend fun changePassword(newPassword: String) {
        sb.auth.updateUser { password = newPassword }
        runCatching { sb.postgrest.rpc("dtf_password_changed") }
    }
    suspend fun signIn(email: String, password: String) {
        ClientSharedReads.clear()
        sb.auth.signInWith(Email) {
            this.email = email
            this.password = password
        }
        val p = ensureProfile()
        if (p != null && p.role != "client") {
            sb.auth.signOut()
            throw IllegalStateException(STAFF_ONLY)
        }
    }

    val STAFF_ONLY: String get() = tr("هذا الحساب خاص بفريق الورشة، ادخل من موقع الإدارة ") + com.mydtf.client.BuildConfig.ADMIN_URL

    suspend fun signOut() { ClientSharedReads.clear();sb.auth.signOut() }

    suspend fun clientTrust():ClientTrustInfo = sb.postgrest.rpc("dtf_client_trust_info",buildJsonObject{put("p_client",null as String?)}).decodeAs()
    suspend fun myProfile(): Profile? {
        val id = uid ?: return null
        return ClientSharedReads.profile { check(uid==id){"Session changed"};sb.from("dtf_profiles").select { filter { eq("id", id) } }.decodeSingleOrNull<Profile>() }
    }

    /** Crée le profil client depuis les métadonnées d'inscription s'il n'existe pas encore. */
    suspend fun ensureProfile(): Profile? {
        myProfile()?.let { return it }
        val user = sb.auth.currentUserOrNull() ?: return null
        val meta = user.userMetadata?.get("dtf")?.jsonObject ?: return null
        fun s(k: String) = meta[k]?.jsonPrimitive?.contentOrNull
        sb.from("dtf_profiles").insert(
            NewProfile(user.id, "client", s("full_name") ?: "", s("phone") ?: "", s("wilaya"), s("commune"), s("address"))
        )
        ClientSharedReads.invalidateProfile()
        return myProfile()
    }

    /** Présence client : heure du dernier signal + plateforme ; ignoré côté serveur pour les comptes équipe. */
    suspend fun heartbeat() {
        try { sb.postgrest.rpc("dtf_client_heartbeat", buildJsonObject { put("p_platform", "android"); put("p_version", com.mydtf.client.BuildConfig.VERSION_NAME) }) }
        catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) {}
    }

    suspend fun updateProfile(fullName: String, phone: String, wilaya: String?, commune: String?, address: String?) {
        val id = uid ?: return
        sb.from("dtf_profiles").update({
            set("full_name", fullName)
            set("phone", phone)
            set("wilaya", wilaya)
            set("commune", commune)
            set("address", address)
        }) { filter { eq("id", id) } }
        ClientSharedReads.invalidateProfile()
    }

    // ---------------- Paramètres ----------------
    suspend fun settings(): Settings = sb.from("dtf_settings").select().decodeSingle()
    suspend fun orderInsights(id:String):JsonObject=sb.postgrest.rpc("dtf_client_order_insights",buildJsonObject{put("p_order",id)}).decodeAs<JsonObject>()
    suspend fun services(): List<Service> = sb.from("dtf_services").select { order("sort", SortOrder.ASCENDING) }.decodeList()
    suspend fun optionColors(): List<OptionColor> = sb.from("dtf_option_colors").select { filter { eq("active", true) }; order("sort", SortOrder.ASCENDING) }.decodeList()

    // ---------------- Commandes ----------------
    suspend fun myOrders(): List<Order> {
        val id = uid ?: return emptyList()
        return sb.from("dtf_orders").select {
            filter { eq("client_id", id) }
            order("created_at", SortOrder.DESCENDING)
        }.decodeList()
    }

    suspend fun order(id: String): Order? =
        sb.from("dtf_orders").select { filter { eq("id", id) } }.decodeSingleOrNull()

    suspend fun orderEvents(id: String): List<OrderEvent> =
        sb.from("dtf_order_events").select {
            filter { eq("order_id", id) }
            order("created_at", SortOrder.ASCENDING)
        }.decodeList()

    suspend fun orderImages(id: String): List<OrderImage> =
        sb.from("dtf_order_images").select { filter { eq("order_id", id) } }.decodeList()

    suspend fun signedUrl(path: String): String =
        if(path.isBlank()) "" else sb.storage.from(Supa.BUCKET).createSignedUrl(path, 1.hours)

    /** Crée la commande (prix recalculé côté serveur) puis envoie les images. */
    suspend fun createOrder(
        estimatedLengthCm: Double,
        deliveryMode: String,
        ship: ShipInfo,
        note: String?,
        images: List<ImageUpload>,
        kind: String = "design",
        service: String = "dtf",
        cr: android.content.ContentResolver? = null,
        request: String = java.util.UUID.randomUUID().toString(),
        options: OrderOptions? = null,
        rewardCouponId: String? = null,
        onStarted: (orders: List<String>, group: String?) -> Unit = { _, _ -> },
        onProgress: (done: Int, total: Int, fraction: Double) -> Unit,
    ): Order {
        val params: JsonObject = buildJsonObject {
            put("p_estimated_length_cm", estimatedLengthCm)
            put("p_delivery_mode", deliveryMode)
            put("p_delivery_fee", 0.0) // calculé par le transporteur (phase 5)
            put("p_ship_name", ship.name)
            put("p_ship_phone", ship.phone)
            put("p_ship_wilaya", ship.wilaya)
            put("p_ship_commune", ship.commune)
            put("p_ship_address", ship.address)
            put("p_note", note)
            put("p_kind", kind)
            put("p_service", service)
            put("p_request", request)
            put("p_files", JsonArray(images.map { img -> buildJsonObject {
                put("name", img.fileName); put("size", img.size); put("w", img.widthCm); put("h", img.heightCm); put("q", img.quantity)
            } }))
        }
        val state = sb.postgrest.rpc("dtf_create_order_v2", params).decodeAs<JsonObject>()
        val oid=state.getValue("order").jsonObject.getValue("id").jsonPrimitive.content
        onStarted(listOf(oid), null)
        if(state["submitted"]?.jsonPrimitive?.content!="true"){
            val slots=state.getValue("slots").jsonArray.map{it.jsonPrimitive.content}
            val uploaded=state.getValue("uploaded").jsonArray.map{it.jsonPrimitive.content}.toSet()
            require(slots.size==images.size){tr("تعذر مطابقة الملفات")}
            uploadOrderImages(oid,images,kind,cr,0,slots,uploaded,onProgress)
            options?.let { op -> sb.postgrest.rpc("dtf_order_set_options", buildJsonObject { put("p_order", oid); put("p_material", op.material); put("p_color", op.color); put("p_cut", op.cut) }) }
            if(rewardCouponId!=null) sb.postgrest.rpc("dtf_rewards_submit_order",buildJsonObject{put("p_order",oid);put("p_request",request);put("p_coupon",rewardCouponId)})
            else sb.postgrest.rpc("dtf_submit_order_v2",buildJsonObject{put("p_order",oid);put("p_request",request)})
        }
        return order(oid)?:error(tr("الطلبية غير موجودة"))
    }
    /** Only the original owner can recover an unfinished single-order manifest. */
    // Client's own orders whose files did not finish uploading (red reminder on the home screen).
    suspend fun myMissingFileOrders():List<JsonObject> =
        (sb.postgrest.rpc("dtf_my_missing_file_orders").decodeAs<kotlinx.serialization.json.JsonElement>() as? JsonArray)
            ?.mapNotNull{it as? JsonObject}.orEmpty()

    suspend fun resumeOrderManifest(orderId:String):JsonObject? =
        sb.postgrest.rpc("dtf_resume_order_manifest",buildJsonObject{put("p_order",orderId)})
            .decodeAs<kotlinx.serialization.json.JsonElement>() as? JsonObject

    suspend fun resumeSingleOrder(orderId:String,selected:Map<String,android.net.Uri>,cr:android.content.ContentResolver,onProgress:(Int,Int,Double)->Unit):Order{
        val me=uid?:error(tr("أعد تسجيل الدخول"))
        val state=resumeOrderManifest(orderId)?:error(tr("هذه المسودة غير متاحة للاستكمال"))
        require(state.getValue("order_id").jsonPrimitive.content==orderId)
        val kind=state.getValue("kind").jsonPrimitive.content
        val files=state.getValue("files").jsonArray.map{it.jsonObject}
        require(files.isNotEmpty())
        val slots=files.map{it.getValue("slot").jsonPrimitive.content}
        val uploaded=files.filter{it.getValue("uploaded").jsonPrimitive.content=="true"}.map{it.getValue("slot").jsonPrimitive.content}.toSet()
        val images=kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO){
            files.mapIndexed{i,f->
                val name=f.getValue("name").jsonPrimitive.content
                val size=f.getValue("size").jsonPrimitive.content.toLong()
                val w=f.getValue("w").jsonPrimitive.content.toDouble()
                val h=f.getValue("h").jsonPrimitive.content.toDouble()
                val q=f.getValue("q").jsonPrimitive.int
                if(slots[i] in uploaded) ImageUpload(name,ByteArray(0),"application/octet-stream",w,h,q,size=size)
                else {
                    val uri=selected[slots[i]]?:error(tr("اختر الملف الأصلي: ")+name)
                    var actualName:String?=null
                    var actualSize=-1L
                    cr.query(uri,arrayOf(android.provider.OpenableColumns.DISPLAY_NAME,android.provider.OpenableColumns.SIZE),null,null,null)?.use{c->
                        if(c.moveToFirst()){if(!c.isNull(0))actualName=c.getString(0);if(!c.isNull(1))actualSize=c.getLong(1)}
                    }
                    if(actualSize<=0)actualSize=cr.openAssetFileDescriptor(uri,"r")?.use{it.length}?:-1L
                    require(actualName==name&&actualSize==size){tr("اختر الملف الأصلي بنفس الاسم والحجم: ")+name}
                    val ext=ReadyFiles.ext(name)
                    require(ext in ReadyFiles.EXT&&size in 1..ReadyFiles.MAX_BYTES){tr("صيغة أو حجم غير مقبول")}
                    val stream=kind=="ready"||ext !in ReadyFiles.PREVIEW||size>40L*1024*1024
                    val bytes=if(stream)ByteArray(0) else ByteArray(size.toInt()).also{b->
                        val source=cr.openInputStream(uri)?:error(tr("تعذر فتح الملف الأصلي"))
                        java.io.DataInputStream(source).use{input->input.readFully(b);require(input.read()==-1){tr("حجم الملف تغير")}}
                    }
                    ImageUpload(name,bytes,cr.getType(uri)?:"application/octet-stream",w,h,q,if(stream)uri else null,size)
                }
            }
        }
        require(uid==me){tr("تغير الحساب أثناء رفع الملفات")}
        uploadOrderImages(orderId,images,kind,cr,0,slots,uploaded,onProgress)
        require(uid==me){tr("تغير الحساب أثناء رفع الملفات")}
        sb.postgrest.rpc("dtf_submit_order_v2",buildJsonObject{put("p_order",orderId);put("p_request",state.getValue("request_id").jsonPrimitive.content)})
        return order(orderId)?:error(tr("الطلبية غير موجودة"))
    }
    suspend fun createGroup(request:String,lines:List<GroupLine>,ship:ShipInfo,note:String?,cr:android.content.ContentResolver?,rewardCouponId:String?=null,onStarted:(List<String>,String?)->Unit={_,_->},onProgress:(Int,Int,Int,Int,Double)->Unit):Order{
        val params=buildJsonObject{
            put("p_request",request);put("p_name",ship.name);put("p_phone",ship.phone);put("p_note",note)
            put("p_lines",JsonArray(lines.map{l->buildJsonObject{put("service",l.service);put("kind",l.kind);put("length_cm",l.lengthCm);put("files",l.images.size)}}))
        }
        val g=sb.postgrest.rpc("dtf_group_create",params).decodeAs<JsonObject>()
        val members=g.getValue("orders").jsonArray.map{it.jsonObject}
        val gid=g.getValue("id").jsonPrimitive.content
        val first=members.first().getValue("id").jsonPrimitive.content
        onStarted(members.map{it.getValue("id").jsonPrimitive.content},gid)
        if(g["state"]?.jsonPrimitive?.content in listOf("submitted","delivered")){if(rewardCouponId!=null)sb.postgrest.rpc("dtf_rewards_group_submit",buildJsonObject{put("p_group",gid);put("p_coupon",rewardCouponId)});return order(first)?:error(tr("الطلبية غير موجودة"))}
        require(g["state"]?.jsonPrimitive?.content=="draft"){tr("المجموعة غير متاحة")}
        for((i,l) in lines.withIndex()){
            val o=members.first{it.getValue("position").jsonPrimitive.int==i+1}
            val start=o.getValue("uploaded_files").jsonPrimitive.int
            require(start in 0..l.images.size){tr("تعذر مطابقة ملفات الخدمة")}
            uploadOrderImages(o.getValue("id").jsonPrimitive.content,l.images,l.kind,cr,start){d,t,f->onProgress(i+1,lines.size,d,t,f)}
        }
        if(rewardCouponId!=null)sb.postgrest.rpc("dtf_rewards_group_submit",buildJsonObject{put("p_group",gid);put("p_coupon",rewardCouponId)})
        else sb.postgrest.rpc("dtf_group_submit",buildJsonObject{put("p_group",gid)})
        return order(first)?:error(tr("الطلبية غير موجودة"))
    }
    suspend fun groupForOrder(id:String):JsonObject? = sb.postgrest.rpc("dtf_group_for_order",buildJsonObject{put("p_order",id)}).decodeAs<kotlinx.serialization.json.JsonElement>() as? JsonObject
    suspend fun cancelGroup(id:String){sb.postgrest.rpc("dtf_group_cancel_draft",buildJsonObject{put("p_group",id)})}
    /** Envoi Supabase Storage (même endpoint que le SDK) avec progression réelle des octets. */
    private suspend fun storageUpload(path: String, bytes: ByteArray, mime: String, token: String, onSent: (Long) -> Unit) =
        kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
            val enc = path.split('/').joinToString("/") { java.net.URLEncoder.encode(it, "UTF-8").replace("+", "%20") }
            val c = java.net.URL(com.mydtf.client.BuildConfig.SUPABASE_URL + "/storage/v1/object/" + Supa.BUCKET + "/" + enc).openConnection() as java.net.HttpURLConnection
            try {
                c.requestMethod = "POST"; c.connectTimeout = 30_000; c.readTimeout = 120_000; c.doOutput = true
                c.setRequestProperty("Authorization", "Bearer $token")
                c.setRequestProperty("apikey", com.mydtf.client.BuildConfig.SUPABASE_ANON_KEY)
                c.setRequestProperty("x-upsert", "true")
                c.setRequestProperty("Content-Type", mime.ifBlank { "application/octet-stream" })
                c.setFixedLengthStreamingMode(bytes.size)
                c.outputStream.use { out -> var off = 0; while (off < bytes.size) { val n = minOf(65_536, bytes.size - off); out.write(bytes, off, n); off += n; onSent(off.toLong()) } }
                val code = c.responseCode
                if (code !in 200..299) {
                    val msg = c.errorStream?.bufferedReader()?.use { it.readText() }.orEmpty()
                    throw IllegalStateException(tr("تعذّر رفع الملف ({0})", code) + if (msg.contains("exceeded", true)) tr(" — الملف كبير جداً") else "")
                }
            } finally { c.disconnect() }
        }
    private suspend fun uploadOrderImages(orderId:String,images:List<ImageUpload>,kind:String,cr:android.content.ContentResolver?,start:Int,slots:List<String>?=null,uploaded:Set<String> = emptySet(),onProgress:(Int,Int,Double)->Unit){
        val me = uid!!
        val total = images.sumOf { it.size }.coerceAtLeast(1L)
        var done = images.take(start).sumOf{it.size}
        images.forEachIndexed { i, img ->
            if(i<start)return@forEachIndexed
            if(slots!=null&&slots[i] in uploaded){done+=img.size;onProgress(i+1,images.size,done.toDouble()/total);return@forEachIndexed}
            require(uid==me){tr("تغير الحساب أثناء رفع الملفات")}
            val safe = img.fileName.replace(Regex("[^A-Za-z0-9._-]"), "_")
            require(img.uri==null||cr!=null){tr("تعذر الوصول إلى الملف الأصلي — أعد اختياره")}
            require(img.size>0&&(img.uri!=null||img.bytes.isNotEmpty())){tr("ملف فارغ")}
            val ready = img.uri != null && cr != null
            val path = if (ready) {
                // Fichier prêt : envoyé par morceaux vers Cloudflare R2 (pas de limite de 50 Mo).
                ReadyFiles.upload(cr!!, img.uri!!, img.fileName, img.mime, img.size, orderId, tokenProvider = {
                    require(uid==me){tr("تغير الحساب أثناء رفع الملفات")}
                    sb.auth.currentAccessTokenOrNull() ?: throw IllegalStateException(tr("انتهت جلستك — أعد الدخول"))
                }, track = img.track) { b ->
                    onProgress(i + 1, images.size, (done + b).toDouble() / total)
                }
            } else {
                val p = "$me/${orderId}/${i + 1}_$safe"
                val token = sb.auth.currentAccessTokenOrNull() ?: throw IllegalStateException(tr("انتهت جلستك — أعد الدخول"))
                storageUpload(p, img.bytes, img.mime, token) { b -> onProgress(i + 1, images.size, (done + b).toDouble() / total) }
                p
            }
            // Aperçu seulement : une erreur ici ne bloque jamais la commande.
            val thumb = withContext(Dispatchers.IO) { if (img.bytes.isNotEmpty()) makeThumb(img.bytes, 1600) else if (img.uri != null && cr != null) makeFileThumb(cr, img) else null }?.let { t ->
                val tp = "$me/${orderId}/thumb_${i + 1}.webp"
                runCatching {
                    sb.storage.from(Supa.BUCKET).upload(tp, t) { upsert = true; contentType = ContentType.parse("image/webp") }
                    tp
                }.getOrNull()
            }
            require(uid==me){tr("تغير الحساب أثناء رفع الملفات")}
            if(slots==null) sb.from("dtf_order_images").insert(NewOrderImage(orderId, path, img.widthCm, img.heightCm, img.quantity, thumb,
                storage = if (ready) "r2" else "supabase", fileName = img.fileName, fileSize = img.size))
            else sb.from("dtf_order_images").insert(buildJsonObject{
                put("id",slots[i]);put("order_id",orderId);put("storage_path",path);put("width_cm",img.widthCm);put("height_cm",img.heightCm);put("quantity",img.quantity);put("thumb_path",thumb);put("storage",if(ready)"r2" else "supabase");put("file_name",img.fileName);put("file_size",img.size)
            })
            done += img.size
            onProgress(i + 1, images.size, done.toDouble() / total)
        }
    }

    // ---------------- Boîte de retrait (scan du QR collé sur la commande) ----------------
    suspend fun boxLookup(code: String): BoxInfo =
        sb.postgrest.rpc("dtf_box_lookup", buildJsonObject { put("p_code", code) }).decodeAs<BoxInfo>()
    suspend fun boxClaim(code: String, credit: Boolean): BoxClaim =
        sb.postgrest.rpc("dtf_box_claim", buildJsonObject { put("p_code", code); put("p_credit", credit) }).decodeAs<BoxClaim>()

    suspend fun rateOrder(orderId: String, stars: Int, comment: String) {
        sb.postgrest.rpc("dtf_rate_order", buildJsonObject {
            put("p_order", orderId); put("p_stars", stars); put("p_comment", comment)
        })
    }

    suspend fun myRating(orderId: String): Rating? =
        sb.from("dtf_ratings").select { filter { eq("order_id", orderId) } }.decodeList<Rating>().firstOrNull()

    /** Pendant l'impression : demande d'arrêt (alerte chez l'imprimeur, annulation après confirmation). */
    suspend fun requestStop(orderId: String, text: String) {
        sb.postgrest.rpc("dtf_client_request_stop", buildJsonObject { put("p_order", orderId); put("p_reason", text) })
    }
    /** Commande pas encore commencée : annulée tout de suite par le client. */
    suspend fun cancelNew(orderId: String, text: String) {
        sb.postgrest.rpc("dtf_client_cancel_new", buildJsonObject { put("p_order", orderId); put("p_reason", text) })
    }
    suspend fun reportIssue(orderId: String, text: String) {
        sb.postgrest.rpc("dtf_report_issue", buildJsonObject {
            put("p_order", orderId)
            put("p_description", text)
        })
    }

    /** Compte existant sans profil DTF (ex. ancien compte) : on le complète. */
    suspend fun createProfile(p: NewProfileInput) {
        val id = uid ?: return
        sb.from("dtf_profiles").insert(NewProfile(id, "client", p.fullName, p.phone, p.wilaya, p.commune, p.address))
        ClientSharedReads.invalidateProfile()
    }

    /** Octets d'une image déjà envoyée (pour « refaire la commande »). */
    suspend fun downloadImage(path: String): ByteArray =
        sb.storage.from(Supa.BUCKET).downloadAuthenticated(path)

    // ---------------- Chat ----------------
    suspend fun messages(): List<ChatMessage> {
        val id = uid ?: return emptyList()
        return sb.from("dtf_messages").select {
            filter { eq("client_id", id) }
            order("created_at", SortOrder.ASCENDING)
            limit(500)
        }.decodeList()
    }

    suspend fun sendMessage(body: String, orderId: String?) {
        val id = uid ?: return
        val linked=if(ClientSharedReads.enabled)orderId?.trim()?.takeIf{it.isNotEmpty()} else orderId
        if(ClientSharedReads.enabled){check(ClientSharedReads.awaitSession()&&uid==id){"Session unavailable"};require(body.isNotBlank()){ tr("الرسالة فارغة") }}
        if(ClientSharedReads.enabled)sb.from("dtf_messages").insert(buildJsonObject{put("client_id",id);put("sender_id",id);put("from_staff",false);put("order_id",linked);put("body",body)})
        else sb.from("dtf_messages").insert(NewChatMessage(id, id, false, linked, body))
    }

    suspend fun markChatRead() {
        sb.postgrest.rpc("dtf_chat_mark_read", buildJsonObject { })
    }

    // ---------------- Notifications ----------------
    suspend fun notifications(): List<AppNotification> {
        val id = uid ?: return emptyList()
        return sb.from("dtf_notifications").select {
            filter { eq("user_id", id) }
            order("created_at", SortOrder.DESCENDING)
            limit(100)
        }.decodeList()
    }

    suspend fun markRead(id: Long) {
        sb.from("dtf_notifications").update({ set("read", true) }) { filter { eq("id", id) } }
    }

    suspend fun markAllRead() {
        val me = uid ?: return
        sb.from("dtf_notifications").update({ set("read", true) }) {
            filter { eq("user_id", me); eq("read", false) }
        }
    }

    internal suspend fun syncCheckpoint(cursor:JsonObject?):ClientSyncCheckpoint=sb.postgrest.rpc("dtf_client_sync_checkpoint",buildJsonObject{put("p_cursor",cursor?:kotlinx.serialization.json.JsonNull)}).decodeAs<ClientSyncCheckpoint>()

    // ---------------- Temps réel ----------------
    /** Coalesce bursts independently so an order and a chat event both get refreshed. */
    @OptIn(FlowPreview::class)
    internal suspend fun liveChanges(): Flow<ClientRefresh> {
        val ch = sb.channel("dtf-live-${uid ?: "anon"}-${System.currentTimeMillis()}")
        val owner=uid?:error("Session changed")
        fun events(source:String,column:String,values:List<String>)=ch.postgresChangeFlow<PostgresAction.Insert>(schema="public"){
            table=source
            if(values.size==1)filter(column,FilterOperator.EQ,values.first()) else filter(column,FilterOperator.IN,values)
        }.mapNotNull{change->clientSection(change.record["section"]?.jsonPrimitive?.contentOrNull.orEmpty())}
        val updates=merge(
            events("dtf_client_sync_events","owner_id",listOf(owner,"00000000-0000-0000-0000-000000000000")),
            events("dtf_section_events","section",listOf("catalog")),
            events("dtf_client_refresh_events","user_id",listOf(owner)),
            ch.status.map { if(it.name=="SUBSCRIBED")ClientRefresh.CONNECTED else ClientRefresh.DISCONNECTED }
        )
        ch.subscribe()
        return updates
    }

    suspend fun stopLive() {
        runCatching { sb.realtime.removeAllChannels() }
    }
}

/** Miniature 400 px (WebP, transparence conservée) pour un affichage rapide côté atelier. */
fun makeThumb(bytes: ByteArray, max: Int = 400): ByteArray? = runCatching {
    val bounds = android.graphics.BitmapFactory.Options().apply { inJustDecodeBounds = true }
    android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
    var sample = 1
    while (bounds.outWidth / (sample * 2) >= max && bounds.outHeight / (sample * 2) >= max) sample *= 2
    val bmp = android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.size,
        android.graphics.BitmapFactory.Options().apply { inSampleSize = sample }) ?: return null
    val scale = minOf(1f, max.toFloat() / maxOf(bmp.width, bmp.height))
    val small = if (scale < 1f) android.graphics.Bitmap.createScaledBitmap(bmp, (bmp.width * scale).toInt().coerceAtLeast(1), (bmp.height * scale).toInt().coerceAtLeast(1), true) else bmp
    val out = java.io.ByteArrayOutputStream()
    @Suppress("DEPRECATION")
    val fmt = if (android.os.Build.VERSION.SDK_INT >= 30) android.graphics.Bitmap.CompressFormat.WEBP_LOSSY else android.graphics.Bitmap.CompressFormat.WEBP
    small.compress(fmt, 78, out)
    out.toByteArray()
}.getOrNull()

private fun webp(bmp: android.graphics.Bitmap): ByteArray = java.io.ByteArrayOutputStream().also { out ->
    @Suppress("DEPRECATION")
    bmp.compress(if (android.os.Build.VERSION.SDK_INT >= 30) android.graphics.Bitmap.CompressFormat.WEBP_LOSSY else android.graphics.Bitmap.CompressFormat.WEBP, 82, out)
}.toByteArray()

/** Aperçu d'un fichier prêt lu depuis son Uri : image, PDF ou AI compatible PDF. Les TIF et PSD sont faits à l'atelier. */
fun makeFileThumb(cr: android.content.ContentResolver, img: ImageUpload): ByteArray? = runCatching {
    val uri = img.uri ?: return null
    when (img.fileName.substringAfterLast('.', "").lowercase()) {
        "png", "jpg", "jpeg", "webp" -> {
            val bounds = android.graphics.BitmapFactory.Options().apply { inJustDecodeBounds = true }
            cr.openInputStream(uri)?.use { android.graphics.BitmapFactory.decodeStream(it, null, bounds) }
            val long = maxOf(bounds.outWidth, bounds.outHeight); if (long <= 0) return null
            var sample = 1; while (long / (sample * 2) >= 1600) sample *= 2
            val bmp = cr.openInputStream(uri)?.use { android.graphics.BitmapFactory.decodeStream(it, null, android.graphics.BitmapFactory.Options().apply { inSampleSize = sample }) } ?: return null
            webp(bmp)
        }
        "pdf", "ai" -> {
            if (img.size > 60L * 1024 * 1024) return null
            cr.openFileDescriptor(uri, "r")?.use { fd -> android.graphics.pdf.PdfRenderer(fd).use { pdf -> pdf.openPage(0).use { page ->
                // Le fichier est mesuré sur sa zone de coupe : on retire la marge autour (points PDF : 72 par pouce).
                val pt = 72 / 2.54; val w = img.widthCm * pt; val h = img.heightCm * pt
                val cut = w > page.width * .5 && h > page.height * .5 && w <= page.width + 1 && h <= page.height + 1
                val bw = if (cut) minOf(w, page.width.toDouble()) else page.width.toDouble(); val bh = if (cut) minOf(h, page.height.toDouble()) else page.height.toDouble()
                val k = minOf(6.0, kotlin.math.sqrt(6e6 / (bw * bh)), 8000 / maxOf(bw, bh))
                val bmp = android.graphics.Bitmap.createBitmap((bw * k).toInt().coerceAtLeast(1), (bh * k).toInt().coerceAtLeast(1), android.graphics.Bitmap.Config.ARGB_8888)
                val m = android.graphics.Matrix().apply { postTranslate((-(page.width - bw) / 2).toFloat(), (-(page.height - bh) / 2).toFloat()); postScale(k.toFloat(), k.toFloat()) }
                page.render(bmp, null, m, android.graphics.pdf.PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                webp(bmp)
            } } }
        }
        else -> null
    }
}.getOrNull()

data class NewProfileInput(
    val fullName: String,
    val phone: String,
    val wilaya: String?,
    val commune: String?,
    val address: String?,
)

/** Only retry read operations: never repeat writes or payments automatically. */
fun isTransientReadError(e: Throwable): Boolean =
    generateSequence(e) { it.cause }.take(8).any { cause ->
        cause is java.io.IOException ||
            listOf("Unable to resolve host", "timeout", "timed out", "Failed to connect",
                "connection reset", "network is unreachable", "connection closed")
                .any { cause.message.orEmpty().contains(it, ignoreCase = true) }
    }

suspend fun <T> retryRead(block: suspend () -> T): T {
    for (attempt in 0..2) {
        try { return block() }
        catch (e: kotlinx.coroutines.CancellationException) { throw e }
        catch (e: Exception) {
            if (attempt == 2 || !isTransientReadError(e)) throw e
            kotlinx.coroutines.delay(if (attempt == 0) 500L else 1500L)
        }
    }
    error("Unreachable")
}

/** Traduit les erreurs fréquentes en arabe. */
fun friendlyError(e: Throwable): String {
    if (e is kotlinx.coroutines.TimeoutCancellationException) return tr("تعذّر الاتصال بالخادم مؤقتًا — أعد المحاولة")
    val m = e.message ?: return tr("حدث خطأ غير متوقع")
    return when {
        m.contains("Invalid login credentials", true) -> tr("البريد أو كلمة السر غير صحيحة")
        m.contains("Email not confirmed", true) -> tr("أكّد بريدك الإلكتروني أولاً (تحقق من رسائلك)")
        m.contains("already registered", true) || m.contains("already been registered", true) -> tr("هذا البريد مسجّل من قبل")
        m.contains("Password should be", true) -> tr("كلمة السر قصيرة (6 أحرف على الأقل)")
        m.contains("Unable to resolve host", true) || m.contains("timeout", true) || m.contains("Failed to connect", true) ->
            tr("تعذّر الاتصال بالخادم مؤقتًا")
        m.contains("Compte client requis") -> tr("هذا الحساب خاص بالورشة، استعمل حساب زبون")
        else -> tr(m.lineSequence().first().take(160))
    }
}

@kotlinx.serialization.Serializable
data class BoxInfo(
    val code: Long = 0, val status: String = "", @kotlinx.serialization.SerialName("delivery_mode") val deliveryMode: String = "",
    val meters: Double = 0.0, val files: Int = 0, val total: Double = 0.0, val paid: Double = 0.0, val due: Double = 0.0,
    @kotlinx.serialization.SerialName("credit_allowed") val creditAllowed: Boolean = false,
    @kotlinx.serialization.SerialName("can_claim") val canClaim: Boolean = false,
    // Un seul bon pour un sac de plusieurs commandes : le serveur renvoie alors leur nombre et leurs numéros.
    val count: Int = 0, val orders: List<BoxOrder> = emptyList(),
) {
    /** « 116 · MD120 · MD121 » : se place après le « MD » des textes existants. */
    val codes: String get() = if (count > 1 && orders.isNotEmpty()) orders.joinToString(" · MD") { it.code.toString() } else code.toString()
}
@kotlinx.serialization.Serializable
data class BoxOrder(val code: Long = 0, val due: Double = 0.0)
@kotlinx.serialization.Serializable
data class BoxClaim(val state: String = "", val amount: Double = 0.0, val code: Long = 0)
