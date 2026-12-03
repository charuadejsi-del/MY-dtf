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
fun Intro(subtitle:String="DTF · ECO-SOLVENT",onDone:()->Unit){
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
            Canvas(Modifier.size(188.dp)){
                val p=progress.value;val c=center;val r=size.minDimension*.43f
                drawCircle(Brush.radialGradient(listOf(accent.copy(alpha=.15f*p),Color.Transparent),center=c,radius=r*1.15f),radius=r*1.15f)
                drawCircle(accent.copy(alpha=.18f*p),radius=r,style=Stroke(1.dp.toPx()))
                drawArc(accent.copy(alpha=.8f*p),-90f,360f*p,false,topLeft=Offset(c.x-r,c.y-r),size=androidx.compose.ui.geometry.Size(r*2,r*2),style=Stroke(1.5.dp.toPx()))
                val u=size.width/100f
                val path=Path().apply{moveTo(23*u,23*u);lineTo(35*u,17*u);lineTo(50*u,39*u);lineTo(65*u,17*u);lineTo(77*u,23*u);lineTo(59*u,50*u);lineTo(77*u,77*u);lineTo(65*u,83*u);lineTo(50*u,61*u);lineTo(35*u,83*u);lineTo(23*u,77*u);lineTo(41*u,50*u);close()}
                drawPath(path,Brush.linearGradient(listOf(deep,accent,deep,accent),start=Offset(size.width*(p-.6f),0f),end=Offset(size.width*(p+.1f),size.height)),alpha=p)
                drawPath(path,accent.copy(alpha=p*.65f),style=Stroke(1.dp.toPx()))
            }
            Text("NEXUS X V9.5",fontFamily=Tajawal,fontWeight=FontWeight.ExtraBold,fontSize=34.sp,color=Lux.Ivory,modifier=Modifier.graphicsLayer{alpha=progress.value;translationY=(1-progress.value)*20f})
            Text("LIQUID TITANIUM EXPERIENCE",fontSize=13.sp,color=accent)
            Spacer(Modifier.height(10.dp));Text(com.mydtf.client.BuildConfig.APP_NAME+" · "+subtitle,fontSize=13.sp,color=Lux.Muted)
            Spacer(Modifier.height(22.dp));Text("Powered by Fares Kahoul",fontFamily=Tajawal,fontSize=15.sp,color=accent)
        }
    }
}
