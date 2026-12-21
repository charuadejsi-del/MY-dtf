-- Catalogue rapide et articles client hors catalogue
alter table public.dtf_order_items alter column variant_id drop not null;
alter table public.dtf_order_items add constraint dtf_item_workshop_variant check(origin='customer' or variant_id is not null);
alter table public.dtf_order_items add column press_required boolean not null default true;
alter table public.dtf_orders drop constraint dtf_manual_products_check;
alter table public.dtf_orders add constraint dtf_manual_products_check check(order_type<>'products' or (order_source='counter' and promised_at is not null));
create table public.dtf_catalog_batches(request_id uuid primary key,actor_id uuid not null references public.dtf_profiles(id),product_id uuid references public.dtf_products(id),created_at timestamptz not null default now());
alter table public.dtf_catalog_batches enable row level security;
revoke all on public.dtf_catalog_batches from anon,authenticated;
create function public.dtf_product_batch_create(p_request uuid,p_product uuid,p_service text,p_name text,p_variants jsonb)
returns uuid language plpgsql security definer set search_path=public as $$
declare pid uuid; prev dtf_catalog_batches; item jsonb; vid uuid; lbl text; col text; qty integer; buy numeric; sale numeric; low integer;
begin
 if auth.uid() is null or dtf_my_role() is distinct from 'admin' then raise exception 'خاص بالمدير';end if;
 if p_request is null or p_variants is null or jsonb_typeof(p_variants)<>'array' or jsonb_array_length(p_variants) not between 1 and 100 then raise exception 'حدد الألوان والمقاسات';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request::text,0));
 select * into prev from dtf_catalog_batches where request_id=p_request;
 if found then if prev.actor_id<>auth.uid() then raise exception 'غير مسموح';end if;return prev.product_id;end if;
 if p_product is null then
   if length(trim(coalesce(p_name,''))) not between 1 and 120 or not exists(select 1 from dtf_services where id=p_service and active) then raise exception 'منتج أو خدمة غير صالحة';end if;
   perform pg_advisory_xact_lock(hashtextextended('catalog:'||p_service||':'||lower(trim(p_name)),0));
   if exists(select 1 from dtf_products where service_id=p_service and lower(trim(name))=lower(trim(p_name))) then raise exception 'المنتج موجود، افتحه لإضافة الأنواع';end if;
   insert into dtf_products(service_id,name) values(p_service,trim(p_name)) returning id into pid;
 else
   select id into pid from dtf_products where id=p_product and service_id=p_service for update;
   if pid is null then raise exception 'منتج غير موجود';end if;
 end if;
 for item in select value from jsonb_array_elements(p_variants) loop
   lbl:=trim(coalesce(item->>'label',''));col:=nullif(trim(coalesce(item->>'color','')),'');
   qty:=(item->>'stock')::integer;buy:=(item->>'purchase_price')::numeric;sale:=(item->>'sale_price')::numeric;low:=(item->>'low_stock')::integer;
   if length(lbl) not between 1 and 120 or length(coalesce(col,''))>100 or qty is null or qty not between 0 and 1000000 or buy is null or sale is null or buy<0 or sale<0 or buy<>round(buy,2) or sale<>round(sale,2) or low is null or low not between 0 and 1000000 then raise exception 'بيانات نوع غير صحيحة';end if;
   if exists(select 1 from dtf_product_variants where product_id=pid and lower(trim(label))=lower(lbl) and lower(coalesce(trim(color),''))=lower(coalesce(col,''))) then raise exception 'النوع موجود: % %',lbl,col;end if;
   insert into dtf_product_variants(product_id,label,color,purchase_price,sale_price,low_stock,stock) values(pid,lbl,col,buy,sale,low,qty) returning id into vid;
   if qty>0 then insert into dtf_stock_moves(variant_id,kind,qty,unit_cost,actor_id,note) values(vid,'purchase',qty,buy,auth.uid(),'إضافة أولية');end if;
 end loop;
 insert into dtf_catalog_batches(request_id,actor_id,product_id) values(p_request,auth.uid(),pid);
 return pid;
end $$;
revoke all on function public.dtf_product_batch_create(uuid,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.dtf_product_batch_create(uuid,uuid,text,text,jsonb) to authenticated;
create or replace function public.dtf_manual_commit(p_draft uuid,p_service text,p_length_cm numeric,p_override numeric,p_paid numeric,p_method text,p_items jsonb,p_promised timestamptz,p_needs_design boolean,p_note text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare d dtf_manual_drafts; c dtf_profiles; o dtf_orders; v dtf_product_variants; prod dtf_products; i jsonb; pr record; itemid uuid; n integer; a numeric; ip numeric; pp numeric; total numeric:=0; qty integer:=0; products boolean:=p_items is not null; price numeric; machine uuid; des uuid; prev integer;
begin
 perform dtf_manual_require_counter();
 select * into d from dtf_manual_drafts where id=p_draft and created_by=auth.uid() for update;
 if d.id is null then raise exception 'مسودة غير موجودة'; end if;
 if d.committed_at is not null then return dtf_counter_card(d.id); end if;
 if d.created_at<now()-interval '1 day' then raise exception 'انتهت صلاحية المسودة'; end if;
 select * into c from dtf_profiles where id=d.client_id and role='client' and active;
 if c.id is null then raise exception 'زبون غير صالح'; end if;
 if not exists(select 1 from dtf_services where id=p_service and active) then raise exception 'خدمة غير متوفرة'; end if;
 if not exists(select 1 from dtf_manual_files where draft_id=d.id) then raise exception 'ارفع الملفات أولاً'; end if;
 if p_paid is null or p_paid<0 or p_paid<>round(p_paid,2) or p_method not in ('cash','transfer','other') then raise exception 'دفع غير صحيح'; end if;
 if p_length_cm is null or p_length_cm<=0 or p_length_cm>10000000 then raise exception 'الطول غير صحيح'; end if;
 select * into pr from dtf_price(p_length_cm,c.id,p_service);
 select id into machine from dtf_machines where active and service_id=p_service and status::text not in ('down','maintenance') and assigned_operator_id is not null order by id limit 1;
 if machine is null then raise exception 'لا توجد آلة متاحة لهذه الخدمة'; end if;
 if products then
   if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 100 or p_promised is null or p_promised<=now() then raise exception 'حدد المنتجات وتاريخ الاستلام'; end if;
   -- verrouillage déterministe des variantes, même lorsque plusieurs comptoirs valident en parallèle
   perform 1 from dtf_product_variants where id in (select nullif(j->>'variant_id','')::uuid from jsonb_array_elements(p_items) j) order by id for update;
   for i in select value from jsonb_array_elements(p_items) loop
     select * into v from dtf_product_variants where id=nullif(i->>'variant_id','')::uuid and active;
     select * into prod from dtf_products where id=v.product_id and active and service_id=p_service;
     n:=(i->>'quantity')::integer; ip:=(i->>'print_price')::numeric; pp:=(i->>'press_price')::numeric;
     if (prod.id is null and not (coalesce(i->>'origin','')='customer' and nullif(i->>'variant_id','') is null and length(trim(coalesce(i->>'product_name',''))) between 1 and 120 and length(trim(coalesce(i->>'variant_name',''))) between 1 and 180)) or n is null or n not between 1 and 100000 or ip is null or pp is null or ip<0 or pp<0 or ip<>round(ip,2) or pp<>round(pp,2) or coalesce(i->>'origin','') not in ('workshop','customer') then raise exception 'سطر غير صالح'; end if;
     a:=case when i->>'origin'='workshop' then v.sale_price else 0 end;
     total:=total+n*(a+ip+pp); if coalesce((i->>'press_required')::boolean,true) then qty:=qty+n; elsif pp<>0 then raise exception 'سعر الضغط يجب أن يكون صفراً عند عدم الحاجة إليه'; end if;
   end loop;
   price:=total;
   if p_needs_design then select id into des from dtf_profiles where active and role='designer' order by id limit 1; if des is null then raise exception 'لا يوجد مصمم'; end if; end if;
 else
   price:=coalesce(p_override,pr.print_amount);
   if price<0 or price<>round(price,2) then raise exception 'السعر غير صحيح'; end if;
   if p_paid<price and not c.credit_allowed then raise exception 'الزبون غير مسموح له بالدين'; end if;
 end if;
 if p_paid>price then raise exception 'المبلغ أكبر من الإجمالي'; end if;
 insert into dtf_orders(id,client_id,status,estimated_length_cm,final_length_cm,price_per_meter,billed_meters,print_amount,delivery_mode,delivery_fee,client_note,order_kind,service_id,machine_id,designer_id,pickup_code,order_source,order_type,promised_at,deposit,needs_design,press_qty_total,price_locked,created_by,request_id,amount_paid)
 values(d.id,c.id,case when products and p_needs_design then 'in_design'::dtf_order_status else 'ready_to_print'::dtf_order_status end,p_length_cm,case when not(products and p_needs_design) then p_length_cm end,pr.price_per_meter,pr.billed_meters,price,'pickup',0,p_note,case when products and p_needs_design then 'design' else 'ready' end,p_service,machine,des,dtf_new_pickup_code(),'counter',case when products then 'products' else 'print' end,p_promised,p_paid,products and coalesce(p_needs_design,false),qty,true,auth.uid(),d.id,p_paid) returning * into o;
 if products then
   for i in select value from jsonb_array_elements(p_items) loop
     select * into v from dtf_product_variants where id=nullif(i->>'variant_id','')::uuid;
     select * into prod from dtf_products where id=v.product_id;
     n:=(i->>'quantity')::integer; ip:=(i->>'print_price')::numeric; pp:=(i->>'press_price')::numeric;
     a:=case when i->>'origin'='workshop' then v.sale_price else 0 end;
     insert into dtf_order_items(order_id,variant_id,product_name,variant_name,origin,quantity,article_price,print_price,press_price,purchase_price,customer_received,press_required)
     values(o.id,v.id,coalesce(prod.name,trim(i->>'product_name')),case when v.id is null then trim(i->>'variant_name') else concat_ws(' · ',v.label,nullif(v.color,'')) end,i->>'origin',n,a,ip,pp,case when i->>'origin'='workshop' then v.purchase_price else 0 end,case when i->>'origin'='customer' then n else 0 end,coalesce((i->>'press_required')::boolean,true)) returning id into itemid;
     if i->>'origin'='workshop' then
       update dtf_product_variants set stock=stock-n where id=v.id and stock>=n returning stock into prev;
       if not found then raise exception 'المخزون غير كافٍ: %',prod.name; end if;
       insert into dtf_stock_moves(variant_id,order_item_id,kind,qty,unit_cost,actor_id) values(v.id,itemid,'sale',-n,v.purchase_price,auth.uid());
       if v.stock>v.low_stock and prev<=v.low_stock then insert into dtf_notifications(user_id,order_id,title,body) select id,o.id,'المخزون منخفض',prod.name||' · '||v.label||' : '||prev from dtf_profiles where active and role::text in ('admin','manager'); end if;
     end if;
   end loop;
 end if;
 -- Dimensions techniques provisoires pour les fichiers prêts; le métrage réel reste celui de la commande.
 insert into dtf_order_images(order_id,storage_path,width_cm,height_cm,quantity,storage,file_name,file_size)
 select o.id,key,1,1,1,'r2',file_name,file_size from dtf_manual_files where draft_id=d.id;
 if p_paid>0 then insert into dtf_payments(order_id,amount,method,note,received_by) values(o.id,p_paid,p_method,'عربون / دفع أولي',auth.uid()); end if;
 update dtf_manual_drafts set committed_at=now() where id=d.id;
 return dtf_counter_card(o.id);
end $$;
create or replace function public.dtf_manual_order_guard() returns trigger language plpgsql set search_path=public as $$
begin
 if old.order_source<>'counter' then return new; end if;
 if old.price_locked then new.print_amount:=old.print_amount;new.price_per_meter:=old.price_per_meter;new.price_locked:=true; end if;
 if new.status='delivered' and old.status<>'delivered' then
   if old.status<>'ready_pickup' or new.amount_paid is distinct from old.amount_paid then raise exception 'استعمل تسليم الكونتوار بعد تسجيل الدفعات'; end if;
   if old.print_amount>old.amount_paid and not exists(select 1 from dtf_profiles where id=old.client_id and credit_allowed) then raise exception 'الزبون غير مسموح له بالدين'; end if;
 end if;
 if old.order_type='products' and new.status='ready_pickup' and (new.press_qty_done<new.press_qty_total or new.press_released_at is null) then
   if old.status='printing' then new.status:='printed'; else raise exception 'الضغط غير مكتمل'; end if;
 end if;
 if old.order_type='products' and new.status='delivered' and (old.status<>'ready_pickup' or new.press_qty_done<>new.press_qty_total) then raise exception 'الطلبية غير جاهزة'; end if;
 if new.status='cancelled' and old.status<>'cancelled' and not coalesce(current_setting('dtf.manual_cancel',true)='yes',false) then raise exception 'استعمل إلغاء الطلبية اليدوية'; end if;
 return new;
end $$;
create or replace function public.dtf_manual_confirm_print(p_order uuid) returns void language plpgsql security definer set search_path=public as $$
declare o dtf_orders;
begin if not coalesce(dtf_my_role()::text in ('admin','manager','printer'),false) then raise exception 'غير مسموح'; end if;perform dtf_require_shift();
 select * into o from dtf_orders where id=p_order for update;
 if o.id is null or o.order_type<>'products' or o.status<>'printed' or not (dtf_is_staff_admin() or coalesce(o.printer_id=auth.uid(),false)) then raise exception 'الطلبية غير متاحة'; end if;
 if o.press_released_at is null then update dtf_orders set press_released_at=now(),status=case when press_qty_total=0 then 'ready_pickup'::dtf_order_status else status end where id=o.id;insert into dtf_order_events(order_id,actor_id,from_status,to_status,note) values(o.id,auth.uid(),o.status,o.status,'تم التأكد من اكتمال كل ملفات الطباعة');end if;
end $$;
notify pgrst,'reload schema';
