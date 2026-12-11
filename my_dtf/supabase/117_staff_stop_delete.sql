-- 117 — Arrêt / réactivation / suppression définitive d'un employé (admin + gérant).
-- Suppression = compte de connexion fermé à jamais (bloqué, sessions coupées, e-mail libéré),
-- mais le profil reste (nom) pour garder tout l'historique : commandes, présence, paie, trésorerie, qualité.
-- Le gérant n'agit pas sur un admin ; personne n'agit sur lui-même ; on ne touche jamais au dernier admin actif.

alter table public.dtf_profiles
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by uuid,
  add column if not exists stopped_at timestamptz,
  add column if not exists stopped_by uuid;

create table if not exists public.dtf_staff_log (
  id bigserial primary key,
  user_id uuid not null,
  action text not null check (action in ('stop','activate','delete')),
  actor_id uuid,
  user_name text,
  created_at timestamptz not null default now()
);
alter table public.dtf_staff_log enable row level security;
drop policy if exists "dtf staff log lecture" on public.dtf_staff_log;
create policy "dtf staff log lecture" on public.dtf_staff_log for select to authenticated using ((select dtf_is_staff_admin()));

create or replace function public.dtf_staff_guard(p_user uuid)
returns dtf_profiles language plpgsql security definer set search_path to 'public' as $$
declare t dtf_profiles; r dtf_role := dtf_my_role();
begin
  if r is null or r not in ('admin','manager') then raise exception 'غير مسموح'; end if;
  if p_user = auth.uid() then raise exception 'لا يمكنك إيقاف أو حذف حسابك أنت'; end if;
  select * into t from dtf_profiles where id = p_user for update;
  if t.id is null or t.role = 'client' then raise exception 'العامل غير موجود'; end if;
  if t.deleted_at is not null then raise exception 'هذا الحساب محذوف'; end if;
  if t.role = 'admin' and r <> 'admin' then raise exception 'المسيّر لا يستطيع إيقاف أو حذف المدير'; end if;
  if t.role = 'admin' and t.active and (select count(*) from dtf_profiles where role = 'admin' and active and deleted_at is null) <= 1 then
    raise exception 'لا يمكن إيقاف أو حذف آخر مدير';
  end if;
  return t;
end $$;

create or replace function public.dtf_staff_kill_sessions(p_user uuid)
returns void language sql security definer set search_path to 'public' as $$
  delete from auth.refresh_tokens where user_id = p_user::text;
  delete from auth.sessions where user_id = p_user;
$$;

create or replace function public.dtf_staff_set_active(p_user uuid, p_active boolean)
returns void language plpgsql security definer set search_path to 'public' as $$
declare t dtf_profiles;
begin
  t := dtf_staff_guard(p_user);
  if p_active then
    update dtf_profiles set active = true, stopped_at = null, stopped_by = null where id = p_user;
    update auth.users set banned_until = null where id = p_user;
  else
    update dtf_profiles set active = false, stopped_at = now(), stopped_by = auth.uid() where id = p_user;
    update auth.users set banned_until = 'infinity' where id = p_user;
    perform dtf_staff_kill_sessions(p_user);
  end if;
  insert into dtf_staff_log(user_id, action, actor_id, user_name) values (p_user, case when p_active then 'activate' else 'stop' end, auth.uid(), t.full_name);
end $$;

create or replace function public.dtf_staff_delete(p_user uuid, p_confirm_name text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare t dtf_profiles;
begin
  t := dtf_staff_guard(p_user);
  if trim(coalesce(p_confirm_name, '')) <> trim(t.full_name) then raise exception 'اكتب اسم العامل كما هو لتأكيد الحذف'; end if;
  update dtf_profiles set active = false, deleted_at = now(), deleted_by = auth.uid(),
    stopped_at = coalesce(stopped_at, now()), stopped_by = coalesce(stopped_by, auth.uid()) where id = p_user;
  perform dtf_staff_kill_sessions(p_user);
  delete from auth.identities where user_id = p_user;
  update auth.users set banned_until = 'infinity', email = 'deleted+' || p_user || '@deleted.mydtf.invalid',
    phone = null, encrypted_password = null, email_change = '', phone_change = '' where id = p_user;
  insert into dtf_staff_log(user_id, action, actor_id, user_name) values (p_user, 'delete', auth.uid(), t.full_name);
end $$;

revoke all on function public.dtf_staff_guard(uuid) from public, anon, authenticated;
revoke all on function public.dtf_staff_kill_sessions(uuid) from public, anon, authenticated;
revoke all on function public.dtf_staff_set_active(uuid, boolean) from public, anon;
revoke all on function public.dtf_staff_delete(uuid, text) from public, anon;
grant execute on function public.dtf_staff_set_active(uuid, boolean) to authenticated;
grant execute on function public.dtf_staff_delete(uuid, text) to authenticated;

-- Liste de l'équipe pour admin + gérant (sans les comptes supprimés).
create or replace function public.dtf_team_list()
returns table(id uuid, full_name text, role dtf_role, active boolean, phone text, stopped_at timestamptz)
language sql stable security definer set search_path to 'public' as $$
  select p.id, p.full_name, p.role, p.active, p.phone, p.stopped_at from dtf_profiles p
  where dtf_is_staff_admin() and p.role <> 'client' and p.deleted_at is null order by p.full_name
$$;
revoke all on function public.dtf_team_list() from public, anon;
grant execute on function public.dtf_team_list() to authenticated;
