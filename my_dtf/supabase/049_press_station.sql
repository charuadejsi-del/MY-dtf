-- 049: suivi précis de la presse. Les événements précédents restent intacts.
alter table public.dtf_order_items add column press_done integer not null default 0 check(press_done>=0 and press_done<=quantity and (press_required or press_done=0));
alter table public.dtf_press_events add column item_quantities jsonb;
-- Reconstituer uniquement les quantités historiquement certaines.
update public.dtf_order_items i set press_done=case when o.press_qty_done=o.press_qty_total then i.quantity else o.press_qty_done end
from public.dtf_orders o where i.order_id=o.id and i.press_required and o.press_qty_done>0
and (o.press_qty_done=o.press_qty_total or (select count(*) from public.dtf_order_items x where x.order_id=o.id and x.press_required)=1);
create index dtf_press_events_actor_date_idx on public.dtf_press_events(actor_id,created_at);
create index dtf_press_events_order_date_idx on public.dtf_press_events(order_id,created_at);
create or replace function public.dtf_press_station_queue() returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
 if auth.uid() is null or not coalesce(dtf_my_role()::text in ('presser','admin','manager'),false) then raise exception 'غير مسموح'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object(
 'id',o.id,'code',o.code,'service_id',o.service_id,'promised_at',o.promised_at,'status',o.status,
 'press_qty_done',o.press_qty_done,'press_qty_total',o.press_qty_total,'print_ready',o.press_released_at is not null,'received',o.press_received_at is not null,
 'received_at',o.press_received_at,'received_by_name',(select full_name from dtf_profiles where id=o.press_received_by),
 'released_at',o.press_released_at,'finished_at',case when o.press_qty_done=o.press_qty_total then (select max(created_at) from dtf_press_events where order_id=o.id) end,
 'legacy_unallocated',o.press_qty_done-coalesce((select sum(i.press_done) from dtf_order_items i where i.order_id=o.id and i.press_required),0),
 'items',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'product_name',i.product_name,'variant_name',i.variant_name,'quantity',i.quantity,'origin',i.origin,'press_done',i.press_done) order by i.id) from dtf_order_items i where i.order_id=o.id and i.press_required),'[]'::jsonb))
 order by o.promised_at nulls last,o.code)
 from dtf_orders o where o.order_type='products' and o.press_qty_total>0 and
 ((o.status in ('new','in_design','ready_to_print','printing','printed') and o.press_qty_done<o.press_qty_total)
 or (o.status in ('ready_pickup','delivered','shipped') and o.press_qty_done=o.press_qty_total and exists(select 1 from dtf_press_events e where e.order_id=o.id and e.created_at >= date_trunc('day',now() at time zone 'Africa/Algiers') at time zone 'Africa/Algiers')))),'[]'::jsonb);
end $$;
-- Un seul verrou sur la commande sérialise tous les postes. La requête est rejouable.
-- p_items: [{"id": "...","qty": 30,"expected": 0}], ou p_all=true avec total attendu.
create or replace function public.dtf_press_record(p_order uuid,p_request uuid,p_items jsonb,p_all boolean,p_expected integer) returns jsonb language plpgsql security definer set search_path=public as $$
declare o dtf_orders; olde dtf_press_events; x jsonb; i dtf_order_items; n integer; total integer:=0; mapped integer; payload jsonb; details jsonb:='[]'::jsonb; key_id uuid; seen uuid[]:='{}';
begin
 if auth.uid() is null or not coalesce(dtf_my_role()::text in ('presser','admin','manager'),false) then raise exception 'غير مسموح';end if;
 perform dtf_require_shift();
 if p_request is null or p_all is null then raise exception 'طلب غير صحيح';end if;
 select * into o from dtf_orders where id=p_order for update;
 if o.id is null then raise exception 'الطلبية غير موجودة';end if;
 payload:=jsonb_build_object('items',p_items,'all',p_all,'expected',p_expected);
 select * into olde from dtf_press_events where request_id=p_request;
 if found then
  if olde.order_id<>p_order or olde.actor_id<>auth.uid() or olde.item_quantities->'request' is distinct from payload then raise exception 'رقم العملية مستخدم';end if;
  return jsonb_build_object('id',o.id,'press_qty_done',o.press_qty_done,'status',o.status);
 end if;
 if o.order_type<>'products' or o.status<>'printed' or o.press_released_at is null or o.press_received_at is null or o.press_qty_total<=o.press_qty_done then raise exception 'يجب إنهاء الطباعة واستلام DTF أولاً';end if;
 select coalesce(sum(press_done),0) into mapped from dtf_order_items where order_id=o.id and press_required;
 if p_all then
  if p_expected is distinct from o.press_qty_done then raise exception 'تغيرت الكمية، حدّث الطلبية وأعد المحاولة';end if;
  total:=o.press_qty_total-o.press_qty_done;
  -- Une ancienne quantité multi-lignes non attribuée ne peut pas être ventilée rétrospectivement.
  if mapped=o.press_qty_done then
   select coalesce(jsonb_agg(jsonb_build_object('id',id,'qty',quantity-press_done) order by id),'[]') into details from dtf_order_items where order_id=o.id and press_required and press_done<quantity;
  end if;
  update dtf_order_items set press_done=quantity where order_id=o.id and press_required;
 else
  if mapped<>o.press_qty_done then raise exception 'توجد كمية قديمة غير موزعة على المنتجات؛ يلزم تأكيد جميع القطع المتبقية';end if;
  if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception 'حدد المنتجات والكميات';end if;
  for x in select value from jsonb_array_elements(p_items) loop
   key_id:=(x->>'id')::uuid;n:=(x->>'qty')::integer;
   if key_id is null or key_id=any(seen) or n is null or n<=0 then raise exception 'عدد القطع غير صحيح';end if;seen:=array_append(seen,key_id);
   select * into i from dtf_order_items where id=key_id and order_id=o.id and press_required;
   if i.id is null or (x->>'expected')::integer is distinct from i.press_done or n>i.quantity-i.press_done then raise exception 'تغيرت الكمية أو العدد غير صحيح؛ حدّث الطلبية';end if;
   update dtf_order_items set press_done=press_done+n where id=i.id;
   total:=total+n;details:=details||jsonb_build_array(jsonb_build_object('id',i.id,'qty',n));
  end loop;
 end if;
 if total<=0 or total>o.press_qty_total-o.press_qty_done then raise exception 'عدد القطع غير صحيح';end if;
 insert into dtf_press_events(order_id,actor_id,qty,request_id,item_quantities) values(o.id,auth.uid(),total,p_request,jsonb_build_object('request',payload,'items',details,'legacy_unallocated',mapped<>o.press_qty_done));
 update dtf_orders set press_qty_done=press_qty_done+total,status=case when press_qty_done+total=press_qty_total then 'ready_pickup'::dtf_order_status else status end where id=o.id returning * into o;
 return jsonb_build_object('id',o.id,'press_qty_done',o.press_qty_done,'status',o.status);
end $$;
-- Compatibilité anciens clients: une ligne ou la totalité uniquement, sans inventer une ventilation.
create or replace function public.dtf_press_done(p_order uuid,p_qty integer,p_request uuid) returns jsonb language plpgsql security definer set search_path=public as $$
declare o dtf_orders;i dtf_order_items;e dtf_press_events;ct integer;
begin
 if auth.uid() is null or not coalesce(dtf_my_role()::text in ('presser','admin','manager'),false) then raise exception 'غير مسموح';end if;perform dtf_require_shift();
 select * into o from dtf_orders where id=p_order for update;
 select * into e from dtf_press_events where request_id=p_request;
 if found then
 if e.order_id<>p_order or e.actor_id<>auth.uid() or e.qty is distinct from p_qty then raise exception 'رقم العملية مستخدم';end if;
 return jsonb_build_object('id',o.id,'press_qty_done',o.press_qty_done,'status',o.status);
 end if;
 if p_qty is null or p_qty<=0 or o.id is null then raise exception 'عدد القطع غير صحيح';end if;
 if p_qty=o.press_qty_total-o.press_qty_done then return dtf_press_record(p_order,p_request,null,true,o.press_qty_done);end if;
 select count(*) into ct from dtf_order_items where order_id=o.id and press_required and press_done<quantity;
 if ct<>1 then raise exception 'حدّث التطبيق لتسجيل الضغط لكل منتج';end if;
 select * into i from dtf_order_items where order_id=o.id and press_required and press_done<quantity;
 return dtf_press_record(p_order,p_request,jsonb_build_array(jsonb_build_object('id',i.id,'qty',p_qty,'expected',i.press_done)),false,null);
end $$;
create or replace function public.dtf_press_stats() returns jsonb language plpgsql stable security definer set search_path=public as $$
declare is_manager boolean;day_start timestamptz:=date_trunc('day',now() at time zone 'Africa/Algiers') at time zone 'Africa/Algiers';month_start timestamptz:=date_trunc('month',now() at time zone 'Africa/Algiers') at time zone 'Africa/Algiers';
begin
 if auth.uid() is null or not coalesce(dtf_my_role()::text in ('presser','admin','manager'),false) then raise exception 'غير مسموح';end if;
 is_manager:=dtf_my_role()::text in ('admin','manager');
 return jsonb_build_object('workers',coalesce((select jsonb_agg(to_jsonb(x) order by x.today desc,x.name) from (
 select p.id,p.full_name name,coalesce(sum(e.qty) filter(where e.created_at>=day_start),0) today,coalesce(sum(e.qty),0) as "month"
 from dtf_profiles p left join dtf_press_events e on e.actor_id=p.id and e.created_at>=month_start
 where (p.role::text='presser' or e.id is not null) and (is_manager or p.id=auth.uid()) group by p.id,p.full_name)x),'[]'::jsonb),
 'recent',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc,x.id desc) from (select e.id,o.code,p.full_name name,e.qty,e.created_at from dtf_press_events e join dtf_orders o on o.id=e.order_id join dtf_profiles p on p.id=e.actor_id where (is_manager or e.actor_id=auth.uid()) order by e.created_at desc,e.id desc limit 30)x),'[]'::jsonb));
end $$;
revoke all on function public.dtf_press_record(uuid,uuid,jsonb,boolean,integer),public.dtf_press_stats(),public.dtf_press_station_queue(),public.dtf_press_done(uuid,integer,uuid) from public,anon,authenticated;
grant execute on function public.dtf_press_record(uuid,uuid,jsonb,boolean,integer),public.dtf_press_stats(),public.dtf_press_station_queue(),public.dtf_press_done(uuid,integer,uuid) to authenticated;
notify pgrst,'reload schema';
