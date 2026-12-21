package com.mydtf.pro
import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.mydtf.client.data.ReadyFiles
import com.mydtf.client.data.friendlyError
import com.mydtf.client.ui.components.*
import com.mydtf.client.ui.theme.Lux
import com.mydtf.core.formatDa
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.time.LocalDate

private data class InputFile(val uri:Uri,val name:String,val size:Long,val mime:String)
@Composable internal fun ManualPage(content:@Composable ColumnScope.()->Unit){
 Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).imePadding().padding(16.dp),verticalArrangement=Arrangement.spacedBy(10.dp),content=content)
}
@Composable internal fun ManualChoice(label:String,options:List<Pair<String,String>>,selected:String,onSelect:(String)->Unit){
 var open by remember{mutableStateOf(false)}
 Box { OutlinedButton(onClick={open=true},modifier=Modifier.fillMaxWidth()){Text(label+": "+(options.find{it.first==selected}?.second?: "—"))}
 DropdownMenu(expanded=open,onDismissRequest={open=false}){options.forEach{(id,text)->DropdownMenuItem(text={Text(text)},onClick={open=false;onSelect(id)})}} }
}
@Composable private fun ManualNumeric(value:Number,label:String,integer:Boolean=false,onNumber:(Double)->Unit){
 var raw by remember{mutableStateOf(value.toString())}
 LaunchedEffect(value){if(raw.toDoubleOrNull()!=value.toDouble()&&raw.isNotEmpty()&&raw!=".")raw=value.toString()}
 LuxField(raw,{v->val t=numericText(v);if((if(integer)Regex("[0-9]*") else Regex("[0-9]*([.][0-9]*)?")).matches(t)){raw=t;onNumber(t.toDoubleOrNull()?:0.0)}},label,keyboard=if(integer)KeyboardType.Number else KeyboardType.Decimal)
}
@Composable fun ManualOrderScreen(onClose:()->Unit){
 val context=LocalContext.current;val scope=rememberCoroutineScope()
 var step by remember{mutableIntStateOf(1)};var query by remember{mutableStateOf("")};var name by remember{mutableStateOf("")};var phone by remember{mutableStateOf("")}
 var clients by remember{mutableStateOf<List<ManualClient>>(emptyList())};var client by remember{mutableStateOf<ManualClient?>(null)}
 var service by remember{mutableStateOf("dtf")};var products by remember{mutableStateOf(false)};var catalog by remember{mutableStateOf<List<ManualProduct>>(emptyList())}
 var lines by remember{mutableStateOf<List<ManualLine>>(emptyList())};var length by remember{mutableStateOf("1")};var override by remember{mutableStateOf("")};var quote by remember{mutableStateOf<Double?>(null)}
 var paid by remember{mutableStateOf("0")};var method by remember{mutableStateOf("cash")};var promised by remember{mutableStateOf(LocalDate.now().plusDays(1).toString())};var hour by remember{mutableStateOf("16:00")};var design by remember{mutableStateOf(false)}
 var note by remember{mutableStateOf("")};var files by remember{mutableStateOf<List<InputFile>>(emptyList())};var draft by remember{mutableStateOf<String?>(null)};var uploaded by remember{mutableStateOf<Set<Int>>(emptySet())}
 var redBins by remember{mutableStateOf<List<String>>(emptyList())}
 var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};var progress by remember{mutableStateOf("")};var result by remember{mutableStateOf<CounterCard?>(null)}
 val variants=catalog.filter{it.active}.flatMap{p->p.variants.filter{it.active}.map{v->v to (p.name+" · "+v.label+" · باقي "+v.stock)}}
 val total=if(!products)override.toDoubleOrNull()?:quote?:0.0 else lines.sumOf{x->x.quantity*((if(x.origin=="workshop")variants.find{it.first.id==x.variant}?.first?.sale?:0.0 else 0.0)+x.printPrice+x.pressPrice)}
 fun run(block:suspend()->Unit){if(busy)return;busy=true;error="";scope.launch{try{block()}catch(e:CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}finally{busy=false}}}
 val pick=rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()){uris->
   if(draft==null)run{
    files=withContext(Dispatchers.IO){uris.map{u->context.contentResolver.query(u,arrayOf(OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE),null,null,null)?.use{r->if(!r.moveToFirst())throw IllegalStateException("ملف غير صالح");InputFile(u,r.getString(0),r.getLong(1),context.contentResolver.getType(u)?:"application/octet-stream")}?:throw IllegalStateException("ملف غير صالح")}}
    require(files.all{it.size in 1..ReadyFiles.MAX_BYTES && ReadyFiles.ext(it.name) in ReadyFiles.EXT+setOf("jpg","jpeg","webp")}){"ملف غير مدعوم أو أكبر من 2 جيغا"}
   }
 }
 LaunchedEffect(Unit){Svc.load()}
 LaunchedEffect(service,products){quote=null;if(products){catalog=runCatching{ManualApi.catalog(service)}.getOrDefault(emptyList());lines=emptyList()}}
 ManualPage{
  Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){Text("إدخال طلبية يدوية",style=MaterialTheme.typography.titleLarge);TextButton(onClick=onClose,enabled=!busy){Text("إغلاق")}}
  Text("المرحلة "+step+"/4",color=Lux.Muted)
  when(step){
   1->{LuxField(query,{query=it},"الاسم، الهاتف أو رمز الزبون");GoldButton("بحث",{run{clients=ManualApi.search(query)}},enabled=!busy,modifier=Modifier.fillMaxWidth())
    clients.forEach{c->OutlinedButton(onClick={client=c;step=2},modifier=Modifier.fillMaxWidth()){Text(c.name+" · "+c.phone+" · "+(c.code?:""))}}
    Text("زبون جديد");LuxField(name,{name=it},"الاسم الكامل");LuxField(phone,{phone=it},"الهاتف");GoldButton("إضافة الزبون",{run{client=ManualApi.client(name,phone);step=2}},enabled=!busy,modifier=Modifier.fillMaxWidth())}
   2->{Text(client?.name.orEmpty());ManualChoice("النوع",listOf("print" to "طباعة فقط","products" to "طباعة المنتجات"),if(products)"products" else "print"){products=it=="products"}
    ManualChoice("الخدمة",Svc.list.filter{it.active}.map{it.id to it.name},service){service=it;override=""}
    if(!products)LuxField(length,{length=it;quote=null},"الطول بالمتر",keyboard=KeyboardType.Decimal)
    if(!products){GoldButton("احسب السعر",{run{quote=ManualApi.quote(client!!.id,service,length.toDouble())}},enabled=!busy,modifier=Modifier.fillMaxWidth());quote?.let{Text("السعر المقترح: "+formatDa(it))};LuxField(override,{override=it},"السعر اليدوي (اختياري)",keyboard=KeyboardType.Decimal)}
    else{Row{Checkbox(design,{design=it});Text("يحتاج تصميم")};OutlinedButton(onClick={val date=runCatching{LocalDate.parse(promised)}.getOrDefault(LocalDate.now());android.app.DatePickerDialog(context,{_,y,m,d->promised=LocalDate.of(y,m+1,d).toString()},date.year,date.monthValue-1,date.dayOfMonth).show()}){Text("تاريخ الاستلام: "+promised)};OutlinedButton(onClick={val t=java.time.LocalTime.parse(hour);android.app.TimePickerDialog(context,{_,h,m->hour=java.time.LocalTime.of(h,m).toString()},t.hour,t.minute,true).show()}){Text("ساعة الاستلام: "+hour)}
     lines.forEachIndexed{i,x->LuxCard(Modifier.fillMaxWidth()){
      fun update(y:ManualLine){lines=lines.mapIndexed{j,z->if(j==i)y else z}}
      ManualChoice("المصدر",listOf("workshop" to "سلعة الورشة","customer" to "سلعة الزبون"),x.origin){update(x.copy(origin=it,variant=if(it=="workshop")variants.firstOrNull()?.first?.id.orEmpty() else ""))}
      if(x.origin=="workshop")ManualChoice("من المخزون",variants.filter{it.first.stock>0}.map{it.first.id to it.second},x.variant){update(x.copy(variant=it))}
      else{
       ManualChoice("سلعة الزبون",listOf("" to "منتج خاص / خارج الكتالوج")+variants.map{it.first.id to it.second},x.variant){update(x.copy(variant=it))}
       if(x.variant.isBlank()){ManualChoice("منتج جاهز للاختيار",StockPresets.names.map{it to it},x.productName){update(x.copy(productName=it))};LuxField(x.productName,{update(x.copy(productName=it))},"اسم المنتج");ManualChoice("المقاس",StockPresets.sizes(x.productName).map{it to it},x.variantName.substringBefore(" · ")){update(x.copy(variantName=it+(x.variantName.substringAfter(" · ","").takeIf{it.isNotBlank()}?.let{" · "+it}?:"")))};ManualChoice("اللون",StockPresets.colors.map{it to it},x.variantName.substringAfter(" · ","")){update(x.copy(variantName=x.variantName.substringBefore(" · ")+" · "+it))};LuxField(x.variantName,{update(x.copy(variantName=it))},"مقاس أو لون خاص")}
       Text("سعر السلعة 0 دج — لا خصم من المخزون",color=Lux.Success)
      }
      ManualNumeric(x.quantity,"الكمية",true){update(x.copy(quantity=it.toInt()))}
      ManualNumeric(x.printPrice,"سعر الطباعة للقطعة"){update(x.copy(printPrice=it))}
      Row{Checkbox(x.pressRequired,{update(x.copy(pressRequired=it,pressPrice=if(it)x.pressPrice else 0.0))});Text("يحتاج ضغط")}
      if(x.pressRequired)ManualNumeric(x.pressPrice,"سعر الضغط للقطعة"){update(x.copy(pressPrice=it))}
      TextButton(onClick={lines=lines.filterIndexed{j,_->j!=i}}){Text("حذف")}
     }}
     OutlinedButton(enabled=!busy,onClick={lines=lines+ManualLine(variants.firstOrNull()?.first?.id.orEmpty(),origin=if(variants.isEmpty())"customer" else "workshop")}){Text("إضافة منتج")}
    }
    OutlinedButton(onClick={pick.launch(arrayOf("*/*"))},enabled=!busy){Text("اختيار الملفات")};files.forEach{Text(it.name)}
    LuxField(note,{note=it},"ملاحظة");GoldButton("التالي — الدفع",{step=3},enabled=files.isNotEmpty()&&!busy,modifier=Modifier.fillMaxWidth())}
   3->{if(products)BinCodePicker("red",redBins,{redBins=it},suggest=true,enabled=!busy)
    Text("الإجمالي: "+formatDa(total));Text("الباقي: "+formatDa((total-(paid.toDoubleOrNull()?:0.0)).coerceAtLeast(0.0)))
    LuxField(paid,{paid=it},if(products)"العربون" else "المدفوع",keyboard=KeyboardType.Decimal)
    TextButton(onClick={paid=total.toString()}){Text("دفع كامل")}
    ManualChoice("الدفع",listOf("cash" to "نقداً","transfer" to "تحويل","other" to "أخرى"),method){method=it}
    if(!products&&client?.credit==false&&(paid.toDoubleOrNull()?:0.0)<total)Text("غير مسموح بالدين",color=Lux.Danger)
    GoldButton("تأكيد الطلبية وطباعة الوصل",{run{
      val l=if(products)0.0 else length.toDouble();val p=paid.toDouble();require((products||l>0)&&p>=0&&p<=total){"بيانات غير صحيحة"}
      require(products||override.isNotBlank()||quote!=null){"احسب السعر"}
      require(!products||lines.isNotEmpty()){"حدد المنتجات"};require(!products||redBins.isNotEmpty()){"اختر صندوقاً أحمر"}
      if(products){val used=mutableMapOf<String,Int>();lines.forEach{x->require(x.quantity>0){"كمية غير صحيحة"};if(x.origin=="workshop"){val v=variants.find{it.first.id==x.variant}?.first;val n=(used[x.variant]?:0)+x.quantity;used[x.variant]=n;require(v!=null&&n<=v.stock){"المخزون غير كافٍ"}}else if(x.variant.isBlank())require(x.productName.isNotBlank()&&x.variantName.isNotBlank()){"حدد اسم ومقاس سلعة الزبون"}}}
      val date=if(products)LocalDate.parse(promised).toString()+"T"+hour+":00+01:00" else null
      if(draft==null)draft=ManualApi.begin(client!!.id)
      files.forEachIndexed{i,f->if(i !in uploaded){progress=f.name;val lq=com.mydtf.client.ui.components.LiquidFusion.begin(com.mydtf.client.ui.components.LiquidKind.Upload,null,f.size);try{ReadyFiles.uploadManual(context.contentResolver,f.uri,f.name,f.mime,f.size,draft!!,ManualApi.token()){b->lq.bytes(b);progress=f.name+" — "+(if(f.size>0)(b*100/f.size) else 0)+"%"};lq.finish()}catch(e:Exception){lq.fail();throw e};uploaded=uploaded+i}}
      result=ManualApi.commit(draft!!,service,l,override.toDoubleOrNull(),p,method,note,if(products)lines else null,date,design,if(products)redBins else null)
      step=4;CounterPrint.manual(context,result!!)
    }},enabled=!busy,modifier=Modifier.fillMaxWidth())
    TextButton(onClick={step=2},enabled=!busy&&draft==null){Text("رجوع")}}
   4->{Text("تم تسجيل الطلبية MD"+result?.code);BinLocation(result?.bins);Text(result?.pickupCode.orEmpty());GoldButton("إعادة طباعة الوصل",{result?.let{CounterPrint.manual(context,it)}},modifier=Modifier.fillMaxWidth())}
  }
  if(busy){CircularProgressIndicator();Text(progress)};if(error.isNotEmpty())Text(error,color=Lux.Danger)
 }
}
