-- 174 — Chronos professional directory and non-posting ZKTeco estimates.
-- Additive only. No auth identity changes, no new financial ledger, no payroll source change.
create table nexus_chronos_private.personnel (
 id uuid primary key,
 full_name text not null check(length(trim(full_name)) between 1 and 80),
 job text not null default '' check(length(job)<=80),
 active boolean not null default true,
 created_by uuid not null,
 created_at timestamptz not null default now()
);
create table nexus_chronos_private.personnel_estimate_rates (
 personnel_id uuid not null references nexus_chronos_private.personnel(id),
 effective date not null,
 rate bigint not null check(rate between 1 and 10000000000),
 actor uuid not null,
 at timestamptz not null default now(),
 primary key(personnel_id,effective)
);
create table nexus_chronos_private.personnel_links (
 link_id bigint primary key references nexus_chronos_private.pin_links(id),
 personnel_id uuid not null references nexus_chronos_private.personnel(id),
 actor uuid not null,
 at timestamptz not null default now(),
 released_at timestamptz,
 released_by uuid,
 release_reason text,
 check ((released_at is null and released_by is null and release_reason is null) or (released_at is not null and released_by is not null and length(trim(release_reason)) between 3 and 200))
);
create index chronos_personnel_links_person on nexus_chronos_private.personnel_links(personnel_id);
alter table nexus_chronos_private.personnel enable row level security;
alter table nexus_chronos_private.personnel_estimate_rates enable row level security;
alter table nexus_chronos_private.personnel_links enable row level security;
revoke all on nexus_chronos_private.personnel,nexus_chronos_private.personnel_estimate_rates,nexus_chronos_private.personnel_links from public,anon,authenticated;

create or replace function nexus_chronos_private.personnel_guard()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (new.worker_id,new.label) is distinct from (old.worker_id,old.label)
    and exists(select 1 from nexus_chronos_private.personnel_links m join nexus_chronos_private.personnel p on p.id=m.personnel_id where m.link_id=old.id and m.released_at is null and (new.worker_id is not null or new.label is distinct from p.full_name))
 then raise exception 'personnel_link_managed' using errcode='22023'; end if;
 return new;
end $$;
revoke all on function nexus_chronos_private.personnel_guard() from public,anon,authenticated;
create trigger chronos_personnel_link_guard before update of worker_id,label on nexus_chronos_private.pin_links
for each row execute function nexus_chronos_private.personnel_guard();

create or replace function public.chronos_personnel_attach(p_personnel uuid,p_serial text,p_pin text)
returns bigint language plpgsql security definer set search_path='' as $$
declare v_person nexus_chronos_private.personnel; v_link nexus_chronos_private.pin_links; v_existing uuid; v_id bigint;
begin
 perform nexus_chronos_private.require_admin();
 if (select mode from nexus_chronos_private.config limit 1) not in ('LEGACY','SHADOW') then raise exception 'link_mode_locked' using errcode='42501'; end if;
 select * into v_person from nexus_chronos_private.personnel where id=p_personnel and active for update;
 if not found then raise exception 'personnel_invalid' using errcode='22023'; end if;
 if coalesce(p_serial,'') !~ '^[A-Za-z0-9]{6,32}$' or coalesce(p_pin,'') !~ '^[0-9A-Za-z_-]{1,32}$' then raise exception 'invalid_link' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('chronos-link:'||p_serial,0));
 if not exists(select 1 from nexus_chronos_private.events where device_serial=p_serial and pin=p_pin and source<>'manual') then raise exception 'pin_not_found' using errcode='22023'; end if;
 select * into v_link from nexus_chronos_private.pin_links where device_serial=p_serial and pin=p_pin and valid_to is null order by valid_from desc limit 1 for update;
 if v_link.worker_id is not null then raise exception 'pin_account_linked' using errcode='23505'; end if;
 select personnel_id into v_existing from nexus_chronos_private.personnel_links where link_id=v_link.id and released_at is null;
 if v_existing=p_personnel then return v_link.id; end if;
 if v_existing is not null then raise exception 'pin_personnel_linked' using errcode='23505'; end if;
 if exists(select 1 from nexus_chronos_private.personnel_links m join nexus_chronos_private.pin_links l on l.id=m.link_id where m.personnel_id=p_personnel and m.released_at is null and l.valid_to is null) then raise exception 'personnel_already_linked' using errcode='23505'; end if;
 if v_link.id is not null and exists(select 1 from nexus_chronos_private.personnel_links m join nexus_chronos_private.pin_links l on l.id=m.link_id where m.personnel_id=p_personnel and m.released_at is null and (l.valid_to is null or l.valid_to>=v_link.valid_from)) then raise exception 'personnel_link_overlap' using errcode='23505'; end if;
 if v_link.id is null and exists(select 1 from nexus_chronos_private.pin_links l where l.device_serial=p_serial and l.pin=p_pin and l.valid_to>=public.dtf_today()) then raise exception 'link_overlap' using errcode='23505'; end if;
 if v_link.id is not null then
   -- Adoption is explicit; preserve the entire existing link period.
   if v_link.label is distinct from v_person.full_name then
     v_id:=public.chronos_link_correct(p_serial,p_pin,null,v_person.full_name);
   else v_id:=v_link.id; end if;
 else
   -- New assignment starts today, never assigns unrelated historical punches automatically.
   v_id:=public.chronos_link_set(p_serial,p_pin,null,v_person.full_name,public.dtf_today());
 end if;
 insert into nexus_chronos_private.personnel_links(link_id,personnel_id,actor) values(v_id,p_personnel,auth.uid())
 on conflict(link_id) do update set personnel_id=excluded.personnel_id,actor=excluded.actor,at=now(),released_at=null,released_by=null,release_reason=null where nexus_chronos_private.personnel_links.released_at is not null;
 if not found then raise exception 'pin_personnel_linked' using errcode='23505'; end if;
 insert into nexus_chronos_private.audit(actor,kind,payload) values(auth.uid(),'personnel_attach',jsonb_build_object('personnel',p_personnel,'link',v_id,'serial',p_serial,'pin',p_pin));
 return v_id;
end $$;

create or replace function public.chronos_personnel_create(p_request uuid,p_name text,p_job text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_name text:=trim(coalesce(p_name,'')); v_job text:=trim(coalesce(p_job,'')); v_old nexus_chronos_private.personnel;
begin
 perform nexus_chronos_private.require_admin();
 if p_request is null or length(v_name) not between 1 and 80 or length(v_job)>80 then raise exception 'personnel_invalid' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('chronos-personnel-create',0));
 select * into v_old from nexus_chronos_private.personnel where id=p_request;
 if found then
   if v_old.full_name=v_name and v_old.job=v_job then return p_request; end if;
   raise exception 'personnel_request_conflict' using errcode='23505';
 end if;
 if exists(select 1 from nexus_chronos_private.personnel where active and lower(trim(full_name))=lower(v_name))
 or exists(select 1 from public.dtf_profiles where active and role::text<>'client' and lower(trim(full_name))=lower(v_name)) then raise exception 'personnel_name_exists' using errcode='23505'; end if;
 insert into nexus_chronos_private.personnel(id,full_name,job,created_by) values(p_request,v_name,v_job,auth.uid());
 insert into nexus_chronos_private.audit(actor,kind,payload) values(auth.uid(),'personnel_create',jsonb_build_object('personnel',p_request));
 return p_request;
end $$;

create or replace function public.chronos_personnel_rate(p_kind text,p_id uuid,p_effective date,p_rate bigint)
returns void language plpgsql security definer set search_path='' as $$
declare v_old bigint;
begin
 perform nexus_chronos_private.require_admin();
 if p_effective is null or p_rate is null or p_rate not between 1 and 10000000000 then raise exception 'rate_invalid' using errcode='22023'; end if;
 if p_kind='account' then
   if not exists(select 1 from public.dtf_profiles where id=p_id and active and role::text not in ('admin','client') and auth_user_id=id) then raise exception 'personnel_invalid' using errcode='22023'; end if;
   -- Existing financial rates remain in the one existing payroll ledger.
   perform nexus_payroll_private.lock_worker(p_id);
   if exists(select 1 from nexus_payroll_private.periods where worker_id=p_id and to_day>=p_effective) then raise exception 'rate_closed_period' using errcode='22023'; end if;
   perform public.dtf_payroll_rate(p_id,p_effective,p_rate);
 elsif p_kind='local' then
   perform 1 from nexus_chronos_private.personnel where id=p_id and active for update;
   if not found then raise exception 'personnel_invalid' using errcode='22023'; end if;
   select rate into v_old from nexus_chronos_private.personnel_estimate_rates where personnel_id=p_id and effective=p_effective;
   insert into nexus_chronos_private.personnel_estimate_rates(personnel_id,effective,rate,actor) values(p_id,p_effective,p_rate,auth.uid())
   on conflict(personnel_id,effective) do update set rate=excluded.rate,actor=excluded.actor,at=now();
   insert into nexus_chronos_private.audit(actor,kind,payload) values(auth.uid(),'personnel_estimate_rate',jsonb_build_object('personnel',p_id,'effective',p_effective,'old_rate',v_old,'rate',p_rate));
 else raise exception 'personnel_invalid' using errcode='22023'; end if;
end $$;

create or replace function public.chronos_personnel_directory()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform nexus_chronos_private.require_admin();
 return (select coalesce(jsonb_agg(x.o order by x.o->>'name',x.o->>'id'),'[]'::jsonb) from (
  select jsonb_build_object('kind','account','id',p.id,'name',p.full_name,'job',p.role::text,'active',p.active,
   'rates',coalesce((select jsonb_agg(jsonb_build_object('effective',r.effective,'rate',r.rate) order by r.effective desc) from nexus_payroll_private.rates r where r.worker_id=p.id),'[]'::jsonb),
   'links',coalesce((select jsonb_agg(jsonb_build_object('serial',l.device_serial,'pin',l.pin,'from',l.valid_from) order by l.device_serial,l.pin) from nexus_chronos_private.pin_links l where l.worker_id=p.id and l.valid_to is null),'[]'::jsonb)) o
  from public.dtf_profiles p where p.role::text not in ('admin','client') and p.auth_user_id=p.id
  union all
  select jsonb_build_object('kind','local','id',p.id,'name',p.full_name,'job',p.job,'active',p.active,
   'rates',coalesce((select jsonb_agg(jsonb_build_object('effective',r.effective,'rate',r.rate) order by r.effective desc) from nexus_chronos_private.personnel_estimate_rates r where r.personnel_id=p.id),'[]'::jsonb),
   'links',coalesce((select jsonb_agg(jsonb_build_object('serial',l.device_serial,'pin',l.pin,'from',l.valid_from) order by l.device_serial,l.pin) from nexus_chronos_private.personnel_links m join nexus_chronos_private.pin_links l on l.id=m.link_id where m.personnel_id=p.id and m.released_at is null and l.valid_to is null and l.worker_id is null),'[]'::jsonb)) o
  from nexus_chronos_private.personnel p
 ) x);
end $$;

create or replace function public.chronos_personnel_estimate(p_kind text,p_id uuid,p_from date,p_to date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_result jsonb;
begin
 perform nexus_chronos_private.require_admin();
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>366 or p_to>public.dtf_today() then raise exception 'period_invalid' using errcode='22023'; end if;
 if p_kind is null or not ((p_kind='account' and exists(select 1 from public.dtf_profiles where id=p_id and role::text not in ('admin','client') and auth_user_id=id))
 or (p_kind='local' and exists(select 1 from nexus_chronos_private.personnel where id=p_id))) then raise exception 'personnel_invalid' using errcode='22023'; end if;
 with selected_links as (
  select l.* from nexus_chronos_private.pin_links l
  where (p_kind='account' and l.worker_id=p_id) or (p_kind='local' and l.worker_id is null and exists(select 1 from nexus_chronos_private.personnel_links m where m.link_id=l.id and m.personnel_id=p_id and m.released_at is null))
 ), daily as (
  select s.work_day as day,coalesce(sum(s.minutes) filter(where s.state='closed'),0)::integer minutes,
   bool_or(s.state<>'closed') review,
   range_agg(tstzrange(s.in_at,s.out_at,'[)')) filter(where s.state='closed' and s.out_at>s.in_at) spans,
   coalesce(sum(extract(epoch from s.out_at-s.in_at)) filter(where s.state='closed' and s.out_at>s.in_at),0) raw_seconds
  from nexus_chronos_private.sessions s join selected_links l on l.device_serial=s.device_serial and l.pin=s.pin and s.work_day>=l.valid_from and (l.valid_to is null or s.work_day<=l.valid_to) and s.worker_id is not distinct from l.worker_id
  where s.work_day between p_from and p_to group by s.work_day
 ), warnings as (
  select distinct a.work_day as day from nexus_chronos_private.anomalies a join selected_links l on a.device_serial=l.device_serial and a.pin=l.pin and a.work_day>=l.valid_from and (l.valid_to is null or a.work_day<=l.valid_to)
  where a.work_day between p_from and p_to and a.severity='review' and a.resolved_at is null
 ), valued as (
  select d.day,coalesce(d.minutes,0) minutes,(coalesce(d.review,false) or w.day is not null or coalesce(d.minutes,0)>1440 or coalesce(d.raw_seconds,0)>coalesce((select sum(extract(epoch from upper(r)-lower(r))) from unnest(d.spans) r),0)) review,
   case when p_kind='account' then (select rate from nexus_payroll_private.rates where worker_id=p_id and effective<=coalesce(d.day,w.day) order by effective desc limit 1)
   else (select rate from nexus_chronos_private.personnel_estimate_rates where personnel_id=p_id and effective<=coalesce(d.day,w.day) order by effective desc limit 1) end rate,
   coalesce(d.day,w.day) work_day
  from daily d full join warnings w on w.day=d.day
 ), lines as (
  select work_day,minutes,review,rate,case when review or rate is null then null else round(minutes*rate::numeric/60)::bigint end amount from valued
 )
 select jsonb_build_object('estimate_only',true,'from',p_from,'to',p_to,'minutes',coalesce(sum(minutes),0),'gross_estimate',coalesce(sum(amount),0),'review_days',count(*) filter(where review),'missing_rate_days',count(*) filter(where rate is null),'lines',coalesce(jsonb_agg(jsonb_build_object('day',work_day,'minutes',minutes,'review',review,'rate',rate,'amount',amount) order by work_day),'[]'::jsonb)) into v_result from lines;
 return v_result;
end $$;

revoke all on function public.chronos_personnel_attach(uuid,text,text),public.chronos_personnel_create(uuid,text,text),public.chronos_personnel_rate(text,uuid,date,bigint),public.chronos_personnel_directory(),public.chronos_personnel_estimate(text,uuid,date,date) from public,anon;
grant execute on function public.chronos_personnel_attach(uuid,text,text),public.chronos_personnel_create(uuid,text,text),public.chronos_personnel_rate(text,uuid,date,bigint),public.chronos_personnel_directory(),public.chronos_personnel_estimate(text,uuid,date,date) to authenticated;

-- Local personnel lifecycle; keep raw punches, old link periods and audit intact.
create or replace function public.chronos_personnel_update(p_id uuid,p_name text,p_job text,p_active boolean)
returns void language plpgsql security definer set search_path='' as $$
declare v_old nexus_chronos_private.personnel; v_name text:=trim(coalesce(p_name,'')); v_job text:=trim(coalesce(p_job,''));
begin
 perform nexus_chronos_private.require_admin();
 if p_active is null or length(v_name) not between 1 and 80 or length(v_job)>80 then raise exception 'personnel_invalid' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('chronos-personnel-create',0));
 select * into v_old from nexus_chronos_private.personnel where id=p_id for update;
 if not found then raise exception 'personnel_invalid' using errcode='22023'; end if;
 if not p_active and exists(select 1 from nexus_chronos_private.personnel_links m join nexus_chronos_private.pin_links l on l.id=m.link_id where m.personnel_id=p_id and m.released_at is null and l.valid_to is null) then raise exception 'personnel_end_link_first' using errcode='22023'; end if;
 if p_active and (exists(select 1 from nexus_chronos_private.personnel where id<>p_id and active and lower(trim(full_name))=lower(v_name))
 or exists(select 1 from public.dtf_profiles where active and role::text<>'client' and lower(trim(full_name))=lower(v_name))) then raise exception 'personnel_name_exists' using errcode='23505'; end if;
 update nexus_chronos_private.personnel set full_name=v_name,job=v_job,active=p_active where id=p_id;
 if v_name is distinct from v_old.full_name then
  update nexus_chronos_private.pin_links l set label=v_name where l.worker_id is null and exists(select 1 from nexus_chronos_private.personnel_links m where m.link_id=l.id and m.personnel_id=p_id and m.released_at is null);
 end if;
 insert into nexus_chronos_private.audit(actor,kind,payload) values(auth.uid(),'personnel_update',jsonb_build_object('personnel',p_id,'old_name',v_old.full_name,'name',v_name,'old_job',v_old.job,'job',v_job,'old_active',v_old.active,'active',p_active));
end $$;

create or replace function public.chronos_personnel_end_link(p_id uuid,p_serial text,p_pin text,p_to date,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare v_link nexus_chronos_private.pin_links; v_reason text:=trim(coalesce(p_reason,''));
begin
 perform nexus_chronos_private.require_admin();
 if (select mode from nexus_chronos_private.config limit 1) not in ('LEGACY','SHADOW') then raise exception 'link_mode_locked' using errcode='42501'; end if;
 if p_to is null or p_to>public.dtf_today() or length(v_reason) not between 3 and 200 then raise exception 'invalid_correction' using errcode='22023'; end if;
 perform 1 from nexus_chronos_private.personnel where id=p_id for update;
 if not found then raise exception 'personnel_invalid' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('chronos-link:'||p_serial,0));
 select l.* into v_link from nexus_chronos_private.pin_links l join nexus_chronos_private.personnel_links m on m.link_id=l.id
 where m.personnel_id=p_id and m.released_at is null and l.device_serial=p_serial and l.pin=p_pin and l.valid_to is null for update of l;
 if not found or p_to<v_link.valid_from then raise exception 'link_end_invalid' using errcode='22023'; end if;
 perform public.chronos_link_end(p_serial,p_pin,p_to);
 insert into nexus_chronos_private.audit(actor,kind,payload) values(auth.uid(),'personnel_link_end',jsonb_build_object('personnel',p_id,'link',v_link.id,'to',p_to,'reason',v_reason));
end $$;

create or replace function public.chronos_personnel_release_link(p_id uuid,p_serial text,p_pin text,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare v_link nexus_chronos_private.pin_links; v_reason text:=trim(coalesce(p_reason,''));
begin
 perform nexus_chronos_private.require_admin();
 if (select mode from nexus_chronos_private.config limit 1) not in ('LEGACY','SHADOW') then raise exception 'link_mode_locked' using errcode='42501'; end if;
 if length(v_reason) not between 3 and 200 then raise exception 'invalid_correction' using errcode='22023'; end if;
 perform 1 from nexus_chronos_private.personnel where id=p_id for update;
 if not found then raise exception 'personnel_invalid' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('chronos-link:'||p_serial,0));
 select l.* into v_link from nexus_chronos_private.pin_links l join nexus_chronos_private.personnel_links m on m.link_id=l.id
 where m.personnel_id=p_id and m.released_at is null and l.device_serial=p_serial and l.pin=p_pin and l.valid_to is null for update of l;
 if not found then raise exception 'link_end_invalid' using errcode='22023'; end if;
 -- Correction of a wrong file association only, not deletion of punches or link.
 update nexus_chronos_private.personnel_links set released_at=now(),released_by=auth.uid(),release_reason=v_reason where link_id=v_link.id;
 insert into nexus_chronos_private.audit(actor,kind,payload) values(auth.uid(),'personnel_link_release',jsonb_build_object('personnel',p_id,'link',v_link.id,'reason',v_reason));
end $$;
revoke all on function public.chronos_personnel_update(uuid,text,text,boolean),public.chronos_personnel_end_link(uuid,text,text,date,text),public.chronos_personnel_release_link(uuid,text,text,text) from public,anon;
grant execute on function public.chronos_personnel_update(uuid,text,text,boolean),public.chronos_personnel_end_link(uuid,text,text,date,text),public.chronos_personnel_release_link(uuid,text,text,text) to authenticated;

-- Minimal admin-only Realtime invalidation; no employee or punch details published.
create table public.chronos_refresh_signal (
 id boolean primary key default true check(id),
 changed_at timestamptz not null default clock_timestamp()
);
alter table public.chronos_refresh_signal enable row level security;
revoke all on public.chronos_refresh_signal from public,anon,authenticated;
grant select on public.chronos_refresh_signal to authenticated;
create policy chronos_refresh_admin_read on public.chronos_refresh_signal for select to authenticated
using ((select public.dtf_my_role())::text='admin');
insert into public.chronos_refresh_signal(id) values(true);
alter publication supabase_realtime add table public.chronos_refresh_signal;
create or replace function nexus_chronos_private.signal_station()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 update public.chronos_refresh_signal set changed_at=clock_timestamp() where id=true;
 return new;
exception when others then
 -- Live notification is best effort; acquisition must not fail because of it.
 return new;
end $$;
revoke all on function nexus_chronos_private.signal_station() from public,anon,authenticated;
create trigger chronos_station_signal after update of last_event_at on nexus_chronos_private.stations
for each row when (old.last_event_at is distinct from new.last_event_at) execute function nexus_chronos_private.signal_station();
