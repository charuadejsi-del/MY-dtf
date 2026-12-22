-- 203 — Présence des clients (« متصل الآن » / « آخر ظهور ») + état des comptes créés depuis Gmail.
-- Additif : nouvelle table + 2 fonctions. Ne stocke que l'heure du dernier signal et la plateforme (android/web).

create table if not exists public.dtf_client_presence (
  client_id    uuid primary key references public.dtf_profiles(id) on delete cascade,
  last_seen_at timestamptz not null default now(),
  platform     text not null check (platform in ('android','web')),
  app_version  text
);
alter table public.dtf_client_presence enable row level security;
revoke all on public.dtf_client_presence from anon, authenticated;

-- Signal envoyé par l'app / le site du client toutes les ~60 s tant qu'il est ouvert et visible.
create or replace function public.dtf_client_heartbeat(p_platform text, p_version text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then return; end if;
  if not exists (select 1 from public.dtf_profiles where id = v_uid and role = 'client') then return; end if;
  insert into public.dtf_client_presence as p (client_id, last_seen_at, platform, app_version)
  values (v_uid, now(), case when p_platform = 'android' then 'android' else 'web' end, left(p_version, 40))
  on conflict (client_id) do update
    set last_seen_at = excluded.last_seen_at, platform = excluded.platform, app_version = excluded.app_version
    where p.last_seen_at < now() - interval '20 seconds';
end $$;
revoke all on function public.dtf_client_heartbeat(text, text) from public, anon;
grant execute on function public.dtf_client_heartbeat(text, text) to authenticated;

-- Vue admin/manager : en ligne (signal < 2 min), dernier passage, compte Gmail activé ou non, fiche incomplète.
create or replace function public.dtf_admin_client_status()
returns table (client_id uuid, last_seen_at timestamptz, platform text, online boolean,
               gmail boolean, gmail_since timestamptz, activated boolean, incomplete boolean)
language sql stable security definer set search_path = '' as $$
  select p.id,
         pr.last_seen_at,
         pr.platform,
         coalesce(pr.last_seen_at > now() - interval '2 minutes', false),
         g.client_id is not null,
         g.since,
         not coalesce(p.must_change_password, false),
         ( coalesce(array_length(regexp_split_to_array(btrim(coalesce(p.full_name, '')), '\s+'), 1), 0) < 2
           or btrim(coalesce(p.full_name, '')) = ''
           or regexp_replace(regexp_replace(coalesce(p.phone, ''), '\D', '', 'g'), '^(00213|213)', '0') !~ '^0[5-7][0-9]{8}$'
           or btrim(coalesce(p.wilaya, '')) = '' or btrim(coalesce(p.commune, '')) = '' )
  from public.dtf_profiles p
  left join public.dtf_client_presence pr on pr.client_id = p.id
  left join (select o.client_id, min(o.created_at) as since
               from public.dtf_gmail_onboarding o
              where o.new_client and o.client_id is not null
              group by o.client_id) g on g.client_id = p.id
  where p.role = 'client' and public.dtf_is_staff_admin();
$$;
revoke all on function public.dtf_admin_client_status() from public, anon;
grant execute on function public.dtf_admin_client_status() to authenticated;
