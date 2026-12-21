package com.mydtf.client.ui.order

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.mydtf.client.data.Repo
import com.mydtf.client.data.friendlyError
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.theme.Lux
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.json.*

@Composable
internal fun OrderRecoveryCard(orderId:String,onAvailable:(Boolean)->Unit,onDone:()->Unit){
    var manifest by remember(orderId){mutableStateOf<JsonObject?>(null)}
    var loading by remember(orderId){mutableStateOf(true)}
    var error by remember(orderId){mutableStateOf<String?>(null)}
    var selected by remember(orderId){mutableStateOf<Map<String,Uri>>(emptyMap())}
    var activeSlot by remember(orderId){mutableStateOf<String?>(null)}
    var confirmed by remember(orderId){mutableStateOf(false)}
    var busy by remember(orderId){mutableStateOf(false)}
    var progress by remember(orderId){mutableStateOf(0f)}
    val context=LocalContext.current
    val scope=rememberCoroutineScope()
    suspend fun load(){
        loading=true
        try{manifest=Repo.resumeOrderManifest(orderId);onAvailable(manifest!=null);error=null}
        catch(e:CancellationException){throw e}
        catch(e:Exception){error=friendlyError(e)}
        finally{loading=false}
    }
    LaunchedEffect(orderId){load()}
    val picker=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()){uri->
        val slot=activeSlot
        if(slot!=null&&uri!=null){selected=selected+(slot to uri);confirmed=false}
        activeSlot=null
    }
    val m=manifest
    if(m==null){
        if(loading)Text("التحقق من اكتمال ملفات الطلبية…",color=Lux.Muted)
        else if(error!=null)LuxCard(Modifier.fillMaxWidth()){
            Text(error.orEmpty(),color=Lux.Danger)
            TextButton(onClick={scope.launch{load()}}){Text("إعادة التحقق")}
        }
        return
    }
    val files=(m["files"] as? JsonArray).orEmpty().map{it.jsonObject}
    val duplicates=(m["duplicate_codes"] as? JsonArray).orEmpty().map{it.jsonPrimitive.content}
    val ready=files.isNotEmpty()&&files.all{it["uploaded"]?.jsonPrimitive?.booleanOrNull==true||selected.containsKey(it.getValue("slot").jsonPrimitive.content)}
    LuxCard(Modifier.fillMaxWidth(),highlight=true){
        Text("استكمال ملفات الطلبية",style=MaterialTheme.typography.titleLarge,color=Lux.GoldLight)
        Text("اختر الملفات الأصلية الناقصة فقط. يبقى رقم الطلبية كما هو.",color=Lux.Muted)
        if(duplicates.isNotEmpty())Text("مسودات أخرى بنفس قائمة الملفات: "+duplicates.joinToString("، "){"MD"+it}+". استكمل طلبية واحدة فقط بعد التأكد من الورشة.",color=Lux.Danger)
        files.forEach{f->
            val slot=f.getValue("slot").jsonPrimitive.content
            val name=f.getValue("name").jsonPrimitive.content
            val size=f.getValue("size").jsonPrimitive.content.toLongOrNull()?:0L
            Text(name,style=MaterialTheme.typography.bodyMedium)
            Text("%.1f MB".format(size/1000000.0)+" · "+f["w"]?.jsonPrimitive?.content+" × "+f["h"]?.jsonPrimitive?.content+" cm · ×"+f["q"]?.jsonPrimitive?.content,color=Lux.Muted)
            if(f["uploaded"]?.jsonPrimitive?.booleanOrNull==true)Text("تم تسجيل الملف",color=Lux.Success)
            else TextButton(enabled=!busy,onClick={activeSlot=slot;picker.launch(arrayOf("*/*"))}){
                Text(if(selected.containsKey(slot))"تم الاختيار — تغيير الملف" else "اختر الملف الأصلي")
            }
        }
        Row(verticalAlignment=Alignment.CenterVertically){
            Checkbox(checked=confirmed,onCheckedChange={confirmed=it},enabled=!busy)
            Text("أوافق على السعر والخيارات المحفوظة. إذا كانت هناك خيارات أو قسيمة غير محفوظة، أتواصل مع الورشة قبل الإرسال.",style=MaterialTheme.typography.bodySmall)
        }
        if(busy){
            LinearProgressIndicator(progress={progress},modifier=Modifier.fillMaxWidth())
            Text("${(progress*100).toInt()}% — لا تغلق التطبيق حتى يكتمل الإرسال")
        }
        Button(enabled=ready&&confirmed&&!busy&&!loading,onClick={
            busy=true;error=null;progress=0f
            scope.launch{
                try{
                    Repo.resumeSingleOrder(orderId,selected,context.contentResolver){_,_,fraction->progress=fraction.toFloat().coerceIn(0f,0.99f)}
                    manifest=null;onAvailable(false);onDone()
                }catch(e:CancellationException){throw e}
                catch(e:Exception){val reason=friendlyError(e);load();error=reason}
                finally{busy=false}
            }
        },modifier=Modifier.fillMaxWidth()){Text(if(busy)"جارٍ إرسال الملفات…" else "استكمال وإرسال نفس الطلبية")}
        error?.let{Text(it,color=Lux.Danger)}
    }
}
