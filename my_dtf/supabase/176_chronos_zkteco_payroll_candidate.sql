-- 176 candidate: ZKTeco is the only source for NEW payroll periods.
-- 175 must precede 176 in one deployment; do not enable on production before live validation.
-- Existing payroll days and dtf_attendance remain archived; saved financial snapshots remain authoritative.
-- This does NOT change application login / industrial work authorization or the collector.
create table nexus_payroll_private.chronos_activation (
 id boolean primary key default true check(id),
 verified_at timestamptz,
 verified_by uuid,
 verification_session bigint,
 check ((verified_at is null and verified_by is null and verification_session is null) or
        (verified_at is not null and verified_by is not null and verification_session is not null))
);
alter table nexus_payroll_private.chronos_activation enable row level security;
revoke all on nexus_payroll_private.chronos_activation from public,anon,authenticated;
insert into nexus_payroll_private.chronos_activation(id) values(true);

-- One owner per effective PIN/day. Account/local UUIDs share the financial identity registry.
create or replace function nexus_payroll_private.chronos_links()
returns table(link_id bigint,worker_id uuid,device_serial text,pin text,valid_from date,valid_to date)
language sql stable security definer set search_path='' as $$
 select l.id,coalesce(l.worker_id,m.personnel_id),l.device_serial,l.pin,l.valid_from,l.valid_to
 from nexus_chronos_private.pin_links l
 left join nexus_chronos_private.personnel_links m on m.link_id=l.id and m.released_at is null
 where (l.worker_id is not null and exists(select 1 from public.dtf_profiles p where p.id=l.worker_id and p.role::text not in ('admin','client')))
    or (l.worker_id is null and m.personnel_id is not null and exists(select 1 from nexus_chronos_private.personnel n where n.id=m.personnel_id));
$$;

create or replace function nexus_payroll_private.chronos_days(p_from date,p_to date,p_worker uuid default null)
returns table(worker_id uuid,day date,minutes integer,review boolean,clock_in timestamptz,clock_out timestamptz)
language sql stable security definer set search_path='' as $$
 with links as materialized(select * from nexus_payroll_private.chronos_links() l where (p_worker is null or l.worker_id=p_worker) and l.valid_from<=p_to and (l.valid_to is null or l.valid_to>=p_from)),
 matched as (
  select l.worker_id,s.work_day,s.in_at,s.out_at,s.minutes,
   (s.state='closed' and s.out_at>s.in_at and s.out_at<=now() and s.minutes between 0 and 720
    and s.minutes=floor(extract(epoch from s.out_at-s.in_at)/60)::integer
    and i.id is not null and o.id is not null and not i.ignored and not o.ignored
    and i.source in ('adms','historical') and o.source in ('adms','historical')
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
$$;

-- A live validation requires two real ADMS events from the same active station, a valid
-- closed session, recent heartbeat, and an explicit admin confirmation of the physical test.
create or replace function nexus_payroll_private.chronos_live_session()
returns bigint language sql stable security definer set search_path='' as $$
 select s.id from nexus_chronos_private.sessions s
 join nexus_chronos_private.events i on i.id=s.in_event
 join nexus_chronos_private.events o on o.id=s.out_event
 join nexus_chronos_private.stations st on st.id=i.station_id and st.id=o.station_id and st.revoked_at is null
 join nexus_payroll_private.chronos_links() l on l.link_id=(nexus_chronos_private.link_at(s.device_serial,s.pin,s.work_day)).id
 join lateral nexus_payroll_private.chronos_days(s.work_day,s.work_day,l.worker_id) d on not d.review
 where s.state='closed' and s.minutes between 1 and 720 and i.source='adms' and o.source='adms'
   and i.punched_at>=now()-interval '24 hours' and o.punched_at<=now()
   and i.received_at>=now()-interval '24 hours' and o.received_at>=now()-interval '24 hours'
   and st.last_seen_at>now()-interval '3 minutes' and st.device_serial=s.device_serial
 order by s.out_at desc limit 1;
$$;
create or replace function nexus_payroll_private.chronos_sync_ready()
returns boolean language sql stable security definer set search_path='' as $$
 select count(*)>0 and coalesce(bool_and(coalesce(last_seen_at>now()-interval '3 minutes',false)
  and coalesce(health->'pending'='0'::jsonb,false) and coalesce(health->'retry'='0'::jsonb,false)),false)
 from nexus_chronos_private.stations where revoked_at is null;
$$;
revoke all on function nexus_payroll_private.chronos_sync_ready() from public,anon,authenticated;
create or replace function public.chronos_payroll_readiness()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform nexus_chronos_private.require_admin();
 return jsonb_build_object('source','ZKTECO','sync_ready',nexus_payroll_private.chronos_sync_ready(),'verified_at',(select verified_at from nexus_payroll_private.chronos_activation),
 'live_test_ready',nexus_payroll_private.chronos_live_session() is not null,
 'test_session',(select jsonb_build_object('id',s.id,'pin',s.pin,'serial',s.device_serial,'in_at',s.in_at,'out_at',s.out_at,'minutes',s.minutes) from nexus_chronos_private.sessions s where s.id=nexus_payroll_private.chronos_live_session()),
 'live_punches',(select count(*) from nexus_chronos_private.events where source='adms' and not ignored),
 'unlinked_workers',(select count(*) from (select id from public.dtf_profiles where active and role::text not in ('admin','client') union all select id from nexus_chronos_private.personnel where active) w
 where not exists(select 1 from nexus_payroll_private.chronos_links() l where l.worker_id=w.id and l.valid_from<=public.dtf_today() and (l.valid_to is null or l.valid_to>=public.dtf_today()))));
end $$;
create or replace function public.chronos_payroll_verify_live(p_session bigint,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare v bigint;
begin
 perform nexus_chronos_private.require_admin();
 if length(trim(coalesce(p_reason,''))) not between 10 and 200 then raise exception 'invalid_correction' using errcode='22023';end if;
 select nexus_payroll_private.chronos_live_session() into v;
 if v is null or v is distinct from p_session or not nexus_payroll_private.chronos_sync_ready() then raise exception 'chronos_live_test_required' using errcode='22023';end if;
 update nexus_payroll_private.chronos_activation set verified_at=now(),verified_by=auth.uid(),verification_session=v where id=true;
 insert into nexus_chronos_private.audit(actor,kind,payload) values(auth.uid(),'payroll_live_verified',jsonb_build_object('session',v,'reason',trim(p_reason)));
end $$;
revoke all on function nexus_payroll_private.chronos_links(),nexus_payroll_private.chronos_days(date,date,uuid),nexus_payroll_private.chronos_live_session() from public,anon,authenticated;
revoke all on function public.chronos_payroll_readiness(),public.chronos_payroll_verify_live(bigint,text) from public,anon;
grant execute on function public.chronos_payroll_readiness(),public.chronos_payroll_verify_live(bigint,text) to authenticated;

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
 return jsonb_build_object('workerId',p_worker,'workerName',v_name,'from',p_from,'to',p_to,'lines',v_lines,'advances',v_advances,'gross',v_gross,'advance',v_advance,'minutes',v_minutes,'paid',0,'remaining',greatest(0,v_gross-v_advance),'carryIn',v_carry,'carryOut',greatest(0,v_advance-v_gross),'issues',(issues or not nexus_payroll_private.chronos_sync_ready() or not exists(select 1 from nexus_payroll_private.chronos_activation where verified_at is not null) or not exists(select 1 from nexus_payroll_private.chronos_links() l where l.worker_id=p_worker and l.valid_from<=p_to and (l.valid_to is null or l.valid_to>=p_from))), 'source','ZKTECO','live_verified',exists(select 1 from nexus_payroll_private.chronos_activation where verified_at is not null),'locked',false);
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
 ), combined as (
  select worker_id,day,minutes,review from nexus_payroll_private.chronos_days(p_from,p_to,null)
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

-- Retire legacy/manual hour writes, without deleting their historical data.
create or replace function public.dtf_payroll_day(p_worker uuid,p_day date,p_minutes integer,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
begin perform nexus_payroll_private.require_admin();raise exception 'chronos_device_only' using errcode='22023';end $$;
create or replace function public.chronos_personnel_confirm_day(p_id uuid,p_day date,p_expected_minutes integer,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
begin perform nexus_chronos_private.require_admin();raise exception 'chronos_device_only' using errcode='22023';end $$;
-- Old clients cannot retroactively change rates in a saved period.
create or replace function public.dtf_payroll_rate(p_worker uuid,p_from date,p_rate bigint)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform nexus_payroll_private.lock_worker(p_worker);
 if p_from is null or p_rate is null or p_rate not between 1 and 10000000000 then raise exception 'rate_invalid' using errcode='22023';end if;
 if exists(select 1 from nexus_payroll_private.periods where worker_id=p_worker and to_day>=p_from) then raise exception 'rate_closed_period' using errcode='22023';end if;
 insert into nexus_payroll_private.rates(worker_id,effective,rate,actor) values(p_worker,p_from,p_rate,auth.uid()) on conflict(worker_id,effective) do update set rate=excluded.rate,actor=excluded.actor,at=now();
 insert into nexus_payroll_private.audit(worker_id,actor,kind,payload) values(p_worker,auth.uid(),'rate',jsonb_build_object('from',p_from,'rate',p_rate));
end $$;

-- A paid period is immutable even when a PIN is subsequently corrected or reused.
-- These guards protect both account-based and non-account workers; no raw punch is removed.
create or replace function nexus_payroll_private.assert_unpaid_link(p_worker uuid,p_from date,p_to date)
returns void language plpgsql security definer set search_path='' as $$
begin
 if p_worker is null then return;end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('payroll:'||p_worker::text,0));
 if exists(select 1 from nexus_payroll_private.periods p where p.worker_id=p_worker and p.to_day>=p_from and (p_to is null or p.from_day<=p_to)) then
 raise exception 'chronos_paid_link_locked' using errcode='22023';end if;
end $$;
create or replace function nexus_payroll_private.guard_chronos_pin()
returns trigger language plpgsql security definer set search_path='' as $$
declare a uuid;b uuid;lo date;hi date;
begin
 if tg_op<>'INSERT' then
  a:=coalesce(old.worker_id,(select personnel_id from nexus_chronos_private.personnel_links where link_id=old.id and released_at is null));
 end if;
 if tg_op<>'DELETE' then
  b:=coalesce(new.worker_id,(select personnel_id from nexus_chronos_private.personnel_links where link_id=new.id and released_at is null));
 end if;
 if tg_op='UPDATE' and (old.device_serial,old.pin,old.worker_id,old.valid_from) is not distinct from (new.device_serial,new.pin,new.worker_id,new.valid_from) then
  if old.valid_to is distinct from new.valid_to then
   lo:=least(coalesce(old.valid_to,'infinity'::date),coalesce(new.valid_to,'infinity'::date))+1;
   hi:=greatest(coalesce(old.valid_to,'infinity'::date),coalesce(new.valid_to,'infinity'::date));
   perform nexus_payroll_private.assert_unpaid_link(a,lo,hi);
  end if;
  return new;
 end if;
 if tg_op<>'INSERT' then perform nexus_payroll_private.assert_unpaid_link(a,old.valid_from,old.valid_to);end if;
 if tg_op<>'DELETE' then perform nexus_payroll_private.assert_unpaid_link(b,new.valid_from,new.valid_to);return new;end if;
 return old;
end $$;
create trigger chronos_paid_pin_guard before insert or update or delete on nexus_chronos_private.pin_links
for each row execute function nexus_payroll_private.guard_chronos_pin();
create or replace function nexus_payroll_private.guard_chronos_personnel_link()
returns trigger language plpgsql security definer set search_path='' as $$
declare l nexus_chronos_private.pin_links;
begin
 if tg_op='UPDATE' and (old.link_id,old.personnel_id,old.released_at) is not distinct from (new.link_id,new.personnel_id,new.released_at) then return new;end if;
 if tg_op<>'INSERT' and old.released_at is null then
  select * into l from nexus_chronos_private.pin_links where id=old.link_id;
  perform nexus_payroll_private.assert_unpaid_link(old.personnel_id,l.valid_from,l.valid_to);
 end if;
 if tg_op<>'DELETE' and new.released_at is null then
  select * into l from nexus_chronos_private.pin_links where id=new.link_id;
  perform nexus_payroll_private.assert_unpaid_link(new.personnel_id,l.valid_from,l.valid_to);
 end if;
 if tg_op='DELETE' then return old;end if;return new;
end $$;
create trigger chronos_paid_personnel_link_guard before insert or update or delete on nexus_chronos_private.personnel_links
for each row execute function nexus_payroll_private.guard_chronos_personnel_link();
revoke all on function nexus_payroll_private.assert_unpaid_link(uuid,date,date),nexus_payroll_private.guard_chronos_pin(),nexus_payroll_private.guard_chronos_personnel_link() from public,anon,authenticated;

-- The personnel preview and official open-period calculations share exactly the same source.
create or replace function public.chronos_personnel_estimate(p_kind text,p_id uuid,p_from date,p_to date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v jsonb;
begin
 perform nexus_chronos_private.require_admin();
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>366 or p_to>public.dtf_today() then raise exception 'period_invalid' using errcode='22023';end if;
 if p_kind is null or not ((p_kind='account' and exists(select 1 from public.dtf_profiles where id=p_id and role::text not in ('admin','client') and auth_user_id=id))
 or (p_kind='local' and exists(select 1 from nexus_chronos_private.personnel where id=p_id))) then raise exception 'personnel_invalid' using errcode='22023';end if;
 with valued as (
 select d.day,d.minutes,d.review,r.rate,case when d.review or r.rate is null then null else round(d.minutes*r.rate::numeric/60)::bigint end amount
 from nexus_payroll_private.chronos_days(p_from,p_to,p_id) d
 left join lateral(select rate from nexus_payroll_private.rates where worker_id=p_id and effective<=d.day order by effective desc limit 1) r on true
 )
 select jsonb_build_object('estimate_only',true,'from',p_from,'to',p_to,'minutes',coalesce(sum(minutes),0),'gross_estimate',coalesce(sum(amount),0),'review_days',count(*) filter(where review),'missing_rate_days',count(*) filter(where rate is null),'lines',coalesce(jsonb_agg(jsonb_build_object('day',day,'minutes',minutes,'review',review,'rate',rate,'amount',amount) order by day),'[]'::jsonb)) into v from valued;
 return v;
end $$;
