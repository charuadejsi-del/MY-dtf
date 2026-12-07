package com.mydtf.pro
import androidx.compose.runtime.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.mydtf.client.ui.components.*
import com.mydtf.client.ui.theme.Lux
import com.mydtf.client.data.friendlyError
import kotlinx.coroutines.launch
import kotlinx.coroutines.CancellationException
import java.util.UUID
object StockPresets {
 val names=listOf("Tote Bag","T-shirt","Casquette","Gilet","Hoodie","Sweat-shirt","Stylo","Agenda","Mug","منتج آخر")
 val colors=listOf("أسود","أبيض","بيج","رمادي","أحمر","أزرق","أخضر","وردي","أصفر","بني","كحلي","بنفسجي")
 fun sizes(name:String)=when(name.lowercase().replace(" ","").replace("-","")){
 "totebag","totbag"->listOf("20 × 30","30 × 30","30 × 40","35 × 40","40 × 40","40 × 50")
 "tshirt","gilet","hoodie","sweatshirt"->listOf("XS","S","M","L","XL","XXL","XXXL")
 "casquette"->listOf("مقاس موحد","S","M","L")
 "agenda"->listOf("A4","A5","A6")
 "mug"->listOf("250 ml","300 ml","330 ml","450 ml")
 else->listOf("مقاس موحد")}
}
@Composable fun ProductBatchEditor(product:ManualProduct?,onClose:()->Unit,onDone:(String)->Unit){
 val scope=rememberCoroutineScope();var service by remember{mutableStateOf(product?.service?:"dtf")};var name by remember{mutableStateOf(product?.name.orEmpty())};var preset by remember{mutableStateOf(product?.name.orEmpty())}
 var colors by remember{mutableStateOf<List<String>>(emptyList())};var sizes by remember{mutableStateOf<List<String>>(emptyList())};var customC by remember{mutableStateOf("")};var customS by remember{mutableStateOf("")}
 var buy by remember{mutableStateOf("0")};var sale by remember{mutableStateOf("0")};var qty by remember{mutableStateOf("0")};var low by remember{mutableStateOf("5")}
 var rows by remember{mutableStateOf<List<BatchVariant>>(emptyList())};var request by remember{mutableStateOf<String?>(null)};var busy by remember{mutableStateOf(false)};var err by remember{mutableStateOf("")}
 val options=StockPresets.sizes(preset.ifBlank{name})
 ManualPage{
 Text(if(product==null)"إضافة منتج جديد" else "إضافة ألوان ومقاسات",style=MaterialTheme.typography.titleLarge)
 TextButton(onClick=onClose,enabled=!busy){Text("إغلاق")}
 if(product==null&&rows.isEmpty()){
 ManualChoice("نوع المنتج",StockPresets.names.map{it to it},preset){preset=it;name=if(it=="منتج آخر")"" else it;colors=emptyList();sizes=emptyList()}
 LuxField(name,{name=it},"اسم المنتج");ManualChoice("الخدمة",Svc.list.filter{it.active}.map{it.id to it.name},service){service=it}
 }
 if(rows.isEmpty()){
 Text("الألوان");TextButton(onClick={colors=StockPresets.colors}){Text("تحديد الكل")}
 StockPresets.colors.chunked(3).forEach{g->Row(horizontalArrangement=Arrangement.spacedBy(4.dp)){g.forEach{c->FilterChip(selected=c in colors,onClick={colors=if(c in colors)colors-c else colors+c},label={Text(c)})}}}
 LuxField(customC,{customC=it},"لون خاص");TextButton(onClick={if(customC.isNotBlank())colors=(colors+customC.trim()).distinct();customC=""}){Text("إضافة لون")};Text(colors.joinToString(" · "))
 Text("المقاسات");TextButton(onClick={sizes=options}){Text("تحديد الكل")}
 options.chunked(3).forEach{g->Row(horizontalArrangement=Arrangement.spacedBy(4.dp)){g.forEach{s->FilterChip(selected=s in sizes,onClick={sizes=if(s in sizes)sizes-s else sizes+s},label={Text(s)})}}}
 LuxField(customS,{customS=it},"مقاس خاص");TextButton(onClick={if(customS.isNotBlank())sizes=(sizes+customS.trim()).distinct();customS=""}){Text("إضافة مقاس")};Text(sizes.joinToString(" · "))
 LuxField(buy,{buy=it},"سعر الشراء");LuxField(sale,{sale=it},"سعر البيع");LuxField(qty,{qty=it},"الكمية لكل نوع");LuxField(low,{low=it},"حد التنبيه")
 GoldButton("إنشاء جدول الأنواع",{
 try{val b=buy.toDouble();val s=sale.toDouble();val n=qty.toInt();val l=low.toInt();require(b>=0&&s>=0&&n>=0&&l>=0){"بيانات غير صحيحة"};rows=sizes.flatMap{sz->colors.ifEmpty{listOf("")}.map{c->BatchVariant(sz,c,n,b,s,l)}}.filter{v->product?.variants?.none{it.label.equals(v.label,true)&&it.color.orEmpty().equals(v.color,true)}?:true};err=if(rows.isEmpty())"كل الأنواع موجودة مسبقاً" else "";request=null}catch(e:Exception){err=friendlyError(e)}
 },enabled=name.isNotBlank()&&sizes.isNotEmpty(),modifier=Modifier.fillMaxWidth())
 }else{
 rows.forEachIndexed{i,v->LuxCard(Modifier.fillMaxWidth()){
 fun update(x:BatchVariant){rows=rows.mapIndexed{j,y->if(j==i)x else y}}
 Text(v.label+" · "+v.color)
 if(request==null){LuxField(v.stock.toString(),{update(v.copy(stock=it.toIntOrNull()?:0))},"الكمية");LuxField(v.purchase.toString(),{update(v.copy(purchase=it.toDoubleOrNull()?:0.0))},"الشراء");LuxField(v.sale.toString(),{update(v.copy(sale=it.toDoubleOrNull()?:0.0))},"البيع");LuxField(v.low.toString(),{update(v.copy(low=it.toIntOrNull()?:0))},"حد التنبيه")}else Text("الكمية: "+v.stock)
 }}
 Text(rows.size.toString()+" نوع · "+rows.sumOf{it.stock}+" قطعة")
 GoldButton("حفظ جميع الأنواع",{if(!busy){busy=true;scope.launch{try{if(request==null)request=UUID.randomUUID().toString();onDone(ManualApi.batch(request!!,product?.id,service,name,rows))}catch(e:CancellationException){throw e}catch(e:Exception){err=friendlyError(e)}finally{busy=false}}}},enabled=!busy&&rows.size<=100,modifier=Modifier.fillMaxWidth())
 TextButton(onClick={rows=emptyList()},enabled=!busy&&request==null){Text("رجوع")}
 }
 if(err.isNotEmpty())Text(err,color=Lux.Danger)
 }
}