-- 050: bons de sortie du poste d'impression. Aucune création de colis.
alter table public.dtf_orders add column pickup_destination text check(pickup_destination in ('counter','box'));
create table public.dtf_printer_slip_events(
 request_id uuid primary key,order_id uuid not null references public.dtf_orders(id),actor_id uuid not null references public.dtf_profiles(id),
 kind text not null check(kind in ('press','counter','box','livreur','carrier','waiting')),result text not null check(result in ('submitted','confirmed')),created_at timestamptz not null default now());
alter table public.dtf_printer_slip_events enable row level security;
revoke all on public.dtf_printer_slip_events from public,anon,authenticated;
create index dtf_printer_slip_events_order_idx on public.dtf_printer_slip_events(order_id,created_at);
create function public.dtf_printer_slip_access(p_order uuid) returns boolean language sql stable security definer set search_path=public as $$
 select auth.uid() is not null and exists(select 1 from dtf_orders o where o.id=p_order and
 (dtf_my_role()::text in ('admin','manager') or (dtf_my_role()::text='printer' and
 (o.printer_id=auth.uid() or (o.printer_id is null and exists(select 1 from dtf_machines m where m.id=o.machine_id and m.active and m.assigned_operator_id=auth.uid())))))
 and o.status in ('printed','ready_pickup','shipped','delivered') and
 (o.order_type<>'products' or o.press_released_at is not null)) $$;
create function public.dtf_printer_slip_card(p_order uuid) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare o dtf_orders;k text;dest text;url text;ct bigint;
begin
 if not coalesce(dtf_printer_slip_access(p_order),false) then raise exception 'الطلبية غير متاحة أو لم تكتمل الطباعة';end if;
 select * into o from dtf_orders where id=p_order;
 dest:=coalesce(o.pickup_destination,case when o.order_source='counter' then 'counter' else 'box' end);
 k:=case when o.press_qty_done<o.press_qty_total then 'press' when o.delivery_mode='pickup' then dest
 when lower(coalesce(o.carrier,''))='livreur' or o.courier_id is not null then 'livreur'
 when lower(coalesce(o.carrier,'')) in ('yalidine','dhd','expedia') and o.tracking_number is not null then 'carrier' else 'waiting' end;
 if k='carrier' and lower(o.carrier)='yalidine' and o.ship_label_url ~* '^https://([a-z0-9-]+\.)*yalidine\.app/' then url:=o.ship_label_url;end if;
 select count(*) into ct from dtf_printer_slip_events e where e.order_id=o.id and e.kind=k;
 return dtf_slip_card(o.id)||jsonb_build_object('kind',k,'pickup_destination',dest,'label_url',url,'slip_count',ct,'press_remaining',o.press_qty_total-o.press_qty_done,'machine_id',o.machine_id);
end $$;
create function public.dtf_printer_slips() returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
 if auth.uid() is null or not coalesce(dtf_my_role()::text in ('admin','manager','printer'),false) then raise exception 'غير مسموح';end if;
 return coalesce((select jsonb_agg(dtf_printer_slip_card(x.id) order by x.updated_at desc) from
 (select id,updated_at from dtf_orders where dtf_printer_slip_access(id) and (status in ('printed','ready_pickup') or updated_at>now()-interval '7 days') order by updated_at desc limit 100)x),'[]');
end $$;
create function public.dtf_printer_slip_log(p_order uuid,p_request uuid,p_kind text,p_result text) returns void language plpgsql security definer set search_path=public as $$
declare e dtf_printer_slip_events;c jsonb;
begin
 if auth.uid() is null or p_request is null or p_result not in ('submitted','confirmed') then raise exception 'طلب غير صحيح';end if;
 perform dtf_require_shift();
 perform 1 from dtf_orders where id=p_order for update;
 c:=dtf_printer_slip_card(p_order);
 select * into e from dtf_printer_slip_events where request_id=p_request;
 if found then if e.order_id<>p_order or e.actor_id<>auth.uid() or e.kind<>p_kind or e.result<>p_result then raise exception 'رقم العملية مستخدم';end if;return;end if;
 if c->>'kind' is distinct from p_kind or p_kind='waiting' then raise exception 'تغيرت حالة الطلبية؛ حدّث القائمة';end if;
 insert into dtf_printer_slip_events(request_id,order_id,actor_id,kind,result) values(p_request,p_order,auth.uid(),p_kind,p_result);
end $$;
create function public.dtf_printer_pickup_destination(p_order uuid,p_destination text) returns void language plpgsql security definer set search_path=public as $$
begin
 if auth.uid() is null or not coalesce(dtf_is_staff_admin(),false) or p_destination is null or p_destination not in ('counter','box') then raise exception 'غير مسموح';end if;
 update dtf_orders set pickup_destination=p_destination where id=p_order and delivery_mode='pickup' and status not in ('delivered','cancelled','rejected','shipped');
 if not found then raise exception 'الطلبية غير متاحة';end if;
end $$;
revoke all on function public.dtf_printer_slip_access(uuid),public.dtf_printer_slip_card(uuid),public.dtf_printer_slips(),public.dtf_printer_slip_log(uuid,uuid,text,text),public.dtf_printer_pickup_destination(uuid,text) from public,anon,authenticated;
grant execute on function public.dtf_printer_slip_card(uuid),public.dtf_printer_slips(),public.dtf_printer_slip_log(uuid,uuid,text,text),public.dtf_printer_pickup_destination(uuid,text) to authenticated;
notify pgrst,'reload schema';
