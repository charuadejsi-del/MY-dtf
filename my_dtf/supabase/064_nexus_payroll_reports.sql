-- Read-only, authoritative previews and accounting reports. No automatic change to legacy wages.
create function public.dtf_payroll_preview(p_worker uuid,p_from date,p_to date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare per nexus_payroll_private.periods;v_lines jsonb;v_advances jsonb;v_gross bigint;v_advance bigint;v_paid bigint;v_minutes integer;issues boolean;v_name text;
begin
 perform nexus_payroll_private.require_admin();
 if p_worker is null or not exists(select 1 from public.dtf_profiles where id=p_worker and role::text not in ('admin','client')) or p_from is null or p_to is null or p_from>p_to or p_to-p_from>366 or p_to>(now() at time zone 'Africa/Algiers')::date then raise exception 'فترة أو عامل غير صالح';end if;
 select * into per from nexus_payroll_private.periods where worker_id=p_worker and from_day=p_from and to_day=p_to;
 if found then
  select coalesce(sum(amount),0) into v_paid from nexus_payroll_private.slips where period_id=per.id;
  return per.snapshot||jsonb_build_object('paid',v_paid,'remaining',(per.snapshot->>'gross')::bigint-(per.snapshot->>'advance')::bigint-v_paid);
 end if;
 if exists(select 1 from nexus_payroll_private.periods where worker_id=p_worker and from_day<=p_to and to_day>=p_from) then raise exception 'الفترة تتداخل مع كشف محفوظ؛ اختر نفس الفترة الأصلية';end if;
  with attendance as (
   select work_date as day,bool_or(clock_out is null or coalesce(auto_closed,false) or clock_out<=clock_in or clock_in is null) review,
   range_agg(tstzrange(clock_in,clock_out,'[)')) filter(where clock_in is not null and clock_out>clock_in and not coalesce(auto_closed,false)) span
   from public.dtf_attendance where user_id=p_worker and work_date between p_from and p_to group by work_date
  ), durations as (
   select day,review,coalesce((select round(sum(extract(epoch from upper(r)-lower(r)))/60)::integer from unnest(span) r),0) minutes,
   (select min(lower(r)) from unnest(span) r) clock_in,(select max(upper(r)) from unnest(span) r) clock_out from attendance
  ), combined as (
   select coalesce(d.day,a.day) as day,coalesce(d.minutes,a.minutes) minutes,case when d.day is not null then false else a.review or a.minutes>1440 end review,
   case when d.day is not null then null else a.clock_in end clock_in,case when d.day is not null then null else a.clock_out end clock_out,
   case when d.day is not null then 'manual' else 'attendance' end source,d.reason
   from durations a full join (select * from nexus_payroll_private.days where worker_id=p_worker and day between p_from and p_to)d on d.day=a.day
  ), valued as (
   select c.*,r.rate,case when c.review or r.rate is null then null else round(c.minutes*r.rate::numeric/60)::bigint end amount
   from combined c left join lateral(select rate from nexus_payroll_private.rates where worker_id=p_worker and effective<=c.day order by effective desc limit 1)r on true
  )
  select coalesce(jsonb_agg(jsonb_build_object('date',day,'minutes',minutes,'review',review,'source',source,'reason',reason,'in',clock_in,'out',clock_out,'rate',rate,'amount',amount) order by day),'[]'::jsonb),coalesce(sum(amount),0),coalesce(sum(minutes),0),coalesce(bool_or(amount is null),false)
  into v_lines,v_gross,v_minutes,issues from valued;

 select coalesce(jsonb_agg(jsonb_build_object('id',id,'workerId',worker_id,'date',day,'amount',amount,'note',note,'at',at) order by day,at),'[]'::jsonb),coalesce(sum(amount),0) into v_advances,v_advance from nexus_payroll_private.advances where worker_id=p_worker and day between p_from and p_to;
 select full_name into v_name from public.dtf_profiles where id=p_worker;
 return jsonb_build_object('workerId',p_worker,'workerName',v_name,'from',p_from,'to',p_to,'lines',v_lines,'advances',v_advances,'gross',v_gross,'advance',v_advance,'minutes',v_minutes,'paid',0,'remaining',v_gross-v_advance,'issues',issues,'locked',false);
end$$;
create function public.dtf_payroll_cost_report(p_from date,p_to date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin perform nexus_payroll_private.require_admin();
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>366 or p_to>(now() at time zone 'Africa/Algiers')::date then raise exception 'فترة غير صالحة';end if;
 with closed_lines as (
  select p.worker_id,(l->>'date')::date as day,(l->>'amount')::bigint as amount,false as review
  from nexus_payroll_private.periods p cross join lateral jsonb_array_elements(p.snapshot->'lines') l
  where p.from_day<=p_to and p.to_day>=p_from and (l->>'date')::date between p_from and p_to
 ), att as (
  select user_id as worker_id,work_date as day,bool_or(clock_out is null or coalesce(auto_closed,false) or clock_out<=clock_in or clock_in is null) review,
   range_agg(tstzrange(clock_in,clock_out,'[)')) filter(where clock_in is not null and clock_out>clock_in and not coalesce(auto_closed,false)) span
  from public.dtf_attendance a where work_date between p_from and p_to and exists(select 1 from public.dtf_profiles p where p.id=a.user_id and p.role::text not in ('admin','client')) group by user_id,work_date
 ), dur as (
  select worker_id,day,review,coalesce((select round(sum(extract(epoch from upper(r)-lower(r)))/60)::integer from unnest(span) r),0) minutes from att
 ), combined as (
  select coalesce(d.worker_id,a.worker_id) worker_id,coalesce(d.day,a.day) as day,coalesce(d.minutes,a.minutes) minutes,case when d.day is not null then false else a.review or a.minutes>1440 end review
  from dur a full join (select * from nexus_payroll_private.days where day between p_from and p_to)d on d.worker_id=a.worker_id and d.day=a.day
 ), open_lines as (
  select c.worker_id,c.day,case when c.review or r.rate is null then 0 else round(c.minutes*r.rate::numeric/60)::bigint end amount,(c.review or r.rate is null) review
  from combined c left join lateral(select rate from nexus_payroll_private.rates where worker_id=c.worker_id and effective<=c.day order by effective desc limit 1)r on true
  where not exists(select 1 from nexus_payroll_private.periods p where p.worker_id=c.worker_id and c.day between p.from_day and p.to_day)
 ), daily as (
  select day,sum(amount) amount,count(*) filter(where review) pending,count(*) entries from (select * from closed_lines union all select * from open_lines)x group by day
 )
 select jsonb_build_object('days',coalesce((select jsonb_agg(jsonb_build_object('day',g::date,'amount',coalesce(d.amount,0),'pending',coalesce(d.pending,0),'entries',coalesce(d.entries,0)) order by g) from generate_series(p_from,p_to,interval '1 day')g left join daily d on d.day=g::date),'[]'::jsonb),
 'gross',coalesce((select sum(amount) from daily),0),'pending',coalesce((select sum(pending) from daily),0),'entries',coalesce((select sum(entries) from daily),0),
 'advances',coalesce((select sum(amount) from nexus_payroll_private.advances where day between p_from and p_to),0),
 'payments',coalesce((select sum(amount) from nexus_payroll_private.slips where (at at time zone 'Africa/Algiers')::date between p_from and p_to),0),
 'cash_payments',coalesce((select sum(amount) from nexus_payroll_private.slips where snapshot->>'method'='cash' and (at at time zone 'Africa/Algiers')::date between p_from and p_to),0)) into result;
 return result;
end$$;
revoke all on function public.dtf_payroll_preview(uuid,date,date),public.dtf_payroll_cost_report(date,date) from public,anon,authenticated;
grant execute on function public.dtf_payroll_preview(uuid,date,date),public.dtf_payroll_cost_report(date,date) to authenticated;
notify pgrst,'reload schema';
