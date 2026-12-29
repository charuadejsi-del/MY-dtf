-- 244 : ce que le gérant demande sur son équipe. Lecture seule, administrateur seulement. Chaque durée est comptée uniquement pendant la présence réelle (pointage) de l'employé.
create or replace function public.dtf_admin_team_report(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path to ''
as $$
declare tz constant text := 'Africa/Algiers'; a timestamptz; b timestamptz;
begin
  if auth.uid() is null or public.dtf_my_role()::text is distinct from 'admin' then raise exception 'هذه العملية للمدير فقط' using errcode='42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 366 then raise exception 'فترة غير صالحة'; end if;
  a := p_from::timestamp at time zone tz; b := least((p_to + 1)::timestamp at time zone tz, now());
  return (
  with w as (
    select l.device_serial, l.pin, l.worker_id, coalesce(p.full_name, l.label) as name, coalesce(l.worker_id::text, l.device_serial || ':' || l.pin) as k, greatest(l.valid_from, p_from) as f, least(coalesce(l.valid_to, p_to), p_to) as t
    from nexus_chronos_private.pin_links l left join public.dtf_profiles p on p.id = l.worker_id where l.valid_from <= p_to and (l.valid_to is null or l.valid_to >= p_from)
  ), s as (
    select w.k, x.work_day, x.in_at, coalesce(x.out_at, case when now() - x.in_at <= interval '16 hours' then now() end) as out_at, (x.out_at is null and now() - x.in_at > interval '16 hours') as lost
    from w join nexus_chronos_private.sessions x on x.device_serial = w.device_serial and x.pin = w.pin and x.work_day between w.f and w.t
  ), pres as (select k, range_agg(tstzrange(in_at, out_at)) as mr from s where out_at > in_at group by k
  ), ins as (
    select k, count(*) as days, percentile_cont(.5) within group (order by extract(epoch from t)) as med, min(t) as early, max(t) as late
    from (select k, work_day, (min(in_at) at time zone tz)::time as t from s group by k, work_day) z group by k
  ), forgot as (
    -- Une entrée ou une sortie ajoutée à la main un jour sans aucune correction, ou une sortie jamais pointée.
    select k, count(distinct day) as n from (
      select w.k, e.local_day as day from w join nexus_chronos_private.events e on e.device_serial = w.device_serial and e.pin = w.pin and e.source = 'manual' and not e.ignored and e.local_day between w.f and w.t
       where not exists (select 1 from nexus_chronos_private.events i where i.device_serial = e.device_serial and i.pin = e.pin and i.local_day = e.local_day and i.ignored)
      union all select k, work_day from s where lost) z group by k
  ), m as (select id, service_id, services from public.dtf_machines
  ), post as (
    -- L'employé est devant la machine : connecté à son poste ET pointé présent.
    select w.k, g.machine_id, range_agg(tstzrange(greatest(g.started_at, a), least(coalesce(g.ended_at, now()), b))) * pres.mr as mr
    from nexus_station_private.assignments g join (select distinct k, worker_id from w where worker_id is not null) w on w.worker_id = g.worker_id join pres on pres.k = w.k
    where g.started_at < b and coalesce(g.ended_at, now()) > greatest(g.started_at, a) group by w.k, g.machine_id, pres.mr
  ), runs as (
    select r.machine_id, r.started_at, r.ended_at, coalesce(r.consumed_m, r.reported_m, 0) as mt from public.dtf_print_runs r
    where r.started_at >= a and r.started_at < b and r.ended_at > r.started_at and r.integrity_superseded_by is null and r.integrity_dismissed_at is null
  ), busy as (select machine_id, range_agg(tstzrange(started_at, ended_at)) as mr from runs group by machine_id
  ), tr as (
    select e.order_id, e.to_status::text as t, e.created_at as at_, lead(e.created_at) over (partition by e.order_id order by e.created_at, e.id) as nx, lead(e.to_status::text) over (partition by e.order_id order by e.created_at, e.id) as nt
    from public.dtf_order_events e where e.from_status is distinct from e.to_status
  ), queue as (
    select m.id as machine_id, range_agg(tstzrange(tr.at_, coalesce(tr.nx, now()))) as mr from tr join public.dtf_orders o on o.id = tr.order_id join m on m.service_id = coalesce(o.service_id, 'dtf') or coalesce(o.service_id, 'dtf') = any(m.services)
    where tr.t = 'ready_to_print' and coalesce(tr.nx, now()) > greatest(tr.at_, a) and tr.at_ < b group by m.id
  ), idle as (
    select post.k, sum((select coalesce(sum(extract(epoch from upper(r) - lower(r))), 0) from unnest(post.mr) r)) / 60 as base,
      -- Machine à l'arrêt alors qu'une commande de son service attendait.
      sum((select coalesce(sum(extract(epoch from upper(r) - lower(r))), 0) from unnest(post.mr * coalesce(queue.mr, '{}'::tstzmultirange) - coalesce(busy.mr, '{}'::tstzmultirange)) r)) / 60 as idle
    from post left join busy using (machine_id) left join queue using (machine_id) group by post.k
  ), piece as (select post.k, post.machine_id, r from post cross join lateral unnest(post.mr) r
  ), made as (select piece.k, count(*) as runs, sum(runs.mt) as mt from piece join runs on runs.machine_id = piece.machine_id and runs.started_at <@ piece.r group by piece.k
  ), start_ as (
    -- Du début du poste à la première impression du jour.
    select k, count(*) as n, percentile_cont(.5) within group (order by mins) as med from (
      select p.k, extract(epoch from min(x.started_at) - min(lower(p.r))) / 60 as mins from piece p left join lateral (select min(runs.started_at) as started_at from runs where runs.machine_id = p.machine_id and runs.started_at <@ p.r) x on true
      group by p.k, (lower(p.r) at time zone tz)::date having min(x.started_at) is not null) z group by k
  ), firsts as (
    select distinct on (tr.order_id) tr.order_id, tr.at_, tr.nx, o.machine_id from tr join public.dtf_orders o on o.id = tr.order_id
    where tr.t = 'ready_to_print' and tr.nt = 'printing' and tr.nx >= a and tr.nx < b order by tr.order_id, tr.nx
  ), files as (
    -- Temps passé devant une machine libre pendant que ce fichier attendait.
    select post.k, count(*) as n, percentile_cont(.5) within group (order by (select coalesce(sum(extract(epoch from upper(r) - lower(r))), 0) / 60 from unnest(post.mr * tstzmultirange(tstzrange(f.at_, f.nx)) - coalesce(busy.mr, '{}'::tstzmultirange)) r)) as med
    from firsts f join post on post.machine_id = f.machine_id and f.nx <@ post.mr left join busy on busy.machine_id = f.machine_id group by post.k
  ), conf as (
    select w.k, count(*) as n, percentile_cont(.5) within group (order by (select coalesce(sum(extract(epoch from upper(r) - lower(r))), 0) / 60 from unnest(coalesce(pres.mr, '{}'::tstzmultirange) * tstzmultirange(tstzrange(o.created_at, o.confirmed_at))) r)) as med
    from public.dtf_orders o join (select distinct k, worker_id from w where worker_id is not null) w on w.worker_id = o.confirmed_by left join pres on pres.k = w.k
    where o.confirmed_at >= a and o.confirmed_at < b and o.confirmed_at > o.created_at group by w.k
  )
  select jsonb_build_object('from', p_from, 'to', p_to, 'workers', coalesce(jsonb_agg(jsonb_build_object(
    'name', x.name, 'days', coalesce(ins.days, 0), 'usual_in', to_char(time '00:00' + make_interval(secs => ins.med), 'HH24:MI'), 'earliest_in', to_char(ins.early, 'HH24:MI'), 'latest_in', to_char(ins.late, 'HH24:MI'),
    'forgot_days', coalesce(forgot.n, 0), 'post_min', round(idle.base::numeric), 'idle_min', round(idle.idle::numeric), 'runs', coalesce(made.runs, 0), 'meters', round(coalesce(made.mt, 0)::numeric, 1),
    'start_min', round(start_.med::numeric), 'start_days', coalesce(start_.n, 0), 'file_min', round(files.med::numeric), 'files', coalesce(files.n, 0), 'confirm_min', round(conf.med::numeric), 'confirmed', coalesce(conf.n, 0)) order by x.name), '[]'))
  from (select distinct k, name from w) x left join ins using (k) left join forgot using (k) left join idle using (k) left join made using (k) left join start_ using (k) left join files using (k) left join conf using (k));
end $$;
revoke all on function public.dtf_admin_team_report(date, date) from public, anon;
grant execute on function public.dtf_admin_team_report(date, date) to authenticated, service_role;
