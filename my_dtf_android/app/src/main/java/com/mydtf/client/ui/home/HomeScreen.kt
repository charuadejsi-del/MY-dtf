package com.mydtf.client.ui.home

import com.mydtf.core.tr

import androidx.compose.runtime.collectAsState

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AddPhotoAlternate
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.ChatBubbleOutline
import androidx.compose.material.icons.rounded.NotificationsNone
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Print
import androidx.compose.material.icons.rounded.ShoppingBag
import androidx.compose.material.icons.rounded.QrCodeScanner
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.ReceiptLong
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import com.mydtf.client.data.Order
import com.mydtf.client.ui.MainViewModel
import com.mydtf.client.ui.components.EmptyState
import com.mydtf.client.ui.components.GoldButton
import com.mydtf.client.ui.components.ClientLiquidEmblem
import com.mydtf.client.ui.components.ClientPrinterArt
import com.mydtf.client.ui.components.staggerIn
import com.mydtf.client.ui.components.breathe
import androidx.compose.foundation.lazy.itemsIndexed
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.components.ShopStatus
import com.mydtf.client.ui.components.SectionTitle
import com.mydtf.client.ui.components.StatusChip
import com.mydtf.client.ui.components.StepProgress
import com.mydtf.client.ui.formatDate
import com.mydtf.client.ui.meters
import com.mydtf.client.ui.statusInfo
import com.mydtf.client.ui.theme.Lux
import com.mydtf.core.formatDa

private val finished = setOf("delivered", "rejected", "cancelled")

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(
    vm: MainViewModel,
    onNewOrder: () -> Unit,
    onOrder: (String) -> Unit,
    onNotifications: () -> Unit,
    onProfile: () -> Unit,
    onChat: () -> Unit = {},
    onArchive: () -> Unit = {},
    onEco: () -> Unit = {},
    onBox: () -> Unit = {},
    onShop: () -> Unit = {},
    onRewards: () -> Unit = {},
) {
    var appearance by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
    var search by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
    var rewardSnapshot by androidx.compose.runtime.remember(vm.profile?.id) { androidx.compose.runtime.mutableStateOf<kotlinx.serialization.json.JsonObject?>(null) }
    val rewardRevision=com.mydtf.client.data.ClientSharedReads.rewardsRevision.collectAsState().value
    androidx.compose.runtime.LaunchedEffect(vm.profile?.id,vm.refreshing,rewardRevision,vm.foreground) {
        if (vm.profile?.id != null && !vm.refreshing && vm.foreground) try { rewardSnapshot = com.mydtf.client.ui.rewards.loadRewardSnapshot() } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { }
    }
    val orders = vm.orders
    var missingFiles by androidx.compose.runtime.remember(vm.profile?.id) { androidx.compose.runtime.mutableStateOf<List<kotlinx.serialization.json.JsonObject>>(emptyList()) }
    androidx.compose.runtime.LaunchedEffect(vm.profile?.id, vm.refreshing, vm.foreground, orders.size, orders.count { it.status == "new" }) {
        if (vm.profile?.id != null && !vm.refreshing && vm.foreground) try { missingFiles = com.mydtf.client.data.Repo.myMissingFileOrders() } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { }
    }
    val active = orders.filter { it.status !in finished }
    val counted = orders.filter { it.status != "rejected" && (it.status != "cancelled" || it.cancelFee > 0) }
    val total = counted.sumOf { it.total }
    val paid = counted.sumOf { it.amountPaid }
    val remaining = counted.sumOf { it.remaining }
    val firstName = vm.profile?.fullName?.split(" ")?.firstOrNull().orEmpty()

    PullToRefreshBox(isRefreshing=vm.refreshing,onRefresh=vm::refresh,modifier=Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)){
        LazyColumn(Modifier.fillMaxSize().statusBarsPadding(),contentPadding=PaddingValues(14.dp,12.dp,14.dp,18.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
            items(missingFiles,key={"missing-"+(it["id"]?.toString()?:"")}){m->MissingFileBanner(m,onOrder)}
            item{
                Row(verticalAlignment=Alignment.CenterVertically){
                    Column(Modifier.weight(1f)){
                        Text("DEBIEB GRAPHIC · CLIENT PRO",style=MaterialTheme.typography.labelSmall,color=Lux.Gold)
                        Text(tr("مرحباً ")+firstName.ifEmpty{tr("بك")},style=MaterialTheme.typography.headlineSmall)
                        vm.profile?.clientCode?.let{Text(tr("كود الزبون: ")+it,color=Lux.Muted,style=MaterialTheme.typography.bodySmall)}
                    }
                    IconButton(onClick=onNotifications){BadgedBox(badge={if(vm.unread>0)Badge(containerColor=Lux.Gold,contentColor=Lux.OnAccent){Text(vm.unread.toString())}}){Icon(Icons.Rounded.NotificationsNone,tr("الإشعارات"),tint=Lux.Ivory)}}
                    IconButton(onClick=onProfile){Icon(Icons.Rounded.Person,tr("حسابي"),tint=Lux.Gold)}
                }
            }
            item{
                LuxCard(Modifier.fillMaxWidth(),highlight=true,padding=PaddingValues(16.dp)){
                    Row(verticalAlignment=Alignment.CenterVertically){
                        Column(Modifier.weight(1f)){
                            Text("PRINT STUDIO",color=Lux.GoldLight,style=MaterialTheme.typography.labelSmall)
                            Text(tr("اطبع تصاميمك باحترافية"),style=MaterialTheme.typography.headlineSmall)
                            Text("DTF · UV DTF · UV TPU",color=Lux.GoldLight,style=MaterialTheme.typography.bodySmall)
                            Text(tr("ارفع ملفاتك وتابع طلباتك"),color=Lux.Muted,style=MaterialTheme.typography.bodySmall)
                        }
                        ClientPrinterArt(Modifier.size(104.dp))
                    }
                    Spacer(Modifier.height(12.dp))
                    GoldButton(tr("طلبية طباعة جديدة"),onNewOrder,icon=Icons.Rounded.AddPhotoAlternate,modifier=Modifier.fillMaxWidth(),height=52.dp)
                }
            }
            item{
                Row(horizontalArrangement=Arrangement.spacedBy(7.dp)){
                    QuickClientAction(tr("المتجر"),Icons.Rounded.ShoppingBag,onShop,Modifier.weight(1f))
                    QuickClientAction(tr("طلبياتي"),Icons.Rounded.ReceiptLong,onArchive,Modifier.weight(1f))
                    QuickClientAction(tr("الدعم"),Icons.Rounded.ChatBubbleOutline,onChat,Modifier.weight(1f))
                    QuickClientAction(tr("استلام QR"),Icons.Rounded.QrCodeScanner,onBox,Modifier.weight(1f))
                }
            }
            if(vm.profile?.id!=null) item { com.mydtf.client.ui.rewards.RewardHomeCard(rewardSnapshot,onRewards) }
            item{Row(horizontalArrangement=Arrangement.spacedBy(7.dp)){
                Stat(tr("قيد التنفيذ"),active.size.toString(),Modifier.weight(1f))
                Stat(tr("تم التسليم"),orders.count{it.status=="delivered"}.toString(),Modifier.weight(1f))
                Stat(tr("المتبقي"),formatDa(remaining),Modifier.weight(1.45f))
            }}
            item{Row(verticalAlignment=Alignment.CenterVertically){Text(tr("طلبياتك الحالية"),style=MaterialTheme.typography.titleLarge,modifier=Modifier.weight(1f));androidx.compose.material3.TextButton(onClick=onArchive){Text(tr("عرض الكل"))}}}
            if(vm.loading&&orders.isEmpty()){items(2){com.mydtf.client.ui.components.Shimmer(Modifier.fillMaxWidth().height(105.dp))}}
            else if(active.isEmpty()){item{LuxCard(Modifier.fillMaxWidth()){Text(tr("لا توجد طلبيات قيد التنفيذ"),color=Lux.Muted)}}}
            else{items(active.take(3),key={it.id}){o->ActiveOrderCard(o){onOrder(o.id)}}}
            if(orders.any{it.status=="ready_pickup"&&it.deliveryMode=="pickup"})item{LuxCard(Modifier.fillMaxWidth(),highlight=true,onClick=onBox){Row(verticalAlignment=Alignment.CenterVertically){Icon(Icons.Rounded.QrCodeScanner,null,tint=Lux.Gold,modifier=Modifier.size(30.dp));Spacer(Modifier.width(10.dp));Column{Text(tr("طلبيتك جاهزة للاستلام"),style=MaterialTheme.typography.titleMedium);Text(tr("اعرض رمز الاستلام في الورشة"),color=Lux.Muted)}}}}
            item{Text(tr("خدمات الورشة"),style=MaterialTheme.typography.titleLarge)}
            item{
                val sv=vm.services.filter{it.active}
                androidx.compose.foundation.lazy.LazyRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                    items(sv,key={it.id}){v->LuxCard(Modifier.width(142.dp),onClick=onNewOrder,padding=PaddingValues(12.dp)){Text(v.name,style=MaterialTheme.typography.titleMedium,color=Lux.GoldLight);Text(formatDa(com.mydtf.client.data.MyPrices.of(v.id,vm.profile?.specialPrice)?:(if(v.id=="dtf")vm.settings?.pricePerMeter?:v.pricePerMeter else v.pricePerMeter))+tr(" / م")+(if(com.mydtf.client.data.MyPrices.of(v.id,vm.profile?.specialPrice)!=null)tr(" · خاص بك") else ""),color=Lux.Muted,style=MaterialTheme.typography.bodySmall)}}
                }
            }
            vm.settings?.let{s->item{LuxCard(Modifier.fillMaxWidth()){Text(tr("أسعار DTF"),style=MaterialTheme.typography.titleMedium);val special=vm.profile?.specialPrice;Text(formatDa(special?:s.pricePerMeter)+tr(" / م"),color=Lux.GoldLight);if(special!=null)Text(tr("سعر خاص بحسابك"),color=Lux.Muted)else s.priceTiers.forEach{t->Text(tr("من ")+t.minM+tr(" م: ")+formatDa(t.price),color=Lux.Muted,style=MaterialTheme.typography.bodySmall)}}}}
            item{ShopStatus(vm.settings)}
            item{Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){HomeAction(tr("بحث عن طلبية"),tr("رقم أو تتبع"),Icons.Rounded.Search,{search=true},Modifier.weight(1f));HomeAction(tr("المظهر"),tr("الإعدادات"),Icons.Rounded.Settings,{appearance=true},Modifier.weight(1f))}}
            if(vm.offline&&orders.isNotEmpty())item{Text(tr("بدون إنترنت — تعرض آخر نسخة محفوظة"),color=Lux.GoldLight)}
            vm.error?.let{e->item{Text(e,color=MaterialTheme.colorScheme.error)}}
        }
    }
    if(appearance)com.mydtf.client.ui.components.TitaniumSettings(onClose={appearance=false})
    if(search)com.mydtf.client.ui.components.TitaniumSearch(orders.map{o->com.mydtf.client.ui.components.TitaniumSearchItem(o.id,tr("طلبية #{0}", o.code),statusInfo(o.status).label,"DTF",listOf(o.code.toString(),o.trackingNumber.orEmpty(),o.shipWilaya.orEmpty())){onOrder(o.id)}},onClose={search=false})
}

@Composable
private fun QuickClientAction(label:String,icon:androidx.compose.ui.graphics.vector.ImageVector,onClick:()->Unit,modifier:Modifier=Modifier){
    LuxCard(modifier,onClick=onClick,padding=PaddingValues(8.dp)){
        Column(Modifier.fillMaxWidth(),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(6.dp)){
            ClientLiquidEmblem(icon, 42.dp)
            Text(label,style=MaterialTheme.typography.labelSmall,maxLines=1,color=Lux.Ivory)
        }
    }
}
@Composable
private fun HomeAction(title:String,subtitle:String,icon:androidx.compose.ui.graphics.vector.ImageVector,action:()->Unit,modifier:Modifier=Modifier,primary:Boolean=false){
    LuxCard(modifier,onClick=action,highlight=primary,padding=PaddingValues(12.dp)){
        Box(Modifier.size(if(primary)50.dp else 34.dp).clip(RoundedCornerShape(16.dp)).background(Lux.Gold.copy(alpha=.12f)),contentAlignment=Alignment.Center){Icon(icon,null,tint=Lux.Gold,modifier=Modifier.size(if(primary)28.dp else 20.dp))}
        Spacer(Modifier.height(8.dp));Text(title,style=MaterialTheme.typography.titleMedium,color=Lux.GoldLight);Text(subtitle,style=MaterialTheme.typography.bodySmall,color=Lux.Muted);Spacer(Modifier.height(4.dp))
    }
}
@Composable
private fun Stat(label: String, value: String, modifier: Modifier = Modifier) {
    LuxCard(modifier, padding = PaddingValues(11.dp)) {
        Text(value, style = MaterialTheme.typography.titleMedium, color = Lux.GoldLight, maxLines = 1)
        Text(label, style = MaterialTheme.typography.labelSmall, color = Lux.Muted)
    }
}

@Composable
private fun ActiveOrderCard(o: Order, onClick: () -> Unit) {
    val info = statusInfo(o.status)
    LuxCard(Modifier.fillMaxWidth(), highlight = o.status == "printing", onClick = onClick) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(46.dp).clip(CircleShape).background(info.color.copy(alpha = 0.15f)), contentAlignment = Alignment.Center) {
                Icon(info.icon, null, tint = info.color)
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text("MD${o.code}", style = MaterialTheme.typography.titleMedium)
                Text(formatDate(o.createdAt), style = MaterialTheme.typography.bodySmall, color = Lux.Muted)
            }
            if(o.needsConfirmation && o.status !in listOf("rejected","cancelled","delivered"))Text(tr("بانتظار تأكيد الورشة — سنتصل بك"),color=Lux.GoldLight,style=MaterialTheme.typography.labelSmall) else StatusChip(o.status)
        }
        Spacer(Modifier.height(14.dp))
        Text(tr("مراحل الطلبية"),style=MaterialTheme.typography.labelSmall,color=Lux.Muted)
        StepProgress(o.status, o.deliveryMode)
        Spacer(Modifier.height(12.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(meters(o.billedMeters), style = MaterialTheme.typography.bodyMedium, color = Lux.Muted)
            Spacer(Modifier.weight(1f))
            Text(formatDa(o.total), style = MaterialTheme.typography.titleMedium, color = Lux.Gold)
            Icon(if (com.mydtf.core.Lang.french) Icons.Rounded.ChevronRight else Icons.Rounded.ChevronLeft, null, tint = Lux.Muted)
        }
    }
}

@Composable
private fun PastOrderRow(o: Order, onClick: () -> Unit) {
    LuxCard(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp), onClick = onClick, padding = PaddingValues(14.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("#${o.code} · ${meters(o.billedMeters)}", style = MaterialTheme.typography.titleSmall)
                Text(formatDate(o.createdAt), style = MaterialTheme.typography.bodySmall, color = Lux.Muted)
            }
            Text(formatDa(o.total), style = MaterialTheme.typography.titleSmall)
            Spacer(Modifier.width(10.dp))
            if(o.needsConfirmation && o.status !in listOf("rejected","cancelled","delivered"))Text(tr("بانتظار تأكيد الورشة — سنتصل بك"),color=Lux.GoldLight,style=MaterialTheme.typography.labelSmall) else StatusChip(o.status)
        }
    }
}
