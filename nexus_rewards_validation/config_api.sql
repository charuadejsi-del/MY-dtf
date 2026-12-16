begin;
create function public.dtf_rewards_admin_config() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or not exists(select 1 from public.dtf_profiles p where p.id=u and p.active and p.role::text='admin') then raise exception 'Forbidden' using errcode='42501';end if;
 return (select to_jsonb(s)||jsonb_build_object('enabled',c.enabled) from nexus_rewards_private.control c join nexus_rewards_private.settings s on s.version=c.settings_version where singleton);
end $$;
revoke all on function public.dtf_rewards_admin_config() from public,anon,authenticated;
grant execute on function public.dtf_rewards_admin_config() to authenticated;
commit;
