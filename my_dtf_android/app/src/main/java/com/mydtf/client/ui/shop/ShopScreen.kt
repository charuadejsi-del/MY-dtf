package com.mydtf.client.ui.shop

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.mydtf.client.data.Supa
import com.mydtf.client.data.friendlyError
import com.mydtf.client.ui.components.*
import com.mydtf.client.ui.theme.Lux
import com.mydtf.core.formatDa
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.storage.storage
import io.ktor.http.ContentType
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerialName
import kotlinx.serialization.json.*
import java.util.UUID

@Serializable private data class Variant(val id:String,val label:String,val color:String?=null,val stock:Int,val sale_price:Double)
@Serializable private data class Product(val id:String,val name:String,val service_id:String,val variants:List<Variant>)
@Serializable private data class QuoteLine(val product_name:String,val variant_name:String,val quantity:Int)
@Serializable private data class Quote(val id:String,val state:String,val items:List<QuoteLine>,val amount:Double?=null,val offer_note:String?=null,val promised_at:String?=null,val updated_at:String,val order_id:String?=null)
private data class CartLine(val key:String=UUID.randomUUID().toString(),val product:Product,val variant:Variant,val quantity:String="1",val origin:String="workshop",val placement:String="front",val design:String="ready")
private val states=mapOf("requested" to "بانتظار عرض السعر","offered" to "عرض جاهز","accepted" to "تمت الموافقة — بانتظار إنشاء الطلبية","declined" to "ملغى","converted" to "تم إنشاء الطلبية")
private suspend fun catalog()=Supa.client.postgrest.rpc("dtf_client_catalog").decodeAs<List<Product>>()
private suspend fun quotes()=Supa.client.postgrest.rpc("dtf_client_quotes_list").decodeAs<List<Quote>>()
@Composable private fun Choices(values:List<Pair<String,String>>,selected:String,enabled:Boolean,onSelect:(String)->Unit){
 Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(4.dp)){values.forEach{(key,label)->FilterChip(selected=key==selected,onClick={onSelect(key)},enabled=enabled,label={Text(label)},modifier=Modifier.weight(1f))}}
}
@Composable fun ShopScreen(onBack:()->Unit,onOrder:(String)->Unit,onPrint:()->Unit){
 val ctx=LocalContext.current;val scope=rememberCoroutineScope()
 var products by remember{mutableStateOf(emptyList<Product>())};var requests by remember{mutableStateOf(emptyList<Quote>())}
 var cart by remember{mutableStateOf(emptyList<CartLine>())};var search by remember{mutableStateOf("")};var note by remember{mutableStateOf("")};var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};var msg by remember{mutableStateOf("")}
 var requestId by remember{mutableStateOf<String?>(null)};var uploaded by remember{mutableStateOf<String?>(null)};var attachment by remember{mutableStateOf<Uri?>(null)}
 var confirm by remember{mutableStateOf<Pair<Quote,Boolean>?>(null)}
 val picker=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()){attachment=it}
 suspend fun load(){products=catalog();requests=quotes()}
 fun run(block:suspend()->Unit){if(busy)return;busy=true;error="";scope.launch{try{block()}catch(e:kotlinx.coroutines.CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}finally{busy=false}}}
 LaunchedEffect(Unit){run{load()}}
 fun add(p:Product,v:Variant,own:Boolean){if(cart.isNotEmpty()&&cart.first().product.service_id!=p.service_id){error="أرسل عرضاً منفصلاً لكل خدمة";return};cart=cart+CartLine(product=p,variant=v,origin=if(own)"customer" else "workshop")}
 fun change(x:CartLine){cart=cart.map{if(it.key==x.key)x else it}}
 val locked=busy||requestId!=null
 LazyColumn(Modifier.fillMaxSize(),contentPadding=PaddingValues(16.dp,16.dp,16.dp,100.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
 item{LuxCard(Modifier.fillMaxWidth(),highlight=true){Text("NEXUS CLIENT X10 · 058",color=Lux.GoldLight,style=MaterialTheme.typography.labelSmall);Text("متجر debieb Graphic",style=MaterialTheme.typography.headlineSmall);Text("خصص منتجك — السعر النهائي بعد عرض الورشة",color=Lux.Muted);GhostButton("رجوع",onBack);GhostButton("طباعة الملفات فقط",onPrint);GhostButton("تحديث",{run{load()}},enabled=!busy)}}
 if(error.isNotBlank())item{Text(error,color=Lux.Danger)}
 if(msg.isNotBlank())item{Text(msg,color=Lux.Success)}
 item{LuxField(search,{search=it},"ابحث عن منتج")}
 items(products.filter{it.name.contains(search,true)||it.service_id.contains(search,true)},key={it.id}){p->
  LuxCard(Modifier.fillMaxWidth()){Text(p.name,style=MaterialTheme.typography.titleLarge);Text(p.service_id.uppercase(),color=Lux.Muted)
   p.variants.forEach{v->HorizontalDivider();Text(listOfNotNull(v.label,v.color).joinToString(" · "));Text(formatDa(v.sale_price)+" · "+if(v.stock>0)"متوفر ("+v.stock+")" else "نفد المخزون");Row(horizontalArrangement=Arrangement.spacedBy(6.dp)){GhostButton("إضافة للسلة",{add(p,v,false)},Modifier.weight(1f),enabled=!locked&&v.stock>0);GhostButton("عندي المنتج",{add(p,v,true)},Modifier.weight(1f),enabled=!locked)}}
  }
 }
 item{SectionTitle("سلة التخصيص · "+cart.size)}
 items(cart,key={it.key}){x->LuxCard(Modifier.fillMaxWidth()){
  Text(x.product.name+" · "+x.variant.label+" "+x.variant.color.orEmpty(),style=MaterialTheme.typography.titleMedium)
  Text(if(x.origin=="workshop")"من الورشة" else "سلعة الزبون",color=Lux.Muted)
  LuxField(x.quantity,{if(!locked)change(x.copy(quantity=it.filter(Char::isDigit).take(4)))},"الكمية")
  Text("مكان الطباعة");Choices(listOf("front" to "الأمام","back" to "الخلف","both" to "الجانبان","other" to "آخر"),x.placement,!locked){change(x.copy(placement=it))}
  Text("التصميم");Choices(listOf("ready" to "جاهز","modify" to "تعديل","new" to "جديد"),x.design,!locked){change(x.copy(design=it))}
  GhostButton("حذف",{cart=cart.filter{it.key!=x.key}},enabled=!locked)
 }}
 if(cart.isNotEmpty())item{LuxCard(Modifier.fillMaxWidth()){
  Text("سعر المنتجات فقط: "+formatDa(cart.sumOf{if(it.origin=="workshop")it.variant.sale_price*(it.quantity.toIntOrNull()?:0) else 0.0}),style=MaterialTheme.typography.titleMedium)
  Text("لا يشمل الطباعة أو الضغط أو التوصيل، ولا يحجز المخزون.",color=Lux.Muted)
  LuxField(note,{if(!locked)note=it.take(2000)},"ملاحظات التصميم",singleLine=false,minLines=2)
  GhostButton(if(attachment==null)"إرفاق تصميم اختياري (20 MB)" else "ملف مرفق — تغيير",{picker.launch(arrayOf("image/png","image/jpeg","image/webp","application/pdf"))},enabled=!locked)
  GoldButton("إرسال طلب عرض السعر",onClick={run{
   require(cart.all{(it.quantity.toIntOrNull()?:0) in 1..1000}){"كمية غير صالحة"}
   val id=requestId?:UUID.randomUUID().toString().also{requestId=it}
   val uri=attachment
   if(uri!=null&&uploaded==null){
    val mime=ctx.contentResolver.getType(uri).orEmpty();val ext=mapOf("image/png" to "png","image/jpeg" to "jpg","image/webp" to "webp","application/pdf" to "pdf")[mime]?:error("نوع ملف غير مدعوم")
    val bytes=withContext(Dispatchers.IO){ctx.contentResolver.openInputStream(uri)?.use{input->val out=java.io.ByteArrayOutputStream();val buf=ByteArray(8192);while(true){val n=input.read(buf);if(n<0)break;require(out.size()+n<=20*1024*1024){"الملف أكبر من 20 MB"};out.write(buf,0,n)};out.toByteArray()}?:error("تعذر قراءة الملف")}
    val uid=Supa.client.auth.currentUserOrNull()?.id?:error("سجل الدخول")
    val path="$uid/quotes/$id/design.$ext"
    Supa.client.storage.from(Supa.BUCKET).upload(path,bytes){upsert=false;contentType=ContentType.parse(mime)}
    uploaded=path
   }
   val lines=buildJsonArray{cart.forEach{x->add(buildJsonObject{put("variant_id",x.variant.id);put("quantity",x.quantity.toInt());put("origin",x.origin);put("placement",x.placement);put("design",x.design)})}}
   Supa.client.postgrest.rpc("dtf_client_quote_request",buildJsonObject{put("p_id",id);put("p_items",lines);put("p_note",note);put("p_attachment",uploaded)})
   cart=emptyList();note="";requestId=null;uploaded=null;attachment=null;msg="أُرسل طلب العرض إلى الورشة";load()
  }},enabled=!busy,modifier=Modifier.fillMaxWidth())
 }}
 item{SectionTitle("عروض الأسعار الخاصة بي")}
 items(requests,key={it.id}){q->LuxCard(Modifier.fillMaxWidth()){Text(states[q.state]?:q.state,style=MaterialTheme.typography.titleMedium)
  q.items.forEach{Text(it.quantity.toString()+" × "+it.product_name+" · "+it.variant_name)}
  q.amount?.let{Text(formatDa(it),style=MaterialTheme.typography.headlineSmall)};q.offer_note?.let{Text(it)};q.promised_at?.let{Text("موعد مقترح: "+it.take(16).replace('T',' '))}
  if(q.state=="offered")GoldButton("أوافق على العرض",{confirm=q to true},enabled=!busy,modifier=Modifier.fillMaxWidth())
  if(q.state in listOf("requested","offered"))GhostButton("إلغاء",{confirm=q to false},enabled=!busy)
  q.order_id?.let{oid->GoldButton("متابعة الطلبية",{onOrder(oid)},modifier=Modifier.fillMaxWidth())}
 }}
 }
 confirm?.let{(q,accept)->AlertDialog(onDismissRequest={confirm=null},title={Text(if(accept)"تأكيد الموافقة" else "إلغاء العرض")},text={Text(if(accept)formatDa(q.amount?:0.0) else "هل تريد إلغاء الطلب؟")},confirmButton={TextButton(onClick={confirm=null;run{Supa.client.postgrest.rpc("dtf_client_quote_decide",buildJsonObject{put("p_id",q.id);put("p_accept",accept);put("p_amount",q.amount);put("p_updated",q.updated_at)});load()}}){Text("تأكيد")}},dismissButton={TextButton(onClick={confirm=null}){Text("رجوع")}})}
}
