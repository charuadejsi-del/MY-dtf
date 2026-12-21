package com.mydtf.pro
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerialName
import kotlinx.serialization.json.*
import com.mydtf.client.data.Supa
import io.github.jan.supabase.auth.auth
import java.util.UUID

@Serializable data class ManualClient(val id:String,@SerialName("full_name")val name:String,val phone:String,@SerialName("client_code")val code:String?=null,@SerialName("credit_allowed")val credit:Boolean=false)
@Serializable data class ManualVariant(val id:String,val label:String,val color:String?=null,val stock:Int=0,@SerialName("low_stock")val low:Int=5,@SerialName("sale_price")val sale:Double=0.0,@SerialName("purchase_price")val purchase:Double?=null,val active:Boolean=true)
@Serializable data class ManualProduct(val id:String,val name:String,@SerialName("service_id")val service:String,val active:Boolean=true,val variants:List<ManualVariant> = emptyList())
@Serializable data class ManualItem(val id:String="",@SerialName("product_name")val productName:String="",@SerialName("variant_name")val variantName:String="",val origin:String="",val quantity:Int=0,@SerialName("article_price")val articlePrice:Double=0.0,@SerialName("print_price")val printPrice:Double=0.0,@SerialName("press_price")val pressPrice:Double=0.0,@SerialName("customer_received")val customerReceived:Int=0,@SerialName("customer_returned")val customerReturned:Int=0,@SerialName("press_done")val pressDone:Int=0)
@Serializable data class ManualLine(@SerialName("variant_id")val variant:String="",val origin:String="workshop",val quantity:Int=1,@SerialName("print_price")val printPrice:Double=0.0,@SerialName("press_price")val pressPrice:Double=0.0,@SerialName("product_name")val productName:String="",@SerialName("variant_name")val variantName:String="",@SerialName("press_required")val pressRequired:Boolean=true)
@Serializable data class ManualPress(val id:String,val code:Long,@SerialName("promised_at")val promised:String?=null,@SerialName("press_qty_done")val done:Int=0,@SerialName("press_qty_total")val total:Int=0,val items:List<ManualItem> = emptyList(),val status:String="",@SerialName("print_ready")val printReady:Boolean=false,val received:Boolean=false,@SerialName("received_at")val receivedAt:String?=null,@SerialName("received_by_name")val receivedByName:String?=null,@SerialName("finished_at")val finishedAt:String?=null,@SerialName("legacy_unallocated")val legacyUnallocated:Int=0,val bins:BinInfo?=null)
@Serializable data class ManualQuote(@SerialName("print_amount")val amount:Double)
object ManualApi {
 private val json=Json{ignoreUnknownKeys=true;encodeDefaults=true}
 private suspend inline fun <reified T> get(fn:String,args:JsonObject=buildJsonObject{}):T=json.decodeFromJsonElement(Pro.rpcJson(fn,args))
 fun token()=Supa.client.auth.currentSessionOrNull()?.accessToken?:error("أعد تسجيل الدخول")
 suspend fun search(q:String)=get<List<ManualClient>>("dtf_counter_search_clients",buildJsonObject{put("p_query",q)})
 suspend fun client(name:String,phone:String)=get<ManualClient>("dtf_counter_create_client",buildJsonObject{put("p_name",name);put("p_phone",phone)})
 suspend fun catalog(service:String?=null)=get<List<ManualProduct>>("dtf_manual_catalog",buildJsonObject{put("p_service",service)})
 suspend fun quote(client:String,service:String,length:Double)=get<List<ManualQuote>>("dtf_price",buildJsonObject{put("p_client",client);put("p_service",service);put("p_length_cm",length*100)}).first().amount
 suspend fun begin(client:String)=get<String>("dtf_manual_begin",buildJsonObject{put("p_client",client)})
 suspend fun commit(draft:String,service:String,length:Double,override:Double?,paid:Double,method:String,note:String,lines:List<ManualLine>?,promised:String?,design:Boolean,bins:List<String>?=null):CounterCard {
  val args=buildJsonObject {
   put("p_draft",draft);put("p_service",service);put("p_length_cm",length*100);put("p_paid",paid);put("p_method",method);put("p_note",note)
   if(lines==null)put("p_override",override) else {put("p_items",json.encodeToJsonElement(lines));put("p_promised",promised);put("p_needs_design",design);if(bins!=null)put("p_bins",JsonArray(bins.map{JsonPrimitive(it)}))}
  };return get(if(lines==null)"dtf_counter_create_print_order" else if(bins!=null)"dtf_bin_create_product_order" else "dtf_counter_create_product_order",args)
 }
 suspend fun receive(order:String)=Pro.rpcDo("dtf_press_receive",buildJsonObject{put("p_order",order)})
 suspend fun pressRecord(order:String,request:String,item:String?,qty:Int,expected:Int,all:Boolean)=Pro.rpcDo("dtf_press_record",buildJsonObject{put("p_order",order);put("p_request",request);put("p_all",all);put("p_expected",if(all)JsonPrimitive(expected) else JsonNull);put("p_items",if(all)JsonNull else buildJsonArray{add(buildJsonObject{put("id",item);put("qty",qty);put("expected",expected)})})})
 suspend fun pressStats()=get<PressStats>("dtf_press_stats")
 suspend fun queue()=get<List<ManualPress>>("dtf_press_station_queue")
 suspend fun pendingPrints()=get<List<ManualPress>>("dtf_manual_pending_prints")
 suspend fun confirmPrint(id:String)=Pro.rpcDo("dtf_manual_confirm_print",buildJsonObject{put("p_order",id)})
 suspend fun press(order:String,qty:Int,request:String)=Pro.rpcDo("dtf_press_done",buildJsonObject{put("p_order",order);put("p_qty",qty);put("p_request",request)})
 suspend fun cancel(id:String)=Pro.rpcDo("dtf_counter_cancel_order",buildJsonObject{put("p_order",id)})
 suspend fun confirmReturn(o:CounterCard)=Pro.rpcDo("dtf_counter_confirm_return",buildJsonObject{put("p_order",o.id);put("p_items",buildJsonArray{o.items.filter{it.origin=="customer"}.forEach{add(buildJsonObject{put("id",it.id);put("quantity",it.customerReceived)})}})})
 suspend fun product(p:ManualProduct)=get<String>("dtf_product_save",buildJsonObject{put("p_id",p.id.ifBlank{null});put("p_service",p.service);put("p_name",p.name);put("p_active",p.active)})
 suspend fun variant(product:String,v:ManualVariant)=get<String>("dtf_variant_save",buildJsonObject{put("p_id",v.id.ifBlank{null});put("p_product",product);put("p_label",v.label);put("p_color",v.color);put("p_purchase",v.purchase?:0.0);put("p_sale",v.sale);put("p_low",v.low);put("p_active",v.active)})
 suspend fun stock(v:String,qty:Int,cost:Double)=Pro.rpcDo("dtf_product_stock_in",buildJsonObject{put("p_variant",v);put("p_qty",qty);put("p_unit_cost",cost);put("p_note",JsonNull)})
 suspend fun batch(request:String,product:String?,service:String,name:String,rows:List<BatchVariant>)=get<String>("dtf_product_batch_create",buildJsonObject{put("p_request",request);put("p_product",product);put("p_service",service);put("p_name",name);put("p_variants",json.encodeToJsonElement(rows))})
 suspend fun history(v:String)=get<JsonArray>("dtf_product_stock_history",buildJsonObject{put("p_variant",v)})
}

@Serializable data class BatchVariant(val label:String,val color:String="",val stock:Int=0,@SerialName("purchase_price")val purchase:Double=0.0,@SerialName("sale_price")val sale:Double=0.0,@SerialName("low_stock")val low:Int=5)

@Serializable data class PressWorker(val id:String,val name:String,val today:Long=0,val month:Long=0)
@Serializable data class PressLog(val id:Long,val code:Long,val name:String,val qty:Int,@SerialName("created_at")val createdAt:String)
@Serializable data class PressStats(val workers:List<PressWorker> = emptyList(),val recent:List<PressLog> = emptyList())
