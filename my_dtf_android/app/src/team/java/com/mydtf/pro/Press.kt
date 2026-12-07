package com.mydtf.pro
import androidx.compose.runtime.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.ui.Modifier
import com.mydtf.client.data.friendlyError
import com.mydtf.client.ui.components.*
import com.mydtf.client.ui.theme.Lux
import kotlinx.coroutines.launch
import kotlinx.coroutines.delay
import kotlinx.coroutines.CancellationException
import java.util.UUID
@Composable fun PressScreen(){
 val scope=rememberCoroutineScope();var queue by remember{mutableStateOf<List<ManualPress>>(emptyList())};var busy by remember{mutableStateOf(false)};var err by remember{mutableStateOf("")}
 val pending=remember{mutableMapOf<String,Pair<Int,String>>()}
 suspend fun load(){try{queue=ManualApi.queue()}catch(e:CancellationException){throw e}catch(e:Exception){err=friendlyError(e)}}
 LaunchedEffect(Unit){while(true){load();delay(15000)}}
 ManualPage{
  Text("محطة الضغط",style=MaterialTheme.typography.titleLarge)
  if(queue.isEmpty())Text("لا توجد طلبيات تنتظر الضغط")
  queue.forEach{o->key(o.id){var qty by remember{mutableStateOf("1")}
   LuxCard(Modifier.fillMaxWidth()){Text("MD"+o.code+" · "+o.promised.orEmpty().take(10));o.items.forEach{x->Text(x.productName+" · "+x.variantName+" · "+x.quantity)}
    Text(when(o.status){"new","in_design"->"عند المصمم";"ready_to_print"->"تنتظر الطباعة";"printing"->"قيد الطباعة";else->if(!o.printReady)"بانتظار تأكيد كل الملفات" else if(!o.received)"جاهزة لجلب DTF" else "قيد الضغط"},color=Lux.GoldLight)
    Text("تم الضغط: "+o.done+"/"+o.total)
    LinearProgressIndicator(progress={if(o.total>0)o.done.toFloat()/o.total else 0f},modifier=Modifier.fillMaxWidth())
    if(o.printReady&&!o.received)GoldButton("تأكيد استلام DTF من الطابع",{if(!busy){busy=true;scope.launch{try{ManualApi.receive(o.id);load()}catch(e:CancellationException){throw e}catch(e:Exception){err=friendlyError(e)}finally{busy=false}}}},enabled=!busy,modifier=Modifier.fillMaxWidth())
    if(o.printReady&&o.received){LuxField(qty,{qty=it},"عدد القطع")
    GoldButton("ضغطت القطع",{if(!busy){busy=true;scope.launch{try{val n=qty.toInt();require(n in 1..(o.total-o.done)){"عدد غير صحيح"};val req=pending.getOrPut(o.id){n to UUID.randomUUID().toString()};require(req.first==n){"أعد محاولة الكمية السابقة"};ManualApi.press(o.id,n,req.second);pending.remove(o.id);load()}catch(e:CancellationException){throw e}catch(e:Exception){err=friendlyError(e)}finally{busy=false}}}},enabled=!busy,modifier=Modifier.fillMaxWidth())}
   }
  }}
  if(err.isNotEmpty())Text(err,color=Lux.Danger)
 }
}

@Composable fun ManualPrintReleaseCard(tick:Int){
 val scope=rememberCoroutineScope();var rows by remember{mutableStateOf<List<ManualPress>>(emptyList())};var err by remember{mutableStateOf("")};var busy by remember{mutableStateOf(false)}
 LaunchedEffect(tick){try{rows=ManualApi.pendingPrints()}catch(e:CancellationException){throw e}catch(e:Exception){err=friendlyError(e)}}
 rows.forEach{o->var confirm by remember(o.id){mutableStateOf(false)}
 LuxCard(Modifier.fillMaxWidth()){Text("MD"+o.code+" — تأكيد انتهاء الطباعة");GoldButton("كل الملفات مطبوعة",{confirm=true},enabled=!busy,modifier=Modifier.fillMaxWidth())}
 if(confirm)AlertDialog(onDismissRequest={confirm=false},title={Text("هل انتهت جميع الملفات؟")},confirmButton={TextButton(onClick={confirm=false;busy=true;scope.launch{try{ManualApi.confirmPrint(o.id);rows=ManualApi.pendingPrints()}catch(e:CancellationException){throw e}catch(e:Exception){err=friendlyError(e)}finally{busy=false}}}){Text("تأكيد")}},dismissButton={TextButton(onClick={confirm=false}){Text("إلغاء")}})
 }
 if(err.isNotEmpty())Text(err,color=Lux.Danger)
}
