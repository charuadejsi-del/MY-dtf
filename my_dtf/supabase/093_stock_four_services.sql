-- Extend the existing material catalogue without moving or relabelling any historical stock.
alter table public.dtf_rolls drop constraint dtf_rolls_material_code_check,add constraint dtf_rolls_material_code_check check(material_code in ('dtf-film','uv-a','sub-paper','tpu-film'));
alter table nexus_materials_private.supplier_catalog drop constraint supplier_catalog_material_check,add constraint supplier_catalog_material_check check(material in ('dtf-film','dtf-ink','dtf-powder','uv-a','uv-b','uv-ink','uv-varnish','sub-paper','sub-ink','tpu-film','tpu-b','tpu-ink','tpu-varnish'));
alter table nexus_materials_private.reserve drop constraint reserve_material_check,add constraint reserve_material_check check(material in ('dtf-ink','dtf-powder','uv-b','uv-ink','uv-varnish','sub-ink','tpu-b','tpu-ink','tpu-varnish'));
insert into nexus_materials_private.reserve(material) values('tpu-b'),('tpu-ink'),('tpu-varnish') on conflict do nothing;
create or replace function public.dtf_material_supplier_save(p_supplier uuid,p_items text[]) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.dtf_is_staff_admin() then raise exception 'غير مسموح' using errcode='42501';end if;
 perform 1 from public.dtf_suppliers where id=p_supplier for update;
 if not found then raise exception 'المورد غير موجود';end if;
 if p_items is null or cardinality(p_items)>13 or exists(select 1 from unnest(p_items)x where x is null or x not in ('dtf-film','dtf-ink','dtf-powder','uv-a','uv-b','uv-ink','uv-varnish','sub-paper','sub-ink','tpu-film','tpu-b','tpu-ink','tpu-varnish')) then raise exception 'مواد غير صالحة';end if;
 delete from nexus_materials_private.supplier_catalog where supplier_id=p_supplier;
 insert into nexus_materials_private.supplier_catalog(supplier_id,material) select p_supplier,x from unnest(p_items)x group by x;
end$$;
create or replace function nexus_materials_private.roll_service(p_material text) returns text
language sql immutable set search_path='' as $$
 select case p_material when 'dtf-film' then 'dtf' when 'uv-a' then 'uvdtf' when 'sub-paper' then 'sublimation8ib' when 'tpu-film' then 'uvtpu' end
$$;
create or replace function nexus_materials_private.reserve_service(p_material text) returns text
language sql immutable set search_path='' as $$
 select case p_material when 'dtf-ink' then 'dtf' when 'dtf-powder' then 'dtf' when 'uv-b' then 'uvdtf' when 'uv-ink' then 'uvdtf' when 'uv-varnish' then 'uvdtf' when 'sub-ink' then 'sublimation8ib' when 'tpu-b' then 'uvtpu' when 'tpu-ink' then 'uvtpu' when 'tpu-varnish' then 'uvtpu' end
$$;
create or replace function public.dtf_material_roll_purchase(p_request uuid,p_supplier uuid,p_material text,p_count integer,p_length numeric,p_price numeric,p_method text,p_paid numeric,p_account text,p_reference text,p_due date,p_note text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.dtf_suppliers; old nexus_materials_private.roll_purchases; payload jsonb; v_total numeric;v_paid numeric;sid bigint;res jsonb; n text;
begin
 if auth.uid() is null or not public.dtf_is_staff_admin() then raise exception 'غير مسموح' using errcode='42501';end if;
 perform public.dtf_require_shift();
 if p_request is null or p_supplier is null or p_material is null or p_material not in ('dtf-film','uv-a','sub-paper','tpu-film') or p_count is null or p_count not between 1 and 200 or p_length is null or p_length not between 0.01 and 10000 or p_price is null or p_price not between 0.01 and 10000000 or p_method is null or p_method not in ('cash','credit','cheque','transfer','partial') then raise exception 'تحقق من بيانات الشراء';end if;
 if p_length<>round(p_length,2) or p_price<>round(p_price,2) then raise exception 'استعمل منزلتين عشريتين';end if;
 v_total:=round(p_count*p_price,2);v_paid:=case when p_method in ('credit','cheque') then 0 when p_method='partial' then round(p_paid,2) else v_total end;
 if v_paid is null or v_paid<0 or v_paid>v_total or (p_method='partial' and (v_paid<=0 or v_paid>=v_total)) then raise exception 'مبلغ الدفع غير صحيح';end if;
 if v_paid>0 and (public.dtf_my_role()<>'admin' or p_account is null) then raise exception 'الدفع من الخزينة خاص بالمدير؛ اختر مصدر الأموال';end if;
 if (v_paid=0 and p_account is not null) or (p_method='cheque' and (nullif(trim(p_reference),'') is null or p_due is null)) or (p_method='transfer' and nullif(trim(p_reference),'') is null) then raise exception 'تحقق من مرجع الدفع والمصدر';end if;
 if length(coalesce(p_note,''))>300 or length(coalesce(p_reference,''))>100 then raise exception 'الملاحظة أو المرجع طويل';end if;
 payload:=jsonb_build_object('supplier',p_supplier,'material',p_material,'count',p_count,'length',p_length,'price',p_price,'method',p_method,'paid',v_paid,'account',p_account,'reference',p_reference,'due',p_due,'note',p_note);
 perform nexus_treasury_private.lock_ledger();
 select * into old from nexus_materials_private.roll_purchases where request_id=p_request;
 if found then if old.actor<>auth.uid() or old.payload<>payload then raise exception 'رقم العملية مستخدم';end if;return old.result;end if;
 select * into s from public.dtf_suppliers where id=p_supplier and active for update;
 if not found or not exists(select 1 from nexus_materials_private.supplier_catalog where supplier_id=p_supplier and material=p_material) then raise exception 'المورد لا يبيع هذه المادة';end if;
 if v_paid>0 then perform nexus_treasury_private.require_ready();end if;
 n:=concat_ws(' · ',nullif(trim(p_note),''),p_material,p_method,nullif(trim(p_reference),''),p_due::text);
 insert into public.dtf_supplier_purchases(supplier_id,kind,label,qty,length_m,total,paid_now,note,created_by)
 values(p_supplier,'film',p_material,p_count,p_length,v_total,v_paid,n,auth.uid()) returning id into sid;
 insert into public.dtf_rolls(length_m,remaining_m,unit_price,supplier,note,created_by,material_code)
 select p_length,p_length,p_price,s.name,n,auth.uid(),p_material from generate_series(1,p_count);
 -- A versement funded from a physical cash box is a cash withdrawal in the
 -- existing treasury; the actual payment mode and transfer reference are retained.
 if v_paid>0 then perform public.dtf_treasury_resolve('supplier_purchase',sid,'cash',p_account,p_request);end if;
 res:=jsonb_build_object('purchase_id',sid,'total',v_total,'paid',v_paid,'debt',public.dtf_supplier_debt(p_supplier),'quantity_m',p_count*p_length,'method',p_method);
 insert into nexus_materials_private.roll_purchases(request_id,actor,payload,purchase_id,material,method,account,reference,due,result)
 values(p_request,auth.uid(),payload,sid,p_material,p_method,p_account,p_reference,p_due,res);
 return res;
end$$;
create or replace function public.dtf_material_invoice_save_v2(p_request uuid,p_supplier uuid,p_service text,p_lines jsonb,p_invoice_ref text,p_invoice_date date,p_method text,p_paid numeric,p_account text,p_reference text,p_due date,p_note text,p_discount numeric,p_fees numeric)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.dtf_suppliers;old nexus_materials_private.invoices;payload jsonb;line record;v_total numeric:=0;subtotal numeric:=0;allocated numeric:=0;line_cost numeric;line_base numeric;unit_cost numeric;remaining_units integer;discount numeric:=p_discount;fees numeric:=p_fees;v_paid numeric;sid bigint;res jsonb;v_no integer:=0;n text;v_ref text:=nullif(trim(coalesce(p_invoice_ref,'')),'');v_date date:=p_invoice_date;
begin
 if auth.uid() is null or not public.dtf_is_staff_admin() then raise exception 'غير مسموح' using errcode='42501';end if;
 if p_request is null or p_supplier is null or p_service is null or p_service not in ('dtf','uvdtf','sublimation8ib','uvtpu') or p_lines is null or jsonb_typeof(p_lines)<>'array' or v_date is null or v_date>(now() at time zone 'Africa/Algiers')::date or p_method is null or p_method not in ('cash','credit','cheque','transfer','partial') then raise exception 'تحقق من الفاتورة';end if;
 if jsonb_array_length(p_lines) not between 1 and 20 or length(coalesce(v_ref,''))>100 or length(coalesce(p_reference,''))>100 or length(coalesce(p_note,''))>300 then raise exception 'تحقق من بيانات الفاتورة';end if;
 for line in select * from jsonb_to_recordset(p_lines) as x(material text,qty numeric,pack numeric,price numeric) loop
  if line.material is null or coalesce(nexus_materials_private.roll_service(line.material),nexus_materials_private.reserve_service(line.material),'')<>p_service or line.qty is null or line.qty<>trunc(line.qty) or line.qty not between 1 and 200 or line.pack is null or line.pack not between 0.001 and 10000 or line.pack<>round(line.pack,case when nexus_materials_private.roll_service(line.material) is null then 3 else 2 end) or line.price is null or line.price not between 0.01 and 10000000 or line.price<>round(line.price,2) then raise exception 'تحقق من المادة والكمية والسعر';end if;
  v_total:=v_total+line.qty*line.price;
 end loop;
 subtotal:=v_total;
 if discount is null or fees is null or discount<0 or discount>subtotal or fees<0 or fees>1000000000 or discount<>round(discount,2) or fees<>round(fees,2) then raise exception 'تحقق من الخصم والمصاريف';end if;
 v_total:=subtotal-discount+fees;
 if v_total<=0 then raise exception 'الإجمالي يجب أن يكون موجباً';end if;
 v_paid:=case when p_method in ('credit','cheque') then 0 when p_method='partial' then round(p_paid,2) else v_total end;
 if v_paid is null or v_paid<0 or v_paid>v_total or (p_method='partial' and (v_paid<=0 or v_paid>=v_total)) then raise exception 'المبلغ المدفوع غير صحيح';end if;
 if v_paid>0 and (public.dtf_my_role()<>'admin' or p_account is null) then raise exception 'الدفع من الخزينة خاص بالمدير؛ اختر المصدر';end if;
 if (v_paid=0 and p_account is not null) or (p_method='cheque' and (nullif(trim(p_reference),'') is null or p_due is null)) or (p_method='transfer' and nullif(trim(p_reference),'') is null) then raise exception 'تحقق من مرجع الدفع والمصدر';end if;
 payload:=jsonb_build_object('supplier',p_supplier,'service',p_service,'lines',p_lines,'invoice_ref',v_ref,'invoice_date',v_date,'method',p_method,'paid',v_paid,'account',p_account,'reference',p_reference,'due',p_due,'note',p_note,'discount',discount,'fees',fees);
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
 res:=jsonb_build_object('purchase_id',sid,'invoice_no','FA-'||sid,'total',v_total,'paid',v_paid,'remaining',v_total-v_paid,'debt',public.dtf_supplier_debt(p_supplier),'lines',p_lines,'invoice_date',v_date,'subtotal',subtotal,'discount',discount,'fees',fees);
 insert into nexus_materials_private.invoices(request_id,actor,purchase_id,supplier_id,service_id,invoice_ref,invoice_date,method,account,payment_ref,due,payload,result)
 values(p_request,auth.uid(),sid,p_supplier,p_service,v_ref,v_date,p_method,p_account,p_reference,p_due,payload,res);
 for line in select * from jsonb_to_recordset(p_lines) as x(material text,qty numeric,pack numeric,price numeric) loop
  v_no:=v_no+1;
  line_base:=line.qty*line.price;
  line_cost:=case when v_no=jsonb_array_length(p_lines) then v_total-allocated else least(v_total-allocated,trunc(v_total*line_base/subtotal,2)) end;
  allocated:=allocated+line_cost;
  insert into nexus_materials_private.invoice_lines(request_id,line_no,material,pack_count,pack_size,unit_price,landed_cost) values(p_request,v_no,line.material,line.qty::int,line.pack,line.price,line_cost);
  if nexus_materials_private.roll_service(line.material) is not null then
   insert into public.dtf_rolls(length_m,remaining_m,unit_price,supplier,note,created_by,material_code)
   select line.pack,line.pack,case when i=line.qty then line_cost-trunc(line_cost/line.qty,2)*(line.qty-1) else trunc(line_cost/line.qty,2) end,s.name,n,auth.uid(),line.material from generate_series(1,line.qty::int)i;
  else
   update nexus_materials_private.reserve set quantity=quantity+line.qty*line.pack,value_dzd=value_dzd+line_cost,updated_at=now() where material=line.material;
   if not found then raise exception 'المخزون غير موجود';end if;
  end if;
 end loop;
 if v_paid>0 then perform public.dtf_treasury_resolve('supplier_purchase',sid,'cash',p_account,p_request);end if;
 return res;
end$$;
create or replace function public.dtf_material_invoice_save(p_request uuid,p_supplier uuid,p_service text,p_lines jsonb,p_invoice_ref text,p_invoice_date date,p_method text,p_paid numeric,p_account text,p_reference text,p_due date,p_note text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.dtf_suppliers;old nexus_materials_private.invoices;payload jsonb;line record;v_total numeric:=0;v_paid numeric;sid bigint;res jsonb;v_no integer:=0;n text;v_ref text:=nullif(trim(coalesce(p_invoice_ref,'')),'');v_date date:=p_invoice_date;
begin
 if auth.uid() is null or not public.dtf_is_staff_admin() then raise exception 'غير مسموح' using errcode='42501';end if;
 if p_request is null or p_supplier is null or p_service is null or p_service not in ('dtf','uvdtf','sublimation8ib','uvtpu') or p_lines is null or jsonb_typeof(p_lines)<>'array' or v_date is null or v_date>(now() at time zone 'Africa/Algiers')::date or p_method is null or p_method not in ('cash','credit','cheque','transfer','partial') then raise exception 'تحقق من الفاتورة';end if;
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
create function public.dtf_stock_service_purchases(p_service text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.dtf_is_staff_admin() then raise exception 'غير مسموح' using errcode='42501';end if;
 if p_service is null or p_service not in ('dtf','uvdtf','uvtpu','sublimation8ib') then raise exception 'خدمة غير صالحة';end if;
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
 select * from (
 select i.purchase_id,i.invoice_ref,i.invoice_date,i.method,i.result,s.name supplier_name,i.created_at
 from nexus_materials_private.invoices i join public.dtf_suppliers s on s.id=i.supplier_id where i.service_id=p_service
 union all
 select i.purchase_id,null::text,(i.created_at at time zone 'Africa/Algiers')::date,i.method,
 jsonb_build_object('total',p.total,'paid',p.paid_now,'remaining',p.total-p.paid_now,'lines',jsonb_build_array(jsonb_build_object('material',i.material,'qty',i.payload->'count','pack',i.payload->'length','price',i.payload->'price'))),
 s.name,i.created_at from nexus_materials_private.roll_purchases i join public.dtf_supplier_purchases p on p.id=i.purchase_id join public.dtf_suppliers s on s.id=p.supplier_id
 where coalesce(nexus_materials_private.roll_service(i.material),nexus_materials_private.reserve_service(i.material))=p_service
 )j order by created_at desc limit 100)x),'[]'::jsonb);
end$$;
revoke all on function public.dtf_stock_service_purchases(text) from public,anon,authenticated;
grant execute on function public.dtf_stock_service_purchases(text) to authenticated;
notify pgrst,'reload schema';