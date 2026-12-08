-- 077: group checkout for workshop-counter pickup. No carrier or financial ledger changes.
create schema nexus_group_private;
revoke all on schema nexus_group_private from public,anon,authenticated;
create table nexus_group_private.groups(
 id uuid primary key default gen_random_uuid(),client_id uuid not null references public.dtf_profiles(id),
 request_id uuid not null unique,payload jsonb not null,state text not null default 'draft' check(state in ('draft','submitted','delivered','cancelled')),
 created_at timestamptz not null default now(),submitted_at timestamptz,delivered_at timestamptz,bon_at timestamptz,bon_by uuid
);
create table nexus_group_private.members(
 group_id uuid not null references nexus_group_private.groups(id),order_id uuid primary key references public.dtf_orders(id),
 position int not null check(position between 1 and 12),expected_files int not null check(expected_files between 1 and 100),unique(group_id,position)
);
alter table nexus_group_private.groups enable row level security;
alter table nexus_group_private.members enable row level security;
revoke all on all tables in schema nexus_group_private from public,anon,authenticated;
create function nexus_group_private.group_id(p_order uuid) returns uuid language sql stable security definer set search_path='' as $$
 select group_id from nexus_group_private.members where order_id=p_order
$$;
create function nexus_group_private.is_draft(p_order uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from nexus_group_private.members m join nexus_group_private.groups g on g.id=m.group_id where m.order_id=p_order and g.state='draft')
$$;
create function nexus_group_private.snapshot(p_group uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',g.id,'state',g.state,'code','MG'||(select o.code from nexus_group_private.members m join public.dtf_orders o on o.id=m.order_id where m.group_id=g.id and m.position=1),
 'created_at',g.created_at,'bon_at',g.bon_at,'client_name',p.full_name,'ready',g.state='submitted' and bool_and(o.status='ready_pickup'),
 'total',sum(o.print_amount+o.delivery_fee),'paid',sum(o.amount_paid),'remaining',sum(greatest(o.print_amount+o.delivery_fee-o.amount_paid,0)),
 'orders',jsonb_agg(jsonb_build_object('id',o.id,'code',o.code,'service',o.service_id,'service_name',s.name,'kind',o.order_kind,'status',o.status,'meters',o.billed_meters,'total',o.print_amount+o.delivery_fee,'paid',o.amount_paid,'expected_files',m.expected_files,'uploaded_files',(select count(*) from public.dtf_order_images i where i.order_id=o.id),'position',m.position) order by m.position))
 from nexus_group_private.groups g join public.dtf_profiles p on p.id=g.client_id join nexus_group_private.members m on m.group_id=g.id
 join public.dtf_orders o on o.id=m.order_id left join public.dtf_services s on s.id=o.service_id where g.id=p_group group by g.id,p.full_name
$$;
create function public.dtf_group_create(p_request uuid,p_lines jsonb,p_name text default null,p_phone text default null,p_note text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare g nexus_group_private.groups;l jsonb;o public.dtf_orders;idx int:=0;cm numeric;files int;payload jsonb;
begin
 if auth.uid() is null or public.dtf_my_role() is distinct from 'client' then raise exception 'حساب زبون مطلوب' using errcode='42501';end if;
 if p_request is null or jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'طلب غير صحيح';end if;
 if jsonb_array_length(p_lines) not between 2 and 12 or (select count(distinct x->>'service') from jsonb_array_elements(p_lines)x)<2 then raise exception 'اختر خدمتين مختلفتين على الأقل';end if;
 payload:=jsonb_build_object('lines',p_lines,'name',p_name,'phone',p_phone,'note',p_note);
 insert into nexus_group_private.groups(client_id,request_id,payload) values(auth.uid(),p_request,payload) on conflict(request_id) do nothing returning * into g;
 if g.id is null then
  select * into g from nexus_group_private.groups where request_id=p_request for update;
  if g.client_id<>auth.uid() or g.payload is distinct from payload then raise exception 'رقم الطلب مستخدم' using errcode='42501';end if;
  return nexus_group_private.snapshot(g.id);
 end if;
 for l in select value from jsonb_array_elements(p_lines) loop
  idx:=idx+1;cm:=(l->>'length_cm')::numeric;files:=(l->>'files')::int;
  if cm is null or cm::text in ('NaN','Infinity','-Infinity') or cm<=0 or cm>10000000 or files is null or files not between 1 and 100 or coalesce(l->>'kind','') not in ('design','ready') or not exists(select 1 from public.dtf_services s where s.id=l->>'service' and s.active) then raise exception 'تحقق من الخدمة والطول والملفات';end if;
  o:=public.dtf_create_order(cm,'pickup'::public.dtf_delivery_mode,0,p_name,p_phone,null,null,null,p_note,l->>'kind',l->>'service');
  insert into nexus_group_private.members values(g.id,o.id,idx,files);
  update public.dtf_orders set pickup_destination='counter' where id=o.id;
 end loop;
 return nexus_group_private.snapshot(g.id);
end$$;
create function nexus_group_private.guard_member() returns trigger language plpgsql security definer set search_path='' as $$
declare gs text;gid uuid;
begin
 select g.id,g.state into gid,gs from nexus_group_private.members m join nexus_group_private.groups g on g.id=m.group_id where m.order_id=old.id;
 if gid is null then return new;end if;
 if new.delivery_mode<>'pickup' or new.pickup_destination is distinct from 'counter' or new.tracking_number is not null or new.courier_id is not null or new.status='shipped' then raise exception 'هذه طلبية متعددة الخدمات للاستلام من الكونتوار';end if;
 if gs='draft' and new.status<>'new' then raise exception 'الزبون لم يؤكد جميع ملفات الطلبية بعد';end if;
 if new.status='delivered' and old.status<>'delivered' and gs<>'delivered' then raise exception 'سلّم المجموعة كاملة من شاشة الطلبية الموحدة';end if;
 if gs='delivered' and new.status<>'delivered' then raise exception 'المجموعة مستلمة بالفعل';end if;
 new.slip_due_at:=null;new.pickup_code:=null;
 return new;
end$$;
create trigger zz_nexus_group_member_guard before update on public.dtf_orders for each row execute function nexus_group_private.guard_member();
create function public.dtf_group_submit(p_group uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare g nexus_group_private.groups;m record;
begin
 select * into g from nexus_group_private.groups where id=p_group and client_id=auth.uid() for update;
 if g.id is null or public.dtf_my_role() is distinct from 'client' then raise exception 'غير مسموح' using errcode='42501';end if;
 if g.state in ('submitted','delivered') then return nexus_group_private.snapshot(g.id);end if;
 if g.state<>'draft' then raise exception 'المجموعة ملغاة';end if;
 perform 1 from public.dtf_orders o join nexus_group_private.members n on n.order_id=o.id where n.group_id=g.id order by o.id for update of o;
 if exists(select 1 from nexus_group_private.members n join public.dtf_orders o on o.id=n.order_id where n.group_id=g.id and (o.status<>'new' or (select count(*) from public.dtf_order_images i where i.order_id=n.order_id)<>n.expected_files)) then raise exception 'أكمل رفع جميع الملفات لكل خدمة';end if;
 update nexus_group_private.groups set state='submitted',submitted_at=now() where id=g.id;
 for m in select order_id from nexus_group_private.members where group_id=g.id order by position loop perform public.dtf_submit_order(m.order_id);end loop;
 return nexus_group_private.snapshot(g.id);
end$$;
create function public.dtf_group_cancel_draft(p_group uuid) returns void language plpgsql security definer set search_path='' as $$
declare g nexus_group_private.groups;
begin
 select * into g from nexus_group_private.groups where id=p_group and client_id=auth.uid() for update;
 if g.id is null or public.dtf_my_role() is distinct from 'client' then raise exception 'غير مسموح' using errcode='42501';end if;
 if g.state='cancelled' then return;end if;
 if g.state<>'draft' then raise exception 'لا يمكن إلغاء مجموعة مؤكدة';end if;
 update nexus_group_private.groups set state='cancelled' where id=g.id;
 update public.dtf_orders set status='cancelled' where id in(select order_id from nexus_group_private.members where group_id=g.id) and status='new';
end$$;
create function public.dtf_group_for_order(p_order uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare gid uuid;owner_id uuid;
begin
 if auth.uid() is null then raise exception 'غير مسموح' using errcode='42501';end if;
 select g.id,g.client_id into gid,owner_id from nexus_group_private.members m join nexus_group_private.groups g on g.id=m.group_id where m.order_id=p_order;
 if gid is null then return null;end if;
 if owner_id<>auth.uid() and not coalesce(public.dtf_my_role() in ('admin','manager','counter'),false) then raise exception 'غير مسموح' using errcode='42501';end if;
 return nexus_group_private.snapshot(gid);
end$$;
create function public.dtf_group_list() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(public.dtf_my_role() in ('admin','manager','counter','client'),false) then raise exception 'غير مسموح' using errcode='42501';end if;
 return coalesce((select jsonb_agg(nexus_group_private.snapshot(g.id) order by g.created_at desc) from
 (select id,created_at from nexus_group_private.groups where (client_id=auth.uid() or (public.dtf_my_role() in ('admin','manager','counter') and state in ('submitted','delivered'))) and state<>'cancelled' order by created_at desc limit 100)g),'[]'::jsonb);
end$$;
create function public.dtf_group_bon(p_group uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare g nexus_group_private.groups;j jsonb;
begin
 if auth.uid() is null or not coalesce(public.dtf_my_role() in ('admin','manager','counter'),false) then raise exception 'غير مسموح' using errcode='42501';end if;
 perform public.dtf_require_shift();
 select * into g from nexus_group_private.groups where id=p_group for update;
 if g.id is null then raise exception 'المجموعة غير موجودة';end if;
 perform 1 from public.dtf_orders o join nexus_group_private.members m on m.order_id=o.id where m.group_id=g.id order by o.id for update of o;
 j:=nexus_group_private.snapshot(g.id);
 if not coalesce((j->>'ready')::boolean,false) and g.state<>'delivered' then raise exception 'لم تكتمل جميع الخدمات';end if;
 update nexus_group_private.groups set bon_at=coalesce(bon_at,now()),bon_by=coalesce(bon_by,auth.uid()) where id=g.id;
 return nexus_group_private.snapshot(g.id);
end$$;
create function public.dtf_group_deliver(p_group uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare g nexus_group_private.groups;credit boolean;
begin
 if auth.uid() is null or not coalesce(public.dtf_is_counter(),false) then raise exception 'غير مسموح' using errcode='42501';end if;
 perform public.dtf_require_shift();
 select * into g from nexus_group_private.groups where id=p_group for update;
 if g.id is null then raise exception 'المجموعة غير موجودة';end if;
 if g.state='delivered' then return nexus_group_private.snapshot(g.id);end if;
 if g.state<>'submitted' then raise exception 'المجموعة غير مؤكدة';end if;
 perform 1 from public.dtf_orders o join nexus_group_private.members m on m.order_id=o.id where m.group_id=g.id order by o.id for update of o;
 if exists(select 1 from nexus_group_private.members m join public.dtf_orders o on o.id=m.order_id where m.group_id=g.id and o.status<>'ready_pickup') then raise exception 'لم تكتمل كل الخدمات';end if;
 select credit_allowed into credit from public.dtf_profiles where id=g.client_id;
 if not coalesce(credit,false) and exists(select 1 from nexus_group_private.members m join public.dtf_orders o on o.id=m.order_id where m.group_id=g.id and o.print_amount+o.delivery_fee-o.amount_paid>0.001) then raise exception 'سجّل دفع كل خدمة أولاً';end if;
 update nexus_group_private.groups set state='delivered',delivered_at=now() where id=g.id;
 update public.dtf_orders set status='delivered' where id in(select order_id from nexus_group_private.members where group_id=g.id);
 return nexus_group_private.snapshot(g.id);
end$$;
revoke all on all functions in schema nexus_group_private from public,anon,authenticated;
revoke all on function public.dtf_group_create(uuid,jsonb,text,text,text),public.dtf_group_submit(uuid),public.dtf_group_cancel_draft(uuid),public.dtf_group_for_order(uuid),public.dtf_group_list(),public.dtf_group_bon(uuid),public.dtf_group_deliver(uuid) from public,anon,authenticated;
grant execute on function public.dtf_group_create(uuid,jsonb,text,text,text),public.dtf_group_submit(uuid),public.dtf_group_cancel_draft(uuid),public.dtf_group_for_order(uuid),public.dtf_group_list(),public.dtf_group_bon(uuid),public.dtf_group_deliver(uuid) to authenticated;
CREATE OR REPLACE FUNCTION public.dtf_submit_order(p_order uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o dtf_orders;
begin
  select * into o from dtf_orders where id = p_order and client_id = auth.uid() for update;
  if nexus_group_private.is_draft(p_order) then raise exception 'أكد مجموعة الخدمات كاملة';end if;
  if o.id is null then raise exception 'الطلبية غير موجودة'; end if;
  if o.status <> 'new' then return; end if;
  if not exists (select 1 from dtf_order_images where order_id = p_order) then raise exception 'ارفع ملفاتك أولاً'; end if;
  if o.order_kind = 'ready' then
    update dtf_orders set status = 'ready_to_print', final_length_cm = estimated_length_cm, printer_id = null where id = p_order;
  else
    perform dtf_notify_designers(p_order, 'طلبية جديدة للتصميم #' || o.code, o.billed_meters || ' م');
  end if;
end $function$
;
CREATE OR REPLACE FUNCTION public.dtf_printer_slip_access(p_order uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 select auth.uid() is not null and nexus_group_private.group_id(p_order) is null and exists(select 1 from dtf_orders o where o.id=p_order and
 (dtf_my_role()::text in ('admin','manager') or (dtf_my_role()::text='printer' and
 (o.printer_id=auth.uid() or (o.printer_id is null and exists(select 1 from dtf_machines m where m.id=o.machine_id and m.active and m.assigned_operator_id=auth.uid())))))
 and o.status in ('printed','ready_pickup','shipped','delivered') and
 (o.order_type<>'products' or o.press_released_at is not null)) $function$
;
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
  where not nexus_group_private.is_draft(o.id) and ((r = 'designer' and ((o.designer_id = auth.uid() and (o.status in ('in_design', 'ready_to_print', 'printing') or o.updated_at > now() - interval '1 day'))
                             or (o.status = 'new' and o.designer_id is null and (o.order_kind = 'design' or o.return_reason is not null))))
     or (r = 'printer' and ((o.status = 'ready_to_print' and (o.printer_id is null or o.printer_id=auth.uid()) and exists(select 1 from dtf_machines m where m.active and m.assigned_operator_id=auth.uid() and m.service_id=o.service_id and (o.machine_id is null or o.machine_id=m.id)))
                            or (o.printer_id = auth.uid() and (o.status <> 'printing' and o.updated_at > now() - interval '1 day' or (o.status='printing' and dtf_industrial_machine_access(o.machine_id))))))
     or (r in ('admin', 'manager') and o.status in ('new', 'in_design', 'ready_to_print', 'printing')))
  order by o.industrial_priority desc, o.updated_at;
end $function$
;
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
      or (not nexus_group_private.is_draft(o.id) and dtf_my_role() = 'designer' and (o.designer_id = auth.uid() or (o.status = 'new' and o.designer_id is null and (o.order_kind = 'design' or o.return_reason is not null))))
      or (dtf_my_role() = 'printer' and ((o.status = 'ready_to_print' and (o.printer_id is null or o.printer_id=auth.uid()) and exists(select 1 from dtf_machines m where m.active and m.assigned_operator_id=auth.uid() and m.service_id=o.service_id and (o.machine_id is null or o.machine_id=m.id))) or (o.printer_id=auth.uid() and (o.status<>'printing' or dtf_industrial_machine_access(o.machine_id)))))
    )
  )
$function$
;
notify pgrst,'reload schema';
