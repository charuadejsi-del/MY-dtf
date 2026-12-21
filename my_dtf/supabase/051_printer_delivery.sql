-- 051: le poste d'impression choisit la livraison après production complète.
alter table public.dtf_orders add column ship_creation_token uuid,add column ship_creation_at timestamptz;
CREATE OR REPLACE FUNCTION public.dtf_courier_assign(p_order uuid, p_courier uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare o dtf_orders; fee numeric;
begin
  if auth.uid() is null or not coalesce(dtf_is_staff_admin() or (dtf_my_role()::text='printer' and p_courier is not null and dtf_printer_slip_access(p_order)),false) then raise exception 'غير مسموح'; end if;
  perform dtf_require_shift();
  select * into o from dtf_orders where id = p_order for update;
  if o.id is null then raise exception 'طلبية غير موجودة'; end if;
  if o.ship_creation_token is not null then raise exception 'إنشاء شحنة قيد التحقق؛ لا يمكن تغيير الموزع';end if;
  if dtf_my_role()::text='printer' and not coalesce(dtf_printer_slip_access(p_order),false) then raise exception 'غير مسموح';end if;
  if dtf_my_role()::text='printer' and (o.courier_id is not null or o.tracking_number is not null or o.press_qty_done<o.press_qty_total) then raise exception 'الطلبية مرتبطة بالتوصيل أو لم يكتمل الضغط';end if;
  if p_courier is null then
    if o.courier_state is distinct from 'assigned' then raise exception 'لا يمكن سحب الطلبية بعد أن استلمها الموزّع'; end if;
    update dtf_orders set courier_id = null, courier_state = null, courier_assigned_at = null, carrier = null,
           delivery_fee = case when (select default_carrier from dtf_ship_config where id = 1) = 'yalidine' then 0 else delivery_fee end
     where id = p_order;
    return dtf_courier_card(p_order);
  end if;
  if not exists (select 1 from dtf_profiles where id = p_courier and role = 'courier' and active) then raise exception 'موزّع غير موجود'; end if;
  if o.delivery_mode = 'pickup' then raise exception 'هذه طلبية استلام من الورشة'; end if;
  if o.delivery_mode = 'stopdesk' then raise exception 'طلبية المكتب (Stop desk) تُرسل عبر شركة التوصيل'; end if;
  if o.tracking_number is not null and o.carrier is distinct from 'livreur' then raise exception 'أُرسلت هذه الطلبية إلى شركة التوصيل'; end if;
  if o.status not in ('printed','ready_pickup') or coalesce(o.courier_state, 'failed') not in ('assigned', 'failed') then
    raise exception 'الطلبية يجب أن تكون مطبوعة وغير مسلّمة لموزّع آخر';
  end if;
  if o.press_qty_done<o.press_qty_total or (o.order_type='products' and o.press_released_at is null) then raise exception 'لم تكتمل الطلبية';end if;
  fee := case when (select default_carrier from dtf_ship_config where id = 1) = 'yalidine' then dtf_ship_fee_for(p_order) else o.delivery_fee end;
  update dtf_orders set courier_id = p_courier, courier_state = 'assigned', courier_assigned_at = now(),
         courier_picked_at = null, courier_arrived_at = null, courier_done_at = null, carrier = 'livreur', delivery_fee = coalesce(fee, 0)
   where id = p_order;
  insert into dtf_order_events (order_id, actor_id, from_status, to_status, note)
  values (p_order, auth.uid(), o.status, o.status, 'أُسندت للموزّع ' || (select full_name from dtf_profiles where id = p_courier)
    || case when coalesce(fee, 0) > 0 then ' — التوصيل ' || round(fee) || ' دج' else ' — توصيل مجاني' end);
  insert into dtf_notifications (user_id, order_id, title, body)
  values (p_courier, p_order, 'طلبية جديدة للتوصيل #' || o.code, coalesce(o.ship_commune, '') || ' · ' || coalesce(o.ship_name, ''));
  begin perform nexus_push_private.personal_event(p_courier, 'pro', 'courier_task'); exception when others then null; end;
  return dtf_courier_card(p_order);
end $function$;
CREATE OR REPLACE FUNCTION public.dtf_printer_slip_card(p_order uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
 return dtf_slip_card(o.id)||jsonb_build_object('kind',k,'pickup_destination',dest,'label_url',url,'slip_count',ct,'press_remaining',o.press_qty_total-o.press_qty_done,'machine_id',o.machine_id,'creation_pending',o.ship_creation_token is not null,'couriers',case when k='waiting' and o.delivery_mode='home' and o.ship_creation_token is null then coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',full_name) order by full_name) from dtf_profiles where role::text='courier' and active),'[]'::jsonb) else '[]'::jsonb end);
end $function$;
-- Le service seul acquiert un verrou durable avant l'appel externe. Aucune relance
-- automatique après une réponse ambiguë; le manager doit vérifier le transporteur.
create function public.dtf_ship_create_claim(p_order uuid,p_actor uuid,p_token uuid) returns void language plpgsql security definer set search_path=public as $$
declare o dtf_orders;r text;
begin
 select role::text into r from dtf_profiles where id=p_actor and active;
 select * into o from dtf_orders where id=p_order for update;
 if p_token is null or o.id is null or not coalesce(r in ('admin','manager') or (r='printer' and (o.printer_id=p_actor or (o.printer_id is null and exists(select 1 from dtf_machines m where m.id=o.machine_id and m.active and m.assigned_operator_id=p_actor)))),false) then raise exception 'غير مسموح';end if;
 if o.status not in ('printed','ready_pickup') or o.delivery_mode='pickup' or o.press_qty_done<o.press_qty_total or (o.order_type='products' and o.press_released_at is null) then raise exception 'الطلبية ليست جاهزة للتوصيل';end if;
 if o.tracking_number is not null or o.courier_id is not null or lower(coalesce(o.carrier,''))='livreur' then raise exception 'الطلبية مرتبطة بالتوصيل بالفعل';end if;
 if o.ship_creation_token is not null then raise exception 'إنشاء سابق قيد التحقق؛ راجع شركة التوصيل قبل إعادة المحاولة';end if;
 update dtf_orders set ship_creation_token=p_token,ship_creation_at=now() where id=p_order;
 insert into dtf_order_events(order_id,actor_id,from_status,to_status,note) values(p_order,p_actor,o.status,o.status,'طلب إنشاء شحنة');
end $$;
create function public.dtf_ship_create_guard() returns trigger language plpgsql set search_path=public as $$
begin
 if old.ship_creation_token is not null and (new.courier_id is distinct from old.courier_id or (new.carrier='livreur' and old.carrier is distinct from new.carrier)) then raise exception 'إنشاء شحنة قيد التحقق';end if;
 if old.ship_creation_token is not null and new.tracking_number is not null and new.tracking_number is distinct from old.tracking_number then new.ship_creation_token=null;new.ship_creation_at=null;end if;
 return new;
end $$;
create trigger dtf_ship_create_guard before update on public.dtf_orders for each row execute function public.dtf_ship_create_guard();
create function public.dtf_ship_create_reset(p_order uuid) returns void language plpgsql security definer set search_path=public as $$
declare o dtf_orders;
begin
 if auth.uid() is null or not coalesce(dtf_is_staff_admin(),false) then raise exception 'غير مسموح';end if;
 select * into o from dtf_orders where id=p_order for update;
 if o.ship_creation_token is null or o.tracking_number is not null or o.ship_creation_at>now()-interval '10 minutes' then raise exception 'لا يمكن إعادة المحاولة الآن';end if;
 update dtf_orders set ship_creation_token=null,ship_creation_at=null where id=p_order;
 insert into dtf_order_events(order_id,actor_id,from_status,to_status,note) values(p_order,auth.uid(),o.status,o.status,'أكد المدير عدم وجود الشحنة لدى الناقل وأعاد فتح المحاولة');
end $$;
revoke all on function public.dtf_ship_create_claim(uuid,uuid,uuid),public.dtf_ship_create_guard(),public.dtf_ship_create_reset(uuid) from public,anon,authenticated;
grant execute on function public.dtf_ship_create_claim(uuid,uuid,uuid) to service_role;
grant execute on function public.dtf_ship_create_reset(uuid) to authenticated;
notify pgrst,'reload schema';
