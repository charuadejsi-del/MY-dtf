package com.mydtf.pro
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.theme.Lux
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.json.*
private fun JsonObject.s(k:String)=(get(k) as? JsonPrimitive)?.contentOrNull.orEmpty()
private fun JsonObject.obj(k:String)=get(k) as? JsonObject
private fun JsonObject.arr(k:String)=(get(k) as? JsonArray).orEmpty().mapNotNull{it as? JsonObject}
private fun JsonObject.n(k:String)=s(k).toBigDecimalOrNull()
@Composable internal fun SharedProductionCard(vm:ProViewModel){
 var days by remember{mutableStateOf(7)}
 var rows by remember{mutableStateOf<List<JsonObject>>(emptyList())}
 var error by remember{mutableStateOf(false)}
 LaunchedEffect(vm.authReady,vm.tick,days){if(vm.authReady)try{rows=(Pro.rpcJson("dtf_switch_production",buildJsonObject{put("p_days",days)}) as? JsonArray).orEmpty().mapNotNull{it as? JsonObject};error=false}catch(e:CancellationException){throw e}catch(_:Exception){error=true}}
 val segments=rows.flatMap{it.obj("allocation")?.arr("segments").orEmpty()}
 var onlyReview by remember{mutableStateOf(false)}
 val closed=remember{mutableStateMapOf<String,Boolean>()}
 val reviewCount=rows.count{it.obj("allocation")?.s("review")=="true"}
 val shown=(if(onlyReview)rows.filter{it.obj("allocation")?.s("review")=="true"} else rows).take(60)
 LuxCard(Modifier.fillMaxWidth()){
  Text("NEXUS LIVE HANDOVER X",color=Lux.GoldLight)
  Text("الإنتاج المشترك",style=MaterialTheme.typography.titleLarge)
  Row(horizontalArrangement=Arrangement.spacedBy(5.dp)){listOf(1,7,30).forEach{n->FilterChip(selected=days==n,onClick={days=n},label={Text(if(n==1)"اليوم" else "$n أيام")})}}
  if(error)Text("تعذر تحميل سجل الإنتاج",color=Lux.Danger)
  Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(10.dp)){
   SummaryStat(segments.mapNotNull{it.n("meters")}.fold(java.math.BigDecimal.ZERO){a,b->a+b}.setScale(2,java.math.RoundingMode.HALF_UP).toPlainString()+" م","الأمتار المقروءة",Modifier.weight(1f))
   SummaryStat(reviewCount.toString(),if(onlyReview)"عرض الكل" else "تحتاج مراجعة المدير",Modifier.weight(1f),warn=reviewCount>0,selected=onlyReview,onClick=if(reviewCount>0||onlyReview)({onlyReview=!onlyReview}) else null)
  }
  shown.groupBy{it.s("machine_name").ifBlank{"آلة غير محددة"}}.forEach{(machine,list)->
   val shut=closed[machine]==true
   Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Lux.Surface).border(1.dp,Lux.outline,RoundedCornerShape(16.dp))){
    Row(Modifier.fillMaxWidth().clickable{closed[machine]=!shut}.padding(horizontal=14.dp,vertical=12.dp),verticalAlignment=Alignment.CenterVertically){
     Text(machine,color=Lux.Ivory,fontWeight=FontWeight.Bold,modifier=Modifier.weight(1f))
     val rv=list.count{it.obj("allocation")?.s("review")=="true"}
     Text("${list.size} طبعة"+if(rv>0)" · $rv مراجعة" else "",color=Lux.Muted,fontSize=12.sp)
     Text(if(shut)" ◂" else " ▾",color=Lux.Muted)
    }
    if(!shut)list.forEach{r->
     HorizontalDivider(color=Lux.outline)
     val a=r.obj("allocation");val review=a?.s("review")=="true"
     val total=a?.arr("segments").orEmpty().mapNotNull{it.n("meters")}.fold(java.math.BigDecimal.ZERO){x,y->x+y}
     Column(Modifier.fillMaxWidth().padding(horizontal=14.dp,vertical=10.dp),verticalArrangement=Arrangement.spacedBy(5.dp)){
      Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
       FileTitle(r.s("job_name"),Modifier.weight(1f),size=14)
       if(review)StatusBadge("مراجعة","warn") else Text(total.stripTrailingZeros().toPlainString()+" م",color=Lux.GoldLight,fontWeight=FontWeight.Bold)
      }
      if(!review)a?.arr("segments").orEmpty().forEach{v->
       Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
        val who=if(vm.role=="printer")"مساهمتك" else if(v.s("worker_id").isBlank())"دون عامل" else "عامل مسجل"
        StatusBadge(who,if(v.s("worker_id").isBlank()&&vm.role!="printer")"gray" else "ok")
        Text(v.s("from_m")+" → "+v.s("to_m")+" م",color=Lux.Muted,fontSize=12.sp)
       }
      }
      if(a?.s("quality_review")=="true")StatusBadge("توزيع الجودة يحتاج مراجعة","warn")
     }
    }
   }
  }
  if(shown.isEmpty()&&!error)Text(if(onlyReview)"لا توجد طبعات تحتاج مراجعة" else "لا توجد طبعات مشتركة بعد",color=Lux.Muted)
 }
}
