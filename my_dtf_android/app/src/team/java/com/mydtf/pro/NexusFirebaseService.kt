package com.mydtf.pro
import android.content.Context
import android.os.Build
import androidx.work.*
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.mydtf.client.BuildConfig
import com.mydtf.client.data.Supa
import io.github.jan.supabase.postgrest.from
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.time.Instant
import kotlin.coroutines.resume

internal object NexusPush {
    private fun prefs(c:Context)=c.getSharedPreferences("nexus_push_registration",Context.MODE_PRIVATE)
    private suspend fun token():String? = withTimeoutOrNull(10000L) {
        suspendCancellableCoroutine { cont ->
            try { FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
                if(cont.isActive) cont.resume(if(task.isSuccessful) task.result else null)
            } } catch(_:Exception) { if(cont.isActive) cont.resume(null) }
        }
    }
    fun registered(c:Context)=prefs(c).getBoolean("registered",false)
    fun recentlyRegistered(c:Context):Boolean {val p=prefs(c);return p.getString("owner",null)==Pro.uid&&p.getBoolean("registered",false)&&System.currentTimeMillis()-p.getLong("at",0L) in 0L..21600000L}
    suspend fun sync(c:Context,owner:String) {
        if(!BuildConfig.ADMIN || Pro.uid!=owner) return
        if(!NexusAlerts.setting(c,"enabled") || !NexusAlerts.setting(c,"background") || !NexusAlerts.allowed(c)) {
            if(registered(c)) remove(c)
            return
        }
        val p=prefs(c)
        if(p.getString("owner",null)==owner && p.getBoolean("registered",false) && System.currentTimeMillis()-p.getLong("at",0L) in 0L..21600000L) return
        val key=token() ?: return
        if(Pro.uid!=owner) return
        try {
            val old=p.getString("token",null)
            if(old!=null && old!=key && p.getString("owner",null)==owner) {
                Supa.client.from("dtf_admin_push_devices").delete { filter { eq("user_id",owner); eq("token",old) } }
            }
            Supa.client.from("dtf_admin_push_devices").upsert(buildJsonObject {
                put("user_id",owner); put("token",key); put("updated_at",Instant.now().toString())
            })
            p.edit().putString("owner",owner).putString("token",key).putLong("at",System.currentTimeMillis()).putBoolean("registered",true).apply()
        } catch(e:CancellationException){throw e} catch(_:Exception){p.edit().putBoolean("registered",false).apply()}
    }
    suspend fun remove(c:Context) {
        if(!BuildConfig.ADMIN) return
        val p=prefs(c); val owner=p.getString("owner",null); val key=p.getString("token",null)
        if(owner!=null && key!=null && Pro.uid==owner) {
            try { Supa.client.from("dtf_admin_push_devices").delete { filter { eq("user_id",owner);eq("token",key) } } }
            catch(e:CancellationException){throw e} catch(_:Exception){}
        }
        p.edit().clear().apply()
    }
    fun refresh(c:Context,tokenChanged:Boolean=false,scope:NexusScanScope=NexusScanScope.ALL) {
        if(!BuildConfig.ADMIN) return
        if(tokenChanged) prefs(c).edit().putLong("at",0L).apply()
        val b=OneTimeWorkRequestBuilder<NexusNoticeWorker>()
            .setInputData(workDataOf("wait_for_scan" to true, "scope" to scope.wireName))
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
        if(Build.VERSION.SDK_INT>=31) b.setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
        // Merge repeated wakes for the same section without dropping a different section.
        val work = if (scope == NexusScanScope.ALL) "nexus_push_wake" else "nexus_push_wake_${scope.wireName}"
        WorkManager.getInstance(c).enqueueUniqueWork(work,ExistingWorkPolicy.KEEP,b.build())
    }
}
class NexusFirebaseService:FirebaseMessagingService() {
    override fun onNewToken(token:String) { NexusPush.refresh(applicationContext,true) }
    override fun onMessageReceived(message:RemoteMessage) {
        if(message.data["action"]=="nexus_refresh_v1") {
            NexusPush.refresh(applicationContext, scope = NexusScanScope.parse(message.data["scope"]))
        }
    }
}
