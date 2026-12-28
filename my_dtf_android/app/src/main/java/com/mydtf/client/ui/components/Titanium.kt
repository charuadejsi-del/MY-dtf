package com.mydtf.client.ui.components

import com.mydtf.core.tr

import android.content.Context
import android.Manifest
import android.os.Build
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import android.view.SoundEffectConstants
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.MoreHoriz
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.mydtf.client.BuildConfig
import com.mydtf.client.ui.theme.AdminAppearance
import com.mydtf.client.ui.theme.Lux
import kotlin.math.abs

object TitaniumPrefs {
    var reduced by mutableStateOf(false); private set
    var haptics by mutableStateOf(true); private set
    var sounds by mutableStateOf(false); private set
    var island by mutableStateOf(true); private set
    var liveNotification by mutableStateOf(false); private set
    var depth by mutableStateOf(false); private set
    private fun prefs(c:Context)=c.getSharedPreferences("titanium_v9",Context.MODE_PRIVATE)
    fun load(c:Context){ val p=prefs(c);reduced=p.getBoolean("reduced",false);haptics=p.getBoolean("haptics",true);sounds=p.getBoolean("sounds",false);island=p.getBoolean("island",true);liveNotification=p.getBoolean("liveNotification",false);depth=p.getBoolean("depth",false) }
    fun save(c:Context,r:Boolean=reduced,h:Boolean=haptics,s:Boolean=sounds,i:Boolean=island,n:Boolean=liveNotification,d:Boolean=depth){
        reduced=r;haptics=h;sounds=s;island=i;liveNotification=n;depth=d
        prefs(c).edit().putBoolean("reduced",r).putBoolean("haptics",h).putBoolean("sounds",s).putBoolean("island",i).putBoolean("liveNotification",n).putBoolean("depth",d).apply()
    }
}
data class TitaniumTab(val id:String,val label:String,val icon:ImageVector,val count:Int=0)

@Composable
fun TitaniumBar(tabs:List<TitaniumTab>,selected:String,onSelect:(String)->Unit,modifier:Modifier=Modifier){
    if(tabs.isEmpty())return
    var overflow by remember{mutableStateOf(false)}
    val fontScale=LocalDensity.current.fontScale
    BoxWithConstraints(modifier.fillMaxWidth()){
        val slots=((maxWidth.value-16f)/(64f*fontScale.coerceAtLeast(1f))).toInt().coerceIn(3,7)
        val compact=tabs.size>slots
        val pinned=if(!compact)tabs else {
            val chosen=tabs.firstOrNull{it.id==selected}
            val initial=tabs.take(slots-1)
            if(chosen!=null&&chosen !in initial) initial.take(slots-2)+chosen else initial
        }
        val hidden=tabs.filter{it !in pinned}
        val displayed=if(compact)pinned+TitaniumTab("__overflow",tr("المزيد"),Icons.Rounded.MoreHoriz,hidden.sumOf{it.count}) else pinned
        TitaniumDock(displayed,selected,{id->if(id=="__overflow")overflow=true else onSelect(id)})
        if(overflow)LiquidAlertDialog(onDismissRequest={overflow=false},title={Text(tr("الأقسام"))},text={
            Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(4.dp)){
                tabs.forEach{t->TextButton(onClick={overflow=false;onSelect(t.id)},modifier=Modifier.fillMaxWidth()){
                    Icon(t.icon,null);Spacer(Modifier.width(8.dp));Text(t.label,modifier=Modifier.weight(1f));if(t.count>0)Text(t.count.toString(),color=Lux.GoldLight)
                }}
            }
        },confirmButton={TextButton(onClick={overflow=false}){Text(tr("إغلاق"))}})
    }
}

@Composable
private fun TitaniumDock(tabs:List<TitaniumTab>,selected:String,onSelect:(String)->Unit){
    val active=tabs.indexOfFirst{it.id==selected}
    val motion=motionEnabled()
    val direction=LocalLayoutDirection.current
    val hf=LocalHapticFeedback.current
    val sound=rememberTitaniumSound()
    val target=active.coerceAtLeast(0).toFloat()
    val position by animateFloatAsState(target,if(motion)spring(dampingRatio=.82f,stiffness=Spring.StiffnessMediumLow) else snap(),label="titanium-morph")
    val shape=RoundedCornerShape(30.dp)
    val accent=Lux.Gold
    val bg=Lux.Surface
    val edge=Lux.outline
    val light=Lux.isAdminLight
    Box(Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal=8.dp,vertical=6.dp)){
        Box(Modifier.fillMaxWidth().shadow(if(TitaniumPrefs.reduced)0.dp else 8.dp,shape).clip(shape)
            .background(Brush.verticalGradient(listOf(Lux.Surface2,bg))).border(1.dp,if(isClientLiquid) clientLiquidRim(true) else Brush.linearGradient(listOf(accent.copy(alpha=.65f),edge,accent.copy(alpha=.24f))),shape)
            .then(if(isClientLiquid) Modifier.clientLiquidFinish(true) else Modifier)){
            if(active>=0) Canvas(Modifier.matchParentSize()){
                val slot=size.width/tabs.size
                val logical=position.coerceIn(0f,(tabs.size-1).toFloat())
                val x=if(direction==LayoutDirection.Rtl) size.width-(logical+1)*slot else logical*slot
                val stretch=if(motion)(abs(target-position)*slot*.32f).coerceAtMost(slot*.42f) else 0f
                val inset=3.dp.toPx()
                val left=(x+inset-stretch/2).coerceAtLeast(inset)
                val right=(x+slot-inset+stretch/2).coerceAtMost(size.width-inset)
                val top=5.dp.toPx();val height=size.height-top*2
                if(right>left&&height>0){
                    val corner=CornerRadius(height/2)
                    drawRoundRect(Brush.verticalGradient(listOf(accent.copy(alpha=if(light).20f else if(isClientLiquid).42f else .24f),accent.copy(alpha=if(isClientLiquid).13f else .07f))),Offset(left,top),Size(right-left,height),corner)
                    drawRoundRect(accent.copy(alpha=if(isClientLiquid).78f else .44f),Offset(left,top),Size(right-left,height),corner,style=androidx.compose.ui.graphics.drawscope.Stroke(1.dp.toPx()))
                    if(!TitaniumPrefs.reduced)drawRoundRect(Brush.horizontalGradient(listOf(Color.Transparent,accent.copy(alpha=.75f),Color.Transparent),startX=left,endX=right),Offset(left+7.dp.toPx(),top+1.dp.toPx()),Size((right-left-14.dp.toPx()).coerceAtLeast(0f),1.dp.toPx()),CornerRadius(2f))
                }
            }
            Row(Modifier.fillMaxWidth().selectableGroup().padding(vertical=5.dp)){
                tabs.forEach { t->
                    val on=t.id==selected
                    val scale by animateFloatAsState(if(on)1.08f else 1f,if(motion)spring(dampingRatio=.65f) else snap(),label="tab-icon")
                    Column(Modifier.weight(1f).heightIn(min=56.dp).clip(RoundedCornerShape(24.dp)).selectable(selected=on,role=Role.Tab,onClick={
                        if(!on){if(TitaniumPrefs.haptics)hf.performHapticFeedback(HapticFeedbackType.TextHandleMove);sound();onSelect(t.id)}
                    }).padding(horizontal=1.dp,vertical=5.dp),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.Center){
                        Box{
                            Icon(t.icon,contentDescription=t.label,modifier=Modifier.size(22.dp).graphicsLayer{scaleX=scale;scaleY=scale},tint=if(on)Lux.GoldLight else Lux.Muted)
                            if(t.count>0) Badge(Modifier.align(Alignment.TopEnd).offset(x=5.dp,y=(-3).dp),containerColor=Lux.Danger,contentColor=Color.White){Text(if(t.count>99)"99+" else t.count.toString())}
                        }
                        Spacer(Modifier.height(3.dp))
                        Text(t.label,maxLines=1,overflow=TextOverflow.Ellipsis,style=MaterialTheme.typography.labelSmall,color=if(on)Lux.GoldLight else Lux.Muted,fontWeight=if(on)FontWeight.Bold else FontWeight.Medium)
                    }
                }
            }
        }
    }
}
@Composable
fun TitaniumSettings(onClose:()->Unit,staff:Boolean=false){
    val c=LocalContext.current
    val permission=rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()){granted->TitaniumPrefs.save(c,n=granted)}
    LiquidAlertDialog(onDismissRequest=onClose,title={Text(if(Lux.liquid)tr("الحركة واللمس") else tr("LIQUID TITANIUM · المظهر"))},text={
        Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(8.dp)){
            if(!Lux.liquid){
            Text(tr("اختر مظهر التطبيق"),fontWeight=FontWeight.Bold)
            val modes=if(staff)AdminAppearance.entries else listOf(AdminAppearance.GOLD,AdminAppearance.DAY,AdminAppearance.AMOLED)
            modes.forEach{m->Row(Modifier.fillMaxWidth().selectable(selected=Lux.appearance==m,role=Role.RadioButton,onClick={Lux.selectAdminAppearance(m);c.getSharedPreferences("nexus_appearance",0).edit().putString("theme",m.name).apply()}),verticalAlignment=Alignment.CenterVertically){
                RadioButton(selected=Lux.appearance==m,onClick=null)
                Text(if(!staff&&m==AdminAppearance.GOLD)tr("Liquid debieb · أخضر") else m.title,modifier=Modifier.weight(1f).padding(6.dp))
            }}
            }
            SettingToggle(tr("وضع الأداء · تقليل الحركة"),TitaniumPrefs.reduced){TitaniumPrefs.save(c,r=it)}
            SettingToggle(tr("العمق البصري مع حركة الهاتف"),TitaniumPrefs.depth){TitaniumPrefs.save(c,d=it)}
            SettingToggle(tr("اهتزازات اللمس"),TitaniumPrefs.haptics){TitaniumPrefs.save(c,h=it)}
            SettingToggle(tr("صوت التنقل"),TitaniumPrefs.sounds){TitaniumPrefs.save(c,s=it)}
            if(staff){
                SettingToggle(tr("جزيرة مراقبة الطباعة"),TitaniumPrefs.island){TitaniumPrefs.save(c,i=it,n=if(it)TitaniumPrefs.liveNotification else false)}
                if(TitaniumPrefs.island)SettingToggle(tr("إشعار تقدم صامت أثناء فتح التطبيق"),TitaniumPrefs.liveNotification){on->
                    if(on&&Build.VERSION.SDK_INT>=33&&ContextCompat.checkSelfPermission(c,Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)permission.launch(Manifest.permission.POST_NOTIFICATIONS)
                    else TitaniumPrefs.save(c,n=on)
                }
            }
            Text(tr("تُحترم إعدادات تقليل الحركة في الهاتف. التأثيرات لا تغيّر حسابات الطباعة."),style=MaterialTheme.typography.bodySmall,color=Lux.Muted)
        }
    },confirmButton={TextButton(onClick=onClose){Text(tr("تم"))}})
}
@Composable private fun SettingToggle(text:String,value:Boolean,change:(Boolean)->Unit){
    Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){Text(text,modifier=Modifier.weight(1f));Switch(checked=value,onCheckedChange=change)}
}
