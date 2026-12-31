package com.mydtf.client.ui.home

import com.mydtf.core.tr

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonPrimitive

/** Red reminder: an order whose files did not finish uploading. Opens the order, where the recovery card completes it. */
@Composable
internal fun MissingFileBanner(order: JsonObject, onOpen: (String) -> Unit) {
    val id = order["id"]?.jsonPrimitive?.content ?: return
    val code = order["code"]?.jsonPrimitive?.content.orEmpty()
    val total = order["files_total"]?.jsonPrimitive?.content.orEmpty()
    val uploaded = order["files_uploaded"]?.jsonPrimitive?.content.orEmpty()
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Color(0xFF7F1D1D))
            .border(1.dp, Color(0xFFF87171), RoundedCornerShape(16.dp)).clickable { onOpen(id) }.padding(14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Box(Modifier.size(34.dp).clip(CircleShape).background(Color(0xFFEF4444)), contentAlignment = Alignment.Center) {
            Text("!", color = Color.White, fontWeight = FontWeight.Black, fontSize = 20.sp)
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(tr("MD{0} — ملف ناقص", code), color = Color.White, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleSmall)
            Text(tr("لم يكتمل رفع الملفات ({0}/{1}). الطلبية لن تدخل التصميم أو الطباعة حتى تكمل الرفع.", uploaded, total), color = Color(0xFFFECACA), style = MaterialTheme.typography.bodySmall)
        }
        Text(tr("أكمل الرفع"), color = Color(0xFF991B1B), fontWeight = FontWeight.ExtraBold, fontSize = 12.sp,
            modifier = Modifier.clip(RoundedCornerShape(10.dp)).background(Color.White).padding(horizontal = 10.dp, vertical = 6.dp))
    }
}
