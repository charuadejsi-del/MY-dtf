-- 054: extend only the existing scoped slip card; prices only for workshop pickup.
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
 return dtf_slip_card(o.id)||case when k='counter' then jsonb_build_object('total',coalesce(o.print_amount,0)+coalesce(o.delivery_fee,0),'paid',coalesce(o.amount_paid,0),'remaining',greatest(coalesce(o.print_amount,0)+coalesce(o.delivery_fee,0)-coalesce(o.amount_paid,0),0),'price_per_meter',o.price_per_meter) else '{}'::jsonb end || case when k='press' then jsonb_build_object('press_items',coalesce((select jsonb_agg(jsonb_build_object('product_name',i.product_name,'variant_name',i.variant_name,'remaining',greatest(i.quantity-i.press_done,0)) order by i.id) from dtf_order_items i where i.order_id=o.id and i.press_required and i.quantity>i.press_done),'[]'::jsonb)) else '{}'::jsonb end ||jsonb_build_object('kind',k,'pickup_destination',dest,'label_url',url,'slip_count',ct,'press_remaining',o.press_qty_total-o.press_qty_done,'machine_id',o.machine_id,'creation_pending',o.ship_creation_token is not null,'couriers',case when k='waiting' and o.delivery_mode='home' and o.ship_creation_token is null then coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',full_name) order by full_name) from dtf_profiles where role::text='courier' and active),'[]'::jsonb) else '[]'::jsonb end);
end $function$;
revoke all on function public.dtf_printer_slip_card(uuid) from public,anon,authenticated;
grant execute on function public.dtf_printer_slip_card(uuid) to authenticated;
notify pgrst,'reload schema';
