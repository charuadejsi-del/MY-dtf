-- Smart Payroll X: effective 2026-12-19 (Algeria). Amounts in centimes.
-- Only validated, closed daily minutes enter the existing payroll pipeline.
CREATE OR REPLACE FUNCTION nexus_payroll_private.smart_daily(p_day date,p_minutes integer,p_rate bigint)
RETURNS jsonb LANGUAGE sql IMMUTABLE STRICT SET search_path TO '' AS $smart$
 WITH split AS (
 SELECT CASE WHEN p_day>=date '2026-12-19' THEN least(p_minutes,480) ELSE p_minutes END AS normal,
 CASE WHEN p_day>=date '2026-12-19' THEN greatest(p_minutes-480,0) ELSE 0 END AS extra,
 p_day>=date '2026-12-19' AS enabled
 ), valued AS (
 SELECT *,round(normal*p_rate::numeric/60)::bigint AS base,
 CASE WHEN enabled THEN round(normal*2500::numeric/60)::bigint ELSE 0 END AS meal,
 round(extra*p_rate::numeric*3/120)::bigint AS overtime FROM split
 )
 SELECT jsonb_build_object('normal_minutes',normal,'overtime_minutes',extra,'normal_amount',base,'meal_amount',meal,'overtime_amount',overtime,'amount',base+meal+overtime,'smart_policy',enabled) FROM valued
 WHERE p_minutes>=0 AND p_minutes<=1440 AND p_rate>=0;
$smart$;
REVOKE ALL ON FUNCTION nexus_payroll_private.smart_daily(date,integer,bigint) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION nexus_chronos_private.current_device_session(p_user uuid)
 RETURNS nexus_chronos_private.sessions
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select s.* from nexus_chronos_private.sessions s
 join nexus_chronos_private.pin_links l on l.id=(nexus_chronos_private.link_at(s.device_serial,s.pin,s.work_day)).id and l.worker_id=p_user
 join nexus_chronos_private.events e on e.id=s.in_event
 where s.worker_id=p_user and s.state='open' and s.in_at<=now() and s.in_at>now()-interval '16 hours'
 and e.source='adms' and not e.ignored
 and e.device_serial=s.device_serial and e.pin=s.pin and e.punched_at=s.in_at
 and e.status in (0,3,4,255)
 and exists(select 1 from nexus_chronos_private.stations st where st.id=e.station_id and st.device_serial=s.device_serial and st.revoked_at is null)
 and exists(select 1 from public.dtf_profiles p where p.id=p_user and p.active and p.role::text<>'client')
 order by s.in_at desc limit 1;
$function$;

CREATE OR REPLACE FUNCTION nexus_chronos_private.emit(p_serial text, p_pin text, p_uses_status boolean, p_in_id bigint, p_in_at timestamp with time zone, p_in_status smallint, p_in_day date, p_out_id bigint, p_out_at timestamp with time zone, p_out_status smallint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare l nexus_chronos_private.pin_links; v_state text; v_issue text; v_min integer; v_seq smallint;
begin
  l := nexus_chronos_private.link_at(p_serial, p_pin, p_in_day);
  select coalesce(max(seq), 0) + 1 into v_seq from nexus_chronos_private.sessions
   where device_serial = p_serial and pin = p_pin and work_day = p_in_day;
  if p_out_id is null then
    if now() - p_in_at <= interval '16 hours' then v_state := 'open'; else v_state := 'anomaly'; v_issue := 'missing_out'; end if;
  else
    v_min := floor(extract(epoch from p_out_at - p_in_at) / 60)::integer;
    if v_min < 0 or v_min > 1440 then v_state := 'anomaly'; v_issue := 'too_long'; else v_state := 'closed'; end if;
  end if;
  insert into nexus_chronos_private.sessions(device_serial, pin, worker_id, work_day, seq, in_event, out_event, in_at, out_at, minutes, state, issue)
  values (p_serial, p_pin, l.worker_id, p_in_day, v_seq, p_in_id, p_out_id, p_in_at, p_out_at, v_min, v_state, v_issue);
  if v_issue is not null then
    perform nexus_chronos_private.add_anomaly(p_serial, p_pin, p_in_day, p_in_at, v_issue, 'review',
      jsonb_build_object('in_event', p_in_id, 'out_event', p_out_id, 'minutes', v_min));
  end if;
  if p_uses_status and (p_in_status not in (0,3,4,255) or (p_out_id is not null and p_out_status not in (1,2,5,255))) then
    perform nexus_chronos_private.add_anomaly(p_serial, p_pin, p_in_day, p_in_at, 'status_mismatch', 'info',
      jsonb_build_object('in_event', p_in_id, 'out_event', p_out_id));
  end if;
end $function$;

CREATE OR REPLACE FUNCTION nexus_chronos_private.rebuild(p_serial text, p_pin text, p_from timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_anchor timestamptz := p_from; s record; e record;
  v_has_in boolean := false; v_prev timestamptz;
  v_in_id bigint; v_in_at timestamptz; v_in_status smallint; v_in_day date;
  v_uses_status boolean; v_worker uuid;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('chronos:' || p_serial || ':' || p_pin, 0));
  select * into s from nexus_chronos_private.sessions
   where device_serial = p_serial and pin = p_pin and in_at <= p_from order by in_at desc limit 1;
  if s.id is not null and (s.out_at is null or s.out_at >= p_from - interval '60 seconds') then v_anchor := s.in_at; end if;
  select l.worker_id into v_worker from nexus_chronos_private.pin_links l
   where l.device_serial = p_serial and l.pin = p_pin and l.worker_id is not null
     and l.valid_from <= (p_from at time zone 'Africa/Algiers')::date
     and (l.valid_to is null or l.valid_to >= (v_anchor at time zone 'Africa/Algiers')::date)
     and exists (select 1 from nexus_payroll_private.periods p
                  where p.worker_id = l.worker_id
                    and p.to_day >= (v_anchor at time zone 'Africa/Algiers')::date
                    and p.from_day <= (p_from at time zone 'Africa/Algiers')::date)
   limit 1;
  if v_worker is not null then
    perform nexus_chronos_private.add_anomaly(p_serial, p_pin, (p_from at time zone 'Africa/Algiers')::date, p_from,
      'closed_period', 'review', jsonb_build_object('worker_id', v_worker));
    return;
  end if;
  delete from nexus_chronos_private.sessions where device_serial = p_serial and pin = p_pin and in_at >= v_anchor;
  delete from nexus_chronos_private.anomalies
   where device_serial = p_serial and pin = p_pin and ref_at >= v_anchor and resolved_at is null and kind <> 'closed_period';
  select exists (select 1 from nexus_chronos_private.events
                  where device_serial = p_serial and pin = p_pin and not ignored and status <> 0) into v_uses_status;
  for e in
    select ev.id, ev.punched_at, ev.status, ev.local_day from nexus_chronos_private.events ev
     where ev.device_serial = p_serial and ev.pin = p_pin and not ev.ignored and ev.punched_at >= v_anchor
       and (nexus_chronos_private.link_at(ev.device_serial, ev.pin, ev.local_day)).id is not null
     order by ev.punched_at, ev.id
  loop
    if v_prev is not null and e.punched_at - v_prev < interval '60 seconds' then
      perform nexus_chronos_private.add_anomaly(p_serial, p_pin, e.local_day, e.punched_at, 'rapid_punch', 'info', jsonb_build_object('event', e.id));
      continue;
    end if;
    v_prev := e.punched_at;
    if not v_has_in then
      v_has_in := true; v_in_id := e.id; v_in_at := e.punched_at; v_in_status := e.status; v_in_day := e.local_day; continue;
    end if;
    -- Unknown-direction punches retain the existing ambiguity safeguard; explicit exits can close longer valid sessions.
    if e.punched_at - v_in_at > interval '16 hours' and not (v_in_status in (0,3,4) and e.status in (1,2,5) and e.punched_at - v_in_at <= interval '24 hours') then
      perform nexus_chronos_private.emit(p_serial, p_pin, v_uses_status, v_in_id, v_in_at, v_in_status, v_in_day, null, null, null);
      v_in_id := e.id; v_in_at := e.punched_at; v_in_status := e.status; v_in_day := e.local_day; continue;
    end if;
    perform nexus_chronos_private.emit(p_serial, p_pin, v_uses_status, v_in_id, v_in_at, v_in_status, v_in_day, e.id, e.punched_at, e.status);
    v_has_in := false;
  end loop;
  if v_has_in then
    perform nexus_chronos_private.emit(p_serial, p_pin, v_uses_status, v_in_id, v_in_at, v_in_status, v_in_day, null, null, null);
  end if;
end $function$;

CREATE OR REPLACE FUNCTION nexus_payroll_private.chronos_days(p_from date, p_to date, p_worker uuid DEFAULT NULL::uuid)
 RETURNS TABLE(worker_id uuid, day date, minutes integer, review boolean, clock_in timestamp with time zone, clock_out timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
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

CREATE OR REPLACE FUNCTION nexus_payroll_private.chronos_live_session()
 RETURNS bigint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select s.id from nexus_chronos_private.sessions s
 join nexus_chronos_private.events i on i.id=s.in_event
 join nexus_chronos_private.events o on o.id=s.out_event
 join nexus_chronos_private.stations st on st.id=i.station_id and st.id=o.station_id and st.revoked_at is null
 join nexus_payroll_private.chronos_links() l on l.link_id=(nexus_chronos_private.link_at(s.device_serial,s.pin,s.work_day)).id
 join lateral nexus_payroll_private.chronos_days(s.work_day,s.work_day,l.worker_id) d on not d.review
 where s.state='closed' and s.minutes between 1 and 1440 and i.source='adms' and o.source='adms'
   and i.punched_at>=now()-interval '24 hours' and o.punched_at<=now()
   and i.received_at>=now()-interval '24 hours' and o.received_at>=now()-interval '24 hours'
   and st.last_seen_at>now()-interval '3 minutes' and st.device_serial=s.device_serial
 order by s.out_at desc limit 1;
$function$;

CREATE OR REPLACE FUNCTION nexus_payroll_private.preview_worker(p_worker uuid, p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare per nexus_payroll_private.periods;v_lines jsonb;v_advances jsonb;v_gross bigint;v_advance bigint;v_paid bigint;v_minutes integer;issues boolean;v_name text;v_carry bigint;
begin

 if p_worker is null or not (exists(select 1 from public.dtf_profiles where id=p_worker and role::text not in ('admin','client')) or (exists(select 1 from nexus_chronos_private.personnel where id=p_worker) and not exists(select 1 from public.dtf_profiles where id=p_worker))) or p_from is null or p_to is null or p_from>p_to or p_to-p_from>366 or p_to>(now() at time zone 'Africa/Algiers')::date then raise exception 'فترة أو عامل غير صالح';end if;
 select * into per from nexus_payroll_private.periods where worker_id=p_worker and from_day=p_from and to_day=p_to;
 if found then
  select coalesce(sum(amount),0) into v_paid from nexus_payroll_private.slips where period_id=per.id;
  return per.snapshot||jsonb_build_object('paid',v_paid,'remaining',greatest(0,(per.snapshot->>'gross')::bigint-(per.snapshot->>'advance')::bigint-v_paid),'carryOut',greatest(0,(per.snapshot->>'advance')::bigint-(per.snapshot->>'gross')::bigint));
 end if;
 if exists(select 1 from nexus_payroll_private.periods where worker_id=p_worker and from_day<=p_to and to_day>=p_from) then raise exception 'الفترة تتداخل مع كشف محفوظ؛ اختر نفس الفترة الأصلية';end if;
  perform nexus_payroll_private.check_period_order(p_worker,p_from,p_to);
  with combined as (
   select day,minutes,review,clock_in,clock_out,'zkteco'::text source,null::text reason
   from nexus_payroll_private.chronos_days(p_from,p_to,p_worker)
  ), valued as (
   select c.*,r.rate,case when c.review or r.rate is null then null else (nexus_payroll_private.smart_daily(c.day,c.minutes,r.rate)->>'amount')::bigint end amount,
   case when c.review or r.rate is null then '{}'::jsonb else nexus_payroll_private.smart_daily(c.day,c.minutes,r.rate)-'amount' end as breakdown
   from combined c left join lateral(select rate from nexus_payroll_private.rates where worker_id=p_worker and effective<=c.day order by effective desc limit 1)r on true
  )
  select coalesce(jsonb_agg(jsonb_build_object('date',day,'minutes',minutes,'review',review,'source',source,'reason',reason,'in',clock_in,'out',clock_out,'rate',rate,'amount',amount)||coalesce(breakdown,'{}'::jsonb) order by day),'[]'::jsonb),coalesce(sum(amount),0),coalesce(sum(minutes),0),coalesce(bool_or(amount is null),false)
  into v_lines,v_gross,v_minutes,issues from valued;

 select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'workerId',a.worker_id,'date',a.day,'amount',a.amount,'note',a.note,'at',a.at,'method',a.method) order by a.day,a.at),'[]'::jsonb),coalesce(sum(a.amount),0) into v_advances,v_advance
 from nexus_payroll_private.advances a where a.worker_id=p_worker and a.day<=p_to
 and not exists(select 1 from nexus_payroll_private.periods h where h.worker_id=p_worker and (a.day between h.from_day and h.to_day or exists(select 1 from jsonb_array_elements(h.snapshot->'advances') j where j->>'id'=a.id::text)));
 select coalesce((select greatest(0,(h.snapshot->>'advance')::bigint-(h.snapshot->>'gross')::bigint) from nexus_payroll_private.periods h where h.worker_id=p_worker and h.to_day<p_from order by h.to_day desc limit 1),0) into v_carry;
 v_advance:=v_advance+v_carry;
 select coalesce((select full_name from public.dtf_profiles where id=p_worker),(select full_name from nexus_chronos_private.personnel where id=p_worker)) into v_name;
 return jsonb_build_object('workerId',p_worker,'workerName',v_name,'from',p_from,'to',p_to,'lines',v_lines,'advances',v_advances,'gross',v_gross,'advance',v_advance,'minutes',v_minutes,'paid',0,'remaining',greatest(0,v_gross-v_advance),'carryIn',v_carry,'carryOut',greatest(0,v_advance-v_gross),'issues',(issues or not nexus_payroll_private.chronos_sync_ready() or not exists(select 1 from nexus_payroll_private.chronos_activation where verified_at is not null) or not exists(select 1 from nexus_payroll_private.chronos_links() l where l.worker_id=p_worker and l.valid_from<=p_to and (l.valid_to is null or l.valid_to>=p_from))), 'source','ZKTECO','live_verified',exists(select 1 from nexus_payroll_private.chronos_activation where verified_at is not null),'locked',false);
end$function$;

CREATE OR REPLACE FUNCTION public.chronos_account_attendance(p_from date, p_to date)
 RETURNS SETOF dtf_attendance
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid();r text:=public.dtf_my_role()::text;
begin
 if u is null or r is null or r='client' then raise exception 'not_authorized' using errcode='42501';end if;
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>30 or p_to>public.dtf_today() then raise exception 'invalid_period' using errcode='22023';end if;
 return query select s.id,s.worker_id,s.work_day,s.in_at,
 case when s.state='closed' and nexus_chronos_private.payroll_source(o.source,o.actor,o.note) and not o.ignored then s.out_at else null end,
 (s.state='anomaly' or (s.state='open' and s.in_at<now()-interval '16 hours'))::boolean
 from nexus_chronos_private.sessions s
 join nexus_chronos_private.pin_links l on l.id=(nexus_chronos_private.link_at(s.device_serial,s.pin,s.work_day)).id and l.worker_id=s.worker_id
 join nexus_chronos_private.events i on i.id=s.in_event and nexus_chronos_private.payroll_source(i.source,i.actor,i.note) and not i.ignored
 left join nexus_chronos_private.events o on o.id=s.out_event
 where s.worker_id is not null and (s.worker_id=u or r in ('admin','manager'))
 and s.work_day between p_from and p_to and s.in_at<=now()
 order by s.in_at desc;
end $function$;

CREATE OR REPLACE FUNCTION public.chronos_personnel_estimate(p_kind text, p_id uuid, p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v jsonb;
begin
 perform nexus_chronos_private.require_admin();
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>366 or p_to>public.dtf_today() then raise exception 'period_invalid' using errcode='22023';end if;
 if p_kind is null or not ((p_kind='account' and exists(select 1 from public.dtf_profiles where id=p_id and role::text not in ('admin','client') and auth_user_id=id))
 or (p_kind='local' and exists(select 1 from nexus_chronos_private.personnel where id=p_id))) then raise exception 'personnel_invalid' using errcode='22023';end if;
 with valued as (
 select d.day,d.minutes,d.review,r.rate,case when d.review or r.rate is null then null else (nexus_payroll_private.smart_daily(d.day,d.minutes,r.rate)->>'amount')::bigint end amount,
 case when d.review or r.rate is null then '{}'::jsonb else nexus_payroll_private.smart_daily(d.day,d.minutes,r.rate)-'amount' end as breakdown
 from nexus_payroll_private.chronos_days(p_from,p_to,p_id) d
 left join lateral(select rate from nexus_payroll_private.rates where worker_id=p_id and effective<=d.day order by effective desc limit 1) r on true
 )
 select jsonb_build_object('estimate_only',true,'from',p_from,'to',p_to,'minutes',coalesce(sum(minutes),0),'gross_estimate',coalesce(sum(amount),0),'review_days',count(*) filter(where review),'missing_rate_days',count(*) filter(where rate is null),'lines',coalesce(jsonb_agg(jsonb_build_object('day',day,'minutes',minutes,'review',review,'rate',rate,'amount',amount)||coalesce(breakdown,'{}'::jsonb) order by day),'[]'::jsonb)) into v from valued;
 return v;
end $function$;

CREATE OR REPLACE FUNCTION public.dtf_payroll_cost_report(p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin perform nexus_payroll_private.require_admin();
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>366 or p_to>(now() at time zone 'Africa/Algiers')::date then raise exception 'فترة غير صالحة';end if;
 with closed_lines as (
  select p.worker_id,(l->>'date')::date as day,(l->>'amount')::bigint as amount,false as review
  from nexus_payroll_private.periods p cross join lateral jsonb_array_elements(p.snapshot->'lines') l
  where p.from_day<=p_to and p.to_day>=p_from and (l->>'date')::date between p_from and p_to
 ), combined as (
  select worker_id,day,minutes,review from nexus_payroll_private.chronos_days(p_from,p_to,null)
 ), open_lines as (
  select c.worker_id,c.day,case when c.review or r.rate is null then 0 else (nexus_payroll_private.smart_daily(c.day,c.minutes,r.rate)->>'amount')::bigint end amount,(c.review or r.rate is null) review
  from combined c left join lateral(select rate from nexus_payroll_private.rates where worker_id=c.worker_id and effective<=c.day order by effective desc limit 1)r on true
  where not exists(select 1 from nexus_payroll_private.periods p where p.worker_id=c.worker_id and c.day between p.from_day and p.to_day)
 ), daily as (
  select day,sum(amount) amount,count(*) filter(where review) pending,count(*) entries from (select * from closed_lines union all select * from open_lines)x group by day
 )
 select jsonb_build_object('days',coalesce((select jsonb_agg(jsonb_build_object('day',g::date,'amount',coalesce(d.amount,0),'pending',coalesce(d.pending,0),'entries',coalesce(d.entries,0)) order by g) from generate_series(p_from,p_to,interval '1 day')g left join daily d on d.day=g::date),'[]'::jsonb),
 'gross',coalesce((select sum(amount) from daily),0),'pending',coalesce((select sum(pending) from daily),0),'entries',coalesce((select sum(entries) from daily),0),
 'advances',coalesce((select sum(amount) from nexus_payroll_private.advances where day between p_from and p_to),0),
 'payments',coalesce((select sum(amount) from nexus_payroll_private.slips where (at at time zone 'Africa/Algiers')::date between p_from and p_to),0),
 'cash_payments',coalesce((select sum(amount) from nexus_payroll_private.slips where snapshot->>'method'='cash' and (at at time zone 'Africa/Algiers')::date between p_from and p_to),0),
 'cash_advances',coalesce((select sum(amount) from nexus_payroll_private.advances where method='cash' and day between p_from and p_to),0),
 'unknown_advances',coalesce((select sum(amount) from nexus_payroll_private.advances where method='unknown' and day between p_from and p_to),0),
 'workers_without_rate',coalesce((select count(*) from (select id from public.dtf_profiles where active and role::text not in ('admin','client') union select id from nexus_chronos_private.personnel where active) p where not exists(select 1 from nexus_payroll_private.rates r where r.worker_id=p.id and r.effective<=p_to)),0)) into result;
 return result;
end$function$;
DO $verify$
DECLARE a jsonb; n integer;
BEGIN
 FOR n IN 0..1440 LOOP
  a:=nexus_payroll_private.smart_daily(date '2026-12-19',n,30000);
  IF (a->>'normal_minutes')::int+(a->>'overtime_minutes')::int<>n OR (a->>'meal_amount')::bigint>20000 OR (a->>'amount')::bigint<>(a->>'normal_amount')::bigint+(a->>'meal_amount')::bigint+(a->>'overtime_amount')::bigint THEN RAISE EXCEPTION 'smart payroll invariant failed'; END IF;
 END LOOP;
 IF (nexus_payroll_private.smart_daily(date '2026-12-19',480,30000)->>'amount')::bigint<>260000
 OR (nexus_payroll_private.smart_daily(date '2026-12-19',780,30000)->>'amount')::bigint<>485000
 OR (nexus_payroll_private.smart_daily(date '2026-12-19',360,30000)->>'amount')::bigint<>195000
 OR (nexus_payroll_private.smart_daily(date '2026-12-19',481,30000)->>'amount')::bigint<>260750
 OR (nexus_payroll_private.smart_daily(date '2026-12-18',780,30000)->>'amount')::bigint<>390000
 THEN RAISE EXCEPTION 'smart payroll examples failed'; END IF;
END $verify$;
