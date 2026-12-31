-- 200 · Orders whose files did not finish uploading ("ملف ناقص").
-- Read-only views. A single app order stays a draft (nexus_group_private.is_draft) until every file is
-- uploaded and dtf_submit_order_v2 runs; designers and machines never see it (dtf_work_orders already filters drafts).
-- These functions let the admin list such orders and let the client see a red reminder for his own.

create or replace function nexus_group_private.missing_file_orders(p_client uuid default null)
returns table(id uuid, code bigint, client_id uuid, created_at timestamptz, order_kind text, service_id text,
              files_total int, files_uploaded int, missing jsonb, last_upload_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select o.id, o.code, o.client_id, o.created_at, o.order_kind, o.service_id::text,
    cardinality(r.slots),
    (select count(*)::int from public.dtf_order_images i where i.order_id = o.id and i.id = any(r.slots)),
    coalesce((select jsonb_agg(r.payload->'files'->(s.pos::int-1)->>'name' order by s.pos)
              from unnest(r.slots) with ordinality s(slot, pos)
              where not exists (select 1 from public.dtf_order_images i where i.order_id = o.id and i.id = s.slot)), '[]'::jsonb),
    (select max(i.created_at) from public.dtf_order_images i where i.order_id = o.id)
  from nexus_group_private.single_order_requests r
  join public.dtf_orders o on o.id = r.order_id
  where r.submitted_at is null and o.status = 'new' and o.order_source = 'app'
    and (p_client is null or o.client_id = p_client)
  order by o.created_at desc
  limit 500;
$$;
revoke all on function nexus_group_private.missing_file_orders(uuid) from public, anon, authenticated;

-- Admin / manager: every order waiting for its files.
create or replace function public.dtf_missing_file_orders()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.dtf_is_staff_admin() then raise exception 'Réservé à l''administration' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', m.id, 'code', m.code, 'created_at', m.created_at, 'order_kind', m.order_kind, 'service_id', m.service_id,
      'files_total', m.files_total, 'files_uploaded', m.files_uploaded, 'missing', m.missing, 'last_upload_at', m.last_upload_at,
      'client_name', p.full_name, 'client_phone', p.phone) order by m.created_at desc)
    from nexus_group_private.missing_file_orders(null) m left join public.dtf_profiles p on p.id = m.client_id), '[]'::jsonb);
end $$;

-- Client: his own orders waiting for files (red reminder in the app and on the site).
create or replace function public.dtf_my_missing_file_orders()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null or public.dtf_my_role() is distinct from 'client' then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'code', m.code, 'created_at', m.created_at,
      'files_total', m.files_total, 'files_uploaded', m.files_uploaded) order by m.created_at desc)
    from nexus_group_private.missing_file_orders(u) m), '[]'::jsonb);
end $$;

revoke all on function public.dtf_missing_file_orders() from public, anon;
revoke all on function public.dtf_my_missing_file_orders() from public, anon;
grant execute on function public.dtf_missing_file_orders() to authenticated;
grant execute on function public.dtf_my_missing_file_orders() to authenticated;
notify pgrst, 'reload schema';
