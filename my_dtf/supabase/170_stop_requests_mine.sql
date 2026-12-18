-- 170 — Lecture des demandes d'arrêt/annulation pour l'imprimeur/designer (RLS dtf_orders = admin/client seulement).
create or replace function public.dtf_stop_requests_mine()
returns table(id uuid, code bigint, stop_request_reason text, stop_requested_at timestamptz, printer_id uuid, designer_id uuid, status text)
language sql stable security definer set search_path to 'public' as $$
  select o.id, o.code::bigint, o.stop_request_reason, o.stop_requested_at, o.printer_id, o.designer_id, o.status::text
  from dtf_orders o
  where auth.uid() is not null and o.stop_requested_at is not null
    and o.status in ('in_design','ready_to_print','printing')
    and (dtf_my_role()::text in ('admin','manager') or o.printer_id = auth.uid() or o.designer_id = auth.uid())
  order by o.stop_requested_at
  limit 20
$$;
revoke execute on function public.dtf_stop_requests_mine() from public, anon;
grant execute on function public.dtf_stop_requests_mine() to authenticated;
