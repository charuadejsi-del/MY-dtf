package com.mydtf.client.liquid

import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeLeft
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewModelScope
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.mydtf.client.data.ClientTrustInfo
import com.mydtf.client.data.Order
import com.mydtf.client.data.PriceTier
import com.mydtf.client.data.Profile
import com.mydtf.client.data.Service
import com.mydtf.client.data.Settings
import com.mydtf.client.ui.order.Drafts
import com.mydtf.client.ui.order.NewOrderViewModel
import com.mydtf.client.ui.order.PickedImage
import com.mydtf.client.ui.theme.Lux
import kotlinx.coroutines.cancel
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** Chaque écran, avec des données d'exemple : photo de l'écran réel et gestes principaux. Aucun compte, aucun envoi. */
@RunWith(AndroidJUnit4::class)
class LiquidScreensTest {
    @get:Rule val rule = createAndroidComposeRule<ComponentActivity>()
    private val inst get() = InstrumentationRegistry.getInstrumentation()

    private val settings = Settings(1600.0, 200.0, 0.01, 58.0, 0.4, true, "debieb Graphic", "0550000000", "Béjaïa", priceTiers = listOf(PriceTier(50.0, 1400.0), PriceTier(100.0, 1200.0)))
    private val services = listOf(
        Service("dtf", "DTF TEXTILE 58cm"), Service("uvdtf", "UV DTF 58cm", pricePerMeter = 4600.0, minOrderAmount = 500.0, cutMode = "free_single"), Service("uvtpu", "UV DTF TPU 58cm", pricePerMeter = 6500.0, cutMode = "paid", cutFee = 500.0),
        Service("autouclant25j", "AUTOCOLANT 48 cm", pricePerMeter = 1000.0, hasMaterial = true, cutMode = "paid", cutFee = 500.0), Service("sublimation8ib", "SUBLIMATION 58cm", pricePerMeter = 800.0),
    )
    private fun order(code: Long, status: String, service: String, m: Double, amount: Double, paid: Double = 0.0) =
        Order("o$code", code, status, estimatedLengthCm = m * 100, billedMeters = m, printAmount = amount, deliveryMode = "pickup", amountPaid = paid, createdAt = "2026-12-24T10:20:00+00:00", serviceId = service, pickupCode = "1234567890", rejectReason = if (status == "rejected") "الدقة ضعيفة" else null)
    private val orders = listOf(order(214, "printing", "dtf", 2.0, 3200.0, 1000.0), order(209, "ready_pickup", "uvdtf", 1.1, 5060.0), order(206, "in_design", "uvtpu", .6, 3900.0), order(203, "delivered", "sublimation8ib", 5.0, 4000.0, 4000.0), order(197, "rejected", "dtf", .28, 448.0))
    private val cards get() = orders.map { o -> o.ui(services.first { it.id == o.serviceId }.name, if (o.status == "printing") .65f else null) }

    @Before fun edge() {
        Lux.liquid = true
        rule.activityRule.scenario.onActivity { it.enableEdgeToEdge(SystemBarStyle.dark(0), SystemBarStyle.dark(0)) }
        inst.uiAutomation.executeShellCommand("mkdir -p /sdcard/shots").close()
    }

    private fun shot(name: String, wait: Long = 900) {
        rule.waitForIdle(); Thread.sleep(wait)
        android.os.ParcelFileDescriptor.AutoCloseInputStream(inst.uiAutomation.executeShellCommand("screencap -p /sdcard/shots/$name.png")).use { it.readBytes() }
    }

    private fun tabs(at: Int) = listOf(TabUi("home", "اطبع", I.Print), TabUi("orders", "طلبياتي", I.Orders), TabUi("rewards", "المكافآت", I.Ink), TabUi("chat", "الورشة", I.Chat, at == 0))
    private fun page(at: Int, content: @androidx.compose.runtime.Composable () -> Unit) = rule.setContent {
        LiquidTheme {
            val b = rememberBackdrop(); var i by remember { mutableIntStateOf(at) }
            Box(Modifier.fillMaxSize()) {
                Box(Modifier.fillMaxSize().backdropSource(b)) { content() }
                CompositionLocalProvider(LocalBackdrop provides b) { androidx.compose.foundation.layout.Row(Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(horizontal = 16.dp).padding(bottom = 14.dp), horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(10.dp)) { LiquidBar(tabs(at), i, { i = it }, Modifier.weight(1f)); ScanButton(true, {}) } }
            }
        }
    }

    @Test fun home() {
        var at by mutableIntStateOf(0); var opened = 0; var site = 0
        page(0) { HomeView(services.map { it.ui(settings, null) }, at, { at = it }, LiveUi("o214", 214, "تُطبع", .65f), "C", true, emptyList(), {}, {}, {}, { opened++ }, { opened += 10 }, { site++ }) }
        shot("01_home_dtf", 2500); shot("01b_home_dtf", 1400)
        rule.onNodeWithText("UV TPU").performClick(); shot("02_home_tpu", 1500); assertEquals(2, at)
        rule.runOnIdle { at = 4 }; shot("03_home_sub", 1500)
        rule.runOnIdle { at = 1 }; shot("04_home_uv", 1500)
        rule.onNodeWithText("ملف جاهز").performClick(); rule.onNodeWithText("صور للتصميم").performClick(); rule.onNodeWithText("الطباعة على المنتجات").performClick()
        rule.waitForIdle(); assertEquals(11, opened); assertEquals(1, site)
        rule.onNodeWithText("المكافآت").performClick(); shot("05_bar_lens")
    }

    @Test fun homeNotices() {
        page(0) { HomeView(services.map { it.ui(settings, 1500.0) }, 0, {}, null, "ف", false, listOf(NoticeUi("MD 212: ملف ناقص، لن تبدأ الطباعة.", "أكمله", true) {}, NoticeUi("بدون إنترنت", "أعد المحاولة", false) {}), {}, {}, {}, {}, {}, {}, moving = false) }
        shot("06_home_notices")
    }

    private fun vm(vararg files: Triple<String, String, Int>) = NewOrderViewModel().apply {
        settings = this@LiquidScreensTest.settings; services = this@LiquidScreensTest.services
        files.forEachIndexed { i, (n, w, q) ->
            val bytes = inst.context.assets.open("$n.webp").use { it.readBytes() }
            val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }; BitmapFactory.decodeByteArray(bytes, 0, bytes.size, o)
            images.add(PickedImage("t$i", Uri.EMPTY, "$n.png", "image/webp", bytes, o.outWidth, o.outHeight).apply { updateWidth(w); qty = "$q" })
        }
    }

    @Test fun newOrder() {
        val vm = vm(Triple("logo", "13.5", 4), Triple("coffee", "17", 3), Triple("2027", "25", 2))
        rule.setContent { LiquidTheme { NewOrderView(vm, true, null, {}, {}) } }
        shot("10_new", 2500)
        val width = hasSetTextAction() and hasContentDescription("العرض بالسنتيمتر")
        val height = hasSetTextAction() and hasContentDescription("الطول بالسنتيمتر")
        val f = vm.images.last()
        rule.onNode(width).performTextReplacement("٣٠"); rule.waitForIdle()
        assertEquals("30", f.width); assertEquals(30.0 * f.pxH / f.pxW, f.h!!, .06)
        rule.onNode(width).performTextReplacement("12,5"); rule.waitForIdle(); assertEquals(12.5, f.w!!, .001)
        rule.onNodeWithText("أرسل للمصمم").assertIsEnabled()
        rule.onNodeWithContentDescription("افصل العرض عن الطول").performClick()
        rule.onNode(width).performTextReplacement("75"); rule.onNode(height).performTextReplacement("70"); rule.waitForIdle()
        rule.onNodeWithText("أقصى عرض 58 سم").assertExists(); rule.onNodeWithText("أرسل للمصمم").assertIsNotEnabled()
        shot("11_too_wide")
        rule.onNode(width).performTextReplacement("58"); rule.onNode(height).performTextReplacement("20"); rule.waitForIdle()
        assertEquals(58.0, f.w!!, .001); assertEquals(20.0, f.h!!, .001)
        rule.onNode(hasSetTextAction() and hasContentDescription("عدد النسخ")).performTextReplacement("12"); rule.waitForIdle(); assertEquals(12, f.q)
        rule.onNodeWithContentDescription("زد نسخة").performClick(); rule.waitForIdle(); assertEquals(13, f.q)
        rule.onNodeWithContentDescription("انقص نسخة").performClick(); rule.waitForIdle(); assertEquals(12, f.q)
        rule.onNode(width).performTextReplacement("25"); rule.waitForIdle()
        rule.onNodeWithContentDescription("عرض التصميم بالسنتيمتر").performTouchInput { swipeLeft(centerX, centerX - 200f, durationMillis = 400) }; rule.waitForIdle()
        assertTrue("la règle élargit le dessin : ${f.width}", f.w!! > 25.0)
        shot("12_ruler")
        rule.onNodeWithContentDescription("ملفات الطلبية").performClick(); shot("13_files")
        inst.uiAutomation.executeShellCommand("input keyevent 4").close(); Thread.sleep(1200); rule.waitForIdle()
        rule.onNodeWithText("أرسل للمصمم").performClick(); shot("14_confirm")
        rule.onNodeWithText("إلى المنزل").performScrollTo().performClick(); shot("15_delivery")
        rule.onNodeWithText("تأكيد الإرسال").assertIsNotEnabled()
        rule.onNodeWithText("من الورشة").performScrollTo().performClick(); rule.waitForIdle()
        rule.onNodeWithText("تأكيد الإرسال").assertIsEnabled()
    }

    @Test fun newOrderEmpty() {
        val vm = vm(); rule.setContent { LiquidTheme { NewOrderView(vm, true, null, {}, {}) } }
        shot("16_empty"); rule.onNodeWithText("UV DTF").performClick(); shot("17_empty_uv"); assertEquals("uvdtf", vm.service)
    }

    @Test fun stickersUseTheirOwnWidth() {
        val vm = vm(Triple("2027", "50", 1)).apply { service = "autouclant25j"; images.first().lockRatio = false; images.first().updateHeight("50") }
        rule.setContent { LiquidTheme { NewOrderView(vm, true, null, {}, {}) } }
        rule.onNodeWithText("أقصى عرض 48 سم").assertExists()
        rule.runOnIdle { vm.images.first().updateWidth("40") }; rule.waitForIdle()
        rule.onNodeWithText("أرسل للمصمم").performClick(); shot("18_material")
        rule.onNodeWithText("تأكيد الإرسال").assertIsNotEnabled()
        rule.onNodeWithText("ترانسبارون").performClick(); rule.waitForIdle(); rule.onNodeWithText("تأكيد الإرسال").assertIsEnabled()
    }

    @Test fun ordersList() {
        var open = ""
        page(1) { OrdersView(cards, false, false, false, {}, { open = it }, 7260.0) }
        shot("20_orders")
        rule.onNodeWithText("السابقة").performClick(); shot("21_orders_past")
        rule.onNodeWithText("الكل").performClick(); rule.waitForIdle(); rule.onNode(hasText("214", substring = true)).performClick(); rule.waitForIdle(); assertEquals("o214", open)
    }

    @Test fun track() {
        var show by mutableStateOf(0)
        val live = PrintLive(65.0, 1.3, 2.0)
        rule.setContent { LiquidTheme { TrackView(trackOf(orders[show], if (show == 0) live else null, if (show == 0) "تجهز 16:30" else null), null, {}, {}, {}) { Panel(title = "الحساب") { Line("المجموع", da(3200.0), strong = true) } } } }
        shot("30_track", 2500); rule.runOnIdle { show = 1 }; shot("31_ready"); rule.runOnIdle { show = 4 }; shot("32_rejected")
    }

    @Test fun details() {
        val app = inst.targetContext.applicationContext as android.app.Application
        val o = orders[0].copy(trackingNumber = "yal-12AB34", carrier = "yalidine", optLabel = "مات · أسود", clientNote = "على الصدر")
        val file = com.mydtf.client.data.OrderImage("f", "x/logo.pdf", 25.0, 18.3, 4, storage = "r2", fileName = "logo.pdf", fileSize = 900000)
        val main = com.mydtf.client.ui.MainViewModel(app)
        rule.setContent { LiquidTheme { TrackView(trackOf(o, null, null), null, {}, {}, {}, moving = false) {
            Panel { com.mydtf.client.ui.order.OrderDesigns(listOf(file to ""), "214") }
            Money(o, main, null); Receive(o, app); com.mydtf.client.ui.order.RatingCard("o1"); SoftButton("أعد نفس الطلبية", {}, Modifier)
        } } }
        rule.onNodeWithText("الحساب").performScrollTo(); shot("34_details"); rule.onNodeWithText("أعد نفس الطلبية").performScrollTo(); shot("35_details_end")
    }

    @Test fun french() {
        com.mydtf.core.Lang.french = true
        try { page(0) { HomeView(services.map { it.ui(settings, null) }, 0, {}, null, "C", false, emptyList(), {}, {}, {}, {}, {}, {}, moving = false) }; shot("70_fr_home") } finally { com.mydtf.core.Lang.french = false }
    }

    @Test fun frenchOrder() {
        com.mydtf.core.Lang.french = true
        try { val vm = vm(Triple("logo", "13.5", 4)); rule.setContent { LiquidTheme { NewOrderView(vm, true, null, {}, {}) } }; shot("71_fr_new", 2000); rule.onNodeWithText("Au designer").performClick(); shot("72_fr_confirm") } finally { com.mydtf.core.Lang.french = false }
    }

    @Test fun readyFile() {
        val vm = vm(Triple("2027", "58", 2)).apply { val f = images.toList(); chooseKind("ready"); images.addAll(f) }
        rule.setContent { LiquidTheme { NewOrderView(vm, true, null, {}, {}) } }
        rule.onNodeWithText("يناسب الفيلم").assertExists(); shot("19_ready_file", 2000)
        rule.onNodeWithText("أرسل إلى الآلة").assertIsEnabled(); assertEquals(null, vm.fullNote())
    }

    @Test fun readyEmpty() {
        val vm = vm().apply { chooseKind("ready") }; rule.setContent { LiquidTheme { NewOrderView(vm, true, null, {}, {}) } }
        shot("19b_ready_empty"); rule.onNodeWithText("عندي صور تحتاج المصمم").performClick(); rule.waitForIdle(); assertEquals("design", vm.kind)
    }

    @Test fun wishes() {
        val vm = vm(Triple("logo", "13.5", 4), Triple("2027", "25", 2)).apply { note = "مستعجل" }
        rule.setContent { LiquidTheme { NewOrderView(vm, true, null, {}, {}) } }
        rule.onNodeWithContentDescription("اطلب من المصمم").performClick(); rule.waitForIdle()
        rule.onNodeWithText("احذف الخلفية").performClick(); rule.onNodeWithText("أضف اسماً أو رقماً").performClick()
        rule.onNode(hasSetTextAction() and hasContentDescription("اكتب له ما تريد، مثال: الاسم أمين والرقم 10")).performTextReplacement("أمين 10"); shot("19c_wish")
        assertEquals("مستعجل\n2027.png: احذف الخلفية، أضف اسماً أو رقماً، أمين 10", vm.fullNote())
        rule.onNodeWithText("تمام").performClick(); shot("19d_wish_done", 1500)
        rule.onNodeWithText("للمصمم: احذف الخلفية", substring = true).assertExists()
    }

    // ---------------- commande gardée sur le téléphone ----------------
    private fun asset(n: String) = inst.context.assets.open("$n.webp").use { it.readBytes() }
    private fun onPhone(n: String): java.io.File = java.io.File(inst.targetContext.filesDir, "essai/$n-${System.nanoTime()}.webp").apply { parentFile!!.mkdirs(); writeBytes(asset(n)) }
    /** Un fichier donné par une autre application, sans accès durable. */
    private fun given(n: String): Uri = java.io.File(inst.targetContext.cacheDir, "labels/$n.webp").apply { parentFile!!.mkdirs(); writeBytes(asset(n)) }.let { androidx.core.content.FileProvider.getUriForFile(inst.targetContext, inst.targetContext.packageName + ".files", it) }
    private fun stop(vm: NewOrderViewModel) = vm.viewModelScope.cancel()
    private fun ready(vm: NewOrderViewModel) = vm.apply { settings = this@LiquidScreensTest.settings; services = this@LiquidScreensTest.services }
    private fun main(f: () -> Unit) = inst.runOnMainSync(f)
    private fun until(what: String, f: () -> Boolean) { val end = System.currentTimeMillis() + 15000; var ok = false; while (!ok && System.currentTimeMillis() < end) { main { ok = f() }; if (!ok) Thread.sleep(60) }; assertTrue(what, ok) }
    private fun pics() = listOf("logo", "coffee", "2027").map { n -> asset(n).let { BitmapFactory.decodeByteArray(it, 0, it.size) }.asImageBitmap() }
    private fun kept(part: Float? = null) = KeptUi("k1", Look.Dtf, "DTF", false, 3, 1072.0, part, System.currentTimeMillis(), pics())

    @Test fun keptOrder() {
        val ctx = inst.targetContext; val uid = "essai-${System.nanoTime()}"; val files = listOf("logo", "coffee", "2027").map(::onPhone)
        val a = ready(NewOrderViewModel())
        main {
            Drafts.open(ctx, uid); a.keep(ctx, "d1", "design")
            files.forEachIndexed { i, f ->
                val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }; val b = f.readBytes(); BitmapFactory.decodeByteArray(b, 0, b.size, o)
                a.images.add(PickedImage("img${i + 1}", Uri.fromFile(f), f.name, "image/webp", b, o.outWidth, o.outHeight, ext = "webp").apply { updateWidth(listOf("13.5", "17", "25")[i]); qty = "${4 - i}" })
            }
            a.images[0].wishes = setOf(0, 3); a.images[0].wish = "أمين 10"; a.images[2].lockRatio = false; a.images[2].updateHeight("9")
            a.service = "uvdtf"; a.optCut = true; a.note = "مستعجل"; a.chooseMode("home"); a.name = "فارس"; a.phone = "0550 00 00 00"; a.address = "حي 5"; a.step = 1
            a.wilaya = com.mydtf.core.Algeria.wilayaByName("Béjaïa"); a.commune = com.mydtf.core.Algeria.communesOf(a.wilaya!!.c).first()
        }
        // Aucun bouton : chaque changement est écrit tout seul.
        until("gardée sans rien demander") { Drafts["d1"]?.let { it.note == "مستعجل" && it.images.size == 3 && it.step == 1 && it.price > 0 } == true }
        main { stop(a); Drafts.open(ctx, uid, again = true) }
        assertEquals(1, Drafts.list.size); val was = Drafts["d1"]!!
        val b = ready(NewOrderViewModel()); main { b.keep(ctx, "d1", "ready"); b.prefill(Profile("u", fullName = "autre", phone = "0660000000")) }
        until("relue") { !b.opening }
        main {
            assertEquals(a.images.map { listOf(it.name, it.width, it.height, it.qty, it.lockRatio, it.wishes, it.wish) }, b.images.map { listOf(it.name, it.width, it.height, it.qty, it.lockRatio, it.wishes, it.wish) })
            assertTrue(b.images.all { p -> !p.missing && p.bytes.contentEquals(a.images.first { it.id == p.id }.bytes) })
            assertEquals(listOf<Any?>("design", "uvdtf", 1, true, "مستعجل", "home", "فارس", "0550 00 00 00", "حي 5", a.wilaya?.fr, a.commune?.fr), listOf<Any?>(b.kind, b.service, b.step, b.optCut, b.note, b.mode, b.name, b.phone, b.address, b.wilaya?.fr, b.commune?.fr))
            assertEquals(a.fullNote(), b.fullNote()); assertEquals(a.quote, b.quote); assertEquals(a.signature(), b.signature()); assertTrue(!b.canResume); stop(b)
        }
        // Envoi coupé : il repart seul si rien n'a changé, sinon il redevient une commande gardée.
        main { Drafts.put(was.copy(mode = "pickup", wilaya = null, commune = null, request = "r", orders = listOf("o9"), part = .62f)) }
        val probe = ready(NewOrderViewModel()); main { probe.keep(ctx, "d1") }; until("relue 2") { !probe.opening }
        var sign = ""; main { stop(probe); sign = probe.signature(); assertTrue("contenu différent : pas de reprise", !probe.canResume); Drafts.put(Drafts["d1"]!!.copy(sentAs = sign, part = .62f)) }
        val c = ready(NewOrderViewModel()); main { c.keep(ctx, "d1") }; until("relue 3") { !c.opening }
        main { assertTrue("reprise possible", c.canResume); c.images[0].qty = "9"; assertTrue("un changement arrête la reprise", !c.canResume); c.save(); assertEquals(null, Drafts["d1"]!!.part); assertEquals("9", Drafts["d1"]!!.images[0].qty); stop(c) }
        // Une image effacée du téléphone : elle seule est redemandée.
        Drafts.settle(3000); files[0].delete()
        val d = ready(NewOrderViewModel()); main { d.keep(ctx, "d1") }; until("relue 4") { !d.opening }
        main { assertEquals(listOf(true, false, false), d.images.map { it.missing }); assertTrue(!d.stepValid(0)); assertEquals(0, d.step); assertEquals("9", d.images[0].qty) }
        main { d.images.drop(1).forEach { p -> Drafts.keepThumb("d1", p.id, BitmapFactory.decodeByteArray(p.bytes, 0, p.bytes.size)) }; val l = asset("logo"); Drafts.keepThumb("d1", "img1", BitmapFactory.decodeByteArray(l, 0, l.size)) }; Drafts.settle(3000)
        rule.setContent { LiquidTheme { NewOrderView(d, true, null, {}, {}) } }
        rule.onNodeWithText("لم تعد في هاتفك").assertExists(); rule.onNodeWithText("اختر الصورة").assertIsEnabled(); shot("19e_missing", 2000)
        main { d.replace(ctx, d.images[0], given("logo")) }
        until("image rechoisie") { !d.lost && !d.importing }
        main { assertEquals("9", d.images[0].qty); assertEquals("13.5", d.images[0].width); assertEquals(setOf(0, 3), d.images[0].wishes) }
        rule.waitForIdle(); rule.onNodeWithText("أرسل للمصمم").assertIsEnabled(); shot("19f_again", 1500)
        // Toutes les images retirées : plus rien à garder.
        main { d.images.toList().forEach(d::remove) }; until("effacée") { Drafts["d1"] == null }
        main { Drafts.open(ctx, uid, again = true) }; assertEquals(0, Drafts.list.size)
    }

    /** Android ferme l'application pendant la préparation : la même page revient avec les mêmes fichiers. */
    @Test fun closedWhilePreparing() {
        val ctx = inst.targetContext; val uid = "essai-${System.nanoTime()}"
        val app = ctx.applicationContext as android.app.Application
        val uri = given("logo"); val shared = java.io.File(ctx.cacheDir, "labels/logo.webp")
        main { Drafts.open(ctx, uid) }
        val host = com.mydtf.client.ui.MainViewModel(app); var store = androidx.lifecycle.ViewModelStore()
        val tester = androidx.compose.ui.test.junit4.StateRestorationTester(rule)
        tester.setContent {
            val owner = remember { object : androidx.lifecycle.ViewModelStoreOwner { override val viewModelStore = store } }
            CompositionLocalProvider(androidx.lifecycle.viewmodel.compose.LocalViewModelStoreOwner provides owner) { LiquidTheme { NewOrderRoute(host, "uvdtf", null, "design", null, {}, {}) } }
        }
        fun model() = androidx.lifecycle.ViewModelProvider(store, androidx.lifecycle.ViewModelProvider.NewInstanceFactory())[NewOrderViewModel::class.java]
        val a = model(); main { ready(a); a.addReadyFiles(ctx, listOf(uri)) }
        until("fichier lu") { a.images.size == 1 && !a.importing }
        main { a.images[0].updateWidth("21"); a.images[0].qty = "7"; store.clear() }
        assertEquals("fichier sans accès durable : copié", "file", Uri.parse(Drafts.list.single().images.single().uri).scheme)
        shared.delete(); store = androidx.lifecycle.ViewModelStore(); main { Drafts.open(ctx, uid, again = true) }
        tester.emulateSavedInstanceStateRestore(); rule.waitForIdle()
        val b = model(); assertTrue(b !== a); until("commande revenue") { !b.opening && b.images.size == 1 }
        main { ready(b); assertEquals("21", b.images[0].width); assertEquals("7", b.images[0].qty); assertTrue(!b.images[0].missing); assertEquals(1, Drafts.list.size) }
        shot("19g_back", 2000); main { Drafts.remove(Drafts.list.single().id) }
    }

    /** Gros fichier : l'envoi coupé continue après les morceaux arrivés. */
    @Test fun uploadContinues() {
        val part = com.mydtf.client.data.ReadyFiles.PART; val data = ByteArray(part * 3 + 1234) { (it * 31 + it / 977).toByte() }
        val f = java.io.File(inst.targetContext.cacheDir, "gros.pdf").apply { writeBytes(data) }; val track = java.io.File(inst.targetContext.cacheDir, "u_img1.json").apply { delete() }
        val got = java.util.TreeMap<Int, ByteArray>(); val asked = mutableListOf<Int>(); var creates = 0; var cut = true
        fun o(vararg p: Pair<String, String>) = kotlinx.serialization.json.JsonObject(p.associate { it.first to kotlinx.serialization.json.JsonPrimitive(it.second) })
        com.mydtf.client.data.ReadyFiles.fake = { path, body ->
            when {
                path == "/upload/create" -> { creates++; o("key" to "u/o/k", "uploadId" to "id$creates") }
                path.startsWith("/upload/part") -> { val n = path.substringAfter("part=").toInt(); if (cut && n == 3) throw java.io.IOException("coupure"); asked += n; got[n] = body!!.copyOf(); o("partNumber" to "$n", "etag" to "e$n") }
                else -> o("key" to "u/o/k", "size" to "${got.values.sumOf { it.size }}")
            }
        }
        try {
            val send = { kotlinx.coroutines.runBlocking { com.mydtf.client.data.ReadyFiles.upload(inst.targetContext.contentResolver, Uri.fromFile(f), "gros.pdf", "application/pdf", data.size.toLong(), "o", { "t" }, track) { } } }
            assertTrue(runCatching { send() }.isFailure); assertEquals(listOf(1, 2), asked); cut = false
            assertEquals("u/o/k", send()); assertEquals("rien n'est renvoyé", listOf(1, 2, 3, 4), asked); assertEquals(1, creates)
            assertTrue(got.values.fold(ByteArray(0)) { x, y -> x + y }.contentEquals(data))
            assertEquals("u/o/k", send()); assertEquals(4, asked.size)
        } finally { com.mydtf.client.data.ReadyFiles.fake = null; f.delete(); track.delete() }
        val vm = NewOrderViewModel(); fun up(size: Long, big: Boolean) = com.mydtf.client.data.ImageUpload("a", ByteArray(0), "x", 1.0, 1.0, 1, if (big) Uri.EMPTY else null, size)
        assertEquals("petit fichier en cours : pas encore compté", .25, vm.arrived(listOf(up(100, false), up(300, false)), .9), .0001)
        assertEquals(2.0 / 3, vm.arrived(listOf(up(part * 3L, true)), .9), .0001); assertEquals(1.0, vm.arrived(listOf(up(100, false), up(300, true)), 1.0), .0001)
    }

    @Test fun homeKept() {
        var k by mutableStateOf<KeptUi?>(kept()); var went = ""
        page(0) { HomeView(services.map { it.ui(settings, null) }, 0, {}, LiveUi("o214", 214, "تُطبع", .65f), "C", true, emptyList(), {}, {}, {}, { went += "r" }, { went += "p" }, {}, moving = false, kept = k, onResume = { went += "k" }, onDrop = { k = null }) }
        shot("07_kept", 1800); rule.onNodeWithText("أكمل").performClick(); rule.waitForIdle(); assertEquals("k", went)
        rule.onNodeWithText("صور للتصميم").performClick(); shot("07b_kept_ask", 1500); assertEquals("k", went)
        rule.onNodeWithText("ابدأ طلبية جديدة").performClick(); rule.waitForIdle(); assertEquals("kp", went)
        rule.runOnIdle { k = kept(.62f) }; shot("07c_kept_paused", 1200)
        rule.onNodeWithContentDescription("احذف الطلبية المحفوظة").performClick(); shot("07d_kept_drop", 1500)
        rule.onNodeWithText("احتفظ بها").performClick(); Thread.sleep(900); rule.waitForIdle(); assertTrue(k != null)
        rule.onNodeWithContentDescription("احذف الطلبية المحفوظة").performClick(); Thread.sleep(900); rule.waitForIdle(); rule.onNodeWithText("احذفها").performClick(); rule.waitForIdle(); assertEquals(null, k)
        rule.onNodeWithText("ملف جاهز").performClick(); rule.waitForIdle(); assertEquals("kpr", went)
    }

    @Test fun homeKeptSmall() {
        var h by mutableIntStateOf(640)
        rule.setContent { LiquidTheme { Box(Modifier.requiredSize(360.dp, h.dp)) { HomeView(services.map { it.ui(settings, null) }, 0, {}, null, "C", false, emptyList(), {}, {}, {}, {}, {}, {}, moving = false, kept = kept(.62f)) } } }
        shot("08_small_640", 1800); rule.runOnIdle { h = 740 }; shot("08b_small_740", 1200); rule.runOnIdle { h = 800 }; shot("08c_small_800", 1200)
    }

    @Test fun ordersKept() {
        var open = ""
        page(1) { OrdersView(cards, false, false, false, {}, { open = it }, 7260.0, listOf(kept(), kept(.62f).copy(id = "k2", ready = true, count = 1, look = Look.Uv, service = "UV DTF", price = 0.0)), { open = it }) }
        shot("22_orders_kept", 1500); rule.onNodeWithText("محفوظة، أكملها").performClick(); rule.waitForIdle(); assertEquals("k1", open)
        rule.onNodeWithText("جاهزة").performClick(); rule.waitForIdle(); rule.onNodeWithText("محفوظة، أكملها").assertDoesNotExist()
    }

    @Test fun frenchKept() {
        com.mydtf.core.Lang.french = true
        try { page(0) { HomeView(services.map { it.ui(settings, null) }, 0, {}, null, "C", false, emptyList(), {}, {}, {}, {}, {}, {}, moving = false, kept = kept()) }; shot("73_fr_kept", 1500); rule.onNodeWithText("Reprendre").assertExists() } finally { com.mydtf.core.Lang.french = false }
    }

    @Test fun pass() { rule.setContent { LiquidTheme { PassView("1234567890", "MD 209", "UV DTF، 1.10 م", 5060.0, Look.Uv, false) {} } }; shot("33_pass", 1500) }

    @Test fun scan() {
        var lock by mutableStateOf<androidx.compose.ui.geometry.Rect?>(null); var typed = false
        rule.setContent { LiquidTheme { ScanView(if (lock == null) "وجّه الهاتف إلى الكود" else "وجدتها، لحظة", null, lock, false, {}, { typed = true }, {}) { Box(Modifier.fillMaxSize()) { BoxScene("MD 209", "1234567890") } } } }
        shot("36_scan"); rule.runOnIdle { lock = androidx.compose.ui.geometry.Rect(540f, 1000f, 830f, 1400f) }; shot("37_scan_lock")
        rule.onNodeWithText("اكتب الرقم بدل المسح").performClick(); rule.waitForIdle(); assertTrue(typed)
    }

    @Test fun typeNumber() {
        var t by mutableStateOf(""); var ok = 0
        rule.waitForIdle()
        rule.setContent { LiquidTheme { TypeSheet(t, { t = it }, false, null, { ok++ }, {}) } }
        rule.onNodeWithContentDescription("رقم العلبة").performTextReplacement("١٢٣٤٥"); shot("38_type"); rule.waitUntil(8000) { runCatching { rule.onNodeWithText("بقي 5 أرقام").fetchSemanticsNode() }.isSuccess }; assertEquals("12345", t); rule.onNodeWithText("بقي 5 أرقام").assertIsNotEnabled()
        rule.onNodeWithContentDescription("رقم العلبة").performTextReplacement("12345678901"); rule.waitForIdle(); assertEquals("1234567890", t)
        rule.onNodeWithText("اعرض العلبة").performClick(); rule.waitForIdle(); assertEquals(1, ok)
        assertEquals("1234567890", boxCode("https://x/?c=١٢٣٤٥٦٧٨٩٠")); assertEquals(null, boxCode("12345"))
    }

    private fun box(code: Long, due: Double, status: String = "ready_pickup", credit: Boolean = false, many: List<com.mydtf.client.data.BoxOrder> = emptyList()) =
        com.mydtf.client.data.BoxInfo(code, status, "pickup", 1.1, 1, due, 0.0, due, credit, status == "ready_pickup", many.size, many)

    @Test fun boxPay() {
        var claimed: Boolean? = null; var stage by mutableIntStateOf(0)
        rule.setContent { LiquidTheme { if (stage == 0) FoundView(box(209, 5060.0, credit = true), "1234567890", null, null, false, null, 0, { claimed = it }, null, {}, {}, {}) else DoneView("MD 209", "1234567890", com.mydtf.client.data.BoxClaim("declared", 5060.0, 209), {}, {}) } }
        shot("39_box", 1500)
        val knob = rule.onNodeWithContentDescription("وضعت المبلغ وأخذت الطلبية")
        knob.performTouchInput { swipeLeft(centerX, centerX - 200f, durationMillis = 300) }; rule.waitForIdle(); assertEquals("un demi-geste ne suffit pas", null, claimed)
        knob.performTouchInput { swipeLeft(centerX, centerX - 1200f, durationMillis = 500) }; rule.waitForIdle(); assertEquals(false, claimed)
        rule.onNodeWithText("لم أدفع الآن، سجّلها ديناً").performClick(); shot("39b_debt"); rule.onNodeWithText("سجّلها ديناً").performClick(); rule.waitForIdle(); assertEquals(true, claimed)
        rule.runOnIdle { stage = 1 }; shot("39c_opening", 500); shot("39d_open", 2500)
    }

    @Test fun boxStates() {
        var i by mutableStateOf(box(209, 9660.0, many = listOf(com.mydtf.client.data.BoxOrder(209, 5060.0), com.mydtf.client.data.BoxOrder(211, 3200.0), com.mydtf.client.data.BoxOrder(212, 1400.0))))
        rule.setContent { LiquidTheme { FoundView(i, "1234567890", .65f, null, false, null, 0, {}, {}, {}, {}, {}) } }
        shot("39e_bag", 1500); rule.runOnIdle { i = box(214, 2200.0, "printing") }; shot("39f_late", 1800); rule.runOnIdle { i = box(209, 0.0) }; shot("39g_paid"); rule.runOnIdle { i = box(209, 0.0, "delivered") }; shot("39h_taken")
        rule.onNodeWithText("أخذتها من قبل").assertExists()
    }

    @Test fun cancel() {
        var sent = ""; var status by mutableStateOf("new")
        rule.setContent { LiquidTheme { androidx.compose.runtime.key(status) { CutSheet(214, status, if (status == "printing") PrintLive(65.0, 1.3, 2.0) else null, 1600.0, {}) { if (status == "new") throw IllegalStateException("Could not find the function public.dtf_client_cancel_new"); sent = it } } } }
        shot("30b_cut_new", 1200)
        rule.onNodeWithContentDescription("ألغِ الطلبية").performTouchInput { swipeLeft(centerX, centerX - 1200f, durationMillis = 500) }; rule.waitForIdle()
        rule.onNodeWithText("الإلغاء الفوري غير مفعّل بعد. راسل الورشة لإلغائها.").assertExists()
        rule.runOnIdle { status = "printing" }; shot("30c_cut_print", 1200)
        rule.onNodeWithText("الألوان غير صحيحة").performClick()
        rule.onNodeWithContentDescription("ألغِ الطلبية").performTouchInput { swipeLeft(centerX, centerX - 250f, durationMillis = 300) }; rule.waitForIdle(); assertEquals("", sent)
        rule.onNodeWithContentDescription("ألغِ الطلبية").performTouchInput { swipeLeft(centerX, centerX - 1200f, durationMillis = 500) }; shot("30d_cut_done", 1500)
        assertEquals("الألوان غير صحيحة", sent)
    }

    /** La vraie caméra (celle de l'émulateur) s'ouvre, donne des images et se referme sans erreur. */
    @Test fun cameraOpens() {
        // La caméra simulée fait tomber l'émulateur Android 9 lui-même.
        org.junit.Assume.assumeTrue(android.os.Build.VERSION.SDK_INT >= 31)
        inst.uiAutomation.grantRuntimePermission(inst.targetContext.packageName, android.Manifest.permission.CAMERA)
        val frames = java.util.concurrent.atomic.AtomicInteger(); var failed = false; var on by mutableStateOf(true)
        rule.setContent { LiquidTheme { ScanView("وجّه الهاتف إلى الكود", null, null, false, {}, {}, {}) { if (on) QrCamera(false, { failed = true }, { frames.incrementAndGet() }) { _, _ -> } } } }
        val end = System.currentTimeMillis() + 25000
        while (frames.get() < 5 && !failed && System.currentTimeMillis() < end) Thread.sleep(250)
        shot("36b_camera"); assertTrue("caméra : ${frames.get()} images, échec $failed", !failed && frames.get() >= 5)
        rule.runOnIdle { on = false }; rule.waitForIdle(); Thread.sleep(800)
    }

    @Test fun reader() {
        val m = com.google.zxing.qrcode.QRCodeWriter().encode("1234567890", com.google.zxing.BarcodeFormat.QR_CODE, 300, 300)
        val w = 1280; val h = 720; val y = ByteArray(w * h) { i -> val a = i % w - 700; val b = i / w - 200; if (a in 0..299 && b in 0..299 && m.get(a, b)) 16 else -20 }
        var got = ""; var at: androidx.compose.ui.geometry.Rect? = null
        QrReader { t, p, iw, ih -> got = t; at = codeBox(p, iw, ih, 1080f, 2400f) }.read(y, w, w, h, 90)
        assertEquals("1234567890", got); assertTrue("cadre $at", at != null && at!!.width in 150f..1200f)
    }

    @Test fun rewards() {
        var n by mutableIntStateOf(12)
        page(2) { RewardsView(RewardsUi(true, 30, n, "10", 2500.0, if (n == 30) listOf(CouponUi("c", "10", "DG-1", "available", false, "")) else emptyList(), emptyList()), null, false, {}, {}) }
        shot("40_ink", 3500); rule.runOnIdle { n = 24 }; shot("41_ink_24", 3500); rule.runOnIdle { n = 30 }; shot("42_ink_full", 3500)
    }

    @Test fun workshop() {
        var sent = ""
        page(3) { WorkshopView("مفتوحة الآن", true, listOf(BubbleUi(1, false, "مرحباً، كيف نساعدك؟", "10:02"), BubbleUi(2, true, "أين وصلت طلبيتي؟", "10:03"), BubbleUi(3, false, "MD 214 تُطبع الآن، وتجهز 16:30.", "10:04", cards[0])), cards, null, {}, { sent = it }, {}, {}, {}, true, {}) }
        shot("50_chat"); rule.onNodeWithText("كم سعر المتر؟").performClick(); rule.waitForIdle(); assertEquals("كم سعر المتر؟", sent)
    }

    @Test fun profile() {
        rule.setContent { LiquidTheme { ProfileView(Profile("p", fullName = "Charua Dejsi", phone = "0560000000", wilaya = "Béjaïa", commune = "Béjaïa", clientCode = "00023"), ClientTrustInfo(delivered = 4), settings, {}, {}, {}, {}, {}, {}) } }
        shot("60_profile")
    }
}
