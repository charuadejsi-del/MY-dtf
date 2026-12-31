package com.mydtf.client.ui.shop

import com.mydtf.core.tr

import com.mydtf.client.ui.components.LiquidAlertDialog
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
import androidx.compose.foundation.verticalScroll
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
@Serializable private data class QuoteLine(val product_name:String,val variant_name:String,val quantity:Int,val designs:List<JsonObject> = emptyList())
@Serializable private data class Quote(val id:String,val state:String,val items:List<QuoteLine>,val amount:Double?=null,val offer_note:String?=null,val promised_at:String?=null,val updated_at:String,val order_id:String?=null)
private data class StudioDesign(val key:String=UUID.randomUUID().toString(),val uri:Uri,val name:String,val zone:String,val width:String="",val height:String="",val note:String="",val x:Float=0f,val y:Float=0f,val rotation:Float=0f)
private fun shirtProduct(name:String)=Regex("t[\\s_-]*shirts?|tee[\\s_-]*shirts?|تي[\\s_-]*شيرت|تيشورت|قميص قصير|tricot",RegexOption.IGNORE_CASE).containsMatchIn(name)
private fun StudioDesign.layoutNote():String{val suffix="[3D: X=$x cm; Y=$y cm; R=$rotation°; zone=$zone]";return note.take((299-suffix.length).coerceAtLeast(0))+" "+suffix}
private val studioZones get()=listOf("front" to tr("الصدر"),"back" to tr("الظهر"),"heart" to tr("جهة القلب"),"right_sleeve" to tr("الكم الأيمن"),"left_sleeve" to tr("الكم الأيسر"),"neck" to tr("خلف الرقبة"),"other" to tr("مكان آخر"))
private fun studioDimension(v:String):Double?{val s=v.trim().replace(',','.');if(s.isEmpty())return null;val n=s.toDoubleOrNull();require(s.matches(Regex("[0-9]+([.][0-9]{1,2})?"))&&n!=null&&n in 0.1..1000.0){tr("المقاس بين 0.1 و1000 سم")};return n}
private data class CartLine(val key:String=UUID.randomUUID().toString(),val product:Product,val variant:Variant,val quantity:String="1",val origin:String="workshop",val placement:String="front",val design:String="ready",val designs:List<StudioDesign> = emptyList())
private val states get()=mapOf("requested" to tr("بانتظار عرض السعر"),"offered" to tr("عرض جاهز"),"accepted" to tr("تمت الموافقة — بانتظار إنشاء الطلبية"),"declined" to tr("ملغى"),"converted" to tr("تم إنشاء الطلبية"))
private suspend fun catalog()=com.mydtf.client.data.ClientDisplayReads.read("catalog"){Supa.client.postgrest.rpc("dtf_client_catalog").decodeAs<List<Product>>()}
private suspend fun quotes()=com.mydtf.client.data.ClientDisplayReads.read("quotes"){Supa.client.postgrest.rpc("dtf_client_quotes_list").decodeAs<List<Quote>>()}
@Composable private fun Choices(values:List<Pair<String,String>>,selected:String,enabled:Boolean,onSelect:(String)->Unit){
 Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(4.dp)){values.forEach{(key,label)->FilterChip(selected=key==selected,onClick={onSelect(key)},enabled=enabled,label={Text(label)},modifier=Modifier.weight(1f))}}
}
@Composable fun ShopScreen(onBack:()->Unit,onOrder:(String)->Unit,onPrint:()->Unit){
 val ctx=LocalContext.current;val scope=rememberCoroutineScope()
 var products by remember{mutableStateOf(emptyList<Product>())};var requests by remember{mutableStateOf(emptyList<Quote>())}
 var cart by remember{mutableStateOf(emptyList<CartLine>())};var search by remember{mutableStateOf("")};var note by remember{mutableStateOf("")};var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};var msg by remember{mutableStateOf("")}
 var requestId by remember{mutableStateOf<String?>(null)};var uploaded by remember{mutableStateOf<Map<String,String>>(emptyMap())};var studio by remember{mutableStateOf<List<StudioDesign>>(emptyList())}
 var page by remember{mutableStateOf("catalog")};var productId by remember{mutableStateOf<String?>(null)}
 var selectedColor by remember{mutableStateOf("")};var selectedSize by remember{mutableStateOf("")};var own by remember{mutableStateOf(false)};var quantity by remember{mutableStateOf(1)};var placement by remember{mutableStateOf("front")};var design by remember{mutableStateOf("ready")};var filter by remember{mutableStateOf("")}
 var confirm by remember{mutableStateOf<Pair<Quote,Boolean>?>(null)}
 var edit3d by remember{mutableStateOf(false)};var demo3d by remember{mutableStateOf(false)};var demoColor by remember{mutableStateOf("white")};var demoDesigns by remember{mutableStateOf(emptyList<StudioDesign>())};var editKey by remember{mutableStateOf("")}
 val demoPicker=rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()){uris->demoDesigns=(demoDesigns+uris.map{uri->StudioDesign(uri=uri,name=runCatching{ctx.contentResolver.query(uri,arrayOf(android.provider.OpenableColumns.DISPLAY_NAME),null,null,null)?.use{c->if(c.moveToFirst())c.getString(0) else null}}.getOrNull()?:"Design.png",zone="front")}).take(12)}
 val picker=rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()){uris->
  if(studio.size+uris.size>12){error=tr("الحد الأقصى 12 تصميم لكل منتج")}else{val start=studio.size;studio=studio+uris.mapIndexed{i,uri->
   val name=runCatching{ctx.contentResolver.query(uri,arrayOf(android.provider.OpenableColumns.DISPLAY_NAME),null,null,null)?.use{cur->if(cur.moveToFirst())cur.getString(0) else null}}.getOrNull()?:("Design-"+(start+i+1))
   StudioDesign(uri=uri,name=name.take(160),zone=studioZones[(start+i)%studioZones.size].first)
  };error=""}
 }
 fun changeDesign(key:String,change:(StudioDesign)->StudioDesign){studio=studio.map{if(it.key==key)change(it) else it}}
 suspend fun load(){products=catalog();requests=quotes()}
 fun run(block:suspend()->Unit){if(busy)return;busy=true;error="";scope.launch{try{block()}catch(e:kotlinx.coroutines.CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}finally{busy=false}}}
 LaunchedEffect(com.mydtf.client.data.ClientDisplayReads.tick("catalog"),com.mydtf.client.data.ClientDisplayReads.tick("quotes")){try{load()}catch(e:kotlinx.coroutines.CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}}
 fun available(v:Variant):Int=(v.stock-cart.filter{it.origin=="workshop"&&it.variant.id==v.id}.sumOf{it.quantity.toIntOrNull()?:0}).coerceAtLeast(0)
 fun open(p:Product){val v=p.variants.firstOrNull{available(it)>0}?:p.variants.firstOrNull();productId=p.id;own=p.variants.none{available(it)>0};selectedColor=v?.color.orEmpty();selectedSize=v?.label.orEmpty();quantity=1;placement="front";design="ready";studio=emptyList();page="product";error=""}
 fun back(){if(page=="catalog")onBack() else {page="catalog";error=""}}
 BackHandler(page!="catalog"){back()}
 val locked=busy||requestId!=null
 val selected=products.firstOrNull{it.id==productId}
 val variant=selected?.variants?.filter{it.color.orEmpty()==selectedColor&&it.label==selectedSize}?.let{vs->if(own)vs.firstOrNull() else vs.firstOrNull{available(it)>0}?:vs.firstOrNull()}
 val visible=products.filter{(filter.isEmpty()||it.service_id==filter)&&it.name.contains(search,true)}
 Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).statusBarsPadding()){
  Row(Modifier.fillMaxWidth().padding(horizontal=12.dp,vertical=4.dp),verticalAlignment=Alignment.CenterVertically){
   if(page!="catalog")IconButton(onClick={back()}){Icon(Icons.Rounded.ArrowBack,tr("رجوع"))}
   Column(Modifier.weight(1f)){Text(when(page){"product"->selected?.name?:tr("المنتج");"cart"->tr("سلة المشتريات");"quotes"->tr("عروض الأسعار");else->tr("متجر debieb Graphic")},style=MaterialTheme.typography.titleLarge,maxLines=1);Text("NEXUS CLIENT PRO · STORE",style=MaterialTheme.typography.labelSmall,color=Lux.Muted)}
   IconButton(onClick={com.mydtf.client.data.ClientDisplayReads.invalidate("catalog");com.mydtf.client.data.ClientDisplayReads.invalidate("quotes");run{load()}},enabled=!busy){Icon(Icons.Rounded.Refresh,tr("تحديث"),tint=Lux.Gold)}
   IconButton(onClick={page="cart"}){BadgedBox(badge={if(cart.isNotEmpty())Badge{Text(cart.size.toString())}}){Icon(Icons.Rounded.ShoppingCart,tr("السلة"),tint=Lux.Gold)}}
  }
  Row(Modifier.fillMaxWidth().padding(horizontal=12.dp),horizontalArrangement=Arrangement.spacedBy(6.dp)){
   listOf("catalog" to tr("المنتجات"),"cart" to tr("السلة"),"quotes" to tr("عروضي")).forEach{(k,t)->FilterChip(selected=page==k||(page=="product"&&k=="catalog"),onClick={page=k;error=""},label={Text(t)},modifier=Modifier.weight(1f))}
  }
  if(busy)LinearProgressIndicator(Modifier.fillMaxWidth(),color=Lux.Gold)
  key(page,productId){
  LazyColumn(Modifier.weight(1f).fillMaxWidth(),contentPadding=PaddingValues(12.dp,8.dp,12.dp,24.dp),verticalArrangement=Arrangement.spacedBy(10.dp)){
  if(error.isNotBlank())item{Text(error,color=Lux.Danger)}
  if(msg.isNotBlank())item{Text(msg,color=Lux.Success)}
  if(page=="catalog"){
   item{LuxCard(Modifier.fillMaxWidth(),highlight=true){Text("NEXUS 3D STUDIO",style=MaterialTheme.typography.titleLarge,color=Lux.GoldLight);Text(tr("جرّب تصميمك على تيشيرت تفاعلي قبل الطلب"),color=Lux.Muted);GoldButton(tr("جرّب 3D"),{demoDesigns=emptyList();demoColor="white";editKey="";demo3d=true},modifier=Modifier.fillMaxWidth())}}
   item{LuxField(search,{search=it},tr("ابحث عن منتج"))}
   item{LazyRow(horizontalArrangement=Arrangement.spacedBy(6.dp)){items(listOf("")+products.map{it.service_id}.distinct()){v->FilterChip(selected=filter==v,onClick={filter=v},label={Text(if(v.isEmpty())tr("الكل") else v.uppercase())})}}}
   if(!busy&&visible.isEmpty())item{Text(tr("لا توجد منتجات متاحة حالياً"),color=Lux.Muted)}
   items(visible.chunked(2)){pair->Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(10.dp)){
    pair.forEach{p->LuxCard(Modifier.weight(1f),onClick={open(p)},padding=PaddingValues(10.dp)){
     ProductVisual(p,Modifier.fillMaxWidth().height(112.dp))
     Spacer(Modifier.height(8.dp));if(shirtProduct(p.name))Text("3D STUDIO",color=Lux.GoldLight,style=MaterialTheme.typography.labelSmall);Text(p.name,style=MaterialTheme.typography.titleMedium,maxLines=2);Text(p.service_id.uppercase(),color=Lux.Muted,style=MaterialTheme.typography.labelSmall)
     val min=p.variants.filter{it.stock>0}.minOfOrNull{it.sale_price};Text(if(min!=null)tr("من ")+formatDa(min) else tr("غير متوفر"),color=Lux.GoldLight,style=MaterialTheme.typography.titleSmall)
     TextButton(onClick={open(p)},modifier=Modifier.fillMaxWidth()){Text(if(shirtProduct(p.name))tr("تخصيص 3D") else tr("تخصيص المنتج"))}
    }};if(pair.size==1)Spacer(Modifier.weight(1f))
   }}
   item{GhostButton(tr("طباعة الملفات فقط"),onPrint,Modifier.fillMaxWidth())}
  }
  if(page=="product"&&selected!=null){
   item{LuxCard(Modifier.fillMaxWidth(),padding=PaddingValues(12.dp)){if(shirtProduct(selected.name)){Text(tr("استوديو التيشيرت 3D"),style=MaterialTheme.typography.titleMedium,color=Lux.GoldLight);Text(tr("شاهد جميع تصاميمك من أي زاوية"),color=Lux.Muted);GoldButton(tr("فتح 3D"),{editKey=studio.firstOrNull()?.key.orEmpty();edit3d=true},enabled=!locked,modifier=Modifier.fillMaxWidth())}else Box(Modifier.fillMaxWidth().height(190.dp),contentAlignment=Alignment.Center){ProductVisual(selected,Modifier.fillMaxSize());val first=studio.firstOrNull();if(!selected.photo_url.isNullOrBlank()&&first!=null&&ctx.contentResolver.getType(first.uri)?.startsWith("image/")==true)AsyncImage(model=first.uri,contentDescription=tr("معاينة تقريبية للتصميم الأول"),modifier=Modifier.fillMaxWidth(.35f).fillMaxHeight(.36f),contentScale=androidx.compose.ui.layout.ContentScale.Fit)};Text(selected.name,style=MaterialTheme.typography.headlineSmall);Text(selected.service_id.uppercase(),color=Lux.Muted)}}
   item{LuxCard(Modifier.fillMaxWidth()){
    Text(tr("مصدر المنتج"),style=MaterialTheme.typography.titleMedium)
    Choices(listOf("workshop" to tr("من الورشة"),"customer" to tr("عندي المنتج")),if(own)"customer" else "workshop",!locked){v->own=v=="customer";val choices=selected.variants.filter{own||available(it)>0};val current=choices.firstOrNull{it.color.orEmpty()==selectedColor&&it.label==selectedSize}?:choices.firstOrNull();if(current!=null){selectedColor=current.color.orEmpty();selectedSize=current.label};quantity=1}
    Text(tr("اللون"),style=MaterialTheme.typography.titleMedium)
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(6.dp)){
      selected.variants.map{it.color.orEmpty()}.distinct().forEach{c->
       val enabled=selected.variants.any{it.color.orEmpty()==c&&(own||available(it)>0)}
       FilterChip(selected=selectedColor==c,onClick={selectedColor=c;val variants=selected.variants.filter{it.color.orEmpty()==c&&(own||available(it)>0)};selectedSize=(variants.firstOrNull{it.label==selectedSize}?:variants.firstOrNull())?.label.orEmpty();quantity=1},enabled=!locked&&enabled,label={Text(c.ifEmpty{tr("بدون لون")})},leadingIcon={colorSample(c)?.let{Box(Modifier.size(17.dp).clip(CircleShape).background(it).border(1.dp,Lux.outline,CircleShape))}})
      }
    }
    Text(tr("المقاس / النوع"),style=MaterialTheme.typography.titleMedium)
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(6.dp)){selected.variants.filter{it.color.orEmpty()==selectedColor}.map{it.label}.distinct().forEach{label->FilterChip(selected=label==selectedSize,onClick={selectedSize=label;quantity=1},enabled=!locked&&selected.variants.any{it.label==label&&it.color.orEmpty()==selectedColor&&(own||available(it)>0)},label={Text(label)})}}
    Text(if(own)tr("سلعة الزبون") else if(variant!=null&&available(variant)>0)tr("متوفر") else tr("نفد المخزون"),color=Lux.Muted)
    Spacer(Modifier.height(8.dp));Text(tr("مكان الطباعة"));Choices(listOf("front" to tr("أمام"),"back" to tr("خلف"),"both" to tr("جهتين"),"other" to tr("آخر")),placement,!locked){placement=it}
    Text(tr("التصميم"));Choices(listOf("ready" to tr("جاهز"),"modify" to tr("تعديل"),"new" to tr("جديد")),design,!locked){design=it}
    Text(tr("CUSTOM STUDIO · تصميمات المنتج"),style=MaterialTheme.typography.titleMedium,color=Lux.GoldLight)
    Text(tr("أضف ملفات مستقلة للظهر والقلب والأكمام."),color=Lux.Muted)
    GhostButton(tr("إضافة تصميمات (")+studio.size+"/12)",{picker.launch(arrayOf("image/png","image/jpeg","image/webp","application/pdf"))},enabled=!locked&&studio.size<12,modifier=Modifier.fillMaxWidth())
    studio.forEach{d->key(d.key){
     LuxCard(Modifier.fillMaxWidth(),padding=PaddingValues(10.dp)){
      Text(d.name,style=MaterialTheme.typography.titleSmall,maxLines=2)
      Text(tr("مكان الطباعة"),color=Lux.Muted)
      studioZones.chunked(2).forEach{row->Choices(row,d.zone,!locked){z->changeDesign(d.key){it.copy(zone=z)}}}
      Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){Box(Modifier.weight(1f)){LuxField(d.width,{v->if(!locked)changeDesign(d.key){it.copy(width=v)}},tr("العرض (سم)"))};Box(Modifier.weight(1f)){LuxField(d.height,{v->if(!locked)changeDesign(d.key){it.copy(height=v)}},tr("الطول (سم)"))}}
      if(shirtProduct(selected.name)&&d.zone!="other"){
       Text(tr("إزاحة أفقية: ")+d.x+tr(" سم"),color=Lux.Muted);Slider(value=d.x,onValueChange={v->changeDesign(d.key){it.copy(x=(v*2).toInt()/2f)}},valueRange=-15f..15f,enabled=!locked)
       Text(tr("إزاحة عمودية: ")+d.y+tr(" سم"),color=Lux.Muted);Slider(value=d.y,onValueChange={v->changeDesign(d.key){it.copy(y=(v*2).toInt()/2f)}},valueRange=-15f..15f,enabled=!locked)
       Text(tr("دوران: ")+d.rotation+"°",color=Lux.Muted);Slider(value=d.rotation,onValueChange={v->changeDesign(d.key){it.copy(rotation=(v/5).toInt()*5f)}},valueRange=-180f..180f,enabled=!locked)
      }
      LuxField(d.note,{v->if(!locked)changeDesign(d.key){it.copy(note=v.take(if(shirtProduct(selected.name))200 else 300))}},tr("ملاحظة اختيارية"))
      GhostButton(tr("إزالة التصميم"),{studio=studio.filter{it.key!=d.key}},enabled=!locked)
     }
    }}
    if(studio.isNotEmpty())Text(if(shirtProduct(selected.name))tr("معاينة PNG/JPG/WEBP على مجسم 3D. PDF يرسل دون معاينة. القياسات مرجعية.") else tr("المقاسات اختيارية · المعاينة تقريبية للملف الأول فقط."),style=MaterialTheme.typography.bodySmall,color=Lux.Muted)
    Row(verticalAlignment=Alignment.CenterVertically){Text(tr("الكمية"),modifier=Modifier.weight(1f));OutlinedButton(onClick={quantity=(quantity-1).coerceAtLeast(1)},enabled=!locked&&quantity>1){Text("−")};Text(quantity.toString(),modifier=Modifier.padding(12.dp));OutlinedButton(onClick={quantity++},enabled=!locked&&quantity<(if(own)1000 else variant?.let{available(it)}?:0)){Text("+")}}
    Text(tr("سعر المنتجات فقط"),color=Lux.Muted);Text(formatDa(if(own)0.0 else (variant?.sale_price?:0.0)*quantity),color=Lux.Gold,style=MaterialTheme.typography.headlineSmall)
    GoldButton(tr("إضافة إلى السلة"),onClick={
      val v=variant;if(v!=null){if(cart.isNotEmpty()&&cart.first().product.service_id!=selected.service_id){error=tr("أرسل عرضاً منفصلاً لكل خدمة");return@GoldButton};if(cart.sumOf{it.designs.size}+studio.size>30){error=tr("الحد الأقصى 30 تصميم للعرض");return@GoldButton};if(runCatching{studio.forEach{studioDimension(it.width);studioDimension(it.height)}}.isFailure){error=tr("تحقق من المقاسات (0.1 — 1000 سم)");return@GoldButton};cart=cart+CartLine(product=selected,variant=v,quantity=quantity.toString(),origin=if(own)"customer" else "workshop",placement=if(studio.isEmpty())placement else "other",design=design,designs=studio.toList());studio=emptyList();page="cart";error=""}
    },enabled=!locked&&variant!=null&&(own||quantity<=available(variant)),modifier=Modifier.fillMaxWidth())
   }}
  }
  if(page=="cart"){
   if(cart.isEmpty())item{LuxCard(Modifier.fillMaxWidth()){Text(tr("سلة المشتريات فارغة"));GhostButton(tr("تصفح المنتجات"),{page="catalog"})}}
   items(cart,key={it.key}){x->LuxCard(Modifier.fillMaxWidth(),padding=PaddingValues(12.dp)){
    Row(verticalAlignment=Alignment.CenterVertically){ProductVisual(x.product,Modifier.size(72.dp));Spacer(Modifier.width(10.dp));Column(Modifier.weight(1f)){Text(x.product.name,style=MaterialTheme.typography.titleMedium);Text(x.variant.label+" · "+x.variant.color.orEmpty(),color=Lux.Muted);Text(x.quantity+tr(" قطعة · ")+if(x.origin=="workshop")formatDa(x.variant.sale_price*(x.quantity.toIntOrNull()?:0)) else tr("سلعة الزبون"))}}
    Text(tr("الطباعة: ")+(mapOf("front" to tr("أمام"),"back" to tr("خلف"),"both" to tr("جهتين"),"other" to tr("آخر"))[x.placement]?:x.placement)+" · "+(mapOf("ready" to tr("جاهز"),"modify" to tr("تعديل"),"new" to tr("جديد"))[x.design]?:x.design),color=Lux.Muted)
    x.designs.forEach{d->Text((studioZones.toMap()[d.zone]?:d.zone)+" · "+d.name,color=Lux.GoldLight,style=MaterialTheme.typography.bodySmall)}
    GhostButton(tr("حذف"),{cart=cart.filter{it.key!=x.key}},enabled=!locked)
   }}
 if(cart.isNotEmpty())item{LuxCard(Modifier.fillMaxWidth()){
  Text(tr("سعر المنتجات فقط: ")+formatDa(cart.sumOf{if(it.origin=="workshop")it.variant.sale_price*(it.quantity.toIntOrNull()?:0) else 0.0}),style=MaterialTheme.typography.titleMedium)
  Text(tr("لا يشمل الطباعة أو الضغط أو التوصيل، ولا يحجز المخزون."),color=Lux.Muted)
  LuxField(note,{if(!locked)note=it.take(2000)},tr("ملاحظات التصميم"),singleLine=false,minLines=2)
  Text(tr("كل تصميم مرتبط بمنتجه ومكان الطباعة. سعر الطباعة يحدد في عرض الورشة."),color=Lux.Muted)
  GoldButton(tr("إرسال طلب عرض السعر"),onClick={run{
   require(cart.all{(it.quantity.toIntOrNull()?:0) in 1..1000}){tr("كمية غير صالحة")}
   val id=requestId?:UUID.randomUUID().toString().also{requestId=it}
   val uid=Supa.client.auth.currentUserOrNull()?.id?:error(tr("سجل الدخول"))
   val lineObjects=mutableListOf<JsonObject>()
   for(x in cart){
    val designObjects=mutableListOf<JsonObject>()
    for(d in x.designs){
     val mime=ctx.contentResolver.getType(d.uri).orEmpty()
     val ext=mapOf("image/png" to "png","image/jpeg" to "jpg","image/webp" to "webp","application/pdf" to "pdf")[mime]?:error(tr("نوع ملف غير مدعوم"))
     val path="$uid/quotes/$id/${d.key}.$ext"
     if(uploaded[d.key]==null){
      val bytes=withContext(Dispatchers.IO){ctx.contentResolver.openInputStream(d.uri)?.use{input->val out=java.io.ByteArrayOutputStream();val buf=ByteArray(8192);while(true){val n=input.read(buf);if(n<0)break;require(out.size()+n<=20*1024*1024){tr("الملف أكبر من 20 MB")};out.write(buf,0,n)};out.toByteArray()}?:error(tr("تعذر قراءة الملف"))}
      require(bytes.isNotEmpty()){tr("الملف فارغ")}
      Supa.client.storage.from(Supa.BUCKET).upload(path,bytes){upsert=false;contentType=ContentType.parse(mime)}
      uploaded=uploaded+(d.key to path)
     }
     designObjects.add(buildJsonObject{put("path",uploaded[d.key]);put("zone",d.zone);put("name",d.name);put("width_cm",studioDimension(d.width));put("height_cm",studioDimension(d.height));put("note",if(shirtProduct(x.product.name)&&d.zone!="other")d.layoutNote() else d.note)})
    }
    lineObjects.add(buildJsonObject{put("variant_id",x.variant.id);put("quantity",x.quantity.toInt());put("origin",x.origin);put("placement",x.placement);put("design",x.design);put("designs",JsonArray(designObjects))})
   }
   Supa.client.postgrest.rpc("dtf_client_quote_request_v2",buildJsonObject{put("p_id",id);put("p_items",JsonArray(lineObjects));put("p_note",note)})
   cart=emptyList();note="";requestId=null;uploaded=emptyMap();studio=emptyList();msg=tr("أُرسل طلب العرض بجميع التصميمات إلى الورشة");page="quotes";com.mydtf.client.data.ClientDisplayReads.invalidate("quotes");load()
  }},enabled=!busy,modifier=Modifier.fillMaxWidth())
 }}
 }
 if(page=="quotes"){
 if(requests.isEmpty()&&!busy)item{Text(tr("لا توجد عروض أسعار بعد"),color=Lux.Muted)}
 item{SectionTitle(tr("عروض الأسعار الخاصة بي"))}
 items(requests,key={it.id}){q->LuxCard(Modifier.fillMaxWidth()){Text(states[q.state]?:q.state,style=MaterialTheme.typography.titleMedium)
  q.items.forEach{Text(it.quantity.toString()+" × "+it.product_name+" · "+it.variant_name);if(it.designs.isNotEmpty())Text(it.designs.size.toString()+tr(" تصميمات مرتبطة"),color=Lux.GoldLight)}
  q.amount?.let{Text(formatDa(it),style=MaterialTheme.typography.headlineSmall)};q.offer_note?.let{Text(it)};q.promised_at?.let{Text(tr("موعد مقترح: ")+it.take(16).replace('T',' '))}
  if(q.state=="offered")GoldButton(tr("أوافق على العرض"),{confirm=q to true},enabled=!busy,modifier=Modifier.fillMaxWidth())
  if(q.state in listOf("requested","offered"))GhostButton(tr("إلغاء"),{confirm=q to false},enabled=!busy)
  q.order_id?.let{oid->GoldButton(tr("متابعة الطلبية"),{onOrder(oid)},modifier=Modifier.fillMaxWidth())}
 }}
 }
 }
 }
 }
 if(edit3d||demo3d){
  var advanced by remember{mutableStateOf(false)}
  val editing=if(demo3d)demoDesigns else studio;val art=editing.firstOrNull{it.key==editKey}?:editing.firstOrNull()
  fun changeArt(f:(StudioDesign)->StudioDesign){val key=art?.key?:return;if(demo3d)demoDesigns=demoDesigns.map{if(it.key==key)f(it)else it}else changeDesign(key,f)}
  fun close(){edit3d=false;demo3d=false;demoDesigns=emptyList()}
  androidx.compose.ui.window.Dialog(onDismissRequest={close()},properties=androidx.compose.ui.window.DialogProperties(usePlatformDefaultWidth=false)){
   Column(Modifier.fillMaxWidth().fillMaxHeight(.94f).padding(8.dp).clip(RoundedCornerShape(20.dp)).background(Lux.Night).padding(12.dp),verticalArrangement=Arrangement.spacedBy(7.dp)){
    Row(verticalAlignment=Alignment.CenterVertically){Column(Modifier.weight(1f)){Text("NEXUS 3D STUDIO",style=MaterialTheme.typography.titleMedium,color=Lux.GoldLight);Text(if(demo3d)tr("تجربة محلية — دون طلبية") else tr("تخصيص المنتج"),color=Lux.Muted,style=MaterialTheme.typography.labelSmall)};TextButton(onClick={close()}){Text(tr("إغلاق"))}}
    ShirtStudio(if(demo3d)demoColor else selectedColor,if(demo3d)"M" else selectedSize,editing.map{d->StudioPreview(d.key,d.uri,d.name,d.zone,d.width,d.height,d.x,d.y,d.rotation)},Modifier.fillMaxWidth().weight(1.5f),selected=art?.key.orEmpty(),onEdit={key,patch->
      fun updated(d: StudioDesign): StudioDesign {
        fun number(n: String, old: Float, limit: Float): Float =
          patch.optDouble(n, old.toDouble()).takeIf { it.isFinite() && kotlin.math.abs(it) <= limit }?.toFloat() ?: old
        fun dim(n: String, old: String): String =
          patch.optDouble(n, Double.NaN).takeIf { it.isFinite() && it in 0.1..1000.0 }?.toString() ?: old
        return d.copy(x = number("x", d.x, 15f), y = number("y", d.y, 15f),
          rotation = number("rotation", d.rotation, 180f), width = dim("width_cm", d.width), height = dim("height_cm", d.height))
      }
      if (demo3d) demoDesigns = demoDesigns.map { if (it.key == key) updated(it) else it }
      else changeDesign(key) { updated(it) }
    })
    Column(Modifier.fillMaxWidth().weight(1f).verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(5.dp)){
     if(demo3d)Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(5.dp)){listOf("white","black","blue","red","beige","green").forEach{c->FilterChip(selected=demoColor==c,onClick={demoColor=c},label={Text(mapOf("white" to tr("أبيض"),"black" to tr("أسود"),"blue" to tr("أزرق"),"red" to tr("أحمر"),"beige" to tr("بيج"),"green" to tr("أخضر"))[c]?:c)})}}
     GhostButton(tr("+ إضافة تصميم"),{if(demo3d)demoPicker.launch(arrayOf("image/png","image/jpeg","image/webp"))else picker.launch(arrayOf("image/png","image/jpeg","image/webp","application/pdf"))},enabled=editing.size<12,modifier=Modifier.fillMaxWidth())
     if(editing.isNotEmpty())Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(5.dp)){editing.forEach{d->FilterChip(selected=art?.key==d.key,onClick={editKey=d.key},label={Text(d.name.take(25))})}}
     if(art!=null){Text(tr("مكان الطباعة"),color=Lux.Muted);studioZones.chunked(2).forEach{row->Choices(row,art.zone,true){z->changeArt{it.copy(zone=z)}}}
      Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){Box(Modifier.weight(1f)){LuxField(art.width,{v->changeArt{it.copy(width=v)}},tr("العرض (سم)"))};Box(Modifier.weight(1f)){LuxField(art.height,{v->changeArt{it.copy(height=v)}},tr("الطول (سم)"))}}
      TextButton(onClick={advanced=!advanced}){Text(if(advanced)tr("إخفاء الضبط الدقيق") else tr("ضبط دقيق بالإحداثيات"))}
      if(advanced){Text(tr("إزاحة أفقية: ")+art.x+tr(" سم"),color=Lux.Muted);Slider(value=art.x,onValueChange={v->changeArt{it.copy(x=(v*2).toInt()/2f)}},valueRange=-15f..15f)
      Text(tr("إزاحة عمودية: ")+art.y+tr(" سم"),color=Lux.Muted);Slider(value=art.y,onValueChange={v->changeArt{it.copy(y=(v*2).toInt()/2f)}},valueRange=-15f..15f)
      Text(tr("الدوران: ")+art.rotation+"°",color=Lux.Muted);Slider(value=art.rotation,onValueChange={v->changeArt{it.copy(rotation=(v/5).toInt()*5f)}},valueRange=-180f..180f)}
      TextButton(onClick={if(demo3d)demoDesigns=demoDesigns.filter{it.key!=art.key}else studio=studio.filter{it.key!=art.key}}){Text(tr("إزالة التصميم"))}
     }
    }
    GoldButton(if(demo3d)tr("إنهاء التجربة") else tr("اعتماد التخصيص"),{close()},modifier=Modifier.fillMaxWidth())
   }
  }
 }
 confirm?.let{(q,accept)->LiquidAlertDialog(onDismissRequest={confirm=null},title={Text(if(accept)tr("تأكيد الموافقة") else tr("إلغاء العرض"))},text={Text(if(accept)formatDa(q.amount?:0.0) else tr("هل تريد إلغاء الطلب؟"))},confirmButton={TextButton(onClick={confirm=null;run{Supa.client.postgrest.rpc("dtf_client_quote_decide",buildJsonObject{put("p_id",q.id);put("p_accept",accept);put("p_amount",q.amount);put("p_updated",q.updated_at)});com.mydtf.client.data.ClientDisplayReads.invalidate("quotes");load()}}){Text(tr("تأكيد"))}},dismissButton={TextButton(onClick={confirm=null}){Text(tr("رجوع"))}})}
}

private fun colorSample(value:String):Color?=when(value.trim().lowercase()){"أبيض","ابيض","white","blanc"->Color.White;"أسود","اسود","black","noir"->Color.Black;"بيج","beige","bage"->Color(0xFFD8C3A3);"أحمر","احمر","red","rouge"->Color(0xFFB91C1C);"أزرق","ازرق","blue","bleu"->Color(0xFF2563EB);else->null}
@Composable private fun ProductVisual(p:Product,modifier:Modifier){
 Box(modifier.clip(RoundedCornerShape(14.dp)).background(Lux.Gold.copy(alpha=.07f)),contentAlignment=Alignment.Center){
  if(!p.photo_url.isNullOrBlank())AsyncImage(model=p.photo_url,contentDescription=p.name,modifier=Modifier.fillMaxSize(),contentScale=androidx.compose.ui.layout.ContentScale.Fit)
  else Icon(Icons.Rounded.ShoppingBag,contentDescription=null,tint=Lux.Gold.copy(alpha=.65f),modifier=Modifier.size(48.dp))
 }
}
