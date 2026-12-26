package com.mydtf.client.ui.components

import com.mydtf.core.tr

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.media.AudioAttributes
import android.media.SoundPool
import android.os.Build
import androidx.annotation.RequiresApi
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.mydtf.client.R
import com.mydtf.client.ui.theme.Lux
import com.mydtf.core.TitaniumRules

/** Decorative layer only; never transforms text, fields or touch targets. */
@Composable fun TitaniumBackdrop(modifier:Modifier=Modifier){
    val context=LocalContext.current
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    val motion=motionEnabled()
    val enabled=motion&&TitaniumPrefs.depth
    var tilt by remember{mutableStateOf(Offset.Zero)}
    DisposableEffect(enabled,lifecycle){
        val manager=context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager
        val sensor=manager?.getDefaultSensor(Sensor.TYPE_GRAVITY)
        val listener=object:SensorEventListener{
            override fun onAccuracyChanged(sensor:Sensor?,accuracy:Int){}
            override fun onSensorChanged(event:SensorEvent){
                val x=(event.values[0]/9.81f).coerceIn(-1f,1f);val y=(event.values[1]/9.81f).coerceIn(-1f,1f)
                tilt=Offset(tilt.x*.8f+x*.2f,tilt.y*.8f+y*.2f)
            }
        }
        fun start(){if(enabled&&sensor!=null)manager?.registerListener(listener,sensor,SensorManager.SENSOR_DELAY_UI)}
        val observer=LifecycleEventObserver{_,event->when(event){Lifecycle.Event.ON_RESUME->start();Lifecycle.Event.ON_PAUSE->manager?.unregisterListener(listener);else->Unit}}
        lifecycle.addObserver(observer);if(lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED))start()
        onDispose{manager?.unregisterListener(listener);lifecycle.removeObserver(observer)}
    }
    val accent=Lux.Gold;val other=Lux.Chart;val light=Lux.isAdminLight
    val optics=remember{if(Build.VERSION.SDK_INT>=33)runCatching{TitaniumOptics.create()}.getOrNull() else null}
    Canvas(modifier){
        if(TitaniumPrefs.reduced)return@Canvas
        val p=if(enabled)tilt else Offset.Zero
        if(Build.VERSION.SDK_INT>=33&&optics!=null&&size.width>0&&size.height>0){
            val drawn=runCatching{drawIntoCanvas{canvas->TitaniumOptics.draw(optics,canvas.nativeCanvas,size.width,size.height,p,accent,light)}}.isSuccess
            if(drawn)return@Canvas
        }
        val c=Offset(size.width*(.22f+p.x*.16f),size.height*(.20f+p.y*.10f))
        val r=size.minDimension*.95f
        if(r>0){
            drawCircle(Brush.radialGradient(listOf(accent.copy(alpha=if(light).09f else .16f),Color.Transparent),center=c,radius=r),radius=r,center=c)
            val c2=Offset(size.width*(.85f-p.x*.12f),size.height*(.75f-p.y*.08f))
            drawCircle(Brush.radialGradient(listOf(other.copy(alpha=.10f),Color.Transparent),center=c2,radius=r),radius=r,center=c2)
        }
    }
}

/** Cached, layered optical highlights. No expensive backdrop capture or blur per list item. */
fun Modifier.titaniumGlass(accent:Color,light:Boolean,enabled:Boolean):Modifier=if(!enabled)this else drawWithCache{
    val edge=Brush.linearGradient(listOf(accent.copy(alpha=.20f),Color.Transparent,accent.copy(alpha=.06f)))
    val reflection=Brush.verticalGradient(listOf(Color.White.copy(alpha=if(light).35f else .055f),Color.Transparent),endY=(size.height*.65f).coerceAtLeast(1f))
    onDrawBehind{drawRect(reflection);drawRoundRect(edge,cornerRadius=CornerRadius(22.dp.toPx()),style=Stroke(1.dp.toPx()))}
}

@Composable fun rememberTitaniumSound():()->Unit{
    val c=LocalContext.current
    var loaded by remember{mutableStateOf(false)}
    var pool by remember{mutableStateOf<SoundPool?>(null)}
    var id by remember{mutableIntStateOf(0)}
    DisposableEffect(c,TitaniumPrefs.sounds){
        if(!TitaniumPrefs.sounds){loaded=false;pool=null;id=0;onDispose{}}
        else {
            val p=SoundPool.Builder().setMaxStreams(1).setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()).build()
            p.setOnLoadCompleteListener{_,_,status->loaded=status==0}
            pool=p;id=p.load(c,R.raw.titanium_tick,1)
            onDispose{p.release();pool=null;loaded=false;id=0}
        }
    }
    return { if(TitaniumPrefs.sounds&&loaded&&id>0)pool?.play(id,.34f,.34f,1,0,1f);Unit }
}

data class TitaniumSearchItem(val key:String,val title:String,val detail:String,val category:String,val tokens:List<String>,val action:()->Unit)
@Composable fun TitaniumSearch(items:List<TitaniumSearchItem>,onClose:()->Unit){
    var query by remember{mutableStateOf("")}
    val results=remember(query,items){if(query.isBlank())emptyList() else items.filter{TitaniumRules.matches(query,it.title,it.detail,*it.tokens.toTypedArray())}.take(60)}
    LiquidAlertDialog(onDismissRequest=onClose,title={Text(tr("NEXUS · البحث السريع"))},text={
        Column(verticalArrangement=Arrangement.spacedBy(10.dp)){
            LuxField(query,{query=it},tr("رقم الطلبية، الاسم، الآلة…"))
            Text(tr("البحث في البيانات المحمّلة والمسموح بها لحسابك"),color=Lux.Muted,style=MaterialTheme.typography.bodySmall)
            if(query.isNotBlank()&&results.isEmpty())Text(tr("لا توجد نتائج مطابقة"),color=Lux.Muted)
            LazyColumn(Modifier.heightIn(max=320.dp),verticalArrangement=Arrangement.spacedBy(6.dp)){
                items(results,key={it.key}){item->LuxCard(Modifier.fillMaxWidth(),onClick={onClose();item.action()},padding=PaddingValues(12.dp)){
                    Text(item.title,fontWeight=FontWeight.Bold,maxLines=1,overflow=TextOverflow.Ellipsis)
                    Text(item.category+" · "+item.detail,color=Lux.Muted,style=MaterialTheme.typography.bodySmall,maxLines=2,overflow=TextOverflow.Ellipsis)
                }}
            }
        }
    },confirmButton={TextButton(onClick=onClose){Text(tr("إغلاق"))}})
}

@Composable fun TitaniumBars(values:List<Pair<String,Double>>,modifier:Modifier=Modifier){
    val valid=values.filter{it.second.isFinite()&&it.second>=0}
    val max=valid.maxOfOrNull{it.second}?.coerceAtLeast(1.0)?:1.0
    val motion=motionEnabled();val accent=Lux.Gold;val track=Lux.Surface2
    Column(modifier,verticalArrangement=Arrangement.spacedBy(10.dp)){
        valid.forEach{(label,value)->
            val ratio by animateFloatAsState((value/max).toFloat(),if(motion)tween(380)else snap(),label="production-bar")
            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){Text(label,modifier=Modifier.weight(1f),maxLines=1,overflow=TextOverflow.Ellipsis);Text(String.format(java.util.Locale.US,tr("%.2f م"),value),color=Lux.GoldLight)}
            Canvas(Modifier.fillMaxWidth().height(10.dp)){
                drawRoundRect(track,cornerRadius=CornerRadius(size.height/2))
                val w=size.width*ratio.coerceIn(0f,1f)
                if(w>0)drawRoundRect(Brush.horizontalGradient(listOf(accent.copy(alpha=.5f),accent)),topLeft=Offset(size.width-w,0f),size=Size(w,size.height),cornerRadius=CornerRadius(size.height/2))
            }
        }
    }
}

/** GPU procedural lens: bends the decorative light field, never captures user content. */
@RequiresApi(33)
private object TitaniumOptics{
 private const val SOURCE="""
 uniform float2 resolution;
 uniform float2 tilt;
 uniform float3 tint;
 uniform float strength;
 half4 main(float2 xy){
   float2 uv=xy/resolution;
   float2 center=float2(0.28,0.22)+tilt*0.12;
   float2 q=uv-center;
   q.x*=resolution.x/resolution.y;
   float r=length(q);
   float lens=exp(-r*r*12.0);
   float2 bend=uv+(uv-center)*lens*0.18;
   float a=exp(-dot(bend-center,bend-center)*8.0);
   float2 z=bend-float2(0.83,0.72);
   float b=exp(-dot(z,z)*10.0);
   float rim=exp(-pow((r-0.28)*18.0,2.0))*0.12;
   half3 c=half3(tint)*half(a*0.62+rim)+half3(0.29,0.43,0.78)*half(b*0.32);
   half alpha=half(clamp((a*0.13+b*0.08+rim*0.16)*strength,0.0,0.22));
   return half4(clamp(c,0.0,1.0)*alpha,alpha);
 }
 """
 fun create():Any=android.graphics.RuntimeShader(SOURCE)
 fun draw(handle:Any,canvas:android.graphics.Canvas,w:Float,h:Float,tilt:Offset,accent:Color,light:Boolean){
   val shader=handle as android.graphics.RuntimeShader
   shader.setFloatUniform("resolution",w,h)
   shader.setFloatUniform("tilt",tilt.x,tilt.y)
   shader.setFloatUniform("tint",accent.red,accent.green,accent.blue)
   shader.setFloatUniform("strength",if(light).55f else 1f)
   canvas.drawRect(0f,0f,w,h,android.graphics.Paint().apply{this.shader=shader})
 }
}
