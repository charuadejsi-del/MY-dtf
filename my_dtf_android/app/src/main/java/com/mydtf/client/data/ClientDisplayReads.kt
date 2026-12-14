package com.mydtf.client.data

import androidx.compose.runtime.mutableStateMapOf
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

internal object ClientDisplayReads {
    private data class Entry(val lock:Mutex=Mutex(),var revision:Long=-1,var value:Any?=null)
    private val entries=mutableMapOf<String,Entry>()
    private val revisions=mutableMapOf<String,Long>()
    private val ticks=mutableStateMapOf<String,Int>()
    private val deferred=linkedSetOf<String>()
    private val keys=listOf("catalog","colors","quotes","details")
    private var owner:String?=null
    private var epoch=0L
    private var healthy=false
    private var shown=true
    fun tick(key:String)=ticks[key]?:0
    fun session(id:String?){
        if(id==owner)return
        owner=id;epoch++;healthy=false;entries.clear();revisions.clear();deferred.clear()
        for(k in keys)ticks[k]=tick(k)+1
    }
    fun visible(value:Boolean){
        shown=value
        if(value){for(k in deferred)ticks[k]=tick(k)+1;deferred.clear()}
    }
    fun connected(value:Boolean,preserve:Boolean=false){
        if(healthy==value)return
        healthy=value;if(!preserve)invalidateAll()
    }
    fun invalidateAll(){keys.forEach{invalidate(it)}}
    fun invalidate(key:String){
        revisions[key]=(revisions[key]?:0L)+1
        if(shown)ticks[key]=tick(key)+1 else deferred.add(key)
    }
    @Suppress("UNCHECKED_CAST")
    suspend fun<T:Any> read(key:String,cacheKey:String=key,loader:suspend()->T):T{
        val id=owner?:return loader()
        check(Repo.uid==id){"Session changed"}
        val start=epoch
        val e=entries.getOrPut(cacheKey){Entry()}
        if(entries.size>128)entries.entries.firstOrNull{it.key!=cacheKey&&!it.value.lock.isLocked}?.let{entries.remove(it.key)}
        return e.lock.withLock{
            while(true){
                check(start==epoch&&Repo.uid==id){"Session changed"}
                val rev=revisions[key]?:0L
                val saved=e.value as? T
                if(!shown){if(saved!=null)return@withLock saved;throw CancellationException("Background read deferred")}
                if(healthy&&saved!=null&&e.revision==rev)return@withLock saved
                val data=loader()
                check(start==epoch&&Repo.uid==id){"Session changed"}
                if(rev!=(revisions[key]?:0L))continue
                e.revision=rev;e.value=data
                return@withLock data
            }
            @Suppress("UNREACHABLE_CODE")
            error("unreachable")
        }
    }
}
