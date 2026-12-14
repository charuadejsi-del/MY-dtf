package com.mydtf.client.data

import android.os.SystemClock
import kotlinx.coroutines.flow.MutableStateFlow
import com.mydtf.client.BuildConfig
import io.github.jan.supabase.auth.auth
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.JsonObject

/** Only the Client flavor uses these account-scoped display snapshots. */
internal object ClientSharedReads {
    val enabled get()=BuildConfig.APPLICATION_ID.endsWith(".client")
    private data class Saved<T>(val owner:String,val epoch:Long,val at:Long,val value:T)
    internal class Slot<T:Any>{
        private val lock=Mutex()
        private var revision=0L
        private var saved:Saved<T>?=null
        @Synchronized fun invalidate(){revision++;saved=null}
        @Synchronized fun seed(owner:String,value:T){revision++;saved=Saved(owner,revision,SystemClock.elapsedRealtime(),value)}
        suspend fun read(owner:String,age:Long,valid:()->Boolean,loader:suspend()->T?):T?=lock.withLock{
            repeat(3){
                check(valid()){"Session changed"}
                val rev=synchronized(this){
                    val s=saved
                    if(s!=null&&s.owner==owner&&s.epoch==revision&&SystemClock.elapsedRealtime()-s.at in 0 until age)return@withLock s.value
                    revision
                }
                val value=loader()
                check(valid()){"Session changed"}
                val accepted=synchronized(this){if(revision!=rev)false else {saved=value?.let{Saved(owner,rev,SystemClock.elapsedRealtime(),it)};true}}
                if(accepted)return@withLock value
            }
            error("Data changed during read")
        }
    }
    private val profile=Slot<Profile>()
    private val rewards=Slot<JsonObject>()
    private val shipping=Slot<Unit>()
    fun usableSession():Boolean {
        val s=Supa.client.auth.currentSessionOrNull()?:return false
        return s.user!=null&&com.mydtf.core.adminSessionUsable(s.expiresAt.toEpochMilliseconds(),System.currentTimeMillis())
    }
    suspend fun awaitSession():Boolean {
        Supa.client.auth.awaitInitialization()
        return kotlinx.coroutines.withTimeoutOrNull(8000L){
            while(true){
                if(usableSession())break
                kotlinx.coroutines.delay(200L)
            }
            true
        }?:false
    }
    suspend fun profile(loader:suspend()->Profile?):Profile?{
        val owner=Repo.uid?:return null
        check(awaitSession()&&Repo.uid==owner){"Session unavailable"}
        val guarded:suspend()->Profile?={check(Repo.uid==owner&&usableSession()){"Session unavailable"};loader().also{check(Repo.uid==owner){"Session changed"}}}
        if(!enabled)return guarded()
        return profile.read(owner,300_000L,{Repo.uid==owner},guarded)
    }
    fun invalidateProfile(){if(enabled)profile.invalidate()}
    val rewardsRevision=MutableStateFlow(0)
    fun invalidateRewards(){if(enabled){rewards.invalidate();rewardsRevision.value=rewardsRevision.value+1}}
    suspend fun rewards(loader:suspend()->JsonObject):JsonObject{
        if(!enabled)return loader()
        val owner=Repo.uid?:error("Session unavailable")
        check(awaitSession()&&Repo.uid==owner){"Session unavailable"}
        return requireNotNull(rewards.read(owner,60_000L,{Repo.uid==owner},loader))
    }
    suspend fun shipping(loader:suspend()->Unit){
        Supa.client.auth.awaitInitialization()
        val owner=Repo.uid
        if(owner!=null)check(awaitSession()&&Repo.uid==owner){"Session unavailable"}
        val guarded:suspend()->Unit={
            check(Repo.uid==owner&&(owner==null||usableSession())){"Session changed"}
            loader()
        }
        if(!enabled){guarded();return}
        shipping.read("public",300_000L,{Repo.uid==owner}){guarded();Unit}
    }
    fun clear(){if(enabled){profile.invalidate();rewards.invalidate()}}
}
