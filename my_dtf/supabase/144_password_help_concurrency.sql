create or replace function public.dtf_password_help(p_contact text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare t text := lower(trim(coalesce(p_contact, ''))); d text; cid uuid; nm text;
begin
  if length(t) < 6 or length(t) > 120 then return; end if;
  d := regexp_replace(t, '[^0-9]', '', 'g');
  if position('@' in t) > 0 then
    select p.id, p.full_name into cid, nm from dtf_profiles p join auth.users u on u.id = p.id where lower(u.email) = t and p.role = 'client' and p.deleted_at is null limit 1;
  elsif length(d) >= 9 then
    select p.id, p.full_name into cid, nm from dtf_profiles p where p.role = 'client' and p.deleted_at is null and right(regexp_replace(coalesce(p.phone, ''), '[^0-9]', '', 'g'), 9) = right(d, 9) limit 1;
  end if;
  if cid is null then return; end if;
  -- Serialize accepted requests across clients so the shared quota and notification are atomic.
  perform pg_catalog.pg_advisory_xact_lock(144, 1);
  if (select count(*) from dtf_password_requests where created_at > now() - interval '10 minutes') >= 30 then return; end if;
  if exists (select 1 from dtf_password_requests where client_id = cid and status = 'pending' and created_at > now() - interval '15 minutes') then return; end if;
  insert into dtf_password_requests(client_id, contact) values (cid, left(trim(p_contact), 120));
  insert into dtf_notifications(user_id, title, body)
  select id, '🔑 ' || coalesce(nm, 'زبون') || ' يطلب كلمة سر جديدة', 'افتح صفحة الزبائن ← كلمة سر جديدة' from dtf_profiles where role in ('admin','manager') and active;
end $$;
