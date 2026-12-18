-- 168 — Fichiers R2 des commandes annulées/refusées : suppression immédiate.
-- Le programme Windows / site admin (personnel connecté) appelle DELETE /file du Worker
-- pour chaque clé renvoyée par dtf_r2_cancelled_keys() ; le Worker vérifie dtf_r2_can_delete.

create or replace function public.dtf_r2_can_delete(p_key text)
returns boolean language sql stable security definer set search_path to '' as $function$
 select coalesce(auth.uid() is not null and public.dtf_my_role()::text in ('admin','manager','designer','printer') and (
  exists(
   select 1 from public.dtf_order_images i join nexus_relay_private.verified_files v on v.image_id=i.id and v.pc_path=i.pc_path and v.pc_host=i.pc_host and v.size_bytes=i.file_size
   where i.storage_path=p_key and i.storage='r2' and i.relay_state='done' and i.pc_deleted_at is null and public.dtf_can_see_order(i.order_id)
   and not exists(select 1 from public.dtf_orders o where o.id=i.order_id and o.order_source='counter' and o.needs_design and o.status in ('new','in_design')))
  or exists(
   select 1 from public.dtf_order_images i join public.dtf_orders o on o.id=i.order_id
   where i.storage_path=p_key and i.storage='r2' and i.r2_deleted_at is null
   and o.status::text in ('cancelled','rejected') and public.dtf_can_see_order(i.order_id))
 ),false)
$function$;

-- Clés R2 encore présentes pour des commandes annulées/refusées (visibles par l'appelant).
create or replace function public.dtf_r2_cancelled_keys()
returns setof text language sql stable security definer set search_path to '' as $function$
 select i.storage_path from public.dtf_order_images i join public.dtf_orders o on o.id=i.order_id
 where auth.uid() is not null and public.dtf_my_role()::text in ('admin','manager','designer','printer')
   and i.storage='r2' and i.r2_deleted_at is null and i.storage_path is not null
   and o.status::text in ('cancelled','rejected') and public.dtf_can_see_order(i.order_id)
 limit 200
$function$;

revoke execute on function public.dtf_r2_cancelled_keys() from public, anon;
grant execute on function public.dtf_r2_cancelled_keys() to authenticated;
