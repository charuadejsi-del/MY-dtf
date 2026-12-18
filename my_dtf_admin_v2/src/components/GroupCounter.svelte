<script>
  import {liquidConfirm} from '../lib/liquidAsk.js';
 import {rpc,errMsg} from '../lib/sb.js';
 import {ordersTick, liveTick,toast} from '../lib/store.js';
 import {da,STATUS} from '../lib/fmt.js';
 import QRCode from 'qrcode';
 export let onSelect=()=>{};export let scan=null;
 let groups=[],err='',search='',busy=false,seq=0,exact=null;
 async function lookup(code){if(!/^MG[0-9]{1,18}$/.test(code))return;try{exact=await rpc('dtf_group_by_code',{p_code:code});err='';}catch(e){exact=null;err=errMsg(e);}}
 function scanGroup(s){if(s){search=s.code;lookup(s.code);}}
 $: scanGroup(scan);
 async function load(tick){const n=++seq;try{const data=await rpc('dtf_group_list');if(n===seq){groups=data||[];if(/^MG[0-9]{1,18}$/.test(search.trim().toUpperCase()))await lookup(search.trim().toUpperCase());else err='';}}catch(e){if(n===seq)err=errMsg(e);}}
 $: load($ordersTick);
 $: candidates=exact&&exact.code===search.trim().toUpperCase()?[exact,...groups.filter(g=>g.id!==exact.id)]:groups;
 $: visible=candidates.filter(g=>g.state==='submitted'||g.state==='delivered').filter(g=>!search||(g.code+' '+g.client_name).toLowerCase().includes(search.toLowerCase()));
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 async function printBon(g){if(busy)return;const w=window.open('','_blank','width=600,height=850');if(!w){err='اسمح بفتح نافذة الطباعة';return;}busy=true;try{
 const c=await rpc('dtf_group_bon',{p_group:g.id});const qr=await QRCode.toDataURL(c.code,{width:180,margin:1});
 const rows=c.orders.map(o=>'<tr><td>'+esc(o.service_name||o.service)+'</td><td>MD'+esc(o.code)+'</td><td>'+esc(o.meters)+' م</td><td>'+esc(da(o.total))+'</td></tr>').join('');
 w.document.write('<!doctype html><html dir="rtl"><meta charset="utf-8"><style>@page{size:100mm 150mm;margin:4mm}body{font:12px Arial;color:#000}h1,h2,p{text-align:center}table{width:100%;border-collapse:collapse}td,th{border:1px solid #000;padding:4px}img{display:block;margin:8px auto;width:35mm}</style><h1>debieb Graphic</h1><h2>وصل مجموعة '+esc(c.code)+'</h2><p>'+esc(c.client_name)+'</p><table><tr><th>الخدمة</th><th>الطلبية</th><th>المتر</th><th>المبلغ</th></tr>'+rows+'</table><p>المجموع '+esc(da(c.total))+' · المدفوع '+esc(da(c.paid))+' · المتبقي '+esc(da(c.remaining))+'</p><img src="'+qr+'"><p>استلام جماعي من الكونتوار</p></html>');w.document.close();w.focus();w.print();await load();
 }catch(e){w.close();err=errMsg(e);}finally{busy=false;}}
 async function deliver(g){if(busy||!await liquidConfirm('تأكيد تسليم كل خدمات '+g.code+' دفعة واحدة؟'))return;busy=true;try{await rpc('dtf_group_deliver',{p_group:g.id});toast('تم تسليم المجموعة');liveTick.update(x=>x+1);await load();}catch(e){err=errMsg(e);}finally{busy=false;}}
</script>
<div class="card" dir="rtl"><div class="row between"><h3>الطلبيات متعددة الخدمات</h3><button class="btn quiet" on:click={()=>load()}>تحديث</button></div><div class="row"><input bind:value={search} placeholder="بحث MG أو اسم الزبون"><button class="btn quiet" on:click={()=>lookup(search.trim().toUpperCase())}>بحث</button></div>
{#if err}<p class="red">{err}</p>{/if}
{#each visible as g (g.id)}<div class="tile"><div class="grow"><b>{g.code} · {g.client_name}</b><p>{g.state==='delivered'?'مستلمة':g.ready?'كل الخدمات جاهزة':'بانتظار بقية الخدمات'} · {da(g.total)} · الباقي {da(g.remaining)}</p>{#if g.reward_status==='reserved'}<p class="muted">🎁 قسيمة محجوزة · خصم تقديري {da(g.reward_estimate)} · انتظر تثبيت الخصم قبل الدفع.</p>{:else if +g.reward_discount_amount>0}<p class="green">🎁 خصم المجموعة النهائي: − {da(g.reward_discount_amount)}</p>{/if}{#each g.orders as o}<div class="row between"><span>MD{o.code} · {o.service_name||o.service} · {STATUS[o.status]?.[0]||o.status}</span>{#if g.reward_status!=='reserved'&&['ready_pickup','delivered'].includes(o.status)&&Number(o.total)>Number(o.paid)}<button class="btn quiet sm" on:click={()=>onSelect(o)}>تسجيل الدفع</button>{/if}</div>{/each}<div class="row wrap">{#if g.ready||g.state==='delivered'}<button class="btn quiet" disabled={busy} on:click={()=>printBon(g)}>طباعة البون الموحد</button>{/if}{#if g.ready}<button class="btn ok" disabled={busy} on:click={()=>deliver(g)}>تسليم المجموعة</button>{/if}</div></div></div>{:else}<p class="muted">لا توجد مجموعات مطابقة.</p>{/each}</div>