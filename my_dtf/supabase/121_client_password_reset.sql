-- 121 — Mot de passe client oublié : mot de passe temporaire (admin/gérant, après empreinte), demande « نسيت كلمة السر؟ », changement obligatoire.
-- Le mot de passe du client n'est jamais stocké en clair : seul le temporaire est affiché une fois à l'admin.

alter table public.dtf_profiles
  add column if not exists must_change_password boolean not null default false,
  add column if not exists temp_pw_expires_at timestamptz;

create table if not exists public.dtf_password_resets (
  id bigserial primary key, client_id uuid not null, actor_id uuid, created_at timestamptz not null default now()
);
create table if not exists public.dtf_password_requests (
  id bigserial primary key, client_id uuid not null, contact text, status text not null default 'pending' check (status in ('pending','done')),
  created_at timestamptz not null default now(), handled_by uuid, handled_at timestamptz
);
alter table public.dtf_password_resets enable row level security;
alter table public.dtf_password_requests enable row level security;

-- Appelée par la fonction serveur dtf-admin (au nom de l'admin/gérant) juste avant de changer le mot de passe.
create or replace function public.dtf_password_reset_prepare(p_client uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare c dtf_profiles;
begin
  if not dtf_is_staff_admin() then raise exception 'خاص بالمدير والمسيّر'; end if;
  select * into c from dtf_profiles where id = p_client;
  if c.id is null or c.role <> 'client' then raise exception 'الزبون غير موجود'; end if;
  if c.deleted_at is not null then raise exception 'هذا الحساب محذوف'; end if;
  update dtf_profiles set must_change_password = true, temp_pw_expires_at = now() + interval '24 hours' where id = p_client;
  insert into dtf_password_resets(client_id, actor_id) values (p_client, auth.uid());
  update dtf_password_requests set status = 'done', handled_by = auth.uid(), handled_at = now() where client_id = p_client and status = 'pending';
  return jsonb_build_object('name', c.full_name, 'phone', c.phone);
end $$;

-- Le client a choisi son nouveau mot de passe.
create or replace function public.dtf_password_changed()
returns void language sql security definer set search_path to 'public' as $$
  update dtf_profiles set must_change_password = false, temp_pw_expires_at = null where id = auth.uid();
$$;

-- « نسيت كلمة السر؟ » : accessible sans connexion. Réponse toujours identique (on ne révèle pas si le compte existe).
create or replace function public.dtf_password_help(p_contact text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare t text := lower(trim(coalesce(p_contact, ''))); d text; cid uuid; nm text;
begin
  if length(t) < 6 or length(t) > 120 then return; end if;
  if (select count(*) from dtf_password_requests where created_at > now() - interval '10 minutes') > 30 then return; end if;
  d := regexp_replace(t, '[^0-9]', '', 'g');
  if position('@' in t) > 0 then
    select p.id, p.full_name into cid, nm from dtf_profiles p join auth.users u on u.id = p.id where lower(u.email) = t and p.role = 'client' and p.deleted_at is null limit 1;
  elsif length(d) >= 9 then
    select p.id, p.full_name into cid, nm from dtf_profiles p where p.role = 'client' and p.deleted_at is null and right(regexp_replace(coalesce(p.phone, ''), '[^0-9]', '', 'g'), 9) = right(d, 9) limit 1;
  end if;
  if cid is null then return; end if;
  if exists (select 1 from dtf_password_requests where client_id = cid and status = 'pending' and created_at > now() - interval '15 minutes') then return; end if;
  insert into dtf_password_requests(client_id, contact) values (cid, left(trim(p_contact), 120));
  insert into dtf_notifications(user_id, title, body)
  select id, '🔑 ' || coalesce(nm, 'زبون') || ' يطلب كلمة سر جديدة', 'افتح صفحة الزبائن ← كلمة سر جديدة' from dtf_profiles where role in ('admin','manager') and active;
end $$;

create or replace function public.dtf_password_requests_list()
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not dtf_is_staff_admin() then raise exception 'غير مسموح'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'client_id', r.client_id, 'name', p.full_name, 'phone', p.phone, 'client_code', p.client_code, 'created_at', r.created_at) order by r.created_at desc)
    from dtf_password_requests r join dtf_profiles p on p.id = r.client_id where r.status = 'pending'), '[]'::jsonb);
end $$;

-- Un mot de passe temporaire non utilisé après 24 h est remplacé par un mot de passe aléatoire inconnu.
create or replace function public.dtf_expire_temp_passwords()
returns int language plpgsql security definer set search_path to 'public' as $$
declare n int := 0; r record;
begin
  for r in select id from dtf_profiles where must_change_password and temp_pw_expires_at < now() loop
    update auth.users set encrypted_password = extensions.crypt(encode(extensions.gen_random_bytes(24), 'hex'), extensions.gen_salt('bf')) where id = r.id;
    update dtf_profiles set temp_pw_expires_at = null where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;
select cron.schedule('dtf-expire-temp-passwords', '7 * * * *', 'select public.dtf_expire_temp_passwords()')
where not exists (select 1 from cron.job where jobname = 'dtf-expire-temp-passwords');

revoke all on function public.dtf_password_reset_prepare(uuid) from public, anon;
revoke all on function public.dtf_password_changed() from public, anon;
revoke all on function public.dtf_password_help(text) from public;
revoke all on function public.dtf_password_requests_list() from public, anon;
revoke all on function public.dtf_expire_temp_passwords() from public, anon, authenticated;
grant execute on function public.dtf_password_reset_prepare(uuid) to authenticated;
grant execute on function public.dtf_password_changed() to authenticated;
grant execute on function public.dtf_password_help(text) to anon, authenticated;
grant execute on function public.dtf_password_requests_list() to authenticated;
