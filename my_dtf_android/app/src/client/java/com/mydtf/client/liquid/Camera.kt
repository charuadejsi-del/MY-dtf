package com.mydtf.client.liquid

import android.util.Log
import android.util.Size
import android.view.ViewGroup
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.AspectRatioStrategy
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.lifecycle.awaitInstance
import androidx.camera.view.PreviewView
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.google.zxing.BarcodeFormat
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.MultiFormatReader
import com.google.zxing.NotFoundException
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.common.HybridBinarizer
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.concurrent.Executors
import kotlin.math.max

/** Lit les codes dans l'image de la caméra ; rien n'est enregistré ni envoyé. */
internal class QrReader(private val seen: () -> Unit = {}, private val found: (String, List<Offset>, Float, Float) -> Unit) : ImageAnalysis.Analyzer {
    private val reader = MultiFormatReader().apply { setHints(mapOf(DecodeHintType.POSSIBLE_FORMATS to listOf(BarcodeFormat.QR_CODE, BarcodeFormat.CODE_128), DecodeHintType.TRY_HARDER to true)) }

    override fun analyze(image: ImageProxy) {
        try {
            seen()
            val p = image.planes[0]
            val data = ByteArray(p.buffer.remaining()); p.buffer.get(data)
            read(data, p.rowStride, image.width, image.height, image.imageInfo.rotationDegrees)
        } catch (e: Exception) { Log.w("QrReader", "image ignorée", e) } finally { image.close() }
    }

    fun read(data: ByteArray, stride: Int, w: Int, h: Int, turn: Int) {
        val r = try { reader.decodeWithState(BinaryBitmap(HybridBinarizer(PlanarYUVLuminanceSource(data, stride, h, 0, 0, w, h, false)))) } catch (_: NotFoundException) { return } finally { reader.reset() }
        val pts = r.resultPoints.orEmpty().filterNotNull().map { q ->
            when (turn) { 90 -> Offset(h - q.y, q.x); 180 -> Offset(w - q.x, h - q.y); 270 -> Offset(q.y, w - q.x); else -> Offset(q.x, q.y) }
        }
        val flip = turn == 90 || turn == 270
        found(r.text.orEmpty(), pts, (if (flip) h else w).toFloat(), (if (flip) w else h).toFloat())
    }
}

/** Place du code à l'écran, élargie jusqu'au bord de l'étiquette. */
internal fun codeBox(pts: List<Offset>, iw: Float, ih: Float, vw: Float, vh: Float): Rect? {
    if (pts.size < 2 || vw <= 0 || vh <= 0) return null
    val k = max(vw / iw, vh / ih); val dx = (vw - iw * k) / 2; val dy = (vh - ih * k) / 2
    val x = pts.map { it.x * k + dx }; val y = pts.map { it.y * k + dy }
    val side = max(x.max() - x.min(), y.max() - y.min()).coerceAtLeast(40f)
    val c = Offset((x.max() + x.min()) / 2, (y.max() + y.min()) / 2)
    return Rect(c.x - side * .82f, c.y - side * .82f, c.x + side * .82f, c.y + side * .82f)
}

/** Caméra arrière en plein écran. */
@Composable
internal fun QrCamera(torch: Boolean, onFail: () -> Unit, onFrame: () -> Unit = {}, onCode: (String, Rect?) -> Unit) {
    val context = LocalContext.current
    val owner = LocalLifecycleOwner.current
    val view = remember {
        PreviewView(context).apply {
            layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
            implementationMode = PreviewView.ImplementationMode.COMPATIBLE
            scaleType = PreviewView.ScaleType.FILL_CENTER
        }
    }
    val code by rememberUpdatedState(onCode)
    val fail by rememberUpdatedState(onFail)
    var camera by remember { mutableStateOf<Camera?>(null) }
    var provider by remember { mutableStateOf<ProcessCameraProvider?>(null) }
    val worker = remember { Executors.newSingleThreadExecutor() }
    LaunchedEffect(owner) { withContext(Dispatchers.Main) {
        try {
            val p = ProcessCameraProvider.awaitInstance(context)
            provider = p
            val sizes = ResolutionSelector.Builder().setAspectRatioStrategy(AspectRatioStrategy.RATIO_16_9_FALLBACK_AUTO_STRATEGY)
            val preview = Preview.Builder().setResolutionSelector(sizes.build()).build()
            preview.setSurfaceProvider(view.surfaceProvider)
            val analysis = ImageAnalysis.Builder()
                .setResolutionSelector(sizes.setResolutionStrategy(ResolutionStrategy(Size(1280, 720), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER)).build())
                .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build()
            analysis.setAnalyzer(worker, QrReader(onFrame) { text, pts, w, h -> view.post { code(text, codeBox(pts, w, h, view.width.toFloat(), view.height.toFloat())) } })
            p.unbindAll()
            camera = p.bindToLifecycle(owner, CameraSelector.DEFAULT_BACK_CAMERA, preview, analysis)
        } catch (e: CancellationException) { throw e } catch (e: Exception) { Log.w("QrCamera", "caméra indisponible", e); fail() }
    } }
    LaunchedEffect(camera, torch) { runCatching { camera?.takeIf { it.cameraInfo.hasFlashUnit() }?.cameraControl?.enableTorch(torch) } }
    DisposableEffect(Unit) { onDispose { runCatching { provider?.unbindAll() }; worker.shutdown() } }
    AndroidView({ view }, Modifier.fillMaxSize())
}
