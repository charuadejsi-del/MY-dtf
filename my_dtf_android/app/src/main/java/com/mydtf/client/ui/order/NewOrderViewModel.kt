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
    private fun currentLine():com.mydtf.client.data.GroupLine?{val r=nestState.result?:return null;val q=quote?:return null;if(!images.all{it.valid}||images.isEmpty())return null;return com.mydtf.client.data.GroupLine(service,currentService?.name?:service,kind,r.lengthCm,q.printAmount,images.map{ImageUpload(it.name,it.bytes,it.mime,it.w!!,it.h!!,it.q!!,uri=if(it.ready)it.uri else null,size=it.size)})}
    fun addService(){if(sending||groupRequest!=null)return;val next=activeServices.firstOrNull{v->v.id!=service&&basket.none{it.service==v.id}}?:return;val line=currentLine()?:return;basket.add(line);keptWishes.add(wishNote());selectedRewardId=null;images.clear();service=next.id;kind="design";mode="pickup";step=0}
    fun removeSaved(index:Int){if(!sending&&groupRequest==null){basket.removeAt(index);if(index<keptWishes.size)keptWishes.removeAt(index)}}
    private var seq = 0

    var step by mutableStateOf(0)
    /** design = photos à préparer par un designer ; ready = fichier prêt, envoyé directement à l'imprimeur. */
    var kind by mutableStateOf("design"); private set
    private val keptWishes = mutableListOf<String>()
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
                        PickedImage("img${++seq}", uri, display, mime, bytes, opts.outWidth, opts.outHeight)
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
                uris.mapNotNull { uri ->
                    runCatching {
                        val cr = context.contentResolver
                        var display = "file"; var size = -1L
                        cr.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
                            if (c.moveToFirst()) { display = c.getString(0) ?: display; if (!c.isNull(1)) size = c.getLong(1) }
                        }
                        val ext = ReadyFiles.ext(display)
                        if (ext !in ReadyFiles.EXT) { refused += tr("{0}: الصيغ المقبولة PNG · JPG · PSD · TIFF · AI · PDF · WEBP", display); return@runCatching null }
                        if(size<=0)size=cr.openAssetFileDescriptor(uri,"r")?.use{it.length}?:-1L
                        if(size<=0){refused += tr("{0}: حجم الملف غير معروف أو فارغ", display);return@runCatching null}
                        runCatching { cr.takePersistableUriPermission(uri,android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION) }
                        if (size > ReadyFiles.MAX_BYTES) { refused += tr("{0}: الملف أكبر من 2 جيغا", display); return@runCatching null }
                        val d = ReadyFiles.readDims(cr, uri, display)
                        val mime = cr.getType(uri) ?: "application/octet-stream"
                        val stream=route=="ready"||ext !in ReadyFiles.PREVIEW||size>40L*1024*1024
                        val bytes=if(stream)ByteArray(0) else cr.openInputStream(uri)?.use{it.readBytes()}?:throw IllegalStateException(tr("تعذر قراءة الملف"))
                        if(!stream && bytes.size.toLong()!=size){refused += tr("{0}: تغيّر حجم الملف أو لم يكتمل قراءته", display);return@runCatching null}
                        PickedImage("img${++seq}", uri, display, mime, bytes, d?.pxW ?: 0, d?.pxH ?: 0, ready = stream, ext = ext, size = size).apply {
                            lockRatio = false
                            if (d?.wCm != null && d.hCm != null) { width = fmtNum(d.wCm); height = fmtNum(d.hCm); dpi = d.dpi; fixed = route=="ready" && ext in ReadyFiles.LOCKED }
                            lockRatio = pxW > 0 && pxH > 0
                            if(route=="design"&&width.isEmpty()&&ext in ReadyFiles.PREVIEW&&lockRatio){width="10";height=fmtNum(10.0*pxH/pxW)}
                        }
                    }.getOrNull()
                }
            }
            images.addAll(picked)
            if (refused.isNotEmpty()) error = refused.joinToString("\n")
            importing = false
        }
    }

    fun remove(img: PickedImage) { images.remove(img) }

    private var reordered = false

    /** « Refaire la même commande » : recharge les images et mesures d'une ancienne commande. */
    fun loadFrom(context: Context, orderId: String) {
        if (reordered) return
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
                        val f = java.io.File(context.cacheDir, "reorder_${i}_$name").apply { writeBytes(bytes) }
                        val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts)
                        val mime = if (name.lowercase().endsWith(".png")) "image/png" else "image/jpeg"
                        PickedImage("img${++seq}", Uri.fromFile(f), name, mime, bytes, opts.outWidth, opts.outHeight).apply {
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
        0 -> basket.none{it.service==service} && optionsOk && images.isNotEmpty() && images.all { it.valid } && nestState.error == null && nestState.result != null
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

    fun send() {
        val r = nestState.result ?: return
        if(sending||created!=null)return
        if(selectedRewardId!=null&&selectedReward==null){error=tr("اختر قسيمة صالحة أو أزلها");return}
        sending = true; error = null
        progress = tr("إنشاء الطلبية...")
        val liquid = com.mydtf.client.ui.components.LiquidFusion.begin(com.mydtf.client.ui.components.LiquidKind.Upload, null, 1000L, showBytes = false)
        viewModelScope.launch {
            try {
                val ship = if (mode == "pickup") ShipInfo(name.trim(), phone.replace(" ", ""))
                else ShipInfo(name.trim(), phone.replace(" ", ""), wilaya?.fr, commune?.fr, address.trim().ifEmpty { null })
                if(basket.isNotEmpty()){
                    val line=currentLine()?:error(tr("تحقق من الملفات"))
                    val request=groupRequest?:java.util.UUID.randomUUID().toString().also{groupRequest=it}
                    created=Repo.createGroup(request,basket.toList()+line,ship,fullNote(),appContext?.contentResolver,selectedReward?.id){i,n,d,t,f->progress=tr("خدمة {0}/{1} · رفع {2}/{3}", i, n, d, t);liquid.bytes((((i-1)+f)/n*1000).toLong());uploadFraction=(((i-1)+f)/n).toFloat()}
                } else created = Repo.createOrder(
                    estimatedLengthCm = r.lengthCm,
                    deliveryMode = mode,
                    ship = ship,
                    note = fullNote(),
                    images = images.map { ImageUpload(it.name, it.bytes, it.mime, it.w!!, it.h!!, it.q!!, uri = if (it.ready) it.uri else null, size = it.size) },
                    kind = kind,
                    service = service,
                    cr = appContext?.contentResolver,
                    request=singleRequest?:java.util.UUID.randomUUID().toString().also{singleRequest=it},
                    rewardCouponId = selectedReward?.id,
                    options = currentService?.takeIf { it.hasOptions }?.let { OrderOptions(optMaterial, optColor.takeIf { optMaterial != "clear" }, optCut && cutAllowed) },
                ) { done, total, f -> liquid.bytes((f * 1000).toLong()); uploadFraction = f.toFloat(); progress = tr("رفع {0} {1} / {2} — {3}%", if (kind == "ready") tr("الملفات") else tr("الصور"), done, total, (f * 100).toInt()) }
                liquid.bytes(1000L); liquid.finish()
            } catch (e: Exception) {
                liquid.fail()
                error = friendlyError(e)
            } finally {
                sending = false
                uploadFraction = null
                progress = null
            }
        }
    }
}

data class NestOutcome(val result: NestResult?, val error: String?)
