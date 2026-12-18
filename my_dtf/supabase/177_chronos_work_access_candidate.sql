-- 177: separate existing PIN-based production authorization from attendance.
-- No legacy attendance rows can be created; ZKTeco is the sole payroll time source.
-- An authenticated staff PIN grants permission for the current local day only.
-- The compatibility return value is not a stored attendance record; its times are
-- NULL unless there is a genuine current ZKTeco session. Machine logic is unchanged.
create table nexus_chronos_private.work_access (
 worker_id uuid primary key references public.dtf_profiles(id),
 access_day date not null,
 granted_at timestamptz not null default now(),
 id bigint generated always as identity unique
);
alter table nexus_chronos_private.work_access enable row level security;
revoke all on nexus_chronos_private.work_access from public,anon,authenticated;
create or replace function nexus_chronos_private.current_device_session(p_user uuid)
returns nexus_chronos_private.sessions language sql stable security definer set search_path='' as $$
 select s.* from nexus_chronos_private.sessions s
 join nexus_chronos_private.pin_links l on l.id=(nexus_chronos_private.link_at(s.device_serial,s.pin,s.work_day)).id and l.worker_id=p_user
 join nexus_chronos_private.events e on e.id=s.in_event
 where s.worker_id=p_user and s.state='open' and s.in_at<=now() and s.in_at>now()-interval '12 hours'
 and e.source='adms' and not e.ignored
 and e.device_serial=s.device_serial and e.pin=s.pin and e.punched_at=s.in_at
 and exists(select 1 from public.dtf_profiles p where p.id=p_user and p.active and p.role::text<>'client')
 order by s.in_at desc limit 1;
$$;
create or replace function nexus_chronos_private.work_allowed(p_user uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select p_user is not null and exists(select 1 from public.dtf_profiles p where p.id=p_user and p.active and p.role::text<>'client')
 and (exists(select 1 from nexus_chronos_private.work_access a where a.worker_id=p_user and a.access_day=public.dtf_today())
 or (nexus_chronos_private.current_device_session(p_user)).id is not null);
$$;
revoke all on function nexus_chronos_private.current_device_session(uuid),nexus_chronos_private.work_allowed(uuid) from public,anon,authenticated;
create or replace function public.dtf_require_shift()
returns void language plpgsql stable security definer set search_path='' as $$
begin
 if public.dtf_my_role()::text in ('manager','designer','printer','counter','presser') and not nexus_chronos_private.work_allowed(auth.uid()) then
 raise exception 'افتح صلاحية العمل برمزك أو ببصمة دخول ZKTeco';end if;
end $$;
create or replace function public.dtf_clock_in(p_pin text)
returns public.dtf_attendance language plpgsql security definer set search_path='' as $$
declare a public.dtf_attendance; s nexus_chronos_private.sessions; access_id bigint;
begin
 if not nexus_security_private.staff_pin_guard(p_pin) then return null;end if;
 insert into nexus_chronos_private.work_access(worker_id,access_day) values(auth.uid(),public.dtf_today())
 on conflict(worker_id) do update set access_day=excluded.access_day,granted_at=now()
 returning id into access_id;
 s:=nexus_chronos_private.current_device_session(auth.uid());
 a.id:=access_id;a.user_id:=auth.uid();a.work_date:=public.dtf_today();a.clock_in:=s.in_at;a.auto_closed:=false;
 return a;
end $$;
create or replace function public.dtf_clock_out(p_pin text)
returns public.dtf_attendance language plpgsql security definer set search_path='' as $$
declare a public.dtf_attendance;
begin
 if not nexus_security_private.staff_pin_guard(p_pin) then return null;end if;
 -- Close access, not a work session. Fingerprint exit is recorded on the device only.
 delete from nexus_chronos_private.work_access where worker_id=auth.uid() returning id into a.id;
 a.user_id:=auth.uid();a.work_date:=public.dtf_today();a.auto_closed:=false;
 return a;
end $$;
create or replace function public.dtf_close_forgotten()
returns void language plpgsql security definer set search_path='' as $$begin return;end $$;
create or replace function public.dtf_pin_status()
returns table(has_pin boolean,clocked_in boolean,since timestamptz,work_end time)
language plpgsql security definer set search_path='' as $$
declare s nexus_chronos_private.sessions;
begin
 s:=nexus_chronos_private.current_device_session(auth.uid());
 return query select exists(select 1 from public.dtf_staff_pins where user_id=auth.uid()),
 nexus_chronos_private.work_allowed(auth.uid()),s.in_at,(select work_end_time from public.dtf_settings where id=1);
end $$;
-- Legacy read helper never returns a synthetic work shift; preserve the signature.
create or replace function public.dtf_open_shift(p_user uuid)
returns public.dtf_attendance language sql stable security definer set search_path='' as $$
 select null::public.dtf_attendance;
$$;
create or replace function nexus_chronos_private.reject_legacy_time()
returns trigger language plpgsql security definer set search_path='' as $$
begin raise exception 'chronos_device_only' using errcode='22023';end $$;
revoke all on function nexus_chronos_private.reject_legacy_time() from public,anon,authenticated;
create trigger chronos_stop_old_attendance before insert or update on public.dtf_attendance
for each statement execute function nexus_chronos_private.reject_legacy_time();
revoke insert,update,delete on public.dtf_attendance from anon,authenticated;
-- Preserve the explicit operational/financial distinction in a separate readiness field.
-- Do not switch the foundation config: existing link-management RPCs depend on LEGACY/SHADOW.
-- New payroll preview already uses ZKTeco exclusively; no legacy fallback exists.

-- Self-service and manager attendance use actual device sessions, never the legacy table.
create or replace function public.chronos_account_attendance(p_from date,p_to date)
returns setof public.dtf_attendance language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid();r text:=public.dtf_my_role()::text;
begin
 if u is null or r is null or r='client' then raise exception 'not_authorized' using errcode='42501';end if;
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>30 or p_to>public.dtf_today() then raise exception 'invalid_period' using errcode='22023';end if;
 return query select s.id,s.worker_id,s.work_day,s.in_at,
 case when s.state='closed' and o.source in ('adms','historical') and not o.ignored then s.out_at else null end,
 (s.state='anomaly' or (s.state='open' and s.in_at<now()-interval '12 hours'))::boolean
 from nexus_chronos_private.sessions s
 join nexus_chronos_private.pin_links l on l.id=(nexus_chronos_private.link_at(s.device_serial,s.pin,s.work_day)).id and l.worker_id=s.worker_id
 join nexus_chronos_private.events i on i.id=s.in_event and i.source in ('adms','historical') and not i.ignored
 left join nexus_chronos_private.events o on o.id=s.out_event
 where s.worker_id is not null and (s.worker_id=u or r in ('admin','manager'))
 and s.work_day between p_from and p_to and s.in_at<=now()
 order by s.in_at desc;
end $$;
revoke all on function public.chronos_account_attendance(date,date) from public,anon;
grant execute on function public.chronos_account_attendance(date,date) to authenticated;
