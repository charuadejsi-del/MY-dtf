package com.mydtf.client.data

import com.mydtf.core.tr

import android.content.ContentResolver
import android.net.Uri
import com.mydtf.client.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import java.io.FileInputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.channels.FileChannel
import kotlin.math.abs
import kotlin.math.roundToInt

/** Fichiers prêts à imprimer : lecture des dimensions (cm) et envoi par morceaux vers Cloudflare R2. */
object ReadyFiles {
    val EXT = setOf("png", "jpg", "jpeg", "webp", "tif", "tiff", "psd", "pdf", "ai")
    val PREVIEW = setOf("png", "jpg", "jpeg", "webp")
    /** Formats dont la taille est imposée par le fichier (non modifiable par le client). */
    val LOCKED = setOf("psd", "tif", "tiff")
    const val MAX_BYTES = 2L * 1024 * 1024 * 1024
    internal const val PART = 10 * 1024 * 1024

    data class Dims(val wCm: Double?, val hCm: Double?, val pxW: Int, val pxH: Int, val dpi: Int = 0)

    fun ext(name: String) = name.substringAfterLast('.', "").lowercase()

    private fun cm(px: Int, dpi: Double) = (px / dpi * 2.54 * 100).roundToInt() / 100.0
    private fun pt(v: Double) = (v * 2.54 / 72 * 100).roundToInt() / 100.0

    private class Reader(val ch: FileChannel) {
        fun buf(off: Long, len: Int, order: ByteOrder = ByteOrder.BIG_ENDIAN): ByteBuffer {
            val b = ByteBuffer.allocate(len).order(order)
            ch.position(off)
            while (b.hasRemaining() && ch.read(b) > 0) { /* lecture */ }
            b.flip()
            return b
        }
    }

    /** Lit les dimensions d'impression ; null si le fichier n'en contient pas. */
    fun readDims(cr: ContentResolver, uri: Uri, name: String): Dims? = runCatching {
        if(ext(name) in setOf("jpg","jpeg","webp")) {
            val opts=android.graphics.BitmapFactory.Options().apply{inJustDecodeBounds=true}
            cr.openInputStream(uri)?.use{android.graphics.BitmapFactory.decodeStream(it,null,opts)}
            return@runCatching if(opts.outWidth>0&&opts.outHeight>0)Dims(null,null,opts.outWidth,opts.outHeight) else null
        }
        cr.openFileDescriptor(uri, "r")!!.use { pfd ->
            FileInputStream(pfd.fileDescriptor).channel.use { ch ->
                val r = Reader(ch)
                when (ext(name)) {
                    "png" -> png(r)
                    "tif", "tiff" -> tiff(r)
                    "psd" -> psd(r)
                    "pdf", "ai" -> pdf(r, ch.size())
                    else -> null
                }
            }
        }
    }.getOrNull()

    private fun png(r: Reader): Dims? {
        val h = r.buf(0, 24)
        val w = h.getInt(16); val ht = h.getInt(20)
        var off = 8L; var dpi = 0.0; var guard = 0
        while (guard++ < 64) {
            val c = r.buf(off, 17)
            if (c.remaining() < 12) break
            val len = c.getInt(0).toLong() and 0xffffffffL
            val type = String(ByteArray(4) { i -> c.get(4 + i) }, Charsets.US_ASCII)
            if (type == "pHYs" && c.remaining() >= 17 && c.get(16).toInt() == 1) { dpi = (c.getInt(8).toLong() and 0xffffffffL) * 0.0254; break }
            if (type == "IDAT" || type == "IEND") break
            off += 12 + len
        }
        return if (dpi >= 100) Dims(cm(w, dpi), cm(ht, dpi), w, ht, dpi.roundToInt()) else Dims(null, null, w, ht)
    }

    private fun tiff(r: Reader): Dims? {
        val hd = r.buf(0, 8)
        val order = if (hd.get(0).toInt() == 0x49) ByteOrder.LITTLE_ENDIAN else ByteOrder.BIG_ENDIAN
        val h = r.buf(0, 8, order)
        if (h.getShort(2).toInt() != 42) return null
        val ifd = h.getInt(4).toLong() and 0xffffffffL
        val n = r.buf(ifd, 2, order).getShort(0).toInt() and 0xffff
        val e = r.buf(ifd + 2, n * 12, order)
        val tags = HashMap<Int, Pair<Int, Long>>()
        for (i in 0 until n) {
            val tag = e.getShort(i * 12).toInt() and 0xffff
            val type = e.getShort(i * 12 + 2).toInt() and 0xffff
            val v = if (type == 3) (e.getShort(i * 12 + 8).toLong() and 0xffff) else (e.getInt(i * 12 + 8).toLong() and 0xffffffffL)
            tags[tag] = type to v
        }
        fun rat(t: Pair<Int, Long>?): Double {
            if (t == null) return 0.0
            if (t.first != 5) return t.second.toDouble()
            val b = r.buf(t.second, 8, order)
            val den = b.getInt(4).toLong() and 0xffffffffL
            return if (den == 0L) 0.0 else (b.getInt(0).toLong() and 0xffffffffL).toDouble() / den
        }
        val w = tags[256]?.second?.toInt() ?: return null
        val ht = tags[257]?.second?.toInt() ?: return null
        var xr = rat(tags[282]); var yr = rat(tags[283]).takeIf { it > 0 } ?: xr
        if ((tags[296]?.second ?: 2L) == 3L) { xr *= 2.54; yr *= 2.54 }
        return if (xr > 0) Dims(cm(w, xr), cm(ht, yr), w, ht, xr.roundToInt()) else Dims(null, null, w, ht)
    }

    private fun psd(r: Reader): Dims? {
        val d = r.buf(0, 30)
        if (d.getInt(0) != 0x38425053) return null
        val ht = d.getInt(14); val w = d.getInt(18)
        val off = 26L + 4 + (d.getInt(26).toLong() and 0xffffffffL)
        val resLen = (r.buf(off, 4).getInt(0).toLong() and 0xffffffffL).coerceAtMost(4L * 1024 * 1024).toInt()
        val b = r.buf(off + 4, resLen)
        var p = 0; var xr = 0.0; var yr = 0.0
        while (p + 12 <= b.limit()) {
            if (b.getInt(p) != 0x3842494d) break
            val id = b.getShort(p + 4).toInt() and 0xffff
            var nl = (b.get(p + 6).toInt() and 0xff) + 1; if (nl % 2 == 1) nl++
            val size = b.getInt(p + 6 + nl); val data = p + 10 + nl
            if (id == 0x03ed && data + 16 <= b.limit()) {
                xr = (b.getInt(data).toLong() and 0xffffffffL) / 65536.0
                yr = (b.getInt(data + 8).toLong() and 0xffffffffL) / 65536.0
                if (b.getShort(data + 4).toInt() == 2) xr *= 2.54
                if (b.getShort(data + 12).toInt() == 2) yr *= 2.54
                break
            }
            p = data + size + (size % 2)
        }
        return if (xr > 0) Dims(cm(w, xr), cm(ht, if (yr > 0) yr else xr), w, ht, xr.roundToInt()) else Dims(null, null, w, ht)
    }

    private fun pdf(r: Reader, size: Long): Dims? {
        val n = 4 * 1024 * 1024
        val head = r.buf(0, minOf(size, n.toLong()).toInt())
        var txt = String(ByteArray(head.remaining()).also { head.get(it) }, Charsets.ISO_8859_1)
        if (size > n) { val t = r.buf(size - n, n); txt += String(ByteArray(t.remaining()).also { t.get(it) }, Charsets.ISO_8859_1) }
        fun box(k: String) = Regex("/$k\\s*\\[\\s*(-?[\\d.]+)\\s+(-?[\\d.]+)\\s+(-?[\\d.]+)\\s+(-?[\\d.]+)\\s*]").find(txt)?.groupValues?.drop(1)?.map { it.toDouble() }
        val b = box("TrimBox") ?: box("ArtBox") ?: box("MediaBox")
            ?: Regex("%%(?:HiRes)?BoundingBox:\\s*(-?[\\d.]+)\\s+(-?[\\d.]+)\\s+(-?[\\d.]+)\\s+(-?[\\d.]+)").find(txt)?.groupValues?.drop(1)?.map { it.toDouble() }
            ?: return null
        val w = abs(b[2] - b[0]); val h = abs(b[3] - b[1])
        if (w <= 0 || h <= 0) return null
        return Dims(pt(w), pt(h), (w * 100).roundToInt(), (h * 100).roundToInt())
    }

    // ---------- envoi vers le Worker R2 ----------
    /** Essais seulement : remplace le serveur de fichiers. */
    internal var fake: ((path: String, body: ByteArray?) -> JsonObject)? = null
    private fun call(path: String, token: String, method: String, body: ByteArray?, json: Boolean, onSent: ((Long) -> Unit)? = null): JsonObject {
        fake?.let { return it(path, body) }
        val c = URL(BuildConfig.FILES_URL + path).openConnection() as HttpURLConnection
        try {
            c.requestMethod = method
            c.connectTimeout = 30_000; c.readTimeout = 120_000
            c.setRequestProperty("Authorization", "Bearer $token")
            if (body != null) {
                c.doOutput = true
                c.setRequestProperty("Content-Type", if (json) "application/json" else "application/octet-stream")
                c.setFixedLengthStreamingMode(body.size)
                // Écriture par tranches de 64 Ko : progression réelle des octets envoyés.
                c.outputStream.use { out -> var off = 0; while (off < body.size) { val n = minOf(65_536, body.size - off); out.write(body, off, n); off += n; onSent?.invoke(off.toLong()) } }
            }
            val ok = c.responseCode in 200..299
            val text = (if (ok) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() }.orEmpty()
            val obj = runCatching { Json.parseToJsonElement(text).jsonObject }.getOrDefault(JsonObject(emptyMap()))
            if (!ok) throw Refused(c.responseCode, obj["error"]?.jsonPrimitive?.content ?: tr("تعذّر رفع الملف ({0})", c.responseCode))
            return obj
        } finally { c.disconnect() }
    }

    /** Envoie le fichier par morceaux de 10 Mo ; renvoie la clé R2. */
    suspend fun upload(cr: ContentResolver, uri: Uri, name: String, mime: String, size: Long, orderId: String, token: String, onBytes: (Long) -> Unit): String =
        uploadImpl(cr,uri,name,mime,size,orderId,{token},false,onBytes)
    /** [track] : petit fichier où sont notés les morceaux arrivés, pour reprendre un envoi coupé au même endroit. */
    suspend fun upload(cr: ContentResolver, uri: Uri, name: String, mime: String, size: Long, orderId: String, tokenProvider: () -> String, track: java.io.File? = null, onBytes: (Long) -> Unit): String {
        val old = track?.let { f -> runCatching { Json.parseToJsonElement(f.readText()).jsonObject }.getOrNull() }
            ?.takeIf { it["order"]?.jsonPrimitive?.content == orderId && it["size"]?.jsonPrimitive?.content == size.toString() }
        if (old == null) return uploadImpl(cr,uri,name,mime,size,orderId,tokenProvider,false,onBytes,track)
        return try { uploadImpl(cr,uri,name,mime,size,orderId,tokenProvider,false,onBytes,track,old) }
        // L'envoi entamé n'existe plus sur le serveur : on recommence ce fichier.
        catch (e: Refused) { if (e.code == 401 || e.code == 413) throw e; uploadImpl(cr,uri,name,mime,size,orderId,tokenProvider,false,onBytes,track) }
    }
    private class Refused(val code: Int, message: String) : IllegalStateException(message)
    suspend fun uploadManual(cr: ContentResolver, uri: Uri, name: String, mime: String, size: Long, draft: String, token: String, onBytes: (Long) -> Unit): String =
        uploadImpl(cr,uri,name,mime,size,draft,{token},true,onBytes)
    private suspend fun uploadImpl(cr: ContentResolver, uri: Uri, name: String, mime: String, size: Long, orderId: String, tokenProvider: () -> String, manual: Boolean, onBytes: (Long) -> Unit, track: java.io.File? = null, old: JsonObject? = null): String =
        withContext(Dispatchers.IO) {
            val create = old ?: call("/upload/create", tokenProvider(), "POST", buildJsonObject {
                put("order_id", orderId); put("name", name); put("size", size); put("type", mime); if(manual) put("manual",true)
            }.toString().toByteArray(), true)
            val key = create["key"]!!.jsonPrimitive.content
            val uploadId = create["uploadId"]!!.jsonPrimitive.content
            if (old?.get("done") != null) { onBytes(size); return@withContext key }
            val parts = old?.get("parts")?.jsonArray?.map { it.jsonObject }.orEmpty().toMutableList()
            var sent = (parts.size.toLong() * PART).coerceAtMost(size)
            fun note(done: Boolean = false) { track?.let { f -> runCatching {
                f.parentFile?.mkdirs()
                val tmp = java.io.File(f.path + ".tmp")
                tmp.writeText(buildJsonObject { put("order", orderId); put("size", size.toString()); put("key", key); put("uploadId", uploadId); put("parts", buildJsonArray { parts.forEach { add(it) } }); if (done) put("done", true) }.toString())
                tmp.renameTo(f)
            } } }
            note()
            if (sent > 0) onBytes(sent)
            if (sent < size) cr.openInputStream(uri)?.use { input ->
                var left = sent
                while (left > 0) { val k = input.skip(left); if (k > 0) left -= k else { require(input.read() >= 0) { tr("حجم الملف تغير — أعد اختيار الملف") }; left-- } }
                var n = parts.size + 1
                val buf = ByteArray(PART)
                while (true) {
                    var read = 0
                    while (read < PART) { val k = input.read(buf, read, PART - read); if (k < 0) break; read += k }
                    if (read == 0) break
                    require(sent + read <= size) { tr("حجم الملف تغير — أعد اختيار الملف") }
                    val chunk = if (read == PART) buf else buf.copyOf(read)
                    val q = "key=${enc(key)}&uploadId=${enc(uploadId)}&part=$n"
                    var tries = 0
                    while (true) {
                        val base = sent
                        try { parts += call("/upload/part?$q", tokenProvider(), "PUT", chunk, false) { b -> onBytes(base + b) }; break }
                        catch (e: kotlinx.coroutines.CancellationException) { throw e }
                        catch (e: Exception) { if (++tries >= 3) throw e; kotlinx.coroutines.delay(1500L * tries) }
                    }
                    sent += read; onBytes(sent); n++; note()
                    if (read < PART) break
                }
            } ?: error(tr("تعذر فتح الملف الأصلي — أعد اختياره"))
            require(sent == size) { tr("لم يكتمل قراءة الملف الأصلي — أعد اختيار الملف") }
            try {
                val completed = call("/upload/complete", tokenProvider(), "POST", buildJsonObject {
                    put("key", key); put("uploadId", uploadId); if(manual) put("manual",true)
                    put("parts", buildJsonArray { parts.forEach { add(it) } })
                }.toString().toByteArray(), true)
                if (!manual) require(completed["key"]?.jsonPrimitive?.content == key && completed["size"]?.jsonPrimitive?.content?.toLongOrNull() == size) { tr("حجم الملف على الخادم غير مطابق") }
            } catch(e:kotlinx.coroutines.CancellationException) { throw e }
            catch(e:Exception) {
                if(!manual) throw e
                call("/manual/register",tokenProvider(),"POST",buildJsonObject { put("key",key) }.toString().toByteArray(),true)
            }
            note(true)
            key
        }

    /** Lien de téléchargement protégé (jeton de session dans l'URL). */
    fun fileUrl(key: String, token: String, name: String = "") = BuildConfig.FILES_URL + "/file?key=${enc(key)}&t=${enc(token)}" + (if (name.isNotBlank()) "&n=${enc(name)}" else "")

    private fun enc(s: String) = URLEncoder.encode(s, "UTF-8")
}
