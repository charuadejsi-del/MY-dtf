-- 178 · NEXUS CHRONOS — audited corrections count in payroll.
-- Additive only: no table change, no data rewrite.
-- * A manual punch (chronos_punch_add) counts in payroll only when it carries an admin actor and a reason.
-- * New admin RPCs: chronos_worker_day (day detail for the correction drawer) and chronos_day_close (close a day without hours).
-- * Corrections are refused on any day already inside a saved payroll period.

create or replace function nexus_chronos_private.payroll_source(p_source text, p_actor uuid, p_note text)
returns boolean language sql immutable set search_path = '' as $$
  select p_source in ('adms','historical')
      or (p_source = 'manual' and p_actor is not null and length(trim(coalesce(p_note,''))) >= 3);
$$;
revoke all on function nexus_chronos_private.payroll_source(text, uuid, text) from public, anon, authenticated;

create or replace function nexus_chronos_private.day_locked(p_serial text, p_pin text, p_day date)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from nexus_payroll_private.chronos_links() l
    join nexus_payroll_private.periods p on p.worker_id = l.worker_id
    where l.device_serial = p_serial and l.pin = p_pin
      and l.valid_from <= p_day and (l.valid_to is null or l.valid_to >= p_day)
      and p_day between p.from_day and p.to_day);
$$;
revoke all on function nexus_chronos_private.day_locked(text, text, date) from public, anon, authenticated;

-- Payroll days: same rules as 176, manual punches accepted when audited.
create or replace function nexus_payroll_private.chronos_days(p_from date, p_to date, p_worker uuid default null)
 returns table(worker_id uuid, day date, minutes integer, review boolean, clock_in timestamptz, clock_out timestamptz)
 language sql stable security definer set search_path to ''
as $function$
 with links as materialized(select * from nexus_payroll_private.chronos_links() l where (p_worker is null or l.worker_id=p_worker) and l.valid_from<=p_to and (l.valid_to is null or l.valid_to>=p_from)),
 matched as (
  select l.worker_id,s.work_day,s.in_at,s.out_at,s.minutes,
   (s.state='closed' and s.out_at>s.in_at and s.out_at<=now() and s.minutes between 0 and 720
    and s.minutes=floor(extract(epoch from s.out_at-s.in_at)/60)::integer
    and i.id is not null and o.id is not null and not i.ignored and not o.ignored
    and nexus_chronos_private.payroll_source(i.source,i.actor,i.note) and nexus_chronos_private.payroll_source(o.source,o.actor,o.note)
    and i.punched_at=s.in_at and o.punched_at=s.out_at
    and i.device_serial=s.device_serial and o.device_serial=s.device_serial and i.pin=s.pin and o.pin=s.pin
    and i.local_day=s.work_day
    and i.status in (0,3,4,255) and o.status in (1,2,5,255)
    and (nexus_chronos_private.link_at(s.device_serial,s.pin,o.local_day)).id=l.link_id
    and (s.worker_id=l.worker_id or (s.worker_id is null and exists(select 1 from nexus_chronos_private.personnel n where n.id=l.worker_id)))) valid
  from nexus_chronos_private.sessions s join links l on l.link_id=(nexus_chronos_private.link_at(s.device_serial,s.pin,s.work_day)).id
  left join nexus_chronos_private.events i on i.id=s.in_event
  left join nexus_chronos_private.events o on o.id=s.out_event
  where s.work_day between p_from and p_to
 ), grouped as (
  select m.worker_id,m.work_day as day,coalesce(sum(m.minutes) filter(where valid is true),0)::integer minutes,
   bool_or(valid is not true) bad,
   range_agg(tstzrange(m.in_at,m.out_at,'[)')) filter(where valid is true) spans,
   sum(extract(epoch from m.out_at-m.in_at)) filter(where valid is true) raw_seconds,
   min(m.in_at) filter(where valid is true) clock_in,max(m.out_at) filter(where valid is true) clock_out
  from matched m group by m.worker_id,m.work_day
 ), warnings as (
  select distinct l.worker_id,a.work_day as day from nexus_chronos_private.anomalies a join links l on l.link_id=(nexus_chronos_private.link_at(a.device_serial,a.pin,a.work_day)).id
  where a.work_day between p_from and p_to and a.resolved_at is null and (a.severity='review' or a.kind='status_mismatch')
 )
 select coalesce(g.worker_id,w.worker_id),coalesce(g.day,w.day),coalesce(g.minutes,0),
   coalesce(g.bad,false) or w.day is not null or coalesce(g.minutes,0)>1440 or
   coalesce(g.raw_seconds,0)>coalesce((select sum(extract(epoch from upper(r)-lower(r))) from unnest(g.spans) r),0),
   g.clock_in,g.clock_out
 from grouped g full join warnings w on w.worker_id=g.worker_id and w.day=g.day;
$function$;

create or replace function public.chronos_account_attendance(p_from date, p_to date)
 returns setof public.dtf_attendance language plpgsql stable security definer set search_path to ''
as $function$
declare u uuid:=auth.uid();r text:=public.dtf_my_role()::text;
begin
 if u is null or r is null or r='client' then raise exception 'not_authorized' using errcode='42501';end if;
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>30 or p_to>public.dtf_today() then raise exception 'invalid_period' using errcode='22023';end if;
 return query select s.id,s.worker_id,s.work_day,s.in_at,
 case when s.state='closed' and nexus_chronos_private.payroll_source(o.source,o.actor,o.note) and not o.ignored then s.out_at else null end,
 (s.state='anomaly' or (s.state='open' and s.in_at<now()-interval '12 hours'))::boolean
 from nexus_chronos_private.sessions s
 join nexus_chronos_private.pin_links l on l.id=(nexus_chronos_private.link_at(s.device_serial,s.pin,s.work_day)).id and l.worker_id=s.worker_id
 join nexus_chronos_private.events i on i.id=s.in_event and nexus_chronos_private.payroll_source(i.source,i.actor,i.note) and not i.ignored
 left join nexus_chronos_private.events o on o.id=s.out_event
 where s.worker_id is not null and (s.worker_id=u or r in ('admin','manager'))
 and s.work_day between p_from and p_to and s.in_at<=now()
 order by s.in_at desc;
end $function$;

-- Corrections: refuse saved payroll days; same checks as 172 otherwise.
create or replace function public.chronos_punch_add(p_serial text, p_pin text, p_at timestamptz, p_reason text)
 returns bigint language plpgsql security definer set search_path to ''
as $function$
declare v_id bigint; v_day date := (p_at at time zone 'Africa/Algiers')::date;
begin
  perform nexus_chronos_private.require_admin();
  if p_at is null or p_at > now() or length(trim(coalesce(p_reason, ''))) not between 3 and 200 then raise exception 'invalid_correction' using errcode = '22023'; end if;
  if (nexus_chronos_private.link_at(p_serial, p_pin, v_day)).id is null then raise exception 'pin_not_linked' using errcode = '22023'; end if;
  if nexus_chronos_private.day_locked(p_serial, p_pin, v_day) then raise exception 'closed_period' using errcode = '22023'; end if;
  if exists (select 1 from nexus_chronos_private.events where device_serial = p_serial and pin = p_pin and not ignored
             and punched_at between p_at - interval '60 seconds' and p_at + interval '60 seconds') then
    raise exception 'duplicate_punch' using errcode = '22023'; end if;
  insert into nexus_chronos_private.events(event_key, device_serial, pin, punched_at, local_day, status, verify, source, note, actor)
  values (encode(pg_catalog.sha256(pg_catalog.convert_to('manual:' || gen_random_uuid()::text, 'UTF8')), 'hex'),
          p_serial, p_pin, p_at, v_day, 255, 255, 'manual', trim(p_reason), auth.uid()) returning id into v_id;
  insert into nexus_chronos_private.audit(actor, kind, payload)
  values (auth.uid(), 'punch_add', jsonb_build_object('event', v_id, 'serial', p_serial, 'pin', p_pin, 'at', p_at, 'reason', trim(p_reason)));
  perform nexus_chronos_private.rebuild(p_serial, p_pin, p_at);
  return v_id;
end $function$;

create or replace function public.chronos_punch_ignore(p_event bigint, p_ignore boolean, p_reason text)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare e nexus_chronos_private.events;
begin
  perform nexus_chronos_private.require_admin();
  if p_ignore is null or length(trim(coalesce(p_reason, ''))) not between 3 and 200 then raise exception 'invalid_correction' using errcode = '22023'; end if;
  select * into e from nexus_chronos_private.events where id = p_event;
  if e.id is null then raise exception 'event_not_found'; end if;
  if nexus_chronos_private.day_locked(e.device_serial, e.pin, e.local_day) then raise exception 'closed_period' using errcode = '22023'; end if;
  update nexus_chronos_private.events set ignored = p_ignore, note = trim(p_reason), actor = auth.uid() where id = p_event;
  insert into nexus_chronos_private.audit(actor, kind, payload) values (auth.uid(), 'punch_ignore', jsonb_build_object('event', p_event, 'ignored', p_ignore, 'reason', trim(p_reason)));
  perform nexus_chronos_private.rebuild(e.device_serial, e.pin, e.punched_at);
end $function$;

-- Close a day without hours: cancel the punches of its unfinished sessions, then resolve what remains.
create or replace function public.chronos_day_close(p_serial text, p_pin text, p_day date, p_reason text)
 returns integer language plpgsql security definer set search_path to ''
as $function$
declare v_reason text := trim(coalesce(p_reason,'')); v_from timestamptz; v_n integer := 0;
begin
  perform nexus_chronos_private.require_admin();
  if p_day is null or p_day > public.dtf_today() or length(v_reason) not between 3 and 200 then raise exception 'invalid_correction' using errcode = '22023'; end if;
  if (nexus_chronos_private.link_at(p_serial, p_pin, p_day)).id is null then raise exception 'pin_not_linked' using errcode = '22023'; end if;
  if nexus_chronos_private.day_locked(p_serial, p_pin, p_day) then raise exception 'closed_period' using errcode = '22023'; end if;
  select min(s.in_at) into v_from from nexus_chronos_private.sessions s
   where s.device_serial = p_serial and s.pin = p_pin and s.work_day = p_day and s.state <> 'closed';
  if v_from is not null then
    with ev as (
      update nexus_chronos_private.events e set ignored = true, note = v_reason, actor = auth.uid()
       where e.id in (select x from nexus_chronos_private.sessions s, lateral (values (s.in_event), (s.out_event)) v(x)
                      where s.device_serial = p_serial and s.pin = p_pin and s.work_day = p_day and s.state <> 'closed' and x is not null)
         and not e.ignored
      returning e.id)
    select count(*) into v_n from ev;
    perform nexus_chronos_private.rebuild(p_serial, p_pin, v_from);
  end if;
  update nexus_chronos_private.anomalies set resolved_at = now(), resolved_by = auth.uid(), resolution = v_reason
   where device_serial = p_serial and pin = p_pin and work_day = p_day and resolved_at is null and kind <> 'closed_period';
  insert into nexus_chronos_private.audit(actor, kind, payload)
  values (auth.uid(), 'day_close', jsonb_build_object('serial', p_serial, 'pin', p_pin, 'day', p_day, 'ignored', v_n, 'reason', v_reason));
  return v_n;
end $function$;

-- Everything the correction drawer needs for one worker and one day.
create or replace function public.chronos_worker_day(p_worker uuid, p_day date)
 returns jsonb language plpgsql stable security definer set search_path to ''
as $function$
begin
  perform nexus_chronos_private.require_admin();
  if p_worker is null or p_day is null then raise exception 'invalid_request' using errcode = '22023'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'serial', l.device_serial, 'pin', l.pin,
      'locked', nexus_chronos_private.day_locked(l.device_serial, l.pin, p_day),
      'events', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'at', e.punched_at, 'source', e.source, 'ignored', e.ignored, 'note', e.note) order by e.punched_at, e.id), '[]')
                 from nexus_chronos_private.events e where e.device_serial = l.device_serial and e.pin = l.pin and e.local_day = p_day),
      'sessions', (select coalesce(jsonb_agg(jsonb_build_object('in_at', s.in_at, 'out_at', s.out_at, 'minutes', s.minutes, 'state', s.state, 'issue', s.issue) order by s.seq), '[]')
                 from nexus_chronos_private.sessions s where s.device_serial = l.device_serial and s.pin = l.pin and s.work_day = p_day),
      'anomalies', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'severity', a.severity, 'ref_at', a.ref_at) order by a.ref_at), '[]')
                 from nexus_chronos_private.anomalies a where a.device_serial = l.device_serial and a.pin = l.pin and a.work_day = p_day and a.resolved_at is null)
    ) order by l.pin), '[]')
    from nexus_payroll_private.chronos_links() l
    where l.worker_id = p_worker and l.valid_from <= p_day and (l.valid_to is null or l.valid_to >= p_day));
end $function$;

revoke all on function public.chronos_day_close(text, text, date, text) from public, anon;
revoke all on function public.chronos_worker_day(uuid, date) from public, anon;
grant execute on function public.chronos_day_close(text, text, date, text) to authenticated;
grant execute on function public.chronos_worker_day(uuid, date) to authenticated;
