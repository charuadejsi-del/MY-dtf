package com.mydtf.pro
import android.Manifest
import android.content.Intent
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.theme.Lux

@Composable internal fun NexusNoticeScreen() {
    val c=LocalContext.current
    var refresh by remember { mutableIntStateOf(0) }
    val launcher=rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { NexusAlerts.schedule(c); refresh++ }
    val revision=NexusAlerts.revision.value
    val notices=remember(revision,refresh){NexusAlerts.history(c)}
    LazyColumn(Modifier.fillMaxSize(),contentPadding=PaddingValues(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)) {
        item {
            LuxCard(Modifier.fillMaxWidth()) {
                Text("Nexus Smart Notifications",style=MaterialTheme.typography.titleLarge)
                Text("نغمات أصلية دون كلام صوتي. تحترم التنبيهات إعدادات Android وعدم الإزعاج.",color=Lux.Muted)
                if(!NexusAlerts.allowed(c)) {
                    Text("إذن الإشعارات غير مفعّل",color=Lux.Danger)
                    TextButton(onClick={
                        if(Build.VERSION.SDK_INT>=33) launcher.launch(Manifest.permission.POST_NOTIFICATIONS)
                        else c.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,c.packageName))
                    }) { Text("السماح بالإشعارات") }
                }
                TextButton(onClick={c.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,c.packageName))}) {Text("إعدادات إشعارات Android")}
                NoticeSwitch("تفعيل الإشعارات","enabled",refresh){refresh++}
                NoticeSwitch("الصوت","sound",refresh){refresh++}
                NoticeSwitch("الاهتزاز","vibration",refresh){refresh++}
                NoticeSwitch("الفحص في الخلفية","background",refresh){refresh++}
                Text("الطلبيات ورسائل الزبائن ونتائج الطباعة تطلق تحديث Firebase عند تسجيلها. مراقبة الآلات والفحص الدوري يبقيان احتياطاً. يعتمد وصول التنبيهات على الإنترنت وخدمات Google Play وإذن Android. لا يعمل بعد الإيقاف الإجباري.",color=Lux.Muted,style=MaterialTheme.typography.bodySmall)
                NoticeSwitch("ساعات هادئة","quiet",refresh,false){refresh++}
                if(NexusAlerts.setting(c,"quiet",false)) {
                    HourControl("من","quiet_start",22,refresh){refresh++}
                    HourControl("إلى","quiet_end",7,refresh){refresh++}
                    Text("بتوقيت الجزائر. يصل التنبيه بصمت خلال هذه الفترة.",color=Lux.Muted)
                }
            }
        }
        items(NoticeType.entries.toList()) { t ->
            LuxCard(Modifier.fillMaxWidth()) {
                NoticeSwitch(t.title,t.name,refresh){refresh++}
                TextButton(onClick={NexusAlerts.preview(c,t)},enabled=NexusAlerts.allowed(c)){Text("تجربة النغمة")}
            }
        }
        item {
            Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically) {
                Text("سجل الإشعارات",style=MaterialTheme.typography.titleLarge,modifier=Modifier.weight(1f))
                TextButton(onClick={NexusAlerts.clearHistory(c);refresh++}){Text("مسح السجل")}
            }
            if(notices.isEmpty()) Text("لا توجد تنبيهات مسجّلة بعد",color=Lux.Muted)
        }
        items(notices){n ->
            LuxCard(Modifier.fillMaxWidth(),onClick={NexusAlerts.destination.value=n.type.target}) {
                Text(n.type.title,style=MaterialTheme.typography.titleMedium)
                Text(n.detail)
                Text(java.time.format.DateTimeFormatter.ofPattern("dd/MM HH:mm").withZone(java.time.ZoneId.of("Africa/Algiers")).format(java.time.Instant.ofEpochMilli(n.at)),color=Lux.Muted)
            }
        }
    }
}
@Composable private fun NoticeSwitch(label:String,key:String,refresh:Int,fallback:Boolean=true,onChange:()->Unit) {
    val c=LocalContext.current
    val checked=remember(refresh){NexusAlerts.setting(c,key,fallback)}
    Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically) {
        Text(label,modifier=Modifier.weight(1f))
        Switch(checked=checked,onCheckedChange={NexusAlerts.set(c,key,it);onChange()})
    }
}
@Composable private fun HourControl(label:String,key:String,fallback:Int,refresh:Int,onChange:()->Unit) {
    val c=LocalContext.current
    val hour=remember(refresh){NexusAlerts.hour(c,key,fallback)}
    Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically) {
        Text(label,modifier=Modifier.weight(1f))
        TextButton(onClick={NexusAlerts.setHour(c,key,(hour+23)%24);onChange()}){Text("−")}
        Text("%02d:00".format(hour))
        TextButton(onClick={NexusAlerts.setHour(c,key,(hour+1)%24);onChange()}){Text("+")}
    }
}
