-- 191 · CHRONOS day rules (owner, from 2026-12-01). Replaces the rule of 181 for days covered by the smart policy.
--  * A day runs 00:00 -> 24:00 (Africa/Algiers). From 2026-12-01 a session crossing midnight is split:
--    minutes after 00:00 belong to the new day.
--  * The first 8 h worked in the day (outside 00:00-04:00) are normal hours: hourly rate + meal 25 DA/h (max 200 DA).
--  * Every minute beyond 8 h in the same day is paid at 150 %, without meal allowance (no 60-minute threshold any more,
--    the meal allowance is never cancelled).
--  * Minutes worked between 00:00 and 04:00 are paid at 150 %, without meal allowance, and do not use the 8 normal hours.
--  * Friday: normal hours are paid at 150 % and keep the meal allowance; overtime and night minutes stay at 150 %.
--  * Counted by the minute. Saved payroll periods keep their snapshots (none exists from 2026-12-01).
-- Days without a smart policy (before 2026-12-01) are computed exactly as before.
BEGIN;

DROP FUNCTION nexus_payroll_private.chronos_days(date,date,uuid);
CREATE FUNCTION nexus_payroll_private.chronos_days(p_from date, p_to date, p_worker uuid)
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
     else tstzrange((d::date)::timestamp at time zone 'Africa/Algiers',(d::date)::timestamp at time zone 'Africa/Algiers'+interval '4 hours','[)') end night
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
REVOKE ALL ON FUNCTION nexus_payroll_private.chronos_days(date,date,uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Day valuation with night minutes (00:00-04:00) and Friday.
CREATE OR REPLACE FUNCTION nexus_payroll_private.smart_daily(p_day date, p_minutes integer, p_night integer, p_rate bigint)
 RETURNS jsonb LANGUAGE sql STABLE STRICT SET search_path TO ''
AS $function$
 with policy as (
  select * from nexus_payroll_private.smart_policy_versions where superseded_at is null and effective_day<=p_day order by effective_day desc,id desc limit 1
 ), split as (
  select p.id as policy_id,p.effective_day,p.normal_minutes as threshold,p.meal_cents_per_hour,coalesce(p.overtime_percent,100) pct,
   case when p.id is null then 0 else greatest(least(p_night,p_minutes),0) end night,
   extract(isodow from p_day)=5 and p.id is not null as friday
  from (select 1) seed left join policy p on true
 ), parts as (
  select *,case when policy_id is null then p_minutes else least(p_minutes-night,threshold) end normal,
   case when policy_id is null then 0 else greatest(p_minutes-night-threshold,0) end extra
  from split
 ), valued as (
  select *,round(normal*p_rate::numeric*(case when friday then pct else 100 end)/6000)::bigint base,
   round(normal*coalesce(meal_cents_per_hour,0)::numeric/60)::bigint meal,
   round(extra*p_rate::numeric*pct/6000)::bigint overtime,
   round(night*p_rate::numeric*pct/6000)::bigint night_amount
  from parts
 )
 select jsonb_build_object('normal_minutes',normal,'overtime_minutes',extra+night,'extra_minutes',extra,'night_minutes',night,'friday',friday,
  'unpaid_minutes',0,'meal_cancelled',false,
  'normal_amount',base,'meal_amount',meal,'overtime_amount',overtime+night_amount,'night_amount',night_amount,'amount',base+meal+overtime+night_amount,
  'smart_policy',policy_id is not null,'policy_id',policy_id,'policy_effective_day',effective_day,'policy_normal_minutes',threshold,
  'policy_meal_cents_per_hour',meal_cents_per_hour,'policy_overtime_percent',case when policy_id is null then null else pct end) from valued
 where p_minutes>=0 and p_minutes<=1440 and p_night>=0 and p_rate>=0;
$function$;
REVOKE ALL ON FUNCTION nexus_payroll_private.smart_daily(date,integer,integer,bigint) FROM PUBLIC, anon, authenticated, service_role;

-- Former signature kept for any other caller: no night minutes.
CREATE OR REPLACE FUNCTION nexus_payroll_private.smart_daily(p_day date, p_minutes integer, p_rate bigint)
 RETURNS jsonb LANGUAGE sql STABLE STRICT SET search_path TO ''
AS $function$ select nexus_payroll_private.smart_daily(p_day,p_minutes,0,p_rate) $function$;

-- Callers pass the night minutes of the day.
CREATE OR REPLACE FUNCTION nexus_payroll_private.preview_worker(p_worker uuid, p_from date, p_to date)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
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
   select day,minutes,night_minutes,review,clock_in,clock_out,'zkteco'::text source,null::text reason
   from nexus_payroll_private.chronos_days(p_from,p_to,p_worker)
  ), valued as (
   select c.*,r.rate,case when c.review or r.rate is null then null else (nexus_payroll_private.smart_daily(c.day,c.minutes,c.night_minutes,r.rate)->>'amount')::bigint+(nexus_payroll_private.discipline_reward(p_worker,c.day)->>'reward_amount')::bigint end amount,
   case when c.review or r.rate is null then '{}'::jsonb else (nexus_payroll_private.smart_daily(c.day,c.minutes,c.night_minutes,r.rate)-'amount')||nexus_payroll_private.discipline_reward(p_worker,c.day) end as breakdown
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
end
$function$;

CREATE OR REPLACE FUNCTION public.dtf_payroll_cost_report(p_from date, p_to date)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
declare result jsonb;
begin perform nexus_payroll_private.require_admin();
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>366 or p_to>(now() at time zone 'Africa/Algiers')::date then raise exception 'فترة غير صالحة';end if;
 with closed_lines as (
  select p.worker_id,(l->>'date')::date as day,(l->>'amount')::bigint as amount,false as review
  from nexus_payroll_private.periods p cross join lateral jsonb_array_elements(p.snapshot->'lines') l
  where p.from_day<=p_to and p.to_day>=p_from and (l->>'date')::date between p_from and p_to
 ), combined as (
  select worker_id,day,minutes,night_minutes,review from nexus_payroll_private.chronos_days(p_from,p_to,null)
 ), open_lines as (
  select c.worker_id,c.day,case when c.review or r.rate is null then 0 else (nexus_payroll_private.smart_daily(c.day,c.minutes,c.night_minutes,r.rate)->>'amount')::bigint+(nexus_payroll_private.discipline_reward(c.worker_id,c.day)->>'reward_amount')::bigint end amount,(c.review or r.rate is null) review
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
end
$function$;

CREATE OR REPLACE FUNCTION public.chronos_personnel_estimate(p_kind text, p_id uuid, p_from date, p_to date)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
declare v jsonb;
begin
 perform nexus_chronos_private.require_admin();
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>366 or p_to>public.dtf_today() then raise exception 'period_invalid' using errcode='22023';end if;
 if p_kind is null or not ((p_kind='account' and exists(select 1 from public.dtf_profiles where id=p_id and role::text not in ('admin','client') and auth_user_id=id))
 or (p_kind='local' and exists(select 1 from nexus_chronos_private.personnel where id=p_id))) then raise exception 'personnel_invalid' using errcode='22023';end if;
 with valued as (
 select d.day,d.minutes,d.review,r.rate,case when d.review or r.rate is null then null else (nexus_payroll_private.smart_daily(d.day,d.minutes,d.night_minutes,r.rate)->>'amount')::bigint+(nexus_payroll_private.discipline_reward(p_id,d.day)->>'reward_amount')::bigint end amount,
 case when d.review or r.rate is null then '{}'::jsonb else (nexus_payroll_private.smart_daily(d.day,d.minutes,d.night_minutes,r.rate)-'amount')||nexus_payroll_private.discipline_reward(p_id,d.day) end as breakdown
 from nexus_payroll_private.chronos_days(p_from,p_to,p_id) d
 left join lateral(select rate from nexus_payroll_private.rates where worker_id=p_id and effective<=d.day order by effective desc limit 1) r on true
 )
 select jsonb_build_object('estimate_only',true,'from',p_from,'to',p_to,'minutes',coalesce(sum(minutes),0),'gross_estimate',coalesce(sum(amount),0),'review_days',count(*) filter(where review),'missing_rate_days',count(*) filter(where rate is null),'lines',coalesce(jsonb_agg(jsonb_build_object('day',day,'minutes',minutes,'review',review,'rate',rate,'amount',amount)||coalesce(breakdown,'{}'::jsonb) order by day),'[]'::jsonb)) into v from valued;
 return v;
end
$function$;

COMMIT;
