// Bon unique d'un groupe multi-services (MG…), 100 × 150 mm.
import QRCode from 'qrcode';
import { da } from './fmt.js';
import { rpc } from './sb.js';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export async function printGroupBon(id){const w=window.open('','_blank','width=600,height=850');if(!w)throw Error('اسمح بفتح نافذة الطباعة');try{
 const c=await rpc('dtf_group_bon',{p_group:id});const qr=await QRCode.toDataURL(c.code,{width:180,margin:1});
 const rows=c.orders.map(o=>'<tr><td>'+esc(o.service_name||o.service)+'</td><td>MD'+esc(o.code)+'</td><td>'+esc(o.meters)+' م</td><td>'+esc(da(o.total))+'</td></tr>').join('');
 w.document.write('<!doctype html><html dir="rtl"><meta charset="utf-8"><style>@page{size:100mm 150mm;margin:4mm}body{font:12px Arial;color:#000}h1,h2,p{text-align:center}table{width:100%;border-collapse:collapse}td,th{border:1px solid #000;padding:4px}img{display:block;margin:8px auto;width:35mm}</style><h1>debieb Graphic</h1><h2>وصل مجموعة '+esc(c.code)+'</h2><p>'+esc(c.client_name)+'</p><table><tr><th>الخدمة</th><th>الطلبية</th><th>المتر</th><th>المبلغ</th></tr>'+rows+'</table><p>المجموع '+esc(da(c.total))+' · المدفوع '+esc(da(c.paid))+' · المتبقي '+esc(da(c.remaining))+'</p><img src="'+qr+'"><p>استلام جماعي من الكونتوار</p></html>');w.document.close();w.focus();w.print();
}catch(e){w.close();throw e;}}
