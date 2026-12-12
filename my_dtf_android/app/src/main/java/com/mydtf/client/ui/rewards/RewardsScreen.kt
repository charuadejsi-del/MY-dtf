package com.mydtf.client.ui.rewards

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.mydtf.client.data.Supa
import com.mydtf.client.ui.theme.Lux
import io.github.jan.supabase.postgrest.postgrest
import kotlinx.coroutines.CancellationException
import kotlinx.serialization.json.*

private suspend fun readRewards(admin:Boolean):JsonObject =
    Supa.client.postgrest.rpc(if(admin) "dtf_rewards_admin_summary" else "dtf_rewards_my_snapshot", buildJsonObject {}).decodeAs<JsonObject>()
suspend fun rewardsEnabled():Boolean = readRewards(false)["enabled"]?.jsonPrimitive?.booleanOrNull == true
private fun JsonObject.num(key:String, fallback:Int=0):Int = this[key]?.jsonPrimitive?.intOrNull ?: fallback
private fun JsonObject.txt(key:String):String = this[key]?.jsonPrimitive?.contentOrNull.orEmpty()
private fun JsonObject.arr(key:String):List<JsonElement> = (this[key] as? JsonArray)?.toList().orEmpty()

@Composable
fun RewardsScreen(admin:Boolean,onBack:()->Unit,onNew:()->Unit,showBack:Boolean=true){
    var data by remember { mutableStateOf<JsonObject?>(null) }
    var error by remember { mutableStateOf(false) }
    var loading by remember { mutableStateOf(true) }
    var refresh by remember { mutableIntStateOf(0) }
    var fr by remember { mutableStateOf(false) }
    var selected by remember { mutableStateOf<JsonObject?>(null) }
    LaunchedEffect(admin,refresh){
        loading=true; error=false
        try{ data=readRewards(admin); selected=null }
        catch(e:CancellationException){throw e}
        catch(_:Exception){error=true}
        finally{loading=false}
    }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically){
            if(showBack) TextButton(onClick=onBack){Text(if(fr)"Retour" else "رجوع")}
            TextButton(onClick={fr=!fr}){Text(if(fr)"العربية" else "Français")}
            TextButton(onClick={refresh++},enabled=!loading){Text(if(fr)"Actualiser" else "تحديث")}
        }
        Text(if(admin)"NEXUS REWARDS CONTROL" else "NEXUS REWARDS CENTER",color=Lux.Gold)
        Text(if(admin){if(fr)"Gestion des récompenses" else "إدارة المكافآت"}else{if(fr)"Centre de récompenses" else "مركز المكافآت"},style=MaterialTheme.typography.headlineSmall)
        if(loading) CircularProgressIndicator()
        if(error) Text(if(fr)"Impossible de charger les données" else "تعذّر تحميل المكافآت",color=MaterialTheme.colorScheme.error)
        val d=data
        if(d!=null){
            val enabled=d["enabled"]?.jsonPrimitive?.booleanOrNull==true
            val target=d.num("target",30).coerceIn(1,1000)
            val progress=d.num("progress").coerceIn(0,target)
            Text(if(enabled){if(fr)"Actif" else "مفعّل"}else{if(fr)"Programme non activé" else "البرنامج غير مفعّل"},color=Lux.Gold)
            Text("${d.txt("discount_pct")}% · $target",style=MaterialTheme.typography.headlineLarge,color=Lux.GoldLight)
            if(admin){
                listOf(
                    (if(fr)"Participants" else "الزبائن") to "participants",
                    (if(fr)"Coupons émis" else "المكافآت الموزعة") to "issued",
                    (if(fr)"Disponibles" else "المتاحة") to "available",
                    (if(fr)"Utilisés" else "المستخدمة") to "used",
                    (if(fr)"Remises (DA)" else "الخصومات (دج)") to "discount_total",
                    (if(fr)"À vérifier" else "للمراجعة") to "review_count"
                ).forEach{(label,key)->Card(Modifier.fillMaxWidth()){Row(Modifier.fillMaxWidth().padding(16.dp),horizontalArrangement=Arrangement.SpaceBetween){Text(label);Text(d.txt(key),color=Lux.Gold)}}}
            }else if(enabled){
                Text("🎁",style=MaterialTheme.typography.displayMedium)
                Text("$progress / $target · ${progress*100/target}%")
                LinearProgressIndicator(progress={progress.toFloat()/target},modifier=Modifier.fillMaxWidth(),color=Lux.Gold)
                Text(if(fr)"Commandes restantes : ${target-progress}" else "بقيت ${target-progress} طلبية")
                val credits=d.arr("credits")
                (0 until target).chunked(6).forEach{ row ->
                    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(6.dp)){
                        row.forEach{i->OutlinedButton(onClick={selected=credits.getOrNull(i) as? JsonObject},enabled=i<progress,modifier=Modifier.weight(1f),contentPadding=PaddingValues(0.dp),shape=RoundedCornerShape(10.dp)){Text(if(i<progress)"✓" else if(i==target-1)"🎁" else (i+1).toString())}}
                        repeat(6-row.size){Spacer(Modifier.weight(1f))}
                    }
                }
                selected?.let{Text("${it.txt("amount")} DA · ${it.txt("credited_at").take(10)}")}
                Text(if(fr)"Portefeuille" else "محفظة المكافآت",style=MaterialTheme.typography.titleLarge)
                d.arr("coupons").forEach{e->val c=e as? JsonObject;if(c!=null)Card(Modifier.fillMaxWidth()){Column(Modifier.padding(12.dp)){Text("${c.txt("discount_pct")}% · ${c.txt("status")}");Text(c.txt("code"))}}}
                Text(if(fr)"Cycles terminés" else "الدورات المكتملة")
                d.arr("cycles").forEach{e->val c=e as? JsonObject;if(c!=null)Text("#${c.txt("cycle_no")} · ${c.txt("completed_at").take(10)}")}
                Button(onClick=onNew,modifier=Modifier.fillMaxWidth()){Text(if(fr)"Nouvelle commande" else "طلبية جديدة")}
            }
        }
    }
}
