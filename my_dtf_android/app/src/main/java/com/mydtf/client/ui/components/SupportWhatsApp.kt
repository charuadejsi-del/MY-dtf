package com.mydtf.client.ui.components

import com.mydtf.core.tr
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Chat
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.mydtf.client.data.Supa
import io.github.jan.supabase.postgrest.from
import kotlinx.serialization.Serializable

@Serializable
private data class SupportContact(val id:String,val label_ar:String,val label_fr:String,val phone:String,val enabled:Boolean=true,val sort:Int=10)

@Composable
fun SupportWhatsApp(modifier: Modifier=Modifier) {
    var open by remember { mutableStateOf(false) }
    FloatingActionButton(onClick={open=true},modifier=modifier.padding(16.dp),shape=CircleShape,containerColor=Color(0xFF25D366),contentColor=Color(0xFF092D1A)){
        Icon(Icons.Rounded.Chat,contentDescription=tr("WhatsApp · تواصل مع الورشة"))
    }
    if(open) SupportWhatsAppDialog { open=false }
}

@Composable
fun SupportWhatsAppDialog(onClose:()->Unit) {
    val context=LocalContext.current
    var loading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf(false) }
    var contacts by remember { mutableStateOf(emptyList<SupportContact>()) }
    LaunchedEffect(Unit) {
        run {
            loading=true;error=false;contacts=emptyList()
            try {
                contacts=Supa.client.from("dtf_support_contacts").select().decodeList<SupportContact>().filter { it.enabled && it.phone.matches(Regex("^[1-9][0-9]{7,14}$")) }.sortedBy { it.sort }
            } catch(e:kotlinx.coroutines.CancellationException){throw e} catch(e:Exception){error=true} finally {loading=false}
        }
    }
    LiquidAlertDialog(onDismissRequest=onClose,title={Text(tr("تواصل مع الورشة · WhatsApp"))},text={
        Column(Modifier.heightIn(max=380.dp).verticalScroll(rememberScrollState())) {
            when {loading -> CircularProgressIndicator()
            error -> Text(tr("تعذّر تحميل الأرقام. أعد المحاولة."))
            contacts.isEmpty() -> Text(tr("لا توجد أرقام متاحة حالياً."))
            else -> contacts.forEach { c ->
                TextButton(onClick={
                    val uri=Uri.parse("https://wa.me/"+c.phone+"?text="+Uri.encode(tr("السلام عليكم، أتواصل معكم من MY DTF.")))
                    try{context.startActivity(Intent(Intent.ACTION_VIEW,uri));onClose()}catch(e:Exception){Toast.makeText(context,tr("تعذّر فتح واتساب"),Toast.LENGTH_SHORT).show()}
                },modifier=Modifier.fillMaxWidth()){Column{Text(c.label_ar);Text(c.label_fr,style=MaterialTheme.typography.bodySmall)}}
            }}
        }
    },confirmButton={TextButton(onClick=onClose){Text(tr("إغلاق"))}})
}
