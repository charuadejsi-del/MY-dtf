package com.mydtf.client.ui.shop

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ShoppingBag
import androidx.compose.material.icons.rounded.ShoppingCart
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.ArrowBack
import androidx.activity.compose.BackHandler
import coil.compose.AsyncImage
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
@Serializable private data class Product(val id:String,val name:String,val service_id:String,val variants:List<Variant>,val photo_url:String?=null)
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
 var page by remember{mutableStateOf("catalog")};var productId by remember{mutableStateOf<String?>(null)}
 var selectedColor by remember{mutableStateOf("")};var selectedSize by remember{mutableStateOf("")};var own by remember{mutableStateOf(false)};var quantity by remember{mutableStateOf(1)};var placement by remember{mutableStateOf("front")};var design by remember{mutableStateOf("ready")};var filter by remember{mutableStateOf("")}
 var confirm by remember{mutableStateOf<Pair<Quote,Boolean>?>(null)}
 val picker=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()){attachment=it}
 suspend fun load(){products=catalog();requests=quotes()}
 fun run(block:suspend()->Unit){if(busy)return;busy=true;error="";scope.launch{try{block()}catch(e:kotlinx.coroutines.CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}finally{busy=false}}}
 LaunchedEffect(Unit){run{load()}}
 fun available(v:Variant):Int=(v.stock-cart.filter{it.origin=="workshop"&&it.variant.id==v.id}.sumOf{it.quantity.toIntOrNull()?:0}).coerceAtLeast(0)
 fun open(p:Product){val v=p.variants.firstOrNull{available(it)>0}?:p.variants.firstOrNull();productId=p.id;own=p.variants.none{available(it)>0};selectedColor=v?.color.orEmpty();selectedSize=v?.label.orEmpty();quantity=1;placement="front";design="ready";page="product";error=""}
 fun back(){if(page=="catalog")onBack() else {page="catalog";error=""}}
 BackHandler(page!="catalog"){back()}
 val locked=busy||requestId!=null
 val selected=products.firstOrNull{it.id==productId}
 val variant=selected?.variants?.filter{it.color.orEmpty()==selectedColor&&it.label==selectedSize}?.let{vs->if(own)vs.firstOrNull() else vs.firstOrNull{available(it)>0}?:vs.firstOrNull()}
 val visible=products.filter{(filter.isEmpty()||it.service_id==filter)&&it.name.contains(search,true)}
 Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).statusBarsPadding()){
  Row(Modifier.fillMaxWidth().padding(horizontal=12.dp,vertical=4.dp),verticalAlignment=Alignment.CenterVertically){
   if(page!="catalog")IconButton(onClick={back()}){Icon(Icons.Rounded.ArrowBack,"رجوع")}
   Column(Modifier.weight(1f)){Text(when(page){"product"->selected?.name?:"المنتج";"cart"->"سلة المشتريات";"quotes"->"عروض الأسعار";else->"متجر debieb Graphic"},style=MaterialTheme.typography.titleLarge,maxLines=1);Text("NEXUS SMART STORE · 059",style=MaterialTheme.typography.labelSmall,color=Lux.Muted)}
   IconButton(onClick={run{load()}},enabled=!busy){Icon(Icons.Rounded.Refresh,"تحديث",tint=Lux.Gold)}
   IconButton(onClick={page="cart"}){BadgedBox(badge={if(cart.isNotEmpty())Badge{Text(cart.size.toString())}}){Icon(Icons.Rounded.ShoppingCart,"السلة",tint=Lux.Gold)}}
  }
  Row(Modifier.fillMaxWidth().padding(horizontal=12.dp),horizontalArrangement=Arrangement.spacedBy(6.dp)){
   listOf("catalog" to "المنتجات","cart" to "السلة","quotes" to "عروضي").forEach{(k,t)->FilterChip(selected=page==k||(page=="product"&&k=="catalog"),onClick={page=k;error=""},label={Text(t)},modifier=Modifier.weight(1f))}
  }
  if(busy)LinearProgressIndicator(Modifier.fillMaxWidth(),color=Lux.Gold)
  key(page,productId){
  LazyColumn(Modifier.weight(1f).fillMaxWidth(),contentPadding=PaddingValues(12.dp,8.dp,12.dp,24.dp),verticalArrangement=Arrangement.spacedBy(10.dp)){
  if(error.isNotBlank())item{Text(error,color=Lux.Danger)}
  if(msg.isNotBlank())item{Text(msg,color=Lux.Success)}
  if(page=="catalog"){
   item{LuxField(search,{search=it},"ابحث عن منتج")}
   item{LazyRow(horizontalArrangement=Arrangement.spacedBy(6.dp)){items(listOf("")+products.map{it.service_id}.distinct()){v->FilterChip(selected=filter==v,onClick={filter=v},label={Text(if(v.isEmpty())"الكل" else v.uppercase())})}}}
   if(!busy&&visible.isEmpty())item{Text("لا توجد منتجات متاحة حالياً",color=Lux.Muted)}
   items(visible.chunked(2)){pair->Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(10.dp)){
    pair.forEach{p->LuxCard(Modifier.weight(1f),onClick={open(p)},padding=PaddingValues(10.dp)){
     ProductVisual(p,Modifier.fillMaxWidth().height(112.dp))
     Spacer(Modifier.height(8.dp));Text(p.name,style=MaterialTheme.typography.titleMedium,maxLines=2);Text(p.service_id.uppercase(),color=Lux.Muted,style=MaterialTheme.typography.labelSmall)
     val min=p.variants.filter{it.stock>0}.minOfOrNull{it.sale_price};Text(if(min!=null)"من "+formatDa(min) else "غير متوفر",color=Lux.GoldLight,style=MaterialTheme.typography.titleSmall)
     TextButton(onClick={open(p)},modifier=Modifier.fillMaxWidth()){Text("تخصيص المنتج")}
    }};if(pair.size==1)Spacer(Modifier.weight(1f))
   }}
   item{GhostButton("طباعة الملفات فقط",onPrint,Modifier.fillMaxWidth())}
  }
  if(page=="product"&&selected!=null){
   item{LuxCard(Modifier.fillMaxWidth(),padding=PaddingValues(12.dp)){Box(Modifier.fillMaxWidth().height(190.dp),contentAlignment=Alignment.Center){ProductVisual(selected,Modifier.fillMaxSize());if(!selected.photo_url.isNullOrBlank()&&attachment!=null&&ctx.contentResolver.getType(attachment!!)?.startsWith("image/")==true)AsyncImage(model=attachment,contentDescription="معاينة التصميم",modifier=Modifier.fillMaxWidth(.35f).fillMaxHeight(.36f),contentScale=androidx.compose.ui.layout.ContentScale.Fit)};Text(selected.name,style=MaterialTheme.typography.headlineSmall);Text(selected.service_id.uppercase(),color=Lux.Muted)}}
   item{LuxCard(Modifier.fillMaxWidth()){
    Text("مصدر المنتج",style=MaterialTheme.typography.titleMedium)
    Choices(listOf("workshop" to "من الورشة","customer" to "عندي المنتج"),if(own)"customer" else "workshop",!locked){v->own=v=="customer";val choices=selected.variants.filter{own||available(it)>0};val current=choices.firstOrNull{it.color.orEmpty()==selectedColor&&it.label==selectedSize}?:choices.firstOrNull();if(current!=null){selectedColor=current.color.orEmpty();selectedSize=current.label};quantity=1}
    Text("اللون",style=MaterialTheme.typography.titleMedium)
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(6.dp)){
      selected.variants.map{it.color.orEmpty()}.distinct().forEach{c->
       val enabled=selected.variants.any{it.color.orEmpty()==c&&(own||available(it)>0)}
       FilterChip(selected=selectedColor==c,onClick={selectedColor=c;val variants=selected.variants.filter{it.color.orEmpty()==c&&(own||available(it)>0)};selectedSize=(variants.firstOrNull{it.label==selectedSize}?:variants.firstOrNull())?.label.orEmpty();quantity=1},enabled=!locked&&enabled,label={Text(c.ifEmpty{"بدون لون"})},leadingIcon={colorSample(c)?.let{Box(Modifier.size(17.dp).clip(CircleShape).background(it).border(1.dp,Lux.outline,CircleShape))}})
      }
    }
    Text("المقاس / النوع",style=MaterialTheme.typography.titleMedium)
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(6.dp)){selected.variants.filter{it.color.orEmpty()==selectedColor}.map{it.label}.distinct().forEach{label->FilterChip(selected=label==selectedSize,onClick={selectedSize=label;quantity=1},enabled=!locked&&selected.variants.any{it.label==label&&it.color.orEmpty()==selectedColor&&(own||available(it)>0)},label={Text(label)})}}
    Text(if(own)"سلعة الزبون" else if(variant!=null&&available(variant)>0)"متوفر" else "نفد المخزون",color=Lux.Muted)
    Spacer(Modifier.height(8.dp));Text("مكان الطباعة");Choices(listOf("front" to "أمام","back" to "خلف","both" to "جهتين","other" to "آخر"),placement,!locked){placement=it}
    Text("التصميم");Choices(listOf("ready" to "جاهز","modify" to "تعديل","new" to "جديد"),design,!locked){design=it}
    GhostButton(if(attachment==null)"إرفاق تصميم للعرض" else "تغيير التصميم",{picker.launch(arrayOf("image/png","image/jpeg","image/webp","application/pdf"))},enabled=!locked,modifier=Modifier.fillMaxWidth())
    if(attachment!=null){Text(if(selected.photo_url.isNullOrBlank())"تم إرفاق الملف — لا توجد صورة للمنتج للمعاينة" else "المعاينة تقريبية فقط؛ ملف واحد مشترك لطلب العرض.",style=MaterialTheme.typography.bodySmall,color=Lux.Muted);GhostButton("إزالة التصميم",{attachment=null},enabled=!locked)}
    Row(verticalAlignment=Alignment.CenterVertically){Text("الكمية",modifier=Modifier.weight(1f));OutlinedButton(onClick={quantity=(quantity-1).coerceAtLeast(1)},enabled=!locked&&quantity>1){Text("−")};Text(quantity.toString(),modifier=Modifier.padding(12.dp));OutlinedButton(onClick={quantity++},enabled=!locked&&quantity<(if(own)1000 else variant?.let{available(it)}?:0)){Text("+")}}
    Text("سعر المنتجات فقط",color=Lux.Muted);Text(formatDa(if(own)0.0 else (variant?.sale_price?:0.0)*quantity),color=Lux.Gold,style=MaterialTheme.typography.headlineSmall)
    GoldButton("إضافة إلى السلة",onClick={
      val v=variant;if(v!=null){if(cart.isNotEmpty()&&cart.first().product.service_id!=selected.service_id){error="أرسل عرضاً منفصلاً لكل خدمة";return@GoldButton};cart=cart+CartLine(product=selected,variant=v,quantity=quantity.toString(),origin=if(own)"customer" else "workshop",placement=placement,design=design);page="cart";error=""}
    },enabled=!locked&&variant!=null&&(own||quantity<=available(variant)),modifier=Modifier.fillMaxWidth())
   }}
  }
  if(page=="cart"){
   if(cart.isEmpty())item{LuxCard(Modifier.fillMaxWidth()){Text("سلة المشتريات فارغة");GhostButton("تصفح المنتجات",{page="catalog"})}}
   items(cart,key={it.key}){x->LuxCard(Modifier.fillMaxWidth(),padding=PaddingValues(12.dp)){
    Row(verticalAlignment=Alignment.CenterVertically){ProductVisual(x.product,Modifier.size(72.dp));Spacer(Modifier.width(10.dp));Column(Modifier.weight(1f)){Text(x.product.name,style=MaterialTheme.typography.titleMedium);Text(x.variant.label+" · "+x.variant.color.orEmpty(),color=Lux.Muted);Text(x.quantity+" قطعة · "+if(x.origin=="workshop")formatDa(x.variant.sale_price*(x.quantity.toIntOrNull()?:0)) else "سلعة الزبون")}}
    Text("الطباعة: "+(mapOf("front" to "أمام","back" to "خلف","both" to "جهتين","other" to "آخر")[x.placement]?:x.placement)+" · "+(mapOf("ready" to "جاهز","modify" to "تعديل","new" to "جديد")[x.design]?:x.design),color=Lux.Muted)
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
   cart=emptyList();note="";requestId=null;uploaded=null;attachment=null;msg="أُرسل طلب العرض إلى الورشة";page="quotes";load()
  }},enabled=!busy,modifier=Modifier.fillMaxWidth())
 }}
 }
 if(page=="quotes"){
 if(requests.isEmpty()&&!busy)item{Text("لا توجد عروض أسعار بعد",color=Lux.Muted)}
 item{SectionTitle("عروض الأسعار الخاصة بي")}
 items(requests,key={it.id}){q->LuxCard(Modifier.fillMaxWidth()){Text(states[q.state]?:q.state,style=MaterialTheme.typography.titleMedium)
  q.items.forEach{Text(it.quantity.toString()+" × "+it.product_name+" · "+it.variant_name)}
  q.amount?.let{Text(formatDa(it),style=MaterialTheme.typography.headlineSmall)};q.offer_note?.let{Text(it)};q.promised_at?.let{Text("موعد مقترح: "+it.take(16).replace('T',' '))}
  if(q.state=="offered")GoldButton("أوافق على العرض",{confirm=q to true},enabled=!busy,modifier=Modifier.fillMaxWidth())
  if(q.state in listOf("requested","offered"))GhostButton("إلغاء",{confirm=q to false},enabled=!busy)
  q.order_id?.let{oid->GoldButton("متابعة الطلبية",{onOrder(oid)},modifier=Modifier.fillMaxWidth())}
 }}
 }
 }
 }
 }
 confirm?.let{(q,accept)->AlertDialog(onDismissRequest={confirm=null},title={Text(if(accept)"تأكيد الموافقة" else "إلغاء العرض")},text={Text(if(accept)formatDa(q.amount?:0.0) else "هل تريد إلغاء الطلب؟")},confirmButton={TextButton(onClick={confirm=null;run{Supa.client.postgrest.rpc("dtf_client_quote_decide",buildJsonObject{put("p_id",q.id);put("p_accept",accept);put("p_amount",q.amount);put("p_updated",q.updated_at)});load()}}){Text("تأكيد")}},dismissButton={TextButton(onClick={confirm=null}){Text("رجوع")}})}
}

private fun colorSample(value:String):Color?=when(value.trim().lowercase()){"أبيض","ابيض","white","blanc"->Color.White;"أسود","اسود","black","noir"->Color.Black;"بيج","beige","bage"->Color(0xFFD8C3A3);"أحمر","احمر","red","rouge"->Color(0xFFB91C1C);"أزرق","ازرق","blue","bleu"->Color(0xFF2563EB);else->null}
@Composable private fun ProductVisual(p:Product,modifier:Modifier){
 Box(modifier.clip(RoundedCornerShape(14.dp)).background(Lux.Gold.copy(alpha=.07f)),contentAlignment=Alignment.Center){
  if(!p.photo_url.isNullOrBlank())AsyncImage(model=p.photo_url,contentDescription=p.name,modifier=Modifier.fillMaxSize(),contentScale=androidx.compose.ui.layout.ContentScale.Fit)
  else Icon(Icons.Rounded.ShoppingBag,contentDescription=null,tint=Lux.Gold.copy(alpha=.65f),modifier=Modifier.size(48.dp))
 }
}
