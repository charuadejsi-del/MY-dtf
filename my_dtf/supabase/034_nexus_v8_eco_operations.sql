begin;
create table public.eco_maintenance (
 id uuid primary key default gen_random_uuid(),machine_id uuid not null references public.eco_machines(id),title text not null check(length(trim(title)) between 1 and 120),
 due_date date not null,completed_at timestamptz,completed_by uuid references public.dtf_profiles(id),note text
);
create table public.eco_expenses(
 id uuid primary key default gen_random_uuid(), category text not null check(category in ('ink','finishing','maintenance','electricity','other')),
 amount numeric not null check(amount>0),expense_date date not null default current_date,note text not null,order_id uuid references public.eco_orders(id),created_at timestamptz not null default now()
);
create table public.eco_special_prices(
 client_id uuid references public.dtf_profiles(id),material_id uuid references public.eco_materials(id),price_m2 numeric not null check(price_m2>=0),primary key(client_id,material_id)
);
alter table public.eco_orders add column quality_checked_at timestamptz,add column quality_note text,add column quality_checked_by uuid references public.dtf_profiles(id);
do $$ declare t text;begin foreach t in array array['eco_maintenance','eco_expenses','eco_special_prices'] loop execute format('alter table public.%I enable row level security',t);execute format('revoke all on public.%I from public,anon,authenticated',t);end loop;end $$;
create function public.eco_machine_add(p_name text,p_key text,p_width numeric) returns uuid language plpgsql security definer set search_path='' as $$
declare mid uuid;
begin
 if auth.uid() is null or coalesce(public.dtf_my_role()::text,'') not in ('admin','manager') then raise exception 'غير مسموح';end if;
 insert into public.eco_machines(name,printer_key,width_cm) values(trim(p_name),upper(trim(p_key)),p_width) returning id into mid;return mid;
end $$;
create function public.eco_maintenance_save(p_machine uuid,p_title text,p_due date) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce(public.dtf_my_role()::text,'') not in ('admin','manager') then raise exception 'غير مسموح';end if;
 insert into public.eco_maintenance(machine_id,title,due_date) values(p_machine,trim(p_title),p_due);
end $$;
create function public.eco_maintenance_done(p_id uuid,p_note text) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce(public.dtf_my_role()::text,'') not in ('admin','manager','printer') then raise exception 'غير مسموح';end if;
 update public.eco_maintenance set completed_at=now(),completed_by=auth.uid(),note=left(p_note,1000) where id=p_id and completed_at is null and (public.dtf_my_role() in ('admin','manager') or exists(select 1 from public.eco_machines m where m.id=machine_id and m.operator_id=auth.uid() and m.active));if not found then raise exception 'المهمة غير متاحة';end if;
end $$;
create function public.eco_expense_add(p_category text,p_amount numeric,p_date date,p_note text,p_order uuid default null) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce(public.dtf_my_role()::text,'') not in ('admin','manager') then raise exception 'غير مسموح';end if;
 insert into public.eco_expenses(category,amount,expense_date,note,order_id) values(p_category,p_amount,p_date,left(p_note,1000),p_order);
end $$;
create function public.eco_special_price_set(p_client uuid,p_material uuid,p_price numeric) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce(public.dtf_my_role()::text,'') not in ('admin','manager') then raise exception 'غير مسموح';end if;
 if not exists(select 1 from public.dtf_profiles where id=p_client and role='client' and active) then raise exception 'زبون غير صالح';end if;
 if p_price is null then delete from public.eco_special_prices where client_id=p_client and material_id=p_material;
 else insert into public.eco_special_prices(client_id,material_id,price_m2) values(p_client,p_material,p_price) on conflict(client_id,material_id) do update set price_m2=excluded.price_m2;end if;
end $$;
create function public.eco_quality_confirm(p_id uuid,p_note text) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce(public.dtf_my_role()::text,'') not in ('admin','manager','printer') then raise exception 'غير مسموح';end if;
 if length(trim(coalesce(p_note,'')))<3 then raise exception 'سجل نتيجة الفحص';end if;
 update public.eco_orders o set quality_checked_at=now(),quality_checked_by=auth.uid(),quality_note=left(p_note,1000) where id=p_id and status='finishing' and (public.dtf_my_role() in ('admin','manager') or exists(select 1 from public.eco_machines m where m.id=o.machine_id and m.operator_id=auth.uid() and m.active));if not found then raise exception 'الطلبية غير متاحة للفحص';end if;
end $$;
do $$ declare f regprocedure;begin foreach f in array array['public.eco_machine_add(text,text,numeric)'::regprocedure,'public.eco_maintenance_save(uuid,text,date)'::regprocedure,'public.eco_maintenance_done(uuid,text)'::regprocedure,'public.eco_expense_add(text,numeric,date,text,uuid)'::regprocedure,'public.eco_special_price_set(uuid,uuid,numeric)'::regprocedure,'public.eco_quality_confirm(uuid,text)'::regprocedure] loop execute format('revoke all on function %s from public,anon',f);execute format('grant execute on function %s to authenticated',f);end loop;end $$;
CREATE OR REPLACE FUNCTION public.eco_board()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare role_name text:=public.dtf_my_role()::text; u uuid:=auth.uid(); manager boolean:=role_name in ('admin','manager'); 
begin
 if u is null or role_name is null then raise exception 'غير مسموح';end if;
 return jsonb_build_object(
 'machines',coalesce((select jsonb_agg(to_jsonb(m)||jsonb_build_object('live',to_jsonb(l),'roll',(select to_jsonb(r)-'purchase_cost'-'supplier' from public.eco_rolls r where r.machine_id=m.id))) from public.eco_machines m left join public.eco_live l on l.machine_id=m.id where manager or (role_name='printer' and m.operator_id=u)), '[]'::jsonb),
 'materials',coalesce((select jsonb_agg(case when role_name in ('printer','designer') then to_jsonb(t)-'price_m2' else to_jsonb(t)||jsonb_build_object('price_m2',case when role_name='client' then coalesce((select price_m2 from public.eco_special_prices sp where sp.client_id=u and sp.material_id=t.id),t.price_m2) else t.price_m2 end) end order by t.name) from public.eco_materials t where active or manager),'[]'::jsonb),
 'rolls',coalesce((select jsonb_agg(to_jsonb(r) order by created_at desc) from public.eco_rolls r where manager),'[]'::jsonb),
 'orders',coalesce((select jsonb_agg(case when role_name in ('printer','designer') then to_jsonb(o)-'price_m2'-'extra_amount'-'paid' else to_jsonb(o) end order by o.priority desc,o.created_at desc) from (select * from public.eco_orders where manager or (role_name='client' and client_id=u) or (role_name='designer' and designer_id=u) or (role_name='printer' and machine_id in(select id from public.eco_machines where operator_id=u and active)) order by priority desc,created_at desc limit 200) o),'[]'::jsonb),
 'runs',coalesce((select jsonb_agg(to_jsonb(r)-'raw' order by ended_at desc) from (select * from public.eco_runs where manager or (role_name='printer' and machine_id in(select id from public.eco_machines where operator_id=u and active)) order by ended_at desc limit 100) r),'[]'::jsonb),
 'maintenance',coalesce((select jsonb_agg(to_jsonb(z) order by z.due_date) from public.eco_maintenance z where manager or (role_name='printer' and z.machine_id in(select id from public.eco_machines where operator_id=u and active))), '[]'::jsonb),
 'expenses',coalesce((select jsonb_agg(to_jsonb(z) order by z.expense_date desc) from (select * from public.eco_expenses where manager order by expense_date desc limit 200)z),'[]'::jsonb),
 'special_prices',coalesce((select jsonb_agg(to_jsonb(z)) from public.eco_special_prices z where manager),'[]'::jsonb),
 'moves',coalesce((select jsonb_agg(to_jsonb(x)) from (select * from public.eco_moves where manager order by created_at desc limit 200)x),'[]'::jsonb)
 );
end $function$;
CREATE OR REPLACE FUNCTION public.eco_order_create(p_material uuid, p_width numeric, p_length numeric, p_qty integer, p_note text, p_finish text, p_file text, p_client uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.eco_materials; client uuid; oid uuid; unit_price numeric; role_name text:=public.dtf_my_role()::text;
begin
 if auth.uid() is null or coalesce(role_name,'') not in ('admin','manager','client') then raise exception 'غير مسموح';end if;
 client:=case when role_name='client' then auth.uid() else p_client end;
 if not exists(select 1 from public.dtf_profiles where id=client and role='client' and active) then raise exception 'زبون غير صالح';end if;
 select * into t from public.eco_materials where id=p_material and active;
 select coalesce((select price_m2 from public.eco_special_prices where client_id=client and material_id=t.id),t.price_m2) into unit_price;
 if t.id is null or unit_price is null then raise exception 'لم يُحدد سعر المادة بعد';end if;
 if nullif(trim(p_file),'') is not null and (split_part(p_file,'/',1)<>auth.uid()::text or not exists(select 1 from storage.objects where bucket_id='eco-designs' and name=p_file)) then raise exception 'ملف غير صالح';end if;
 insert into public.eco_orders(client_id,material_id,width_cm,length_cm,quantity,price_m2,note,finish_note,file_ref) values(client,p_material,p_width,p_length,p_qty,unit_price,left(p_note,2000),left(p_finish,1000),left(p_file,500)) returning id into oid;
 insert into public.eco_order_events(order_id,status,actor) values(oid,'new',auth.uid());return oid;
end $function$;
CREATE OR REPLACE FUNCTION public.eco_order_step(p_id uuid, p_status text, p_machine uuid DEFAULT NULL::uuid, p_designer uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o public.eco_orders; role_name text:=public.dtf_my_role()::text; manager boolean:=role_name in ('admin','manager');
begin
 if auth.uid() is null or role_name is null then raise exception 'غير مسموح';end if;
 select * into o from public.eco_orders where id=p_id for update;
 if o.id is null then raise exception 'الطلبية غير موجودة';end if;
 if not(manager or (role_name='designer' and o.designer_id=auth.uid() and p_status='approval') or (role_name='client' and o.client_id=auth.uid() and p_status='ready' and o.status='approval') or (role_name='printer' and p_status in ('printing','finishing','ready_pickup') and exists(select 1 from public.eco_machines where id=o.machine_id and operator_id=auth.uid() and active))) then raise exception 'غير مسموح';end if;
 if not ((o.status='new' and p_status='design') or (o.status='design' and p_status='approval') or (o.status='approval' and p_status='ready') or (o.status='ready' and p_status='printing') or (o.status='printing' and p_status='finishing') or (o.status='finishing' and p_status='ready_pickup') or (o.status='ready_pickup' and p_status='delivered') or (manager and p_status='cancelled' and o.status not in ('delivered','cancelled'))) then raise exception 'انتقال غير صالح';end if;
 if p_machine is not null and (not manager or not exists(select 1 from public.eco_machines where id=p_machine and active and width_cm>=o.width_cm)) then raise exception 'آلة غير مناسبة';end if;
 if p_designer is not null and (not manager or not exists(select 1 from public.dtf_profiles where id=p_designer and active and role='designer')) then raise exception 'مصمم غير مناسب';end if;
 if p_status='design' and coalesce(p_designer,o.designer_id) is null then raise exception 'حدد المصمم';end if;
 if p_status='approval' and role_name='designer' and o.proof_ref is null then raise exception 'ارفع معاينة BAT أولاً';end if;
 if role_name='client' and p_status='ready' and o.proof_ref is null then raise exception 'لا توجد معاينة للموافقة';end if;
 if p_status='printing' and not exists(select 1 from public.eco_machines m join public.eco_rolls r on r.machine_id=m.id where m.id=coalesce(p_machine,o.machine_id) and m.active and m.width_cm>=o.width_cm and r.width_cm>=o.width_cm and r.material_id=o.material_id and r.remaining_m>=o.length_cm/100) then raise exception 'حدد آلة ورولو مناسبين للمادة والعرض والطول';end if;
 if p_status='ready_pickup' and o.quality_checked_at is null then raise exception 'أكمل فحص الجودة أولاً';end if;
 update public.eco_orders set status=p_status,machine_id=coalesce(p_machine,machine_id),designer_id=coalesce(p_designer,designer_id),updated_at=now() where id=p_id;
 insert into public.eco_order_events(order_id,status,actor) values(p_id,p_status,auth.uid());
end $function$;
commit;