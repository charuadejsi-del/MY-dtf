package com.mydtf.pro

import android.app.Application
import android.os.SystemClock
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.mydtf.client.data.friendlyError
import com.mydtf.client.data.retryRead
import com.mydtf.client.data.isTransientReadError
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.withTimeout
import java.time.Instant
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.doubleOrNull

const val ADMIN_ONLY = "هذا التطبيق خاص بالمدير — الفريق يستعمل تطبيق debieb Graphic Pro"

private const val SETTINGS_MAX_AGE_MS = 5 * 60_000L
private const val STAFF_MAX_AGE_MS = 5 * 60_000L
private const val SUPPLIES_MAX_AGE_MS = 2 * 60_000L

enum class Stage { Loading, Login, Mfa, PinSetup, PinConfirm, ClockIn, App, Bye }

/** État de la session « équipe » : connexion, pointage, données de travail en direct. */
class ProViewModel(app: Application) : AndroidViewModel(app) {
    var stage by mutableStateOf(Stage.Loading); private set
    var me by mutableStateOf<StaffMe?>(null); private set
    var staff by mutableStateOf<List<StaffLite>>(emptyList()); private set
    var staffLoading by mutableStateOf(false); private set
    var staffError by mutableStateOf<String?>(null); private set
    var since by mutableStateOf<String?>(null); private set
    var error by mutableStateOf<String?>(null)
    var pinError by mutableStateOf<String?>(null)
    var pinShake by mutableStateOf(0); private set
    var busy by mutableStateOf(false); private set
    var byeMinutes by mutableStateOf<Int?>(null); private set
    internal var mfaFactors by mutableStateOf<List<AdminMfaFactor>>(emptyList()); private set
    private var mfaProfile:StaffMe?=null

    var work by mutableStateOf<List<WorkOrder>>(emptyList()); private set
    var board by mutableStateOf<List<Machine>>(emptyList()); private set
    var orders by mutableStateOf<List<MgrOrder>>(emptyList()); private set
    var convs by mutableStateOf<List<Conversation>>(emptyList()); private set
    var shop by mutableStateOf(ShopState()); private set
    var supplies by mutableStateOf<List<Supply>>(emptyList()); private set
    var tick by mutableStateOf(0); private set
    internal var ordersTick by mutableStateOf(0); private set
    internal var chatTick by mutableStateOf(0); private set

    internal var pxBoard by mutableStateOf(PxBoard()); private set
    internal var pxNow by mutableStateOf(Instant.now()); private set
    internal var foreground by mutableStateOf(false); private set
    internal var authReady by mutableStateOf(false); private set
    // Keep display cadence across route changes and brief backgrounding.
    private val pxPollMutex=kotlinx.coroutines.sync.Mutex()
    private var pxPollOwner:Pair<String,String>?=null
    private var pxLastAttempt:Long?=null
    internal suspend fun pollPrintExp(fast:Long=10_000L,force:Boolean=false):Long=pxPollMutex.withLock {
        val owner=Pro.uid?:return@withLock fast
        if(!foreground||!authReady||owner!=me?.id||role !in setOf("admin","manager","printer"))return@withLock fast
        val session=owner to role
        if(pxPollOwner!=session){pxPollOwner=session;pxLastAttempt=null}
        val now=SystemClock.elapsedRealtime()
        val wait=com.mydtf.core.displayPollWait(now,pxLastAttempt,pxBoard.pace(fast=fast))
        if(!force&&wait>0)return@withLock wait
        if(force)AdminSharedReads.invalidateMachineReads()
        pxLastAttempt=now
        try {
            val next=loadPxBoard()
            if(Pro.uid==owner&&me?.id==owner&&role==session.second)pxBoard=next
        } catch(e:CancellationException){throw e}
        catch(_:Exception){if(Pro.uid==owner&&role==session.second)pxBoard=pxBoard.copy(error=true)}
        com.mydtf.core.displayPollWait(SystemClock.elapsedRealtime(),pxLastAttempt,pxBoard.pace(fast=fast)).coerceAtLeast(250L)
    }
    internal fun tickPrintExp() { pxNow = Instant.now() }
    internal fun pxCard(m: Machine): PxCard? = if (role in setOf("admin","manager","printer")) pxBoard.card(m, pxNow) else null

    private var firstPin = ""
    private var liveJob: Job? = null
    private var backgroundJob: Job? = null
    private var lastMachineRefreshAt=0L
    private var lastRetryAt=0L
    private var loadMonitorAt:Long?=null
    private var loadMonitorOwner:String?=null
    private val monitorMutex=kotlinx.coroutines.sync.Mutex()
    internal var cachedLoadMonitor by mutableStateOf<kotlinx.serialization.json.JsonObject?>(null);private set
    internal suspend fun readLoadMonitor(force:Boolean=false):kotlinx.serialization.json.JsonObject {
        val owner=Pro.uid?:error("Session unavailable")
        check(owner==me?.id&&role=="admin"&&foreground&&authReady&&Pro.awaitSession()){"Session unavailable"}
        return monitorMutex.withLock {
            val saved=cachedLoadMonitor
            if(!force&&owner==loadMonitorOwner&&saved!=null&&loadMonitorAt?.let{SystemClock.elapsedRealtime()-it<com.mydtf.core.adminMonitorInterval(saved["api_pm"]?.jsonPrimitive?.doubleOrNull)}==true)return@withLock saved
            val data=Pro.rpcJson("dtf_load_monitor") as kotlinx.serialization.json.JsonObject
            check(owner==Pro.uid&&owner==me?.id){"Session changed"}
            cachedLoadMonitor=data;loadMonitorOwner=owner;loadMonitorAt=SystemClock.elapsedRealtime();data
        }
    }
    private fun clearLoadMonitor(){cachedLoadMonitor=null;loadMonitorOwner=null;loadMonitorAt=null}
    private var activeRefreshScope:ProRefresh?=null
    private var refreshJob: Job? = null
    private val pendingRefreshes = linkedSetOf<ProRefresh>()
    private var bootJob: Job? = null
    private var settingsReadAt: Long? = null
    private var suppliesReadAt: Long? = null
    private var staffReadAt: Long? = null

    val role get() = me?.role ?: ""
    val isMgr get() = role == "admin" || role == "manager"
    private val adminDashboard get() = com.mydtf.client.BuildConfig.ADMIN && role == "admin"
    fun name(id: String?) = staff.firstOrNull { it.id == id }?.fullName?.substringBefore(' ') ?: "—"

    // A failed directory request is not an empty directory. Keep the last good list,
    // report errors, and reload when the assignment sheet opens or data refreshes.
    suspend fun reloadStaff(force: Boolean = true) {
        val owner = Pro.uid ?: return
        if (staffLoading) return
        if (!force && adminDashboard && !expired(staffReadAt, STAFF_MAX_AGE_MS)) return
        staffLoading = true
        staffError = null
        try {
            if(force&&adminDashboard)AdminSharedReads.invalidateRoster()
            val latest = retryRead { Pro.staff() }
            if (Pro.uid == owner && me?.id == owner) {
                staff = latest
                staffReadAt = SystemClock.elapsedRealtime()
            }
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) {
            if (Pro.uid == owner && me?.id == owner) staffError = friendlyError(e)
        } finally { staffLoading = false }
    }

    fun boot(knownProfile: StaffMe? = null) {
        if (bootJob?.isActive == true) return
        bootJob = viewModelScope.launch {
            try {
                val p = knownProfile ?: withTimeout(15000L) {
                    Pro.awaitAuthInitialization()
                    if (Pro.uid == null) null else if(com.mydtf.client.BuildConfig.ADMIN)AdminSharedReads.profile() else Pro.me()
                }
                if (p == null && Pro.uid == null) { stage = Stage.Login; return@launch }
                if (p == null || p.role == "client" || !p.active) { Pro.signOut(); error = Pro.NOT_STAFF; stage = Stage.Login; return@launch }
                if (com.mydtf.client.BuildConfig.ADMIN && p.role !in setOf("admin","manager","counter")) { Pro.signOut(); error = ADMIN_ONLY; stage = Stage.Login; return@launch }
                if(com.mydtf.client.BuildConfig.FLAVOR=="discipline" && p.role !in setOf("admin","manager")) { Pro.signOut(); error="خاص بالمدير والمسيّر"; stage=Stage.Login; return@launch }
                if(p.role=="admin"){
                    val mfa=withTimeout(15000L){Pro.adminMfaStatus(p.id)}
                    if(mfa.aal!="aal2"&&mfa.factors.isNotEmpty()){
                        mfaFactors=mfa.factors.filter{it.type=="totp"}
                        check(mfaFactors.isNotEmpty()){"طريقة مصادقة غير مدعومة"}
                        mfaProfile=p;error=null;stage=Stage.Mfa;return@launch
                    }
                }
                mfaProfile=null;mfaFactors=emptyList()
                if (me?.id != p.id || me?.role != p.role) {
                    adminCursor=null;adminCursorOwner=null;AdminSharedReads.clear();work=emptyList();board=emptyList();orders=emptyList();convs=emptyList();pxBoard=PxBoard();pxPollOwner=null;pxLastAttempt=null;clearLoadMonitor()
                    AdminSharedReads.verifiedProfile(p)
                    staffReadAt = null
                    settingsReadAt = null
                    suppliesReadAt = null
                    staff = emptyList()
                    shop = ShopState()
                    supplies = emptyList()
                }
                Svc.setSession(p.id,p.role)
                OperationalReads.setSession(p.id,p.role)
                me = p
                if(com.mydtf.client.BuildConfig.FLAVOR=="discipline"){enter();return@launch}
                // The directory is not an authorization gate. It has its own loading/error state.
                viewModelScope.launch { reloadStaff() }
                if (p.role == "admin") { enter(); return@launch }
                val st = withTimeout(15000L) { Pro.pinStatus() }
                if (st.clockedIn) { since = st.since; enter(); return@launch }
                stage = if (st.hasPin) Stage.ClockIn else Stage.PinSetup
            } catch (e: TimeoutCancellationException) {
                error = "تعذّر الاتصال بالخادم مؤقتًا — أعد المحاولة"; stage = Stage.Login
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) { error = friendlyError(e); stage = Stage.Login }
        }
    }

    fun login(email: String, password: String, motion: suspend (Boolean) -> Unit = {}) = viewModelScope.launch {
        if (busy || bootJob?.isActive == true) return@launch
        busy = true; error = null
        try {
            val p = withTimeout(15000L) { Pro.signIn(email.trim(), password) }
            if (com.mydtf.client.BuildConfig.ADMIN && p.role !in setOf("admin","manager","counter")) { Pro.signOut(); error = ADMIN_ONLY } else { motion(true); stage = Stage.Loading; boot(p) }
        } catch (e: TimeoutCancellationException) { error = "تعذّر الاتصال بالخادم مؤقتًا — أعد المحاولة" }
        catch (e: CancellationException) { throw e }
        catch (e: Exception) {
            error = if (e.message == Pro.NOT_STAFF) Pro.NOT_STAFF else friendlyError(e)
            if (com.mydtf.client.ui.components.isPasswordRejected(e)) motion(false)
        }
        finally { busy = false }
    }

    internal fun verifyMfa(factor:String,code:String)=viewModelScope.launch{
        if(busy||stage!=Stage.Mfa||bootJob?.isActive==true)return@launch
        val p=mfaProfile?:return@launch
        busy=true;error=null
        try{
            withTimeout(15000L){Pro.verifyAdminMfa(p.id,factor,code)}
            mfaProfile=null;mfaFactors=emptyList();stage=Stage.Loading;boot(p)
        }catch(e:TimeoutCancellationException){error="تعذّر الاتصال بالخادم مؤقتًا — أعد المحاولة"}
        catch(e:CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}
        finally{busy=false}
    }
    internal fun cancelMfa()=viewModelScope.launch{
        if(busy||stage!=Stage.Mfa)return@launch
        busy=true;error=null
        try{Pro.signOut().getOrThrow();mfaProfile=null;mfaFactors=emptyList();me=null;stage=Stage.Login}
        catch(e:CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}finally{busy=false}
    }
    private fun pinFail(msg: String) { pinError = msg; pinShake++ }

    fun onPin(pin: String) = viewModelScope.launch {
        pinError = null
        when (stage) {
            Stage.PinSetup -> { firstPin = pin; stage = Stage.PinConfirm }
            Stage.PinConfirm -> if (pin != firstPin) { stage = Stage.PinSetup; pinFail("الرمزان غير متطابقين، أعد المحاولة") } else {
                try { Pro.pinSet(pin); stage = Stage.ClockIn } catch (e: Exception) { pinFail(friendlyError(e)) }
            }
            Stage.ClockIn -> try { val a = Pro.clockIn(pin); since = a.clockIn; enter() } catch (e: Exception) { pinFail(friendlyError(e)) }
            else -> {}
        }
    }

    fun clockOut(pin: String, done: () -> Unit) = viewModelScope.launch {
        try { val a = Pro.clockOut(pin); TitaniumMonitorService.stop(getApplication()); com.mydtf.client.push.PersonalPush.stop(getApplication()); byeMinutes = a.minutes; stopForegroundReads(); Pro.stopLive(); stage = Stage.Bye; done() }
        catch (e: Exception) { pinFail(friendlyError(e)) }
    }

    fun logout() = viewModelScope.launch { TitaniumMonitorService.stop(getApplication()); com.mydtf.client.push.PersonalPush.stop(getApplication()); NexusPush.remove(getApplication()); NexusAlerts.stop(getApplication()); stopForegroundReads(); Pro.stopLive(); OperationalReads.setSession(null,null); Svc.setSession(null,null);clearLoadMonitor();adminCursor=null;adminCursorOwner=null; Pro.signOut(); pxBoard = PxBoard();pxPollOwner=null;pxLastAttempt=null; work = emptyList(); board = emptyList(); orders = emptyList(); convs = emptyList(); supplies = emptyList(); staff = emptyList(); staffError = null; shop = ShopState(); me = null; stage = Stage.Login }

    private fun enter() {
        stage = Stage.App
        if(com.mydtf.client.BuildConfig.FLAVOR=="discipline"){authReady=true;return}
        OperationalReads.setVisible(foreground)
        if (com.mydtf.client.BuildConfig.ADMIN && role == "admin") me?.id?.let { NexusAlerts.activate(getApplication(),it) }
        if (foreground) startForegroundReads()
    }

    // The Auth SDK may clear its in-memory session while Android is backgrounded.
    // Stop reads until the foreground session has actually been restored.
    fun onForegroundChanged(active: Boolean) {
        if (foreground == active) return
        foreground = active
        if(com.mydtf.client.BuildConfig.FLAVOR=="discipline"){if(active&&stage==Stage.App&&Pro.uid!=null&&Pro.uid!=me?.id){stage=Stage.Loading;boot()};return}
        if(!active){
            OperationalReads.setVisible(false)
            activeRefreshScope?.let{pendingRefreshes.add(it)};refreshJob?.cancel();refreshJob=null;activeRefreshScope=null
            backgroundJob?.cancel()
            backgroundJob=viewModelScope.launch{delay(if(adminDashboard)120_000L else 60_000L);if(!foreground){backgroundJob=null;stopForegroundReads();Pro.stopLive()}}
        }else if(stage==Stage.App){
            backgroundJob?.cancel();backgroundJob=null
            if(Pro.uid!=null&&Pro.uid!=me?.id){stopForegroundReads();OperationalReads.setSession(null,null);stage=Stage.Loading;boot();return}
            OperationalReads.setVisible(true)
            if(liveJob?.isActive==true&&authReady&&Pro.uid==me?.id&&Pro.usableSession()){
                if(!OperationalReads.healthy)refreshFromServer()
                pendingRefreshes.firstOrNull()?.let{requestRefresh(it)}
            }else startForegroundReads()
        }
    }

    private fun stopForegroundReads() {
        recoveryJob?.cancel();recoveryJob=null;lastRecoveryAt=null
        if(!adminDashboard){adminCursor=null;adminCursorOwner=null}
        backgroundJob?.cancel();backgroundJob=null
        OperationalReads.connected(false)
        authReady = false
        fullRefreshError = null
        machineRefreshError = null
        pendingRefreshes.clear()
        ordersRefreshError = null
        chatRefreshError = null
        settingsRefreshError = null
        suppliesRefreshError = null
        refreshJob?.cancel(); refreshJob = null
        liveJob?.cancel(); liveJob = null
        pxBoard = pxBoard.copy(error = true)
    }

    private fun startForegroundReads() {
        if (liveJob?.isActive == true || !foreground || stage != Stage.App) return
        liveJob = viewModelScope.launch {
            // Recover a session before ever calling an authenticated-only endpoint.
            var sessionFailures = 0
            while (isActive && foreground && stage == Stage.App) {
                val restored = try { Pro.awaitSession() }
                catch (e: CancellationException) { throw e }
                catch (_: Exception) { false }
                if (!restored) {
                    authReady = false
                    sessionFailures++
                    if (sessionFailures >= 3) fullRefreshError = "تعذّرت استعادة الجلسة — ستتم إعادة المحاولة تلقائيًا"
                    delay(3000L)
                    continue
                }
                if(Pro.uid!=me?.id){stage=Stage.Loading;authReady=false;boot();return@launch}
                authReady = true
                // Changes made while the app was in the background may predate the subscription.
                if (adminDashboard&&adminCursor==null) settingsReadAt = null
                if(!adminDashboard||adminCursorOwner!=me?.id||adminCursor==null)lastRefreshAt=0L
                break
            }
            if (!isActive || !authReady) return@launch
            launch {
                var failures=0
                while (isActive && stage == Stage.App) {
                    if (!authReady || Pro.uid == null || (!Pro.usableSession()||(adminDashboard&&!foreground))) { delay(3000L); continue }
                    try {
                        OperationalReads.connected(false)
                        Pro.stopLive()
                        Pro.live(adminDashboard).collect { if(OperationalReads.healthy)failures=0;if(it==ProRefresh.POLL&&adminDashboard)refreshFromServer() else if(it!=ProRefresh.OPERATIONAL)requestRefresh(it) }
                    } catch (e: CancellationException) { throw e }
                    catch (_: Exception) { OperationalReads.connected(false) /* polling remains available while reconnecting */ }
                    delay(if(adminDashboard)com.mydtf.core.adminReconnectDelay(failures++) else 5000L)
                }
            }
            while (isActive && stage == Stage.App) {
                delay(5000L)
                if(!foreground)continue
                if (Pro.uid == null || !Pro.usableSession()) {
                    OperationalReads.connected(false)
                    authReady = false
                    pxBoard = pxBoard.copy(error = true)
                }
                if (!authReady) {
                    val restored = try { Pro.awaitSession() }
                    catch (e: CancellationException) { throw e }
                    catch (_: Exception) { false }
                    if (restored) {
                        if(Pro.uid!=me?.id){stage=Stage.Loading;authReady=false;boot();return@launch}
                        authReady = true
                        if (adminDashboard&&adminCursor==null) settingsReadAt = null
                        refreshFromServer()
                        if(adminDashboard)pendingRefreshes.firstOrNull()?.let{requestRefresh(it)}
                    }
                    else fullRefreshError = "تعذّرت استعادة الجلسة — ستتم إعادة المحاولة تلقائيًا"
                } else if (refreshJob?.isActive != true) {
                    val interval = if (role == "printer") 30_000L else 60_000L
                    val now=System.currentTimeMillis()
                    if((fullRefreshError!=null&&(!adminDashboard||now-lastRefreshAt>=30_000L))||(!OperationalReads.healthy&&now-lastRefreshAt>=interval))refreshFromServer()
                    else if((machineRefreshError!=null&&!adminDashboard)||now-lastMachineRefreshAt>=(if(machineRefreshError!=null&&adminDashboard)30_000L else interval))requestRefresh(ProRefresh.MACHINES)
                    if(now-lastRetryAt>=30_000L){lastRetryAt=now;if(ordersRefreshError!=null)requestRefresh(ProRefresh.ORDERS);if(chatRefreshError!=null)requestRefresh(ProRefresh.CHAT);if(settingsRefreshError!=null)requestRefresh(ProRefresh.SETTINGS);if(suppliesRefreshError!=null)requestRefresh(ProRefresh.SUPPLIES)}
                }
            }
        }
    }

    private var fullRefreshError by mutableStateOf<String?>(null)
    private var machineRefreshError by mutableStateOf<String?>(null)
    private var ordersRefreshError by mutableStateOf<String?>(null)
    private var chatRefreshError by mutableStateOf<String?>(null)
    private var settingsRefreshError by mutableStateOf<String?>(null)
    private var suppliesRefreshError by mutableStateOf<String?>(null)
    val netError get() = fullRefreshError ?: machineRefreshError ?: ordersRefreshError ?: chatRefreshError ?: settingsRefreshError ?: suppliesRefreshError
    private var lastRefreshAt = 0L
    private var recoveryJob:Job?=null
    private var lastRecoveryAt:Long?=null
    private var adminCursor:kotlinx.serialization.json.JsonObject?=null
    private var adminCursorOwner:String?=null
    fun refresh() { AdminSharedReads.clear();OperationalReads.invalidateAll();Svc.invalidateDisplay();requestRefresh(ProRefresh.ALL) }
    internal fun refreshSection(section:String){
        if(!adminDashboard){refresh();return}
        when(section){
            "orders","confirmations"->{AdminSharedReads.invalidateArchive();OperationalReads.invalidate("cut","confirmations","trusted");requestRefresh(ProRefresh.ORDERS)}
            "chat"->{AdminSharedReads.invalidateChat();requestRefresh(ProRefresh.CHAT)}
            "machines"->{AdminSharedReads.invalidateBindings();requestRefresh(ProRefresh.MACHINES);viewModelScope.launch{pollPrintExp(force=true)}}
            "control"->{AdminSharedReads.invalidateBoard();requestRefresh(ProRefresh.MACHINES);requestRefresh(ProRefresh.ORDERS);OperationalReads.invalidate("cut")}
            else->Unit
        }
    }
    internal fun retryFailedReads(){
        if(!adminDashboard){refresh();return}
        if(fullRefreshError!=null){refreshFromServer();return}
        if(machineRefreshError!=null)requestRefresh(ProRefresh.MACHINES)
        if(ordersRefreshError!=null)requestRefresh(ProRefresh.ORDERS)
        if(chatRefreshError!=null)requestRefresh(ProRefresh.CHAT)
        if(settingsRefreshError!=null)requestRefresh(ProRefresh.SETTINGS)
        if(suppliesRefreshError!=null)requestRefresh(ProRefresh.SUPPLIES)
    }
    private fun refreshFromServer(){
        if(!adminDashboard){requestRefresh(ProRefresh.ALL);return}
        if(recoveryJob?.isActive==true)return
        val owner=me?.id?:return
        recoveryJob=viewModelScope.launch {
            val wait=lastRecoveryAt?.let{(30_000L-(SystemClock.elapsedRealtime()-it)).coerceAtLeast(0L)}?:0L
            if(wait>0)delay(wait)
            if(stage==Stage.App&&me?.id==owner&&Pro.uid==owner){
                lastRecoveryAt=SystemClock.elapsedRealtime()
                requestRefresh(ProRefresh.POLL)
            }
        }
    }

    private fun expired(readAt: Long?, maxAge: Long): Boolean =
        readAt == null || SystemClock.elapsedRealtime() - readAt >= maxAge

    private fun requestRefresh(scope: ProRefresh) {
        if(stage!=Stage.App)return
        if(scope==ProRefresh.MACHINES&&role in setOf("counter","presser"))return
        if(!foreground){if(scope==ProRefresh.ALL)pendingRefreshes.clear();if(ProRefresh.ALL !in pendingRefreshes)pendingRefreshes.add(scope);return}
        if (!authReady || Pro.uid == null || !Pro.usableSession()) {
            if(adminDashboard)pendingRefreshes.add(scope)
            if (liveJob?.isActive != true) startForegroundReads()
            return
        }
        if (scope == ProRefresh.MACHINES && role in setOf("counter", "presser")) return
        // A full refresh covers all queued sections. Keep a follow-up when
        // an event arrives during a read so the latest assignment is still fetched.
        if (scope == ProRefresh.ALL) pendingRefreshes.clear()
        if(adminDashboard&&scope==ProRefresh.POLL){pendingRefreshes.remove(ProRefresh.MACHINES);pendingRefreshes.remove(ProRefresh.ORDERS);pendingRefreshes.remove(ProRefresh.CHAT)}
        if (ProRefresh.ALL !in pendingRefreshes&&!(adminDashboard&&ProRefresh.POLL in pendingRefreshes&&scope in setOf(ProRefresh.MACHINES,ProRefresh.ORDERS,ProRefresh.CHAT))) pendingRefreshes.add(scope)
        if (refreshJob?.isActive == true) return
        refreshJob = viewModelScope.launch {
            if(adminDashboard)delay(600L)
            while (isActive && foreground && authReady && Pro.uid != null && Pro.usableSession()) {
                val next = pendingRefreshes.firstOrNull() ?: break
                pendingRefreshes.remove(next)
                activeRefreshScope=next
                try{readRefresh(next)}catch(e:CancellationException){if(adminDashboard&&foreground&&Pro.uid==me?.id)pendingRefreshes.add(next);throw e}finally{if(activeRefreshScope==next)activeRefreshScope=null}
            }
        }
    }

    private suspend fun readRefresh(scope: ProRefresh) {
        suspend fun read(label: String, block: suspend () -> Unit): String? {
            if(!Pro.usableSession()||(adminDashboard&&!foreground))throw CancellationException("Read deferred until valid session")
            if(!foreground||Pro.uid==null)return null
            return try { retryRead { block() }; null }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) {
                if (label == "الآلات" && role == "printer" && !isTransientReadError(e)) { board = emptyList(); work = emptyList() }
                "$label: " + friendlyError(e)
            }
        }
        val owner=Pro.uid
        val deltaAttempt=adminDashboard&&scope==ProRefresh.POLL
        val checkpoint=if(deltaAttempt)try{Pro.adminCheckpoint(if(adminCursorOwner==owner)adminCursor else null)}catch(e:CancellationException){throw e}catch(_:Exception){null}else null
        val differential=deltaAttempt&&checkpoint!=null&&!checkpoint.reset&&adminCursorOwner==owner&&adminCursor!=null
        val changes=checkpoint?.sections.orEmpty().toSet()
        val primary=com.mydtf.core.adminRecoveryReads(!differential,changes)
        if(scope==ProRefresh.POLL&&!differential&&(adminDashboard||!OperationalReads.healthy)){OperationalReads.invalidateAll();if(adminDashboard){AdminSharedReads.invalidateBindings();AdminSharedReads.invalidateChat();Svc.invalidateMappings(machines=true,orders=true);Svc.invalidateDisplay()}}
        if(differential&&adminDashboard)AdminSharedReads.invalidateHistory()
        if(differential){
            if("profile" in changes||"attendance" in changes){AdminSharedReads.invalidateProfile();AdminSharedReads.invalidateRoster()}
            OperationalReads.invalidate(*changes.toTypedArray())
            if("catalog" in changes)OperationalReads.invalidate("cut")
            if("orders" in changes||"details" in changes){OperationalReads.invalidate("confirmations","counter","ready");Svc.invalidateMappings(orders=true);AdminSharedReads.invalidateOrders()}
            if("messages" in changes)AdminSharedReads.invalidateChat()
            if("services" in primary)Svc.invalidateDisplay("services")
            if("colors" in primary)Svc.invalidateDisplay("colors")
        }
        val force = scope == ProRefresh.ALL
        val sweep = force || (scope == ProRefresh.POLL&&!differential)
        val hasBoard = role !in setOf("counter", "presser")
        if (sweep || scope == ProRefresh.MACHINES || (scope==ProRefresh.ORDERS&&role=="printer") || (differential&&System.currentTimeMillis()-lastMachineRefreshAt>=60_000L)) {
            val boardError = if (hasBoard) read("الآلات") { board = Pro.board() } else null
            val printerWorkError = if (role == "printer") read("مهام الفريق") { work = Pro.workOrders() } else null
            machineRefreshError = boardError ?: printerWorkError
            lastMachineRefreshAt=System.currentTimeMillis()
        }
        val workshopError = if ((sweep||scope==ProRefresh.ORDERS) && hasBoard && role !in setOf("admin", "printer"))
            read("مهام الفريق") { work = Pro.workOrders() } else null
        if (scope == ProRefresh.SETTINGS || force || ((sweep||differential) && expired(settingsReadAt, SETTINGS_MAX_AGE_MS)) || (differential&&"config" in changes)) {
            settingsRefreshError = read("الورشة") {
                shop = Pro.shop()
                settingsReadAt = SystemClock.elapsedRealtime()
            }
            if (settingsRefreshError != null) settingsReadAt = null
        }
        if (hasBoard && (scope == ProRefresh.SUPPLIES || force || ((sweep||differential) && expired(suppliesReadAt, SUPPLIES_MAX_AGE_MS)) || (differential&&"stock" in changes))) {
            suppliesRefreshError = read("المخزون") {
                supplies = Pro.supplies()
                suppliesReadAt = SystemClock.elapsedRealtime()
            }
            if (suppliesRefreshError != null) suppliesReadAt = null
        }
        if ((sweep||differential) && isMgr) reloadStaff(force = force || (differential&&"profile" in changes))
        if (isMgr && (sweep || scope == ProRefresh.ORDERS || (differential&&"orders" in primary))) {
            ordersRefreshError = read("الطلبيات") { orders = Pro.mgrOrders() }
            ordersTick++
        }
        if (isMgr && (sweep || scope == ProRefresh.CHAT || (differential&&"messages" in primary))) {
            chatRefreshError = read("الدردشة") { convs = Pro.conversations() }
            chatTick++
        }
        if(!foreground)return
        if(Pro.uid==null){authReady=false;return}
        if(scope==ProRefresh.ORDERS&&!isMgr)tick++
        if (sweep||differential) {
            fullRefreshError = workshopError
            lastRefreshAt = System.currentTimeMillis()
            if(sweep)tick++
        }
        if(com.mydtf.client.BuildConfig.ADMIN){
            when(scope){
                ProRefresh.SERVICES -> Svc.loadDisplay(force=true,onlyUsed=true,section="services")
                ProRefresh.COLORS -> Svc.loadDisplay(force=true,onlyUsed=true,section="colors")
                else -> { if(sweep||differential)Svc.loadDisplay(onlyUsed=true); Unit }
            }
        }
        if(deltaAttempt&&checkpoint!=null&&foreground&&owner!=null&&Pro.uid==owner&&ordersRefreshError==null&&chatRefreshError==null&&settingsRefreshError==null&&suppliesRefreshError==null&&machineRefreshError==null&&staffError==null){adminCursor=checkpoint.cursor;adminCursorOwner=owner}
    }

    /** Exécute une action et rafraîchit ; renvoie l'erreur éventuelle au callback. */
    fun act(ok: String? = null, onDone: (String?) -> Unit = {}, block: suspend () -> Unit) = action(ok,onDone,false,block)
    internal fun actOrder(onDone:(String?)->Unit={},block:suspend()->Unit)=action(null,onDone,true,block)
    internal fun actCancelOrder(onDone:(String?)->Unit,block:suspend()->Unit)=action(null,onDone,adminDashboard,block)
    internal fun actScopedOrder(onDone:(String?)->Unit,block:suspend()->Unit)=action(null,onDone,adminDashboard,block)
    private fun action(ok:String?,onDone:(String?)->Unit,orderOnly:Boolean,block:suspend()->Unit)=viewModelScope.launch {
        if (!foreground || !authReady || Pro.uid == null) { onDone("الجلسة غير جاهزة — أعد المحاولة بعد الاتصال"); return@launch }
        busy = true
        val liquid = com.mydtf.client.ui.components.LiquidFusion.begin(com.mydtf.client.ui.components.LiquidKind.Action)
        val err = try { block(); null } catch (e: CancellationException) { liquid.drop(); throw e } catch (e: Exception) { friendlyError(e) }
        if (err == null) liquid.finish() else liquid.fail()
        if (err == null && me?.role in setOf("admin", "manager", "designer", "printer")) viewModelScope.launch { purgeCancelledR2() }
        busy = false
        if(err==null){if(orderOnly){AdminSharedReads.invalidateOrders();if(adminDashboard){OperationalReads.invalidate("confirmations","counter","ready","bins","treasury","cashbox","stock","cut");Svc.invalidateMappings(orders=true);requestRefresh(ProRefresh.ORDERS);if(!OperationalReads.healthy)requestRefresh(ProRefresh.POLL)}else{OperationalReads.invalidate("confirmations","counter","ready");requestRefresh(ProRefresh.ORDERS)}}else refresh()}
        onDone(err)
    }
}
