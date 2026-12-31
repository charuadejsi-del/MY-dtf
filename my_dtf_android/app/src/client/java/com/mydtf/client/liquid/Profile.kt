package com.mydtf.client.liquid

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.mydtf.client.data.AppNotification
import com.mydtf.client.data.ClientTrustInfo
import com.mydtf.client.data.Profile
import com.mydtf.client.data.Repo
import com.mydtf.client.data.Settings
import com.mydtf.client.data.friendlyError
import com.mydtf.client.ui.MainViewModel
import com.mydtf.client.ui.components.CommunePicker
import com.mydtf.client.ui.components.WilayaPicker
import com.mydtf.client.ui.formatDate
import com.mydtf.core.Algeria
import com.mydtf.core.ltr
import com.mydtf.core.tr
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

@Composable
internal fun ProfileView(p: Profile?, trust: ClientTrustInfo?, shop: Settings?, onBack: () -> Unit, onEdit: () -> Unit, onLanguage: () -> Unit, onBox: () -> Unit, onFeel: () -> Unit, onSignOut: () -> Unit) {
    Stage({ Cover(Look.Uv.haze) }) {
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).statusBarsPadding().navigationBarsPadding().padding(horizontal = 20.dp).padding(top = 8.dp, bottom = 30.dp)) {
            Spacer(Modifier.height(52.dp))
            Column(Modifier.rise()) {
                T(p?.fullName.orEmpty(), 40, FontWeight.ExtraBold, modifier = Modifier.padding(top = 22.dp), height = 1.25f)
                p?.clientCode?.let { T(tr("كود الزبون {0}", ltr(it)), 17, color = C.Soft, modifier = Modifier.padding(top = 4.dp)) }
                trust?.let { t ->
                    Row(Modifier.fillMaxWidth().padding(top = 26.dp, bottom = 8.dp)) {
                        T(if (t.trusted) tr("أنت زبون مميّز") else tr("زبون مميّز"), 16, FontWeight.Bold, modifier = Modifier.weight(1f))
                        T(tr("{0} من {1} طلبيات", t.delivered, t.threshold), 16)
                    }
                    Tube(if (t.trusted) 1f else t.delivered / t.threshold.coerceAtLeast(1).toFloat())
                }
                Spacer(Modifier.height(20.dp))
                Entry(tr("الهاتف"), ltr(p?.phone.orEmpty()), onEdit)
                Entry(tr("الولاية والبلدية"), listOfNotNull(p?.wilaya, p?.commune).joinToString(tr("، ")).ifBlank { tr("أضفها") }, onEdit)
                Entry(tr("العنوان"), p?.address?.takeIf { it.isNotBlank() } ?: tr("أضف عنوانك"), onEdit)
                Entry(tr("اللغة"), if (com.mydtf.core.Lang.french) "Français" else "العربية", onLanguage)
                Entry(tr("استلام من الصندوق"), tr("امسح الكود"), onBox)
                Entry(tr("الحركة واللمس"), tr("غيّرها"), onFeel)
                shop?.let { s ->
                    s.workshopPhone?.takeIf { it.isNotBlank() }?.let { Entry(tr("هاتف الورشة"), ltr(it), null) }
                    s.workshopAddress?.takeIf { it.isNotBlank() }?.let { Entry(tr("عنوان الورشة"), it, null) }
                }
                Spacer(Modifier.height(22.dp))
                SoftButton(tr("تسجيل الخروج"), onSignOut, Modifier.fillMaxWidth(), color = C.Bad, height = 60.dp)
                T(ltr("${com.mydtf.client.BuildConfig.APP_NAME}  ${com.mydtf.client.BuildConfig.VERSION_NAME}"), 13, color = C.Dim, align = TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(top = 16.dp))
            }
        }
        RoundGlass(I.back, tr("رجوع"), onBack, Modifier.align(Alignment.TopStart).statusBarsPadding().padding(start = 16.dp, top = 8.dp))
    }
}

@Composable
private fun Entry(k: String, v: String, onClick: (() -> Unit)?) {
    Row(
        Modifier.fillMaxWidth().then(if (onClick != null) Modifier.tap(null, onClick = onClick) else Modifier).heightIn(min = 62.dp).padding(vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        T(k, 17, color = C.Soft)
        T(v, 17, FontWeight.SemiBold, align = TextAlign.End, modifier = Modifier.weight(1f), lines = 2)
    }
    Box(Modifier.fillMaxWidth().height(1.dp).background(Color(0x2EFFFFFF)))
}

@Composable
internal fun ProfileRoute(main: MainViewModel, onBack: () -> Unit, onBox: () -> Unit) {
    val p = main.profile
    var trust by remember(p?.id) { mutableStateOf<ClientTrustInfo?>(null) }
    LaunchedEffect(p?.id, main.orders.count { it.status == "delivered" }) { if (p != null) try { trust = Repo.clientTrust() } catch (e: CancellationException) { throw e } catch (_: Exception) { trust = null } }
    var edit by remember { mutableStateOf(false) }
    var language by remember { mutableStateOf(false) }
    var feel by remember { mutableStateOf(false) }
    var leave by remember { mutableStateOf(false) }
    ProfileView(p, trust, main.settings, onBack, { edit = true }, { language = true }, onBox, { feel = true }, { leave = true })
    if (edit) EditSheet(main, p) { edit = false }
    if (language) Sheet({ language = false }, tr("اللغة")) { com.mydtf.client.ui.LanguageSwitch(Modifier.fillMaxWidth()); Spacer(Modifier.height(10.dp)) }
    if (feel) com.mydtf.client.ui.components.TitaniumSettings(onClose = { feel = false })
    if (leave) Sheet({ leave = false }, tr("تسجيل الخروج؟")) {
        T(tr("تحتاج البريد وكلمة السر للدخول من جديد."), 16, color = C.Soft)
        Spacer(Modifier.height(18.dp))
        SoftButton(tr("تسجيل الخروج"), { leave = false; main.signOut {} }, Modifier.fillMaxWidth(), color = C.Bad)
        Spacer(Modifier.height(10.dp))
        GoButton(tr("ابقَ"), { leave = false }, Modifier.fillMaxWidth())
    }
}

@Composable
private fun EditSheet(main: MainViewModel, p: Profile?, onClose: () -> Unit) {
    var name by remember { mutableStateOf(p?.fullName.orEmpty()) }
    var phone by remember { mutableStateOf(p?.phone.orEmpty()) }
    var wilaya by remember { mutableStateOf(Algeria.wilayaByName(p?.wilaya)) }
    var commune by remember { mutableStateOf(Algeria.communeByName(wilaya, p?.commune)) }
    var address by remember { mutableStateOf(p?.address.orEmpty()) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    Sheet({ if (!busy) onClose() }, tr("معلوماتك")) {
        Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()).imePadding(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            TextInput(name, { name = it }, tr("الاسم الكامل"))
            TextInput(phone, { v -> phone = com.mydtf.client.ui.components.numericText(v).filter { it.isDigit() || it == ' ' }.take(12) }, tr("رقم الهاتف"), keyboard = KeyboardType.Phone)
            WilayaPicker(wilaya, { wilaya = it; commune = null })
            CommunePicker(wilaya, commune, { commune = it })
            TextInput(address, { address = it }, tr("العنوان"), lines = 3)
            error?.let { T(it, 15, color = C.Bad) }
            GoButton(tr("احفظ"), {
                busy = true; error = null
                scope.launch {
                    try { Repo.updateProfile(name.trim(), phone.replace(" ", ""), wilaya?.fr, commune?.fr, address.trim().ifEmpty { null }); main.reloadProfile(); onClose() }
                    catch (e: CancellationException) { throw e } catch (e: Exception) { error = friendlyError(e) } finally { busy = false }
                }
            }, Modifier.fillMaxWidth(), enabled = name.isNotBlank() && com.mydtf.client.ui.phoneOk(phone), busy = busy)
        }
    }
}

@Composable
internal fun BellSheet(news: List<AppNotification>, onRead: (AppNotification) -> Unit, onAll: () -> Unit, onOrder: (String) -> Unit, onClose: () -> Unit) = Sheet(onClose, tr("الجديد")) {
    if (news.isEmpty()) T(tr("لا إشعارات بعد. مراحل طلبياتك تصلك هنا."), 16, color = C.Soft)
    Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState())) {
        news.take(60).forEach { n ->
            Row(Modifier.fillMaxWidth().tap { onRead(n); onClose(); n.orderId?.let(onOrder) }.padding(vertical = 13.dp), verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(12.dp).background(if (n.read) Color(0x4DFFFFFF) else C.Live, CircleShape))
                Spacer(Modifier.width(14.dp))
                Column(Modifier.weight(1f)) {
                    T(n.title, 16, if (n.read) FontWeight.Medium else FontWeight.Bold)
                    n.body?.takeIf { it.isNotBlank() }?.let { T(it, 15, color = C.Soft) }
                    T(ltr(formatDate(n.createdAt)), 14, color = C.Dim)
                }
            }
            Box(Modifier.fillMaxWidth().height(1.dp).background(Color(0x24FFFFFF)))
        }
    }
    Spacer(Modifier.height(16.dp))
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        if (news.any { !it.read }) SoftButton(tr("قرأت الكل"), onAll, Modifier.weight(1f))
        SoftButton(tr("إغلاق"), onClose, Modifier.weight(1f))
    }
}
