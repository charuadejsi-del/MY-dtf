begin;
alter table public.eco_machines add column reader_verified boolean not null default false;
alter table public.eco_runs add column dismissed_at timestamptz, add column dismissal_note text;
create function public.eco_reader_verify(p_machine uuid,p_verified boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce(public.dtf_my_role()::text,'') not in ('admin','manager') then raise exception 'غير مسموح';end if;
 if p_verified and not exists(select 1 from public.eco_machines m join public.eco_live l on l.machine_id=m.id where m.id=p_machine and m.width_verified and m.collector is not null and l.read_at>=now()-interval '45 seconds' and l.connection='connected') then raise exception 'تحقق من العرض والاتصال المباشر أولاً';end if;
 update public.eco_machines set reader_verified=p_verified where id=p_machine;
end $$;
create function public.eco_dismiss_run(p_run uuid,p_note text) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce(public.dtf_my_role()::text,'') not in ('admin','manager') then raise exception 'غير مسموح';end if;
 if length(trim(coalesce(p_note,'')))<3 then raise exception 'أدخل سبب الاستبعاد';end if;
 update public.eco_runs set dismissed_at=now(),dismissal_note=left(p_note,500),review=false where id=p_run and confirmed_at is null and dismissed_at is null;
 if not found then raise exception 'الطبعة غير متاحة';end if;
end $$;
create function public.eco_order_finance(p_id uuid,p_extra numeric,p_paid numeric,p_due date,p_priority integer) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce(public.dtf_my_role()::text,'') not in ('admin','manager') then raise exception 'غير مسموح';end if;
 update public.eco_orders set extra_amount=p_extra,paid=p_paid,due_date=p_due,priority=p_priority,updated_at=now() where id=p_id and p_paid<=area_m2*price_m2+p_extra and status<>'cancelled';
 if not found then raise exception 'تحقق من المبلغ والطلبية';end if;
end $$;
revoke all on function public.eco_reader_verify(uuid,boolean),public.eco_dismiss_run(uuid,text),public.eco_order_finance(uuid,numeric,numeric,date,integer) from public,anon;
grant execute on function public.eco_reader_verify(uuid,boolean),public.eco_dismiss_run(uuid,text),public.eco_order_finance(uuid,numeric,numeric,date,integer) to authenticated;
CREATE OR REPLACE FUNCTION public.dtf_industrial_assign(p_machine uuid, p_operator uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.dtf_machines; r public.dtf_rolls; ts timestamptz:=clock_timestamp();
begin
 if public.dtf_my_role() is distinct from 'admin' then raise exception 'التعيين خاص بالمدير'; end if;
 perform pg_catalog.pg_advisory_xact_lock(73001334);
 select * into m from public.dtf_machines where id=p_machine and active for update;
 if not found then raise exception 'الآلة غير متاحة'; end if;
 if m.assigned_operator_id is not distinct from p_operator then return; end if;
 if exists(select 1 from public.dtf_orders o where o.machine_id=m.id and o.status='printing') or exists(select 1 from public.dtf_machine_live l where l.machine_id=m.id and l.printer_key=m.printexp_id and l.activity in ('printing','paused') and l.read_at>=now()-interval '45 seconds' and l.updated_at>=now()-interval '45 seconds') then raise exception 'أنهِ الطباعة الجارية قبل تغيير العامل'; end if;
 if p_operator is not null then
  if exists(select 1 from public.eco_machines where operator_id=p_operator and active) then raise exception 'العامل معيّن لآلة Eco-Solvent';end if;
  if not exists(select 1 from public.dtf_profiles p where p.id=p_operator and p.role='printer' and p.active) then raise exception 'اختر طابعاً نشطاً'; end if;
  if exists(select 1 from public.dtf_machines x where x.id<>m.id and x.assigned_operator_id=p_operator) then raise exception 'هذا العامل مسؤول عن آلة أخرى. ألغ تعيينه أولاً'; end if;
 end if;
 select * into r from public.dtf_rolls where machine_id=m.id and status='active' limit 1;
 update public.dtf_machine_handover set ended_at=ts,end_roll_code=r.code,end_roll_m=r.remaining_m,end_status=m.status::text where machine_id=m.id and ended_at is null;
 update public.dtf_machines set assigned_operator_id=p_operator,operator_id=p_operator where id=m.id;
 if p_operator is not null then
  insert into public.dtf_machine_handover(machine_id,operator_id,assigned_by,started_at,start_roll_code,start_roll_m,start_status) values(m.id,p_operator,auth.uid(),ts,r.code,r.remaining_m,m.status::text);
  begin perform nexus_push_private.personal_event(p_operator,'pro','assignment'); exception when others then raise warning 'Assignment push failed'; end;
 end if;
end $function$;
CREATE OR REPLACE FUNCTION public.dtf_set_printexp_id(p_machine uuid, p_key text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare k text := nullif(trim(p_key), '');
begin
  if dtf_my_role() is null or dtf_my_role() not in ('admin','manager') then raise exception 'Réservé à l''administration'; end if;
  if upper(coalesce(k,'')) like 'ECO-%' then raise exception 'هذا المعرّف مخصص لقسم Eco-Solvent';end if;
  update dtf_machines set printexp_id = null where printexp_id = k and id <> p_machine;
  update dtf_machines set printexp_id = k where id = p_machine;
  update dtf_machine_live set machine_id = null where machine_id = p_machine and printer_key is distinct from k;
  if k is not null then
    update dtf_machine_live set machine_id = p_machine where printer_key = k;
    update dtf_print_runs set machine_id = p_machine where printer_key = k and machine_id is null;
  end if;
end $function$;
CREATE OR REPLACE FUNCTION public.eco_add_roll(p_label text, p_material uuid, p_width numeric, p_length numeric, p_cost numeric, p_supplier text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if coalesce(public.dtf_my_role()::text,'') not in ('admin','manager') or auth.uid() is null then raise exception 'غير مسموح';end if;
 insert into public.eco_rolls(label,material_id,width_cm,length_m,remaining_m,purchase_cost,supplier) values(trim(p_label),p_material,p_width,p_length,p_length,p_cost,p_supplier);
end $function$;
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
 'materials',coalesce((select jsonb_agg(case when role_name in ('printer','designer') then to_jsonb(t)-'price_m2' else to_jsonb(t) end order by t.name) from public.eco_materials t where active or manager),'[]'::jsonb),
 'rolls',coalesce((select jsonb_agg(to_jsonb(r) order by created_at desc) from public.eco_rolls r where manager),'[]'::jsonb),
 'orders',coalesce((select jsonb_agg(case when role_name in ('printer','designer') then to_jsonb(o)-'price_m2'-'extra_amount'-'paid' else to_jsonb(o) end order by o.priority desc,o.created_at desc) from (select * from public.eco_orders where manager or (role_name='client' and client_id=u) or (role_name='designer' and designer_id=u) or (role_name='printer' and machine_id in(select id from public.eco_machines where operator_id=u and active)) order by priority desc,created_at desc limit 200) o),'[]'::jsonb),
 'runs',coalesce((select jsonb_agg(to_jsonb(r)-'raw' order by ended_at desc) from (select * from public.eco_runs where manager or (role_name='printer' and machine_id in(select id from public.eco_machines where operator_id=u and active)) order by ended_at desc limit 100) r),'[]'::jsonb),
 'moves',coalesce((select jsonb_agg(to_jsonb(x)) from (select * from public.eco_moves where manager order by created_at desc limit 200)x),'[]'::jsonb)
 );
end $function$;
CREATE OR REPLACE FUNCTION public.eco_configure(p_id uuid, p_name text, p_width numeric, p_verified boolean, p_collector text, p_operator uuid, p_model text, p_head text, p_heads integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if coalesce(public.dtf_my_role()::text,'') not in ('admin','manager') or auth.uid() is null then raise exception 'غير مسموح';end if;
 perform pg_catalog.pg_advisory_xact_lock(73001334);
 if p_operator is not null and exists(select 1 from public.dtf_machines where assigned_operator_id=p_operator) then raise exception 'العامل معيّن لآلة DTF';end if;
 if p_operator is not null and not exists(select 1 from public.dtf_profiles where id=p_operator and active and role='printer') then raise exception 'عامل غير صالح';end if;
 if exists(select 1 from public.eco_live where machine_id=p_id and activity in ('printing','paused') and read_at>=now()-interval '45 seconds') then raise exception 'الآلة تطبع حالياً';end if;
 update public.eco_machines set reader_verified=case when collector is distinct from nullif(trim(p_collector),'') or width_cm<>p_width or not p_verified then false else reader_verified end,name=trim(p_name),width_cm=p_width,width_verified=p_verified,collector=nullif(trim(p_collector),''),operator_id=p_operator,model=nullif(trim(p_model),''),printhead=nullif(trim(p_head),''),heads=p_heads where id=p_id;
 if not found then raise exception 'الآلة غير موجودة';end if;
end $function$;
CREATE OR REPLACE FUNCTION public.eco_confirm_run(p_run uuid, p_roll uuid, p_meters numeric, p_kind text, p_order uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare x public.eco_runs;r public.eco_rolls;m public.eco_machines;role_name text:=public.dtf_my_role()::text;
begin
 if auth.uid() is null or coalesce(role_name,'') not in ('admin','manager') then raise exception 'تأكيد Eco-Solvent للإدارة فقط';end if;
 select * into x from public.eco_runs where id=p_run for update;
 if x.id is null or (x.confirmed_at is not null or x.dismissed_at is not null) then raise exception 'الطبعة غير موجودة أو مؤكدة مسبقاً';end if;
 select * into m from public.eco_machines where id=x.machine_id for update;
 if not m.reader_verified then raise exception 'وضع الاختبار: لم يتم اعتماد قارئ الآلة';end if;
 select * into r from public.eco_rolls where id=p_roll for update;
 if r.id is null or r.machine_id is distinct from m.id or p_meters is null or p_meters<=0 or p_meters>r.remaining_m or p_kind not in ('print','waste') then raise exception 'تحقق من الرولو والأمتار';end if;
 if exists(select 1 from public.eco_live where machine_id=m.id and activity in ('printing','paused') and read_at>=now()-interval '45 seconds' and job_name=x.job_name) then raise exception 'قد تكون الطبعة مستمرة';end if;
 if p_order is not null and not exists(select 1 from public.eco_orders where id=p_order and machine_id=m.id and material_id=r.material_id) then raise exception 'الطلبية لا تطابق الرولو والآلة';end if;
 insert into public.eco_moves(roll_id,machine_id,run_id,order_id,meters,kind,cost,actor) values(r.id,m.id,x.id,p_order,p_meters,p_kind,round(p_meters*r.purchase_cost/r.length_m,2),auth.uid());
 update public.eco_rolls set remaining_m=remaining_m-p_meters where id=r.id;
 update public.eco_runs set confirmed_at=now(),review=false where id=x.id;
end $function$;
CREATE OR REPLACE FUNCTION public.eco_material_save(p_id uuid, p_name text, p_price numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if coalesce(public.dtf_my_role()::text,'') not in ('admin','manager') or auth.uid() is null then raise exception 'غير مسموح';end if;
 if p_id is null then insert into public.eco_materials(name,price_m2) values(trim(p_name),p_price);
 else update public.eco_materials set name=trim(p_name),price_m2=p_price where id=p_id;end if;
end $function$;
CREATE OR REPLACE FUNCTION public.eco_mount_roll(p_machine uuid, p_roll uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.eco_machines; r public.eco_rolls;
begin
 if coalesce(public.dtf_my_role()::text,'') not in ('admin','manager') or auth.uid() is null then raise exception 'غير مسموح';end if;
 select * into m from public.eco_machines where id=p_machine for update;
 select * into r from public.eco_rolls where id=p_roll for update;
 if m.id is null or r.id is null or r.remaining_m<=0 or r.width_cm>m.width_cm or (r.machine_id is not null and r.machine_id<>p_machine) then raise exception 'الرولو غير مناسب';end if;
 if exists(select 1 from public.eco_live where machine_id=p_machine and activity in ('printing','paused') and read_at>=now()-interval '45 seconds') then raise exception 'الآلة تطبع حالياً';end if;
 if exists(select 1 from public.eco_runs where machine_id=p_machine and confirmed_at is null and dismissed_at is null) then raise exception 'راجع الطبعات قبل تغيير الرولو';end if;
 update public.eco_rolls set machine_id=null where machine_id=p_machine;
 update public.eco_rolls set machine_id=p_machine where id=p_roll;
end $function$;
CREATE OR REPLACE FUNCTION public.eco_order_create(p_material uuid, p_width numeric, p_length numeric, p_qty integer, p_note text, p_finish text, p_file text, p_client uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.eco_materials; client uuid; oid uuid; role_name text:=public.dtf_my_role()::text;
begin
 if auth.uid() is null or coalesce(role_name,'') not in ('admin','manager','client') then raise exception 'غير مسموح';end if;
 client:=case when role_name='client' then auth.uid() else p_client end;
 if not exists(select 1 from public.dtf_profiles where id=client and role='client' and active) then raise exception 'زبون غير صالح';end if;
 select * into t from public.eco_materials where id=p_material and active;
 if t.id is null or t.price_m2 is null then raise exception 'لم يُحدد سعر المادة بعد';end if;
 insert into public.eco_orders(client_id,material_id,width_cm,length_cm,quantity,price_m2,note,finish_note,file_ref) values(client,p_material,p_width,p_length,p_qty,t.price_m2,left(p_note,2000),left(p_finish,1000),left(p_file,500)) returning id into oid;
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
 if p_status='printing' and coalesce(p_machine,o.machine_id) is null then raise exception 'حدد الآلة';end if;
 update public.eco_orders set status=p_status,machine_id=coalesce(p_machine,machine_id),designer_id=coalesce(p_designer,designer_id),updated_at=now() where id=p_id;
 insert into public.eco_order_events(order_id,status,actor) values(p_id,p_status,auth.uid());
end $function$;
commit;