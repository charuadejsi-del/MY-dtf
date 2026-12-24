package com.mydtf.client.ui.order

import com.mydtf.core.tr
import com.mydtf.core.placeName

import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.AddPhotoAlternate
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.LinkOff
import androidx.compose.material.icons.rounded.LocalShipping
import androidx.compose.material.icons.rounded.Notes
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Phone
import androidx.compose.material.icons.rounded.Remove
import androidx.compose.material.icons.rounded.Send
import androidx.compose.material.icons.rounded.Storefront
import androidx.compose.material.icons.rounded.TouchApp
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import coil.compose.AsyncImage
import com.mydtf.client.ui.MainViewModel
import com.mydtf.client.ui.components.CommunePicker
import com.mydtf.client.ui.components.FilmPreview
import com.mydtf.client.ui.components.GhostButton
import com.mydtf.client.ui.components.GoldButton
import com.mydtf.client.ui.components.KeyValue
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.components.LuxField
import com.mydtf.client.ui.components.SectionTitle
import com.mydtf.client.ui.components.WilayaPicker
import com.mydtf.client.ui.components.previewPalette
import com.mydtf.client.ui.deliveryLabels
import com.mydtf.client.ui.meters
import com.mydtf.client.ui.theme.Lux
import com.mydtf.core.formatDa

private val stepTitles get() = listOf(tr("الصور"), tr("المعاينة"), tr("الاستلام"), tr("التأكيد"))

@Composable
fun NewOrderScreen(main: MainViewModel, onClose: () -> Unit, onCreated: (String) -> Unit, fromOrder: String? = null) {
    val vm: NewOrderViewModel = viewModel()
    val context = LocalContext.current
    LaunchedEffect(main.settings, main.profile) {
        if (vm.settings == null) vm.settings = main.settings
        vm.prefill(main.profile)
        if (main.settings == null) main.reloadSettings()
    }
    LaunchedEffect(com.mydtf.client.data.ClientDisplayReads.tick("colors")) { try{vm.colors=com.mydtf.client.data.ClientDisplayReads.read("colors"){com.mydtf.client.data.Repo.optionColors()}}catch(e:kotlinx.coroutines.CancellationException){throw e}catch(_:Exception){} }
    LaunchedEffect(vm.service) { vm.resetOptions() }
    LaunchedEffect(main.services, vm.service) {
        vm.services = main.services
        val active = vm.activeServices
        if (active.isNotEmpty() && active.none { it.id == vm.service }) {
            vm.service = active.first().id
        }
    }
    var celebrate by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
    val hf = androidx.compose.ui.platform.LocalHapticFeedback.current
    LaunchedEffect(vm.created) {
        vm.created?.let {
            celebrate = true
            hf.performHapticFeedback(androidx.compose.ui.hapticfeedback.HapticFeedbackType.LongPress)
            kotlinx.coroutines.delay(1500)
            onCreated(it.id)
        }
    }
    LaunchedEffect(fromOrder) { fromOrder?.let { id -> main.orders.firstOrNull { it.id == id }?.serviceId?.let { vm.service = it }; vm.loadFrom(context, id) } }

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(30)) { uris ->
        vm.addImages(context, uris)
    }
    val filePicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        vm.addReadyFiles(context, uris)
    }
    fun pick() {
        filePicker.launch(arrayOf("*/*"))
    }

    BackHandler(enabled = vm.step > 0 && !vm.sending && vm.created == null && vm.groupRequest==null) { vm.step-- }

    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        // ---------- Barre du haut + étapes ----------
        Column(
            Modifier.fillMaxWidth().background(Lux.nightBrush)
                .statusBarsPadding()
                .padding(top = 8.dp, bottom = 14.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(horizontal = 6.dp)) {
                IconButton(onClick = { if (vm.step > 0 && !vm.sending && vm.created == null && vm.groupRequest==null) vm.step-- else if (!vm.sending && vm.created == null) onClose() }) {
                    Icon(Icons.AutoMirrored.Rounded.ArrowBack, tr("رجوع"), tint = Lux.Ivory)
                }
                Text(tr("طلبية جديدة"), style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
                if (!vm.sending) IconButton(onClick = onClose) { Icon(Icons.Rounded.Close, tr("إغلاق"), tint = Lux.Muted) }
            }
            StepHeader(vm.step) { target -> if (target < vm.step && !vm.sending && vm.groupRequest==null) vm.step = target }
        }

        // ---------- Contenu ----------
        AnimatedContent(
            vm.step,
            modifier = Modifier.weight(1f),
            transitionSpec = {
                val dir = if (targetState > initialState) -1 else 1 // RTL : on avance vers la gauche
                slideInHorizontally { it * dir } togetherWith slideOutHorizontally { -it * dir }
            },
            label = "step",
        ) { step ->
            when (step) {
                0 -> ImagesStep(vm, ::pick)
                1 -> PreviewStep(vm)
                2 -> DeliveryStep(vm)
                else -> ConfirmStep(vm)
            }
        }

        // ---------- Barre du bas : devis en direct + action ----------
        Surface(color = MaterialTheme.colorScheme.surface, border = BorderStroke(1.dp, Lux.Gold.copy(alpha = 0.18f)), shape = RoundedCornerShape(topStart = 26.dp, topEnd = 26.dp)) {
            Column(Modifier.navigationBarsPadding().imePadding().padding(16.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        val q = vm.quote
                        Text(
                            if (q != null) tr("{0} · {1} نسخة", meters(q.billedMeters), vm.copies) else tr("أضف صورك ومقاساتها"),
                            style = MaterialTheme.typography.bodySmall, color = Lux.Muted,
                        )
                        if (q != null) com.mydtf.client.ui.components.AnimatedNumber(vm.totalPrint - vm.rewardDiscountEstimate + vm.feeInTotal, { formatDa(Math.round(it).toDouble()) }, MaterialTheme.typography.headlineSmall, Lux.Gold)
                        else Text("—", style = MaterialTheme.typography.headlineSmall, color = Lux.Gold)
                    }
                    if (vm.step < 3) {
                        GoldButton(
                            if (vm.step == 2) tr("مراجعة") else tr("التالي"),
                            onClick = { vm.step++ },
                            enabled = vm.stepValid(vm.step) && !vm.importing && vm.groupRequest==null,
                            modifier = Modifier.width(150.dp),
                        )
                    } else {
                        GoldButton(
                            if (celebrate) tr("أُرسلت") else tr("تأكيد الإرسال"),
                            onClick = { vm.send(context) },
                            loading = vm.sending,
                            success = celebrate,
                            icon = Icons.Rounded.Send,
                            modifier = Modifier.width(190.dp),
                        )
                    }
                }
                if(vm.step==1&&vm.currentService?.hasOptions!=true&&vm.activeServices.any{v->v.id!=vm.service&&vm.basket.none{it.service==v.id}&&!v.hasOptions})TextButton(enabled=!vm.sending&&vm.groupRequest==null&&vm.stepValid(1),onClick={vm.addService()}){Text(tr("+ إضافة خدمة أخرى لنفس الطلبية"))}
                if(vm.basket.isNotEmpty()&&vm.step<2)vm.basket.forEachIndexed{i,l->Row(verticalAlignment=Alignment.CenterVertically){Text(l.name+" · "+formatDa(l.amount),Modifier.weight(1f));TextButton(enabled=!vm.sending&&vm.groupRequest==null,onClick={vm.removeSaved(i)}){Text(tr("حذف"))}}}
                val pr = vm.pricing
                val q = vm.quote
                if (q != null && pr != null) {
                    val nt = pr.nextTier(q.billedMeters)
                    val cur = pr.priceFor(q.billedMeters)
                    if (pr.special != null || cur < pr.pricePerMeter) Text(tr("سعرك: {0} للمتر", formatDa(cur)), style = MaterialTheme.typography.bodySmall, color = Lux.Success, modifier = Modifier.padding(top = 4.dp))
                    if (nt != null) Text(tr("اطلب {0} أو أكثر ويصبح المتر {1}", meters(nt.first), formatDa(nt.second)), style = MaterialTheme.typography.bodySmall, color = Lux.GoldLight, modifier = Modifier.padding(top = 2.dp))
                }
                if (vm.step == 3 && main.settings?.isOpen == false) {
                    com.mydtf.client.ui.components.ShopStatus(main.settings, Modifier.padding(top = 8.dp), detail = tr("الورشة مغلقة الآن، ستُعالَج طلبيتك عند الفتح"))
                }
                vm.progress?.let { label ->
                    val f = vm.uploadFraction
                    if (f != null) {
                        val shown by androidx.compose.animation.core.animateFloatAsState(f, androidx.compose.animation.core.tween(350), label = "up")
                        Box(Modifier.padding(top = 8.dp).fillMaxWidth().height(26.dp).clip(RoundedCornerShape(10.dp)).background(Lux.Surface2), contentAlignment = Alignment.Center) {
                            Box(Modifier.align(Alignment.CenterStart).fillMaxWidth(shown).fillMaxHeight().background(androidx.compose.ui.graphics.Brush.horizontalGradient(listOf(Lux.GoldDeep.copy(alpha = .55f), Lux.Gold.copy(alpha = .55f)))))
                            Text(tr("{0} — لا تغلق التطبيق", label), color = Lux.Ivory, style = MaterialTheme.typography.bodySmall, fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold)
                        }
                    } else Text(label, color = Lux.GoldLight, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 6.dp))
                }
                vm.error?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 6.dp)) }
            }
        }
    }
    if (celebrate) com.mydtf.client.ui.components.Confetti()
}

@Composable
private fun StepHeader(current: Int, onTap: (Int) -> Unit) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
        stepTitles.forEachIndexed { i, t ->
            val done = i < current
            val now = i == current
            Column(Modifier.weight(1f).clickable(enabled = done) { onTap(i) }, horizontalAlignment = Alignment.CenterHorizontally) {
                Box(
                    Modifier.size(30.dp).clip(CircleShape)
                        .background(if (done || now) Lux.goldBrush else androidx.compose.ui.graphics.SolidColor(Lux.Surface2)),
                    contentAlignment = Alignment.Center,
                ) {
                    if (done) Icon(Icons.Rounded.CheckCircle, null, tint = Lux.OnAccent, modifier = Modifier.size(18.dp))
                    else Text("${i + 1}", color = if (now) Lux.OnAccent else Lux.Muted, fontWeight = FontWeight.Bold)
                }
                Spacer(Modifier.height(4.dp))
                Text(t, style = MaterialTheme.typography.labelSmall, color = if (now) Lux.GoldLight else Lux.Muted)
            }
        }
    }
}

// =====================================================================
// Étape 1 : images et mesures
// =====================================================================
@Composable
private fun ImagesStep(vm: NewOrderViewModel, pick: () -> Unit) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
        // Choix du service (DTF, UV DTF, UV DTF TPU…) — chacun son prix au mètre.
        if (vm.activeServices.size > 1) {
            Text(tr("اختر الخدمة"), color = Lux.Ivory, style = MaterialTheme.typography.titleSmall, modifier = Modifier.padding(bottom = 6.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                vm.activeServices.forEach { v ->
                    val pm = if (v.id == "dtf") (vm.special ?: vm.settings?.pricePerMeter ?: 0.0) else v.pricePerMeter
                    KindChoice("${v.icon.orEmpty()} ${v.name}".trim(), tr("{0} / م", formatDa(pm)), vm.service == v.id, Modifier.weight(1f)) { if (!vm.sending && vm.groupRequest==null && vm.basket.none{it.service==v.id} && !(vm.basket.isNotEmpty() && v.hasOptions)) vm.service = v.id }
                }
            }
            vm.currentService?.description?.takeIf { it.isNotBlank() }?.let { Text(it, color = Lux.Muted, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 4.dp)) }
            Spacer(Modifier.height(12.dp))
        }
        OptionsCard(vm)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            KindChoice(tr("تصاميم منفردة"), tr("المصمّم يرتّب كل تصميم على الفيلم"), vm.kind == "design", Modifier.weight(1f)) { vm.chooseKind("design") }
            KindChoice(tr("ملف جاهز للطباعة"), tr("ملف مرتب بالكامل للطباعة"), vm.kind == "ready", Modifier.weight(1f)) { vm.chooseKind("ready") }
        }
        Spacer(Modifier.height(12.dp))
        Text(
            if (vm.kind == "ready") tr("ارفع ملفاتك الجاهزة (حتى 2 جيغا). المقاس يُقرأ من الملف، والطلبية تذهب مباشرة إلى عامل الآلة.")
            else tr("أضف تصميماً أو عدة تصاميم مستقلة. اكتب مقاس الطباعة وعدد النسخ لكل تصميم. تُرسل الملفات الأصلية دون تحويل."),
            style = MaterialTheme.typography.bodyMedium, color = Lux.Muted,
        )
        vm.error?.let { if (vm.step == 0) Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(top = 6.dp)) }
        Spacer(Modifier.height(12.dp))
        vm.images.forEachIndexed { i, img -> ImageCard(i, img, onRemove = { vm.remove(img) }) }
        // zone d'ajout
        Box(
            Modifier.fillMaxWidth().height(if (vm.images.isEmpty()) 190.dp else 84.dp)
                .clip(RoundedCornerShape(22.dp))
                .background(Lux.Gold.copy(alpha = 0.05f))
                .border(1.5.dp, Lux.Gold.copy(alpha = 0.45f), RoundedCornerShape(22.dp))
                .clickable(enabled = !vm.importing, onClick = pick),
            contentAlignment = Alignment.Center,
        ) {
            if (vm.importing) CircularProgressIndicator(color = Lux.Gold)
            else Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Icon(Icons.Rounded.AddPhotoAlternate, null, tint = Lux.Gold, modifier = Modifier.size(if (vm.images.isEmpty()) 52.dp else 28.dp))
                Text(
                    if (vm.kind == "ready") (if (vm.images.isEmpty()) tr("اختر ملفاتك الجاهزة") else tr("إضافة ملفات أخرى"))
                    else (if (vm.images.isEmpty()) tr("اختر تصاميمك من الجهاز") else tr("إضافة تصاميم أخرى")),
                    color = Lux.Gold, style = MaterialTheme.typography.titleSmall,
                )
                Text("PNG · JPG · PSD · TIFF · AI · PDF · WEBP", color = Lux.GoldLight, style = MaterialTheme.typography.labelMedium)
                Text(tr("حتى 2 جيغا لكل ملف"), color=Lux.Muted, style=MaterialTheme.typography.bodySmall)
            }
        }
        vm.nestState.error?.let { Text(it, color = MaterialTheme.colorScheme.error, modifier = Modifier.padding(top = 10.dp)) }
        Spacer(Modifier.height(24.dp))
    }
}

@Composable
private fun ImageCard(index: Int, img: PickedImage, onRemove: () -> Unit) {
    val color = previewPalette[index % previewPalette.size]
    LuxCard(Modifier.fillMaxWidth().padding(bottom = 12.dp), padding = PaddingValues(14.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box {
                if (img.ready && (img.ext !in com.mydtf.client.data.ReadyFiles.PREVIEW || img.size>40L*1024*1024)) Box(
                    Modifier.size(74.dp).clip(RoundedCornerShape(14.dp)).background(Color(0xFF1C1C24)),
                    contentAlignment = Alignment.Center,
                ) { Text(img.ext.uppercase(), color = Lux.Gold, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleMedium) }
                else AsyncImage(
                    model = img.uri, contentDescription = null, contentScale = ContentScale.Fit,
                    modifier = Modifier.size(74.dp).clip(RoundedCornerShape(14.dp)).background(Color(0xFF0C130F)),
                )
                Box(
                    Modifier.align(Alignment.TopStart).padding(4.dp).size(24.dp).clip(CircleShape).background(color),
                    contentAlignment = Alignment.Center,
                ) { Text("${index + 1}", color = Lux.OnAccent, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.labelMedium) }
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(img.name, maxLines = 1, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.titleSmall)
                if (img.ready) {
                    Text(com.mydtf.core.ltr(String.format(java.util.Locale.US, "%.1f MB", img.size / 1048576.0)), style = MaterialTheme.typography.bodySmall, color = Lux.Muted)
                    Text(
                        when { img.fixed -> tr("المقاس مأخوذ من الملف") + (if (img.dpi > 0) " (${img.dpi} dpi)" else ""); img.width.isNotEmpty() -> tr("المقاس من الملف — يمكنك تعديله"); else -> tr("أدخل مقاس الطباعة بالسنتيمتر") },
                        style = MaterialTheme.typography.bodySmall, color = if (img.width.isNotEmpty()) Lux.Success else Lux.GoldLight,
                    )
                } else if (img.pxW > 0) Text(com.mydtf.core.ltr("${img.pxW} × ${img.pxH} px"), style = MaterialTheme.typography.bodySmall, color = Lux.Muted)
            }
            IconButton(onClick = onRemove) { Icon(Icons.Rounded.DeleteOutline, tr("حذف"), tint = Lux.Muted) }
        }
        Spacer(Modifier.height(12.dp))
        Row(verticalAlignment = Alignment.Bottom) {
            NumberBox(tr("العرض (سم)"), img.width, img::updateWidth, Modifier.weight(1f))
            IconButton(onClick = { img.lockRatio = !img.lockRatio }, enabled = img.pxW > 0, modifier = Modifier.padding(bottom = 4.dp)) {
                Icon(if (img.lockRatio) Icons.Rounded.Link else Icons.Rounded.LinkOff, tr("قفل الأبعاد"),
                    tint = if (img.lockRatio) Lux.Gold else Lux.Muted)
            }
            NumberBox(tr("الطول (سم)"), img.height, img::updateHeight, Modifier.weight(1f))
        }
        Spacer(Modifier.height(10.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(tr("عدد النسخ"), style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f))
            Stepper(img.qty, onChange = { img.qty = it })
        }
    }
}

@Composable
private fun KindChoice(title: String, sub: String, on: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Column(
        modifier.clip(RoundedCornerShape(18.dp))
            .background(if (on) Lux.Gold.copy(alpha = 0.10f) else MaterialTheme.colorScheme.surfaceContainerLow)
            .border(1.5.dp, if (on) Lux.Gold else Lux.Gold.copy(alpha = 0.18f), RoundedCornerShape(18.dp))
            .clickable(onClick = onClick).padding(12.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(title, color = if (on) Lux.Gold else Lux.Ivory, style = MaterialTheme.typography.titleSmall, textAlign = TextAlign.Center)
        Text(sub, color = Lux.Muted, style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center)
    }
}

@Composable
private fun NumberBox(label: String, value: String, onChange: (String) -> Unit, modifier: Modifier = Modifier) {
    Column(modifier) {
        Text(label, style = MaterialTheme.typography.labelMedium, color = Lux.Muted, modifier = Modifier.padding(start = 4.dp, bottom = 4.dp))
        OutlinedTextField(
            value = value, onValueChange = onChange, singleLine = true,
            placeholder = { Text("0", color = Lux.Muted) },
            textStyle = MaterialTheme.typography.titleMedium.copy(textAlign = TextAlign.Center),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
            shape = RoundedCornerShape(14.dp),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = Lux.Gold, cursorColor = Lux.Gold,
                focusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLow,
                unfocusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLow,
            ),
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

@Composable
private fun Stepper(value: String, onChange: (String) -> Unit) {
    val n = value.toIntOrNull() ?: 0
    Row(
        Modifier.clip(RoundedCornerShape(14.dp)).border(1.dp, Lux.Gold.copy(alpha = 0.35f), RoundedCornerShape(14.dp)),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconButton(onClick = { if (n > 1) onChange("${n - 1}") }) { Icon(Icons.Rounded.Remove, tr("ناقص"), tint = Lux.Gold) }
        OutlinedTextField(
            value = value,
            onValueChange = { v -> onChange(v.filter { it.isDigit() }.take(4)) },
            singleLine = true,
            textStyle = MaterialTheme.typography.titleMedium.copy(textAlign = TextAlign.Center),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = Color.Transparent, unfocusedBorderColor = Color.Transparent, cursorColor = Lux.Gold,
            ),
            modifier = Modifier.width(76.dp),
        )
        IconButton(onClick = { onChange("${n + 1}") }) { Icon(Icons.Rounded.Add, tr("زائد"), tint = Lux.Gold) }
    }
}

// =====================================================================
// Étape 2 : aperçu du film
// =====================================================================
@Composable
private fun PreviewStep(vm: NewOrderViewModel) {
    val r = vm.nestState.result
    val indexOf = vm.images.mapIndexed { i, it -> it.id to i }.toMap()
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp)) {
        if (r == null) { Text(tr("أكمل مقاسات الصور أولاً"), color = Lux.Muted); return@Column }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Rounded.TouchApp, null, tint = Lux.Muted, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(6.dp))
            Text(tr("كبّر بإصبعين واسحب لتتصفّح الفيلم"), style = MaterialTheme.typography.bodySmall, color = Lux.Muted)
        }
        Spacer(Modifier.height(8.dp))
        FilmPreview(
            result = r,
            colorOf = { id -> previewPalette[(indexOf[id] ?: 0) % previewPalette.size] },
            labelOf = { id -> "${(indexOf[id] ?: 0) + 1}" },
            height = 420.dp,
        )
        Spacer(Modifier.height(14.dp))
        LuxCard(Modifier.fillMaxWidth(), highlight = true) {
            KeyValue(tr("الطول المستعمل"), com.mydtf.core.ltr(String.format(java.util.Locale.US, "%.1f", r.lengthCm)) + tr(" سم"))
            vm.quote?.let { q ->
                KeyValue(tr("الأمتار المحسوبة"), meters(q.billedMeters))
                KeyValue(tr("نسبة استغلال الفيلم"), com.mydtf.core.ltr("${(r.fillRatio * 100).toInt()}%"))
                KeyValue(tr("سعر الطباعة"), formatDa(q.printAmount), strong = true)
            }
            vm.settings?.let { s ->
                if (s.minOrderAmount > 0) Text(tr("الحد الأدنى للطلبية: {0}", formatDa(s.minOrderAmount)), style = MaterialTheme.typography.bodySmall, color = Lux.Muted)
            }
        }
        Spacer(Modifier.height(10.dp))
        SectionTitle(tr("الصور"))
        vm.images.forEachIndexed { i, img ->
            Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(14.dp).clip(CircleShape).background(previewPalette[i % previewPalette.size]))
                Spacer(Modifier.width(10.dp))
                Text("${i + 1}. " + com.mydtf.client.ui.sizeCm(img.width, img.height), modifier = Modifier.weight(1f))
                Text(com.mydtf.core.ltr("× ${img.qty}"), color = Lux.Gold)
            }
        }
        Spacer(Modifier.height(10.dp))
        Text(
            tr("هذا ترتيب تقديري. المصمّم يرتّب الصور نهائياً، وإن تغيّر عدد الأمتار تصلك رسالة بالسعر النهائي."),
            style = MaterialTheme.typography.bodySmall, color = Lux.Muted,
        )
        Spacer(Modifier.height(20.dp))
    }
}

// =====================================================================
// Étape 3 : retrait ou livraison
// =====================================================================
@Composable
private fun DeliveryStep(vm: NewOrderViewModel) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        SectionTitle(tr("طريقة الاستلام"))
        if(vm.basket.isNotEmpty())Text(tr("الطلبية متعددة الخدمات: الاستلام من الكونتوار فقط"),color=Lux.GoldLight)
        val w = vm.wilaya
        ModeCard("pickup", Icons.Rounded.Storefront, tr("مجاناً — تستلمها من الورشة"), vm)
        ModeCard("home", Icons.Rounded.Home, w?.home?.let { tr("التوصيل إلى بابك — {0}", formatDa(it.toDouble())) } ?: tr("يوصلها لك عامل التوصيل إلى بابك"), vm, enabled=vm.basket.isEmpty())
        ModeCard("stopdesk", Icons.Rounded.LocalShipping,
            if (vm.deskUnavailable) tr("لا يوجد مكتب لشركة التوصيل في ولايتك")
            else w?.desk?.let { tr("من مكتب شركة التوصيل — {0}", formatDa(it.toDouble())) } ?: tr("تستلمها من مكتب شركة التوصيل في ولايتك"),
            vm, enabled = !vm.deskUnavailable && vm.basket.isEmpty())
        if (vm.mode == "pickup") {
            vm.settings?.workshopAddress?.let { Text(tr("عنوان الورشة: {0}", it), color = Lux.GoldLight) }
        }
        AnimatedVisibility(vm.mode != "pickup") {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                SectionTitle(tr("معلومات المستلم"))
                LuxField(vm.name, { vm.name = it }, tr("اسم المستلم"), leading = Icons.Rounded.Person)
                LuxField(vm.phone, { vm.phone = it.filter { c -> c.isDigit() || c == ' ' }.take(12) }, tr("هاتف المستلم"),
                    leading = Icons.Rounded.Phone, keyboard = KeyboardType.Phone)
                WilayaPicker(vm.wilaya, { vm.wilaya = it; vm.commune = null })
                CommunePicker(vm.wilaya, vm.commune, { vm.commune = it }, deskOnly = vm.mode == "stopdesk")
                if (vm.mode == "home") LuxField(vm.address, { vm.address = it }, tr("العنوان الكامل"), leading = Icons.Rounded.Home)
                if (vm.mode == "stopdesk" && vm.deskUnavailable)
                    Text(tr("لا يوجد مكتب لشركة التوصيل في {0} — اختر التوصيل إلى المنزل.", vm.wilaya?.placeName), style = MaterialTheme.typography.bodySmall, color = Lux.Danger)
                if (vm.freeShip) Text(tr("التوصيل مجاني — طلبيتك تتجاوز {0}.", formatDa(vm.settings?.freeShipMin ?: 0.0)), style = MaterialTheme.typography.bodySmall, color = Lux.GoldLight)
                else Text(vm.deliveryFee?.let { (if (vm.courierPays && vm.commune == null) tr("سعر التوصيل ابتداءً من ") else tr("سعر التوصيل: ")) + "${formatDa(it.toDouble())} — " + (if (vm.courierPays) tr("يُضاف إلى مبلغ الطلبية وتدفعه للموزّع عند الاستلام.") else tr("تدفعه للموزّع عند الاستلام.")) } ?: tr("اختر الولاية لرؤية سعر التوصيل."),
                    style = MaterialTheme.typography.bodySmall, color = Lux.GoldLight)
            }
        }
        LuxField(vm.note, { vm.note = it }, tr("ملاحظة للورشة (اختياري)"), leading = Icons.Rounded.Notes, singleLine = false, minLines = 2)
        Spacer(Modifier.height(16.dp))
    }
}

@Composable
private fun ModeCard(mode: String, icon: androidx.compose.ui.graphics.vector.ImageVector, desc: String, vm: NewOrderViewModel, enabled: Boolean = true) {
    val sel = vm.mode == mode
    LuxCard(Modifier.fillMaxWidth().alpha(if (enabled) 1f else 0.45f), highlight = sel, onClick = { vm.chooseMode(mode) }, padding = PaddingValues(16.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier.size(46.dp).clip(RoundedCornerShape(14.dp))
                    .background(if (sel) Lux.goldBrush else androidx.compose.ui.graphics.SolidColor(Lux.Gold.copy(alpha = 0.08f))),
                contentAlignment = Alignment.Center,
            ) { Icon(icon, null, tint = if (sel) Lux.OnAccent else Lux.Gold) }
            Spacer(Modifier.width(14.dp))
            Column(Modifier.weight(1f)) {
                Text(deliveryLabels[mode]!!, style = MaterialTheme.typography.titleMedium)
                Text(desc, style = MaterialTheme.typography.bodySmall, color = Lux.Muted)
            }
            if (sel) Icon(Icons.Rounded.CheckCircle, null, tint = Lux.Gold)
        }
    }
}

// =====================================================================
// Étape 4 : récapitulatif
// =====================================================================
@Composable
private fun ConfirmStep(vm: NewOrderViewModel) {
    androidx.compose.runtime.LaunchedEffect(vm) { vm.loadRewards() }
    val q = vm.quote
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        SectionTitle(tr("ملخّص الطلبية"))
        if(vm.basket.isNotEmpty())LuxCard(Modifier.fillMaxWidth()){Text(tr("الخدمات المضافة"),fontWeight=FontWeight.Bold);vm.basket.forEach{l->KeyValue(l.name,formatDa(l.amount))};KeyValue(tr("مجموع الخدمات"),formatDa(vm.totalPrint),strong=true)}
        LuxCard(Modifier.fillMaxWidth(), highlight = true) {
            KeyValue(tr("الخدمة"), vm.currentService?.name ?: "DTF")
            vm.optionsLabel.takeIf { it.isNotBlank() }?.let { KeyValue(tr("الخيارات"), it) }
            KeyValue(tr("النوع"), if (vm.kind == "ready") tr("ملف جاهز — مباشرة إلى الطباعة") else tr("صور تحتاج تجهيز"))
            KeyValue(if (vm.kind == "ready") tr("عدد الملفات") else tr("عدد الصور"), "${vm.images.size}")
            KeyValue(tr("عدد النسخ"), "${vm.copies}")
            q?.let {
                KeyValue(tr("الأمتار التقديرية"), meters(it.billedMeters))
                KeyValue(tr("سعر الطباعة"), formatDa(it.printAmount), strong = true)
                if (vm.cutFee > 0) KeyValue(tr("القصّ"), formatDa(vm.cutFee))
            }
        }
        if(vm.rewardsActive) LuxCard(Modifier.fillMaxWidth()){
            Text(tr("🎁 استعمال مكافأة (اختياري)"),fontWeight=FontWeight.Bold)
            if(vm.selectedRewardId!=null&&vm.selectedReward==null){Text(tr("القسيمة لم تعد مناسبة. أزلها قبل الإرسال."),color=MaterialTheme.colorScheme.error);TextButton(enabled=!vm.sending,onClick={vm.selectedRewardId=null}){Text(tr("إزالة القسيمة"))}}
            if(vm.basket.isNotEmpty()&&!vm.groupRewardsReady) Text(tr("تُحتسب المجموعة كطلبية واحدة؛ خصم المجموعة غير مفعّل حالياً."),color=Lux.Muted)
            else if(vm.eligibleRewards.isEmpty()) Text(tr("لا توجد قسيمة مفتوحة مناسبة لهذه الطلبية."),color=Lux.Muted)
            else {
                androidx.compose.material3.FilterChip(selected=vm.selectedRewardId==null,onClick={if(!vm.sending)vm.selectedRewardId=null},enabled=!vm.sending,label={Text(tr("بدون قسيمة"))})
                vm.eligibleRewards.forEach{c->androidx.compose.material3.FilterChip(selected=vm.selectedRewardId==c.id,onClick={if(!vm.sending)vm.selectedRewardId=c.id},enabled=!vm.sending,label={Text(tr("خصم ")+c.percent+"%")})}
                if(vm.selectedReward!=null){KeyValue(tr("الخصم التقديري"),"− "+formatDa(vm.rewardDiscountEstimate));Text(if(vm.basket.isNotEmpty())tr("يُثبّت الخصم النهائي للمجموعة عند جاهزية كل الخدمات، قبل الدفع.") else tr("يُعاد حساب الخصم على سعر الطباعة النهائي دون التوصيل."),color=Lux.Muted,style=MaterialTheme.typography.bodySmall)}
            }
        }
        LuxCard(Modifier.fillMaxWidth()) {
            KeyValue(tr("الاستلام"), deliveryLabels[vm.mode]!!)
            if (vm.mode != "pickup") {
                KeyValue(tr("المستلم"), vm.name)
                KeyValue(tr("الهاتف"), vm.phone)
                KeyValue(tr("الولاية"), vm.wilaya?.let { "${it.code} - ${it.placeName}" } ?: "")
                KeyValue(tr("البلدية"), vm.commune?.placeName ?: "")
                if (vm.mode == "home") KeyValue(tr("العنوان"), vm.address)
                KeyValue(if (vm.courierPays && !vm.freeShip) tr("التوصيل (يُدفع للموزّع)") else tr("التوصيل"), if (vm.freeShip) tr("مجاني") else vm.deliveryFee?.let { formatDa(it.toDouble()) } ?: tr("يُحدَّد لاحقاً"))
            }
            q?.let { KeyValue(if (vm.courierPays) tr("مبلغ الطلبية") else tr("المجموع"), formatDa(vm.totalPrint - vm.rewardDiscountEstimate + vm.feeInTotal), strong = true) }
            if (vm.note.isNotBlank()) KeyValue(tr("ملاحظة"), vm.note)
        }
        Text(
            tr("بالضغط على «تأكيد الإرسال» تصل طلبيتك إلى الورشة مباشرة، وتتابع مراحلها من التطبيق."),
            style = MaterialTheme.typography.bodySmall, color = Lux.Muted,
        )
        Spacer(Modifier.height(16.dp))
    }
}

/** Matière, couleur et découpe du service choisi. */
@Composable
private fun OptionsCard(vm: NewOrderViewModel) {
    val s = vm.currentService ?: return
    if (!s.hasOptions) return
    LuxCard(Modifier.fillMaxWidth().padding(bottom = 12.dp)) {
        if (s.hasMaterial) {
            Text(tr("نوع المادة"), color = Lux.Ivory, style = MaterialTheme.typography.titleSmall)
            Row(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("clear" to tr("ترانسبارون"), "matte" to tr("مات"), "gloss" to tr("بريون")).forEach { (k, t) ->
                    androidx.compose.material3.FilterChip(selected = vm.optMaterial == k, onClick = { vm.optMaterial = k }, label = { Text(t) })
                }
            }
            if (vm.optMaterial != null && vm.optMaterial != "clear") {
                Text(tr("اللون"), color = Lux.Ivory, style = MaterialTheme.typography.titleSmall, modifier = Modifier.padding(top = 8.dp))
                Row(Modifier.padding(top = 6.dp).horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    vm.colors.forEach { c ->
                        androidx.compose.material3.FilterChip(selected = vm.optColor == c.name, onClick = { vm.optColor = c.name },
                            leadingIcon = { Box(Modifier.size(14.dp).clip(androidx.compose.foundation.shape.CircleShape).background(runCatching { androidx.compose.ui.graphics.Color(android.graphics.Color.parseColor(c.hex)) }.getOrDefault(Lux.Muted))) },
                            label = { Text(c.name) })
                    }
                    if (vm.colors.isEmpty()) Text(tr("لا توجد ألوان متوفرة الآن"), color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                }
            }
        }
        if (s.cutMode != "none") {
            Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                androidx.compose.material3.Checkbox(vm.optCut && vm.cutAllowed, { vm.optCut = it }, enabled = vm.cutAllowed && !vm.sending)
                Column {
                    Text(tr("✂️ مع القصّ ") + if (s.cutMode == "paid") tr("(+ {0} للطلبية)", formatDa(s.cutFee)) else tr("(مجاني)"), color = Lux.Ivory)
                    if (s.cutMode == "free_single" && vm.images.size != 1) Text(tr("متاح فقط للطلبية ذات اللوجو الواحد (ملف واحد)"), color = Lux.Muted, style = MaterialTheme.typography.bodySmall)
                }
            }
        }
    }
}
