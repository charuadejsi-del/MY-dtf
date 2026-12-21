package com.mydtf.pro
import androidx.compose.runtime.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.ui.Modifier
import com.mydtf.client.data.friendlyError
import com.mydtf.client.ui.components.*
import com.mydtf.client.ui.theme.Lux
import kotlinx.coroutines.launch
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.json.*
@Composable fun ProductsStockScreen(){
 val scope=rememberCoroutineScope();var list by remember{mutableStateOf<List<ManualProduct>>(emptyList())};var service by remember{mutableStateOf("dtf")};var name by remember{mutableStateOf("")};var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")};var history by remember{mutableStateOf<JsonArray>(JsonArray(emptyList()))}
 var batch by remember{mutableStateOf(false)};var selected by remember{mutableStateOf("")};var search by remember{mutableStateOf("")};var historyOpen by remember{mutableStateOf(false)}
 suspend fun load(){list=ManualApi.catalog()}
 fun run(block:suspend()->Unit){if(busy)return;busy=true;error="";scope.launch{try{block();load()}catch(e:CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}finally{busy=false}}}
 LaunchedEffect(Unit){Svc.load()}
 LaunchedEffect(OperationalReads.tick("stock")){try{load()}catch(e:CancellationException){throw e}catch(e:Exception){error=friendlyError(e)}}
 if(batch){ProductBatchEditor(list.find{it.id==selected},onClose={batch=false},onDone={id->batch=false;selected=id;OperationalReads.invalidate("stock");run{load()}});return}
 ManualPage{
  Text("المنتجات والمخزون",style=MaterialTheme.typography.titleLarge)
  GoldButton(if(selected.isBlank())"إضافة منتج" else "إضافة ألوان ومقاسات",{batch=true},enabled=!busy,modifier=Modifier.fillMaxWidth())
  if(selected.isBlank()){LuxField(search,{search=it},"بحث بالاسم أو اللون أو المقاس");Text("إجمالي القطع: "+list.sumOf{p->p.variants.sumOf{it.stock}});list.filter{p->(p.name+" "+p.variants.joinToString(" "){it.label+" "+it.color}).contains(search,true)}.forEach{p->LuxCard(Modifier.fillMaxWidth(),onClick={selected=p.id;historyOpen=false}){Text(p.name);Text(p.variants.sumOf{it.stock}.toString()+" قطعة");if(p.variants.any{it.active&&it.stock<=it.low})Text("مخزون منخفض",color=Lux.Danger)}}}
  else TextButton(onClick={selected="";historyOpen=false}){Text("رجوع إلى المنتجات")}
  list.filter{it.id==selected}.forEach{p->key(p.id){
   var pn by remember(p){mutableStateOf(p.name)};var active by remember(p){mutableStateOf(p.active)};var add by remember{mutableStateOf(false)}
   LuxCard(Modifier.fillMaxWidth()){
    LuxField(pn,{pn=it},"اسم المنتج");Row{Checkbox(active,{active=it});Text("نشط")}
    OutlinedButton(onClick={run{ManualApi.product(p.copy(name=pn,active=active))}},enabled=!busy){Text("حفظ المنتج")}
    p.variants.forEach{v->key(v.id){
     VariantEditor(v,busy,{nv->run{ManualApi.variant(p.id,nv)}},{n,c->run{ManualApi.stock(v.id,n,c)}},{run{history=ManualApi.history(v.id);historyOpen=true}})
    }}

   }
  }}
  if(historyOpen){TextButton(onClick={historyOpen=false}){Text("إغلاق السجل")};Text("حركات المخزون");history.forEach{x->val o=x.jsonObject;Text(listOf("created_at","kind","qty").joinToString(" · "){o[it]?.jsonPrimitive?.content.orEmpty()})}}
  if(error.isNotEmpty())Text(error,color=Lux.Danger)
 }
}
@Composable private fun VariantEditor(v:ManualVariant,busy:Boolean,save:(ManualVariant)->Unit,stock:(Int,Double)->Unit,history:()->Unit){
 var label by remember(v){mutableStateOf(v.label)};var color by remember(v){mutableStateOf(v.color.orEmpty())};var purchase by remember(v){mutableStateOf((v.purchase?:0.0).toString())};var sale by remember(v){mutableStateOf(v.sale.toString())};var low by remember(v){mutableStateOf(v.low.toString())};var active by remember(v){mutableStateOf(v.active)};var qty by remember{mutableStateOf("1")}
 Text("المخزون: "+v.stock,color=if(v.stock<=v.low)Lux.Danger else Lux.Success)
 LuxField(label,{label=it},"المقاس");LuxField(color,{color=it},"اللون");LuxField(purchase,{purchase=it},"سعر الشراء");LuxField(sale,{sale=it},"سعر البيع");LuxField(low,{low=it},"تنبيه المخزون")
 Row{Checkbox(active,{active=it});Text("نشط")}
 OutlinedButton(enabled=!busy&&label.isNotBlank()&&purchase.toDoubleOrNull()!=null&&sale.toDoubleOrNull()!=null&&low.toIntOrNull()!=null,onClick={save(v.copy(label=label,color=color,purchase=purchase.toDouble(),sale=sale.toDouble(),low=low.toInt(),active=active))}){Text("حفظ النوع")}
 if(v.id.isNotBlank()){LuxField(qty,{qty=it},"كمية الشراء");OutlinedButton(enabled=!busy&&(qty.toIntOrNull()?:0)>0&&purchase.toDoubleOrNull()!=null,onClick={stock(qty.toInt(),purchase.toDouble())}){Text("إدخال مخزون")};TextButton(onClick=history){Text("السجل")}}
}
