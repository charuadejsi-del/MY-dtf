package com.mydtf.client.ui.rewards

import com.mydtf.client.data.Supa
import io.github.jan.supabase.postgrest.postgrest
import kotlinx.serialization.json.*
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.Instant

data class RewardChoice(val id:String,val percent:Double,val minimumUse:Double,val cap:Double?,val services:Set<String>){
    fun estimate(gross:Double):Double {
        if(gross<=0||!gross.isFinite())return 0.0
        val amount=BigDecimal.valueOf(gross).multiply(BigDecimal.valueOf(percent)).divide(BigDecimal.valueOf(100),2,RoundingMode.HALF_UP).toDouble()
        return minOf(gross,amount,cap?:gross).coerceAtLeast(0.0)
    }
}
data class CheckoutRewardWallet(val active:Boolean,val groupReady:Boolean,val choices:List<RewardChoice>)
suspend fun loadCheckoutRewards():CheckoutRewardWallet{
    val wallet=Supa.client.postgrest.rpc("dtf_rewards_my_snapshot",buildJsonObject{}).decodeAs<JsonObject>()
    val active=wallet["enabled"]?.jsonPrimitive?.booleanOrNull==true&&wallet["financial_ready"]?.jsonPrimitive?.booleanOrNull==true
    val groupReady=wallet["group_ready"]?.jsonPrimitive?.booleanOrNull==true
    if(!active)return CheckoutRewardWallet(false,groupReady,emptyList())
    val choices=(wallet["coupons"] as? JsonArray).orEmpty().mapNotNull{e->
        val c=e as? JsonObject?:return@mapNotNull null
        if(c["status"]?.jsonPrimitive?.contentOrNull!="available"||c["opened_at"]?.jsonPrimitive?.contentOrNull.isNullOrBlank())return@mapNotNull null
        val expiry=c["expires_at"]?.jsonPrimitive?.contentOrNull
        if(expiry!=null&&runCatching{Instant.parse(expiry).isBefore(Instant.now())}.getOrDefault(false))return@mapNotNull null
        val id=c["id"]?.jsonPrimitive?.contentOrNull?:return@mapNotNull null
        val rate=c["discount_pct"]?.jsonPrimitive?.doubleOrNull?:return@mapNotNull null
        val services=(c["services"] as? JsonArray).orEmpty().mapNotNull{it.jsonPrimitive.contentOrNull}.toSet()
        RewardChoice(id,rate,c["minimum_use"]?.jsonPrimitive?.doubleOrNull?:0.0,c["discount_cap"]?.jsonPrimitive?.doubleOrNull,services)
    }
    return CheckoutRewardWallet(true,groupReady,choices)
}
