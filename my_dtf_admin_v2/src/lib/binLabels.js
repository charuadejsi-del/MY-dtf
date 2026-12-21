import QRCode from 'qrcode';
export function binSheets(rows){return Array.from({length:Math.ceil(rows.length/6)},(_,i)=>rows.slice(i*6,i*6+6));}
export async function binLabelsHtml(rows){
 const items=await Promise.all(rows.map(async b=>({b,qr:await QRCode.toDataURL(b.code,{width:400,margin:4,errorCorrectionLevel:'M'})})));
 const pages=binSheets(items).map(page=>'<section>'+page.map(({b,qr})=>'<article><header class="'+b.color+'">'+(b.color==='red'?'أحمر':'أخضر')+'</header><main><strong>'+Number(b.number)+'</strong><img src="'+qr+'"></main><footer>'+(b.color==='red'?'R':'G')+'-'+Number(b.number)+' · debieb Graphic</footer></article>').join('')+'</section>').join('');
 return '<!doctype html><html dir="rtl"><meta charset="utf-8"><style>@page{size:A4 portrait;margin:5mm}*{box-sizing:border-box}body{margin:0;font-family:Arial,Tahoma,sans-serif;color:#000;background:#fff}section{width:200mm;height:285mm;display:grid;grid-template-columns:repeat(2,100mm);grid-template-rows:repeat(3,95mm);break-after:page}section:last-child{break-after:auto}article{height:95mm;width:100mm;padding:3mm;border:.25mm dashed #888;break-inside:avoid;display:flex;flex-direction:column;justify-content:space-between;text-align:center}header{font-size:17mm;font-weight:900;line-height:26mm;border:1.4mm solid #000}.red{background:#000;color:#fff;print-color-adjust:exact;-webkit-print-color-adjust:exact}.green{background:#fff;color:#000}main{display:flex;align-items:center;justify-content:center;gap:1mm;direction:ltr}strong{font-size:54mm;line-height:1;font-weight:900;width:43mm;transform:scaleX(.72);flex-shrink:0}img{width:45mm;height:45mm}footer{font-size:4mm;font-weight:700}</style><body>'+pages+'</body></html>';
}
export async function printBinLabels(rows){
 const html=await binLabelsHtml(rows);const f=document.createElement('iframe');f.style.cssText='position:fixed;left:-10000px;width:210mm;height:297mm;border:0';document.body.append(f);
 try{const doc=f.contentDocument;doc.open();doc.write(html);doc.close();await Promise.all([...doc.images].map(i=>i.decode()));await doc.fonts?.ready;f.contentWindow.focus();f.contentWindow.print();}finally{setTimeout(()=>f.remove(),60000);}
}
