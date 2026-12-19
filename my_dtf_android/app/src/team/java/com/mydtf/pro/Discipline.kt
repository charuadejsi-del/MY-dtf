package com.mydtf.pro
import androidx.activity.compose.BackHandler
import androidx.compose.animation.Crossfade
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.horizontalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.theme.Lux
import com.mydtf.client.data.friendlyError
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.serialization.json.*
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

private fun JsonObject.ds(k:String)=(get(k) as? JsonPrimitive)?.contentOrNull.orEmpty()
private fun JsonObject.dn(k:String)=(get(k) as? JsonPrimitive)?.longOrNull?:0L
private fun JsonObject.dr(k:String)=(get(k) as? JsonArray).orEmpty().mapNotNull{it as? JsonObject}
private fun dMoney(v:Long)=String.format(java.util.Locale.FRANCE,"%,.2f دج",v/100.0)
private fun dStatus(s:String)=when(s){"pending"->"قيد المراجعة";"approved"->"معتمد";"rejected"->"مرفوض";"paid"->"تم الدفع";"resolved"->"تمت المعالجة";"cancelled"->"ملغى";else->s}
private fun dToday()=LocalDate.now(ZoneId.of("Africa/Algiers")).toString()
private val DiscShape=RoundedCornerShape(22.dp)
private val DiscSmall=RoundedCornerShape(15.dp)
private fun dDuration(m:Long)=if(m<60) "$m د" else if(m%60==0L) "${m/60} س" else "${m/60} س ${m%60} د"
private fun dInitials(s:String)=s.trim().split(Regex("\\s+")).filter{it.isNotEmpty()}.take(2).joinToString(""){it.take(1).uppercase()}.ifBlank{"؟"}
private fun dRole(s:String)=when(s){"manager"->"المسيّر";"printer"->"الطباعة";"designer"->"التصميم";"counter"->"الاستقبال";"presser"->"الضغط";"livreur"->"التوصيل";else->s.ifBlank{"عامل"}}
private fun dStatusColor(s:String)=when(s){"approved","paid","resolved"->Lux.Success;"rejected","cancelled"->Lux.Danger;else->Color(0xFFE9B65D)}

@Composable private fun DiscCard(modifier:Modifier=Modifier,onClick:(()->Unit)?=null,content:@Composable ColumnScope.()->Unit){
 val surface=Modifier.fillMaxWidth().clip(DiscShape).background(Brush.verticalGradient(listOf(Lux.Surface2,Lux.Surface))).border(1.dp,Lux.Gold.copy(alpha=.15f),DiscShape)
 Column(modifier.then(surface).then(if(onClick!=null)Modifier.clickable(onClick=onClick)else Modifier).padding(14.dp),verticalArrangement=Arrangement.spacedBy(9.dp),content=content)
}
@Composable private fun DiscAvatar(name:String,size:Int=48){
 Box(Modifier.size(size.dp).clip(RoundedCornerShape((size/3).dp)).background(Brush.linearGradient(listOf(Lux.Gold.copy(alpha=.30f),Lux.Gold.copy(alpha=.08f)))).border(1.dp,Lux.Gold.copy(alpha=.30f),RoundedCornerShape((size/3).dp)),contentAlignment=Alignment.Center){Text(dInitials(name),color=Lux.GoldLight,fontWeight=FontWeight.ExtraBold,style=MaterialTheme.typography.titleMedium)}
}
@Composable private fun DiscTag(label:String,color:Color){
 Surface(color=color.copy(alpha=.13f),shape=CircleShape){Text(label,Modifier.padding(horizontal=10.dp,vertical=5.dp),color=color,style=MaterialTheme.typography.labelMedium,fontWeight=FontWeight.Bold)}
}
@Composable private fun DiscHeading(label:String,subtitle:String=""){
 Column(verticalArrangement=Arrangement.spacedBy(3.dp)){Text(label,style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.Bold,color=Lux.Ivory);if(subtitle.isNotBlank())Text(subtitle,style=MaterialTheme.typography.bodySmall,color=Lux.Muted)}
}
@Composable private fun DiscMetric(label:String,value:String,icon:ImageVector,color:Color,modifier:Modifier=Modifier){
 DiscCard(modifier){Icon(icon,null,tint=color,modifier=Modifier.size(25.dp));Text(value,color=color,fontWeight=FontWeight.ExtraBold,style=MaterialTheme.typography.headlineSmall);Text(label,color=Lux.Muted,style=MaterialTheme.typography.labelMedium)}
}
@Composable private fun DiscEmpty(label:String,icon:ImageVector=Icons.Rounded.Inbox){
 DiscCard{Column(Modifier.fillMaxWidth().padding(vertical=20.dp),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(12.dp)){Icon(icon,null,tint=Lux.Muted,modifier=Modifier.size(38.dp));Text(label,color=Lux.Muted)}}
}
@Composable private fun DiscFilter(label:String,selected:Boolean,onClick:()->Unit,color:Color=Lux.Gold){
 FilterChip(selected=selected,onClick=onClick,label={Text(label)},leadingIcon=if(selected){{Icon(Icons.Rounded.Check,null,Modifier.size(15.dp))}}else null,colors=FilterChipDefaults.filterChipColors(selectedContainerColor=color.copy(alpha=.20f),selectedLabelColor=color,selectedLeadingIconColor=color))
}
@Composable private fun DiscWorkerRow(w:JsonObject,events:List<JsonObject>,onOpen:()->Unit){
 val own=events.filter{it.ds("worker_id")==w.ds("id")&&it.ds("status")=="approved"}
 val plus=own.filter{it.ds("kind")=="reward"}.sumOf{it.dn("minutes")}
 val minus=own.filter{it.ds("kind")=="penalty"}.sumOf{it.dn("minutes")}
 DiscCard(onClick=onOpen){
  Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
   DiscAvatar(w.ds("name"))
   Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(4.dp)){Text(w.ds("name"),fontWeight=FontWeight.Bold,maxLines=2,overflow=TextOverflow.Ellipsis,color=Lux.Ivory);Text(dRole(w.ds("job")),color=Lux.Muted,style=MaterialTheme.typography.bodySmall)}
   Icon(Icons.Rounded.ChevronLeft,"فتح ملف العامل",tint=Lux.Muted)
  }
  Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){DiscTag("+ "+dDuration(plus),Lux.Success);DiscTag("مخالفات "+dDuration(minus),Lux.Danger)}
 }
}
@Composable private fun DiscEventRow(e:JsonObject,admin:Boolean,onDecision:(String)->Unit){
 val reward=e.ds("kind")=="reward";val color=if(reward)Lux.Success else Lux.Danger
 DiscCard{
  Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp)){
   Box(Modifier.size(45.dp).clip(DiscSmall).background(color.copy(alpha=.13f)),contentAlignment=Alignment.Center){Icon(if(reward)Icons.Rounded.EmojiEvents else Icons.Rounded.Warning,null,tint=color)}
   Column(Modifier.weight(1f)){Text(e.ds("worker_name").ifBlank{"عملية انضباط"},fontWeight=FontWeight.Bold,color=Lux.Ivory);Text(e.ds("day"),color=Lux.Muted,style=MaterialTheme.typography.bodySmall)}
   DiscTag(dStatus(e.ds("status")),dStatusColor(e.ds("status")))
  }
  Text(e.ds("reason_label"),style=MaterialTheme.typography.bodyMedium,color=Lux.Ivory)
  Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically){Text((if(reward)"+" else "−")+dDuration(e.dn("minutes")),color=color,fontWeight=FontWeight.Bold,style=MaterialTheme.typography.titleMedium);if(e.dn("amount")>0)Text(dMoney(e.dn("amount")),color=Lux.Success)}
  if(e.ds("actor_name").isNotBlank())Text("المسؤول: "+e.ds("actor_name"),color=Lux.Muted,style=MaterialTheme.typography.bodySmall)
  if(e.ds("note").isNotBlank())Text(e.ds("note"),color=Lux.Muted,style=MaterialTheme.typography.bodySmall)
  if(e.ds("decision_note").isNotBlank())Text("القرار: "+e.ds("decision_note"),color=Lux.Muted,style=MaterialTheme.typography.bodySmall)
  if(admin&&e.ds("status")=="pending")Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){Button(onClick={onDecision("approved")},modifier=Modifier.weight(1f)){Icon(Icons.Rounded.Check,null);Spacer(Modifier.width(5.dp));Text("اعتماد")};OutlinedButton(onClick={onDecision("rejected")},modifier=Modifier.weight(1f)){Text("رفض")}}
  if(admin&&e.ds("status")=="approved")OutlinedButton(onClick={onDecision("cancelled")},modifier=Modifier.fillMaxWidth()){Text("إلغاء الاعتماد")}
 }
}
@Composable private fun DiscRequestRow(r:JsonObject,onDecision:(String)->Unit){
 val advance=r.ds("kind")=="advance"
 DiscCard{
  Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp)){
   Box(Modifier.size(45.dp).clip(DiscSmall).background(Lux.Gold.copy(alpha=.13f)),contentAlignment=Alignment.Center){Icon(if(advance)Icons.Rounded.AccountBalanceWallet else Icons.Rounded.FactCheck,null,tint=Lux.Gold)}
   Column(Modifier.weight(1f)){Text(r.ds("worker_name"),fontWeight=FontWeight.Bold,color=Lux.Ivory);Text(r.ds("created_at").take(10),color=Lux.Muted,style=MaterialTheme.typography.bodySmall)}
   DiscTag(dStatus(r.ds("status")),dStatusColor(r.ds("status")))
  }
  Text(if(advance)dMoney(r.dn("amount"))else "طلب مراجعة",style=MaterialTheme.typography.titleLarge,color=Lux.GoldLight,fontWeight=FontWeight.Bold)
  if(r.ds("note").isNotBlank())Text(r.ds("note"),color=Lux.Ivory)
  if(r.ds("decision_note").isNotBlank())Text("القرار: "+r.ds("decision_note"),color=Lux.Muted)
  if(r.ds("status")=="pending"||r.ds("status")=="approved")Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
   Button(onClick={onDecision(if(r.ds("status")=="approved")"paid" else if(advance)"approved" else "resolved")},modifier=Modifier.weight(1f)){Text(if(r.ds("status")=="approved")"تأكيد التسليم" else if(advance)"موافقة" else "معالجة")}
   OutlinedButton(onClick={onDecision("rejected")}){Text("رفض")}
  }
 }
}
@Composable internal fun DisciplineBoard(admin:Boolean,onLogout:(()->Unit)?=null){
 val scope=rememberCoroutineScope();val context=LocalContext.current
 var data by remember{mutableStateOf<JsonObject?>(null)}
 var err by remember{mutableStateOf("")};var busy by remember{mutableStateOf(false)}
 var page by remember{mutableStateOf("home")};var worker by remember{mutableStateOf("")};var search by remember{mutableStateOf("")}
 var kind by remember{mutableStateOf("reward")};var reason by remember{mutableStateOf("")};var category by remember{mutableStateOf("")};var mins by remember{mutableStateOf("30")}
 var day by remember{mutableStateOf(dToday())};var note by remember{mutableStateOf("")}
 var req by remember{mutableStateOf(UUID.randomUUID().toString())}
 var step by remember{mutableStateOf(0)};var wizard by remember{mutableStateOf(false)};var submitConfirm by remember{mutableStateOf(false)}
 var decision by remember{mutableStateOf<Triple<String,String,String>?>(null)}
 var decisionNote by remember{mutableStateOf("")};var method by remember{mutableStateOf("cash")};var source by remember{mutableStateOf("reception")}
 var filter by remember{mutableStateOf("all")};var requestFilter by remember{mutableStateOf("open")}
 val snack=remember{SnackbarHostState()}
 fun action(block:suspend ()->Unit){if(busy)return;busy=true;scope.launch{err="";try{block();data=Pro.rpcJson("chronos_discipline_board") as? JsonObject}catch(e:CancellationException){throw e}catch(e:Exception){err=friendlyError(e)}finally{busy=false}}}
 fun begin(id:String="",k:String="reward"){worker=id;kind=k;reason="";category="";mins="30";day=dToday();note="";req=UUID.randomUUID().toString();step=if(id.isEmpty())0 else 1;wizard=true;submitConfirm=false}
 fun chooseDecision(type:String,id:String,state:String){decision=Triple(type,id,state);decisionNote="";method="cash";source="reception"}
 fun navigate(next:String){page=next;filter="all";search=""}
 fun back(){if(wizard){if(step>0)step-- else wizard=false}else if(page=="profile")navigate("workers")else if(page!="home")navigate("home")}
 LaunchedEffect(Unit){action{}}
 BackHandler(wizard||page!="home"){if(!busy)back()}
 val workers=data?.dr("workers").orEmpty();val events=data?.dr("events").orEmpty();val requests=data?.dr("requests").orEmpty()
 val selected=workers.firstOrNull{it.ds("id")==worker};val own=events.filter{it.ds("worker_id")==worker}
 val reasons=data?.dr("reasons").orEmpty().filter{it.ds("kind")==kind}
 val selectedReason=reasons.firstOrNull{it.ds("code")==reason}
 val pending=events.count{it.ds("status")=="pending"};val openRequests=requests.count{it.ds("status") in setOf("pending","approved")}
 val standalone=onLogout!=null
 val safe=if(standalone)Modifier.safeDrawingPadding()else Modifier
 val navItems=if(admin)listOf(Triple("home","الرئيسية",Icons.Rounded.Dashboard),Triple("workers","العمال",Icons.Rounded.Groups),Triple("events","السجل",Icons.Rounded.History),Triple("requests","الطلبات",Icons.Rounded.AccountBalanceWallet))else listOf(Triple("home","الرئيسية",Icons.Rounded.Dashboard),Triple("workers","العمال",Icons.Rounded.Groups),Triple("events","السجل",Icons.Rounded.History))
 Scaffold(modifier=Modifier.fillMaxSize().background(Lux.Night).then(safe),containerColor=Lux.Night,contentWindowInsets=WindowInsets(0,0,0,0),snackbarHost={SnackbarHost(snack)},
 topBar={
  Column(Modifier.fillMaxWidth().background(Lux.Night)){
   Row(Modifier.fillMaxWidth().padding(horizontal=13.dp,vertical=8.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp)){
    if(wizard||page=="profile")IconButton(onClick={back()},enabled=!busy){Icon(Icons.Rounded.ArrowForward,"رجوع",tint=Lux.Ivory)}else Box(Modifier.size(44.dp).clip(DiscSmall).background(Brush.linearGradient(listOf(Lux.Gold.copy(alpha=.4f),Lux.Gold.copy(alpha=.12f)))),contentAlignment=Alignment.Center){Icon(Icons.Rounded.VerifiedUser,null,tint=Lux.GoldLight,modifier=Modifier.size(27.dp))}
    Column(Modifier.weight(1f)){Text(if(wizard)"عملية جديدة"else "debieb Discipline",style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.ExtraBold,color=Lux.Ivory,maxLines=1);Text(if(wizard)"الخطوة ${step+1} من 3" else if(admin)"مركز إدارة الانضباط" else "مساحة المسيّر",color=Lux.Muted,style=MaterialTheme.typography.labelSmall)}
    if(wizard)IconButton(onClick={wizard=false},enabled=!busy){Icon(Icons.Rounded.Close,"إغلاق",tint=Lux.Muted)}else{IconButton(onClick={action{}},enabled=!busy){Icon(Icons.Rounded.Refresh,"تحديث",tint=Lux.Gold)};if(onLogout!=null)IconButton(onClick=onLogout,enabled=!busy){Icon(Icons.Rounded.ExitToApp,"خروج",tint=Lux.Muted)}}
   }
   if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
   if(wizard)Row(Modifier.fillMaxWidth().padding(horizontal=16.dp,vertical=8.dp),horizontalArrangement=Arrangement.spacedBy(6.dp)){repeat(3){i->Box(Modifier.weight(1f).height(4.dp).clip(CircleShape).background(if(i<=step)Lux.Gold else Lux.Surface2))}}
  }
 },
 bottomBar={
  if(wizard){
   Surface(color=Lux.Surface,shadowElevation=4.dp){Row(Modifier.fillMaxWidth().padding(12.dp),horizontalArrangement=Arrangement.spacedBy(10.dp)){
    OutlinedButton(onClick={back()},enabled=!busy){Text(if(step==0)"إلغاء"else "رجوع")}
    val valid=when(step){0->selected!=null;1->selectedReason!=null;else->selected!=null&&selectedReason!=null&&(mins.toIntOrNull()?:0) in 1..480&&runCatching{!LocalDate.parse(day).isAfter(LocalDate.parse(dToday()))}.getOrDefault(false)}
    Button(onClick={if(step<2)step++ else submitConfirm=true},enabled=valid&&!busy,modifier=Modifier.weight(1f),shape=DiscSmall){Icon(if(step==2)Icons.Rounded.Check else Icons.Rounded.ChevronLeft,null);Spacer(Modifier.width(6.dp));Text(if(step==2)"مراجعة وإرسال"else "التالي")}
   }}
  }else{
   NavigationBar(containerColor=Lux.Surface,windowInsets=WindowInsets(0,0,0,0)){
    navItems.forEach{(id,label,icon)->NavigationBarItem(selected=page==id||(page=="profile"&&id=="workers"),onClick={navigate(id)},icon={BadgedBox(badge={if(id=="requests"&&openRequests>0)Badge{Text(openRequests.toString())}else if(id=="events"&&pending>0)Badge{Text(pending.toString())}}){Icon(icon,null)}},label={Text(label)},colors=NavigationBarItemDefaults.colors(selectedIconColor=Lux.GoldLight,selectedTextColor=Lux.GoldLight,indicatorColor=Lux.Gold.copy(alpha=.15f),unselectedIconColor=Lux.Muted,unselectedTextColor=Lux.Muted))}
   }
  }
 },
 floatingActionButton={if(!wizard&&page in setOf("home","workers","events")&&data!=null)ExtendedFloatingActionButton(onClick={begin()},icon={Icon(Icons.Rounded.Add,null)},text={Text("عملية جديدة")},containerColor=Lux.Gold,contentColor=Lux.OnAccent)}
 ){inner->
  Column(Modifier.fillMaxSize().padding(inner)){
   if(err.isNotBlank())Surface(color=Lux.Danger.copy(alpha=.12f),modifier=Modifier.fillMaxWidth()){Row(Modifier.padding(12.dp),verticalAlignment=Alignment.CenterVertically){Text(err,Modifier.weight(1f),color=Lux.Danger);IconButton(onClick={action{}},enabled=!busy){Icon(Icons.Rounded.Refresh,"إعادة المحاولة")}}}
   if(data==null){Box(Modifier.fillMaxSize(),contentAlignment=Alignment.Center){if(busy)CircularProgressIndicator()else Button(onClick={action{}}){Text("تحميل البيانات")}}}
   else Crossfade(targetState=if(wizard)"wizard$step"else page,label="discipline-screen",modifier=Modifier.weight(1f)){screen->
    LazyColumn(Modifier.fillMaxSize().imePadding(),contentPadding=PaddingValues(start=16.dp,end=16.dp,top=8.dp,bottom=if(!wizard&&page in setOf("home","workers","events"))92.dp else 16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
     when(screen){
      "home"->{
       item{DiscCard{Text("الانضباط يبدأ بالتقدير",color=Lux.GoldLight,style=MaterialTheme.typography.labelLarge);Text("لوحة القيادة",style=MaterialTheme.typography.headlineMedium,fontWeight=FontWeight.ExtraBold,color=Lux.Ivory);Text("ملخص آخر العمليات المسجلة · "+dToday(),color=Lux.Muted,style=MaterialTheme.typography.bodySmall);Button(onClick={navigate("workers")},modifier=Modifier.fillMaxWidth(),shape=DiscSmall){Icon(Icons.Rounded.Groups,null);Spacer(Modifier.width(8.dp));Text("عرض فريق العمل")}}}
       item{Row(horizontalArrangement=Arrangement.spacedBy(10.dp)){DiscMetric("العمال النشطون",workers.size.toString(),Icons.Rounded.Groups,Lux.GoldLight,Modifier.weight(1f));DiscMetric("قيد الاعتماد",pending.toString(),Icons.Rounded.PendingActions,Color(0xFFE9B65D),Modifier.weight(1f))}}
       item{Row(horizontalArrangement=Arrangement.spacedBy(10.dp)){DiscMetric("مكافآت معتمدة",events.count{it.ds("kind")=="reward"&&it.ds("status")=="approved"}.toString(),Icons.Rounded.EmojiEvents,Lux.Success,Modifier.weight(1f));DiscMetric("مخالفات معتمدة",events.count{it.ds("kind")=="penalty"&&it.ds("status")=="approved"}.toString(),Icons.Rounded.Warning,Lux.Danger,Modifier.weight(1f))}}
       if(admin)item{DiscCard(onClick={navigate("requests")}){Row(verticalAlignment=Alignment.CenterVertically){Icon(Icons.Rounded.AccountBalanceWallet,null,tint=Lux.GoldLight);Column(Modifier.weight(1f).padding(horizontal=12.dp)){Text("طلبات العمال",fontWeight=FontWeight.Bold);Text("$openRequests طلبات مفتوحة",color=Lux.Muted)};Icon(Icons.Rounded.ChevronLeft,null,tint=Lux.Muted)}}}
       item{Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){Box(Modifier.weight(1f)){DiscHeading("آخر النشاطات")};TextButton(onClick={navigate("events")}){Text("عرض الكل")}}}
       if(events.isEmpty())item{DiscEmpty("لا توجد عمليات بعد")}
       items(events.take(4),key={it.ds("id")}){e->DiscEventRow(e,admin){chooseDecision("event",e.ds("id"),it)}}
      }
      "workers","wizard0"->{
       item{DiscHeading(if(screen=="wizard0")"اختر العامل"else "فريق العمل"," ${workers.size} عامل · ملف شخصي لكل عامل")}
       item{OutlinedTextField(search,{search=it},placeholder={Text("ابحث بالاسم أو الوظيفة")},leadingIcon={Icon(Icons.Rounded.Search,null)},singleLine=true,shape=DiscSmall,modifier=Modifier.fillMaxWidth())}
       val shown=workers.filter{it.ds("name").contains(search,true)||dRole(it.ds("job")).contains(search,true)}
       if(shown.isEmpty())item{DiscEmpty("لا يوجد عامل مطابق",Icons.Rounded.Search)}
       items(shown,key={it.ds("id")}){w->if(screen=="wizard0"){
        DiscCard(onClick={worker=w.ds("id");step=1}){Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){DiscAvatar(w.ds("name"));Column(Modifier.weight(1f)){Text(w.ds("name"),fontWeight=FontWeight.Bold);Text(dRole(w.ds("job")),color=Lux.Muted)};Icon(if(worker==w.ds("id"))Icons.Rounded.CheckCircle else Icons.Rounded.ChevronLeft,null,tint=Lux.Gold)}}
       }else DiscWorkerRow(w,events){worker=w.ds("id");page="profile"}}
      }
      "profile"->{
       item{DiscCard{Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(14.dp)){DiscAvatar(selected?.ds("name").orEmpty(),64);Column(Modifier.weight(1f)){Text(selected?.ds("name").orEmpty(),style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.Bold);Text(dRole(selected?.ds("job").orEmpty()),color=Lux.Muted);DiscTag("عامل نشط",Lux.Success)}}}}
       val approved=own.filter{it.ds("status")=="approved"}
       item{Row(horizontalArrangement=Arrangement.spacedBy(10.dp)){DiscMetric("مكافآت معتمدة",dDuration(approved.filter{it.ds("kind")=="reward"}.sumOf{it.dn("minutes")}),Icons.Rounded.EmojiEvents,Lux.Success,Modifier.weight(1f));DiscMetric("مخالفات معتمدة",dDuration(approved.filter{it.ds("kind")=="penalty"}.sumOf{it.dn("minutes")}),Icons.Rounded.Warning,Lux.Danger,Modifier.weight(1f))}}
       item{Row(horizontalArrangement=Arrangement.spacedBy(10.dp)){Button(onClick={begin(worker,"reward")},modifier=Modifier.weight(1f),shape=DiscSmall,colors=ButtonDefaults.buttonColors(containerColor=Lux.Success,contentColor=Lux.OnAccent)){Icon(Icons.Rounded.Add,null);Text("مكافأة")};Button(onClick={begin(worker,"penalty")},modifier=Modifier.weight(1f),shape=DiscSmall,colors=ButtonDefaults.buttonColors(containerColor=Lux.Danger,contentColor=Color.White)){Icon(Icons.Rounded.Remove,null);Text("مخالفة")}}}
       item{DiscHeading("سجل العامل","آخر العمليات المتاحة")}
       if(own.isEmpty())item{DiscEmpty("لا توجد عمليات لهذا العامل")}
       items(own,key={it.ds("id")}){e->DiscEventRow(e,admin){chooseDecision("event",e.ds("id"),it)}}
      }
      "events"->{
       item{DiscHeading("سجل الانضباط","آخر 300 عملية متاحة")}
       item{Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(8.dp)){listOf("all" to "الكل","pending" to "قيد الاعتماد","reward" to "المكافآت","penalty" to "المخالفات").forEach{(k,v)->DiscFilter(v,filter==k,{filter=k})}}}
       val shown=events.filter{filter=="all"||it.ds("status")==filter||it.ds("kind")==filter}
       if(shown.isEmpty())item{DiscEmpty("لا توجد عمليات في هذا التصنيف")}
       items(shown,key={it.ds("id")}){e->DiscEventRow(e,admin){chooseDecision("event",e.ds("id"),it)}}
      }
      "requests"->{
       item{DiscHeading("طلبات العمال","التسبيقات وطلبات المراجعة")}
       item{Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){DiscFilter("المفتوحة",requestFilter=="open",{requestFilter="open"});DiscFilter("الكل",requestFilter=="all",{requestFilter="all"})}}
       val shown=requests.filter{requestFilter=="all"||it.ds("status") in setOf("pending","approved")}
       if(shown.isEmpty())item{DiscEmpty("لا توجد طلبات",Icons.Rounded.AccountBalanceWallet)}
       items(shown,key={it.ds("id")}){r->DiscRequestRow(r){chooseDecision("request",r.ds("id"),it)}}
      }
      "wizard1"->{
       item{DiscHeading("نوع العملية","حدد نوع العملية وسببها")}
       item{DiscCard{Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp)){DiscAvatar(selected?.ds("name").orEmpty());Column(Modifier.weight(1f)){Text(selected?.ds("name").orEmpty(),fontWeight=FontWeight.Bold);Text("العامل المختار",color=Lux.Muted,style=MaterialTheme.typography.bodySmall)}}}}
       item{Row(horizontalArrangement=Arrangement.spacedBy(10.dp)){listOf("reward" to "مكافأة","penalty" to "مخالفة").forEach{(k,v)->val color=if(k=="reward")Lux.Success else Lux.Danger;Surface(onClick={kind=k;category="";reason=""},modifier=Modifier.weight(1f),shape=DiscShape,color=color.copy(alpha=if(kind==k).20f else .06f),border=androidx.compose.foundation.BorderStroke(if(kind==k)2.dp else 1.dp,color.copy(alpha=if(kind==k)1f else .30f))){Column(Modifier.padding(16.dp),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(8.dp)){Icon(if(k=="reward")Icons.Rounded.EmojiEvents else Icons.Rounded.Warning,null,tint=color,modifier=Modifier.size(32.dp));Text(v,color=color,fontWeight=FontWeight.Bold);if(kind==k)Icon(Icons.Rounded.CheckCircle,null,tint=color,modifier=Modifier.size(18.dp))}}}}}
       item{DiscHeading("التصنيف")}
       item{Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(7.dp)){reasons.map{it.ds("category")}.distinct().forEach{c->DiscFilter(c,category==c,{category=c;reason=""},if(kind=="reward")Lux.Success else Lux.Danger)}}}
       if(category.isBlank())item{DiscEmpty("اختر تصنيفاً لعرض أسبابه",Icons.Rounded.TouchApp)}
       items(reasons.filter{category.isNotBlank()&&it.ds("category")==category},key={it.ds("code")}){r->DiscCard(onClick={reason=r.ds("code")}){Row(verticalAlignment=Alignment.CenterVertically){RadioButton(selected=reason==r.ds("code"),onClick={reason=r.ds("code")});Text(r.ds("label"),Modifier.weight(1f),color=Lux.Ivory)}}}
      }
      "wizard2"->{
       item{DiscHeading("مدة العملية","حدد المدة والتاريخ ثم راجع قبل الإرسال")}
       item{DiscCard{Text(selected?.ds("name").orEmpty(),fontWeight=FontWeight.Bold);DiscTag(if(kind=="reward")"مكافأة"else "مخالفة",if(kind=="reward")Lux.Success else Lux.Danger);Text(selectedReason?.ds("label").orEmpty(),color=Lux.Ivory)}}
       item{DiscCard{Text((if(kind=="reward")"+" else "−")+dDuration((mins.toLongOrNull()?:0).coerceAtLeast(0)),style=MaterialTheme.typography.displaySmall,fontWeight=FontWeight.ExtraBold,color=if(kind=="reward")Lux.Success else Lux.Danger);listOf(listOf(15,30,60),listOf(90,120,180)).forEach{row->Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){row.forEach{m->OutlinedButton(onClick={mins=m.toString()},modifier=Modifier.weight(1f),colors=ButtonDefaults.outlinedButtonColors(containerColor=if(mins==m.toString())Lux.Gold.copy(alpha=.15f)else Color.Transparent)){Text(dDuration(m.toLong()))}}}};OutlinedTextField(mins,{mins=it.filter{c->c.isDigit()}.take(3)},label={Text("مدة مخصصة بالدقائق")},singleLine=true,shape=DiscSmall,modifier=Modifier.fillMaxWidth())}}
       item{DiscCard{Text("تاريخ العملية",fontWeight=FontWeight.Bold);OutlinedButton(onClick={val date=runCatching{LocalDate.parse(day)}.getOrDefault(LocalDate.parse(dToday()));android.app.DatePickerDialog(context,{_,y,m,d->day=LocalDate.of(y,m+1,d).toString()},date.year,date.monthValue-1,date.dayOfMonth).apply{datePicker.maxDate=System.currentTimeMillis()}.show()},modifier=Modifier.fillMaxWidth()){Icon(Icons.Rounded.CalendarMonth,null);Spacer(Modifier.width(8.dp));Text(day)};OutlinedTextField(note,{note=it.take(500)},label={Text("ملاحظات اختيارية")},modifier=Modifier.fillMaxWidth(),shape=DiscSmall,minLines=2)}}
       item{Text(if(kind=="reward")"تضاف المكافأة للأجر بالسعر العادي بعد اعتماد المدير."else "تسجل المخالفة للمراجعة دون خصم تلقائي من الأجر.",style=MaterialTheme.typography.bodySmall,color=Lux.Muted)}
      }
     }
    }
   }
  }
 }
 if(submitConfirm)AlertDialog(onDismissRequest={if(!busy)submitConfirm=false},icon={Icon(Icons.Rounded.FactCheck,null,tint=Lux.Gold)},title={Text("تأكيد العملية")},text={Column(verticalArrangement=Arrangement.spacedBy(8.dp)){Text(selected?.ds("name").orEmpty(),fontWeight=FontWeight.Bold);Text(selectedReason?.ds("label").orEmpty());Text((if(kind=="reward")"+" else "−")+dDuration(mins.toLongOrNull()?:0)+" · "+day);Text("ترسل إلى سجل الاعتماد.",color=Lux.Muted)}},confirmButton={Button(enabled=!busy,onClick={val args=buildJsonObject{put("p_id",req);put("p_worker",worker);put("p_day",day);put("p_code",reason);put("p_minutes",mins.toInt());put("p_note",note)};action{Pro.rpcJson("chronos_discipline_add",args);submitConfirm=false;wizard=false;page="events";filter="all";scope.launch{snack.showSnackbar("تم تسجيل العملية")}}}){Text("إرسال")}},dismissButton={TextButton(enabled=!busy,onClick={submitConfirm=false}){Text("رجوع")}})
 decision?.let{d->AlertDialog(onDismissRequest={if(!busy)decision=null},title={Text(dStatus(d.third))},text={
  Column(Modifier.verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(8.dp)){
   OutlinedTextField(decisionNote,{decisionNote=it.take(200)},label={Text("سبب القرار")},modifier=Modifier.fillMaxWidth())
   if(d.third=="paid"){Text("أكد فقط بعد تسليم المال فعلياً");Row(Modifier.horizontalScroll(rememberScrollState())){listOf("cash" to "نقداً","transfer" to "تحويل","other" to "أخرى").forEach{(m,label)->DiscFilter(label,method==m,{method=m})}};if(method=="cash")listOf("reception" to "صندوق الاستقبال","vault1" to "الخزنة 1","vault2" to "الخزنة 2","none" to "بدون خزينة").forEach{(s,label)->Row(verticalAlignment=Alignment.CenterVertically){RadioButton(source==s,{source=s});Text(label)}}}
  }
 },confirmButton={Button(enabled=!busy&&decisionNote.isNotBlank(),onClick={val args=buildJsonObject{put("p_id",d.second);put("p_status",d.third);put("p_note",decisionNote);if(d.first=="request"){put("p_method",if(d.third=="paid")JsonPrimitive(method) else JsonNull);put("p_source",if(d.third=="paid"&&method=="cash"&&source!="none")JsonPrimitive(source) else JsonNull)}};action{Pro.rpcJson(if(d.first=="event")"chronos_discipline_decide" else "chronos_workforce_decide",args);decision=null;scope.launch{snack.showSnackbar("تم حفظ القرار")}}}){Text("تأكيد")}},dismissButton={TextButton(onClick={decision=null},enabled=!busy){Text("رجوع")}})}
}
@Composable internal fun WorkerDiscipline(vm:ProViewModel){
 val scope=rememberCoroutineScope();var data by remember(vm.me?.id){mutableStateOf<JsonObject?>(null)}
 var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};var kind by remember{mutableStateOf("advance")}
 var amount by remember{mutableStateOf("5000")};var note by remember{mutableStateOf("")};var req by remember{mutableStateOf(UUID.randomUUID().toString())}
 fun run(block:suspend ()->Unit){if(busy)return;scope.launch{busy=true;error="";try{block();data=Pro.rpcJson("chronos_workforce_my") as? JsonObject}catch(e:CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}finally{busy=false}}}
 LaunchedEffect(vm.me?.id){run{}}
 LuxCard(Modifier.fillMaxWidth(),highlight=true){Text("مساحتي المهنية",style=MaterialTheme.typography.titleLarge);TextButton(onClick={run{}},enabled=!busy){Text("تحديث")};if(error.isNotEmpty())Text(error,color=Lux.Danger)
 Row{TextButton(onClick={kind="advance"}){Text("طلب تسبيق")};TextButton(onClick={kind="review"}){Text("طلب مراجعة")}}
 if(kind=="advance"){Row(Modifier.horizontalScroll(rememberScrollState())){listOf(1000,2000,5000,10000).forEach{a->TextButton(onClick={amount=a.toString()}){Text(a.toString())}}};OutlinedTextField(amount,{amount=it.filter{c->c.isDigit()}.take(7)},label={Text("المبلغ بالدينار")})}
 OutlinedTextField(note,{note=it.take(500)},label={Text("ملاحظة / سبب المراجعة")})
 Button(enabled=!busy&&(if(kind=="advance")(amount.toLongOrNull()?:0)>0 else note.isNotBlank()),onClick={val args=buildJsonObject{put("p_id",req);put("p_kind",kind);put("p_amount",if(kind=="advance")amount.toLong()*100 else 0L);put("p_note",note)};run{Pro.rpcJson("chronos_workforce_request",args);req=UUID.randomUUID().toString();note=""}}){Text("إرسال الطلب")}
 }
 data?.dr("events").orEmpty().forEach{e->LuxCard(Modifier.fillMaxWidth()){Text((if(e.ds("kind")=="reward")"+" else "−")+e.dn("minutes")+" د · "+dStatus(e.ds("status")),color=if(e.ds("kind")=="reward")Lux.Success else Lux.Danger);Text(e.ds("reason_label"));Text(e.ds("day")+" · "+e.ds("note"));if(e.dn("amount")>0)Text(dMoney(e.dn("amount")));Text(e.ds("decision_note"),color=Lux.Muted)}}
 data?.dr("requests").orEmpty().forEach{r->LuxCard(Modifier.fillMaxWidth()){Text((if(r.ds("kind")=="advance")"تسبيق "+dMoney(r.dn("amount")) else "طلب مراجعة")+" · "+dStatus(r.ds("status")));Text(r.ds("note"));Text(r.ds("decision_note"),color=Lux.Muted)}}
}
