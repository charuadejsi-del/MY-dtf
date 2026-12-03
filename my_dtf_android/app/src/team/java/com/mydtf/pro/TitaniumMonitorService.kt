package com.mydtf.pro

import android.app.*
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.SystemClock
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.mydtf.client.data.Supa
import com.mydtf.core.TitaniumRules
import io.github.jan.supabase.postgrest.postgrest
import kotlinx.coroutines.*
import kotlinx.serialization.json.*
import java.time.Duration
import java.time.Instant

/** User-initiated, finite read-only session. No credentials or print data are persisted. */
class TitaniumMonitorService:Service(){
 companion object{
  private const val START="com.mydtf.titanium.START"
  private const val STOP="com.mydtf.titanium.STOP"
  private const val OWNER="owner"
  private const val ID=963410
  private const val CHANNEL="titanium_background_v95"
  private const val MAX_MS=3600000L
  var running by mutableStateOf(false);private set
  fun start(c:Context,uid:String):String=try{
   if(!NotificationManagerCompat.from(c).areNotificationsEnabled())"فعّل إشعارات التطبيق أولاً"
   else {ContextCompat.startForegroundService(c,Intent(c,TitaniumMonitorService::class.java).setAction(START).putExtra(OWNER,uid));"طُلب تشغيل المراقبة"}
  }catch(e:Exception){"تعذّر التشغيل: "+(e.message?:"خطأ")}
  fun stop(c:Context){c.stopService(Intent(c,TitaniumMonitorService::class.java))}
 }
 private val scope=CoroutineScope(SupervisorJob()+Dispatchers.Main.immediate)
 private var job:Job?=null
 override fun onBind(intent:Intent?):IBinder?=null
 override fun onStartCommand(intent:Intent?,flags:Int,startId:Int):Int{
  if(intent?.action!=START){stopSelf();return START_NOT_STICKY}
  if(job?.isActive==true)return START_NOT_STICKY
  val owner=intent.getStringExtra(OWNER)
  if(owner.isNullOrBlank()||owner!=Pro.uid||!NotificationManagerCompat.from(this).areNotificationsEnabled()){stopSelf();return START_NOT_STICKY}
  try{
   val nm=getSystemService(NotificationManager::class.java)
   nm.createNotificationChannel(NotificationChannel(CHANNEL,"NEXUS · مراقبة اختيارية",NotificationManager.IMPORTANCE_LOW).apply{setSound(null,null);enableVibration(false);lockscreenVisibility=Notification.VISIBILITY_PRIVATE})
   val n=notice("جارٍ التحقق من الاتصال",null)
   if(Build.VERSION.SDK_INT>=29)startForeground(ID,n,ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)else startForeground(ID,n)
  }catch(_:Exception){stopSelf();return START_NOT_STICKY}
  running=true
  job=scope.launch{
   val end=SystemClock.elapsedRealtime()+MAX_MS
   var failures=0
   try{
    while(isActive&&SystemClock.elapsedRealtime()<end){
     if(Pro.uid!=owner||!NotificationManagerCompat.from(this@TitaniumMonitorService).areNotificationsEnabled())break
     try{
      val result=withTimeout(12000L){
       val me=Pro.me()
       if(me==null||me.id!=owner||!me.active||me.role !in setOf("admin","manager","printer")||(me.role!="admin"&&!Pro.pinStatus().clockedIn))return@withTimeout null
       val reads=mutableListOf<Pair<String,Int?>>()
       coroutineScope{
        val dtf=async{val board=loadPxBoard();val now=Instant.now()
         Pro.board().filter{it.active&&(me.role!="printer"||board.bindings.any{b->b.id==it.id&&b.operator==owner})}.mapNotNull{m->val card=board.card(m,now);if(card.activeJob)m.name to TitaniumRules.percent(card.reading?.progress) else null}}
        val eco=async{val data=Supa.client.postgrest.rpc("eco_board",buildJsonObject{}).decodeAs<JsonObject>()
         val now=Instant.now()
         (data["machines"] as? JsonArray)?.mapNotNull{raw->
          val m=raw as? JsonObject?:return@mapNotNull null
          val l=m["live"] as? JsonObject?:return@mapNotNull null
          fun text(o:JsonObject,k:String)=(o[k] as? JsonPrimitive)?.contentOrNull
          fun fresh(k:String)=TitaniumRules.currentAge(runCatching{Duration.between(Instant.parse(text(l,k)),now).seconds}.getOrNull())
          if(text(l,"connection")=="connected"&&text(l,"activity") in setOf("printing","paused")&&fresh("read_at")&&fresh("updated_at"))(text(m,"name")?:"Eco") to TitaniumRules.percent(text(l,"progress")?.toDoubleOrNull()) else null
         }.orEmpty()}
        reads.addAll(dtf.await());reads.addAll(eco.await())
       }
       reads.toList()
      }?:break
      if(Pro.uid!=owner)break
      failures=0
      val first=result.firstOrNull()
      val label=when{first==null->"لا توجد طبعة نشطة مؤكدة";result.size==1->first.first+" · "+(first.second?.let{"$it%"}?:"النسبة غير مؤكدة");else->"${result.size} آلات نشطة · "+first.first}
      update(label,if(result.size==1)first?.second else null)
     }catch(e:TimeoutCancellationException){failures++;update("القراءة غير حديثة · جارٍ التحقق",null)}
      catch(e:CancellationException){throw e}
      catch(_:Exception){failures++;update("تعذّر تحديث القراءة",null)}
     if(failures>=3)break
     delay(15000L)
    }
   }finally{stopSelf()}
  }
  return START_NOT_STICKY
 }
 private fun notice(text:String,pct:Int?):Notification{
  val open=PendingIntent.getActivity(this,ID,Intent(this,ProActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  val stop=PendingIntent.getService(this,ID+1,Intent(this,TitaniumMonitorService::class.java).setAction(STOP),PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  val b=NotificationCompat.Builder(this,CHANNEL).setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle("NEXUS · مراقبة الطباعة").setContentText(text)
   .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setOngoing(true).setSilent(true).setOnlyAlertOnce(true).setContentIntent(open).addAction(android.R.drawable.ic_menu_close_clear_cancel,"إيقاف",stop).setShowWhen(false)
  if(pct!=null)b.setProgress(100,pct,false)
  return b.build()
 }
 private fun update(text:String,pct:Int?){try{NotificationManagerCompat.from(this).notify(ID,notice(text,pct))}catch(_:SecurityException){stopSelf()}}
 override fun onTaskRemoved(rootIntent:Intent?){stopSelf();super.onTaskRemoved(rootIntent)}
 override fun onTimeout(startId:Int,fgsType:Int){stopSelf()}
 override fun onDestroy(){job?.cancel();scope.cancel();running=false;stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy()}
}
