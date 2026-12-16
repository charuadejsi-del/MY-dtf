package com.mydtf.pro
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.pdf.PdfRenderer
import android.os.ParcelFileDescriptor
import android.util.Base64
import kotlinx.serialization.json.JsonObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.URL
import javax.net.ssl.HttpsURLConnection
import kotlin.math.*

internal object ThermalCarrier {
 private const val maxBytes=12*1024*1024
 private fun download(value:String):ByteArray{
  val u=URL(value);require(u.protocol=="https"&&u.host=="yalidine.app"&&u.path=="/app/bordereau.php"&&u.userInfo==null&&(u.port==-1||u.port==443)&&u.query.orEmpty().contains("tracking=")&&u.query.orEmpty().contains("token=")){"رابط البوردرو غير صالح"}
  val c=u.openConnection() as HttpsURLConnection;c.instanceFollowRedirects=false;c.connectTimeout=20000;c.readTimeout=20000
  try{require(c.responseCode==200){"PDF غير متاح"};val out=ByteArrayOutputStream();c.inputStream.use{input->val b=ByteArray(8192);while(true){val n=input.read(b);if(n<0)break;require(out.size()+n<=maxBytes){"PDF كبير جداً"};out.write(b,0,n)}};return out.toByteArray()}finally{c.disconnect()}
 }
 fun render(ctx:Context,o:JsonObject):String{
  val encoded=o.str("pdf");require(encoded==null||encoded.length<=maxBytes*1.4){"PDF كبير جداً"}
  val bytes=if(encoded!=null)Base64.decode(encoded,Base64.DEFAULT) else download(o.str("url")?:error("البوردرو غير متاح"))
  require(bytes.size<=maxBytes&&bytes.take(5).toByteArray().toString(Charsets.US_ASCII)=="%PDF-"){"الشركة لم ترسل PDF صالحاً"}
  val f=File.createTempFile("thermal-",".pdf",ctx.cacheDir);val parts=mutableListOf<String>()
  try{f.writeBytes(bytes);ParcelFileDescriptor.open(f,ParcelFileDescriptor.MODE_READ_ONLY).use{fd->PdfRenderer(fd).use{pdf->
   require(pdf.pageCount in 1..10){"عدد صفحات غير مدعوم"}
   for(i in 0 until pdf.pageCount)pdf.openPage(i).use{p->
    val w=p.width*2;val h=p.height*2;require(w.toLong()*h<=12000000){"صفحة كبيرة جداً"}
    val b=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);b.eraseColor(Color.WHITE)
    try{p.render(b,null,Matrix().apply{setScale(2f,2f)},PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
     var l=w;var r=-1;var t=h;var bot=-1;val row=IntArray(w)
     for(y in 0 until h){b.getPixels(row,0,w,0,y,w,1);for(x in 0 until w){val v=row[x];if(minOf(Color.red(v),Color.green(v),Color.blue(v))<245){l=min(l,x);r=max(r,x);t=min(t,y);bot=max(bot,y)}}}
     if(r>=0){val pad=23;l=max(0,l-pad);r=min(w,r+1+pad);t=max(0,t-pad);bot=min(h,bot+1+pad);val bw=r-l;val bh=bot-t;val ratio=bw.toDouble()/bh
      require(ratio in 0.25..1.15&&!(p.width>500&&p.height>700&&bw>w*0.82&&bh>h*0.85)){"شكل البوردرو غير مناسب للملصق"}
      val factor=min(94.0/bw,144.0/bh);val mmw=bw*factor;val mmh=bh*factor;val ow=ceil(mmw/25.4*300).toInt();val oh=ceil(mmh/25.4*300).toInt()
      val out=Bitmap.createBitmap(ow,oh,Bitmap.Config.ARGB_8888);out.eraseColor(Color.WHITE)
      try{val scale=ow.toFloat()/bw*2;p.render(out,null,Matrix().apply{setScale(scale,scale);postTranslate(-l*scale/2,-t*scale/2)},PdfRenderer.Page.RENDER_MODE_FOR_PRINT)
       val stream=ByteArrayOutputStream();out.compress(Bitmap.CompressFormat.PNG,100,stream);val data=Base64.encodeToString(stream.toByteArray(),Base64.NO_WRAP)
       parts.add("<section><img style='left:"+((100-mmw)/2)+"mm;top:"+((150-mmh)/2)+"mm;width:"+mmw+"mm;height:"+mmh+"mm' src='data:image/png;base64,"+data+"'></section>")
      }finally{out.recycle()}
     }
    }finally{b.recycle()}
   }
  }};require(parts.isNotEmpty()){"PDF فارغ"}
  return "<!doctype html><html><head><style>@page{size:100mm 150mm;margin:0}body{margin:0}section{width:100mm;height:150mm;position:relative;break-after:page}section:last-child{break-after:auto}img{position:absolute}</style></head><body>"+parts.joinToString("")+"</body></html>"
  }finally{f.delete()}
 }
}