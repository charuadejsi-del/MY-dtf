package com.mydtf.client.ui.components
import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.mydtf.client.ui.theme.Lux
import com.mydtf.client.ui.theme.Tajawal
import kotlinx.coroutines.delay

@Composable
fun Intro(subtitle:String="DTF",onDone:()->Unit){
    val motion=motionEnabled()
    val progress=remember{Animatable(if(motion)0f else 1f)}
    val out=remember{Animatable(1f)}
    val accent=Lux.GoldLight
    val deep=Lux.GoldDeep
    LaunchedEffect(Unit){
        if(motion){progress.animateTo(1f,tween(1350,easing=FastOutSlowInEasing));delay(250);out.animateTo(0f,tween(200))}
        else delay(350)
        onDone()
    }
    Box(Modifier.fillMaxSize().background(Lux.nightBrush).graphicsLayer{alpha=out.value},contentAlignment=Alignment.Center){
        Column(horizontalAlignment=Alignment.CenterHorizontally){
            Box(Modifier.size(188.dp),contentAlignment=Alignment.Center){
                Canvas(Modifier.size(188.dp)){
                    val p=progress.value;val c=center;val r=size.minDimension*.46f
                    drawCircle(Brush.radialGradient(listOf(accent.copy(alpha=.16f*p),Color.Transparent),center=c,radius=r*1.15f),radius=r*1.15f)
                    drawCircle(accent.copy(alpha=.16f*p),radius=r,style=Stroke(1.dp.toPx()))
                    drawArc(accent.copy(alpha=.85f*p),-90f,360f*p,false,topLeft=Offset(c.x-r,c.y-r),size=androidx.compose.ui.geometry.Size(r*2,r*2),style=Stroke(1.5.dp.toPx()))
                }
                BrandLogo(140.dp,Modifier.graphicsLayer{alpha=progress.value;scaleX=.86f+.14f*progress.value;scaleY=.86f+.14f*progress.value})
            }
            Spacer(Modifier.height(14.dp))
            Text("debieb Graphic",fontFamily=Tajawal,fontWeight=FontWeight.ExtraBold,fontSize=32.sp,color=Lux.Ivory,modifier=Modifier.graphicsLayer{alpha=progress.value;translationY=(1-progress.value)*20f})
            Spacer(Modifier.height(6.dp));Text(subtitle,fontSize=13.sp,color=Lux.Muted)
            Spacer(Modifier.height(22.dp));Text("Powered by Fares Kahoul",fontFamily=Tajawal,fontSize=15.sp,color=accent)
        }
    }
}
