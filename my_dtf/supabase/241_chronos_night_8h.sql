-- 241 · CHRONOS night window: 00:00 -> 08:00 paid at 150 % (owner decision 2026-12-29), was 00:00 -> 04:00.
-- Night minutes do not use the 8 normal hours and carry no meal allowance. Only the night range of chronos_days changes.
-- No saved payroll period exists, so nothing is frozen.
BEGIN;

CREATE OR REPLACE FUNCTION nexus_payroll_private.chronos_days(p_from date, p_to date, p_worker uuid)
 RETURNS TABLE(worker_id uuid, day date, minutes integer, review boolean, clock_in timestamptz, clock_out timestamptz, night_minutes integer)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
 with links as materialized(select * from nexus_payroll_private.chronos_links() l where (p_worker is null or l.worker_id=p_worker) and l.valid_from<=p_to and (l.valid_to is null or l.valid_to>=p_from)),
 matched as (
  select l.worker_id,s.work_day,s.in_at,s.out_at,s.minutes,
   (s.state='closed' and s.out_at>s.in_at and s.out_at<=now() and s.minutes between 0 and 1440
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
  -- one day earlier: a session started the day before p_from may end inside the period
  where s.work_day between p_from-1 and p_to
 ), pieces as (
  -- Valid sessions, cut at local midnight from 2026-12-01; earlier sessions stay whole on their work day.
  select m.worker_id,x.day,x.piece,
   floor(extract(epoch from upper(x.piece)-lower(x.piece))/60)::integer piece_minutes,
   coalesce(floor(extract(epoch from upper(x.piece*x.night)-lower(x.piece*x.night))/60)::integer,0) piece_night
  from matched m cross join lateral (
   select d::date as day,
    case when m.work_day<date '2026-12-01' then tstzrange(m.in_at,m.out_at,'[)')
     else tstzrange(greatest(m.in_at,(d::date)::timestamp at time zone 'Africa/Algiers'),least(m.out_at,(d::date+1)::timestamp at time zone 'Africa/Algiers'),'[)') end piece,
    case when m.work_day<date '2026-12-01' then 'empty'::tstzrange
     else tstzrange((d::date)::timestamp at time zone 'Africa/Algiers',(d::date)::timestamp at time zone 'Africa/Algiers'+interval '8 hours','[)') end night
   from generate_series(case when m.work_day<date '2026-12-01' then m.work_day else (m.in_at at time zone 'Africa/Algiers')::date end,
                        case when m.work_day<date '2026-12-01' then m.work_day else ((m.out_at-interval '1 microsecond') at time zone 'Africa/Algiers')::date end,
                        interval '1 day') d
  ) x
  where m.valid is true
 ), grouped as (
  select p.worker_id,p.day,sum(p.piece_minutes)::integer minutes,sum(p.piece_night)::integer night_minutes,
   range_agg(p.piece) spans,sum(extract(epoch from upper(p.piece)-lower(p.piece))) raw_seconds,
   min(lower(p.piece)) clock_in,max(upper(p.piece)) clock_out
  from pieces p group by p.worker_id,p.day
 ), bad as (
  select m.worker_id,m.work_day as day from matched m where m.valid is not true group by m.worker_id,m.work_day
 ), warnings as (
  select distinct l.worker_id,a.work_day as day from nexus_chronos_private.anomalies a join links l on l.link_id=(nexus_chronos_private.link_at(a.device_serial,a.pin,a.work_day)).id
  where a.work_day between p_from and p_to and a.resolved_at is null and (a.severity='review' or a.kind='status_mismatch')
 ), flags as (
  select worker_id,day from bad union select worker_id,day from warnings
 )
 select coalesce(g.worker_id,f.worker_id),coalesce(g.day,f.day),coalesce(g.minutes,0),
   f.day is not null or coalesce(g.minutes,0)>1440 or
   coalesce(g.raw_seconds,0)>coalesce((select sum(extract(epoch from upper(r)-lower(r))) from unnest(g.spans) r),0),
   g.clock_in,g.clock_out,coalesce(g.night_minutes,0)
 from grouped g full join flags f on f.worker_id=g.worker_id and f.day=g.day
 where coalesce(g.day,f.day) between p_from and p_to;
$function$;

COMMIT;
