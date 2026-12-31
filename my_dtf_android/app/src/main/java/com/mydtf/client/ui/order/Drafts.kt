package com.mydtf.client.ui.order

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.compose.runtime.mutableStateListOf
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlinx.serialization.decodeFromString
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.math.max
import kotlin.math.roundToInt

/** Un fichier d'une commande en préparation : son adresse sur le téléphone et ce que le client a réglé. */
@Serializable
data class DraftImage(
    val id: String, val uri: String, val name: String, val mime: String, val ext: String = "", val size: Long = 0, val pxW: Int = 0, val pxH: Int = 0, val ready: Boolean = false,
    val width: String = "", val height: String = "", val qty: String = "1", val lock: Boolean = false, val fixed: Boolean = false, val dpi: Int = 0,
    val wishes: List<Int> = emptyList(), val wish: String = "",
)

/** Un service déjà mis de côté dans la même commande. */
@Serializable
data class DraftLine(val service: String, val name: String, val kind: String, val lengthCm: Double, val amount: Double, val wish: String = "", val files: List<DraftImage> = emptyList())

/** Commande en préparation, gardée sur ce téléphone jusqu'à son envoi. */
@Serializable
data class Draft(
    val id: String, val at: Long, val kind: String, val service: String, val serviceName: String? = null, val step: Int = 0,
    val mode: String = "pickup", val name: String = "", val phone: String = "", val wilaya: String? = null, val commune: String? = null, val address: String = "", val note: String = "",
    val material: String? = null, val color: String? = null, val cut: Boolean = false, val coupon: String? = null,
    val images: List<DraftImage> = emptyList(), val lines: List<DraftLine> = emptyList(), val price: Double = 0.0,
    /** Envoi commencé : même demande au serveur, pour reprendre sans renvoyer ce qui est arrivé. */
    val request: String? = null, val group: Boolean = false, val sentAs: String? = null, val orders: List<String> = emptyList(), val groupId: String? = null, val part: Float? = null,
) {
    val files: List<DraftImage> get() = images + lines.flatMap { it.files }
}

/** Les commandes gardées, un dossier par compte puis un par commande. */
object Drafts {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = false }
    /** Un seul fil : le dernier état demandé est toujours le dernier écrit. */
    private val disk = Executors.newSingleThreadExecutor { Thread(it, "drafts").apply { isDaemon = true } }
    private var owner: String? = null
    private var root: File? = null
    private var app: Context? = null
    /** La plus récente d'abord. */
    val list = mutableStateListOf<Draft>()

    fun open(context: Context, uid: String, again: Boolean = false) {
        if (owner == uid && !again) return
        if (again) settle()
        owner = uid; app = context.applicationContext
        val dir = File(context.filesDir, "drafts/" + uid.replace(Regex("[^A-Za-z0-9-]"), "_").ifEmpty { "_" }).also { root = it }
        list.clear()
        list.addAll(dir.listFiles().orEmpty().mapNotNull { d -> read(File(d, "draft.json")) }.sortedByDescending { it.at })
    }

    private fun read(f: File): Draft? = runCatching { json.decodeFromString<Draft>(f.readText()) }.getOrNull()
    operator fun get(id: String?): Draft? = list.firstOrNull { it.id == id }
    fun dir(id: String): File = File(checkNotNull(root), id)
    fun thumb(id: String, image: String): File = File(dir(id), "t_$image.webp")

    fun put(d: Draft) {
        val at = list.indexOfFirst { it.id == d.id }
        if (at == 0) list[0] = d else { if (at > 0) list.removeAt(at); list.add(0, d) }
        val dir = dir(d.id)
        disk.execute {
            runCatching {
                dir.mkdirs()
                val tmp = File(dir, "draft.tmp")
                tmp.outputStream().use { o -> o.write(json.encodeToString(d).toByteArray()); o.flush(); o.fd.sync() }
                if (!tmp.renameTo(File(dir, "draft.json"))) error("rename")
            }
        }
    }

    fun remove(id: String) {
        val gone = this[id]
        list.removeAll { it.id == id }
        val dir = dir(id)
        val used = list.flatMap { d -> d.files.map { it.uri } }.toSet()
        val cr = app?.contentResolver
        disk.execute {
            dir.deleteRecursively()
            gone?.files?.map { it.uri }?.distinct()?.filter { it !in used && it.startsWith("content:") }?.forEach { runCatching { cr?.releasePersistableUriPermission(Uri.parse(it), Intent.FLAG_GRANT_READ_URI_PERMISSION) } }
        }
    }

    /** Le client a retiré ce fichier : sa vignette et sa copie ne servent plus. */
    fun drop(id: String, image: String) { val dir = dir(id); disk.execute { dir.listFiles().orEmpty().filter { it.nameWithoutExtension in setOf("t_$image", "f_$image", "u_$image") }.forEach { it.delete() } } }

    /** Petite image pour la carte et pour un fichier effacé du téléphone. */
    fun keepThumb(id: String, image: String, b: Bitmap) {
        val f = thumb(id, image)
        disk.execute {
            if (!f.exists()) runCatching {
                f.parentFile?.mkdirs()
                val k = (320f / max(b.width, b.height)).coerceAtMost(1f)
                val s = Bitmap.createScaledBitmap(b, (b.width * k).roundToInt().coerceAtLeast(1), (b.height * k).roundToInt().coerceAtLeast(1), true)
                @Suppress("DEPRECATION")
                f.outputStream().use { s.compress(Bitmap.CompressFormat.WEBP, 82, it) }
            }
        }
    }
    fun loadThumb(id: String, image: String): Bitmap? = runCatching { BitmapFactory.decodeFile(thumb(id, image).path) }.getOrNull()

    /** Copie un fichier dont l'application source ne garantit pas l'accès plus tard ; null si la place manque. */
    fun copy(context: Context, id: String, image: String, ext: String, uri: Uri, size: Long): Uri? = runCatching {
        val dir = dir(id).apply { mkdirs() }
        if (size > 300L * 1024 * 1024 || dir.usableSpace < size + 200L * 1024 * 1024) return@runCatching null
        val f = File(dir, "f_$image.${ext.ifEmpty { "bin" }}")
        context.contentResolver.openInputStream(uri)!!.use { i -> f.outputStream().use { i.copyTo(it) } }
        if (f.length() != size) { f.delete(); return@runCatching null }
        Uri.fromFile(f)
    }.getOrNull()

    /** Morceaux déjà arrivés d'un gros fichier. */
    fun track(id: String, image: String): File = File(dir(id), "u_$image.json")

    private val net = kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.SupervisorJob() + kotlinx.coroutines.Dispatchers.IO)
    /** Annule à l'atelier une commande entamée que le client ne terminera pas ; sans réponse, elle reste signalée « fichier manquant ». */
    fun cancelStarted(orders: List<String>, group: String?, why: String) {
        if (orders.isEmpty()) return
        net.launch { runCatching { if (group != null) com.mydtf.client.data.Repo.cancelGroup(group) else orders.forEach { com.mydtf.client.data.Repo.cancelNew(it, why) } } }
    }

    /** Attend la fin des écritures en cours, au plus [ms]. */
    fun settle(ms: Long = 400) { runCatching { disk.submit(Runnable { }).get(ms, TimeUnit.MILLISECONDS) } }
}
