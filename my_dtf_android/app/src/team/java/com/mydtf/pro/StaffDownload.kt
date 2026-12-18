package com.mydtf.pro

import android.content.ContentValues
import android.content.Context
import android.os.Environment
import android.provider.MediaStore
import android.webkit.MimeTypeMap
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.net.URL
import java.net.HttpURLConnection

// Android 10+: stream large files to a pending MediaStore entry; only publish a complete file.
internal object StaffDownload{
 suspend fun save(ctx:Context,url:String,name:String,folder:String,expected:Long)=withContext(Dispatchers.IO){
  val u=URL(url)
  require(u.protocol=="https"&&u.host=="mydtf-files.mydtf.workers.dev"&&u.path=="/file"){"رابط غير صالح"}
  val connection=u.openConnection() as HttpURLConnection
  connection.instanceFollowRedirects=false;connection.connectTimeout=15000;connection.readTimeout=60000
  val cr=ctx.contentResolver
  var dest:android.net.Uri?=null
  try{
   require(connection.responseCode==200){"تعذر تنزيل الملف"}
   val ext=name.substringAfterLast('.', "").lowercase()
   val mime=MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext)?:"application/octet-stream"
   val cv=ContentValues().apply{
    put(MediaStore.MediaColumns.DISPLAY_NAME,name)
    put(MediaStore.MediaColumns.MIME_TYPE,mime)
    put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/MyDTF/"+folder)
    put(MediaStore.MediaColumns.IS_PENDING,1)
   }
   val uri=cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,cv)?:error("تعذر إنشاء الملف")
   dest=uri
   // Progression réelle dans l'île Liquid (octets reçus / taille attendue).
   val total=if(expected>0)expected else connection.contentLengthLong
   val liquid=com.mydtf.client.ui.components.LiquidFusion.begin(com.mydtf.client.ui.components.LiquidKind.Download,null,if(total>0)total else null)
   val size=try{connection.inputStream.use{input->cr.openOutputStream(uri,"w")?.use{output->
    val buf=ByteArray(65_536);var n=0L
    while(true){val r=input.read(buf);if(r<0)break;output.write(buf,0,r);n+=r;liquid.bytes(n)}
    n}?:error("تعذر حفظ الملف")}.also{liquid.finish()}}catch(e:Throwable){liquid.fail();throw e}
   val contentLength=connection.contentLengthLong
   require(size>0&&(expected<=0||size==expected)&&(contentLength<=0||size==contentLength)){"ملف غير مكتمل"}
   cr.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
   dest=null
  }finally{
   if(dest!=null)runCatching{cr.delete(dest!!,null,null)}
   connection.disconnect()
  }
 }
}
