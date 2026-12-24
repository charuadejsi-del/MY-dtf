package com.mydtf.client.ui.order

import com.mydtf.core.tr

import com.mydtf.client.ui.components.LiquidAlertDialog
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.ReportProblem
import androidx.compose.material.icons.rounded.Replay
import androidx.compose.material.icons.rounded.ChatBubbleOutline
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.mydtf.client.data.Order
import com.mydtf.client.data.OrderEvent
import com.mydtf.client.data.OrderImage
import com.mydtf.client.data.Repo
import com.mydtf.client.data.friendlyError
import com.mydtf.client.ui.MainViewModel
import com.mydtf.client.ui.components.GhostButton
import com.mydtf.client.ui.components.KeyValue
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.components.LuxField
import com.mydtf.client.ui.components.SectionTitle
import com.mydtf.client.ui.components.StatusChip
import com.mydtf.client.ui.components.StatusTimeline
import com.mydtf.client.ui.deliveryLabels
import com.mydtf.client.ui.formatDate
import com.mydtf.client.ui.meters
import com.mydtf.client.ui.theme.Lux
import com.mydtf.core.formatDa
import kotlinx.coroutines.launch
import kotlinx.coroutines.delay
import kotlinx.serialization.json.*

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun OrderDetailScreen(orderId: String, main: MainViewModel, onBack: () -> Unit, onReorder: (String) -> Unit = {}, onChat: (String) -> Unit = {}) {
    var order by remember(orderId) { mutableStateOf<Order?>(main.orders.firstOrNull { it.id == orderId }) }
    var events by remember(orderId) { mutableStateOf<List<OrderEvent>>(emptyList()) }
    var images by remember(orderId) { mutableStateOf<List<Pair<OrderImage, String>>>(emptyList()) }
    var error by remember { mutableStateOf<String?>(null) }
    var showReport by remember { mutableStateOf(false) }
    var stopMode by remember { mutableStateOf(false) }
    var stopSent by remember { mutableStateOf(false) }
    var insights by remember(orderId){mutableStateOf<JsonObject?>(null)}
    var group by remember(orderId){mutableStateOf<JsonObject?>(null)}
    var recovering by remember(orderId){mutableStateOf(false)}
    var recoveryChecked by remember(orderId){mutableStateOf(false)}
    val detailTick=com.mydtf.client.data.ClientDisplayReads.tick("details")
    LaunchedEffect(orderId,main.liveTick,detailTick){group=try{com.mydtf.client.data.ClientDisplayReads.read("details","group:$orderId"){listOf(Repo.groupForOrder(orderId))}.firstOrNull()}catch(e:kotlinx.coroutines.CancellationException){throw e}catch(_:Exception){null}}
    val printing=order?.status=="printing"
    LaunchedEffect(orderId,main.liveTick,detailTick,printing,main.foreground){
        if(!main.foreground)return@LaunchedEffect
        do{insights=try{if(printing)Repo.orderInsights(orderId) else com.mydtf.client.data.ClientDisplayReads.read("details","insights:$orderId"){Repo.orderInsights(orderId)}}catch(e:kotlinx.coroutines.CancellationException){throw e}catch(_:Exception){insights};if(printing)delay(12000)}while(printing)
    }
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    // Recharge à l'ouverture et à chaque changement en direct.
    LaunchedEffect(orderId, main.liveTick,detailTick) {
        try {
            order = com.mydtf.client.data.ClientDisplayReads.read("details","order:$orderId"){listOf(Repo.order(orderId))}.firstOrNull()
            events = com.mydtf.client.data.ClientDisplayReads.read("details","events:$orderId"){Repo.orderEvents(orderId)}
            images = com.mydtf.client.data.ClientDisplayReads.read("details","images:$orderId"){Repo.orderImages(orderId)}.map { row -> val path=if(row.storage=="r2")row.thumbPath.orEmpty() else row.storagePath;row to if(path.isBlank())"" else try{Repo.signedUrl(path)}catch(e:kotlinx.coroutines.CancellationException){throw e}catch(_:Exception){""} }
        } catch(e:kotlinx.coroutines.CancellationException){throw e}catch (e: Exception) { error = friendlyError(e) }
    }

    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        Row(
            Modifier.fillMaxWidth().background(Lux.nightBrush).statusBarsPadding().padding(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Rounded.ArrowBack, tr("رجوع"), tint = Lux.Ivory) }
            Text(order?.let { tr("طلبية #{0}", it.code) } ?: tr("الطلبية"), style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
            order?.let { if(it.needsConfirmation && it.status !in listOf("rejected","cancelled","delivered"))Text(tr("بانتظار تأكيد الورشة"),color=Lux.GoldLight,style=MaterialTheme.typography.labelSmall) else StatusChip(it.status, Modifier.padding(end = 10.dp)) }
        }
        val o = order
        if (o == null) {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                if (error != null) Text(error!!, color = MaterialTheme.colorScheme.error) else CircularProgressIndicator(color = Lux.Gold)
            }
            return@Column
        }
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).navigationBarsPadding().padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            LuxCard(Modifier.fillMaxWidth(),highlight=true){
                Text(tr("متابعة الطلبية · MD")+o.code,style=MaterialTheme.typography.titleLarge,color=Lux.GoldLight)
                StatusChip(o.status)
                Spacer(Modifier.height(8.dp))
                KeyValue(tr("المبلغ المتبقي"),formatDa(o.remaining))
            }
            if(o.needsConfirmation && o.status !in listOf("rejected","cancelled","delivered"))LuxCard(Modifier.fillMaxWidth(),highlight=true){Text(tr("بانتظار تأكيد الورشة — سنتصل بك"),color=Lux.GoldLight)}
            if(o.status=="new")OrderRecoveryCard(orderId,onAvailable={recovering=it;recoveryChecked=true},onDone={scope.launch{try{order=Repo.order(orderId);events=Repo.orderEvents(orderId);images=Repo.orderImages(orderId).map{it to ""};Toast.makeText(context,tr("تم إرسال نفس الطلبية"),Toast.LENGTH_LONG).show()}catch(e:kotlinx.coroutines.CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}}})
            group?.let{g->
                fun v(k:String)=g[k]?.jsonPrimitive?.contentOrNull.orEmpty()
                LuxCard(Modifier.fillMaxWidth(),highlight=true){
                    Text(tr("مجموعة ")+v("code"),style=MaterialTheme.typography.titleMedium)
                    Text(when(v("state")){"draft"->tr("مسودة غير مؤكدة");"delivered"->tr("تم الاستلام");"cancelled"->tr("ملغاة");else->if(v("ready")=="true")tr("كل الخدمات جاهزة للاستلام من الكونتوار") else tr("قيد الإنجاز — انتظر اكتمال كل الخدمات")})
                    (g["orders"] as? JsonArray).orEmpty().forEach{line->val l=line.jsonObject;Row(verticalAlignment=Alignment.CenterVertically){Text((l["service_name"]?.jsonPrimitive?.contentOrNull?:l["service"]?.jsonPrimitive?.contentOrNull.orEmpty())+" · MD"+l["code"]?.jsonPrimitive?.contentOrNull,Modifier.weight(1f));StatusChip(l["status"]?.jsonPrimitive?.contentOrNull.orEmpty())}}
                    if(v("reward_status")=="reserved")Text(tr("🎁 قسيمة محجوزة — خصم تقديري ")+formatDa(v("reward_estimate").toDoubleOrNull()?:0.0),color=Lux.Muted) else if((v("reward_discount_amount").toDoubleOrNull()?:0.0)>0)KeyValue(tr("خصم المجموعة النهائي"),"− "+formatDa(v("reward_discount_amount").toDoubleOrNull()?:0.0),valueColor=Lux.Success)
                    KeyValue(tr("المجموع"),formatDa(v("total").toDoubleOrNull()?:0.0));KeyValue(tr("الباقي"),formatDa(v("remaining").toDoubleOrNull()?:0.0))
                    if(v("ready")=="true")Text(tr("قدّم رقم المجموعة ")+v("code")+tr(" للكونتوار"),color=Lux.GoldLight)
                    if(v("state")=="draft")TextButton(onClick={scope.launch{try{com.mydtf.client.ui.components.LiquidFusion.run(tr("إلغاء المسودة")){Repo.cancelGroup(v("id"))};group=Repo.groupForOrder(orderId);order=Repo.order(orderId)}catch(e:kotlinx.coroutines.CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}}}){Text(tr("إلغاء المسودة"))}
                }
            }
            if(group?.get("ready")?.jsonPrimitive?.booleanOrNull==true)PickupCodeCard(group?.get("code")?.jsonPrimitive?.content.orEmpty(),group?.get("remaining")?.jsonPrimitive?.doubleOrNull?:0.0)
            // ---- montant ----
            LuxCard(Modifier.fillMaxWidth(), highlight = true) {
                Text(tr("المبلغ الإجمالي"), style = MaterialTheme.typography.bodySmall, color = Lux.Muted)
                Text(formatDa(o.total), style = MaterialTheme.typography.headlineMedium, color = Lux.Gold)
                Spacer(Modifier.height(8.dp))
                if(insights?.get("order_type")?.jsonPrimitive?.contentOrNull=="products"){val pieces=(insights?.get("items") as? JsonArray)?.sumOf{it.jsonObject["quantity"]?.jsonPrimitive?.intOrNull?:0}?:0;KeyValue(tr("عدد القطع"),pieces.toString())}else KeyValue(if (o.finalLengthCm != null) tr("الأمتار النهائية") else tr("الأمتار التقديرية"), meters(o.billedMeters))
                KeyValue(tr("الخدمة"), main.serviceName(o.serviceId))
                if(o.rewardDiscountAmount>0){
                    KeyValue(tr("سعر الطباعة قبل الخصم"),formatDa(o.rewardGrossAmount?:o.printAmount))
                    KeyValue(tr("🎁 خصم المكافأة"),"− "+formatDa(o.rewardDiscountAmount),valueColor=Lux.Success)
                }
                KeyValue(tr("الطباعة"), formatDa(o.printAmount))
                val freeMin = main.settings?.freeShipMin ?: 0.0
                if (o.deliveryMode != "pickup" && o.deliveryFee <= 0.0 && freeMin > 0 && (o.rewardGrossAmount?:o.printAmount) > freeMin) KeyValue(tr("التوصيل"), tr("مجاني"))
                else if (o.deliveryMode != "pickup" && o.deliveryFee <= 0.0 && o.shipFee != null) KeyValue(tr("التوصيل (يُدفع للموزّع)"), formatDa(o.shipFee))
                else KeyValue(tr("التوصيل"), if (o.deliveryMode == "pickup") tr("مجاني") else if (o.deliveryFee > 0) formatDa(o.deliveryFee) else tr("يُحدَّد لاحقاً"))
                if (o.amountPaid > 0) KeyValue(tr("المدفوع"), formatDa(o.amountPaid), valueColor = Lux.Success)
                if (o.status == "rejected") o.rejectReason?.let { KeyValue(tr("سبب الرفض"), it, valueColor = Lux.Danger) }
                o.optLabel?.let { KeyValue(tr("الخيارات"), it) }
                if (o.optCut && o.cutDoneAt == null && o.status in setOf("printing", "printed")) KeyValue(tr("القصّ"), if (o.status == "printed") tr("✂️ في مرحلة القصّ") else tr("بعد الطباعة"), valueColor = Lux.GoldLight)
                else if (o.optCut && o.cutDoneAt != null && o.status !in setOf("rejected", "cancelled")) KeyValue(tr("القصّ"), tr("✓ تمّ القصّ"), valueColor = Lux.Success)
                if (o.status == "cancelled") { (o.cancelReason ?: o.rejectReason)?.let { KeyValue(tr("سبب الإلغاء"), it, valueColor = Lux.Danger) }; if (o.cancelFee > 0) { KeyValue(tr("المطبوع قبل الإلغاء"), tr("%.2f م").format(o.cancelMeters)); KeyValue(tr("المبلغ المستحق"), tr("%,.0f دج").format(maxOf(0.0, o.cancelFee - o.amountPaid)), valueColor = Lux.Danger) } }
            }

            if(o.status=="printing")LuxCard(Modifier.fillMaxWidth()){
                Text(tr("متابعة الطباعة مباشرة"),style=MaterialTheme.typography.titleMedium)
                val l=insights?.get("live") as? JsonObject
                val p=l?.get("progress")?.jsonPrimitive?.doubleOrNull
                if(l!=null&&p!=null){Text("%.1f%%".format(p),style=MaterialTheme.typography.headlineMedium,color=Lux.Gold);androidx.compose.material3.LinearProgressIndicator(progress={ (p/100).toFloat().coerceIn(0f,1f) },modifier=Modifier.fillMaxWidth(),color=Lux.Gold);listOf(tr("المطبوع") to "printed_m",tr("طول الملف") to "planned_m",tr("المتبقي") to "remaining_m").forEach{(label,key)->l[key]?.jsonPrimitive?.doubleOrNull?.let{KeyValue(label,meters(it))}};Text(tr("الملف الجاري فقط"),color=Lux.Muted)}else Text(tr("لا تتوفر قراءة مباشرة موثوقة حالياً"),color=Lux.Muted)
            }
            val items=insights?.get("items") as? JsonArray
            if(!items.isNullOrEmpty())LuxCard(Modifier.fillMaxWidth()){Text(tr("المنتجات"),style=MaterialTheme.typography.titleMedium);items.forEach{val i=it.jsonObject;KeyValue(i["product_name"]?.jsonPrimitive?.contentOrNull.orEmpty()+" · "+i["variant_name"]?.jsonPrimitive?.contentOrNull.orEmpty(),(i["quantity"]?.jsonPrimitive?.intOrNull?:0).toString()+tr(" قطعة"))};val total=insights?.get("press_total")?.jsonPrimitive?.intOrNull?:0;val done=insights?.get("press_done")?.jsonPrimitive?.intOrNull?:0;if(total>0)KeyValue(tr("الضغط"),tr("{0} / {1} قطعة", done, total))}
            val payments=insights?.get("payments") as? JsonArray
            if(!payments.isNullOrEmpty())LuxCard(Modifier.fillMaxWidth()){Text(tr("سجل الدفعات"),style=MaterialTheme.typography.titleMedium);payments.forEach{val p=it.jsonObject;KeyValue("#"+p["id"]?.jsonPrimitive?.contentOrNull.orEmpty()+" · "+p["created_at"]?.jsonPrimitive?.contentOrNull.orEmpty().take(10),formatDa(p["amount"]?.jsonPrimitive?.doubleOrNull?:0.0))}}
            // ---- livreur de l'atelier ----
            if (o.status == "shipped" && o.carrier == "livreur") {
                LuxCard(Modifier.fillMaxWidth(), highlight = true) {
                    Text(if (o.courierState == "arrived") tr("الموزّع أمام بابك") else tr("طلبيتك مع موزّع الورشة"), style = MaterialTheme.typography.titleMedium, color = Lux.Gold)
                    Text(if (o.courierState == "arrived") tr("موزّع الورشة وصل لتسليم طلبيتك.") else tr("ستُسلَّم اليوم. سيتصل بك الموزّع عند الوصول."), style = MaterialTheme.typography.bodySmall, color = Lux.Muted)
                    if (o.remaining > 0) Text(tr("المبلغ عند الاستلام: ") + formatDa(o.remaining), style = MaterialTheme.typography.bodyMedium)
                }
            }

            // ---- code de retrait au comptoir ----
            if (!o.pickupCode.isNullOrBlank() && ((o.deliveryMode == "pickup" && o.status == "ready_pickup") || (o.status == "shipped" && o.carrier == "livreur"))) {
                PickupCodeCard(o.pickupCode!!, o.remaining, courier = o.status == "shipped")
            }

            // ---- suivi ----
            if (o.status != "rejected" && o.status != "cancelled") {
                SectionTitle(tr("مراحل الطلبية"))
                LuxCard(Modifier.fillMaxWidth()) {
                    val dates = events.filter { it.toStatus != null }.associate { it.toStatus!! to formatDate(it.createdAt) }
                    StatusTimeline(o.status, o.deliveryMode, dates)
                    ReadyConfetti(o.id, o.status)
                }
            }

            // ---- livraison ----
            SectionTitle(tr("الاستلام"))
            LuxCard(Modifier.fillMaxWidth()) {
                KeyValue(tr("الطريقة"), deliveryLabels[o.deliveryMode] ?: o.deliveryMode)
                o.shipWilaya?.let { KeyValue(tr("الولاية"), it) }
                o.shipCommune?.let { KeyValue(tr("البلدية"), it) }
                o.trackingNumber?.let { t ->
                    Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).clickable { copy(context, t) }.padding(vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(tr("رقم التتبّع {0}", o.carrier?.uppercase() ?: ""), color = Lux.Muted, modifier = Modifier.weight(1f))
                        Text(t, style = MaterialTheme.typography.titleSmall, color = Lux.GoldLight)
                        Spacer(Modifier.width(6.dp))
                        Icon(Icons.Rounded.ContentCopy, tr("نسخ"), tint = Lux.Gold, modifier = Modifier.size(18.dp))
                    }
                }
                o.shipStatus?.let { st ->
                    KeyValue(tr("حالة الطرد"), com.mydtf.client.data.shipLabels[st] ?: (o.shipStatusRaw ?: st),
                        valueColor = when (st) { "delivered" -> Lux.Success; "attempt", "returned" -> Lux.Danger; "out" -> Lux.Gold; else -> Lux.Ivory })
                }
                o.shipCod?.let { KeyValue(tr("تدفع للموزّع"), formatDa(it)) }
                o.shipEvents?.takeIf { it.isNotEmpty() }?.let { ev ->
                    Spacer(Modifier.height(6.dp))
                    ev.reversed().take(6).forEach { e ->
                        Text("${e.d.orEmpty()} · ${e.s.orEmpty()}", style = MaterialTheme.typography.bodySmall, color = Lux.Muted)
                    }
                }
                KeyValue(tr("تاريخ الطلب"), formatDate(o.createdAt))
            }

            // ---- images ----
            SectionTitle(tr("الصور ({0})", images.size))
            FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                images.forEach { (img, url) ->
                    Column(
                        Modifier.width(104.dp).clip(RoundedCornerShape(16.dp)).background(MaterialTheme.colorScheme.surface).padding(6.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        AsyncImage(
                            model = url, contentDescription = null, contentScale = ContentScale.Fit,
                            modifier = Modifier.size(92.dp).clip(RoundedCornerShape(12.dp)).background(Color(0xFF0C130F)),
                        )
                        Spacer(Modifier.height(4.dp))
                        Text(com.mydtf.client.ui.sizeCm(trim(img.widthCm), trim(img.heightCm)), style = MaterialTheme.typography.labelSmall)
                        Text(com.mydtf.core.ltr("× ${img.quantity}"), style = MaterialTheme.typography.labelSmall, color = Lux.Gold)
                    }
                }
            }

            if (o.status == "delivered") RatingCard(o.id)
            if(o.status!="new"||recoveryChecked&&!recovering)com.mydtf.client.ui.components.GoldButton(tr("أعِد نفس الطلبية"), onClick = { onReorder(o.id) },
                icon = Icons.Rounded.Replay, modifier = Modifier.fillMaxWidth())
            GhostButton(tr("مراسلة الورشة بخصوص هذه الطلبية"), onClick = { onChat(o.id) }, icon = Icons.Rounded.ChatBubbleOutline, modifier = Modifier.fillMaxWidth())
            val takenStage = o.status in setOf("in_design", "ready_to_print", "printing")
            if (takenStage && (o.stopRequestedAt != null || stopSent)) {
                Text(if (o.status == "printing") tr("⛔ طلبت إيقاف الطباعة — الورشة توقفها الآن وستصلك النتيجة.") else tr("⛔ طلبت إلغاء الطلبية — الورشة تتعامل معه الآن وستصلك النتيجة."), color = Lux.Danger, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.fillMaxWidth())
            } else if (takenStage) {
                GhostButton(if (o.status == "printing") tr("مشكل في الطباعة؟ اطلب إيقافها") else tr("مشكل؟ اطلب إلغاء الطلبية"), onClick = { stopMode = true; showReport = true }, icon = Icons.Rounded.ReportProblem, modifier = Modifier.fillMaxWidth())
            } else if (o.status !in setOf("new", "rejected", "cancelled")) {
                GhostButton(tr("التبليغ عن مشكل في الطباعة"), onClick = { stopMode = false; showReport = true }, icon = Icons.Rounded.ReportProblem, modifier = Modifier.fillMaxWidth())
            }
            Spacer(Modifier.height(24.dp))
        }
    }

    if (showReport) {
        var text by remember { mutableStateOf("") }
        var busy by remember { mutableStateOf(false) }
        LiquidAlertDialog(
            danger = stopMode,
            onDismissRequest = { if (!busy) showReport = false },
            containerColor = MaterialTheme.colorScheme.surface,
            title = { Text(if (stopMode) tr("طلب الإلغاء / الإيقاف") else tr("التبليغ عن مشكل")) },
            text = { androidx.compose.foundation.layout.Column {
                if (stopMode) Text(tr("تُلغى الطلبية (وتُوقف طباعتها إن بدأت). إن كان المشكل منك يُحسب عليك ما طُبع فقط؛ إن كان من الورشة فلا تدفع شيئاً."), style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(bottom = 8.dp))
                LuxField(text, { text = it }, tr("صف المشكل (ألوان، مقاس، تقشّر...)"), singleLine = false, minLines = 3)
            } },
            confirmButton = {
                TextButton(enabled = text.isNotBlank() && !busy, onClick = {
                    busy = true
                    scope.launch {
                        try {
                            if (stopMode) {
                                com.mydtf.client.ui.components.LiquidFusion.run(tr("طلب الإلغاء")) { Repo.requestStop(orderId, text.trim()) }
                                stopSent = true
                                Toast.makeText(context, tr("وصل طلبك إلى الورشة"), Toast.LENGTH_LONG).show()
                            } else {
                                com.mydtf.client.ui.components.LiquidFusion.run(tr("إرسال التبليغ")) { Repo.reportIssue(orderId, text.trim()) }
                                Toast.makeText(context, tr("وصل تبليغك إلى الورشة"), Toast.LENGTH_LONG).show()
                            }
                            showReport = false
                        } catch (e: Exception) {
                            Toast.makeText(context, friendlyError(e), Toast.LENGTH_LONG).show()
                        } finally { busy = false }
                    }
                }) { Text(if (stopMode) tr("أرسل الطلب") else tr("إرسال"), color = Lux.Gold) }
            },
            dismissButton = { TextButton(onClick = { showReport = false }) { Text(tr("إلغاء")) } },
        )
    }
}

private fun trim(d: Double) = if (d % 1.0 == 0.0) d.toInt().toString() else d.toString()

private fun copy(context: Context, text: String) {
    val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
    cm.setPrimaryClip(ClipData.newPlainText("tracking", text))
    Toast.makeText(context, tr("تم النسخ"), Toast.LENGTH_SHORT).show()
}


/** Code à montrer au comptoir de l'atelier : QR + chiffres (lisible même par une douchette 1D sur le bon papier). */
@Composable
private fun PickupCodeCard(code: String, remaining: Double, courier: Boolean = false) {
    val bmp = androidx.compose.runtime.remember(code) {
        runCatching {
            val n = 512
            val m = com.google.zxing.qrcode.QRCodeWriter().encode(code, com.google.zxing.BarcodeFormat.QR_CODE, n, n,
                mapOf(com.google.zxing.EncodeHintType.MARGIN to 1))
            val px = IntArray(n * n) { i -> if (m.get(i % n, i / n)) android.graphics.Color.BLACK else android.graphics.Color.WHITE }
            android.graphics.Bitmap.createBitmap(px, n, n, android.graphics.Bitmap.Config.ARGB_8888).asImageBitmap()
        }.getOrNull()
    }
    LuxCard(Modifier.fillMaxWidth(), highlight = true) {
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(if (courier) tr("رمز التسليم") else tr("رمز الاستلام من الورشة"), style = MaterialTheme.typography.titleMedium, color = Lux.Gold)
            Text(if (courier) tr("أظهر هذا الكود للموزّع عند استلام طلبيتك") else tr("أظهر هذا الكود في الورشة لاستلام طلبيتك"), style = MaterialTheme.typography.bodySmall, color = Lux.Muted)
            Spacer(Modifier.height(10.dp))
            bmp?.let {
                Box(Modifier.size(230.dp).clip(RoundedCornerShape(14.dp)).background(androidx.compose.ui.graphics.Color.White).padding(8.dp)) {
                    androidx.compose.foundation.Image(it, "QR", modifier = Modifier.fillMaxSize(), filterQuality = androidx.compose.ui.graphics.FilterQuality.None)
                }
            }
            Spacer(Modifier.height(10.dp))
            Text(code.replace(Regex("^(\\d{5})(\\d+)$"), "$1 $2"), style = MaterialTheme.typography.headlineSmall, color = Lux.Ivory)
            if (remaining > 0) Text(tr("المبلغ المتبقي: ") + formatDa(remaining), style = MaterialTheme.typography.bodyMedium, color = Lux.Muted)
        }
    }
}
