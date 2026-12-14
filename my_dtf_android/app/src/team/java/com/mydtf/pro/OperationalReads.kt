package com.mydtf.pro

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.JsonElement
import java.time.LocalDate
import java.time.ZoneId

// Read-only, in-memory, role/session-scoped snapshots. No mutation passes through this cache.
internal object OperationalReads {
    private data class Entry(val mutex:Mutex=Mutex(),var revision:Long=-1,var value:JsonElement?=null,var at:Long=0L)
    private val entries=linkedMapOf<String,Entry>()
    private val revisions=mutableMapOf<String,Long>()
    private val domains=listOf("bins","counter","ready","treasury","cashbox","stock","catalog","quotes_staff","confirmations","cut","trusted")
    private var owner:String?=null
    private var role:String?=null
    private var epoch=0L
    var healthy by mutableStateOf(false); private set
    val ticks=mutableStateMapOf<String,Int>()
    private var visible=true
    private val deferred=linkedSetOf<String>()
    private val serverScope=CoroutineScope(SupervisorJob()+Dispatchers.Main.immediate)
    private val serverPending=linkedSetOf<String>()
    private var serverJob:Job?=null
    fun serverChanged(vararg sections:String){
        if(!com.mydtf.client.BuildConfig.ADMIN||role!="admin"){invalidate(*sections);return}
        serverPending.addAll(sections.filter{it in domains});if("catalog" in sections)serverPending.add("cut")
        if(serverJob?.isActive==true)return
        val start=epoch
        serverJob=serverScope.launch{delay(600L);if(start==epoch){val next=serverPending.toTypedArray();serverPending.clear();invalidate(*next)}}
    }
    fun setVisible(value:Boolean){visible=value;if(value){for(s in deferred)ticks[s]=tick(s)+1;deferred.clear()}}
    private val views=mapOf(
        "dtf_confirmation_info" to "confirmations", "dtf_trusted_clients" to "confirmations",
        "dtf_press_station_queue" to "ready", "dtf_press_stats" to "ready",
        "dtf_bins_board" to "bins", "dtf_bin_ready_queue" to "ready",
        "dtf_counter_orders" to "counter","dtf_counter_today" to "counter",
        "dtf_treasury_report" to "treasury","dtf_treasury_pending" to "treasury",
        "dtf_cashbox_report" to "cashbox","dtf_manual_catalog" to "stock",
        "dtf_material_reserve_board" to "stock","dtf_stock_service_purchases" to "stock"
    )
    fun section(fn:String)=if(com.mydtf.client.BuildConfig.ADMIN&&role=="admin")when(fn){"dtf_cut_queue"->"cut";"dtf_trusted_clients"->"trusted";else->views[fn]}else views[fn]
    fun tick(section:String)=ticks[section]?:0
    fun setSession(id:String?,r:String?){
        if(owner==id&&role==r)return
        serverJob?.cancel();serverJob=null;serverPending.clear();owner=id;role=r;epoch++;healthy=false;entries.clear();revisions.clear();deferred.clear()
        for(s in domains)ticks[s]=tick(s)+1
    }
    fun invalidate(vararg sections:String){
        for(s in sections.toSet().filter{it in domains}){
            revisions[s]=(revisions[s]?:0)+1
            if(visible)ticks[s]=tick(s)+1 else deferred.add(s)
        }
    }
    fun invalidateAll()=invalidate(*domains.toTypedArray())
    fun connected(value:Boolean){if(healthy==value)return;healthy=value;if(!com.mydtf.client.BuildConfig.ADMIN||role!="admin")invalidateAll()}
    fun changedBy(fn:String){
        val sections=when{
            fn=="dtf_order_cut_done"->arrayOf("cut","ready","counter")
            fn in setOf("dtf_set_client_trusted","dtf_reset_client_trust_auto")->arrayOf("trusted","confirmations","counter","ready")
            fn in setOf("dtf_confirm_order","dtf_reject_unconfirmed","dtf_set_client_trusted","dtf_reset_client_trust_auto")->arrayOf("confirmations","counter","ready")
            fn=="dtf_bins_config"->arrayOf("bins")
            fn in setOf("dtf_bins_put_green","dtf_bin_move","dtf_bin_release","dtf_bin_assign_red")->arrayOf("bins","ready","counter")
            fn=="dtf_bin_create_product_order"->arrayOf("bins","ready","counter","stock","treasury","cashbox")
            fn in setOf("dtf_treasury_customer_pay","dtf_counter_pay")->arrayOf("treasury","cashbox","counter")
            fn in setOf("dtf_treasury_initialize","dtf_treasury_open","dtf_treasury_close","dtf_treasury_move","dtf_treasury_resolve","dtf_treasury_reverse","dtf_treasury_adjust_balance","dtf_treasury_set_expense_limit")->arrayOf("treasury")
            fn in setOf("dtf_cashbox_open","dtf_cashbox_manual","dtf_cashbox_classify")->arrayOf("cashbox")
            fn in setOf("dtf_counter_cancel_order","dtf_counter_create_print_order","dtf_counter_create_product_order")->arrayOf("counter","ready","bins","stock","treasury","cashbox")
            fn=="dtf_counter_deliver"->arrayOf("counter","ready","bins")
            fn in setOf("dtf_counter_confirm_return","dtf_counter_label_printed","dtf_set_credit_allowed")->arrayOf("counter")
            fn in setOf("dtf_product_save","dtf_product_stock_in","dtf_product_batch_create","dtf_product_photo_set","dtf_variant_save")->arrayOf("stock","catalog")
            fn in setOf("dtf_press_receive","dtf_press_record","dtf_press_done","dtf_manual_confirm_print")->arrayOf("ready","counter")
            else->emptyArray()
        }
        invalidate(*sections)
    }
    suspend fun read(fn:String,args:String,loader:suspend()->JsonElement):JsonElement{
        val section=section(fn)?:return loader()
        if(section=="confirmations"&&role !in setOf("admin","manager"))return loader()
        val id=owner?:return loader()
        if(Pro.uid!=id)throw IllegalStateException("Session changed")
        val start=epoch
        val daily=if(fn in setOf("dtf_counter_today","dtf_press_station_queue","dtf_press_stats"))LocalDate.now(ZoneId.of("Africa/Algiers")).toString() else ""
        val key="$fn:$args:$daily"
        val e=entries.getOrPut(key){Entry()}
        if(entries.size>128)entries.entries.firstOrNull{it.key!=key&&!it.value.mutex.isLocked}?.let{entries.remove(it.key)}
        return e.mutex.withLock {
            repeat(com.mydtf.core.OPERATIONAL_READ_ATTEMPTS){
                check(start==epoch&&Pro.uid==id){"Session changed"}
                val rev=revisions[section]?:0L
                val saved=e.value
                if(!visible){if(saved!=null)return@withLock saved;throw kotlinx.coroutines.CancellationException("Background read deferred")}
                val shortGap=com.mydtf.client.BuildConfig.ADMIN&&role=="admin"&&android.os.SystemClock.elapsedRealtime()-e.at in 0L until 30_000L
                val bounded=section !in setOf("cut","trusted")||android.os.SystemClock.elapsedRealtime()-e.at in 0L until 120_000L
                if((healthy||shortGap)&&bounded&&saved!=null&&e.revision==rev)return@withLock saved
                val value=loader()
                check(start==epoch&&Pro.uid==id){"Session changed"}
                if(rev!=(revisions[section]?:0L))return@repeat
                e.revision=rev;e.value=value;e.at=android.os.SystemClock.elapsedRealtime()
                return@withLock value
            }
            error("Data changed during read; retry")
        }
    }
}
