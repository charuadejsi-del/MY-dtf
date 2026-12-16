package com.mydtf.pro

import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.mydtf.client.ui.components.GoldButton
import com.mydtf.client.ui.components.LuxCard
import com.mydtf.client.ui.components.LuxField
import com.mydtf.client.ui.theme.Lux
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

@Composable
internal fun OwnPasswordForm(ownerId:String,name:String) {
    var current by remember(ownerId){mutableStateOf("")}
    var next by remember(ownerId){mutableStateOf("")}
    var confirmation by remember(ownerId){mutableStateOf("")}
    var busy by remember(ownerId){mutableStateOf(false)}
    var message by remember(ownerId){mutableStateOf("")}
    var success by remember(ownerId){mutableStateOf(false)}
    val scope=rememberCoroutineScope()
    LuxCard(Modifier.fillMaxWidth()){
        Column(verticalArrangement=Arrangement.spacedBy(12.dp)){
            Text("أمان الحساب",color=Lux.GoldLight)
            Text(name)
            Text("تغيير كلمة المرور الشخصية فقط، وليس رمز الحضور.",color=Lux.Muted)
            LuxField(current,{if(!busy)current=it},"كلمة المرور الحالية",keyboard=KeyboardType.Password,visual=PasswordVisualTransformation())
            LuxField(next,{if(!busy)next=it},"كلمة المرور الجديدة (12 حرفاً على الأقل)",keyboard=KeyboardType.Password,visual=PasswordVisualTransformation())
            LuxField(confirmation,{if(!busy)confirmation=it},"تأكيد كلمة المرور الجديدة",keyboard=KeyboardType.Password,visual=PasswordVisualTransformation())
            if(message.isNotEmpty())Text(message,color=if(success)Lux.Success else Lux.Danger)
            GoldButton(if(busy)"جارٍ التحقق والحفظ…" else "حفظ كلمة المرور الجديدة",enabled=!busy&&ownerId.isNotBlank()&&current.isNotEmpty()&&next.length>=12&&next==confirmation&&current!=next,modifier=Modifier.fillMaxWidth(),onClick={
                if(!busy){
                    busy=true;message="";success=false
                    scope.launch {
                        try{
                            Pro.changeOwnPassword(ownerId,current,next,confirmation)
                            success=true;message="تم تغيير كلمة المرور بنجاح."
                        }catch(e:CancellationException){throw e}
                        catch(_:Exception){message="تعذّر تغيير كلمة المرور. تحقق من كلمة المرور الحالية وشروط الأمان والاتصال."}
                        finally{current="";next="";confirmation="";busy=false}
                    }
                }
            })
            Text("قد تحتاج لإعادة تسجيل الدخول على أجهزتك الأخرى.",color=Lux.Muted)
        }
    }
}
