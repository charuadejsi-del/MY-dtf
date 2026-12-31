package com.mydtf.client.push

import com.mydtf.core.tr

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.platform.LocalContext
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.*
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.mydtf.client.BuildConfig
import com.mydtf.client.data.Repo
import com.mydtf.client.data.Supa
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.query.Order as SortOrder
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.time.Instant
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume

@Serializable private data class PersonalEvent(val id:String,val kind:String,@SerialName("created_at") val created:String)
private data class Sound(val title:String,val tone:String,val group:String)
private val sounds get()=mapOf(
    "design" to Sound(tr("بدأ تصميم طلبيتك"),"nexus_order","orders"),
    "ready_print" to Sound(tr("طلبيتك جاهزة للطباعة"),"nexus_order","orders"),
    "printing" to Sound(tr("بدأت طباعة طلبيتك"),"nexus_order","orders"),
    "printed" to Sound(tr("انتهت الطباعة"),"nexus_print","success"),
    "pickup" to Sound(tr("طلبيتك جاهزة للاستلام"),"nexus_print","success"),
    "shipped" to Sound(tr("تم إرسال طلبيتك للتوصيل"),"nexus_recovered","delivery"),
    "delivered" to Sound(tr("تم تسليم طلبيتك"),"nexus_print","success"),
    "rejected" to Sound(tr("تم رفض الطلبية"),"nexus_roll","warning"),
    "cancelled" to Sound(tr("أُلغيت الطلبية"),"nexus_roll","warning"),
    "chat" to Sound(tr("رسالة جديدة من الورشة"),"nexus_chat","chat"),
    "team_chat" to Sound(tr("رسالة من فريق العمل"),"nexus_chat","chat"),
    "design_task" to Sound(tr("مهمة تصميم جديدة"),"nexus_order","tasks"),
    "print_task" to Sound(tr("طلبية جاهزة للطباعة"),"nexus_order","tasks"),
    "assignment" to Sound(tr("مهمة جديدة مخصصة لك"),"nexus_order","tasks"),
    "fault" to Sound(tr("عطل في آلتك"),"nexus_fault","fault"),
    "roll" to Sound(tr("رصيد الرولو منخفض"),"nexus_roll","warning"),
    "courier_task" to Sound(tr("طلبية جديدة للتوصيل"),"nexus_order","tasks"),
    "courier_here" to Sound(tr("الموزّع أمام بابك"),"nexus_recovered","delivery"),
    "payroll" to Sound(tr("تحديث في حساب أجرك"),"nexus_recovered","payroll"),
    "discipline_reward_new" to Sound(tr("تم تسجيل مكافأة لك"),"nexus_recovered","discipline_reward"),
    "discipline_penalty_new" to Sound(tr("تم تسجيل مخالفة عليك"),"nexus_roll","discipline_warning"),
    "discipline_reward_approved" to Sound(tr("تم اعتماد مكافأتك"),"nexus_recovered","discipline_reward"),
    "discipline_penalty_approved" to Sound(tr("تم اعتماد المخالفة المسجلة"),"nexus_roll","discipline_warning"),
    "discipline_rejected" to Sound(tr("تم رفض عملية الانضباط"),"nexus_recovered","discipline_decision"),
    "discipline_cancelled" to Sound(tr("تم إلغاء عملية الانضباط"),"nexus_recovered","discipline_decision"),
    "workforce_advance_approved" to Sound(tr("تم قبول طلب التسبيق"),"nexus_recovered","workforce_decision"),
    "workforce_advance_rejected" to Sound(tr("تم رفض طلب التسبيق"),"nexus_roll","workforce_decision"),
    "workforce_review_rejected" to Sound(tr("تم رفض طلب المراجعة"),"nexus_roll","workforce_decision"),
    "workforce_review_resolved" to Sound(tr("تمت معالجة طلب المراجعة"),"nexus_recovered","workforce_decision"),
    "reward_progress" to Sound(tr("اقتربت من مكافأتك القادمة"),"nexus_order","rewards"),
    "reward_earned" to Sound(tr("تهانينا! حصلت على مكافأة جديدة"),"nexus_recovered","rewards"),
    "reward_group_final" to Sound(tr("تم تثبيت خصم طلبية المجموعة"),"nexus_recovered","rewards"),
    "reward_group_release" to Sound(tr("تحديث قسيمة المكافأة"),"nexus_order","rewards")
)
internal object PersonalPush {
    private const val PERIODIC="nexus_personal_periodic"
    private const val WAKE="nexus_personal_wake"
    private val lock=Mutex()
    private fun prefs(c:Context)=c.getSharedPreferences("nexus_personal_push",Context.MODE_PRIVATE)
    private val app get()=if(BuildConfig.APPLICATION_ID.endsWith(".client")) "client" else "pro"
    fun allowed(c:Context)=!BuildConfig.ADMIN &&
      (Build.VERSION.SDK_INT<33 || ContextCompat.checkSelfPermission(c,Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED) &&
      NotificationManagerCompat.from(c).areNotificationsEnabled()
    fun foregroundInterval(c:Context):Long {val p=prefs(c);return if(p.getString("owner",null)==Repo.uid&&p.getString("token",null)!=null&&System.currentTimeMillis()-p.getLong("registered_at",0L) in 0L..21600000L)120_000L else 45_000L}
    fun activate(c:Context,owner:String) {
        if(BuildConfig.ADMIN) return
        val p=prefs(c)
        if(p.getString("owner",null)!=owner) {
            p.edit().clear().putString("owner",owner).putLong("since",System.currentTimeMillis()).apply()
            NotificationManagerCompat.from(c).cancelAll()
        }
        if(!allowed(c)) return
        val req=PeriodicWorkRequestBuilder<PersonalPushWorker>(15,TimeUnit.MINUTES)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build()
        WorkManager.getInstance(c).enqueueUniquePeriodicWork(PERIODIC,ExistingPeriodicWorkPolicy.KEEP,req)
        wake(c)
    }
    fun wake(c:Context,tokenChanged:Boolean=false) {
        if(!allowed(c)||prefs(c).getString("owner",null)==null) return
        if(tokenChanged) prefs(c).edit().putLong("registered_at",0).apply()
        val b=OneTimeWorkRequestBuilder<PersonalPushWorker>()
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
        if(Build.VERSION.SDK_INT>=31) b.setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
        WorkManager.getInstance(c).enqueueUniqueWork(WAKE,ExistingWorkPolicy.APPEND_OR_REPLACE,b.build())
    }
    suspend fun stop(c:Context) {
        if(BuildConfig.ADMIN) return
        val p=prefs(c); val owner=p.getString("owner",null); val token=p.getString("token",null)
        p.edit().clear().apply()
        val wm=WorkManager.getInstance(c); wm.cancelUniqueWork(PERIODIC); wm.cancelUniqueWork(WAKE)
        NotificationManagerCompat.from(c).cancelAll()
        if(owner!=null && token!=null && Repo.uid==owner) withTimeoutOrNull(2500L) {
            try { Supa.client.from("dtf_personal_push_devices").delete { filter { eq("user_id",owner);eq("app",app);eq("token",token) } } }
            catch(e:CancellationException){throw e} catch(_:Exception){}
        }
    }
    private suspend fun token():String?=withTimeoutOrNull(10000L) {
        suspendCancellableCoroutine { cont ->
            try { FirebaseMessaging.getInstance().token.addOnCompleteListener { t ->
                if(cont.isActive) cont.resume(if(t.isSuccessful)t.result else null)
            } } catch(_:Exception){if(cont.isActive)cont.resume(null)}
        }
    }
    private fun post(c:Context,e:PersonalEvent,s:Sound) {
        val nm=c.getSystemService(NotificationManager::class.java)
        val ch=NotificationChannel("nexus_personal_v1_"+s.group,s.group,if(s.group=="fault") NotificationManager.IMPORTANCE_HIGH else NotificationManager.IMPORTANCE_DEFAULT)
        ch.enableVibration(true)
        ch.setSound(Uri.parse("android.resource://${c.packageName}/raw/${s.tone}"),AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
        ch.lockscreenVisibility=android.app.Notification.VISIBILITY_PRIVATE
        nm.createNotificationChannel(ch)
        val intent=c.packageManager.getLaunchIntentForPackage(c.packageName) ?: return
        intent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val tap=PendingIntent.getActivity(c,e.id.hashCode(),intent,PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val n=NotificationCompat.Builder(c,ch.id).setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(s.title).setContentText(tr("debieb Graphic · افتح التطبيق للاطلاع"))
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setAutoCancel(true).setContentIntent(tap).build()
        try { NotificationManagerCompat.from(c).notify(e.id.hashCode(),n) } catch(_:SecurityException){}
    }
    suspend fun scan(c:Context):Boolean=lock.withLock {
        val p=prefs(c); val owner=p.getString("owner",null)?:return@withLock true
        if(!allowed(c)) return@withLock true
        Supa.client.auth.awaitInitialization()
        if(Repo.uid!=owner) return@withLock false
        if(com.mydtf.client.data.ClientSharedReads.enabled&&!com.mydtf.client.data.ClientSharedReads.awaitSession())return@withLock false
        val profile=Repo.myProfile() ?: return@withLock false
        if(profile.id!=owner || (app=="client" && profile.role!="client") || (app=="pro" && profile.role !in listOf("manager","designer","printer","counter","courier","presser"))) return@withLock false
        val now=System.currentTimeMillis()
        val since=maxOf(p.getLong("since",now),now-86400000L)
        val rows=Supa.client.from("dtf_personal_push_events").select {
            filter { eq("user_id",owner); eq("app",app);gte("created_at",Instant.ofEpochMilli(since).toString()) }
            order("created_at",SortOrder.DESCENDING);limit(1000L)
        }.decodeList<PersonalEvent>()
        val seen=p.getStringSet("seen",emptySet())?.toMutableSet()?:mutableSetOf()
        for(e in rows.asReversed()) {
            if(p.getString("owner",null)!=owner || Repo.uid!=owner) return@withLock true
            if(!seen.add(e.id)) continue
            p.edit().putStringSet("seen",seen.toSet()).apply()
            com.mydtf.client.ui.AppLanguage.load(c)
            sounds[e.kind]?.let{post(c,e,it)}
        }
        // Bound the local dedup store to IDs still in the recent event window.
        p.edit().putStringSet("seen",seen.intersect(rows.map{it.id}.toSet())).apply()
        if(now-p.getLong("registered_at",0L) !in 0L..21600000L) {
            val key=token() ?: return@withLock false
            if(p.getString("owner",null)!=owner || Repo.uid!=owner) return@withLock true
            val old=p.getString("token",null)
            if(old!=null && old!=key) Supa.client.from("dtf_personal_push_devices").delete {filter{eq("user_id",owner);eq("app",app);eq("token",old)}}
            Supa.client.from("dtf_personal_push_devices").upsert(buildJsonObject{
                put("user_id",owner);put("app",app);put("token",key);put("updated_at",Instant.now().toString())
            })
            p.edit().putString("token",key).putLong("registered_at",now).apply()
        }
        true
    }
}
class PersonalPushWorker(context:Context,params:WorkerParameters):CoroutineWorker(context,params) {
    override suspend fun doWork():Result=try {
        if(PersonalPush.scan(applicationContext))Result.success() else Result.retry()
    } catch(e:CancellationException){throw e} catch(_:Exception){Result.retry()}
}
class PersonalFirebaseService:FirebaseMessagingService() {
    override fun onNewToken(token:String){PersonalPush.wake(applicationContext,true)}
    override fun onMessageReceived(message:RemoteMessage){
        if(message.data["action"]=="nexus_personal_refresh_v1") PersonalPush.wake(applicationContext)
    }
}
@Composable internal fun PersonalPushEffect(owner:String?,role:String?) {
    val c=LocalContext.current
    val launcher=rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if(granted && owner!=null) PersonalPush.activate(c,owner)
    }
    LaunchedEffect(owner,role) {
        if(owner==null || BuildConfig.ADMIN || role !in listOf("client","manager","designer","printer","counter","courier","presser"))return@LaunchedEffect
        PersonalPush.activate(c,owner)
        val p=c.getSharedPreferences("nexus_personal_permission",Context.MODE_PRIVATE)
        if(Build.VERSION.SDK_INT>=33 && !PersonalPush.allowed(c) && !p.getBoolean("asked",false)) {
            p.edit().putBoolean("asked",true).apply()
            launcher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
        while(isActive) { delay(PersonalPush.foregroundInterval(c)); if(PersonalPush.allowed(c)) {
            try { PersonalPush.scan(c) } catch(e:CancellationException){throw e} catch(_:Exception){}
        }}
    }
}
