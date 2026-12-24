package com.mydtf.client.ui.shop
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.Base64
import android.webkit.WebView
import android.webkit.JavascriptInterface
import android.webkit.WebViewClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream

internal data class StudioPreview(val key:String,val uri:Uri,val name:String,val zone:String,val width:String,val height:String,val x:Float,val y:Float,val rotation:Float)

@Composable internal fun ShirtStudio(color:String,size:String,designs:List<StudioPreview>,modifier:Modifier=Modifier,selected:String="",onEdit:(String,JSONObject)->Unit={_,_->}){
 val context=LocalContext.current
 val latestEdit by rememberUpdatedState(onEdit)
 var web by remember { mutableStateOf<WebView?>(null) }
 var ready by remember { mutableStateOf(false) }
 val sent=remember { mutableSetOf<String>() }
 AndroidView(modifier=modifier,factory={ctx->
  WebView(ctx).apply{
   setBackgroundColor(android.graphics.Color.rgb(11,18,14))
   settings.javaScriptEnabled=true
   settings.allowFileAccess=false;settings.allowContentAccess=false
   settings.blockNetworkLoads=true;settings.domStorageEnabled=false
   settings.mixedContentMode=WebSettings.MIXED_CONTENT_NEVER_ALLOW
   val localView=this
   addJavascriptInterface(object{
    @JavascriptInterface fun commit(value:String){if(value.length>2048)return;val data=runCatching{JSONObject(value)}.getOrNull()?:return;val key=data.optString("key");val patch=data.optJSONObject("patch")?:return;if(key.isBlank()||key.length>100)return;localView.post{if(web===localView&&ready)latestEdit(key,patch)}}
   },"NexusNative")
   webViewClient=object:WebViewClient(){
    override fun shouldOverrideUrlLoading(view:WebView?,request:WebResourceRequest?)=true
    override fun onPageFinished(view:WebView?,url:String?){if(url?.substringBefore('#')=="file:///android_asset/studio3d/index.html"){sent.clear();ready=true}}
   }
   web=this;loadUrl("file:///android_asset/studio3d/index.html"+if(com.mydtf.core.Lang.french)"#fr" else "")
  }
 },onRelease={v->ready=false;web=null;v.removeJavascriptInterface("NexusNative");v.stopLoading();v.destroy()})
 LaunchedEffect(web,ready,designs,color,size,selected){
  val view=web?:return@LaunchedEffect;if(!ready)return@LaunchedEffect
  val list=JSONArray();designs.forEach{d->list.put(JSONObject().put("key",d.key).put("zone",d.zone).put("width_cm",d.width).put("height_cm",d.height).put("x",d.x.toDouble()).put("y",d.y.toDouble()).put("rotation",d.rotation.toDouble()))}
  val payload=JSONObject().put("color",color).put("size",size).put("selected",selected).put("designs",list)
  view.evaluateJavascript("window.NexusStudio&&window.NexusStudio.setState("+payload.toString()+")",null)
  sent.retainAll(designs.map{it.key}.toSet())
  for(d in designs){
   if(d.key in sent||!Regex("\\.(png|jpe?g|webp)$",RegexOption.IGNORE_CASE).containsMatchIn(d.name))continue
   val encoded=withContext(Dispatchers.IO){runCatching{
    val cr=context.contentResolver;val bounds=BitmapFactory.Options().apply{inJustDecodeBounds=true}
    cr.openInputStream(d.uri)?.use{BitmapFactory.decodeStream(it,null,bounds)}
    if(bounds.outWidth<=0||bounds.outHeight<=0)return@runCatching null
    var sample=1;while(maxOf(bounds.outWidth,bounds.outHeight)/sample>768)sample*=2
    val opts=BitmapFactory.Options().apply{inSampleSize=sample}
    val bm=cr.openInputStream(d.uri)?.use{BitmapFactory.decodeStream(it,null,opts)}?:return@runCatching null
    try{val out=ByteArrayOutputStream();bm.compress(Bitmap.CompressFormat.PNG,100,out);if(out.size()>2*1024*1024)return@runCatching null;"data:image/png;base64,"+Base64.encodeToString(out.toByteArray(),Base64.NO_WRAP)}finally{bm.recycle()}
   }.getOrNull()}
   if(encoded!=null&&web===view&&ready){view.evaluateJavascript("window.NexusStudio&&window.NexusStudio.setImage("+JSONObject.quote(d.key)+","+JSONObject.quote(encoded)+")",null);sent.add(d.key)}
  }
 }
}
