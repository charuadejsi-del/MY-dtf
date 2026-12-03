package com.mydtf.pro
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Print
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.mydtf.client.data.Supa
import com.mydtf.client.ui.components.bouncyClick
import com.mydtf.client.ui.components.motionEnabled
import com.mydtf.client.ui.theme.Lux
import io.github.jan.supabase.postgrest.postgrest
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.serialization.json.*
import java.time.Instant
import java.time.Duration
import java.util.Locale

private data class IslandMachine(val name:String,val state:String,val job:String?,val progress:Double?,val printed:Double?,val planned:Double?,val eco:Boolean,val reliable:Boolean)
private fun JsonObject.string(k:String)=(get(k) as? JsonPrimitive)?.contentOrNull
private fun JsonObject.number(k:String)=string(k)?.toDoubleOrNull()?.takeIf{it.isFinite()&&it>=0}
private fun fresh(s:String?,now:Instant)=runCatching{Duration.between(Instant.parse(s),now).seconds in -15L..45L}.getOrDefault(false)
private fun meters(n:Double?)=n?.takeIf{it.isFinite()&&it>=0}?.let{String.format(Locale.US,"%.2f م",it)}?:"—"
private fun IslandMachine.active()=state in setOf("printing","paused")
private fun status(s:String)=when(s){"printing"->"تطبع الآن";"paused"->"متوقفة مؤقتاً";"idle"->"لا تطبع";"error"->"خطأ";"disconnected"->"غير متصلة";else->"غير مؤكدة"}
private fun tone(s:String)=when(s){"printing"->Lux.Success;"error","disconnected"->Lux.Danger;"paused"->Lux.GoldLight;else->Lux.Muted}

@Composable
internal fun TitaniumIsland(vm:ProViewModel,onMachine:(Boolean)->Unit){
    var expanded by remember{mutableStateOf(false)}
    var eco by remember(vm.me?.id){mutableStateOf<List<JsonObject>>(emptyList())}
    var ecoFetched by remember(vm.me?.id){mutableStateOf<Instant?>(null)}
    var ecoError by remember(vm.me?.id){mutableStateOf(false)}
    val enabled=vm.foreground&&vm.authReady&&vm.role in setOf("admin","manager","printer")
    LaunchedEffect(enabled,vm.me?.id){
        if(!enabled){eco=emptyList();ecoFetched=null;return@LaunchedEffect}
        while(isActive){
            try{
                val data=Supa.client.postgrest.rpc("eco_board",buildJsonObject{}).decodeAs<JsonObject>()
                eco=(data["machines"] as? JsonArray)?.mapNotNull{it as? JsonObject}.orEmpty()
                ecoFetched=Instant.now();ecoError=false
            }catch(e:CancellationException){throw e}catch(_:Exception){ecoError=true}
            delay(15000)
        }
    }
    if(!enabled)return
    val dtf=vm.board.filter{m->vm.role!="printer"||vm.pxBoard.bindings.any{it.id==m.id&&it.operator==vm.me?.id}}.mapNotNull{m->
        val card=vm.pxCard(m)?:return@mapNotNull null
        val r=card.reading
        IslandMachine(m.name,card.state,if(card.activeJob)r?.job else null,if(card.activeJob)r?.progress?.takeIf{it.isFinite()&&it in 0.0..100.0} else null,if(card.activeJob)r?.printed else null,if(card.activeJob)r?.planned else null,false,r?.liveQuality=="consistent")
    }
    val now=vm.pxNow
    val ecoRecent=!ecoError&&ecoFetched?.let{Duration.between(it,now).seconds in -5L..30L}==true
    val es=eco.map{m->
        val l=m["live"] as? JsonObject
        val s=if(!ecoRecent||l==null||!fresh(l.string("read_at"),now)||!fresh(l.string("updated_at"),now))"stale" else if(l.string("connection")=="disconnected")"disconnected" else if(l.string("connection")=="connected")l.string("activity")?:"unknown" else "unknown"
        val active=s in setOf("printing","paused")
        IslandMachine(m.string("name")?:"Eco-Solvent",s,if(active)l?.string("job_name") else null,if(active)l?.number("progress")?.takeIf{it<=100} else null,if(active)l?.number("printed_m") else null,if(active)l?.number("planned_m") else null,true,l?.string("quality")=="consistent")
    }
    val machines=dtf+es
    val first=machines.firstOrNull{it.active()}?:machines.firstOrNull{it.state=="error"||it.state=="disconnected"}?:machines.firstOrNull()
    val shape=RoundedCornerShape(if(expanded)22.dp else 30.dp)
    val motion=motionEnabled()
    Column(Modifier.fillMaxWidth().padding(horizontal=12.dp,vertical=4.dp).background(if(Lux.isAdminLight)Lux.Surface2 else Lux.Night,shape).border(1.dp,(first?.let{tone(it.state)}?:Lux.outline).copy(alpha=.5f),shape)){
        Row(Modifier.fillMaxWidth().bouncyClick{expanded=!expanded}.padding(horizontal=14.dp,vertical=9.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(9.dp)){
            Icon(Icons.Rounded.Print,null,tint=first?.let{tone(it.state)}?:Lux.Muted)
            Column(Modifier.weight(1f)){
                Text(first?.job?:first?.name?:"جزيرة الطباعة",fontWeight=FontWeight.Bold,maxLines=1,overflow=TextOverflow.Ellipsis,style=MaterialTheme.typography.titleSmall)
                Text(if(first==null)"بانتظار بيانات حديثة" else first.name+" · "+status(first.state)+(if(machines.count{it.active()}>1)" · "+machines.count{it.active()}+" آلات" else ""),color=first?.let{tone(it.state)}?:Lux.Muted,maxLines=1,overflow=TextOverflow.Ellipsis,style=MaterialTheme.typography.labelSmall)
            }
            first?.progress?.let{Text("${it.toInt()}%",fontWeight=FontWeight.Bold,color=tone(first.state))}
            Text(if(expanded)"−" else "+",color=Lux.GoldLight)
        }
        AnimatedVisibility(expanded,enter=if(motion)androidx.compose.animation.expandVertically()+androidx.compose.animation.fadeIn() else androidx.compose.animation.EnterTransition.None,exit=if(motion)androidx.compose.animation.shrinkVertically()+androidx.compose.animation.fadeOut() else androidx.compose.animation.ExitTransition.None){
            Column(Modifier.padding(horizontal=12.dp,vertical=6.dp),verticalArrangement=Arrangement.spacedBy(6.dp)){
                machines.forEach{m->Row(Modifier.fillMaxWidth().bouncyClick{onMachine(m.eco)}.padding(vertical=5.dp),verticalAlignment=Alignment.CenterVertically){
                    Column(Modifier.weight(1f)){
                        Text(m.name+" · "+status(m.state),color=tone(m.state),fontWeight=FontWeight.Bold)
                        if(m.active()){
                            Text(m.job?:"اسم الملف غير متاح",maxLines=1,overflow=TextOverflow.Ellipsis,style=MaterialTheme.typography.bodySmall)
                            val remaining=if(m.reliable)pxRemaining(m.planned,m.printed) else null
                            Text("المطبوع "+meters(m.printed)+" · المتبقي "+meters(remaining),style=MaterialTheme.typography.labelSmall,color=Lux.Muted)
                            m.progress?.let{LinearProgressIndicator(progress={it.toFloat()/100f},modifier=Modifier.fillMaxWidth().padding(vertical=3.dp),color=tone(m.state))}
                        }
                    }
                    Text("›",color=Lux.GoldLight)
                }}
                if(ecoError)Text("تعذّر تحديث Eco-Solvent",color=Lux.Muted,style=MaterialTheme.typography.labelSmall)
                if(machines.isEmpty())Text("لا توجد آلات مرتبطة بحسابك",color=Lux.Muted)
                Text("قراءة فقط · لا تتحكم في الطابعة",color=Lux.Muted,style=MaterialTheme.typography.labelSmall)
            }
        }
    }
}
