package com.mydtf.client.liquid

import android.content.Context
import android.graphics.SurfaceTexture
import android.media.MediaPlayer
import android.util.Log
import android.view.Surface
import android.view.TextureView
import androidx.annotation.DrawableRes
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.mydtf.client.R
import com.mydtf.client.data.MyPrices
import com.mydtf.client.data.Service
import com.mydtf.client.data.Settings
import com.mydtf.client.ui.components.motionEnabled
import com.mydtf.client.ui.order.FILM_CM
import com.mydtf.client.ui.order.filmWidthOf
import com.mydtf.core.tr

/** Les rendus 3D, un par famille de service. */
internal enum class Look(@DrawableRes val film: Int, @DrawableRes val flat: Int, @DrawableRes val haze: Int, val bias: Float) {
    Dtf(R.drawable.film_dtf, R.drawable.flat_dtf, R.drawable.haze_dtf, -.06f),
    Uv(R.drawable.film_uv, R.drawable.flat_uv, R.drawable.haze_uv, -.40f),
    Tpu(R.drawable.film_tpu, R.drawable.flat_tpu, R.drawable.haze_tpu, .08f),
    Sub(R.drawable.film_sub, R.drawable.flat_sub, R.drawable.haze_sub, -.46f),
}

internal fun lookOf(serviceId: String?): Look = when {
    serviceId == null || serviceId == "dtf" -> Look.Dtf
    serviceId == "uvdtf" -> Look.Uv
    serviceId == "uvtpu" -> Look.Tpu
    serviceId.startsWith("sub") || serviceId.startsWith("auto") -> Look.Sub
    else -> Look.Dtf
}

internal fun shortName(id: String?, name: String?): String = when {
    id == "dtf" || name == null -> "DTF"
    id == "uvdtf" -> "UV DTF"
    id == "uvtpu" -> "UV TPU"
    id?.startsWith("auto") == true -> "Autocollant"
    else -> name.replace(FILM_CM, "").trim().lowercase().replaceFirstChar { it.uppercase() }.ifBlank { name }
}

internal data class SvcUi(val id: String, val name: String, val about: String, val price: Double, val base: Double, val look: Look, val width: Int, val tiers: List<Pair<Double, Double>>)

internal fun Service.ui(s: Settings?, special: Double?): SvcUi {
    val dtf = id == "dtf"
    val w = filmWidthOf(name, s?.filmWidthCm ?: 58.0).toInt()
    val base = if (dtf) s?.pricePerMeter ?: pricePerMeter else pricePerMeter
    val about = when {
        dtf -> tr("للملابس، عرض {0} سم", w)
        id == "uvdtf" -> tr("للأسطح الصلبة، عرض {0} سم", w)
        id == "uvtpu" -> tr("بارز ثلاثي الأبعاد، عرض {0} سم", w)
        id.startsWith("sub") -> tr("للقمصان الرياضية، عرض {0} سم", w)
        id.startsWith("auto") -> tr("ملصقات، عرض {0} سم", w)
        else -> description?.trim()?.takeIf { it.isNotEmpty() } ?: tr("عرض الفيلم {0} سم", w)
    }
    val mine = MyPrices.of(id, if (dtf) special else null)
    return SvcUi(id, shortName(id, name), about, mine ?: base, base, lookOf(id), w, if (mine != null) emptyList() else (if (dtf) s?.priceTiers.orEmpty() else priceTiers).map { it.minM to it.price })
}

/** Le film qui sort de la machine : image fixe, puis vidéo dès que sa première image est prête. */
@Composable
internal fun MovingFilm(modifier: Modifier = Modifier, playing: Boolean = true) {
    val moving = motionEnabled() && playing
    LaunchedEffect(moving) { Log.i(TAG, "mouvement $moving") }
    var ready by remember { mutableStateOf(false) }
    val cover by animateFloatAsState(if (ready && moving) 0f else 1f, tween(350), label = "film")
    Box(modifier.fillMaxSize().clipToBounds()) {
        if (moving) BoxWithConstraints(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            val k = maxOf(maxWidth.value / 540f, maxHeight.value / 1168f)
            AndroidView(
                factory = { LoopView(it) { ready = true } },
                modifier = Modifier.requiredSize(maxWidth * (540f * k / maxWidth.value), maxHeight * (1168f * k / maxHeight.value)),
                onRelease = { it.release() },
            )
        }
        if (cover > 0f) Cover(Look.Dtf.film, alpha = cover)
    }
}

/** Petit film joué une seule fois, qui reste sur sa dernière image. */
@Composable
internal fun OneShot(@androidx.annotation.RawRes res: Int, w: Float, h: Float) {
    BoxWithConstraints(Modifier.fillMaxSize().clipToBounds(), contentAlignment = Alignment.Center) {
        val k = maxOf(maxWidth.value / w, maxHeight.value / h)
        AndroidView(factory = { LoopView(it, res, false) {} }, modifier = Modifier.requiredSize(maxWidth * (w * k / maxWidth.value), maxHeight * (h * k / maxHeight.value)), onRelease = { it.release() })
    }
}

private const val TAG = "FilmLoop"

private class LoopView(context: Context, private val res: Int = R.raw.film_loop, private val loop: Boolean = true, private val onFrame: () -> Unit) : TextureView(context), TextureView.SurfaceTextureListener {
    private var player: MediaPlayer? = null
    private var shown = false
    private var ended = false
    init { surfaceTextureListener = this; isOpaque = false }

    override fun onSurfaceTextureAvailable(texture: SurfaceTexture, width: Int, height: Int) {
        release()
        runCatching {
            val p = MediaPlayer()
            player = p
            resources.openRawResourceFd(res).use { p.setDataSource(it.fileDescriptor, it.startOffset, it.length) }
            p.setSurface(Surface(texture))
            p.isLooping = loop
            p.setOnCompletionListener { ended = true }
            p.setVolume(0f, 0f)
            p.setOnPreparedListener { Log.i(TAG, "prêt ${it.videoWidth}x${it.videoHeight}"); it.start() }
            p.setOnErrorListener { _, what, extra -> Log.w(TAG, "erreur $what $extra"); true }
            p.prepareAsync()
        }.onFailure { Log.w(TAG, "film illisible", it) }
    }
    override fun onSurfaceTextureSizeChanged(texture: SurfaceTexture, width: Int, height: Int) = Unit
    override fun onSurfaceTextureDestroyed(texture: SurfaceTexture): Boolean { release(); return true }
    override fun onSurfaceTextureUpdated(texture: SurfaceTexture) { if (!shown) { shown = true; Log.i(TAG, "première image"); onFrame() } }

    fun hold(paused: Boolean) { runCatching { player?.let { if (paused) { if (it.isPlaying) it.pause() } else if (!ended) it.start() } } }
    fun release() { player?.let { p -> runCatching { p.release() } }; player = null }

    private var life: Lifecycle? = null
    private val watch = LifecycleEventObserver { _, e -> if (e == Lifecycle.Event.ON_STOP) hold(true) else if (e == Lifecycle.Event.ON_START) hold(false) }
    override fun onAttachedToWindow() { super.onAttachedToWindow(); life = (context as? androidx.lifecycle.LifecycleOwner)?.lifecycle?.also { it.addObserver(watch) } }
    override fun onDetachedFromWindow() { life?.removeObserver(watch); life = null; super.onDetachedFromWindow() }
}
