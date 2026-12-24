package com.mydtf.client.ui

import com.mydtf.core.tr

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
import com.mydtf.client.data.ClientDisplayReads
import com.mydtf.client.data.clientSection
import com.mydtf.client.data.ClientSyncCheckpoint
import kotlinx.serialization.json.JsonObject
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

private const val CATALOG_MAX_AGE_MS = 300_000L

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
    private var manualScope:ClientRefresh?=null
    private val loadMutex = Mutex()
    private var catalogReadAt: Long? = null

    var foreground by mutableStateOf(false); private set
    private var pauseJob:Job?=null
    private var eventFlushJob:Job?=null
    private val pendingEvents=linkedSetOf<ClientRefresh>()
    private var snapshotOwner:String?=null
    private var initialized=false
    private var connected=false
    private var gap=true
    private var gapVersion=0L
    private var syncCursor:JsonObject?=null
    private fun markGap(){gap=true;gapVersion++}
    private val dirty=linkedSetOf<ClientRefresh>()
    private val flushMutex=Mutex()
    private var lastPricing=0L
    private fun clearSnapshot(){
        profile=null;needsProfile=false;orders=emptyList();notifications=emptyList();messages=emptyList()
        settings=null;services=emptyList();error=null;offline=false;catalogReadAt=null
        MyPrices.map=emptyMap();initialized=false;connected=false;markGap();syncCursor=null;dirty.clear();pendingEvents.clear();lastPricing=0L
        com.mydtf.client.data.ClientDisplayReads.session(null)
    }
    private fun queue(scope:ClientRefresh){
        if(scope==ClientRefresh.ALL)dirty.clear()
        if(ClientRefresh.ALL !in dirty)dirty.add(scope)
    }
    private fun accept(event:ClientRefresh){
        when(event){
            ClientRefresh.CATALOG -> ClientDisplayReads.invalidate("catalog")
            ClientRefresh.COLORS -> ClientDisplayReads.invalidate("colors")
            ClientRefresh.QUOTES -> ClientDisplayReads.invalidate("quotes")
            ClientRefresh.DETAILS -> ClientDisplayReads.invalidate("details")
            ClientRefresh.ORDERS -> {com.mydtf.client.data.ClientSharedReads.invalidateRewards();queue(event)}
            ClientRefresh.NOTIFICATIONS -> {com.mydtf.client.data.ClientSharedReads.invalidateRewards();queue(event)}
            ClientRefresh.PRICES -> {com.mydtf.client.data.ClientSharedReads.invalidateProfile();queue(event)}
            ClientRefresh.SETTINGS -> {ClientDisplayReads.invalidate("catalog");queue(event)}
            ClientRefresh.ALL -> {ClientDisplayReads.invalidateAll();com.mydtf.client.data.ClientSharedReads.invalidateProfile();com.mydtf.client.data.ClientSharedReads.invalidateRewards();queue(event)}
            else -> queue(event)
        }
    }
    private fun scheduleEventFlush(){
        if(!foreground||!initialized||eventFlushJob?.isActive==true)return
        eventFlushJob=viewModelScope.launch{
            val job=kotlinx.coroutines.currentCoroutineContext()[Job]
            try{delay(600L);if(foreground&&Repo.uid==snapshotOwner)flush()}
            finally{if(eventFlushJob===job){eventFlushJob=null;if(pendingEvents.isNotEmpty())scheduleEventFlush()}}
        }
    }
    private suspend fun flush()=flushMutex.withLock {
        if(!foreground||Repo.uid!=snapshotOwner)return@withLock
        val events=pendingEvents.toSet();pendingEvents.clear()
        if(ClientRefresh.ALL in events)accept(ClientRefresh.ALL) else events.forEach(::accept)
        var checkpoint:ClientSyncCheckpoint?=null
        val version=gapVersion
        val reconcile=gap&&connected
        if(reconcile){
            checkpoint=try{Repo.syncCheckpoint(syncCursor)}catch(e:CancellationException){throw e}catch(_:Exception){null}
            if(checkpoint==null||checkpoint.reset||syncCursor==null)accept(ClientRefresh.ALL)
            else checkpoint.sections.mapNotNull(::clientSection).forEach(::accept)
        }
        while(foreground&&dirty.isNotEmpty()){
            val next=dirty.first();dirty.remove(next)
            val ok=try{load(next,silent=initialized)}catch(e:CancellationException){queue(next);throw e}
            if(!ok){queue(next);break}
            if(next==ClientRefresh.ALL)initialized=true
        }
        if(foreground&&connected&&dirty.isEmpty()&&version==gapVersion){
            if(reconcile&&checkpoint!=null){syncCursor=checkpoint.cursor;gap=false;ClientDisplayReads.connected(true,preserve=true)}
            offline=false
        }
    }
    /** Signal « متصل الآن » toutes les 60 s au premier plan (heure + plateforme seulement). */
    private var presenceJob: kotlinx.coroutines.Job? = null
    fun start() {
        val owner=Repo.uid?:return
        if(snapshotOwner!=owner){
            liveJob?.cancel();liveJob=null;pollJob?.cancel();pollJob=null;refreshJob?.cancel();refreshJob=null;eventFlushJob?.cancel();eventFlushJob=null
            clearSnapshot();snapshotOwner=owner;com.mydtf.client.data.ClientDisplayReads.session(owner)
        }
        foreground=true;com.mydtf.client.data.ClientDisplayReads.visible(true);pauseJob?.cancel();pauseJob=null
        if(presenceJob?.isActive!=true)presenceJob=viewModelScope.launch { while(isActive&&foreground){ if(!staffBlocked&&Repo.uid!=null)Repo.heartbeat(); delay(60_000L) } }
        if(pollJob?.isActive==true)return
        if(liveJob?.isActive!=true)liveJob=viewModelScope.launch { listenLive() }
        pollJob=viewModelScope.launch {
            if(!initialized){
                loading=true;loadCache()
                // Prefer joining before the first snapshot, to avoid a redundant initial catch-up.
                if(!connected)kotlinx.coroutines.withTimeoutOrNull(4000L){while(!connected)delay(100L)}
                if(connected){val version=gapVersion;val cp=try{Repo.syncCheckpoint(null)}catch(e:CancellationException){throw e}catch(_:Exception){null};if(connected&&version==gapVersion&&cp!=null){syncCursor=cp.cursor;gap=false;ClientDisplayReads.connected(true,preserve=true)}}
                try{load()}finally{loading=false}
                initialized=!offline
                if(!initialized)queue(ClientRefresh.ALL)
                lastPricing=SystemClock.elapsedRealtime()
            }
            flush()
            while(isActive&&foreground){
                delay(if(!connected)60_000L else 15_000L)
                if(!foreground||Repo.uid!=snapshotOwner)break
                if(!connected){
                    load(ClientRefresh.POLL,silent=true)
                    lastPricing=SystemClock.elapsedRealtime()
                }else{
                    flush()
                    // Static display data has a five-minute maximum age, even with healthy Realtime.
                    if(SystemClock.elapsedRealtime()-lastPricing>=CATALOG_MAX_AGE_MS){
                        if(load(ClientRefresh.SETTINGS,silent=true)){lastPricing=SystemClock.elapsedRealtime();ClientDisplayReads.invalidate("colors")}
                    }
                }
            }
        }
    }
    fun pauseReads() {
        foreground=false;com.mydtf.client.data.ClientDisplayReads.visible(false)
        presenceJob?.cancel();presenceJob=null
        pollJob?.cancel();pollJob=null
        eventFlushJob?.cancel();eventFlushJob=null
        if(refreshJob?.isActive==true)manualScope?.let{queue(it)}
        refreshJob?.cancel();refreshJob=null;refreshing=false
        if(!initialized)queue(ClientRefresh.ALL)
        pauseJob?.cancel()
        // Keep the subscription briefly, not the reads. Events become dirty flags.
        pauseJob=viewModelScope.launch {
            delay(60_000L)
            if(!foreground){liveJob?.cancel();liveJob=null;connected=false;markGap();ClientDisplayReads.connected(false,preserve=true);Repo.stopLive()}
        }
    }
    fun stop() {
        pauseReads();pauseJob?.cancel();pauseJob=null
        liveJob?.cancel();liveJob=null
        viewModelScope.launch { Repo.stopLive() }
        com.mydtf.client.data.ClientSharedReads.clear()
        clearSnapshot();snapshotOwner=null
    }
    private suspend fun listenLive() {
        while(kotlin.coroutines.coroutineContext.isActive){
            try{
                Repo.stopLive()
                Repo.liveChanges().collect { event ->
                    when(event){
                        ClientRefresh.CONNECTED -> if(!connected){connected=true;markGap()}
                        ClientRefresh.DISCONNECTED -> {connected=false;markGap();ClientDisplayReads.connected(false,preserve=true)}
                        else -> pendingEvents.add(event)
                    }
                    scheduleEventFlush()
                }
            }catch(e:CancellationException){throw e}
            catch(_:Exception){connected=false;markGap();ClientDisplayReads.connected(false,preserve=true)}
            delay(5000L)
        }
    }

    fun refresh()=manualRefresh(ClientRefresh.ALL)
    fun refreshOrders(){if(initialized&&foreground){pendingEvents.add(ClientRefresh.ORDERS);scheduleEventFlush()}else manualRefresh(ClientRefresh.ORDERS)}
    private fun manualRefresh(scope:ClientRefresh) {
        if (refreshJob?.isActive == true) return
        refreshJob = viewModelScope.launch {
            refreshing = true;manualScope=scope
            try {if(scope==ClientRefresh.ALL)ClientDisplayReads.invalidateAll();val ok=load(scope);if(!ok)queue(scope);if(scope==ClientRefresh.ALL)initialized=ok } finally { refreshing = false;manualScope=null }
        }
    }

    private suspend fun load(scope: ClientRefresh = ClientRefresh.ALL, silent: Boolean = false):Boolean = loadMutex.withLock {
        val owner = Repo.uid ?: return@withLock false
        try {
            if(com.mydtf.client.data.ClientSharedReads.enabled&&!com.mydtf.client.data.ClientSharedReads.awaitSession())return@withLock false
            if (profile == null) {
                val p = Repo.ensureProfile() // Can create a profile; do not retry as a read.
                if (p != null && p.role != "client") {
                    // session restaurée d'un compte équipe : interdit dans l'app client
                    staffBlocked = true
                    StaffFlag.blocked = true
                    runCatching { Repo.signOut() }
                    return@withLock false
                }
                if (Repo.uid != owner) return@withLock false
                profile = p
                needsProfile = profileIncomplete(profile)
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
            if (full || scope == ClientRefresh.SETTINGS || scope == ClientRefresh.PRICES || (poll && catalogExpired)) read {
                val prices = Repo.myServicePricesStrict()
                val latestProfile=if(scope==ClientRefresh.PRICES||poll||full||scope==ClientRefresh.SETTINGS)Repo.myProfile() else null
                if (Repo.uid != owner) return@read
                if(latestProfile!=null)profile=latestProfile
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
                if (changed) {ClientDisplayReads.invalidate("details");liveTick++}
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
            if (Repo.uid != owner) return@withLock false
            failure?.let { throw it }
            // A single healthy endpoint doesn't resolve a previous partial failure.
            if (full || poll) offline = false
            error = null
            true
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) {
            if (Repo.uid != owner) return@withLock false
            offline = true
            if (!silent && orders.isEmpty()) error = friendlyError(e)
            false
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
        if (profile != null) Repo.updateProfile(p.fullName, p.phone, p.wilaya, p.commune, p.address) else Repo.createProfile(p)
        profile = Repo.myProfile()
        needsProfile = profileIncomplete(profile)
        load(silent = true)
    }

    fun reloadProfile() = viewModelScope.launch { com.mydtf.client.data.ClientSharedReads.invalidateProfile();runCatching { profile = Repo.myProfile() } }
    fun reloadSettings() = viewModelScope.launch { load(ClientRefresh.SETTINGS, silent = true) }

    // ---------- chat ----------
    suspend fun send(body: String, orderId: String?) {
        if(orderId!=null&&orders.none{it.id==orderId})throw IllegalArgumentException(tr("الطلبية غير متاحة في حسابك — حدّث القائمة أو أرسل الرسالة دون طلبية"))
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

/** Fiche client complète : nom + prénom, mobile 05/06/07, wilaya et commune (comptes créés depuis un e-mail : incomplets). */
fun normPhone(v: String?): String {
    var d = v.orEmpty().filter { it.isDigit() }
    if (d.startsWith("00213")) d = d.drop(5) else if (d.startsWith("213")) d = d.drop(3)
    if (d.length == 9) d = "0$d"
    return d
}
fun phoneOk(v: String?) = Regex("^0[5-7]\\d{8}$").matches(normPhone(v))
fun profileIncomplete(p: Profile?): Boolean {
    if (p == null) return true
    if (p.role != "client") return false
    val parts = p.fullName.trim().split(Regex("\\s+")).filter { it.isNotBlank() }
    return parts.size < 2 || !phoneOk(p.phone) || p.wilaya.isNullOrBlank() || p.commune.isNullOrBlank()
}
