package com.mydtf.client.liquid

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.mydtf.client.data.Repo
import com.mydtf.client.data.Supa
import com.mydtf.client.ui.AppLanguage
import com.mydtf.client.ui.LanguageGate
import com.mydtf.client.ui.MainViewModel
import com.mydtf.client.ui.StaffFlag
import com.mydtf.client.ui.auth.AuthScreen
import com.mydtf.client.ui.auth.SetPasswordScreen
import com.mydtf.client.ui.components.Intro
import com.mydtf.client.ui.components.TitaniumPrefs
import com.mydtf.client.ui.more.CompleteProfileScreen
import com.mydtf.client.ui.order.Drafts
import com.mydtf.client.ui.theme.AdminAppearance
import com.mydtf.client.ui.theme.Lux
import com.mydtf.client.ui.theme.MyDtfTheme
import com.mydtf.core.tr
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.status.SessionStatus
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

private const val PRODUCTS_SITE = "https://pro.debiebgraphicpro.com/"

/** Application des clients, dessin « film et verre liquide ». */
class LiquidActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        AppLanguage.load(this)
        installSplashScreen()
        super.onCreate(savedInstanceState)
        TitaniumPrefs.load(this)
        Lux.selectAdminAppearance(AdminAppearance.GOLD)
        Lux.liquid = true
        val clear = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT)
        enableEdgeToEdge(clear, clear)
        if (android.os.Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false
        lifecycleScope.launch { Repo.loadShipping() }
        setContent { LiquidTheme { com.mydtf.client.update.UpdateHost { Root() } } }
    }
}

private fun Typography.with(f: androidx.compose.ui.text.font.FontFamily): Typography {
    fun TextStyle.f() = copy(fontFamily = f)
    return copy(
        displayLarge.f(), displayMedium.f(), displaySmall.f(), headlineLarge.f(), headlineMedium.f(), headlineSmall.f(), titleLarge.f(), titleMedium.f(), titleSmall.f(),
        bodyLarge.f(), bodyMedium.f(), bodySmall.f(), labelLarge.f(), labelMedium.f(), labelSmall.f(),
    )
}

@Composable
internal fun LiquidTheme(content: @Composable () -> Unit) = MyDtfTheme {
    val d = LocalDensity.current
    MaterialTheme(MaterialTheme.colorScheme, MaterialTheme.shapes, MaterialTheme.typography.with(Alexandria)) {
        CompositionLocalProvider(LocalDensity provides Density(d.density, d.fontScale.coerceAtMost(1.15f)), content = content)
    }
}

private var introShown = false

@Composable
private fun Root() {
    var intro by remember { mutableStateOf(!introShown) }
    if (intro) { Intro { introShown = true; intro = false }; return }
    if (!AppLanguage.chosen(LocalContext.current)) { LanguageGate(); return }
    val status by Supa.client.auth.sessionStatus.collectAsState()
    var submitting by remember { mutableStateOf(false) }
    when {
        submitting || status is SessionStatus.NotAuthenticated -> AuthScreen(if (StaffFlag.blocked) Repo.STAFF_ONLY else null, onSubmitting = { submitting = it })
        status is SessionStatus.Authenticated -> Client()
        else -> Box(Modifier.fillMaxSize().background(C.Bg), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = C.Live) }
    }
}

private fun JsonObject.text(k: String) = (this[k] as? JsonPrimitive)?.contentOrNull.orEmpty()

@Composable
private fun Client() {
    val main: MainViewModel = viewModel()
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    DisposableEffect(lifecycle, main) {
        val watch = LifecycleEventObserver { _, e -> if (e == Lifecycle.Event.ON_START) main.start() else if (e == Lifecycle.Event.ON_STOP) main.pauseReads() }
        lifecycle.addObserver(watch)
        if (lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) main.start()
        onDispose { lifecycle.removeObserver(watch); main.pauseReads() }
    }
    if (!com.mydtf.client.BuildConfig.TRIAL) com.mydtf.client.push.PersonalPushEffect(main.profile?.id, main.profile?.role)
    var pwChanged by rememberSaveable { mutableStateOf(false) }
    if (main.profile?.mustChangePassword == true && !pwChanged) { SetPasswordScreen { pwChanged = true }; return }
    if (main.needsProfile) { CompleteProfileScreen(main); return }

    // Avancement réel des commandes en impression.
    val live = remember { mutableStateMapOf<String, Float>() }
    val printing = main.orders.filter { it.status == "printing" }.map { it.id }.take(3)
    LaunchedEffect(printing, main.foreground) {
        live.keys.filter { it !in printing }.forEach { live.remove(it) }
        while (main.foreground && printing.isNotEmpty()) {
            printing.forEach { id -> try { val l = Repo.orderInsights(id).live(); if (l != null) live[id] = (l.percent / 100).toFloat() else live.remove(id) } catch (e: CancellationException) { throw e } catch (_: Exception) { } }
            delay(12000)
        }
    }
    var missing by remember(main.profile?.id) { mutableStateOf<List<JsonObject>>(emptyList()) }
    LaunchedEffect(main.profile?.id, main.refreshing, main.foreground, main.orders.size, main.orders.count { it.status == "new" }) {
        if (main.profile?.id != null && !main.refreshing && main.foreground) try {
            val before = Drafts.list.filter { it.orders.isNotEmpty() && !it.group && it.request != null }
            missing = Repo.myMissingFileOrders()
            // Terminée ou annulée ailleurs : la copie gardée ici n'a plus d'objet.
            val open = missing.map { it.text("id") }.toSet()
            before.filter { d -> d == Drafts[d.id] && d.orders.none { it in open } && d.orders.all { id -> main.orders.any { it.id == id } } }.forEach { Drafts.remove(it.id) }
        } catch (e: CancellationException) { throw e } catch (_: Exception) { }
    }

    val nav = rememberNavController()
    val entry by nav.currentBackStackEntryAsState()
    val route = entry?.destination?.route?.substringBefore('?')
    var service by rememberSaveable { mutableStateOf<String?>(null) }
    // Commandes préparées et pas encore envoyées, gardées sur ce téléphone pour ce compte.
    val owner = main.profile?.id ?: Repo.uid.orEmpty()
    remember(owner) { Drafts.open(context, owner); owner }
    val started by remember { derivedStateOf { Drafts.list.flatMap { it.orders }.toSet() } }
    val sent = main.orders.filter { it.id !in started }
    var bell by remember { mutableStateOf(false) }
    val tabs = listOf(TabUi("home", tr("اطبع"), I.Print), TabUi("orders", tr("طلبياتي"), I.Orders), TabUi("rewards", tr("المكافآت"), I.Ink), TabUi("chat", tr("الورشة"), I.Chat, main.unreadChat > 0))
    fun order(id: String) = nav.navigate("order/$id") { launchSingleTop = true }
    fun resume(id: String) = nav.navigate("new?draft=$id") { launchSingleTop = true }
    val back = rememberBackdrop()
    Box(Modifier.fillMaxSize().background(C.Bg)) {
        Box(Modifier.fillMaxSize().backdropSource(back)) {
            NavHost(
                nav, "home", Modifier.fillMaxSize(),
                enterTransition = { fadeIn(tween(260)) }, exitTransition = { fadeOut(tween(200)) }, popEnterTransition = { fadeIn(tween(260)) }, popExitTransition = { fadeOut(tween(200)) },
            ) {
                composable("home") {
                    val services = main.services.filter { it.active }.map { it.ui(main.settings, main.profile?.specialPrice) }
                    val at = services.indexOfFirst { it.id == service }.coerceAtLeast(0)
                    val now = sent.firstOrNull { it.status == "printing" } ?: sent.firstOrNull { it.status == "ready_pickup" } ?: sent.firstOrNull { it.status !in setOf("delivered", "rejected", "cancelled") }
                    val kept = Drafts.list.firstOrNull()
                    HomeView(
                        services, at, { service = services.getOrNull(it)?.id }, now?.let { o -> val s = stateOf(o.status, o.needsConfirmation); LiveUi(o.id, o.code, s.short, live[o.id] ?: s.progress) },
                        main.profile?.fullName?.trim()?.take(1)?.uppercase().orEmpty(), main.unread > 0,
                        buildList {
                            missing.filter { it.text("id") !in started }.forEach { m -> add(NoticeUi(tr("MD {0}: ملف ناقص، لن تبدأ الطباعة.", m.text("code")), tr("أكمله"), true) { order(m.text("id")) }) }
                            if (main.offline) add(NoticeUi(tr("بدون إنترنت"), tr("أعد المحاولة"), false) { main.refresh() })
                            else if (main.error != null) add(NoticeUi(main.error.orEmpty(), tr("أعد المحاولة"), true) { main.refresh() })
                            if (main.settings?.isOpen == false) add(NoticeUi(main.settings?.openNote?.takeIf { it.isNotBlank() } ?: tr("الورشة مغلقة، نبدأ طلبيتك عند الفتح."), null, false) { nav.navigate("chat") })
                        }.take(if (kept != null) 1 else 2),
                        { nav.navigate("profile") }, ::order, { bell = true }, { nav.navigate("new?kind=ready") { launchSingleTop = true } }, { nav.navigate("new?kind=design") { launchSingleTop = true } },
                        { runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(PRODUCTS_SITE))) } },
                        kept = kept?.ui(), onResume = ::resume,
                        onDrop = { id -> Drafts[id]?.let { d -> Drafts.cancelStarted(d.orders, d.groupId, "حذفها الزبون قبل اكتمال الإرسال") }; Drafts.remove(id) },
                    )
                }
                composable("orders") {
                    OrdersView(sent.map { it.ui(main.serviceName(it.serviceId), live[it.id]) }, main.loading, main.offline, main.refreshing, main::refresh, ::order,
                        owed = sent.filter { it.status != "rejected" && (it.status != "cancelled" || it.cancelFee > 0) }.sumOf { it.remaining },
                        kept = Drafts.list.toList().map { androidx.compose.runtime.key(it.id) { it.ui() } }, onResume = ::resume)
                }
                composable("rewards") { RewardsRoute() }
                composable("chat?order={order}", listOf(navArgument("order") { type = NavType.StringType; nullable = true; defaultValue = null })) { e ->
                    val preset = e.arguments?.getString("order")
                    WorkshopRoute(main, preset, preset == null, live, { nav.popBackStack() }, ::order)
                }
                composable("new?from={from}&kind={kind}&draft={draft}", listOf("from", "kind", "draft").map { navArgument(it) { type = NavType.StringType; nullable = true; defaultValue = null } }) { e ->
                    NewOrderRoute(main, service, e.arguments?.getString("from"), e.arguments?.getString("kind"), e.arguments?.getString("draft"), { nav.popBackStack() }) { id -> main.refreshOrders(); nav.navigate("order/$id") { popUpTo("home") } }
                }
                composable("order/{id}") { e ->
                    TrackRoute(e.arguments?.getString("id")!!, main, { nav.popBackStack() }, { nav.navigate("new?from=$it") }, { nav.navigate("chat?order=$it") }, { nav.navigate("box") })
                }
                composable("box") {
                    BoxRoute(main, live, { nav.popBackStack() }, { nav.popBackStack("home", false) }, { id -> nav.navigate("order/$id") { popUpTo("home") } }, { id -> nav.navigate(if (id != null) "chat?order=$id" else "chat") { popUpTo("home") } })
                }
                composable("profile") { ProfileRoute(main, { nav.popBackStack() }, { nav.navigate("box") }) }
            }
        }
        val typing = WindowInsets.ime.getBottom(LocalDensity.current) > 0
        val preset = entry?.arguments?.getString("order")
        val index = tabs.indexOfFirst { it.route == route }
        CompositionLocalProvider(LocalBackdrop provides back) {
            AnimatedVisibility(
                index >= 0 && preset == null && !typing, Modifier.align(Alignment.BottomCenter),
                enter = slideInVertically(spring(dampingRatio = .75f, stiffness = 300f)) { it * 2 } + fadeIn(), exit = slideOutVertically { it * 2 } + fadeOut(),
            ) {
                var last by remember { mutableStateOf(0) }
                if (index >= 0) last = index
                Row(Modifier.navigationBarsPadding().padding(horizontal = 16.dp).padding(bottom = 14.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                LiquidBar(tabs, last, { i ->
                    if (tabs[i].route != route) nav.navigate(tabs[i].route) { popUpTo("home") { saveState = true }; launchSingleTop = true; restoreState = true }
                }, Modifier.weight(1f))
                ScanButton(main.orders.any { it.status == "ready_pickup" && it.deliveryMode == "pickup" }, { nav.navigate("box") { launchSingleTop = true } })
                }
            }
        }
    }
    if (bell) BellSheet(main.notifications, main::markRead, main::markAllRead, ::order) { bell = false }
}
