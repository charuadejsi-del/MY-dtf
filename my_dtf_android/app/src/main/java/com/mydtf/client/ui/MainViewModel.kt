package com.mydtf.client.ui

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.mydtf.client.data.AppNotification
import com.mydtf.client.data.ChatMessage
import com.mydtf.client.data.NewProfileInput
import com.mydtf.client.data.Order
import com.mydtf.client.data.Profile
import com.mydtf.client.data.Repo
import com.mydtf.client.data.Settings
import com.mydtf.client.data.friendlyError
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import com.mydtf.client.data.retryRead
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import java.io.File

/** État partagé de la session client : profil, commandes (avec cache hors ligne), chat, notifications. */
class MainViewModel(app: Application) : AndroidViewModel(app) {
    var profile by mutableStateOf<Profile?>(null); private set
    var needsProfile by mutableStateOf(false); private set
    var staffBlocked by mutableStateOf(false)
    var settings by mutableStateOf<Settings?>(null); private set
    var services by mutableStateOf<List<com.mydtf.client.data.Service>>(emptyList()); private set
    fun serviceName(id: String?): String = services.firstOrNull { it.id == (id ?: "dtf") }?.name ?: "DTF" 
    var orders by mutableStateOf<List<Order>>(emptyList()); private set
    var notifications by mutableStateOf<List<AppNotification>>(emptyList()); private set
    var messages by mutableStateOf<List<ChatMessage>>(emptyList()); private set
    var loading by mutableStateOf(true); private set
    var refreshing by mutableStateOf(false); private set
    var offline by mutableStateOf(false); private set
    var error by mutableStateOf<String?>(null)
    var liveTick by mutableStateOf(0); private set

    val unread: Int get() = notifications.count { !it.read }
    val unreadChat: Int get() = messages.count { it.fromStaff && !it.readByClient }

    private val json = Json { ignoreUnknownKeys = true }
    private fun cacheFile() = File(getApplication<Application>().filesDir, "orders_${Repo.uid ?: "x"}.json")

    private var liveJob: Job? = null
    private var pollJob: Job? = null
    private var refreshJob: Job? = null
    private val loadMutex = Mutex()

    fun start() {
        if (pollJob?.isActive == true) return
        pollJob = viewModelScope.launch {
            if (profile == null) { loading = true; loadCache() }
            try { load() } finally { loading = false }
            while (isActive) { delay(if (offline) 5000L else 45000L); load(silent = true) }
        }
        liveJob = viewModelScope.launch { listenLive() }
    }

    fun pauseReads() {
        liveJob?.cancel(); liveJob = null
        pollJob?.cancel(); pollJob = null
        refreshJob?.cancel(); refreshJob = null
        refreshing = false
    }

    fun stop() {
        pauseReads()
        viewModelScope.launch { Repo.stopLive() }
        profile = null; needsProfile = false; orders = emptyList(); notifications = emptyList(); messages = emptyList()
        settings = null; services = emptyList(); error = null; offline = false
    }

    @OptIn(FlowPreview::class)
    private suspend fun listenLive() {
        while (kotlin.coroutines.coroutineContext.isActive) {
            try {
                Repo.stopLive()
                Repo.liveChanges().debounce(400).collect { load(silent = true); liveTick++ }
            } catch (e: CancellationException) { throw e }
            catch (_: Exception) { /* polling continues during reconnect */ }
            delay(5000L)
        }
    }

    fun refresh() {
        if (refreshJob?.isActive == true) return
        refreshJob = viewModelScope.launch {
            refreshing = true
            try { load() } finally { refreshing = false }
        }
    }

    private suspend fun load(silent: Boolean = false) = loadMutex.withLock {
        try {
            if (profile == null) {
                val p = Repo.ensureProfile() // Can create a profile; do not retry as a read.
                if (p != null && p.role != "client") {
                    // session restaurée d'un compte équipe : interdit dans l'app client
                    staffBlocked = true
                    StaffFlag.blocked = true
                    runCatching { Repo.signOut() }
                    return@withLock
                }
                profile = p
                needsProfile = profile == null
            }
            settings = retryRead { Repo.settings() }
            services = retryRead { Repo.services() }
            com.mydtf.client.data.MyPrices.map = Repo.myServicePrices()
            orders = retryRead { Repo.myOrders() }
            notifications = retryRead { Repo.notifications() }
            messages = retryRead { Repo.messages() }
            offline = false
            error = null
            saveCache()
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) {
            offline = true
            if (!silent && orders.isEmpty()) error = friendlyError(e)
        }
    }

    // ---------- cache hors ligne des commandes ----------
    private suspend fun loadCache() = withContext(Dispatchers.IO) {
        runCatching {
            val f = cacheFile()
            if (f.exists() && orders.isEmpty()) orders = json.decodeFromString(ListSerializer(Order.serializer()), f.readText())
        }
    }

    private suspend fun saveCache() = withContext(Dispatchers.IO) {
        runCatching { cacheFile().writeText(json.encodeToString(ListSerializer(Order.serializer()), orders)) }
    }

    // ---------- profil ----------
    suspend fun completeProfile(p: NewProfileInput) {
        Repo.createProfile(p)
        profile = Repo.myProfile()
        needsProfile = profile == null
        load(silent = true)
    }

    fun reloadProfile() = viewModelScope.launch { runCatching { profile = Repo.myProfile() } }
    fun reloadSettings() = viewModelScope.launch { runCatching { settings = Repo.settings() } }

    // ---------- chat ----------
    suspend fun send(body: String, orderId: String?) {
        Repo.sendMessage(body, orderId)
        messages = Repo.messages()
    }

    fun markChatRead() {
        if (unreadChat == 0) return
        messages = messages.map { it.copy(readByClient = true) }
        viewModelScope.launch { runCatching { Repo.markChatRead() } }
    }

    // ---------- notifications ----------
    fun markRead(n: AppNotification) {
        if (n.read) return
        notifications = notifications.map { if (it.id == n.id) it.copy(read = true) else it }
        viewModelScope.launch { runCatching { Repo.markRead(n.id) } }
    }

    fun markAllRead() {
        notifications = notifications.map { it.copy(read = true) }
        viewModelScope.launch { runCatching { Repo.markAllRead() } }
    }

    fun signOut(done: () -> Unit) {
        viewModelScope.launch {
            com.mydtf.client.push.PersonalPush.stop(getApplication())
            stop()
            runCatching { Repo.signOut() }
            done()
        }
    }
}

/** Mémorise qu'un compte équipe a été refusé, pour l'afficher sur l'écran de connexion. */
object StaffFlag { var blocked = false }
