-- One invoice, one supplier liability and one treasury debit, all in one transaction.
create table nexus_materials_private.invoices(
 request_id uuid primary key, actor uuid not null, purchase_id bigint not null unique references public.dtf_supplier_purchases(id),
 supplier_id uuid not null references public.dtf_suppliers(id),service_id text not null references public.dtf_services(id),
 invoice_ref text,invoice_date date not null,method text not null,account text,payment_ref text,due date,
 payload jsonb not null,result jsonb not null,created_at timestamptz not null default now()
);
create table nexus_materials_private.invoice_lines(
 request_id uuid not null references nexus_materials_private.invoices(request_id),line_no integer not null,
 material text not null,pack_count integer not null,pack_size numeric not null,unit_price numeric not null,
 primary key(request_id,line_no)
);
alter table nexus_materials_private.invoices enable row level security;
alter table nexus_materials_private.invoice_lines enable row level security;
revoke all on nexus_materials_private.invoices,nexus_materials_private.invoice_lines from public,anon,authenticated;
create function public.dtf_material_invoice_save(p_request uuid,p_supplier uuid,p_service text,p_lines jsonb,p_invoice_ref text,p_invoice_date date,p_method text,p_paid numeric,p_account text,p_reference text,p_due date,p_note text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.dtf_suppliers;old nexus_materials_private.invoices;payload jsonb;line record;v_total numeric:=0;v_paid numeric;sid bigint;res jsonb;v_no integer:=0;n text;v_ref text:=nullif(trim(coalesce(p_invoice_ref,'')),'');v_date date:=p_invoice_date;
begin
 if auth.uid() is null or not public.dtf_is_staff_admin() then raise exception 'غير مسموح' using errcode='42501';end if;
 if p_request is null or p_supplier is null or p_service is null or p_service not in ('dtf','uvdtf','sublimation8ib') or p_lines is null or jsonb_typeof(p_lines)<>'array' or v_date is null or v_date>(now() at time zone 'Africa/Algiers')::date or p_method is null or p_method not in ('cash','credit','cheque','transfer','partial') then raise exception 'تحقق من الفاتورة';end if;
 if jsonb_array_length(p_lines) not between 1 and 20 or length(coalesce(v_ref,''))>100 or length(coalesce(p_reference,''))>100 or length(coalesce(p_note,''))>300 then raise exception 'تحقق من بيانات الفاتورة';end if;
 for line in select * from jsonb_to_recordset(p_lines) as x(material text,qty numeric,pack numeric,price numeric) loop
  if line.material is null or coalesce(nexus_materials_private.roll_service(line.material),nexus_materials_private.reserve_service(line.material),'')<>p_service or line.qty is null or line.qty<>trunc(line.qty) or line.qty not between 1 and 200 or line.pack is null or line.pack not between 0.001 and 10000 or line.pack<>round(line.pack,case when nexus_materials_private.roll_service(line.material) is null then 3 else 2 end) or line.price is null or line.price not between 0.01 and 10000000 or line.price<>round(line.price,2) then raise exception 'تحقق من المادة والكمية والسعر';end if;
  v_total:=v_total+line.qty*line.price;
 end loop;
 v_paid:=case when p_method in ('credit','cheque') then 0 when p_method='partial' then round(p_paid,2) else v_total end;
 if v_paid is null or v_paid<0 or v_paid>v_total or (p_method='partial' and (v_paid<=0 or v_paid>=v_total)) then raise exception 'المبلغ المدفوع غير صحيح';end if;
 if v_paid>0 and (public.dtf_my_role()<>'admin' or p_account is null) then raise exception 'الدفع من الخزينة خاص بالمدير؛ اختر المصدر';end if;
 if (v_paid=0 and p_account is not null) or (p_method='cheque' and (nullif(trim(p_reference),'') is null or p_due is null)) or (p_method='transfer' and nullif(trim(p_reference),'') is null) then raise exception 'تحقق من مرجع الدفع والمصدر';end if;
 payload:=jsonb_build_object('supplier',p_supplier,'service',p_service,'lines',p_lines,'invoice_ref',v_ref,'invoice_date',v_date,'method',p_method,'paid',v_paid,'account',p_account,'reference',p_reference,'due',p_due,'note',p_note);
 perform nexus_treasury_private.lock_ledger();
 select * into old from nexus_materials_private.invoices where request_id=p_request;
 if found then if old.actor<>auth.uid() or old.payload<>payload then raise exception 'رقم العملية مستخدم';end if;return old.result;end if;
 perform public.dtf_require_shift();
 select * into s from public.dtf_suppliers where id=p_supplier and active for update;
 if not found then raise exception 'المورد غير موجود';end if;
 if exists(select 1 from jsonb_to_recordset(p_lines) as x(material text) where not exists(select 1 from nexus_materials_private.supplier_catalog c where c.supplier_id=p_supplier and c.material=x.material)) then raise exception 'المورد لا يبيع إحدى المواد';end if;
 if v_ref is not null and exists(select 1 from nexus_materials_private.invoices where supplier_id=p_supplier and invoice_ref=v_ref) then raise exception 'رقم فاتورة المورد مسجل مسبقاً';end if;
 if v_paid>0 then perform nexus_treasury_private.require_ready();end if;
 n:=concat_ws(' · ',v_ref,v_date::text,p_service,p_method,nullif(trim(p_reference),''),p_due::text,nullif(trim(p_note),''));
 insert into public.dtf_supplier_purchases(supplier_id,kind,label,qty,total,paid_now,note,created_by)
 values(p_supplier,'other','فاتورة متعددة المواد '||coalesce(v_ref,''),jsonb_array_length(p_lines),v_total,v_paid,n,auth.uid()) returning id into sid;
 res:=jsonb_build_object('purchase_id',sid,'invoice_no','FA-'||sid,'total',v_total,'paid',v_paid,'remaining',v_total-v_paid,'debt',public.dtf_supplier_debt(p_supplier),'lines',p_lines,'invoice_date',v_date);
 insert into nexus_materials_private.invoices(request_id,actor,purchase_id,supplier_id,service_id,invoice_ref,invoice_date,method,account,payment_ref,due,payload,result)
 values(p_request,auth.uid(),sid,p_supplier,p_service,v_ref,v_date,p_method,p_account,p_reference,p_due,payload,res);
 for line in select * from jsonb_to_recordset(p_lines) as x(material text,qty numeric,pack numeric,price numeric) loop
  v_no:=v_no+1;
  insert into nexus_materials_private.invoice_lines values(p_request,v_no,line.material,line.qty::int,line.pack,line.price);
  if nexus_materials_private.roll_service(line.material) is not null then
   insert into public.dtf_rolls(length_m,remaining_m,unit_price,supplier,note,created_by,material_code)
   select line.pack,line.pack,line.price,s.name,n,auth.uid(),line.material from generate_series(1,line.qty::int);
  else
   update nexus_materials_private.reserve set quantity=quantity+line.qty*line.pack,value_dzd=value_dzd+line.qty*line.price,updated_at=now() where material=line.material;
   if not found then raise exception 'المخزون غير موجود';end if;
  end if;
 end loop;
 if v_paid>0 then perform public.dtf_treasury_resolve('supplier_purchase',sid,'cash',p_account,p_request);end if;
 return res;
end$$;
create function public.dtf_material_invoice_list(p_supplier uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.dtf_is_staff_admin() then raise exception 'غير مسموح' using errcode='42501';end if;
 return coalesce((select jsonb_agg(to_jsonb(x) order by created_at desc) from (select i.purchase_id,i.invoice_ref,i.invoice_date,i.method,i.account,i.payment_ref,i.due,i.service_id,i.result,i.created_at from nexus_materials_private.invoices i where i.supplier_id=p_supplier order by i.created_at desc limit 100)x),'[]'::jsonb);
end$$;
revoke all on function public.dtf_material_invoice_save(uuid,uuid,text,jsonb,text,date,text,numeric,text,text,date,text),public.dtf_material_invoice_list(uuid) from public,anon,authenticated;
grant execute on function public.dtf_material_invoice_save(uuid,uuid,text,jsonb,text,date,text,numeric,text,text,date,text),public.dtf_material_invoice_list(uuid) to authenticated;
notify pgrst,'reload schema';
