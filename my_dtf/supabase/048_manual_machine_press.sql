-- 048 — commandes produits sans métrage au comptoir, file par service, réception presse.
-- Pas de changement des lecteurs ou des identifiants/liens PrintExp.
alter table public.dtf_orders add column if not exists press_received_at timestamptz;
alter table public.dtf_orders add column if not exists press_received_by uuid references public.dtf_profiles(id);
CREATE OR REPLACE FUNCTION public.dtf_manual_commit(p_draft uuid, p_service text, p_length_cm numeric, p_override numeric, p_paid numeric, p_method text, p_items jsonb, p_promised timestamp with time zone, p_needs_design boolean, p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
 if products then
   -- Les commandes produits sont facturées à la pièce ; zéro signifie métrage encore inconnu.
   p_length_cm:=0;
   select 0::numeric as price_per_meter,0::numeric as billed_meters,0::numeric as print_amount into pr;
 else
   if p_length_cm is null or p_length_cm<=0 or p_length_cm>10000000 then raise exception 'الطول غير صحيح'; end if;
   select * into pr from dtf_price(p_length_cm,c.id,p_service);
 end if;
 if not exists(select 1 from dtf_machines where active and service_id=p_service) then raise exception 'لا توجد آلة مفعّلة لهذه الخدمة'; end if;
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
 values(d.id,c.id,case when products and p_needs_design then 'in_design'::dtf_order_status else 'ready_to_print'::dtf_order_status end,p_length_cm,case when not products then p_length_cm end,pr.price_per_meter,pr.billed_meters,price,'pickup',0,p_note,case when products and p_needs_design then 'design' else 'ready' end,p_service,null,des,dtf_new_pickup_code(),'counter',case when products then 'products' else 'print' end,p_promised,p_paid,products and coalesce(p_needs_design,false),qty,true,auth.uid(),d.id,p_paid) returning * into o;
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
end $function$;

CREATE OR REPLACE FUNCTION public.dtf_start_printing(p_order uuid, p_machine uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare m numeric; mid uuid := p_machine; ms dtf_machine_status; o dtf_orders; svc text;
begin
  perform dtf_require_shift();
  if dtf_my_role() is null or dtf_my_role() not in ('admin', 'manager', 'printer') then raise exception 'خاص بالطابع'; end if;
  select * into o from dtf_orders where id=p_order;
  if o.id is null or o.status<>'ready_to_print' then raise exception 'هذه الطلبية أخذها طابع آخر أو لم تعد جاهزة للطباعة'; end if;
  if dtf_my_role()='printer' then
    if mid is null then select id into mid from dtf_machines where active and assigned_operator_id=auth.uid() and service_id=o.service_id; end if;
    perform dtf_industrial_require_machine(mid);
  end if;
  if mid is null then
    select id into mid from dtf_machines where active and service_id=o.service_id and (o.machine_id is null or id=o.machine_id) and status not in ('down', 'maintenance') order by code limit 1;
    if (select count(*) from dtf_machines where active and service_id=o.service_id and (o.machine_id is null or id=o.machine_id) and status not in ('down', 'maintenance')) > 1 then
      raise exception 'اختر الآلة التي ستطبع عليها';
    end if;
  end if;
  if mid is null then raise exception 'لا توجد آلة جاهزة. أضف آلة من صفحة «الآلات» أو غيّر حالتها.'; end if;
  perform dtf_industrial_require_machine(mid);
  select status,service_id into ms,svc from dtf_machines where id = mid and active;
  if ms is null then raise exception 'الآلة غير موجودة'; end if;
  if svc is distinct from o.service_id then raise exception 'هذه الآلة لا تطابق خدمة الطلبية'; end if;
  if o.machine_id is not null and o.machine_id<>mid then raise exception 'الطلبية مرتبطة بآلة أخرى'; end if;
  if o.order_type='products' and coalesce(o.billed_meters,0)<=0 and not dtf_printexp_counts(mid) then raise exception 'أدخل طول الطباعة الفعلي من محطة الطباعة قبل البدء'; end if;
  if ms in ('down', 'maintenance') then raise exception 'هذه الآلة في عطل أو صيانة'; end if;
  update dtf_orders
     set status = 'printing', machine_id = mid, print_started_at = now(),
         printer_id = case when dtf_my_role() = 'printer' then auth.uid() else printer_id end
   where id = p_order and status = 'ready_to_print'
     and (machine_id is null or machine_id=mid) and service_id=svc
     and (dtf_is_staff_admin() or (printer_id is null or printer_id = auth.uid()))
  returning billed_meters into m;
  if not found then raise exception 'هذه الطلبية أخذها طابع آخر أو لم تعد جاهزة للطباعة'; end if;
  update dtf_machines set status = 'running', status_note = null,
    status_since = case when status = 'running' then status_since else now() end
  where id = mid;
  if ms <> 'running' then
    insert into dtf_machine_events (machine_id, kind, from_status, to_status, actor_id) values (mid, 'status', ms, 'running', auth.uid());
  end if;
  if not dtf_printexp_counts(mid) then
    perform dtf_consume_film(m, 'print', p_order, null, mid);
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.dtf_auto_start(p_order uuid, p_machine uuid, p_printer text, p_job text, p_auto boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o dtf_orders; ms dtf_machine_status; op uuid; mname text; svc text;
begin
  select * into o from dtf_orders where id = p_order for update;
  if o.id is null or o.status <> 'ready_to_print' then return false; end if;
  select status, assigned_operator_id, name,service_id into ms, op, mname,svc from dtf_machines where id = p_machine and active;
  if ms is null or svc is distinct from o.service_id or (o.machine_id is not null and o.machine_id<>p_machine) then return false; end if;
  if o.order_type='products' and coalesce(o.billed_meters,0)<=0 and not dtf_printexp_counts(p_machine) then return false; end if;
  update dtf_orders set status = 'printing', machine_id = p_machine, print_started_at = now(),
         printer_id = coalesce(printer_id, op, case when dtf_my_role() = 'printer' then auth.uid() end)
   where id = p_order;
  insert into dtf_printexp_links (printer_key, job_name, order_id, linked_by, auto) values (p_printer, p_job, p_order, auth.uid(), p_auto)
  on conflict (printer_key, job_name) do update set order_id = excluded.order_id, linked_by = excluded.linked_by, auto = excluded.auto, created_at = now();
  insert into dtf_order_events (order_id, actor_id, from_status, to_status, note)
  values (p_order, auth.uid(), 'ready_to_print', 'printing', 'بدأت الطباعة ' || case when p_auto then 'تلقائياً ' else '' end || 'من PrintExp — ' || coalesce(mname, '') || ' · ' || left(p_job, 120));
  if ms <> 'running' then
    update dtf_machines set status = 'running', status_note = null, status_since = now() where id = p_machine;
    insert into dtf_machine_events (machine_id, kind, from_status, to_status, actor_id) values (p_machine, 'status', ms, 'running', auth.uid());
  end if;
  if not dtf_printexp_counts(p_machine) and coalesce(o.billed_meters, 0) > 0 then
    perform dtf_consume_film(o.billed_meters, 'print', p_order, null, p_machine);
  end if;
  return true;
end $function$;

CREATE OR REPLACE FUNCTION public.dtf_can_see_order(p_order uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from dtf_orders o
    where o.id = p_order and (
      o.client_id = auth.uid()
      or dtf_is_staff_admin()
      or (dtf_my_role() = 'designer' and (o.designer_id = auth.uid() or (o.status = 'new' and o.designer_id is null and (o.order_kind = 'design' or o.return_reason is not null))))
      or (dtf_my_role() = 'printer' and ((o.status = 'ready_to_print' and (o.printer_id is null or o.printer_id=auth.uid()) and exists(select 1 from dtf_machines m where m.active and m.assigned_operator_id=auth.uid() and m.service_id=o.service_id and (o.machine_id is null or o.machine_id=m.id))) or (o.printer_id=auth.uid() and (o.status<>'printing' or dtf_industrial_machine_access(o.machine_id)))))
    )
  )
$function$;

CREATE OR REPLACE FUNCTION public.dtf_work_orders()
 RETURNS TABLE(id uuid, code bigint, status dtf_order_status, billed_meters numeric, estimated_length_cm numeric, final_length_cm numeric, client_note text, delivery_mode dtf_delivery_mode, designer_id uuid, printer_id uuid, machine_id uuid, print_started_at timestamp with time zone, created_at timestamp with time zone, updated_at timestamp with time zone, client_name text, order_kind text, return_reason text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare r dtf_role := dtf_my_role();
begin
  if r is null or r = 'client' then raise exception 'Réservé au personnel'; end if;
  return query
  select o.id, o.code, o.status, o.billed_meters, o.estimated_length_cm, o.final_length_cm, o.client_note,
         o.delivery_mode, o.designer_id, o.printer_id, o.machine_id, o.print_started_at, o.created_at, o.updated_at,
         split_part(p.full_name, ' ', 1), o.order_kind, o.return_reason
  from dtf_orders o join dtf_profiles p on p.id = o.client_id
  where (r = 'designer' and ((o.designer_id = auth.uid() and (o.status in ('in_design', 'ready_to_print', 'printing') or o.updated_at > now() - interval '1 day'))
                             or (o.status = 'new' and o.designer_id is null and (o.order_kind = 'design' or o.return_reason is not null))))
     or (r = 'printer' and ((o.status = 'ready_to_print' and (o.printer_id is null or o.printer_id=auth.uid()) and exists(select 1 from dtf_machines m where m.active and m.assigned_operator_id=auth.uid() and m.service_id=o.service_id and (o.machine_id is null or o.machine_id=m.id)))
                            or (o.printer_id = auth.uid() and (o.status <> 'printing' and o.updated_at > now() - interval '1 day' or (o.status='printing' and dtf_industrial_machine_access(o.machine_id))))))
     or (r in ('admin', 'manager') and o.status in ('new', 'in_design', 'ready_to_print', 'printing'))
  order by o.industrial_priority desc, o.updated_at;
end $function$;

CREATE OR REPLACE FUNCTION public.dtf_job_order(p_printer text, p_job text)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select o.id from dtf_orders o join dtf_machines m on m.printexp_id=p_printer and m.active and m.service_id=o.service_id
  where o.id=coalesce((select order_id from dtf_printexp_links where printer_key=p_printer and job_name=p_job),(select id from dtf_orders where code=dtf_job_order_code(p_job)))
  and (o.machine_id is null or o.machine_id=m.id)
$function$;

CREATE OR REPLACE FUNCTION public.dtf_run_order_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare oid uuid; o dtf_orders; p record; mname text; cm numeric;
begin
  if new.outcome not in ('completed', 'cancelled', 'failed') or new.machine_id is null then return null; end if;
  oid := dtf_job_order(new.printer_key, new.job_name);
  if oid is null then return null; end if;
  select * into o from dtf_orders where id = oid for update;
  if not exists(select 1 from dtf_machines where id=new.machine_id and service_id=o.service_id) or (o.machine_id is not null and o.machine_id<>new.machine_id) then return null; end if;
  select name into mname from dtf_machines where id = new.machine_id;
  if new.outcome = 'completed' then
    if o.status = 'ready_to_print' then if not dtf_auto_start(oid, new.machine_id, new.printer_key, new.job_name, true) then return null; end if; select * into o from dtf_orders where id = oid; end if;
    if o.machine_id is distinct from new.machine_id then return null; end if;
    update dtf_print_runs set order_id=oid where id=new.id and order_id is null;
    if coalesce(new.reported_m, 0) <= 0 then return null; end if;
    if o.status = 'printing' then
      cm := round(new.reported_m * 100, 1);
    elsif o.status in ('printed', 'ready_pickup') and o.print_finished_at is not null then
      cm := round(coalesce(o.final_length_cm, 0) + new.reported_m * 100, 1);
    else
      return null;
    end if;
    select * into p from dtf_price(cm, o.client_id, o.service_id);
    update dtf_orders set final_length_cm = cm, billed_meters = p.billed_meters, print_amount = p.print_amount, price_per_meter = p.price_per_meter,
           status = case when status = 'printing' then (case when delivery_mode = 'pickup' then 'ready_pickup' else 'printed' end)::dtf_order_status else status end,
           print_finished_at = coalesce(case when status = 'printing' then now() end, print_finished_at)
     where id = oid;
    insert into dtf_order_events (order_id, actor_id, from_status, to_status, note)
    values (oid, auth.uid(), o.status, (select status from dtf_orders where id = oid),
            'انتهت الطباعة في PrintExp — ' || coalesce(mname, '') || ' · ' || round(new.reported_m, 2) || ' م' ||
            case when o.status <> 'printing' then ' (ملف إضافي)' else '' end);
    if not exists (select 1 from dtf_orders where machine_id = new.machine_id and status = 'printing') then
      update dtf_machines set status = 'idle', status_since = now() where id = new.machine_id and status = 'running';
    end if;
  else
    if o.status <> 'printing' or o.machine_id is distinct from new.machine_id then return null; end if;
    update dtf_print_runs set order_id=oid where id=new.id and order_id is null;
    update dtf_orders set status = 'ready_to_print', print_started_at = null where id = oid;
    insert into dtf_order_events (order_id, actor_id, from_status, to_status, note)
    values (oid, auth.uid(), 'printing', 'ready_to_print',
            case new.outcome when 'cancelled' then 'أُلغيت الطبعة في PrintExp' else 'فشلت الطبعة في PrintExp' end ||
            ' — هدر ' || round(coalesce(new.reported_m, 0), 2) || ' م · ' || coalesce(mname, ''));
    update dtf_printexp_links set order_id = order_id where false;
    if not exists (select 1 from dtf_orders where machine_id = new.machine_id and status = 'printing') then
      update dtf_machines set status = 'idle', status_since = now() where id = new.machine_id and status = 'running';
    end if;
  end if;
  return null;
exception when others then raise warning 'PrintExp order update failed: %', sqlerrm; return null;
end $function$;

CREATE OR REPLACE FUNCTION public.dtf_printexp_link(p_printer text, p_job text, p_order uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare mid uuid; st dtf_order_status; o dtf_orders;
begin
  if coalesce(dtf_my_role() in ('admin','manager','printer'), false) is false then raise exception 'غير مسموح'; end if;
  perform dtf_require_shift();
  select id into mid from dtf_machines where printexp_id = p_printer and active;
  if mid is null then raise exception 'هذه الطابعة غير مربوطة بآلة'; end if;
  if dtf_my_role() = 'printer' then perform dtf_industrial_require_machine(mid); end if;
  select * into o from dtf_orders where id=p_order for update;
  st:=o.status;
  if not exists(select 1 from dtf_machines where id=mid and service_id=o.service_id) then raise exception 'هذه الآلة لا تطابق خدمة الطلبية'; end if;
  if o.machine_id is not null and o.machine_id<>mid then raise exception 'الطلبية مرتبطة بآلة أخرى'; end if;
  if st is null then raise exception 'طلبية غير موجودة'; end if;
  if st not in ('ready_to_print', 'printing') then raise exception 'الطلبية ليست في انتظار الطباعة'; end if;
  insert into dtf_printexp_links (printer_key, job_name, order_id, linked_by, auto) values (p_printer, p_job, p_order, auth.uid(), false)
  on conflict (printer_key, job_name) do update set order_id = excluded.order_id, linked_by = excluded.linked_by, auto = false, created_at = now();
  if st = 'ready_to_print' then if not dtf_auto_start(p_order, mid, p_printer, p_job, false) then raise exception 'تعذر بدء الطباعة على هذه الآلة'; end if; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.dtf_industrial_queue(p_order uuid, p_machine uuid, p_priority integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not public.dtf_is_staff_admin() then raise exception 'غير مصرح'; end if;
 perform public.dtf_require_shift();
 if p_priority is null or p_priority not between 0 and 2 then raise exception 'أولوية غير صالحة'; end if;
 if p_machine is not null and not exists(select 1 from public.dtf_machines m join public.dtf_orders o on o.id=p_order and o.service_id=m.service_id where m.id=p_machine and m.active) then raise exception 'هذه الآلة لا تطابق خدمة الطلبية'; end if;
 if exists(select 1 from public.dtf_orders where id=p_order and order_source='counter' and (machine_id is distinct from p_machine)) then raise exception 'الطلبية اليدوية تُربط بالآلة عند بدء الطباعة فقط'; end if;
 update public.dtf_orders set machine_id=p_machine,printer_id=null,industrial_priority=p_priority where id=p_order and status='ready_to_print';
 if not found then raise exception 'الطلبية ليست جاهزة للطباعة'; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.dtf_press_queue()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin if not coalesce(dtf_my_role()::text in ('presser','admin','manager'),false) then raise exception 'غير مسموح'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'code',o.code,'service_id',o.service_id,'promised_at',o.promised_at,'press_qty_done',o.press_qty_done,'press_qty_total',o.press_qty_total,'status',o.status,'print_ready',o.press_released_at is not null,'received',o.press_received_at is not null,'items',(select jsonb_agg(jsonb_build_object('product_name',i.product_name,'variant_name',i.variant_name,'quantity',i.quantity,'origin',i.origin)) from dtf_order_items i where i.order_id=o.id and i.press_required)) order by o.promised_at) from dtf_orders o where o.order_type='products' and o.status in ('new','in_design','ready_to_print','printing','printed') and o.press_qty_done<o.press_qty_total),'[]');
end $function$;

CREATE OR REPLACE FUNCTION public.dtf_press_done(p_order uuid, p_qty integer, p_request uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o dtf_orders;
begin if not coalesce(dtf_my_role()::text in ('presser','admin','manager'),false) then raise exception 'غير مسموح'; end if; perform dtf_require_shift();
 select * into o from dtf_orders where id=p_order for update;
 if exists(select 1 from dtf_press_events where request_id=p_request and order_id=p_order and actor_id=auth.uid()) then return jsonb_build_object('id',o.id,'press_qty_done',o.press_qty_done,'status',o.status); end if;
 if o.id is null or o.order_type<>'products' or o.status<>'printed' or o.press_released_at is null or o.press_received_at is null or p_qty is null or p_qty<=0 or p_qty>o.press_qty_total-o.press_qty_done then raise exception 'عدد القطع غير صحيح'; end if;
 insert into dtf_press_events(order_id,actor_id,qty,request_id) values(p_order,auth.uid(),p_qty,p_request);
 update dtf_orders set press_qty_done=press_qty_done+p_qty,status=case when press_qty_done+p_qty=press_qty_total then 'ready_pickup'::dtf_order_status else status end where id=p_order returning * into o;
 return jsonb_build_object('id',o.id,'press_qty_done',o.press_qty_done,'status',o.status);
end $function$;
create or replace function public.dtf_press_receive(p_order uuid) returns void language plpgsql security definer set search_path=public as $$
declare o dtf_orders;
begin
 if auth.uid() is null or not coalesce(dtf_my_role()::text in ('presser','admin','manager'),false) then raise exception 'غير مسموح';end if;
 perform dtf_require_shift();select * into o from dtf_orders where id=p_order for update;
 if o.id is null or o.order_type<>'products' or o.status<>'printed' or o.press_released_at is null or o.press_qty_total<=0 then raise exception 'الطباعة غير مكتملة';end if;
 if o.press_received_at is null then update dtf_orders set press_received_at=now(),press_received_by=auth.uid() where id=p_order;end if;
end $$;
revoke all on function public.dtf_press_receive(uuid) from public,anon,authenticated;
grant execute on function public.dtf_press_receive(uuid) to authenticated;
-- Mesure réelle à la production uniquement, si la déduction automatique n'est pas activée.
create or replace function public.dtf_start_printing_measured(p_order uuid,p_machine uuid,p_length_cm numeric) returns void language plpgsql security definer set search_path=public as $$
declare o dtf_orders;
begin
 if auth.uid() is null or not coalesce(dtf_my_role()::text in ('admin','manager','printer'),false) then raise exception 'غير مسموح';end if;
 perform dtf_require_shift();perform dtf_industrial_require_machine(p_machine);
 select * into o from dtf_orders where id=p_order for update;
 if o.id is null or o.order_type<>'products' or o.status<>'ready_to_print' or (o.machine_id is not null and o.machine_id<>p_machine) then raise exception 'الطلبية ليست جاهزة للطباعة';end if;
 if p_length_cm is null or p_length_cm<=0 or p_length_cm>10000000 then raise exception 'أدخل طول الطباعة الفعلي بالسنتيمتر';end if;
 update dtf_orders set final_length_cm=p_length_cm,billed_meters=p_length_cm/100 where id=p_order;
 perform dtf_start_printing(p_order,p_machine);
end $$;
revoke all on function public.dtf_start_printing_measured(uuid,uuid,numeric) from public,anon,authenticated;
grant execute on function public.dtf_start_printing_measured(uuid,uuid,numeric) to authenticated;
create or replace function public.dtf_press_alert_048() returns trigger language plpgsql security definer set search_path=public as $$
declare title_text text;
begin
 if new.order_type<>'products' or new.press_qty_total<=0 then return new;end if;
 if tg_op='INSERT' then title_text:='طلبية جديدة للضغط';
 elsif old.press_released_at is null and new.press_released_at is not null then title_text:='انتهت الطباعة — استلم DTF';
 elsif old.status is distinct from new.status and new.status in ('ready_to_print','printing') then title_text:=case when new.status='printing' then 'بدأت الطباعة' else 'انتهى التصميم — تنتظر الطباعة' end;
 elsif old.status is distinct from new.status and new.status='ready_pickup' then
 insert into dtf_notifications(user_id,order_id,title,body) select id,new.id,'اكتمل الضغط — جاهزة للاستلام','MD'||new.code from dtf_profiles where active and role::text in ('admin','manager','counter');return new;
 end if;
 if title_text is not null then insert into dtf_notifications(user_id,order_id,title,body) select id,new.id,title_text,'MD'||new.code from dtf_profiles where active and role::text='presser';end if;return new;
end $$;
revoke all on function public.dtf_press_alert_048() from public,anon,authenticated;
create trigger dtf_press_alert_048 after insert or update on public.dtf_orders for each row execute function public.dtf_press_alert_048();
notify pgrst,'reload schema';
