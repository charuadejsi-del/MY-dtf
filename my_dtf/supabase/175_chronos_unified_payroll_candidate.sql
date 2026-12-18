-- CANDIDATE ONLY — do not apply without approval of FK replacement.
-- 175: unified payroll identity, preserving all existing ledger rows and UUIDs.
-- No account creation, no table/row deletion, no change to LEGACY attendance source.
-- Must be run atomically. Existing five FK constraints are replaced with validated
-- FKs to the new registry, which in turn protects the original account or personnel.
create table nexus_payroll_private.worker_identity (
 id uuid primary key,
 account_id uuid unique references public.dtf_profiles(id),
 personnel_id uuid unique references nexus_chronos_private.personnel(id),
 check ((account_id=id and personnel_id is null) or (personnel_id=id and account_id is null)),
 check (num_nonnulls(account_id,personnel_id)=1)
);
alter table nexus_payroll_private.worker_identity enable row level security;
revoke all on nexus_payroll_private.worker_identity from public,anon,authenticated;
do $$ begin
 if exists(select 1 from public.dtf_profiles p join nexus_chronos_private.personnel n on n.id=p.id) then
   raise exception 'payroll_identity_collision';
 end if;
end $$;
insert into nexus_payroll_private.worker_identity(id,account_id)
select id,id from (select worker_id as id from nexus_payroll_private.rates union select worker_id as id from nexus_payroll_private.days union select worker_id as id from nexus_payroll_private.advances union select worker_id as id from nexus_payroll_private.periods union select worker_id as id from nexus_payroll_private.slips) x;
insert into nexus_payroll_private.worker_identity(id,personnel_id)
select id,id from nexus_chronos_private.personnel;
alter table nexus_payroll_private.rates add constraint rates_worker_identity_fkey foreign key(worker_id) references nexus_payroll_private.worker_identity(id) not valid;
alter table nexus_payroll_private.rates validate constraint rates_worker_identity_fkey;
alter table nexus_payroll_private.days add constraint days_worker_identity_fkey foreign key(worker_id) references nexus_payroll_private.worker_identity(id) not valid;
alter table nexus_payroll_private.days validate constraint days_worker_identity_fkey;
alter table nexus_payroll_private.advances add constraint advances_worker_identity_fkey foreign key(worker_id) references nexus_payroll_private.worker_identity(id) not valid;
alter table nexus_payroll_private.advances validate constraint advances_worker_identity_fkey;
alter table nexus_payroll_private.periods add constraint periods_worker_identity_fkey foreign key(worker_id) references nexus_payroll_private.worker_identity(id) not valid;
alter table nexus_payroll_private.periods validate constraint periods_worker_identity_fkey;
alter table nexus_payroll_private.slips add constraint slips_worker_identity_fkey foreign key(worker_id) references nexus_payroll_private.worker_identity(id) not valid;
alter table nexus_payroll_private.slips validate constraint slips_worker_identity_fkey;
-- Old FKs must be removed only after the replacement FKs are validated.
alter table nexus_payroll_private.rates drop constraint rates_worker_id_fkey;
alter table nexus_payroll_private.days drop constraint days_worker_id_fkey;
alter table nexus_payroll_private.advances drop constraint advances_worker_id_fkey;
alter table nexus_payroll_private.periods drop constraint periods_worker_id_fkey;
alter table nexus_payroll_private.slips drop constraint slips_worker_id_fkey;

-- Register new workers lazily inside the same transaction as a payroll mutation.
CREATE OR REPLACE FUNCTION nexus_payroll_private.lock_worker(w uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$begin
 perform nexus_payroll_private.require_admin();
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('payroll:'||w::text,0));
 if exists(select 1 from public.dtf_profiles where id=w) then
   if not exists(select 1 from public.dtf_profiles where id=w and role::text not in ('admin','client')) or exists(select 1 from nexus_chronos_private.personnel where id=w) then raise exception 'عامل غير موجود';end if;
   insert into nexus_payroll_private.worker_identity(id,account_id) values(w,w) on conflict(id) do nothing;
   if not exists(select 1 from nexus_payroll_private.worker_identity where id=w and account_id=w) then raise exception 'payroll_identity_collision';end if;
 elsif exists(select 1 from nexus_chronos_private.personnel where id=w) then
   insert into nexus_payroll_private.worker_identity(id,personnel_id) values(w,w) on conflict(id) do nothing;
   if not exists(select 1 from nexus_payroll_private.worker_identity where id=w and personnel_id=w) then raise exception 'payroll_identity_collision';end if;
 else raise exception 'عامل غير موجود';end if;
end$function$;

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

 select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'workerId',a.worker_id,'date',a.day,'amount',a.amount,'note',a.note,'at',a.at,'method',a.method) order by a.day,a.at),'[]'::jsonb),coalesce(sum(a.amount),0) into v_advances,v_advance
 from nexus_payroll_private.advances a where a.worker_id=p_worker and a.day<=p_to
 and not exists(select 1 from nexus_payroll_private.periods h where h.worker_id=p_worker and (a.day between h.from_day and h.to_day or exists(select 1 from jsonb_array_elements(h.snapshot->'advances') j where j->>'id'=a.id::text)));
 select coalesce((select greatest(0,(h.snapshot->>'advance')::bigint-(h.snapshot->>'gross')::bigint) from nexus_payroll_private.periods h where h.worker_id=p_worker and h.to_day<p_from order by h.to_day desc limit 1),0) into v_carry;
 v_advance:=v_advance+v_carry;
 select coalesce((select full_name from public.dtf_profiles where id=p_worker),(select full_name from nexus_chronos_private.personnel where id=p_worker)) into v_name;
 return jsonb_build_object('workerId',p_worker,'workerName',v_name,'from',p_from,'to',p_to,'lines',v_lines,'advances',v_advances,'gross',v_gross,'advance',v_advance,'minutes',v_minutes,'paid',0,'remaining',greatest(0,v_gross-v_advance),'carryIn',v_carry,'carryOut',greatest(0,v_advance-v_gross),'issues',issues,'locked',false);
end$function$;

CREATE OR REPLACE FUNCTION nexus_payroll_private.notify_worker()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if exists(select 1 from nexus_payroll_private.worker_identity where id=new.worker_id and personnel_id=new.worker_id) then return new; end if;
 if to_regclass('public.dtf_notifications') is not null then
  insert into public.dtf_notifications(user_id,title,body) values(new.worker_id,
   case when tg_table_name='advances' then 'تسجيل تسبيق' else 'كشف أجر جديد' end,
   'تم تحديث حساب أجرك. راجع قسم الأجور للاطلاع على التفاصيل.');
 end if;
 begin
  perform nexus_push_private.personal_event(new.worker_id,'pro','payroll');
 exception when others then raise warning 'Payroll push unavailable';end;
 return new;
end$function$;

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
 'cash_payments',coalesce((select sum(amount) from nexus_payroll_private.slips where snapshot->>'method'='cash' and (at at time zone 'Africa/Algiers')::date between p_from and p_to),0),
 'cash_advances',coalesce((select sum(amount) from nexus_payroll_private.advances where method='cash' and day between p_from and p_to),0),
 'unknown_advances',coalesce((select sum(amount) from nexus_payroll_private.advances where method='unknown' and day between p_from and p_to),0),
 'workers_without_rate',coalesce((select count(*) from (select id from public.dtf_profiles where active and role::text not in ('admin','client') union select id from nexus_chronos_private.personnel where active) p where not exists(select 1 from nexus_payroll_private.rates r where r.worker_id=p.id and r.effective<=p_to)),0)) into result;
 return result;
end$function$;

CREATE OR REPLACE FUNCTION public.chronos_personnel_directory()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 perform nexus_chronos_private.require_admin();
 return (select coalesce(jsonb_agg(x.o order by x.o->>'name',x.o->>'id'),'[]'::jsonb) from (
  select jsonb_build_object('kind','account','id',p.id,'name',p.full_name,'job',p.role::text,'active',p.active,
   'rates',coalesce((select jsonb_agg(jsonb_build_object('effective',r.effective,'rate',r.rate) order by r.effective desc) from nexus_payroll_private.rates r where r.worker_id=p.id),'[]'::jsonb),
   'links',coalesce((select jsonb_agg(jsonb_build_object('serial',l.device_serial,'pin',l.pin,'from',l.valid_from) order by l.device_serial,l.pin) from nexus_chronos_private.pin_links l where l.worker_id=p.id and l.valid_to is null),'[]'::jsonb)) o
  from public.dtf_profiles p where p.role::text not in ('admin','client') and p.auth_user_id=p.id
  union all
  select jsonb_build_object('kind','local','id',p.id,'name',p.full_name,'job',p.job,'active',p.active,
   'rates',coalesce((select jsonb_agg(jsonb_build_object('effective',r.effective,'rate',r.rate) order by r.effective desc) from nexus_payroll_private.rates r where r.worker_id=p.id),'[]'::jsonb),
   'links',coalesce((select jsonb_agg(jsonb_build_object('serial',l.device_serial,'pin',l.pin,'from',l.valid_from) order by l.device_serial,l.pin) from nexus_chronos_private.personnel_links m join nexus_chronos_private.pin_links l on l.id=m.link_id where m.personnel_id=p.id and m.released_at is null and l.valid_to is null and l.worker_id is null),'[]'::jsonb)) o
  from nexus_chronos_private.personnel p
 ) x);
end $function$;

CREATE OR REPLACE FUNCTION public.chronos_personnel_estimate(p_kind text, p_id uuid, p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
   else (select rate from nexus_payroll_private.rates where worker_id=p_id and effective<=coalesce(d.day,w.day) order by effective desc limit 1) end rate,
   coalesce(d.day,w.day) work_day
  from daily d full join warnings w on w.day=d.day
 ), lines as (
  select work_day,minutes,review,rate,case when review or rate is null then null else round(minutes*rate::numeric/60)::bigint end amount from valued
 )
 select jsonb_build_object('estimate_only',true,'from',p_from,'to',p_to,'minutes',coalesce(sum(minutes),0),'gross_estimate',coalesce(sum(amount),0),'review_days',count(*) filter(where review),'missing_rate_days',count(*) filter(where rate is null),'lines',coalesce(jsonb_agg(jsonb_build_object('day',work_day,'minutes',minutes,'review',review,'rate',rate,'amount',amount) order by work_day),'[]'::jsonb)) into v_result from lines;
 return v_result;
end $function$;

CREATE OR REPLACE FUNCTION public.chronos_personnel_rate(p_kind text, p_id uuid, p_effective date, p_rate bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
   perform nexus_payroll_private.lock_worker(p_id);
   if exists(select 1 from nexus_payroll_private.periods where worker_id=p_id and to_day>=p_effective) then raise exception 'rate_closed_period' using errcode='22023'; end if;
   perform public.dtf_payroll_rate(p_id,p_effective,p_rate);
 else raise exception 'personnel_invalid' using errcode='22023'; end if;
end $function$;

-- Copy previously approved estimate rates to canonical ledger once; preserve source history.
-- Existing account rates are never overwritten.
insert into nexus_payroll_private.rates(worker_id,effective,rate,actor,at)
select personnel_id,effective,rate,actor,at from nexus_chronos_private.personnel_estimate_rates;

-- Manual, explicit approval of a completed ZKTeco day for a worker without a login.
-- LEGACY continues unchanged for existing accounts; no automatic payroll posting.
create or replace function public.chronos_personnel_confirm_day(p_id uuid,p_day date,p_expected_minutes integer,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare v jsonb; l jsonb;
begin
 perform nexus_chronos_private.require_admin();
 if p_day is null or p_day>=public.dtf_today() or p_expected_minutes is null or p_expected_minutes not between 1 and 1440 or length(trim(coalesce(p_reason,''))) not between 3 and 200 then raise exception 'invalid_correction' using errcode='22023';end if;
 if not exists(select 1 from nexus_chronos_private.personnel where id=p_id and active) then raise exception 'personnel_invalid' using errcode='22023';end if;
 perform nexus_payroll_private.lock_worker(p_id);
 v:=public.chronos_personnel_estimate('local',p_id,p_day,p_day);
 select value into l from jsonb_array_elements(v->'lines') where value->>'day'=p_day::text;
 if l is null or coalesce((l->>'review')::boolean,true) or (l->>'minutes')::integer is distinct from p_expected_minutes or l->>'rate' is null then raise exception 'chronos_day_not_ready' using errcode='22023';end if;
 perform public.dtf_payroll_day(p_id,p_day,p_expected_minutes,'ZKTeco: '||trim(p_reason));
 insert into nexus_chronos_private.audit(actor,kind,payload) values(auth.uid(),'personnel_day_confirm',jsonb_build_object('personnel',p_id,'day',p_day,'minutes',p_expected_minutes,'reason',trim(p_reason)));
end $$;
revoke all on function public.chronos_personnel_confirm_day(uuid,date,integer,text) from public,anon;
grant execute on function public.chronos_personnel_confirm_day(uuid,date,integer,text) to authenticated;
