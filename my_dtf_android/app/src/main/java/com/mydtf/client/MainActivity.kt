package com.mydtf.client

import com.mydtf.core.tr

import android.os.Bundle
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import kotlinx.coroutines.launch
import androidx.lifecycle.lifecycleScope
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Dashboard
import androidx.compose.material.icons.rounded.ReceiptLong
import androidx.compose.material.icons.rounded.Print
import androidx.compose.material.icons.rounded.ShoppingBag
import androidx.compose.material.icons.rounded.Chat
import androidx.compose.material.icons.rounded.Person
import androidx.navigation.compose.currentBackStackEntryAsState
import com.mydtf.client.ui.components.TitaniumTab
import com.mydtf.client.ui.components.TitaniumBar
import com.mydtf.client.ui.components.TitaniumPrefs
import com.mydtf.client.ui.components.motionEnabled
import com.mydtf.client.ui.theme.AdminAppearance
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.toArgb
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.navArgument
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.mydtf.client.data.Supa
import com.mydtf.client.ui.MainViewModel
import com.mydtf.client.ui.auth.AuthScreen
import com.mydtf.client.ui.home.HomeScreen
import com.mydtf.client.ui.more.ArchiveScreen
import com.mydtf.client.ui.more.ChatScreen
import com.mydtf.client.ui.more.CompleteProfileScreen
import com.mydtf.client.ui.more.NotificationsScreen
import com.mydtf.client.ui.more.ProfileScreen
import com.mydtf.client.ui.order.NewOrderScreen
import com.mydtf.client.ui.order.OrderDetailScreen
import com.mydtf.client.ui.theme.Lux
import com.mydtf.client.ui.theme.MyDtfTheme
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.status.SessionStatus

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        com.mydtf.client.ui.AppLanguage.load(this)
        installSplashScreen()
        super.onCreate(savedInstanceState)
        TitaniumPrefs.load(this)
        val saved=getSharedPreferences("nexus_appearance",MODE_PRIVATE).getString("theme",AdminAppearance.GOLD.name)
        Lux.selectAdminAppearance(AdminAppearance.entries.firstOrNull{it.name==saved}?:AdminAppearance.GOLD)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Lux.Night.toArgb()),
            navigationBarStyle = SystemBarStyle.dark(Lux.Night.toArgb()),
        )
        lifecycleScope.launch { com.mydtf.client.data.Repo.loadShipping() }
        setContent { val light=Lux.isAdminLight;LaunchedEffect(light){val style=if(light)SystemBarStyle.light(Lux.Night.toArgb(),Lux.Night.toArgb()) else SystemBarStyle.dark(Lux.Night.toArgb());enableEdgeToEdge(style,style)};MyDtfTheme { com.mydtf.client.update.UpdateHost { Root() } } }
    }
}

private var introShown = false

@Composable
private fun Root() {
    var intro by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(!introShown) }
    if (intro) { com.mydtf.client.ui.components.Intro { introShown = true; intro = false }; return }
    if (!com.mydtf.client.ui.AppLanguage.chosen(androidx.compose.ui.platform.LocalContext.current)) { com.mydtf.client.ui.LanguageGate(); return }
    val status by Supa.client.auth.sessionStatus.collectAsState()
    // Keep the login UI alive until its existing profile check and optional motion finish.
    // A restored session never runs this animation; authorization still follows SessionStatus.
    var submitting by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
    when {
        submitting || status is SessionStatus.NotAuthenticated -> AuthScreen(
            if (com.mydtf.client.ui.StaffFlag.blocked) com.mydtf.client.data.Repo.STAFF_ONLY else null,
            onSubmitting = { submitting = it },
        )
        status is SessionStatus.Authenticated -> ClientNav()
        else -> Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(color = Lux.Gold)
        }
    }
}

@Composable
private fun ClientNav() {
    val main: MainViewModel = viewModel()
    val lifecycle = androidx.lifecycle.compose.LocalLifecycleOwner.current.lifecycle
    androidx.compose.runtime.DisposableEffect(lifecycle, main) {
        val observer = androidx.lifecycle.LifecycleEventObserver { _, event ->
            when (event) {
                androidx.lifecycle.Lifecycle.Event.ON_START -> main.start()
                androidx.lifecycle.Lifecycle.Event.ON_STOP -> main.pauseReads()
                else -> Unit
            }
        }
        lifecycle.addObserver(observer)
        if (lifecycle.currentState.isAtLeast(androidx.lifecycle.Lifecycle.State.STARTED)) main.start()
        onDispose { lifecycle.removeObserver(observer); main.pauseReads() }
    }
    com.mydtf.client.push.PersonalPushEffect(main.profile?.id,main.profile?.role)
    var pwChanged by androidx.compose.runtime.saveable.rememberSaveable { androidx.compose.runtime.mutableStateOf(false) }
    // Mot de passe d'abord (compte créé par la ورشة ou depuis un e-mail), puis la fiche si elle est incomplète.
    if (main.profile?.mustChangePassword == true && !pwChanged) { com.mydtf.client.ui.auth.SetPasswordScreen { pwChanged = true }; return }
    if (main.needsProfile) { CompleteProfileScreen(main); return }
    val nav = rememberNavController()
    val entry by nav.currentBackStackEntryAsState()
    val route=entry?.destination?.route?.substringBefore('?')
    val tabs=listOf(TitaniumTab("home",tr("الرئيسية"),Icons.Rounded.Dashboard),TitaniumTab("shop",tr("المتجر"),Icons.Rounded.ShoppingBag),TitaniumTab("archive",tr("طلباتي"),Icons.Rounded.ReceiptLong),TitaniumTab("chat",tr("الدردشة"),Icons.Rounded.Chat,main.unreadChat),TitaniumTab("profile",tr("حسابي"),Icons.Rounded.Person))
    val motion=motionEnabled()
    Column(Modifier.fillMaxSize().background(Lux.nightBrush)){
    Box(Modifier.weight(1f).fillMaxWidth()) {
    NavHost(
        nav, startDestination = "home",
        modifier = Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background),
        enterTransition = { if(motion) slideInHorizontally { -it / 8 } + fadeIn() else androidx.compose.animation.EnterTransition.None },
        exitTransition = { if(motion) fadeOut() else androidx.compose.animation.ExitTransition.None },
        popEnterTransition = { if(motion) fadeIn() else androidx.compose.animation.EnterTransition.None },
        popExitTransition = { if(motion) slideOutHorizontally { -it / 8 } + fadeOut() else androidx.compose.animation.ExitTransition.None },
    ) {
        composable("home") {
            HomeScreen(
                main,
                onNewOrder = { nav.navigate("new") },
                onOrder = { nav.navigate("order/$it") },
                onNotifications = { nav.navigate("notifs") },
                onProfile = { nav.navigate("profile") },
                onChat = { nav.navigate("chat") },
                onArchive = { nav.navigate("archive") },
                onBox = { nav.navigate("box") },
                onShop = { nav.navigate("shop") },
                onRewards = { nav.navigate("rewards") },
            )
        }
        composable("rewards") { com.mydtf.client.ui.rewards.RewardsScreen(false, { nav.popBackStack() }, { nav.navigate("new") }) }
        composable("shop") { com.mydtf.client.ui.shop.ShopScreen({nav.popBackStack()},{nav.navigate("order/$it")},{nav.navigate("new")}) }
        composable("box") { com.mydtf.client.ui.order.BoxScreen(onBack = { nav.popBackStack() }, onDone = { main.refreshOrders() }) }
        composable("new?from={from}", arguments = listOf(navArgument("from") { type = NavType.StringType; nullable = true; defaultValue = null })) { entry ->
            NewOrderScreen(main, onClose = { nav.popBackStack() }, onCreated = { id ->
                main.refreshOrders()
                nav.navigate("order/$id") { popUpTo("home") }
            }, fromOrder = entry.arguments?.getString("from"))
        }
        composable("order/{id}") { entry ->
            OrderDetailScreen(entry.arguments?.getString("id")!!, main, onBack = { nav.popBackStack() },
                onReorder = { nav.navigate("new?from=$it") }, onChat = { nav.navigate("chat?order=$it") })
        }
        composable("chat?order={order}", arguments = listOf(navArgument("order") { type = NavType.StringType; nullable = true; defaultValue = null })) { entry ->
            ChatScreen(main, onBack = { nav.popBackStack() }, presetOrder = entry.arguments?.getString("order"))
        }
        composable("archive") {
            ArchiveScreen(main, onBack = { nav.popBackStack() }, onOrder = { nav.navigate("order/$it") })
        }
        composable("notifs") {
            NotificationsScreen(main, onBack = { nav.popBackStack() }, onOrder = { nav.navigate("order/$it") })
        }
        composable("profile") {
            ProfileScreen(main, onBack = { nav.popBackStack() }, onSignedOut = {})
        }
    }
    if(route in listOf("home","shop","archive","profile")) {
        com.mydtf.client.ui.components.SupportWhatsApp(Modifier.align(Alignment.BottomEnd))
    }
    }
    if(tabs.any{it.id==route})TitaniumBar(tabs,route.orEmpty(),onSelect={dest->
        nav.navigate(dest){popUpTo("home"){saveState=true};launchSingleTop=true;restoreState=true}
    })
    }
}
