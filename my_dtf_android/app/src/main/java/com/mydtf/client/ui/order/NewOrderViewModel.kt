package com.mydtf.client.ui.order

import com.mydtf.core.tr

import android.content.Context
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.mydtf.client.data.ImageUpload
import com.mydtf.client.data.ReadyFiles
import com.mydtf.client.data.Order
import com.mydtf.client.data.Profile
import com.mydtf.client.data.Repo
import com.mydtf.client.data.Settings
import com.mydtf.client.data.Service
import com.mydtf.client.data.ShipInfo
import com.mydtf.client.data.OrderOptions
import com.mydtf.client.data.friendlyError
import com.mydtf.core.Algeria
import com.mydtf.core.Commune
import com.mydtf.core.ItemTooWideException
import com.mydtf.core.NestItem
import com.mydtf.core.NestResult
import com.mydtf.core.NestingEngine
import com.mydtf.core.PricingSettings
import com.mydtf.core.Quote
import com.mydtf.core.Wilaya
import com.mydtf.core.computeQuote
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Locale
import kotlin.math.roundToInt

class PickedImage(
    val id: String,
    val uri: Uri,
    val name: String,
    val mime: String,
    val bytes: ByteArray,
    val pxW: Int,
    val pxH: Int,
    /** Fichier prêt à imprimer (PSD, TIF, PNG, PDF, AI) : non chargé en mémoire. */
    val ready: Boolean = false,
    val ext: String = "",
    val size: Long = bytes.size.toLong(),
) {
    /** Effacé ou déplacé sur le téléphone depuis que la commande est gardée : à choisir de nouveau. */
    var missing by mutableStateOf(false)
    /** Taille imposée par le fichier (PSD/TIF) : non modifiable. */
    var fixed by mutableStateOf(false)
    var dpi by mutableStateOf(0)
    var width by mutableStateOf("")
    var height by mutableStateOf("")
    var qty by mutableStateOf("1")
    var lockRatio by mutableStateOf(pxW > 0 && pxH > 0)

    /** Ce que le client demande au designer pour cette image. */
    var wishes by mutableStateOf(emptySet<Int>())
    var wish by mutableStateOf("")
    val wishText: String get() = (wishes.sorted().map { WISHES[it] } + wish.trim()).filter { it.isNotEmpty() }.joinToString("، ")

    val w: Double? get() = width.replace(',', '.').toDoubleOrNull()
    val h: Double? get() = height.replace(',', '.').toDoubleOrNull()
    val q: Int? get() = qty.toIntOrNull()
    val valid: Boolean get() = (w ?: 0.0) > 0 && (h ?: 0.0) > 0 && (q ?: 0) > 0

    fun updateWidth(v: String) {
        if (fixed) return
        width = clean(v)
        if (lockRatio) w?.let { height = fmt(it * pxH / pxW) }
    }

    fun updateHeight(v: String) {
        if (fixed) return
        height = clean(v)
        if (lockRatio) h?.let { width = fmt(it * pxW / pxH) }
    }

    internal fun draft() = DraftImage(id, uri.toString(), name, mime, ext, size, pxW, pxH, ready, width, height, qty, lockRatio, fixed, dpi, wishes.sorted(), wish)
    internal fun restore(d: DraftImage) = apply { fixed = d.fixed; dpi = d.dpi; width = d.width; height = d.height; qty = d.qty; lockRatio = d.lock; wishes = d.wishes.toSet(); wish = d.wish }

    private fun clean(v: String) = v.filter { it.isDigit() || it == '.' || it == ',' }.take(6)
    private fun fmt(d: Double): String {
        val r = (d * 10).roundToInt() / 10.0
        return if (r % 1.0 == 0.0) r.toInt().toString() else String.format(Locale.US, "%.1f", r)
    }
}

/** Demandes courantes au designer ; envoyées en arabe, la langue de l'atelier. */
internal val WISHES = listOf("احذف الخلفية", "حسّن الصورة", "غيّر الألوان", "أضف اسماً أو رقماً", "رتّبها فقط")

internal val FILM_CM = Regex("(\\d{2,3})\\s*cm", RegexOption.IGNORE_CASE)

/** Largeur de film écrite dans le nom du service (« AUTOCOLANT 48 cm »), sinon celle des réglages. */
internal fun filmWidthOf(name: String?, default: Double): Double =
    name?.let { FILM_CM.find(it)?.groupValues?.get(1)?.toDoubleOrNull() }?.takeIf { it in 10.0..200.0 }?.coerceAtMost(default) ?: default

class NewOrderViewModel : ViewModel() {
    val filmWidth: Double get() = filmWidthOf(currentService?.name, settings?.filmWidthCm ?: 58.0)
    val images = mutableStateListOf<PickedImage>()
    val basket=mutableStateListOf<com.mydtf.client.data.GroupLine>()
    var groupRequest by mutableStateOf<String?>(null);private set
    private var singleRequest:String?=null
    val basketTotal get()=basket.sumOf{it.amount}
    val totalPrint get()=(quote?.printAmount?:0.0)+basketTotal+cutFee
    var rewardChoices by mutableStateOf(emptyList<com.mydtf.client.ui.rewards.RewardChoice>());private set
    var selectedRewardId by mutableStateOf<String?>(null)
    var rewardsActive by mutableStateOf(false);private set
    var groupRewardsReady by mutableStateOf(false);private set
    private var loadingRewards=false
    private fun rewardBase(c:com.mydtf.client.ui.rewards.RewardChoice)=basket.filter{it.service in c.services}.sumOf{it.amount}+(if(service in c.services)(quote?.printAmount?:0.0)+cutFee else 0.0)
    val eligibleRewards get()=if(!rewardsActive||(basket.isNotEmpty()&&!groupRewardsReady)) emptyList() else rewardChoices.filter{rewardBase(it)>0&&rewardBase(it)>=it.minimumUse}
    val selectedReward get()=eligibleRewards.firstOrNull{it.id==selectedRewardId}
    val rewardDiscountEstimate get()=selectedReward?.let{it.estimate(rewardBase(it))}?:0.0
    fun loadRewards(){
        if(loadingRewards)return
        loadingRewards=true
        viewModelScope.launch{
            try{
                val wallet=com.mydtf.client.ui.rewards.loadCheckoutRewards()
                rewardsActive=wallet.active;groupRewardsReady=wallet.groupReady;rewardChoices=wallet.choices
            }catch(e:kotlinx.coroutines.CancellationException){throw e}catch(_:Exception){}finally{loadingRewards=false}
        }
    }
    private fun currentLine():com.mydtf.client.data.GroupLine?{val r=nestState.result?:return null;val q=quote?:return null;if(!images.all{it.valid&&!it.missing}||images.isEmpty())return null;return com.mydtf.client.data.GroupLine(service,currentService?.name?:service,kind,r.lengthCm,q.printAmount,images.map(::upload))}
    private fun upload(it:PickedImage)=ImageUpload(it.name,it.bytes,it.mime,it.w!!,it.h!!,it.q!!,uri=if(it.ready)it.uri else null,size=it.size,track=if(it.ready)draftId?.let{d->Drafts.track(d,it.id)}else null)
    fun addService(){if(sending||groupRequest!=null)return;val next=activeServices.firstOrNull{v->v.id!=service&&basket.none{it.service==v.id}}?:return;val line=currentLine()?:return;basket.add(line);keptWishes.add(wishNote());keptFiles.add(images.map{it.draft()});selectedRewardId=null;images.clear();service=next.id;kind="design";mode="pickup";step=0}
    fun removeSaved(index:Int){if(!sending&&groupRequest==null){basket.removeAt(index);if(index<keptWishes.size)keptWishes.removeAt(index);if(index<keptFiles.size)keptFiles.removeAt(index)}}
    private val seq = java.util.concurrent.atomic.AtomicInteger()
    private fun nextId() = "img${seq.incrementAndGet()}"

    var step by mutableStateOf(0)
    /** design = photos à préparer par un designer ; ready = fichier prêt, envoyé directement à l'imprimeur. */
    var kind by mutableStateOf("design"); private set
    private val keptWishes = mutableListOf<String>()
    private val keptFiles = mutableListOf<List<DraftImage>>()
    private fun wishNote() = if (kind == "ready") "" else images.filter { it.wishText.isNotEmpty() }.joinToString("\n") { "${it.name}: ${it.wishText}" }
    /** Remarque du client, suivie des demandes au designer, image par image. */
    internal fun fullNote(): String? = (listOf(note.trim()) + keptWishes + wishNote()).filter { it.isNotEmpty() }.joinToString("\n").ifEmpty { null }
    fun chooseKind(k: String) { if (k != kind && !sending && !importing) { images.clear(); kind = k } }
    var mode by mutableStateOf("pickup")
    var name by mutableStateOf("")
    var phone by mutableStateOf("")
    var wilaya by mutableStateOf<Wilaya?>(null)
    var commune by mutableStateOf<Commune?>(null)
    var address by mutableStateOf("")
    var note by mutableStateOf("")

    var importing by mutableStateOf(false); private set
    var sending by mutableStateOf(false); private set
    var progress by mutableStateOf<String?>(null); private set
    var uploadFraction by mutableStateOf<Float?>(null); private set
    var error by mutableStateOf<String?>(null)
    var created by mutableStateOf<Order?>(null); private set

    var settings by mutableStateOf<Settings?>(null)
    private var prefilled = false

    var special by mutableStateOf<Double?>(null)
    /** Services actifs ; DTF garde les prix des réglages et le prix spécial du client, les autres ont leur propre prix. */
    var services by mutableStateOf<List<Service>>(emptyList())
    var service by mutableStateOf("dtf")
    val activeServices: List<Service> get() = services.filter { it.active }
    val currentService: Service? get() = services.firstOrNull { it.id == service }
    // Options : matière (clear / matte / gloss), couleur, découpe.
    var colors by mutableStateOf<List<com.mydtf.client.data.OptionColor>>(emptyList())
    var optMaterial by mutableStateOf<String?>(null)
    var optColor by mutableStateOf<String?>(null)
    var optCut by mutableStateOf(false)
    fun resetOptions() { optMaterial = null; optColor = null; optCut = false }
    val cutAllowed: Boolean get() = currentService?.let { it.cutMode == "paid" || (it.cutMode == "free_single" && images.size == 1) } == true
    val cutFee: Double get() = if (optCut && cutAllowed && currentService?.cutMode == "paid") currentService?.cutFee ?: 0.0 else 0.0
    val optionsOk: Boolean get() = currentService?.hasMaterial != true || (optMaterial != null && (optMaterial == "clear" || optColor != null))
    val optionsLabel: String get() = listOfNotNull(mapOf("clear" to tr("ترانسبارون"), "matte" to tr("مات"), "gloss" to tr("بريون"))[optMaterial], optColor.takeIf { optMaterial != "clear" }, if (optCut && cutAllowed) tr("مع القصّ") else null).joinToString(" · ")
    private fun pricingFor(s: Settings): PricingSettings {
        val v = currentService
        return if (service == "dtf" || v == null) PricingSettings(s.pricePerMeter, s.minOrderAmount, s.meterRoundingStep, s.priceTiers.map { it.minM to it.price }, com.mydtf.client.data.MyPrices.of("dtf", special))
        else PricingSettings(v.pricePerMeter, v.minOrderAmount, s.meterRoundingStep, v.priceTiers.map { it.minM to it.price }, com.mydtf.client.data.MyPrices.of(v.id))
    }
    val pricing: PricingSettings? get() = settings?.let { pricingFor(it) }
    fun prefill(p: Profile?) {
        if (prefilled || p == null) return
        prefilled = true
        special = p.specialPrice
        if (restored) return
        name = p.fullName
        phone = p.phone
        wilaya = Algeria.wilayaByName(p.wilaya)
        commune = Algeria.communeByName(wilaya, p.commune)
        address = p.address.orEmpty()
    }

    /** Frais de livraison (tarifs de la société, recalculés aussi par le serveur) ; null = inconnu. */
    val deliveryFee: Int? get() = when (mode) { "pickup" -> 0; "stopdesk" -> commune?.deskFee ?: wilaya?.desk; else -> commune?.homeFee ?: wilaya?.home }
    /** Yalidine : la livraison se paie au livreur, elle n'entre pas dans le montant de la commande. */
    val courierPays: Boolean get() = Algeria.courierPays && mode != "pickup"
    /** Part de la livraison incluse dans le total affiché. */
    val freeShip: Boolean get() {
        val min = settings?.freeShipMin ?: 0.0
        return mode != "pickup" && min > 0 && (quote?.printAmount ?: 0.0) > min
    }
    val feeInTotal: Int get() = if (courierPays || freeShip) 0 else (deliveryFee ?: 0)
    /** Pas de bureau dans la wilaya choisie → le retrait au stop desk est impossible. */
    val deskUnavailable: Boolean get() = Algeria.isLive && wilaya != null && wilaya?.hasDesk == false
    fun chooseMode(m: String) {
        if (groupRequest!=null || (basket.isNotEmpty() && m!="pickup") || (m == "stopdesk" && deskUnavailable)) return
        mode = m
        if (m == "stopdesk" && commune?.desk == false) commune = null
    }

    /** Lecture des images choisies (octets + dimensions en pixels) hors du thread UI. */
    fun addImages(context: Context, uris: List<Uri>) {
        if (uris.isEmpty() || importing || sending) return
        importing = true
        viewModelScope.launch {
            val picked = withContext(Dispatchers.IO) {
                uris.mapNotNull { uri ->
                    runCatching {
                        val cr = context.contentResolver
                        val bytes = cr.openInputStream(uri)!!.use { it.readBytes() }
                        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts)
                        var display = "image.jpg"
                        cr.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                            if (c.moveToFirst()) display = c.getString(0) ?: display
                        }
                        val mime = cr.getType(uri) ?: "image/jpeg"
                        PickedImage(nextId(), uri, display, mime, bytes, opts.outWidth, opts.outHeight)
                    }.getOrNull()
                }
            }
            images.addAll(picked)
            importing = false
        }
    }

    /** Fichiers prêts : nom, taille et dimensions lues dans l'en-tête, sans charger le fichier en mémoire. */
    fun addReadyFiles(context: Context, uris: List<Uri>) {
        if (uris.isEmpty() || importing || sending) return
        val route=kind
        importing = true
        viewModelScope.launch {
            val refused = mutableListOf<String>()
            val picked = withContext(Dispatchers.IO) {
                uris.mapNotNull { read(context, it, route, refused) }
            }
            images.addAll(picked)
            if (refused.isNotEmpty()) error = refused.joinToString("\n")
            importing = false
        }
    }

    private fun read(context: Context, uri: Uri, route: String, refused: MutableList<String>): PickedImage? = runCatching {
        val cr = context.contentResolver
        var display = "file"; var size = -1L
        cr.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
            if (c.moveToFirst()) { display = c.getString(0) ?: display; if (!c.isNull(1)) size = c.getLong(1) }
        }
        val ext = ReadyFiles.ext(display)
        if (ext !in ReadyFiles.EXT) { refused += tr("{0}: الصيغ المقبولة PNG · JPG · PSD · TIFF · AI · PDF · WEBP", display); return@runCatching null }
        if(size<=0)size=cr.openAssetFileDescriptor(uri,"r")?.use{it.length}?:-1L
        if(size<=0){refused += tr("{0}: حجم الملف غير معروف أو فارغ", display);return@runCatching null}
        val lasting = runCatching { cr.takePersistableUriPermission(uri,android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION) }.isSuccess
        if (size > ReadyFiles.MAX_BYTES) { refused += tr("{0}: الملف أكبر من 2 جيغا", display); return@runCatching null }
        val d = ReadyFiles.readDims(cr, uri, display)
        val mime = cr.getType(uri) ?: "application/octet-stream"
        val stream=route=="ready"||ext !in ReadyFiles.PREVIEW||size>40L*1024*1024
        val bytes=if(stream)ByteArray(0) else cr.openInputStream(uri)?.use{it.readBytes()}?:throw IllegalStateException(tr("تعذر قراءة الملف"))
        if(!stream && bytes.size.toLong()!=size){refused += tr("{0}: تغيّر حجم الملف أو لم يكتمل قراءته", display);return@runCatching null}
        val id = nextId()
        val source = (if (lasting) null else draftId?.let { Drafts.copy(context, it, id, ext, uri, size) }) ?: uri
        PickedImage(id, source, display, mime, bytes, d?.pxW ?: 0, d?.pxH ?: 0, ready = stream, ext = ext, size = size).apply {
            lockRatio = false
            if (d?.wCm != null && d.hCm != null) { width = fmtNum(d.wCm); height = fmtNum(d.hCm); dpi = d.dpi; fixed = route=="ready" && ext in ReadyFiles.LOCKED }
            lockRatio = pxW > 0 && pxH > 0
            if(route=="design"&&width.isEmpty()&&ext in ReadyFiles.PREVIEW&&lockRatio){width="10";height=fmtNum(10.0*pxH/pxW)}
        }
    }.getOrNull()

    fun remove(img: PickedImage) { images.remove(img); draftId?.let { Drafts.drop(it, img.id) } }

    /** Un fichier effacé du téléphone est choisi de nouveau : sa taille, ses copies et ses consignes restent. */
    fun replace(context: Context, old: PickedImage, uri: Uri?) {
        if (uri == null || importing || sending) return
        importing = true; error = null
        val route = kind
        viewModelScope.launch {
            val refused = mutableListOf<String>()
            val new = withContext(Dispatchers.IO) { read(context, uri, route, refused) }
            val at = images.indexOf(old)
            if (new != null && at >= 0) {
                if (!new.fixed) {
                    new.lockRatio = false
                    new.width = old.width; new.height = old.height; new.dpi = old.dpi
                    val same = old.pxW <= 0 || new.pxW <= 0 || kotlin.math.abs(old.pxH.toDouble() / old.pxW - new.pxH.toDouble() / new.pxW) < .02
                    new.lockRatio = old.lockRatio && new.pxW > 0
                    if (new.lockRatio && !same) new.updateWidth(old.width)
                }
                new.qty = old.qty; new.wishes = old.wishes; new.wish = old.wish
                images[at] = new; focus = new.id
                draftId?.let { Drafts.drop(it, old.id) }
            } else if (new == null) refused.ifEmpty { listOf(tr("تعذر قراءة الملف")) }.let { error = it.joinToString("\n") }
            importing = false
        }
    }

    private var reordered = false

    /** « Refaire la même commande » : recharge les images et mesures d'une ancienne commande. */
    fun loadFrom(context: Context, orderId: String) {
        if (reordered || restored) return
        reordered = true
        importing = true
        viewModelScope.launch {
            try {
                val rows = Repo.orderImages(orderId)
                if(rows.any{it.storage=="r2"})throw IllegalStateException(tr("أعد إرفاق الملفات الأصلية من جهازك لتكرار هذه الطلبية"))
                val picked = withContext(Dispatchers.IO) {
                    rows.mapIndexed { i, r ->
                        val bytes = Repo.downloadImage(r.storagePath)
                        val name = r.storagePath.substringAfterLast('/').substringAfter('_')
                        val id = nextId()
                        val f = (draftId?.let { java.io.File(Drafts.dir(it).apply { mkdirs() }, "f_$id.${ReadyFiles.ext(name).ifEmpty { "jpg" }}") } ?: java.io.File(context.cacheDir, "reorder_${i}_$name")).apply { writeBytes(bytes) }
                        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts)
                        val mime = if (name.lowercase().endsWith(".png")) "image/png" else "image/jpeg"
                        PickedImage(id, Uri.fromFile(f), name, mime, bytes, opts.outWidth, opts.outHeight).apply {
                            lockRatio = false
                            width = fmtNum(r.widthCm); height = fmtNum(r.heightCm); qty = r.quantity.toString()
                            lockRatio = pxW > 0
                        }
                    }
                }
                images.addAll(picked)
            } catch (e: Exception) {
                error = friendlyError(e)
            } finally { importing = false }
        }
    }

    private fun fmtNum(d: Double) = if (d % 1.0 == 0.0) d.toInt().toString() else d.toString()

    val nestState by derivedStateOf {
        val s = settings ?: return@derivedStateOf NestOutcome(null, null)
        val items = images.filter { it.valid }.map { NestItem(it.id, it.w!!, it.h!!, it.q!!) }
        try {
            val r = NestingEngine(filmWidth, s.gapCm, s.allowRotation).nest(items)
            NestOutcome(r, null)
        } catch (e: ItemTooWideException) {
            val idx = images.indexOfFirst { it.id == e.itemId } + 1
            NestOutcome(null, tr("الصورة رقم {0} أعرض من الفيلم ({1} سم) حتى بعد تدويرها", idx, filmWidth.toInt()))
        }
    }

    val quote: Quote? by derivedStateOf {
        val s = settings ?: return@derivedStateOf null
        val r = nestState.result ?: return@derivedStateOf null
        if (r.placements.isEmpty()) null
        else computeQuote(r.lengthCm, pricingFor(s))
    }

    val copies: Int get() = images.sumOf { if (it.valid) it.q!! else 0 }

    fun stepValid(i: Int): Boolean = when (i) {
        0 -> basket.none{it.service==service} && optionsOk && images.isNotEmpty() && images.all { it.valid && !it.missing } && nestState.error == null && nestState.result != null
        1 -> quote != null
        2 -> mode == "pickup" || (
            name.isNotBlank() && phone.replace(" ", "").length >= 9 && wilaya != null && commune != null &&
                !(mode == "stopdesk" && (deskUnavailable || commune?.desk == false)) &&
                (mode == "stopdesk" || address.isNotBlank())
            )
        else -> true
    }

    private var appContext: Context? = null
    fun send(context: Context) { appContext = context.applicationContext; send() }

    // ---------------- Commande gardée sur le téléphone jusqu'à son envoi ----------------
    private var draftId: String? = null
    private var last: Draft? = null
    /** Reprise d'une commande gardée : rien de ce que le client a réglé n'est remplacé par les valeurs de départ. */
    var restored = false; private set
    /** Le service de l'accueil a déjà été repris. */
    var placed = false
    var opening by mutableStateOf(false); private set
    /** Fichier à montrer après une reprise ou un remplacement. */
    var focus by mutableStateOf<String?>(null)
    /** Envoi coupé : il repart seul dès que tout est prêt. */
    private var resume by mutableStateOf(false)
    private var sentAs: String? = null
    private var orders = emptyList<String>()
    private var groupId: String? = null
    private var reached: Float? = null
    private val request get() = groupRequest ?: singleRequest
    val lost: Boolean get() = images.any { it.missing }

    /** À appeler avant le premier affichage : retrouve la commande [id] si elle existe, puis garde chaque changement. */
    fun keep(context: Context, id: String, way: String? = null) {
        if (draftId != null) return
        draftId = id; appContext = context.applicationContext
        val saved = Drafts[id]
        if (saved != null) restore(context.applicationContext, saved) else if (way != null) kind = way
        viewModelScope.launch { androidx.compose.runtime.snapshotFlow { opening to draft() }.collectLatest { kotlinx.coroutines.delay(350); save() } }
    }

    private fun restore(context: Context, d: Draft) {
        restored = true; placed = true; opening = true; last = d
        kind = d.kind; service = d.service; step = d.step; mode = d.mode
        name = d.name; phone = d.phone; address = d.address; note = d.note
        wilaya = Algeria.wilayaByName(d.wilaya); commune = Algeria.communeByName(wilaya, d.commune)
        optMaterial = d.material; optColor = d.color; optCut = d.cut; selectedRewardId = d.coupon
        if (d.group) groupRequest = d.request else singleRequest = d.request
        sentAs = d.sentAs; orders = d.orders; groupId = d.groupId; reached = d.part
        seq.set(d.files.maxOfOrNull { it.id.removePrefix("img").toIntOrNull() ?: 0 } ?: 0)
        viewModelScope.launch {
            val lines = d.lines.map { l -> l to l.files.map { f -> withContext(Dispatchers.IO) { reopen(context, f) } } }
            val gone = lines.filter { (_, f) -> f.any { it.missing } }
            lines.filter { it !in gone }.forEach { (l, f) ->
                basket.add(com.mydtf.client.data.GroupLine(l.service, l.name, l.kind, l.lengthCm, l.amount, f.map(::upload))); keptWishes.add(l.wish); keptFiles.add(l.files)
            }
            if (gone.isNotEmpty()) { forget(); error = tr("ملفات {0} لم تعد في هاتفك. أضف هذه الخدمة من جديد.", gone.joinToString(tr("، ")) { it.first.name }) }
            images.addAll(d.images.map { f -> withContext(Dispatchers.IO) { reopen(context, f) } })
            images.firstOrNull { it.missing }?.let { step = 0; focus = it.id }
            resume = d.part != null && !lost && gone.isEmpty()
            opening = false
            if (d.mode != "pickup") { Repo.loadShipping(); if (wilaya?.fr == d.wilaya || wilaya == null) { wilaya = Algeria.wilayaByName(d.wilaya); if (commune == null || commune?.fr == d.commune) commune = Algeria.communeByName(wilaya, d.commune) } }
        }
    }

    private fun reopen(context: Context, d: DraftImage): PickedImage {
        val uri = Uri.parse(d.uri); val cr = context.contentResolver
        fun make(bytes: ByteArray, w: Int, h: Int, size: Long) = PickedImage(d.id, uri, d.name, d.mime, bytes, w, h, ready = d.ready, ext = d.ext, size = size).restore(d)
        return runCatching {
            if (d.ready) {
                val now = cr.openFileDescriptor(uri, "r")!!.use { it.statSize }
                cr.openInputStream(uri)!!.use { it.read() }
                if (now <= 0 || now == d.size) make(ByteArray(0), d.pxW, d.pxH, d.size)
                else ReadyFiles.readDims(cr, uri, d.name).let { n -> make(ByteArray(0), n?.pxW ?: 0, n?.pxH ?: 0, now) }
            } else {
                val bytes = cr.openInputStream(uri)!!.use { it.readBytes() }
                require(bytes.isNotEmpty())
                if (bytes.size.toLong() == d.size) make(bytes, d.pxW, d.pxH, d.size)
                else BitmapFactory.Options().apply { inJustDecodeBounds = true; BitmapFactory.decodeByteArray(bytes, 0, bytes.size, this) }.let { o -> make(bytes, o.outWidth, o.outHeight, bytes.size.toLong()) }
            }
        }.getOrElse { make(ByteArray(0), d.pxW, d.pxH, d.size).apply { missing = true } }
    }

    /** Ce que le serveur compare quand un envoi est repris : au moindre changement il faut une nouvelle demande. */
    internal fun signature(): String {
        fun f(l: List<ImageUpload>) = l.joinToString(";") { "${it.fileName}|${it.size}|${it.widthCm}|${it.heightCm}|${it.quantity}" }
        return (listOf(kind, service, mode, nestState.result?.lengthCm, name.trim(), phone.replace(" ", ""), fullNote()) +
            (if (mode == "pickup") emptyList() else listOf(wilaya?.fr, commune?.fr, address.trim())) +
            basket.map { "${it.service}|${it.kind}|${it.lengthCm}|${f(it.images)}" } + f(images.filter { it.valid }.map(::upload))).joinToString("¦")
    }

    private fun draft(): Draft? {
        val id = draftId ?: return null
        if (images.isEmpty() && basket.isEmpty()) return null
        val known = settings != null && services.isNotEmpty()
        val same = request != null && (!known || lost || signature() == sentAs)
        return Draft(
            id, 0, kind, service, currentService?.name ?: last?.serviceName, step, mode, name, phone, wilaya?.fr, commune?.fr, address, note, optMaterial, optColor, optCut, selectedRewardId,
            images.map { it.draft() }, basket.mapIndexed { i, l -> DraftLine(l.service, l.name, l.kind, l.lengthCm, l.amount, keptWishes.getOrElse(i) { "" }, keptFiles.getOrElse(i) { emptyList() }) },
            if (known) (if (quote == null && basket.isEmpty()) 0.0 else totalPrint) else last?.price ?: 0.0,
            request, groupRequest != null, sentAs, orders, groupId, if (same) reached else null,
        )
    }

    fun keepThumb(img: PickedImage, b: android.graphics.Bitmap) { if (!closed && !img.missing) draftId?.let { Drafts.keepThumb(it, img.id, b) } }
    fun thumb(img: PickedImage): android.graphics.Bitmap? = draftId?.let { Drafts.loadThumb(it, img.id) }

    private var closed = false
    fun save() {
        val id = draftId ?: return
        if (closed || opening) return
        val now = draft()
        if (now == null) { if (last != null && !importing) { Drafts.remove(id); last = null; forget() }; return }
        if (now == last?.copy(at = 0)) return
        last = now.copy(at = System.currentTimeMillis()).also { Drafts.put(it) }
    }
    override fun onCleared() { save(); Drafts.settle() }

    /** La demande entamée ne correspond plus à ce que le client prépare. */
    private fun forget() {
        Drafts.cancelStarted(orders, groupId, "غيّرها الزبون قبل اكتمال الإرسال")
        singleRequest = null; groupRequest = null; sentAs = null; orders = emptyList(); groupId = null; reached = null; resume = false
    }

    /** L'envoi coupé peut repartir : fichiers, prix, livraison et bon de réduction sont là, et rien n'a changé. */
    val canResume: Boolean get() = resume && !opening && !sending && created == null && error == null && services.isNotEmpty() && (0..2).all(::stepValid) && (selectedRewardId == null || selectedReward != null) && signature() == sentAs

    /** Part vraiment arrivée : fichiers finis, et morceaux finis du fichier en cours. */
    internal fun arrived(files: List<ImageUpload>, fraction: Double): Double {
        val total = files.sumOf { it.size }.coerceAtLeast(1L)
        var left = (fraction * total + .5).toLong(); var ok = 0L
        for (f in files) { if (left >= f.size) { ok += f.size; left -= f.size } else { if (f.uri != null) ok += left / ReadyFiles.PART * ReadyFiles.PART; break } }
        return ok.toDouble() / total
    }
    private var noted = 0L
    private fun reach(f: Double) {
        reached = f.toFloat()
        val now = android.os.SystemClock.elapsedRealtime()
        if (now - noted > 1500) { noted = now; viewModelScope.launch { save() } }
    }

    fun send() {
        val r = nestState.result ?: return
        if(sending||created!=null)return
        if(selectedRewardId!=null&&selectedReward==null){error=tr("اختر قسيمة صالحة أو أزلها");return}
        sending = true; error = null; resume = false
        progress = tr("إنشاء الطلبية...")
        val now = signature()
        if (request != null && sentAs != null && sentAs != now) forget()
        sentAs = now; if (reached == null) reached = 0f
        val liquid = com.mydtf.client.ui.components.LiquidFusion.begin(com.mydtf.client.ui.components.LiquidKind.Upload, null, 1000L, showBytes = false)
        viewModelScope.launch {
            try {
                val ship = if (mode == "pickup") ShipInfo(name.trim(), phone.replace(" ", ""))
                else ShipInfo(name.trim(), phone.replace(" ", ""), wilaya?.fr, commune?.fr, address.trim().ifEmpty { null })
                if(basket.isNotEmpty()){
                    val line=currentLine()?:error(tr("تحقق من الملفات"))
                    val request=groupRequest?:java.util.UUID.randomUUID().toString().also{groupRequest=it}
                    val lines=basket.toList()+line
                    save()
                    created=Repo.createGroup(request,lines,ship,fullNote(),appContext?.contentResolver,selectedReward?.id,{o,g->orders=o;groupId=g;save()}){i,n,d,t,f->reach(((i-1)+arrived(lines[i-1].images,f))/n);progress=tr("خدمة {0}/{1} · رفع {2}/{3}", i, n, d, t);liquid.bytes((((i-1)+f)/n*1000).toLong());uploadFraction=(((i-1)+f)/n).toFloat()}
                } else {
                val files = images.map(::upload)
                val request = singleRequest ?: java.util.UUID.randomUUID().toString().also { singleRequest = it }
                save()
                created = Repo.createOrder(
                    estimatedLengthCm = r.lengthCm,
                    deliveryMode = mode,
                    ship = ship,
                    note = fullNote(),
                    images = files,
                    kind = kind,
                    service = service,
                    cr = appContext?.contentResolver,
                    request = request,
                    rewardCouponId = selectedReward?.id,
                    options = currentService?.takeIf { it.hasOptions }?.let { OrderOptions(optMaterial, optColor.takeIf { optMaterial != "clear" }, optCut && cutAllowed) },
                    onStarted = { o, g -> orders = o; groupId = g; save() },
                ) { done, total, f -> reach(arrived(files, f)); liquid.bytes((f * 1000).toLong()); uploadFraction = f.toFloat(); progress = tr("رفع {0} {1} / {2} — {3}%", if (kind == "ready") tr("الملفات") else tr("الصور"), done, total, (f * 100).toInt()) }
                }
                closed = true; draftId?.let { Drafts.remove(it) }
                liquid.bytes(1000L); liquid.finish()
            } catch (e: Exception) {
                liquid.fail()
                // Annulée entre-temps, ou contenu différent : le prochain essai part sur une nouvelle demande.
                if (e.message.orEmpty().let { "الطلبية غير متاحة" in it || "محتوى الطلبية تغيّر" in it || "رقم الطلب مستخدم" in it || "المجموعة ملغاة" in it }) forget()
                error = friendlyError(e)
            } finally {
                sending = false
                uploadFraction = null
                progress = null
                save()
            }
        }
    }
}

data class NestOutcome(val result: NestResult?, val error: String?)
