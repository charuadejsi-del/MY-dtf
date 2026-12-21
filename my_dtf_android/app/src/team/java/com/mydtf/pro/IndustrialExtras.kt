package com.mydtf.pro

import com.mydtf.client.ui.components.LiquidAlertDialog
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.mydtf.client.data.Supa
import com.mydtf.client.data.friendlyError
import com.mydtf.client.ui.components.*
import com.mydtf.client.ui.theme.Lux
import io.github.jan.supabase.postgrest.from
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.postgrest.query.Columns
import io.github.jan.supabase.postgrest.query.Order as SortOrder
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerialName
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.io.ByteArrayOutputStream
import java.time.LocalDate
import java.time.ZoneId

@Serializable private data class PreviewRow(@SerialName("jpeg_base64")val jpeg:String)
@Serializable private data class MaintenanceRow(val id:String,val title:String,@SerialName("due_date")val due:String,@SerialName("done_at")val done:String?=null,@SerialName("done_note")val note:String?=null)
private suspend fun preparePreview(context:android.content.Context,uri:Uri):String=withContext(Dispatchers.IO){
    val resolver=context.contentResolver
    val bounds=BitmapFactory.Options().apply{inJustDecodeBounds=true}
    resolver.openInputStream(uri)?.use{BitmapFactory.decodeStream(it,null,bounds)}
    require(bounds.outWidth>0&&bounds.outHeight>0&&bounds.outWidth<=40000&&bounds.outHeight<=40000){"صورة غير صالحة"}
    var sample=1
    while(maxOf(bounds.outWidth,bounds.outHeight)/sample>1440)sample*=2
    val bitmap=resolver.openInputStream(uri)?.use{BitmapFactory.decodeStream(it,null,BitmapFactory.Options().apply{inSampleSize=sample})}?:error("تعذر قراءة الصورة")
    val scale=minOf(1f,720f/maxOf(bitmap.width,bitmap.height))
    val scaled=if(scale<1f)Bitmap.createScaledBitmap(bitmap,(bitmap.width*scale).toInt().coerceAtLeast(1),(bitmap.height*scale).toInt().coerceAtLeast(1),true) else bitmap
    try{
      var bytes=ByteArray(0)
      for(quality in listOf(80,65,45,30)){
        val out=ByteArrayOutputStream();scaled.compress(Bitmap.CompressFormat.JPEG,quality,out);bytes=out.toByteArray()
        if(bytes.size<=250000)break
      }
      require(bytes.size<=250000){"الصورة كبيرة جداً"}
      Base64.encodeToString(bytes,Base64.NO_WRAP)
    } finally{if(scaled!==bitmap)scaled.recycle();bitmap.recycle()}
}

@Composable internal fun IndustrialPreview(vm:ProViewModel,m:Machine,px:PxCard){
 val run=px.reading?.liveRunKey
 val ctx=LocalContext.current
 val scope=rememberCoroutineScope()
 var bitmap by remember(m.id,run){mutableStateOf<Bitmap?>(null)}
 var error by remember(m.id,run){mutableStateOf<String?>(null)}
 var pendingRun by remember{mutableStateOf<String?>(null)}
 var busy by remember{mutableStateOf(false)}
 var confirm by remember{mutableStateOf(false)}
 var refresh by remember{mutableIntStateOf(0)}
 val launcher=rememberLauncherForActivityResult(ActivityResultContracts.GetContent()){uri->
    val target=pendingRun
    pendingRun=null
    if(uri!=null&&target!=null){
      busy=true
      scope.launch{
        try{
          val encoded=preparePreview(ctx,uri)
          Supa.client.postgrest.rpc("dtf_industrial_attach_preview",buildJsonObject{put("p_machine",m.id);put("p_run",target);put("p_jpeg",encoded)})
          refresh++;error=null
        }catch(e:CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}finally{busy=false}
      }
    }
 }
 LaunchedEffect(m.id,run,px.activeJob,refresh,vm.authReady){
   bitmap=null
   if(run==null||!px.activeJob||!vm.authReady)return@LaunchedEffect
   while(isActive){
     try{
       val row=Supa.client.from("dtf_industrial_previews").select(columns=Columns.list("jpeg_base64")){filter{eq("machine_id",m.id);eq("run_key",run)};limit(1L)}.decodeList<PreviewRow>().firstOrNull()
       bitmap=withContext(Dispatchers.Default){row?.jpeg?.let{val b=Base64.decode(it,Base64.DEFAULT);BitmapFactory.decodeByteArray(b,0,b.size)}}
       error=null
     }catch(e:CancellationException){throw e}catch(e:Exception){bitmap=null;error=friendlyError(e)}
     delay(30000L)   // aperçu JPEG : lourd
   }
 }
 if(run==null){Text("معاينة التصميم تتطلب تحديث قارئ PrintExp على الكمبيوتر.",color=Lux.Muted,style=MaterialTheme.typography.bodySmall);return}
 bitmap?.let{Image(it.asImageBitmap(),"معاينة التصميم المرفقة من الإدارة",Modifier.fillMaxWidth().heightIn(max=240.dp),contentScale=ContentScale.Fit)}
 Text(if(bitmap!=null)"معاينة أرفقتها الإدارة لهذه الطبعة؛ ليست صورة مستخرجة من ملف PRN." else "لا توجد معاينة مؤكدة مرفقة لهذه الطبعة.",color=Lux.Muted,style=MaterialTheme.typography.bodySmall)
 if(vm.isMgr)GoldButton("إرفاق صورة التصميم الحالي",enabled=!busy&&vm.authReady&&px.activeJob,loading=busy,modifier=Modifier.fillMaxWidth(),onClick={confirm=true})
 error?.let{Text(it,color=Lux.Danger,style=MaterialTheme.typography.bodySmall)}
 if(confirm)LiquidAlertDialog(onDismissRequest={confirm=false},title={Text("إرفاق معاينة")},text={Text("اختر صورة التصميم المطابق للملف الجاري فقط. ستظهر للعامل المسؤول عن هذه الآلة حتى انتهاء الطبعة.")},confirmButton={TextButton(onClick={confirm=false;pendingRun=run;launcher.launch("image/*")}){Text("اختيار الصورة")}},dismissButton={TextButton(onClick={confirm=false}){Text("إلغاء")}})
}

@Composable internal fun IndustrialMaintenance(vm:ProViewModel,m:Machine){
 var expanded by remember(m.id){mutableStateOf(false)}
 var rows by remember(m.id){mutableStateOf<List<MaintenanceRow>?>(null)}
 var error by remember(m.id){mutableStateOf<String?>(null)}
 var reload by remember{mutableIntStateOf(0)}
 var title by remember(m.id){mutableStateOf("")}
 var date by remember(m.id){mutableStateOf(LocalDate.now(ZoneId.of("Africa/Algiers")).plusDays(1).toString())}
 var selected by remember(m.id){mutableStateOf<MaintenanceRow?>(null)}
 var note by remember{mutableStateOf("")}
 LaunchedEffect(m.id,expanded,reload,vm.authReady){
  if(!expanded||!vm.authReady)return@LaunchedEffect
  try{rows=Supa.client.from("dtf_industrial_maintenance").select{filter{eq("machine_id",m.id)};order("due_date",SortOrder.ASCENDING);limit(100L)}.decodeList();error=null}catch(e:CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}
 }
 GoldButton(if(expanded)"إخفاء جدول الصيانة" else "جدول الصيانة والتنظيف",modifier=Modifier.fillMaxWidth(),onClick={expanded=!expanded})
 if(expanded){
  LuxCard(Modifier.fillMaxWidth()){
    SectionTitle("Maintenance Planner")
    if(vm.isMgr){
      LuxField(title,{title=it.take(120)},"المهمة (تنظيف، صيانة...)")
      LuxField(date,{date=it},"التاريخ YYYY-MM-DD")
      val due=runCatching{LocalDate.parse(date)}.getOrNull()
      val valid=due!=null&&due>=LocalDate.now(ZoneId.of("Africa/Algiers"))
      GoldButton("جدولة المهمة",enabled=title.isNotBlank()&&valid&&!vm.busy&&vm.authReady,modifier=Modifier.fillMaxWidth(),onClick={vm.act(onDone={e->error=e;if(e==null){title="";reload++}}){Supa.client.postgrest.rpc("dtf_industrial_schedule",buildJsonObject{put("p_machine",m.id);put("p_title",title.trim());put("p_date",date)})}})
    }
    if(rows==null)Text("بانتظار البيانات") else if(rows!!.isEmpty())Text("لا توجد مهام صيانة")
    val today=LocalDate.now(ZoneId.of("Africa/Algiers"))
    rows.orEmpty().sortedWith(compareBy<MaintenanceRow>{it.done!=null}.thenBy{it.due}).take(30).forEach{task->
       HorizontalDivider(color=Lux.Surface2)
       Text(task.title,fontWeight=FontWeight.Bold)
       Text(task.due+" · "+(if(task.done!=null)"مكتملة" else if(task.due<today.toString())"متأخرة" else "مجدولة"),color=if(task.done!=null)Lux.Success else if(task.due<today.toString())Lux.Danger else Lux.GoldLight)
       if(task.done==null&&vm.authReady)TextButton(onClick={selected=task;note=""}){Text("تأكيد إنجاز الصيانة")} else task.note?.takeIf{it.isNotBlank()}?.let{Text(it,color=Lux.Muted)}
    }
    error?.let{Text(it,color=Lux.Danger)}
    TextButton(onClick={reload++}){Text("تحديث الجدول")}
  }
 }
 selected?.let{task->LiquidAlertDialog(onDismissRequest={selected=null},title={Text("إنجاز: "+task.title)},text={LuxField(note,{note=it.take(500)},"ملاحظات العمل (اختياري)")},confirmButton={TextButton(onClick={selected=null;vm.act(onDone={e->error=e;reload++}){Supa.client.postgrest.rpc("dtf_industrial_maintenance_done",buildJsonObject{put("p_id",task.id);put("p_note",note)})}}){Text("تأكيد")}},dismissButton={TextButton(onClick={selected=null}){Text("إلغاء")}})}
}
