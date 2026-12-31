package com.mydtf.client.ui.order

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.rounded.KeyboardArrowRight
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Fullscreen
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import coil.compose.AsyncImage
import coil.request.ImageRequest
import com.mydtf.client.data.OrderImage
import com.mydtf.client.data.Repo
import com.mydtf.client.ui.components.SectionTitle
import com.mydtf.client.ui.sizeCm
import com.mydtf.client.ui.theme.Lux
import com.mydtf.core.ltr
import com.mydtf.core.tr
import kotlinx.coroutines.CancellationException
import kotlin.math.roundToInt

// Les vrais fichiers d'une commande (PDF, PNG, AI, TIF) : grand aperçu, liste, puis plein écran avec zoom et couleur de tissu.

internal fun fileExt(img: OrderImage): String =
    (img.fileName ?: img.storagePath).substringAfterLast('.', "").uppercase().let { if (it == "TIFF") "TIF" else if (it == "JPEG") "JPG" else it }.take(4)

/** Lien de l'image à montrer : l'original quand le téléphone sait le lire (image légère), sinon l'aperçu préparé. */
internal suspend fun List<OrderImage>.withPreviews(): List<Pair<OrderImage, String>> = map { row ->
    val readable = row.storage != "r2" && fileExt(row) in setOf("PNG", "JPG", "WEBP") && (row.fileSize ?: 0L) < 8_000_000L
    val path = if (readable) row.storagePath else row.thumbPath.orEmpty()
    row to if (path.isBlank()) "" else try { Repo.signedUrl(path) } catch (e: CancellationException) { throw e } catch (_: Exception) { "" }
}

private fun tone(ext: String): Color = when (ext) {
    "PDF" -> Color(0xFFB4232A); "AI" -> Color(0xFFA3480B); "TIF" -> Color(0xFF4F46A5); "PSD" -> Color(0xFF1F4E8C); else -> Color(0xFF1D5FBF)
}

private fun cm(v: Double): String = if (v % 1.0 == 0.0) v.toInt().toString() else ((v * 100).roundToInt() / 100.0).toString()

private fun Modifier.checker(cell: Float = 26f): Modifier = drawBehind {
    drawRect(Color.White)
    var row = 0; var y = 0f
    while (y < size.height) {
        var x = if (row % 2 == 0) 0f else cell
        while (x < size.width) { drawRect(Color(0xFFE9EEF3), Offset(x, y), Size(minOf(cell, size.width - x), minOf(cell, size.height - y))); x += cell * 2 }
        y += cell; row++
    }
}

@Composable
private fun Tag(ext: String, big: Boolean = false) {
    Box(Modifier.clip(RoundedCornerShape(if (big) 14.dp else 10.dp)).background(tone(ext)).widthIn(min = 46.dp).padding(horizontal = if (big) 18.dp else 8.dp, vertical = if (big) 12.dp else 6.dp), contentAlignment = Alignment.Center) {
        Text(ext.ifBlank { "?" }, color = Color.White, fontWeight = FontWeight.Bold, fontSize = if (big) 20.sp else 13.sp)
    }
}

@Composable
private fun FileLine(img: OrderImage, tag: Boolean, modifier: Modifier = Modifier) {
    Row(modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        if (tag) Tag(fileExt(img))
        Column(Modifier.weight(1f)) {
            Text(ltr(img.fileName.orEmpty()), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(sizeCm(cm(img.widthCm), cm(img.heightCm)), style = MaterialTheme.typography.bodySmall, color = Lux.Muted)
        }
        Text(ltr("× ${img.quantity}"), color = Lux.Gold, fontWeight = FontWeight.Bold, fontSize = 20.sp)
    }
}

@Composable
private fun NoImage(img: OrderImage) {
    Column(Modifier.fillMaxWidth().background(Lux.Night2).padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Spacer(Modifier.height(8.dp))
        Tag(fileExt(img), big = true)
        Text(tr("لا توجد صورة لهذا الملف"), style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center)
        Text(
            if (img.storage == "r2" && img.r2DeletedAt == null) tr("الورشة تجهّز صورته، تظهر هنا قريباً.")
            else tr("الملف لم يعد في السيرفر. إذا بقي في الورشة تظهر صورته هنا لاحقاً."),
            style = MaterialTheme.typography.bodyMedium, color = Lux.Muted, textAlign = TextAlign.Center,
        )
        Spacer(Modifier.height(8.dp))
    }
}

@Composable
fun OrderDesigns(images: List<Pair<OrderImage, String>>, code: String) {
    if (images.isEmpty()) return
    var index by remember { mutableIntStateOf(0) }
    var full by remember { mutableStateOf(false) }
    var broken by remember(images) { mutableStateOf<Set<String>>(emptySet()) }
    val at = index.coerceIn(0, images.lastIndex)
    val (img, url) = images[at]
    val shown = url.isNotBlank() && img.id !in broken
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        SectionTitle(tr("التصميم")) {
            if (images.size > 1) Text(tr("{0} من {1}", at + 1, images.size), style = MaterialTheme.typography.bodyMedium, color = Lux.Muted)
        }
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(MaterialTheme.colorScheme.surface).border(1.dp, Lux.outline, RoundedCornerShape(24.dp))) {
            if (shown) Box(Modifier.fillMaxWidth().height(340.dp).checker().clickable(onClickLabel = tr("افتح التصميم بحجم كامل")) { full = true }) {
                AsyncImage(
                    model = url, contentDescription = img.fileName ?: tr("التصميم"), contentScale = ContentScale.Fit,
                    onError = { broken = broken + img.id },
                    modifier = Modifier.fillMaxSize().padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 62.dp),
                )
                Row(
                    Modifier.align(Alignment.BottomEnd).padding(12.dp).clip(CircleShape).background(Color(0xFF172B41)).padding(horizontal = 14.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(Icons.Rounded.Fullscreen, null, tint = Color.White, modifier = Modifier.size(20.dp))
                    Text(tr("كبّر"), color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                }
            } else NoImage(img)
            FileLine(img, tag = true, modifier = Modifier.padding(horizontal = 16.dp, vertical = 13.dp))
        }
        if (images.size > 1) Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            images.forEachIndexed { k, (im, u) ->
                val on = k == at
                Column(
                    Modifier.width(80.dp).clip(RoundedCornerShape(16.dp)).background(MaterialTheme.colorScheme.surface)
                        .border(if (on) 2.dp else 1.dp, if (on) Lux.Gold else Lux.outline, RoundedCornerShape(16.dp))
                        .clickable(onClickLabel = im.fileName) { index = k },
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Box(Modifier.fillMaxWidth().height(66.dp).checker(18f)) {
                        if (u.isNotBlank() && im.id !in broken) AsyncImage(model = u, contentDescription = null, contentScale = ContentScale.Fit, onError = { broken = broken + im.id }, modifier = Modifier.fillMaxSize().padding(6.dp))
                    }
                    Text(fileExt(im), fontWeight = FontWeight.Bold, fontSize = 13.sp, modifier = Modifier.padding(vertical = 5.dp))
                }
            }
        }
    }
    if (full) DesignViewer(images, at, code, broken, onIndex = { index = it }, onClose = { full = false })
}

@Composable
private fun DesignViewer(images: List<Pair<OrderImage, String>>, at: Int, code: String, broken: Set<String>, onIndex: (Int) -> Unit, onClose: () -> Unit) {
    val (img, url) = images[at]
    var zoom by remember(at) { mutableFloatStateOf(1f) }
    var pan by remember(at) { mutableStateOf(Offset.Zero) }
    var fabric by remember { mutableIntStateOf(0) }
    fun setZoom(z: Float) { zoom = z.coerceIn(1f, 6f); if (zoom == 1f) pan = Offset.Zero }
    val fabrics = listOf(null to tr("بدون خلفية"), Color.White to tr("قماش أبيض"), Color(0xFF15181C) to tr("قماش أسود"), Color(0xFF9AA6B2) to tr("قماش رمادي"))
    val context = LocalContext.current
    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Column(Modifier.fillMaxSize().background(Lux.Night).statusBarsPadding().navigationBarsPadding().padding(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                RoundButton(onClose) { Icon(Icons.Rounded.Close, tr("إغلاق"), tint = Lux.Ivory) }
                Column(Modifier.weight(1f)) {
                    Text(tr("طلبية #{0}", code), style = MaterialTheme.typography.titleMedium, color = Lux.Ivory)
                    if (images.size > 1) Text(tr("الملف {0} من {1}", at + 1, images.size), style = MaterialTheme.typography.bodyMedium, color = Lux.Muted)
                }
                Tag(fileExt(img))
            }
            val shape = RoundedCornerShape(26.dp)
            val back = fabrics[fabric].first
            Box(Modifier.weight(1f).fillMaxWidth().clip(shape).border(1.dp, Lux.outline, shape).then(if (back == null) Modifier.checker() else Modifier.background(back))) {
                if (url.isNotBlank() && img.id !in broken) Box(
                    Modifier.fillMaxSize().clipToBounds()
                        .pointerInput(at) { detectTransformGestures { _, move, change, _ -> setZoom(zoom * change); if (zoom > 1f) pan += move } }
                        .pointerInput(at) { detectTapGestures(onDoubleTap = { setZoom(if (zoom > 1f) 1f else 2.5f) }) },
                ) {
                    AsyncImage(
                        model = remember(url) { ImageRequest.Builder(context).data(url).size(2400).build() },
                        contentDescription = img.fileName, contentScale = ContentScale.Fit,
                        modifier = Modifier.fillMaxSize().padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 78.dp)
                            .graphicsLayer { scaleX = zoom; scaleY = zoom; translationX = pan.x; translationY = pan.y },
                    )
                } else Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { NoImage(img) }
                Row(Modifier.align(Alignment.BottomCenter).fillMaxWidth().padding(14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                    val many = images.size > 1
                    if (many) RoundButton({ onIndex((at - 1 + images.size) % images.size) }) { Icon(Icons.AutoMirrored.Rounded.KeyboardArrowLeft, tr("الملف السابق"), tint = Lux.Ivory) } else Spacer(Modifier.width(1.dp))
                    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                        Row(Modifier.clip(CircleShape).background(Color(0xFF172B41)), verticalAlignment = Alignment.CenterVertically) {
                            val less = tr("تصغير"); val more = tr("تكبير")
                            IconButton(onClick = { setZoom(zoom / 1.5f) }, modifier = Modifier.semantics { contentDescription = less }) { Text("−", color = Color.White, fontSize = 24.sp) }
                            Text("${(zoom * 100).roundToInt()}%", color = Color.White, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, modifier = Modifier.width(56.dp))
                            IconButton(onClick = { setZoom(zoom * 1.5f) }, modifier = Modifier.semantics { contentDescription = more }) { Text("+", color = Color.White, fontSize = 24.sp) }
                        }
                    }
                    if (many) RoundButton({ onIndex((at + 1) % images.size) }) { Icon(Icons.AutoMirrored.Rounded.KeyboardArrowRight, tr("الملف التالي"), tint = Lux.Ivory) } else Spacer(Modifier.width(1.dp))
                }
            }
            FileLine(img, tag = false)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(tr("شاهده على"), color = Lux.Ivory, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                fabrics.forEachIndexed { k, (color, name) ->
                    Box(
                        Modifier.size(46.dp).border(if (k == fabric) 3.dp else 1.dp, if (k == fabric) Lux.Gold else Lux.outline, CircleShape).padding(5.dp).clip(CircleShape)
                            .then(if (color == null) Modifier.checker(16f) else Modifier.background(color))
                            .clickable(onClickLabel = name) { fabric = k }.semantics { contentDescription = name },
                    )
                }
            }
        }
    }
}

@Composable
private fun RoundButton(onClick: () -> Unit, content: @Composable () -> Unit) {
    IconButton(onClick = onClick, modifier = Modifier.size(48.dp).clip(CircleShape).background(MaterialTheme.colorScheme.surface).border(1.dp, Lux.outline, CircleShape)) { content() }
}
