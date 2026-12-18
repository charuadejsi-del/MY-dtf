package com.mydtf.pro
import com.mydtf.client.ui.components.LiquidAlertDialog
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.mydtf.client.ui.components.*
import com.mydtf.client.ui.theme.Lux
import com.mydtf.core.formatDa
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerialName
@Serializable data class ConfirmationInfo(
 @SerialName("needs_confirmation") val pending:Boolean=false,
 @SerialName("can_confirm") val allowed:Boolean=false,
 @SerialName("client_name") val name:String?=null,
 @SerialName("client_phone") val phone:String?=null,
 @SerialName("client_code") val code:String?=null,
 @SerialName("confirmation_total") val total:Double?=null,
 @SerialName("service_id") val service:String?=null,
 @SerialName("confirmed_name") val confirmedName:String?=null,
 @SerialName("confirmed_at") val confirmedAt:String?=null,
 val trusted:Boolean=false,
 @SerialName("confirmation_has_files") val hasFiles:Boolean?=null
)
@Composable fun ConfirmationCard(vm:ProViewModel,id:String,status:String,meters:Double,note:String?,info:ConfirmationInfo,onDone:()->Unit={}){
 if(!info.pending){if(info.trusted)Text("⭐ زبون مميّز",color=Lux.GoldLight);info.confirmedAt?.let{Text("تم التأكيد · "+info.confirmedName.orEmpty()+" · "+com.mydtf.client.ui.formatDate(it),color=Lux.Success)};return}
 val ctx=LocalContext.current
 var dialog by remember(id){mutableStateOf("")};var reason by remember(id){mutableStateOf("")};var message by remember(id){mutableStateOf<String?>(null)}
 Column(Modifier.fillMaxWidth().border(2.dp,Color(0xFFFB923C),RoundedCornerShape(12.dp)).padding(10.dp),verticalArrangement=Arrangement.spacedBy(6.dp)){
  Text("📞 يحتاج تأكيد — اتصل بالزبون",color=Color(0xFFFB923C),style=MaterialTheme.typography.titleMedium)
  Text(listOfNotNull(info.name,info.code,info.phone).joinToString(" · "))
  info.phone?.takeIf{it.isNotBlank()}?.let{ph->GhostButton("اتصال · "+ph,{runCatching{ctx.startActivity(Intent(Intent.ACTION_DIAL,Uri.parse("tel:"+ph))) }},Modifier.fillMaxWidth())}
  Text("تحقق من الملفات والخدمة "+Svc.name(info.service)+" والعرض والطول "+m2(meters)+" والسعر "+(info.total?.let{formatDa(it)}?:"—"),color=Lux.Muted)
  note?.let{Text(it,color=Lux.Muted)}
  if(info.trusted)Text("⭐ زبون موثوق — التأكيد اليدوي مطلوب",color=Lux.GoldLight)
  if(info.hasFiles==false)Text("بانتظار رفع ملفات الطلبية",color=Lux.Muted)
  if(info.allowed){GoldButton("تأكيد الطلبية",{reason="";dialog="confirm"},Modifier.fillMaxWidth(),enabled=!vm.busy&&info.hasFiles!=false);if(status in listOf("new","ready_to_print"))GhostButton("رفض الطلبية",{reason="";dialog="reject"},Modifier.fillMaxWidth(),enabled=!vm.busy)}else Text("التأكيد متاح للموظف المخوّل حسب نوع الطلبية",color=Lux.Muted)
  message?.let{Text(it,color=Lux.Danger)}
 }
 if(dialog.isNotEmpty())LiquidAlertDialog(onDismissRequest={dialog=""},title={Text(if(dialog=="reject")"سبب الرفض" else "تأكيد الاتصال بالزبون")},text={Column(verticalArrangement=Arrangement.spacedBy(6.dp)){
  if(dialog=="reject")listOf("الزبون ألغى","الملف غير صالح","لا يرد").forEach{r->TextButton(onClick={reason=r}){Text(r)}} else Text("هل راجعت الملفات والمقاسات والسعر مع الزبون؟")
  LuxField(reason,{reason=it.take(1000)},if(dialog=="reject")"السبب إجباري" else "ملاحظة اختيارية")
 }},confirmButton={TextButton(enabled=dialog!="reject"||reason.isNotBlank(),onClick={val reject=dialog=="reject";dialog="";vm.actOrder(onDone={e->message=e;if(e==null)onDone()}){if(reject)Pro.rejectUnconfirmed(id,reason.trim()) else Pro.confirmOrder(id,reason.trim().ifBlank{null})}}){Text("تأكيد")}},dismissButton={TextButton(onClick={dialog=""}){Text("إلغاء")}})
}
@Composable fun WorkConfirmation(vm:ProViewModel,o:WorkOrder){ConfirmationCard(vm,o.id,o.status,o.billedMeters,o.clientNote,ConfirmationInfo(o.needsConfirmation,o.canConfirm,o.clientName,o.clientPhone,o.clientCode,o.confirmationTotal,o.serviceId,o.confirmedName,o.confirmedAt,o.trusted,o.confirmationHasFiles))}
