-- 212 — Livraison par le livreur de l'atelier SANS compte : une ou plusieurs commandes du même client, un seul bon.
-- Additif : 2 colonnes, 1 RPC, et 3 fonctions recréées avec une condition en plus.
alter table public.dtf_orders add column if not exists own_driver_at timestamptz;
alter table public.dtf_orders add column if not exists own_driver_group uuid; -- commande principale du bon commun (null = bon seul)

create or replace function public.dtf_printer_own_driver(p_orders uuid[]) returns integer language plpgsql security definer set search_path = '' as $$
declare n integer := coalesce(cardinality(p_orders), 0); o public.dtf_orders; lead public.dtf_orders; k text;
begin
  perform nexus_access_private.require_for(auth.uid(), 'courier_assign');
  if auth.uid() is null or n not between 1 and 30 or (select count(distinct x) from unnest(p_orders) x) <> n then raise exception 'قائمة طلبيات غير صالحة'; end if;
  perform public.dtf_require_shift();
  perform 1 from public.dtf_orders where id = any(p_orders) order by id for update;
  select * into lead from public.dtf_orders where id = p_orders[1];
  if (select count(*) from public.dtf_orders where id = any(p_orders)) <> n then raise exception 'إحدى الطلبيات غير موجودة'; end if;
  for o in select * from public.dtf_orders where id = any(p_orders) order by code loop
    if not coalesce(public.dtf_is_staff_admin() or public.dtf_printer_slip_access(o.id), false) then raise exception 'غير مسموح'; end if;
    k := public.dtf_printer_slip_card(o.id)->>'kind';
    if k is distinct from 'waiting' then raise exception 'MD%: ليست بانتظار التوصيل', o.code; end if;
    if o.delivery_mode::text <> 'home' then raise exception 'MD%: ليست توصيلاً للمنزل', o.code; end if;
    if o.client_id is distinct from lead.client_id then raise exception 'MD%: زبون مختلف — لا يمكن جمعها في بون واحد', o.code; end if;
    if o.ship_creation_token is not null then raise exception 'MD%: إنشاء شحنة قيد التحقق', o.code; end if;
  end loop;
  update public.dtf_orders set own_driver_at = clock_timestamp(), own_driver_group = case when n > 1 then lead.id end where id = any(p_orders);
  insert into public.dtf_order_events(order_id, actor_id, from_status, to_status, note)
    select id, auth.uid(), status, status, 'سائق الورشة (بدون حساب)' || case when n > 1 then ' — بون واحد لـ ' || n || ' طلبيات' else '' end
      from public.dtf_orders where id = any(p_orders);
  return n;
end $$;
revoke all on function public.dtf_printer_own_driver(uuid[]) from public, anon;
grant execute on function public.dtf_printer_own_driver(uuid[]) to authenticated;

-- Une commande confiée au livreur sans compte n'est plus proposée pour un colis Yalidine.
create or replace function public.dtf_ship_blocker(o public.dtf_orders) returns text language sql stable set search_path = '' as $$
  select case
    when o.delivery_mode::text = 'pickup' then 'استلام من الورشة'
    when o.own_driver_at is not null then 'مسندة لسائق الورشة'
    when o.tracking_number is not null or o.courier_id is not null or lower(coalesce(o.carrier, '')) = 'livreur' then 'مرتبطة بالتوصيل بالفعل'
    when o.ship_creation_token is not null then 'إنشاء سابق قيد التحقق'
    when o.status::text not in ('printed', 'ready_pickup') then 'لم تكتمل الطباعة'
    when coalesce(o.press_qty_done, 0) < coalesce(o.press_qty_total, 0) or (o.order_type = 'products' and o.press_released_at is null) then 'الضغط لم يكتمل'
    when o.opt_cut and o.cut_done_at is null then 'القصّ لم ينتهِ'
  end
$$;
revoke all on function public.dtf_ship_blocker(public.dtf_orders) from public, anon, authenticated;

create or replace function public.dtf_printer_slip_card(p_order uuid)
 returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare o dtf_orders;k text;dest text;url text;ct bigint;
begin
 if not coalesce(dtf_printer_slip_access(p_order),false) then raise exception 'الطلبية غير متاحة أو لم تكتمل الطباعة';end if;
 select * into o from dtf_orders where id=p_order;
 dest:=coalesce(o.pickup_destination,case when o.order_source='counter' then 'counter' else 'box' end);
 k:=case when o.press_qty_done<o.press_qty_total then 'press' when o.delivery_mode='pickup' then dest
 when lower(coalesce(o.carrier,''))='livreur' or o.courier_id is not null or o.own_driver_at is not null then 'livreur'
 when lower(coalesce(o.carrier,'')) in ('yalidine','dhd','expedia') and o.tracking_number is not null then 'carrier' else 'waiting' end;
 if k='carrier' and lower(o.carrier)='yalidine' and o.ship_label_url ~* '^https://([a-z0-9-]+\.)*yalidine\.app/' then url:=o.ship_label_url;end if;
 select count(*) into ct from dtf_printer_slip_events e where e.order_id=o.id and e.kind=k;
 return dtf_slip_card(o.id)||case when k='press' then jsonb_build_object('press_items',coalesce((select jsonb_agg(jsonb_build_object('product_name',i.product_name,'variant_name',i.variant_name,'remaining',greatest(i.quantity-i.press_done,0)) order by i.id) from dtf_order_items i where i.order_id=o.id and i.press_required and i.quantity>i.press_done),'[]'::jsonb)) else '{}'::jsonb end ||case when o.order_type='products' then jsonb_build_object('items_unit',true,'order_type',o.order_type,'items',coalesce((select jsonb_agg(jsonb_build_object('product_name',i.product_name,'variant_name',i.variant_name,'quantity',i.quantity) order by i.id) from dtf_order_items i where i.order_id=o.id),'[]'::jsonb)) else '{}'::jsonb end||jsonb_build_object('kind',k,'parcel_lead',coalesce(o.ship_group,o.own_driver_group),'ship_credit',o.ship_credit,'parcel_codes',case when o.ship_group is not null then (select jsonb_agg(x.code order by x.code) from dtf_orders x where x.tracking_number=o.tracking_number) when o.own_driver_group is not null then (select jsonb_agg(x.code order by x.code) from dtf_orders x where x.own_driver_group=o.own_driver_group) end,'pickup_destination',dest,'label_url',url,'slip_count',ct,'press_remaining',o.press_qty_total-o.press_qty_done,'machine_id',o.machine_id,'creation_pending',o.ship_creation_token is not null,'couriers',case when k='waiting' and o.delivery_mode='home' and o.ship_creation_token is null then coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',full_name) order by full_name) from dtf_profiles where role::text='courier' and active),'[]'::jsonb) else '[]'::jsonb end);
end $function$;

create or replace function public.dtf_printer_slip_log(p_order uuid, p_request uuid, p_kind text, p_result text)
 returns void language plpgsql security definer set search_path to 'public' as $function$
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
 if p_kind='carrier' then insert into dtf_printer_slip_events(request_id,order_id,actor_id,kind,result) select gen_random_uuid(),x.id,auth.uid(),p_kind,p_result from dtf_orders x join dtf_orders l on l.id=p_order where l.ship_group is not null and x.tracking_number=l.tracking_number and x.id<>p_order; end if;
 if p_kind='livreur' then insert into dtf_printer_slip_events(request_id,order_id,actor_id,kind,result) select gen_random_uuid(),x.id,auth.uid(),p_kind,p_result from dtf_orders x join dtf_orders l on l.id=p_order where l.own_driver_group is not null and x.own_driver_group=l.own_driver_group and x.id<>p_order; end if;
end $function$;
