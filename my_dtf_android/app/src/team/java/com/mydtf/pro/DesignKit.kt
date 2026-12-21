package com.mydtf.pro

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.layout.size
import io.github.jan.supabase.postgrest.postgrest
import kotlinx.coroutines.launch
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import com.mydtf.client.ui.theme.Lux

/** Éléments communs des écrans « lisibles » : même présentation que le site d'administration. */
internal object Tone {
    val Warn = Color(0xFFFB923C)
    val WarnBg = Color(0x1FFB923C)
    val Bad = Color(0xFFF49A8C)
    val BadBg = Color(0x33F05A5A)
}

/** Grand chiffre de synthèse ; orange et cliquable quand il signale une action. */
@Composable internal fun SummaryStat(value: String, label: String, modifier: Modifier = Modifier, warn: Boolean = false, selected: Boolean = false, onClick: (() -> Unit)? = null) {
    val shape = RoundedCornerShape(16.dp)
    Column(
        modifier.clip(shape).background(if (warn) Tone.WarnBg else Lux.Surface2)
            .border(if (selected) 2.dp else 1.dp, if (warn) Tone.Warn.copy(alpha = if (selected) 1f else .5f) else Lux.outline, shape)
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .padding(horizontal = 14.dp, vertical = 12.dp)
    ) {
        Text(value, color = if (warn) Tone.Warn else Lux.Ivory, fontSize = 26.sp, fontWeight = FontWeight.Bold, lineHeight = 30.sp)
        Text(label, color = if (warn) Color(0xFFF3C9A3) else Lux.Muted, fontSize = 13.sp)
    }
}

/** Petite pastille de statut. */
@Composable internal fun StatusBadge(text: String, kind: String) {
    val (fg, bg) = when (kind) {
        "ok" -> Lux.Success to Lux.Success.copy(alpha = .16f)
        "bad" -> Tone.Bad to Tone.BadBg
        "warn" -> Tone.Warn to Tone.WarnBg
        else -> Lux.Muted to Lux.Surface
    }
    Text(text, color = fg, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1,
        modifier = Modifier.clip(RoundedCornerShape(50)).background(bg).padding(horizontal = 10.dp, vertical = 4.dp))
}

/** Nom de fichier sur une seule ligne (lu de gauche à droite), coupé par « … ». */
@Composable internal fun FileTitle(name: String, modifier: Modifier = Modifier, bold: Boolean = true, size: Int = 15) {
    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
        Text(name.ifBlank { "ملف الطباعة" }, modifier, color = Lux.Ivory, fontSize = size.sp, fontWeight = if (bold) FontWeight.Bold else FontWeight.Normal,
            maxLines = 1, overflow = TextOverflow.Ellipsis, textAlign = TextAlign.End)
    }
}

/** Trois mesures côte à côte (ex. المطبوع | المطلوب | المتبقي). */
@Composable internal fun Metrics3(items: List<Pair<String, String>>, colors: List<Color?> = listOf(null, null, null)) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        items.take(3).forEachIndexed { i, (label, value) ->
            Column(Modifier.weight(1f).clip(RoundedCornerShape(10.dp)).background(Lux.Night2).padding(vertical = 8.dp, horizontal = 4.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(label, color = Lux.Muted, fontSize = 11.sp)
                Text(value, color = colors.getOrNull(i) ?: Lux.Ivory, fontSize = 15.sp, fontWeight = FontWeight.Bold, maxLines = 1)
            }
        }
    }
}

/** Barre de progression simple. */
@Composable internal fun ThinBar(fraction: Float) {
    Box(Modifier.fillMaxWidth().height(7.dp).clip(RoundedCornerShape(4.dp)).background(Lux.Night2)) {
        Box(Modifier.fillMaxWidth(fraction.coerceIn(0f, 1f)).fillMaxHeight().clip(RoundedCornerShape(4.dp)).background(Lux.Gold))
    }
}

/** Bouton principal plein (hauteur ≥ 44 dp). */
@Composable internal fun MainAction(text: String, modifier: Modifier = Modifier, enabled: Boolean = true, onClick: () -> Unit) {
    Box(modifier.heightIn(min = 44.dp).clip(RoundedCornerShape(12.dp)).background(if (enabled) Lux.goldBrush else androidx.compose.ui.graphics.SolidColor(Lux.Surface))
        .clickable(enabled = enabled, onClick = onClick).padding(horizontal = 16.dp, vertical = 12.dp), contentAlignment = Alignment.Center) {
        Text(text, color = if (enabled) Lux.OnAccent else Lux.Muted, fontWeight = FontWeight.Bold, fontSize = 14.sp)
    }
}

/** Bouton secondaire bordé. */
@Composable internal fun SecondAction(text: String, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Box(modifier.heightIn(min = 44.dp).clip(RoundedCornerShape(12.dp)).border(1.dp, Lux.Gold.copy(alpha = .5f), RoundedCornerShape(12.dp))
        .clickable(onClick = onClick).padding(horizontal = 14.dp, vertical = 12.dp), contentAlignment = Alignment.Center) {
        Text(text, color = Lux.GoldLight, fontWeight = FontWeight.SemiBold, fontSize = 14.sp)
    }
}

/** Pastille de filtre avec marges internes (évite les libellés collés). */
@Composable internal fun FilterPill(text: String, on: Boolean, onClose: (() -> Unit)? = null, onClick: () -> Unit) {
    val shape = RoundedCornerShape(50)
    Row(Modifier.heightIn(min = 40.dp).clip(shape).background(if (on) Lux.Gold else Lux.Surface).border(1.dp, if (on) Lux.Gold else Lux.Surface2, shape)
        .clickable(onClick = onClick).padding(start = 14.dp, end = if (onClose != null) 6.dp else 14.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(text, color = if (on) Lux.OnAccent else Lux.Ivory, fontWeight = FontWeight.SemiBold, fontSize = 13.sp, maxLines = 1)
        if (onClose != null) Text("×", color = if (on) Lux.OnAccent else Lux.Muted, fontSize = 18.sp,
            modifier = Modifier.padding(start = 4.dp).clip(RoundedCornerShape(50)).clickable(onClick = onClose).padding(horizontal = 8.dp, vertical = 6.dp))
    }
}

/** Carte machine compacte (centre de commande) : un état en un mot, le fichier en cours, la production du jour. Le détail s'ouvre au toucher. */
@Composable internal fun MachineCardCompact(m: Machine, px: PxCard?, onClick: () -> Unit) {
    val st = mstate(m.status)
    val color = px?.takeIf { it.linked }?.color ?: st.color
    val label = when {
        px == null -> st.label
        px.state == "printing" -> if (px.preparing) "في التحضير" else "تطبع"
        px.state == "paused" -> "متوقفة مؤقتاً"
        px.state == "idle" -> "متصلة · لا تطبع"
        px.state == "error" -> "خطأ في الآلة"
        px.state == "disconnected" -> "غير متصلة"
        px.state == "stale" -> px.reading?.readAt?.let { "لا قراءة منذ " + dur(minsSince(it)) } ?: "بانتظار أول قراءة"
        px.state == "unlinked" -> "غير مربوطة"
        else -> "جارٍ التحقق"
    }
    val shape = RoundedCornerShape(18.dp)
    Column(Modifier.fillMaxWidth().clip(shape).background(Lux.Surface).border(1.dp, if (px?.printing == true) Lux.Gold.copy(alpha = .6f) else Lux.outline, shape)
        .clickable(onClick = onClick).padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Box(Modifier.size(12.dp).clip(RoundedCornerShape(50)).background(color))
            Column(Modifier.weight(1f)) {
                Text(m.name, color = Lux.Ivory, fontWeight = FontWeight.Bold, fontSize = 16.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(label, color = color, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
            }
            Column(horizontalAlignment = Alignment.End) {
                Text("اليوم", color = Lux.Muted, fontSize = 11.sp)
                Text(m2(m.metersToday), color = Lux.Ivory, fontWeight = FontWeight.Bold, fontSize = 15.sp)
            }
        }
        val r = px?.reading
        if (px?.activeJob == true && r != null && !r.job.isNullOrBlank()) {
            FileTitle(r.job, Modifier.fillMaxWidth(), bold = false, size = 13)
            val p = ((r.progress ?: 0.0) / 100.0).toFloat()
            ThinBar(p)
            Text("${(p * 100).toInt()}%" + (if (r.printed != null && r.planned != null) " · " + com.mydtf.core.ltr("%.2f / %.2f م".format(r.printed, r.planned)) else ""), color = Lux.Muted, fontSize = 12.sp)
        }
    }
}

/** Page « الجودة » : évaluation des tirages et production partagée, hors de l'écran des machines. */
@Composable internal fun QualityPage(vm: ProViewModel) {
    androidx.compose.foundation.lazy.LazyColumn(contentPadding = PaddingValues(16.dp, 4.dp, 16.dp, 24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item { NexusQualityCard(vm) }
        item { SharedProductionCard(vm) }
    }
}

/** Prix spécial de ce client pour chaque service (vide = prix normal). Calcul et contrôle côté serveur. */
@Composable internal fun ClientServicePrices(clientId: String) {
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    var rows by androidx.compose.runtime.remember(clientId) { androidx.compose.runtime.mutableStateOf<List<kotlinx.serialization.json.JsonObject>>(emptyList()) }
    val edits = androidx.compose.runtime.remember(clientId) { androidx.compose.runtime.mutableStateMapOf<String, String>() }
    var busy by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf("") }
    var msg by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf<String?>(null) }
    var reload by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(0) }
    fun kotlinx.serialization.json.JsonObject.str(k: String) = (get(k) as? kotlinx.serialization.json.JsonPrimitive)?.let { if (it is kotlinx.serialization.json.JsonNull) null else it.content }
    androidx.compose.runtime.LaunchedEffect(clientId, reload) {
        try {
            val r = (Pro.rpcJson("dtf_client_service_prices_of", kotlinx.serialization.json.buildJsonObject { put("p_client", kotlinx.serialization.json.JsonPrimitive(clientId)) }) as? kotlinx.serialization.json.JsonArray).orEmpty().mapNotNull { it as? kotlinx.serialization.json.JsonObject }
            rows = r; r.forEach { o -> val id = o.str("service_id") ?: return@forEach; edits[id] = o.str("special")?.removeSuffix(".00")?.removeSuffix(".0") ?: "" }
            msg = null
        } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (e: Exception) { msg = com.mydtf.client.data.friendlyError(e) }
    }
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Lux.Surface).border(1.dp, Lux.outline, RoundedCornerShape(14.dp)).padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("أسعار خاصة لهذا الزبون (للمتر)", color = Lux.Ivory, fontWeight = FontWeight.Bold)
        Text("اترك الخانة فارغة ليبقى السعر العادي. يراها الزبون في تطبيقه، ولا تتغير الطلبيات السابقة.", color = Lux.Muted, fontSize = 12.sp)
        rows.forEach { o ->
            val id = o.str("service_id") ?: return@forEach
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Column(Modifier.weight(1f)) {
                    Text(((o.str("icon") ?: "") + " " + (o.str("name") ?: id)).trim(), color = Lux.Ivory, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text("العادي: " + (o.str("base") ?: "—") + " دج", color = Lux.Muted, fontSize = 12.sp)
                }
                Box(Modifier.width(110.dp)) { com.mydtf.client.ui.components.LuxField(edits[id] ?: "", { edits[id] = it }, "خاص", keyboard = androidx.compose.ui.text.input.KeyboardType.Decimal) }
                SecondAction(if (busy == id) "…" else "حفظ") {
                    if (busy.isNotEmpty()) return@SecondAction
                    val raw = (edits[id] ?: "").trim().replace(',', '.')
                    val v = raw.toDoubleOrNull()
                    if (raw.isNotEmpty() && (v == null || v <= 0.0)) { msg = "سعر غير صحيح"; return@SecondAction }
                    busy = id
                    scope.launch {
                        try {
                            com.mydtf.client.data.Supa.client.postgrest.rpc("dtf_set_client_service_price", kotlinx.serialization.json.buildJsonObject {
                                put("p_client", kotlinx.serialization.json.JsonPrimitive(clientId)); put("p_service", kotlinx.serialization.json.JsonPrimitive(id))
                                put("p_price", if (v == null) kotlinx.serialization.json.JsonNull else kotlinx.serialization.json.JsonPrimitive(v))
                            })
                            msg = (o.str("name") ?: id) + if (v == null) ": رجع للسعر العادي" else ": حُفظ السعر الخاص"; reload++
                        } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (e: Exception) { msg = com.mydtf.client.data.friendlyError(e) } finally { busy = "" }
                    }
                }
            }
        }
        if (rows.isEmpty() && msg == null) Text("تحميل الخدمات…", color = Lux.Muted, fontSize = 12.sp)
        msg?.let { Text(it, color = Lux.GoldLight, fontSize = 12.sp) }
    }
}
