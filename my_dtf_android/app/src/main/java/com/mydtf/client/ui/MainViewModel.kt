package com.mydtf.client.ui

import android.app.Application
import android.os.SystemClock
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.mydtf.client.data.AppNotification
import com.mydtf.client.data.ChatMessage
import com.mydtf.client.data.ClientRefresh
import com.mydtf.client.data.MyPrices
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
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import java.io.File

private const val CATALOG_MAX_AGE_MS = 120_000L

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
    private fun cacheFile(owner: String) = File(getApplication<Application>().filesDir, "orders_$owner.json")

    private var liveJob: Job? = null
    private var pollJob: Job? = null
    private var refreshJob: Job? = null
    private val loadMutex = Mutex()
    private var catalogReadAt: Long? = null

    fun start() {
        if (pollJob?.isActive == true) return
        pollJob = viewModelScope.launch {
            if (profile == null) { loading = true; loadCache() }
            try { load() } finally { loading = false }
            while (isActive) {
                delay(if (offline) 5000L else 45000L)
                load(ClientRefresh.POLL, silent = true)
            }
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
        catalogReadAt = null
        MyPrices.map = emptyMap()
    }

    private suspend fun listenLive() {
        while (kotlin.coroutines.coroutineContext.isActive) {
            try {
                Repo.stopLive()
                Repo.liveChanges().collect { load(it, silent = true) }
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

    private suspend fun load(scope: ClientRefresh = ClientRefresh.ALL, silent: Boolean = false) = loadMutex.withLock {
        val owner = Repo.uid ?: return@withLock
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
                if (Repo.uid != owner) return@withLock
                profile = p
                needsProfile = profile == null
            }
            val full = scope == ClientRefresh.ALL
            val poll = scope == ClientRefresh.POLL
            var failure: Exception? = null
            suspend fun read(block: suspend () -> Unit) {
                if (Repo.uid != owner) return
                try { block() }
                catch (e: CancellationException) { throw e }
                catch (e: Exception) { if (failure == null) failure = e }
            }
            val catalogExpired = catalogReadAt?.let { SystemClock.elapsedRealtime() - it >= CATALOG_MAX_AGE_MS } ?: true
            if (full || scope == ClientRefresh.SETTINGS || (poll && catalogExpired)) read {
                val latestSettings = retryRead { Repo.settings() }
                val latestServices = retryRead { Repo.services() }
                if (Repo.uid != owner) return@read
                settings = latestSettings
                services = latestServices
                catalogReadAt = SystemClock.elapsedRealtime()
            }
            if (full || poll || scope == ClientRefresh.SETTINGS) read {
                val prices = Repo.myServicePrices()
                if (Repo.uid != owner) return@read
                MyPrices.map = prices
            }
            if (full || poll || scope == ClientRefresh.ORDERS) read {
                val latest = retryRead { Repo.myOrders() }
                if (Repo.uid != owner) return@read
                val changed = orders != latest
                if (changed) {
                    orders = latest
                    saveCache(owner, latest)
                }
                if (scope == ClientRefresh.ORDERS || changed) liveTick++
            }
            if (full || poll || scope == ClientRefresh.NOTIFICATIONS) read {
                val latest = retryRead { Repo.notifications() }
                if (Repo.uid != owner) return@read
                notifications = latest
            }
            if (full || poll || scope == ClientRefresh.CHAT) read {
                val latest = retryRead { Repo.messages() }
                if (Repo.uid != owner) return@read
                messages = latest
            }
            if (Repo.uid != owner) return@withLock
            failure?.let { throw it }
            // A single healthy endpoint doesn't resolve a previous partial failure.
            if (full || poll) offline = false
            error = null
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) {
            if (Repo.uid != owner) return@withLock
            offline = true
            if (!silent && orders.isEmpty()) error = friendlyError(e)
        }
    }

    // ---------- cache hors ligne des commandes ----------
    private suspend fun loadCache() {
        val owner = Repo.uid ?: return
        val cached = withContext(Dispatchers.IO) {
            runCatching {
                val f = cacheFile(owner)
                if (f.exists()) json.decodeFromString(ListSerializer(Order.serializer()), f.readText()) else null
            }.getOrNull()
        }
        if (Repo.uid == owner && orders.isEmpty() && cached != null) orders = cached
    }

    private suspend fun saveCache(owner: String, latest: List<Order>) = withContext(Dispatchers.IO) {
        runCatching { cacheFile(owner).writeText(json.encodeToString(ListSerializer(Order.serializer()), latest)) }
    }

    // ---------- profil ----------
    suspend fun completeProfile(p: NewProfileInput) {
        Repo.createProfile(p)
        profile = Repo.myProfile()
        needsProfile = profile == null
        load(silent = true)
    }

    fun reloadProfile() = viewModelScope.launch { runCatching { profile = Repo.myProfile() } }
    fun reloadSettings() = viewModelScope.launch { load(ClientRefresh.SETTINGS, silent = true) }

    // ---------- chat ----------
    suspend fun send(body: String, orderId: String?) {
        Repo.sendMessage(body, orderId)
        load(ClientRefresh.CHAT, silent = true)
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
