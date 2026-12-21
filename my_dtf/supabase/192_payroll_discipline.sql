-- 192 · Rewards and penalties count in payroll (owner, from 2026-12-01).
--  * Every reward / penalty recorded in CHRONOS (pending or approved; rejected and cancelled excluded) counts,
--    without approval step, in the payroll period containing its date.
--  * Net minutes = reward minutes - penalty minutes, valued at the worker's hourly rate on each event's day (x 1, no meal effect).
--  * Period gross = attendance gross + net amount, never below zero. Shown in the statement, the pay slip PDF and cost reports.
--  * Days before 2026-12-01 keep the former rule (approved rewards added per day). Saved periods keep their snapshots.
BEGIN;

CREATE OR REPLACE FUNCTION nexus_payroll_private.discipline_reward(w uuid, d date)
 RETURNS jsonb LANGUAGE sql STABLE SET search_path TO ''
AS $function$
 SELECT jsonb_build_object('reward_minutes',coalesce(sum(minutes),0),'reward_amount',coalesce(sum(amount),0)) FROM nexus_payroll_private.discipline_events WHERE worker_id=w AND day=d AND d<date '2026-12-01' AND kind='reward' AND status='approved'
$function$;

CREATE OR REPLACE FUNCTION nexus_payroll_private.discipline_period(w uuid, p_from date, p_to date)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
 with v as (
  select e.day,e.kind,e.minutes,e.reason_label,e.status,case e.kind when 'reward' then 1 else -1 end sgn,
   (select r.rate from nexus_payroll_private.rates r where r.worker_id=w and r.effective<=e.day order by r.effective desc limit 1) rate
  from nexus_payroll_private.discipline_events e
  where e.worker_id=w and e.day between greatest(p_from,date '2026-12-01') and p_to and e.status in ('pending','approved')
 )
 select jsonb_build_object(
  'reward_minutes',coalesce(sum(minutes) filter(where kind='reward'),0),
  'penalty_minutes',coalesce(sum(minutes) filter(where kind='penalty'),0),
  'net_minutes',coalesce(sum(sgn*minutes),0),
  'amount',coalesce(sum(round(sgn*minutes*rate::numeric/60)) filter(where rate is not null),0)::bigint,
  'missing_rate',coalesce(bool_or(rate is null),false),
  'items',coalesce(jsonb_agg(jsonb_build_object('date',day,'kind',kind,'label',reason_label,'minutes',minutes,'status',status) order by day,kind),'[]'::jsonb))
 from v;
$function$;
REVOKE ALL ON FUNCTION nexus_payroll_private.discipline_period(uuid,date,date) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION nexus_payroll_private.preview_worker(p_worker uuid, p_from date, p_to date)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
declare per nexus_payroll_private.periods;v_disc jsonb;v_att bigint;v_lines jsonb;v_advances jsonb;v_gross bigint;v_advance bigint;v_paid bigint;v_minutes integer;issues boolean;v_name text;v_carry bigint;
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
  -- Rewards and penalties (from 2026-12-01, without approval step): net minutes at the hourly rate, period never below zero.
  v_disc:=nexus_payroll_private.discipline_period(p_worker,p_from,p_to);
  v_att:=v_gross;
  v_gross:=greatest(0,v_att+(v_disc->>'amount')::bigint);
  issues:=issues or (v_disc->>'missing_rate')::boolean;

 select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'workerId',a.worker_id,'date',a.day,'amount',a.amount,'note',a.note,'at',a.at,'method',a.method) order by a.day,a.at),'[]'::jsonb),coalesce(sum(a.amount),0) into v_advances,v_advance
 from nexus_payroll_private.advances a where a.worker_id=p_worker and a.day<=p_to
 and not exists(select 1 from nexus_payroll_private.periods h where h.worker_id=p_worker and (a.day between h.from_day and h.to_day or exists(select 1 from jsonb_array_elements(h.snapshot->'advances') j where j->>'id'=a.id::text)));
 select coalesce((select greatest(0,(h.snapshot->>'advance')::bigint-(h.snapshot->>'gross')::bigint) from nexus_payroll_private.periods h where h.worker_id=p_worker and h.to_day<p_from order by h.to_day desc limit 1),0) into v_carry;
 v_advance:=v_advance+v_carry;
 select coalesce((select full_name from public.dtf_profiles where id=p_worker),(select full_name from nexus_chronos_private.personnel where id=p_worker)) into v_name;
 return jsonb_build_object('workerId',p_worker,'workerName',v_name,'from',p_from,'to',p_to,'lines',v_lines,'advances',v_advances,'gross',v_gross,'gross_attendance',v_att,'discipline',v_disc,'advance',v_advance,'minutes',v_minutes,'paid',0,'remaining',greatest(0,v_gross-v_advance),'carryIn',v_carry,'carryOut',greatest(0,v_advance-v_gross),'issues',(issues or not nexus_payroll_private.chronos_sync_ready() or not exists(select 1 from nexus_payroll_private.chronos_activation where verified_at is not null) or not exists(select 1 from nexus_payroll_private.chronos_links() l where l.worker_id=p_worker and l.valid_from<=p_to and (l.valid_to is null or l.valid_to>=p_from))), 'source','ZKTECO','live_verified',exists(select 1 from nexus_payroll_private.chronos_activation where verified_at is not null),'locked',false);
end
$function$;

CREATE OR REPLACE FUNCTION public.dtf_payroll_cost_report(p_from date, p_to date)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
declare result jsonb;
begin perform nexus_payroll_private.require_admin();
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>366 or p_to>(now() at time zone 'Africa/Algiers')::date then raise exception 'فترة غير صالحة';end if;
 with closed_lines as (
  select p.worker_id,(l->>'date')::date as day,'att'::text src,(l->>'amount')::bigint as amount,false as review
  from nexus_payroll_private.periods p cross join lateral jsonb_array_elements(p.snapshot->'lines') l
  where p.from_day<=p_to and p.to_day>=p_from and (l->>'date')::date between p_from and p_to
 ), combined as (
  select worker_id,day,minutes,night_minutes,review from nexus_payroll_private.chronos_days(p_from,p_to,null)
 ), open_lines as (
  select c.worker_id,c.day,'att'::text src,case when c.review or r.rate is null then 0 else (nexus_payroll_private.smart_daily(c.day,c.minutes,c.night_minutes,r.rate)->>'amount')::bigint+(nexus_payroll_private.discipline_reward(c.worker_id,c.day)->>'reward_amount')::bigint end amount,(c.review or r.rate is null) review
  from combined c left join lateral(select rate from nexus_payroll_private.rates where worker_id=c.worker_id and effective<=c.day order by effective desc limit 1)r on true
  where not exists(select 1 from nexus_payroll_private.periods p where p.worker_id=c.worker_id and c.day between p.from_day and p.to_day)
 ), disc_open as (
  select e.worker_id,e.day,'disc'::text src,round(case e.kind when 'reward' then 1 else -1 end*e.minutes*r.rate::numeric/60)::bigint amount,false review
  from nexus_payroll_private.discipline_events e left join lateral(select rate from nexus_payroll_private.rates where worker_id=e.worker_id and effective<=e.day order by effective desc limit 1)r on true
  where e.day between greatest(p_from,date '2026-12-01') and p_to and e.status in ('pending','approved') and r.rate is not null
   and not exists(select 1 from nexus_payroll_private.periods p where p.worker_id=e.worker_id and e.day between p.from_day and p.to_day)
 ), disc_closed as (
  select p.worker_id,p.to_day as day,'disc'::text src,(p.snapshot->'discipline'->>'amount')::bigint amount,false review
  from nexus_payroll_private.periods p where p.snapshot ? 'discipline' and p.to_day between p_from and p_to
 ), daily as (
  select day,sum(amount) amount,count(*) filter(where review) pending,count(*) filter(where src='att') entries from (select * from closed_lines union all select * from open_lines union all select * from disc_open union all select * from disc_closed)x group by day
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
declare v jsonb;v_disc jsonb;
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
 v_disc:=nexus_payroll_private.discipline_period(p_id,p_from,p_to);
 return v||jsonb_build_object('discipline',v_disc,'gross_attendance',v->'gross_estimate','gross_estimate',greatest(0,(v->>'gross_estimate')::bigint+(v_disc->>'amount')::bigint));
end
$function$;

COMMIT;
