// Single local choice for all manual 100 × 150 tickets. Never silently use an unspecified printer.
const KEY='mydtf.thermal100.printer';
export function thermalPrinter(){return localStorage.getItem(KEY)||localStorage.getItem('mydtf.manual.printer')||'';}
export function saveThermalPrinter(name){if(name)localStorage.setItem(KEY,name);else{localStorage.removeItem(KEY);localStorage.removeItem('mydtf.manual.printer');}}
async function inlineLogo(html){if(!html.includes('/logo-bon.png'))return html;try{const b=await(await fetch('/logo-bon.png')).blob();const data=await new Promise((ok,no)=>{const f=new FileReader();f.onload=()=>ok(f.result);f.onerror=no;f.readAsDataURL(b);});return html.replace(/(?:https?:\/\/[^"\s]+|app:\/\/mydtf)?\/logo-bon\.png/g,data);}catch(_){return html;}}
export async function sendThermal(html,device=thermalPrinter()){
 if(!window.mydtfSlips?.printLabel)throw Error('الطباعة المباشرة متاحة على Windows فقط');
 if(!device||device==='*')throw Error('اختر طابعة 10 × 15 من إعدادات الطباعة');
 const content=await inlineLogo(html);
 if(content.length>12000000)throw Error('ملف الطباعة كبير — اطبع كل بون وحده');
 const ok=await window.mydtfSlips.printLabel(content,device);
 if(ok!==true)throw Error('تعذر إرسال البون للطابعة: '+ok);
 return true;
}
export async function thermalPreview(html){
 const f=document.createElement('iframe');f.style.cssText='position:fixed;left:-10000px;width:100mm;height:150mm;border:0';document.body.append(f);
 try{const doc=f.contentDocument;doc.open();doc.write(html);doc.close();await Promise.all([...doc.images].map(i=>i.decode().catch(()=>{})));await doc.fonts?.ready;f.contentWindow.focus();f.contentWindow.print();}finally{setTimeout(()=>f.remove(),60000);}
}
export async function printThermal(html,device=thermalPrinter()){if(window.mydtfSlips?.printLabel)return sendThermal(html,device);await thermalPreview(html);return false;}
