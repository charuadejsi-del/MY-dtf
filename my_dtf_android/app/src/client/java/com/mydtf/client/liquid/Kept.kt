package com.mydtf.client.liquid

import android.net.Uri
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.mydtf.client.ui.order.Draft
import com.mydtf.client.ui.order.Drafts
import com.mydtf.client.ui.order.PickedImage
import com.mydtf.core.ltr
import com.mydtf.core.tr
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import kotlin.math.roundToInt

/** Commande gardée sur le téléphone, telle qu'elle s'affiche. [part] : part arrivée d'un envoi coupé. */
internal data class KeptUi(val id: String, val look: Look, val service: String, val ready: Boolean, val count: Int, val price: Double, val part: Float?, val at: Long, val pics: List<ImageBitmap>) {
    val files: String get() = if (ready) when (count) { 1 -> tr("ملف واحد"); 2 -> tr("ملفان"); in 3..10 -> tr("{0} ملفات", count); else -> tr("{0} ملفاً", count) }
        else when (count) { 1 -> tr("تصميم واحد"); 2 -> tr("تصميمان"); in 3..10 -> tr("{0} تصاميم", count); else -> tr("{0} تصميماً", count) }
    val sum: String get() = if (price > 0) files + tr("، ") + da(price) else files
    val arrived: String get() = if ((part ?: 0f) >= .01f) tr("وصل {0} منها", ltr("${((part ?: 0f) * 100).toInt()}%")) else tr("لم يصل شيء بعد")
}

/** Vignettes lues sur le téléphone, hors du fil de l'écran. */
@Composable
internal fun Draft.ui(): KeptUi {
    val first = files.take(5).map { it.id }
    val context = LocalContext.current
    val pics by produceState(emptyList<ImageBitmap>(), id, first, at) {
        value = withContext(Dispatchers.IO) { files.take(5).mapNotNull { f ->
            (Drafts.loadThumb(this@ui.id, f.id) ?: loadArt(context, PickedImage(f.id, Uri.parse(f.uri), f.name, f.mime, ByteArray(0), 0, 0, ready = true, ext = f.ext, size = f.size)).bitmap?.also { Drafts.keepThumb(this@ui.id, f.id, it) })?.asImageBitmap()
        } }
    }
    return KeptUi(id, lookOf(service), shortName(service, serviceName), files.all { it.ready } && kind == "ready", files.size, price, part, at, pics)
}

private fun savedAt(at: Long): String {
    val day = Calendar.getInstance().apply { set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0) }.timeInMillis
    val hour = ltr(SimpleDateFormat("HH:mm", Locale.US).format(Date(at)))
    return when { at >= day -> tr("حفظناها اليوم {0}", hour); at >= day - 86_400_000L -> tr("حفظناها أمس {0}", hour); else -> tr("حفظناها يوم {0}", ltr(SimpleDateFormat("dd/MM", Locale.US).format(Date(at)))) }
}

private val Paper = Brush.linearGradient(0f to Color(0xFFC9D9CF), .4f to Color(0xFFF4FAF6), .7f to Color(0xFFD5E4DA), 1f to Color(0xFFEAF3ED))

private fun DrawScope.pic(b: ImageBitmap, at: Offset, box: Size, turn: Float = 0f) {
    val k = minOf(box.width / b.width, box.height / b.height)
    val w = (b.width * k).roundToInt().coerceAtLeast(1); val h = (b.height * k).roundToInt().coerceAtLeast(1)
    val o = IntOffset((at.x + (box.width - w) / 2).roundToInt(), (at.y + (box.height - h) / 2).roundToInt())
    rotate(turn, Offset(o.x + w / 2f, o.y + h / 2f)) { drawImage(b, dstOffset = o, dstSize = IntSize(w, h), filterQuality = FilterQuality.Medium) }
}

/** Sur la première page : la commande laissée en route, et le bouton pour la reprendre. */
@Composable
internal fun KeptCard(k: KeptUi, onResume: () -> Unit, onDrop: () -> Unit, modifier: Modifier = Modifier) = BoxWithConstraints(modifier.fillMaxWidth()) {
    val slim = maxWidth < 345.dp
    val sheet = painterResource(if (k.ready) com.mydtf.client.R.drawable.o_ready else com.mydtf.client.R.drawable.o_photos)
    Row(
        Modifier.fillMaxWidth().heightIn(min = 88.dp).glass(44.dp, GlassStyle(tint = Color(0xC704160B), blur = 12.dp, bend = 24.dp, edge = 20.dp)).padding(start = 10.dp, end = 4.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(if (slim) 8.dp else 10.dp),
    ) {
        Canvas(Modifier.size(if (slim) 60.dp else 68.dp).clip(CircleShape).background(Paper)) {
            val u = size.width / 68f
            k.pics.getOrNull(0)?.let { if (k.pics.size == 1) pic(it, Offset(9 * u, 9 * u), Size(50 * u, 50 * u), -6f) else pic(it, Offset(6 * u, 7 * u), Size(42 * u, 36 * u), -8f) }
            k.pics.getOrNull(1)?.let { pic(it, Offset(27 * u, 31 * u), Size(34 * u, 28 * u), 8f) }
            // Fichier sans aperçu possible (PSD, TIFF) : l'objet du chemin choisi.
            if (k.pics.isEmpty()) { val h = 50 * u; val w = h * sheet.intrinsicSize.width / sheet.intrinsicSize.height; translate((size.width - w) / 2, (size.height - h) / 2) { with(sheet) { draw(Size(w, h)) } } }
        }
        Column(Modifier.weight(1f).padding(vertical = 8.dp)) {
            T(if (k.part != null) tr("توقف الإرسال") else tr("طلبيتك محفوظة"), 16, FontWeight.Bold, lines = 2, height = 1.3f)
            T(if (k.part != null) k.arrived else k.sum, 14, color = if (k.part != null) C.Gold else C.Soft, lines = 2, height = 1.35f)
            if (k.part != null) {
                val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
                Canvas(Modifier.padding(top = 6.dp).fillMaxWidth().height(5.dp)) {
                    val r = androidx.compose.ui.geometry.CornerRadius(size.height / 2)
                    drawRoundRect(Color(0x33FFFFFF), cornerRadius = r)
                    val w = size.width * k.part.coerceIn(0f, 1f)
                    if (w > size.height) drawRoundRect(C.Live, Offset(if (rtl) size.width - w else 0f, 0f), Size(w, size.height), r)
                }
            }
        }
        Box(Modifier.tap(onClick = onResume).width(if (slim) 72.dp else 78.dp).height(58.dp).gloss(null), contentAlignment = Alignment.Center) { T(tr("أكمل"), 17, FontWeight.Bold, lines = 1, fit = true) }
        Box(Modifier.tap(tr("احذف الطلبية المحفوظة"), onClick = onDrop).width(34.dp).height(58.dp), contentAlignment = Alignment.Center) { Icon(I.Close, null, tint = C.Soft, modifier = Modifier.size(20.dp)) }
    }
}

/** Occupe toute la largeur de la feuille, au-delà de sa marge. */
private fun Modifier.wide() = layout { m, c ->
    val extra = 44.dp.roundToPx(); val w = c.maxWidth + extra
    val p = m.measure(Constraints.fixedWidth(w).copy(minHeight = c.minHeight, maxHeight = c.maxHeight))
    layout(c.maxWidth, p.height) { p.place(-extra / 2, 0) }
}

/** Le client commence une autre commande alors qu'une est gardée. */
@Composable
internal fun KeptSheet(k: KeptUi, onResume: () -> Unit, onFresh: () -> Unit, onClose: () -> Unit) = Sheet(onClose) {
    T(tr("عندك طلبية محفوظة"), 27, FontWeight.ExtraBold)
    T((if (k.part != null) tr("توقف الإرسال") + tr("، ") + k.arrived else k.sum) + tr("، ") + savedAt(k.at), 16, color = C.Soft, modifier = Modifier.padding(top = 2.dp, bottom = 16.dp))
    if (k.pics.isNotEmpty()) Canvas(Modifier.wide().height(104.dp).background(Paper)) {
        val u = 1.dp.toPx(); val h = 66 * u
        var x = size.width - 18 * u; var i = 0
        while (x > 0 && i < 12) {
            val b = k.pics[i % k.pics.size]
            val w = (h * b.width / b.height).coerceIn(30 * u, 130 * u)
            pic(b, Offset(x - w, (size.height - h) / 2), Size(w, h)); x -= w + 22 * u; i++
        }
    }
    Spacer(Modifier.height(20.dp))
    GoButton(tr("أكملها"), onResume, Modifier.fillMaxWidth(), height = 72.dp, size = 20)
    Spacer(Modifier.height(10.dp))
    WhiteButton(tr("ابدأ طلبية جديدة"), onFresh)
    T(tr("المحفوظة تبقى في «طلبياتي»."), 15, color = C.Soft, align = TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(top = 14.dp, bottom = 16.dp))
    SoftButton(tr("رجوع"), onClose, Modifier.fillMaxWidth())
}

/** Confirmation : une commande préparée ne disparaît pas par un appui de travers. */
@Composable
internal fun DropSheet(k: KeptUi, onDrop: () -> Unit, onClose: () -> Unit) = Sheet(onClose, tr("تحذف الطلبية المحفوظة؟")) {
    T(k.sum + tr("، ") + savedAt(k.at) + tr(". بعد الحذف لا يمكن إرجاعها."), 16, color = C.Soft)
    Spacer(Modifier.height(18.dp))
    GoButton(tr("احتفظ بها"), onClose, Modifier.fillMaxWidth())
    Spacer(Modifier.height(10.dp))
    SoftButton(tr("احذفها"), onDrop, Modifier.fillMaxWidth(), color = C.Bad)
}

@Composable
internal fun WhiteButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier) = Box(
    modifier.fillMaxWidth().tap(null, onClick = onClick).heightIn(min = 62.dp).clip(RoundedCornerShape(31.dp)).background(Color.White).padding(horizontal = 20.dp, vertical = 8.dp), contentAlignment = Alignment.Center,
) { T(text, 17, FontWeight.Bold, C.Ink, align = TextAlign.Center) }

/** Dans « mes commandes », avant celles déjà envoyées. */
@Composable
internal fun KeptRow(k: KeptUi, modifier: Modifier = Modifier, onClick: () -> Unit) = Column(modifier.fillMaxWidth().tap(onClick = onClick).padding(bottom = 24.dp)) {
    Strip(k.look, Modifier.fillMaxWidth().height(138.dp), waiting = true)
    Row(Modifier.fillMaxWidth().padding(start = 8.dp, end = 8.dp, top = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        T(if (k.part != null) tr("توقف الإرسال") else tr("لم تُرسل بعد"), 21, FontWeight.Bold, modifier = Modifier.weight(1f), lines = 1)
        if (k.price > 0) T(da(k.price), 17, FontWeight.Bold, lines = 1)
    }
    Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp), verticalAlignment = Alignment.Top) {
        T(if (k.part != null) k.arrived + tr("، أكملها") else tr("محفوظة، أكملها"), 16, FontWeight.SemiBold, C.Gold, modifier = Modifier.weight(1f), lines = 2)
        Spacer(Modifier.width(10.dp))
        T(k.files + tr("، ") + k.service, 16, color = C.Dim, lines = 1)
    }
}
