-- 231 : bon du client réimprimable depuis la fiche commande, pour toutes les commandes et à toute étape.
-- Lecture seule. Mêmes rôles que le comptoir (admin, gérant, comptoir).
create or replace function public.dtf_order_bon(p_order uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$
declare r jsonb;
begin
  if not dtf_is_counter() then raise exception 'غير مسموح'; end if;
  select dtf_counter_card(o.id) || jsonb_build_object(
    'order_kind', o.order_kind, 'ship_name', o.ship_name, 'ship_phone', o.ship_phone,
    'ship_wilaya', o.ship_wilaya, 'ship_commune', o.ship_commune, 'ship_address', o.ship_address)
  into r from dtf_orders o where o.id = p_order;
  if r is null then raise exception 'الطلبية غير موجودة'; end if;
  return r;
end $$;
revoke all on function public.dtf_order_bon(uuid) from public, anon;
grant execute on function public.dtf_order_bon(uuid) to authenticated;
