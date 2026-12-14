package com.mydtf.pro

import android.os.SystemClock
import com.mydtf.client.BuildConfig
import com.mydtf.core.SnapshotFreshness
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.time.Instant

/** ADMIN flavor only. Read-only snapshots shared by UI, alerts and monitoring service.
 * The server still authorizes every RPC. A cache hit never advances a reading timestamp.
 */
internal object AdminSharedReads {
    @Volatile private var adminOwner:String?=null
    fun enabled()=BuildConfig.ADMIN&&adminOwner!=null&&adminOwner==Pro.uid
    fun verifiedProfile(p:StaffMe?){if(!BuildConfig.ADMIN)return;val next=p?.takeIf{it.active&&it.role=="admin"&&it.id==Pro.uid}?.id;if(next!=adminOwner){clear();adminOwner=next}}
    fun clearSession(){adminOwner=null;clear()}
    private data class Saved<T>(val value:T,val freshness:SnapshotFreshness)
    private class Slot<T:Any> {
        private val mutex=Mutex()
        private var revision=0L
        private var saved:Saved<T>?=null
        @Synchronized fun invalidate(){revision++;saved=null}
        suspend fun read(age:(T)->Long,loader:suspend()->T):T {
            if(!enabled())return loader()
            val owner=Pro.uid?:error("Session unavailable")
            return mutex.withLock {
                repeat(3){
                    check(Pro.uid==owner){"Session changed"}
                    val start=synchronized(this){
                        val s=saved
                        if(s!=null&&s.freshness.usable(owner,revision,SystemClock.elapsedRealtime(),age(s.value)))return@withLock s.value
                        revision
                    }
                    val value=loader()
                    check(Pro.uid==owner){"Session changed"}
                    val accepted=synchronized(this){
                        if(revision!=start)false else {
                            saved=Saved(value,SnapshotFreshness(owner,start,SystemClock.elapsedRealtime()));true
                        }
                    }
                    if(accepted)return@withLock value
                }
                error("Data changed during read; retry")
            }
        }
    }
    data class LiveSnapshot(val rows:List<PxLive>,val at:Instant)
    private val profiles=Slot<List<StaffMe>>()
    private val machines=Slot<List<Machine>>()
    private val bindings=Slot<List<PxBinding>>()
    private val live=Slot<LiveSnapshot>()
    private val clients=Slot<List<ActivePrintClient>>()
    private val unlinked=Slot<List<UnlinkedJob>>()
    private val archive=Slot<List<MgrOrder>>()
    suspend fun archive(loader:suspend()->List<MgrOrder>)=archive.read({if(OperationalReads.healthy)120_000L else 30_000L},loader)
    fun invalidateArchive(){if(BuildConfig.ADMIN)archive.invalidate()}
    suspend fun unlinked(loader:suspend()->List<UnlinkedJob>)=unlinked.read({8_000L},loader)
    private val threads=linkedMapOf<String,Slot<List<Msg>>>()
    suspend fun thread(client:String,loader:suspend()->List<Msg>):List<Msg>{
        if(!enabled())return loader()
        val slot=synchronized(threads){threads.getOrPut(client){Slot()}.also{if(threads.size>32){val key=threads.keys.firstOrNull{it!=client};if(key!=null)threads.remove(key)?.invalidate()}}}
        return slot.read({if(OperationalReads.healthy)30_000L else 10_000L},loader)
    }
    fun invalidateChat(){if(BuildConfig.ADMIN)synchronized(threads){threads.values.forEach{it.invalidate()};threads.clear()}}
    suspend fun profile():StaffMe?{
        if(!enabled())return Pro.me()
        val p=profiles.read({60_000L}){listOfNotNull(Pro.me())}.firstOrNull()
        if(p==null||p.id!=Pro.uid||!p.active||p.role!="admin"){clearSession();return p}
        return p
    }
    suspend fun board(loader:suspend()->List<Machine>)=machines.read({30_000L},loader)
    suspend fun bindings(loader:suspend()->List<PxBinding>)=bindings.read({if(OperationalReads.healthy)300_000L else 30_000L},loader)
    suspend fun live(loader:suspend()->List<PxLive>)=live.read({s->if(s.rows.any{it.activity in listOf("printing","paused")})8_000L else 25_000L}){LiveSnapshot(loader(),Instant.now())}
    suspend fun clients(loader:suspend()->List<ActivePrintClient>)=clients.read({8_000L},loader)
    fun invalidateBoard(){if(BuildConfig.ADMIN)machines.invalidate()}
    fun invalidateMachineReads(){if(BuildConfig.ADMIN){invalidateBindings();live.invalidate()}}
    fun invalidateBindings(){if(BuildConfig.ADMIN){bindings.invalidate();machines.invalidate();clients.invalidate();unlinked.invalidate()}}
    fun invalidateOrders(){if(BuildConfig.ADMIN){machines.invalidate();clients.invalidate();unlinked.invalidate();archive.invalidate()}}
    fun clear(){if(BuildConfig.ADMIN){profiles.invalidate();machines.invalidate();bindings.invalidate();live.invalidate();clients.invalidate();unlinked.invalidate();archive.invalidate();invalidateChat()}}
}
