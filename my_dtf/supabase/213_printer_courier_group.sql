-- 213 — Poste imprimeur : confier plusieurs commandes du même client/adresse à un livreur avec compte, un seul bon.
-- Réutilise dtf_courier_assign pour chaque commande (mêmes contrôles), puis relie les commandes (own_driver_group) ; la livraison n'est comptée qu'une fois.
create or replace function public.dtf_printer_courier_group(p_orders uuid[], p_courier uuid) returns integer language plpgsql security definer set search_path = '' as $$
declare n integer := coalesce(cardinality(p_orders), 0); lead public.dtf_orders; o public.dtf_orders; i uuid;
begin
  if auth.uid() is null or n not between 1 and 30 or (select count(distinct x) from unnest(p_orders) x) <> n or p_courier is null then raise exception 'قائمة طلبيات غير صالحة'; end if;
  select * into lead from public.dtf_orders where id = p_orders[1];
  if lead.id is null then raise exception 'الطلبية غير موجودة'; end if;
  for o in select * from public.dtf_orders where id = any(p_orders) loop
    if o.client_id is distinct from lead.client_id or public.dtf_ship_dest_key(o) is distinct from public.dtf_ship_dest_key(lead) then raise exception 'MD%: زبون أو عنوان مختلف — لا يمكن جمعها في بون واحد', o.code; end if;
  end loop;
  foreach i in array p_orders loop perform public.dtf_courier_assign(i, p_courier); end loop;
  if n > 1 then
    update public.dtf_orders set own_driver_group = lead.id where id = any(p_orders);
    update public.dtf_orders set delivery_fee = 0 where id = any(p_orders) and id <> lead.id;
    insert into public.dtf_order_events(order_id, actor_id, from_status, to_status, note)
      select id, auth.uid(), status, status, 'بون واحد لـ ' || n || ' طلبيات — التوصيل يُحسب مرة واحدة على الطلبية الأولى' from public.dtf_orders where id = any(p_orders);
  end if;
  return n;
end $$;
revoke all on function public.dtf_printer_courier_group(uuid[], uuid) from public, anon;
grant execute on function public.dtf_printer_courier_group(uuid[], uuid) to authenticated;
