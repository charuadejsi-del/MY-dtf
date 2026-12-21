package com.mydtf.pro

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
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.compose.runtime.mutableStateOf
import androidx.work.*
import com.mydtf.client.BuildConfig
import com.mydtf.client.data.Supa
import com.mydtf.core.AlertEvent
import com.mydtf.core.alertWindowStart
import com.mydtf.core.alertTransitions
import com.mydtf.core.newAlertEvents
import com.mydtf.core.alertQuiet
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.postgrest.query.Order as SortOrder
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId
import java.util.concurrent.TimeUnit

internal enum class NoticeType(val title:String,val tone:String,val target:String,val urgent:Boolean=false) {
    PRINT("انتهاء الطباعة","nexus_print","printexp"),
    FAULT("عطل في الآلة","nexus_fault","machines",true),
    ROLL("تنبيه الرولو","nexus_roll","machines"),
    ORDER("طلبية جديدة","nexus_order","orders"),
    CHAT("رسالة زبون","nexus_chat","chat"),
    TEAM("رسالة من الفريق","nexus_chat","teamchat"),
    WORKFORCE("طلب أو عملية تخص العمال","nexus_order","discipline",true),
    LOST("انقطاع اتصال PrintExp","nexus_lost","machines",true),
    RECOVERED("استعادة اتصال PrintExp","nexus_recovered","machines");
}
internal data class Notice(val type:NoticeType,val detail:String,val at:Long)
@Serializable private data class AlertRun(val id:String,val outcome:String,@SerialName("printer_key") val key:String,@SerialName("created_at") val created:String)
@Serializable private data class AlertOrder(val id:String,val code:Long,@SerialName("created_at") val created:String)
@Serializable private data class TeamAlert(val id:String,@SerialName("created_at") val created:String)
@Serializable private data class WorkforceAdminAlert(val id:Long,val title:String,val body:String,@SerialName("created_at") val created:String)
@Serializable private data class AlertMsg(val id:Long,@SerialName("created_at") val created:String)

internal enum class NexusScanScope(val wireName: String) {
    ALL("all"), ORDERS("orders"), CHAT("chat"), PRODUCTION("production");

    companion object {
        fun parse(value: String?) = entries.firstOrNull { it.wireName == value } ?: ALL
    }
}

internal object NexusAlerts {
    const val ROUTE="nexus_notification_route"
    private const val WORK="nexus_admin_notifications_v1"
    private const val SCAN_INTERVAL_MS=10_000L
    private val lock=Mutex()
    val destination=mutableStateOf<String?>(null)
    val revision=mutableStateOf(0)
    private fun prefs(c:Context)=c.getSharedPreferences("nexus_notice_settings",Context.MODE_PRIVATE)
    private fun state(c:Context)=c.getSharedPreferences("nexus_notice_state",Context.MODE_PRIVATE)
    fun setting(c:Context,key:String,fallback:Boolean=true)=prefs(c).getBoolean(key,fallback)
    fun hour(c:Context,key:String,fallback:Int)=prefs(c).getInt(key,fallback).coerceIn(0,23)
    fun set(c:Context,key:String,value:Boolean) {
        prefs(c).edit().putBoolean(key,value).apply()
        if(key=="enabled" || key=="background") schedule(c)
    }
    fun setHour(c:Context,key:String,value:Int) { prefs(c).edit().putInt(key,value.coerceIn(0,23)).apply() }
    fun allowed(c:Context)=(Build.VERSION.SDK_INT<33 || ContextCompat.checkSelfPermission(c,Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED) &&
        NotificationManagerCompat.from(c).areNotificationsEnabled()
    fun activate(c:Context,uid:String) {
        if(!BuildConfig.ADMIN) return
        val s=state(c)
        if(s.getString("owner",null)!=uid) {
            s.edit().clear().putString("owner",uid).apply()
            NotificationManagerCompat.from(c).cancelAll()
            revision.value++
        }
        schedule(c)
    }
    fun stop(c:Context) {
        if(!BuildConfig.ADMIN) return
        state(c).edit().clear().apply()
        WorkManager.getInstance(c).cancelUniqueWork(WORK)
        NotificationManagerCompat.from(c).cancelAll()
        revision.value++
        destination.value=null
    }
    fun schedule(c:Context) {
        if(!BuildConfig.ADMIN) return
        val wm=WorkManager.getInstance(c)
        if(state(c).getString("owner",null)==null || !setting(c,"enabled") || !setting(c,"background") || !allowed(c)) {
            wm.cancelUniqueWork(WORK); return
        }
        val request=PeriodicWorkRequestBuilder<NexusNoticeWorker>(15,TimeUnit.MINUTES)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build()
        wm.enqueueUniquePeriodicWork(WORK,ExistingPeriodicWorkPolicy.KEEP,request)
    }
    private fun channel(c:Context,t:NoticeType):String {
        val h=Instant.now().atZone(ZoneId.of("Africa/Algiers")).hour
        val quiet=setting(c,"quiet",false) && alertQuiet(h,hour(c,"quiet_start",22),hour(c,"quiet_end",7))
        val sound=setting(c,"sound") && !quiet
        val vibration=setting(c,"vibration") && !quiet
        val id="nexus_v1_${t.name.lowercase()}_${if(sound) "s" else "m"}${if(vibration) "v" else "n"}"
        val nm=c.getSystemService(NotificationManager::class.java)
        val ch=NotificationChannel(id,t.title+if(quiet) " — صامت" else "",if(t.urgent && !quiet) NotificationManager.IMPORTANCE_HIGH else NotificationManager.IMPORTANCE_DEFAULT)
        ch.description="debieb Graphic Nexus"
        ch.enableVibration(vibration)
        if(vibration) ch.vibrationPattern=if(t.urgent) longArrayOf(0,250,150,250) else longArrayOf(0,120)
        val audio=AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
        ch.setSound(if(sound) Uri.parse("android.resource://${c.packageName}/raw/${t.tone}") else null,audio)
        ch.lockscreenVisibility=android.app.Notification.VISIBILITY_PRIVATE
        nm.createNotificationChannel(ch)
        return id
    }
    private fun post(c:Context,n:Notice,id:Int) {
        if(!allowed(c)) return
        val intent=Intent(c,ProActivity::class.java).putExtra(ROUTE,n.type.target)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val tap=PendingIntent.getActivity(c,id,intent,PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val item=NotificationCompat.Builder(c,channel(c,n.type))
            .setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle(n.type.title).setContentText(n.detail)
            .setStyle(NotificationCompat.BigTextStyle().bigText(n.detail)).setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setAutoCancel(true).setContentIntent(tap).setWhen(n.at).build()
        try { NotificationManagerCompat.from(c).notify(id,item) } catch(_:SecurityException) {}
    }
    fun preview(c:Context,t:NoticeType) { post(c,Notice(t,"اختبار نغمة debieb Graphic",System.currentTimeMillis()),6000+t.ordinal) }
    fun history(c:Context):List<Notice> = try {
        val a=JSONArray(state(c).getString("history","[]"))
        (0 until a.length()).mapNotNull { i -> runCatching {
            val o=a.getJSONObject(i); Notice(NoticeType.valueOf(o.getString("type")),o.getString("text"),o.getLong("at"))
        }.getOrNull() }
    } catch(_:Exception) { emptyList() }
    fun clearHistory(c:Context) { state(c).edit().remove("history").apply(); revision.value++ }
    private fun emit(c:Context,owner:String,t:NoticeType,detail:String) {
        if(state(c).getString("owner",null)!=owner || Pro.uid!=owner || !setting(c,"enabled") || !setting(c,t.name)) return
        val n=Notice(t,detail,System.currentTimeMillis())
        val a=JSONArray()
        (listOf(n)+history(c)).take(100).forEach { a.put(JSONObject().put("type",it.type.name).put("text",it.detail).put("at",it.at)) }
        val s=state(c)
        val id=s.getInt("next_id",10000).let { if(it>=Int.MAX_VALUE-1) 10000 else it+1 }
        s.edit().putString("history",a.toString()).putInt("next_id",id).apply()
        revision.value++
        post(c,n,id)
    }
    private fun time(s:String?)=s?.let { parseTs(it)?.toInstant()?.toEpochMilli() }
    private data class Fact(val id:String,val at:Long,val type:NoticeType,val text:String)
    private fun events(c:Context,owner:String,stream:String,rows:List<Fact>,now:Long) {
        val p=state(c)
        if(p.getString("owner",null)!=owner || Pro.uid!=owner) return
        val last=p.getLong("scan_$stream",0).takeIf { it>0 }
        val prior=p.getStringSet("seen_$stream",emptySet())?.toSet().orEmpty()
        val next=newAlertEvents(last,prior,rows.map{ AlertEvent(it.id,it.at) },now)
        p.edit().putLong("scan_$stream",now).putStringSet("seen_$stream",rows.map{it.id}.toSet()).apply()
        next.forEach { e -> rows.firstOrNull{it.id==e.id}?.let{ emit(c,owner,it.type,it.text) } }
    }
    private fun states(c:Context,owner:String,stream:String,current:Map<String,String>,onChange:(String,String,String)->Unit) {
        val p=state(c)
        if(p.getString("owner",null)!=owner || Pro.uid!=owner) return
        val prior=p.getString("states_$stream",null)?.let { raw ->
            runCatching { val o=JSONObject(raw); o.keys().asSequence().associateWith{o.getString(it)} }.getOrNull()
        }
        p.edit().putString("states_$stream",JSONObject(current).toString()).apply()
        alertTransitions(prior,current).forEach { k -> onChange(k,prior?.get(k).orEmpty(),current[k].orEmpty()) }
    }
    suspend fun scan(
        c: Context,
        waitForSlot: Boolean = false,
        scope: NexusScanScope = NexusScanScope.ALL,
        foregroundFallback:Boolean=false
    ): Boolean = lock.withLock {
        if(!BuildConfig.ADMIN || !setting(c,"enabled")) return@withLock true
        val scanState=state(c)
        val owner=scanState.getString("owner",null) ?: return@withLock true
        val requested = if (scope == NexusScanScope.ALL) NexusScanScope.entries.filter { it != scope } else listOf(scope)
        fun lastAttempt(section: NexusScanScope) =
            scanState.getLong("last_attempt_${section.wireName}", scanState.getLong("last_attempt", 0L))
        fun remaining(section: NexusScanScope, now: Long): Long {
            val elapsed = now - lastAttempt(section)
            val interval=if(foregroundFallback&&section!=NexusScanScope.PRODUCTION&&NexusPush.recentlyRegistered(c))120_000L else SCAN_INTERVAL_MS
            return if (elapsed in 0 until interval) interval - elapsed else 0L
        }
        val checkAt = System.currentTimeMillis()
        val wait = requested.minOf { remaining(it, checkAt) }
        if (wait > 0) {
            if(!waitForSlot) return@withLock true
            delay(wait)
            if(!setting(c,"enabled") || scanState.getString("owner",null)!=owner) return@withLock true
        }
        val now=System.currentTimeMillis()
        val due = requested.filter { remaining(it, now) == 0L }
        if (due.isEmpty()) return@withLock false
        scanState.edit().apply {
            due.forEach { putLong("last_attempt_${it.wireName}", now) }
        }.apply()
        if(!Pro.awaitSession() || Pro.uid!=owner) return@withLock false
        val profile=AdminSharedReads.profile()
        if(profile==null || profile.id!=owner || profile.role!="admin" || !profile.active) return@withLock false
        if(scanState.getString("owner",null)!=owner || Pro.uid!=owner) return@withLock true
        fun windowStart(stream: String): String {
            val previous = scanState.getLong("scan_$stream", 0L).takeIf { it > 0L }
            return Instant.ofEpochMilli(alertWindowStart(previous, now)).toString()
        }
        var success=true
        suspend fun read(block:suspend ()->Unit) {
            if(state(c).getString("owner",null)!=owner || Pro.uid!=owner || !Pro.usableSession()){success=false;return}
            try { block() } catch(e:CancellationException) { throw e } catch(_:Exception) { success=false }
        }
        if (NexusScanScope.ORDERS in due) read {
            val from = windowStart("orders")
            val rows=Supa.client.from("dtf_orders").select(columns=Columns.list("id","code","created_at")) {
                filter { gte("created_at",from) }; order("created_at",SortOrder.DESCENDING); limit(1000L)
            }.decodeList<AlertOrder>()
            events(c,owner,"orders",rows.mapNotNull { r -> time(r.created)?.let { Fact(r.id,it,NoticeType.ORDER,"طلبية رقم ${r.code}") } },now)
        }
        if (NexusScanScope.CHAT in due) read {
            val from = windowStart("chat")
            val rows=Supa.client.from("dtf_messages").select(columns=Columns.list("id","created_at")) {
                filter { eq("from_staff",false); gte("created_at",from) }; order("created_at",SortOrder.DESCENDING); limit(1000L)
            }.decodeList<AlertMsg>()
            events(c,owner,"chat",rows.mapNotNull { r -> time(r.created)?.let { Fact(r.id.toString(),it,NoticeType.CHAT,"وصلت رسالة جديدة من زبون") } },now)
        }
        if (NexusScanScope.CHAT in due) read {
            val from = windowStart("teamchat")
            val rows=Supa.client.from("dtf_workforce_messages").select(columns=Columns.list("id","created_at")) {
                filter { eq("recipient_id",owner);gte("created_at",from) };order("created_at",SortOrder.DESCENDING);limit(1000L)
            }.decodeList<TeamAlert>()
            events(c,owner,"teamchat",rows.mapNotNull{r->time(r.created)?.let{Fact(r.id,it,NoticeType.TEAM,"وصلت رسالة داخلية من الفريق")}},now)
        }
        if (NexusScanScope.CHAT in due) read {
            val from=windowStart("workforce")
            val rows=Supa.client.from("dtf_notifications").select(columns=Columns.list("id","title","body","created_at")) {
                filter { eq("user_id",owner);gte("created_at",from);isIn("title",listOf("طلب تسبيق من عامل","طلب مراجعة من عامل","عملية انضباط جديدة")) };order("created_at",SortOrder.DESCENDING);limit(1000L)
            }.decodeList<WorkforceAdminAlert>()
            events(c,owner,"workforce",rows.mapNotNull{r->time(r.created)?.let{Fact(r.id.toString(),it,NoticeType.WORKFORCE,r.title+" · "+r.body)}},now)
        }
        val lastRunScan=scanState.getLong("scan_runs",0L)
        val runScanDue=!foregroundFallback||!NexusPush.recentlyRegistered(c)||now-lastRunScan !in 0L until 120_000L
        if (NexusScanScope.PRODUCTION in due && runScanDue) read {
            val from = windowStart("runs")
            val rows=Supa.client.from("dtf_print_runs").select(columns=Columns.list("id","outcome","printer_key","created_at")) {
                filter { gte("created_at",from) }; order("created_at",SortOrder.DESCENDING); limit(1000L)
            }.decodeList<AlertRun>()
            events(c,owner,"runs",rows.mapNotNull { r ->
                val at=time(r.created) ?: return@mapNotNull null
                when(r.outcome) {
                    "completed" -> Fact(r.id,at,NoticeType.PRINT,"طبعة مسجّلة كمكتملة · ${r.key}")
                    "failed" -> Fact(r.id,at,NoticeType.FAULT,"طبعة مسجّلة كفاشلة · ${r.key}")
                    else -> null
                }
            },now)
        }
        if (NexusScanScope.PRODUCTION in due) read {
            val machines=Pro.board().filter { it.active }
            val names=machines.associate{it.id to it.name}
            val roll=machines.associate { m ->
                val low=m.rollCode!=null && m.rollRemaining!=null && m.alertM!=null && m.rollRemaining<=m.alertM
                m.id to if(low) "low:${m.rollCode}" else "ok:${m.rollCode}"
            }
            states(c,owner,"roll",roll) { id,_,next -> if(next.startsWith("low:")) emit(c,owner,NoticeType.ROLL,"رصيد الفيلم منخفض · ${names[id]}") }
            val px=loadPxBoard(includeClients = false)
            val fault=machines.associate { m -> m.id to if(m.status=="down" || px.card(m,Instant.now()).state=="error") "fault" else "ok" }
            states(c,owner,"fault",fault) { id,_,next -> if(next=="fault") emit(c,owner,NoticeType.FAULT,"عطل مسجّل · ${names[id]}") }
            val connection=machines.mapNotNull { m ->
                val card=px.card(m,Instant.now())
                if(!card.linked) null else m.id to when(card.state) {
                    "printing","idle","paused","error" -> "online"
                    "disconnected","stale" -> if(card.reading!=null) "lost" else "unknown"
                    else -> "unknown"
                }
            }.toMap()
            states(c,owner,"connection",connection) { id,old,next ->
                if(old=="online" && next=="lost") emit(c,owner,NoticeType.LOST,"لا توجد قراءة حديثة أو الطابعة غير متصلة · ${names[id]}")
                if(old=="lost" && next=="online") emit(c,owner,NoticeType.RECOVERED,"استؤنفت القراءة المؤكدة · ${names[id]}")
            }
        }
        // Refresh the FCM registration after delivering eligible events.
        if (scope == NexusScanScope.ALL) read { NexusPush.sync(c,owner) }
        success
    }
}
class NexusNoticeWorker(context:Context,params:WorkerParameters):CoroutineWorker(context,params) {
    override suspend fun doWork():Result=try {
        // Old work queued by earlier releases has no wait flag and is drained at the normal scan rate.
        val scope = NexusScanScope.parse(inputData.getString("scope"))
        if(NexusAlerts.scan(applicationContext,inputData.getBoolean("wait_for_scan",false),scope)) Result.success() else Result.retry()
    } catch(e:CancellationException) { throw e } catch(_:Exception) { Result.retry() }
}
