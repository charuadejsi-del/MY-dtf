package com.mydtf.pro
import com.mydtf.client.ui.components.LiquidAlertDialog
import android.Manifest
import android.os.Build
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.theme.Lux

@Composable internal fun TitaniumControl(vm:ProViewModel,tabs:List<Tab>,onClose:()->Unit,onSearch:()->Unit,onAppearance:()->Unit,onRoute:(String)->Unit){
 val c=LocalContext.current
 var message by remember{mutableStateOf<String?>(null)}
 var confirm by remember{mutableStateOf(false)}
 fun start(){val uid=vm.me?.id;if(uid!=null&&vm.foreground&&vm.authReady){message=TitaniumMonitorService.start(c,uid)}else message="الجلسة غير جاهزة"}
 val permission=rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()){ok->if(ok)start() else message="يلزم إذن الإشعارات للمراقبة خارج التطبيق"}
 LiquidAlertDialog(onDismissRequest=onClose,title={Text("TITANIUM · مركز التحكم")},text={
  Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(8.dp)){
   LuxCard(Modifier.fillMaxWidth(),highlight=true){Text("NEXUS X V9.5",style=MaterialTheme.typography.titleLarge,color=Lux.GoldLight);Text("تحديث البيانات · التنقل · المظهر",color=Lux.Muted)}
   Button(onClick=onSearch,modifier=Modifier.fillMaxWidth()){Text("البحث الذكي")}
   OutlinedButton(onClick={vm.refresh();message="طُلب تحديث البيانات"},modifier=Modifier.fillMaxWidth()){Text("تحديث الورشة")}
   OutlinedButton(onClick=onAppearance,modifier=Modifier.fillMaxWidth()){Text("المظهر والأداء والصوت")}
   tabs.forEach{t->OutlinedButton(onClick={onRoute(t.id)},modifier=Modifier.fillMaxWidth()){Icon(t.icon,null);Spacer(Modifier.width(8.dp));Text(t.label)}}
   if(vm.role in setOf("admin","manager","printer")){
    Text("مراقبة الطباعة خارج التطبيق",style=MaterialTheme.typography.titleMedium)
    Text("جلسة اختيارية لمدة ساعة كحد أقصى. قراءة فقط، بإشعار دائم وزر إيقاف. لا تبدأ تلقائياً.",style=MaterialTheme.typography.bodySmall,color=Lux.Muted)
    if(TitaniumMonitorService.running)Button(onClick={TitaniumMonitorService.stop(c)},modifier=Modifier.fillMaxWidth()){Text("إيقاف المراقبة")}
    else Button(onClick={confirm=true},enabled=vm.authReady&&vm.foreground,modifier=Modifier.fillMaxWidth()){Text("بدء مراقبة لمدة ساعة")}
   }
   message?.let{Text(it,color=Lux.Muted)}
  }
 },confirmButton={TextButton(onClick=onClose){Text("إغلاق")}})
 if(confirm)LiquidAlertDialog(onDismissRequest={confirm=false},title={Text("تشغيل المراقبة خارج التطبيق؟")},text={Text("تُحدَّث الحالة كل 15 ثانية تقريباً لمدة ساعة. قد يزيد ذلك استهلاك البطارية والإنترنت. تتوقف المتابعة عند تسجيل الخروج أو انتهاء الجلسة.")},confirmButton={TextButton(onClick={confirm=false;if(Build.VERSION.SDK_INT>=33&&ContextCompat.checkSelfPermission(c,Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)permission.launch(Manifest.permission.POST_NOTIFICATIONS)else start()}){Text("تشغيل")}},dismissButton={TextButton(onClick={confirm=false}){Text("إلغاء")}})
}
