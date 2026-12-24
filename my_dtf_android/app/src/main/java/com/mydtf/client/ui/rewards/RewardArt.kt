package com.mydtf.client.ui.rewards

import com.mydtf.core.tr
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import com.mydtf.client.ui.components.clientLiquidRim
import com.mydtf.client.ui.components.clientLiquidFinish
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.unit.dp
import kotlinx.serialization.json.*
private val ink=Color(0xff102b20)
private val pale=Color(0xffb1e5c4)
private val mint=Color(0xffe4f5eb)
private fun JsonObject?.v(k:String)=this?.get(k)?.jsonPrimitive?.contentOrNull
@Composable
internal fun RewardChest(modifier:Modifier=Modifier,openFraction:Float=0f){
 Canvas(modifier){
    val w=size.width; val h=size.height
    fun p(x:Float,y:Float)=Offset(x*w,y*h)
    fun poly(vararg points:Pair<Float,Float>)=Path().apply{points.forEachIndexed{i,a->if(i==0)moveTo(a.first*w,a.second*h) else lineTo(a.first*w,a.second*h)};close()}
    drawOval(Color.Black.copy(alpha=.25f),p(.09f,.85f),Size(w*.83f,h*.09f))
    val f=openFraction.coerceIn(0f,1f)
    if(f>0f){
        drawCircle(pale.copy(alpha=.15f*f),w*.29f,p(.50f,.34f))
        drawPath(poly(.12f to .36f,.25f to .26f,.78f to .26f,.9f to .31f,.78f to .44f,.12f to .44f),Color(0xff082a1b))
        for(i in 0..6){
            val angle=(i*38.0+158.0)*kotlin.math.PI/180
            val origin=p(.50f,.35f)
            val end=Offset(origin.x+(kotlin.math.cos(angle)*w*.38*f).toFloat(),origin.y+(kotlin.math.sin(angle)*h*.32*f).toFloat())
            drawLine(pale.copy(alpha=.8f*f),origin,end,w*.012f)
            drawCircle(mint.copy(alpha=f),w*.018f,end)
        }
    }
    drawPath(poly(.12f to (.36f-.20f*f),.25f to (.17f-.10f*f),.77f to (.17f-.10f*f),.9f to (.31f-.20f*f),.78f to (.44f-.22f*f),.12f to (.44f-.22f*f)),Color(0xff70be93))
    drawPath(poly(.12f to .36f,.78f to .36f,.78f to .86f,.22f to .86f,.12f to .78f),Brush.verticalGradient(listOf(Color(0xff358960),Color(0xff185737)),h*.36f,h*.86f))
    drawPath(poly(.78f to .36f,.9f to .31f,.9f to .77f,.78f to .86f),Color(0xff103e2a))
    drawRoundRect(pale.copy(alpha=.82f),p(.21f,.36f),Size(w*.06f,h*.5f),CornerRadius(w*.01f))
    drawRoundRect(pale.copy(alpha=.82f),p(.65f,.36f),Size(w*.06f,h*.5f),CornerRadius(w*.01f))
    drawRoundRect(pale,p(.12f,.43f),Size(w*.66f,h*.055f),CornerRadius(w*.01f))
    drawRoundRect(mint,p(.36f,.41f),Size(w*.20f,h*.20f),CornerRadius(w*.035f))
    drawCircle(ink,w*.028f,p(.46f,.48f));drawRoundRect(ink,p(.445f,.49f),Size(w*.03f,h*.065f),CornerRadius(w*.01f))
    drawLine(pale,p(.07f,.08f),p(.07f,.20f),w*.016f);drawLine(pale,p(.02f,.14f),p(.12f,.14f),w*.016f)
    drawLine(pale,p(.91f,.03f),p(.91f,.15f),w*.016f);drawLine(pale,p(.86f,.09f),p(.96f,.09f),w*.016f)
 }
}
@Composable
internal fun RewardHomeCard(d:JsonObject?,onClick:()->Unit){
 val target=d.v("target")?.toIntOrNull()?.coerceAtLeast(1)?:30
 val progress=d.v("progress")?.toIntOrNull()?.coerceIn(0,target)?:0
 val active=d.v("enabled")=="true"
 Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(Brush.horizontalGradient(listOf(ink,Color(0xff245d40)))).border(1.dp,clientLiquidRim(true),RoundedCornerShape(22.dp)).clientLiquidFinish(true).clickable(onClick=onClick).padding(16.dp),verticalAlignment=Alignment.CenterVertically){
  Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(5.dp)){
   Text("NEXUS REWARDS",color=pale,style=MaterialTheme.typography.labelSmall)
   Text(tr("مكافآتك تبدأ هنا"),color=mint,style=MaterialTheme.typography.titleMedium)
   d.v("discount_pct")?.let{Text(it.toDoubleOrNull()?.let{n->if(n%1==0.0)n.toInt().toString() else n.toString()}?.plus("%")?:it,color=pale,style=MaterialTheme.typography.headlineLarge)}
   Text(if(active)tr("{0} / {1} طلبية مكتملة", progress, target) else if(d!=null)tr("اكتشف البرنامج · غير مفعّل حالياً") else tr("اكتشف مركز المكافآت"),color=mint,style=MaterialTheme.typography.bodySmall)
   if(active)LinearProgressIndicator(progress={progress.toFloat()/target},modifier=Modifier.fillMaxWidth(),color=pale)
   Text(tr("استكشف مكافآتك ←"),color=pale,style=MaterialTheme.typography.labelLarge)
  }
  RewardChest(Modifier.size(104.dp))
 }
}
@Composable
internal fun RewardHero(d:JsonObject,fr:Boolean,admin:Boolean){
 val rate=d.v("discount_pct")?.toDoubleOrNull()?.let{if(it%1==0.0)it.toInt().toString() else it.toString()}?:"—"
 val active=d.v("enabled")=="true"
 Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp)).background(Brush.horizontalGradient(listOf(ink,Color(0xff245d40)))).padding(18.dp),verticalAlignment=Alignment.CenterVertically){
  Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(5.dp)){
   Text(if(admin)"NEXUS REWARDS CONTROL" else "NEXUS REWARDS",color=pale,style=MaterialTheme.typography.labelSmall)
   Text(if(admin){if(fr)"Programme de fidélité" else tr("برنامج الولاء")}else{if(fr)"Vos récompenses" else tr("رحلة مكافآتك")},color=mint,style=MaterialTheme.typography.titleMedium)
   Text("$rate%",color=pale,style=MaterialTheme.typography.displaySmall)
   Text((d.v("target")?:"—")+(if(fr)" commandes" else tr(" طلبية")),color=mint)
   Text(if(active){if(fr)"Actif" else tr("مفعّل")}else{if(fr)"Aperçu · non activé" else tr("معاينة · غير مفعّل")},color=pale,style=MaterialTheme.typography.labelMedium)
  }
  RewardChest(Modifier.size(100.dp))
 }
}
