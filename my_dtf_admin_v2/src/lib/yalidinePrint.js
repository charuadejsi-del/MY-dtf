import {getDocument,GlobalWorkerOptions} from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {inkBounds,labelPlacement} from './labelBounds.js';
import {printThermal,thermalPrinter,thermalPreview} from './thermal.js';
GlobalWorkerOptions.workerSrc=workerUrl;
const MAX=12*1024*1024;
export async function carrierLabelPages(result){
 const encoded=result.pdf|| (result.url&&window.mydtfSlips?.fetchCarrierPdf?await window.mydtfSlips.fetchCarrierPdf(result.url):null);
 if(!encoded)throw Error('الشركة لم ترسل PDF للطباعة الحرارية؛ افتح البوردرو الأصلي للتحقق');
 if(encoded.length>MAX*1.4)throw Error('PDF كبير جداً');
 const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
 const task=getDocument({data:bytes,isEvalSupported:false,useSystemFonts:true,stopAtErrors:true});
 try{
  const pdf=await task.promise;if(pdf.numPages>10)throw Error('ملف كبير: اطبع البوردرو منفرداً');
  const parts=[];
  for(let i=1;i<=pdf.numPages;i++){
   const p=await pdf.getPage(i),v=p.getViewport({scale:3});if(v.width*v.height>18000000)throw Error('صفحة PDF كبيرة جداً');
   const c=document.createElement('canvas');c.width=Math.ceil(v.width);c.height=Math.ceil(v.height);
   const ctx=c.getContext('2d',{willReadFrequently:true});await p.render({canvasContext:ctx,viewport:v,background:'#ffffff'}).promise;
   const b=inkBounds(ctx.getImageData(0,0,c.width,c.height).data,c.width,c.height,Math.ceil(4*72/25.4*3));
   if(!b){c.width=c.height=0;continue;}
   const w=b.right-b.left,h=b.bottom-b.top,pos=labelPlacement(w,h);
   // Refuse atypical sheets instead of silently cropping or printing unreadable text.
   if(w/h>1.15||w/h<0.25||(v.width>500*3&&v.height>700*3&&w>v.width*.82&&h>v.height*.85))throw Error('شكل البوردرو غير مناسب للملصق؛ افتح PDF الأصلي للتحقق');
   const out=document.createElement('canvas');out.width=Math.ceil(pos.width/25.4*300);out.height=Math.ceil(pos.height/25.4*300);
   const oc=out.getContext('2d');oc.fillStyle='#fff';oc.fillRect(0,0,out.width,out.height);
   // Render original at higher resolution directly into the cropped output, no stretching.
   const scale=out.width/w*3,view=p.getViewport({scale});await p.render({canvasContext:oc,viewport:view,transform:[1,0,0,1,-b.left*scale/3,-b.top*scale/3],background:'#ffffff'}).promise;
   parts.push({...pos,png:out.toDataURL('image/png')});
   c.width=c.height=out.width=out.height=0;p.cleanup();
  }
  if(!parts.length)throw Error('PDF فارغ');
  return parts;
 }finally{await task.destroy();}
}
export async function printCarrierLabel(result,device=thermalPrinter(),preview=false){const html=await carrierLabelHtml(result);if(preview){await thermalPreview(html);return false;}return printThermal(html,device);}

export const isYalidine=carrier=>String(carrier||'').trim().toLowerCase()==='yalidine';
export async function carrierLabelHtml(result){
 const pages=await carrierLabelPages(result);
 return '<!doctype html><html><head><meta charset="utf-8"><style>@page{size:100mm 150mm;margin:0}*{box-sizing:border-box}body{margin:0}section{width:100mm;height:150mm;position:relative;break-after:page}section:last-child{break-after:auto}img{position:absolute;display:block}</style></head><body>'+pages.map(p=>'<section><img alt="Official label" style="left:'+p.x+'mm;top:'+p.y+'mm;width:'+p.width+'mm;height:'+p.height+'mm" src="'+p.png+'"></section>').join('')+'</body></html>';
}
export async function openYalidineChrome(result){
 if(window.mydtfSlips?.chromeLabel){const pages=await carrierLabelPages(result);const ok=await window.mydtfSlips.chromeLabel(pages);if(!ok)throw Error('تعذر فتح Google Chrome');return;}
 if(window.mydtfSlips)throw Error('حدّث برنامج Windows لفتح Google Chrome مباشرة');
 // A website cannot select the installed browser; retain the thermal preview.
 await printCarrierLabel(result,undefined,true);
}
