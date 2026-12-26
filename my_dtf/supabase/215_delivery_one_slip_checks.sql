-- 215 — Un seul bon de livraison : mêmes contrôles pour « سائقي » que pour Yalidine et le livreur.
-- « سائقي » (livreur de l'atelier sans compte) : même client ET même adresse, découpe terminée, produits libérés,
-- et la livraison est comptée une seule fois, sur la première commande (comme pour le livreur avec compte).
-- Livreur avec compte : refus si la découpe n'est pas terminée.
-- Additif : 1 fonction recréée, 1 condition ajoutée dans une autre. Aucune commande existante n'est modifiée.

create or replace function public.dtf_printer_own_driver(p_orders uuid[]) returns integer language plpgsql security definer set search_path = '' as $$
declare n integer := coalesce(cardinality(p_orders), 0); o public.dtf_orders; lead public.dtf_orders; k text; fee numeric;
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
    if o.client_id is distinct from lead.client_id or public.dtf_ship_dest_key(o) is distinct from public.dtf_ship_dest_key(lead) then
      raise exception 'MD%: زبون أو عنوان مختلف — لا يمكن جمعها في بون واحد', o.code; end if;
    if o.ship_creation_token is not null then raise exception 'MD%: إنشاء شحنة قيد التحقق', o.code; end if;
    if o.order_type = 'products' and o.press_released_at is null then raise exception 'MD%: الضغط لم يكتمل', o.code; end if;
    if o.opt_cut and o.cut_done_at is null then raise exception 'MD%: القصّ لم ينتهِ', o.code; end if;
  end loop;
  fee := case when (select default_carrier from public.dtf_ship_config where id = 1) = 'yalidine' then public.dtf_ship_fee_for(lead.id) else lead.delivery_fee end;
  update public.dtf_orders set own_driver_at = clock_timestamp(), own_driver_group = case when n > 1 then lead.id end,
         delivery_fee = case when id = lead.id then coalesce(fee, 0) else 0 end
   where id = any(p_orders);
  insert into public.dtf_order_events(order_id, actor_id, from_status, to_status, note)
    select id, auth.uid(), status, status, 'سائق الورشة (بدون حساب)' || case when n > 1 then ' — بون واحد لـ ' || n || ' طلبيات' else '' end
           || case when id = lead.id then case when coalesce(fee, 0) > 0 then ' — التوصيل ' || round(fee) || ' دج' else ' — توصيل مجاني' end else ' — التوصيل محسوب على MD' || lead.code end
      from public.dtf_orders where id = any(p_orders);
  return n;
end $$;
revoke all on function public.dtf_printer_own_driver(uuid[]) from public, anon;
grant execute on function public.dtf_printer_own_driver(uuid[]) to authenticated;

do $mig$
declare src text; anchor text := $a$then raise exception 'لم تكتمل الطلبية';end if;$a$;
begin
  src := pg_get_functiondef('public.dtf_courier_assign(uuid,uuid)'::regprocedure);
  if position('القصّ لم ينتهِ' in src) = 0 then
    if position(anchor in src) = 0 then raise exception 'dtf_courier_assign: motif introuvable'; end if;
    src := replace(src, anchor, anchor || $b$
  if o.opt_cut and o.cut_done_at is null then raise exception 'القصّ لم ينتهِ';end if;$b$);
    execute src;
  end if;
end $mig$;
