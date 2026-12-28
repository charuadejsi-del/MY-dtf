-- 242 · CHRONOS midnight close (owner decision 2026-12-29).
--  * A day closes by itself at 24:00. Whoever is still working gets an automatic entry at 00:00 on the new day.
--  * Raw punches are never rewritten: the cut is computed, so a later real exit or a correction always wins.
--  * From 2026-12-28, a first punch at or after 08:00 is a new entry, never the exit of the evening before.
--  * Evening entry (16:00 or later) without exit: the old day is paid until 24:00, the hours after midnight wait for
--    the exit or for an admin. An entry before 16:00 left without exit stays a missing exit on its own day
--    (a forgotten punch at 10:00 must not pay 14 hours).
BEGIN;

CREATE OR REPLACE FUNCTION nexus_chronos_private.night_carry(p_in timestamptz) RETURNS boolean
 LANGUAGE sql IMMUTABLE SET search_path TO '' AS $function$
 select (p_in at time zone 'Africa/Algiers')::date >= date '2026-12-28' and (p_in at time zone 'Africa/Algiers')::time >= time '16:00';
$function$;

-- Sessions of one calendar day, cut at midnight.
CREATE OR REPLACE FUNCTION nexus_chronos_private.day_sessions(p_serial text, p_pin text, p_day date)
 RETURNS TABLE(session_id bigint, in_at timestamptz, out_at timestamptz, minutes integer, state text, issue text, stale boolean, auto_in boolean, auto_out boolean)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $function$
 with raw as (
  select s.*,(s.work_day+1)::timestamp at time zone 'Africa/Algiers' mid
  from nexus_chronos_private.sessions s
  where s.device_serial=p_serial and s.pin=p_pin and s.work_day between p_day-1 and p_day
 ), k as (
  select r.*,
   (r.state='closed' and r.work_day>=date '2026-12-01' and r.out_at>r.mid) cut,
   (r.state='open' and r.work_day>=date '2026-12-28' and now()>=r.mid and now()<r.mid+interval '8 hours' and now()-r.in_at<=interval '16 hours') live,
   (r.out_at is null and now()>=r.mid and nexus_chronos_private.night_carry(r.in_at)) carry,
   exists(select 1 from nexus_chronos_private.anomalies a where a.device_serial=r.device_serial and a.pin=r.pin and a.ref_at=r.in_at and a.kind='missing_out' and a.resolved_at is not null) settled
  from raw r
 )
 select k.id,k.in_at,case when k.cut or k.live or k.carry then k.mid else k.out_at end,
  case when k.cut or k.live or k.carry then floor(extract(epoch from k.mid-k.in_at)/60)::integer else k.minutes end,
  case when k.live or k.carry then 'closed' else k.state end,
  case when k.live or k.carry then null else k.issue end,
  (k.state='open' and not k.live and not k.carry and now()-k.in_at>interval '16 hours'),false,(k.cut or k.live or k.carry)
 from k where k.work_day=p_day
 union all
 select k.id,k.mid,k.out_at,case when k.cut then floor(extract(epoch from k.out_at-k.mid)/60)::integer end,
  case when k.cut then 'closed' when k.live then 'open' else 'anomaly' end,
  case when k.cut or k.live then null else 'missing_out' end,false,true,false
 from k where k.work_day=p_day-1 and (k.cut or k.live or (k.carry and not k.settled))
 order by 2;
$function$;

-- Automatic midnight punches shown next to the real ones (negative id: never editable).
CREATE OR REPLACE FUNCTION nexus_chronos_private.day_auto_events(p_serial text, p_pin text, p_day date) RETURNS jsonb
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $function$
 select coalesce(jsonb_agg(x.o),'[]') from (
  select jsonb_build_object('id',-2*d.session_id,'serial',p_serial,'pin',p_pin,'at',d.in_at,'source','auto','ignored',false,'note','دخول تلقائي عند منتصف الليل','linked',true) o
  from nexus_chronos_private.day_sessions(p_serial,p_pin,p_day) d where d.auto_in
  union all
  select jsonb_build_object('id',-2*d.session_id-1,'serial',p_serial,'pin',p_pin,'at',d.out_at,'source','auto','ignored',false,'note','إغلاق تلقائي عند منتصف الليل','linked',true)
  from nexus_chronos_private.day_sessions(p_serial,p_pin,p_day) d where d.auto_out) x;
$function$;
REVOKE ALL ON FUNCTION nexus_chronos_private.night_carry(timestamptz),nexus_chronos_private.day_sessions(text,text,date),nexus_chronos_private.day_auto_events(text,text,date) FROM PUBLIC,anon,authenticated;

-- Patch the live definitions in place; any unexpected text aborts the migration.
CREATE FUNCTION pg_temp.patch(p_fn regprocedure, p_old text, p_new text) RETURNS void LANGUAGE plpgsql AS $p$
declare d text := pg_get_functiondef(p_fn);
begin
 if (length(d)-length(replace(d,p_old,'')))/length(p_old)<>1 then raise exception 'patch mismatch % : %',p_fn,left(p_old,60); end if;
 execute replace(d,p_old,p_new);
end $p$;

DO $m$
declare emit regprocedure := 'nexus_chronos_private.emit(text,text,boolean,bigint,timestamptz,smallint,date,bigint,timestamptz,smallint)';
 reb regprocedure := 'nexus_chronos_private.rebuild(text,text,timestamptz)'; dash regprocedure := 'public.chronos_dashboard(date)';
begin
 perform pg_temp.patch(reb,$a$if e.punched_at - v_in_at > interval '16 hours' and not$a$,
  $b$if (e.punched_at - v_in_at > interval '16 hours' or (v_in_day >= date '2026-12-28' and e.punched_at >= ((v_in_day + 1)::timestamp at time zone 'Africa/Algiers') + interval '8 hours')) and not$b$);
 perform pg_temp.patch(emit,$a$if now() - p_in_at <= interval '16 hours' then$a$,
  $b$if now() - p_in_at <= interval '16 hours' and not exists (select 1 from nexus_chronos_private.events x where x.device_serial = p_serial and x.pin = p_pin and not x.ignored and x.punched_at >= p_in_at + interval '60 seconds') then$b$);
 perform pg_temp.patch(emit,$a$add_anomaly(p_serial, p_pin, p_in_day, p_in_at, v_issue,$a$,
  $b$add_anomaly(p_serial, p_pin, case when v_issue = 'missing_out' and nexus_chronos_private.night_carry(p_in_at) then p_in_day + 1 else p_in_day end, p_in_at, v_issue,$b$);
 perform pg_temp.patch(dash,$a$'sessions', (select coalesce(jsonb_agg(jsonb_build_object('in_at', se.in_at, 'out_at', se.out_at, 'minutes', se.minutes, 'state', se.state, 'issue', se.issue,
            'stale', se.state = 'open' and now() - se.in_at > interval '16 hours') order by se.seq), '[]')
          from nexus_chronos_private.sessions se where se.device_serial = l.device_serial and se.pin = l.pin and se.work_day = d),
        'closed_minutes', (select coalesce(sum(se.minutes), 0) from nexus_chronos_private.sessions se
          where se.device_serial = l.device_serial and se.pin = l.pin and se.work_day = d and se.state = 'closed'),
        'open_since', (select se.in_at from$a$,
  $b$'sessions', (select coalesce(jsonb_agg(jsonb_build_object('in_at', se.in_at, 'out_at', se.out_at, 'minutes', se.minutes, 'state', se.state, 'issue', se.issue,
            'stale', se.stale, 'auto_in', se.auto_in, 'auto_out', se.auto_out) order by se.in_at), '[]')
          from nexus_chronos_private.day_sessions(l.device_serial, l.pin, d) se),
        'closed_minutes', (select coalesce(sum(se.minutes), 0) from nexus_chronos_private.day_sessions(l.device_serial, l.pin, d) se where se.state = 'closed'),
        'open_since', (select greatest(se.in_at, public.dtf_today()::timestamp at time zone 'Africa/Algiers') from$b$);
 perform pg_temp.patch(dash,$a$and se.state = 'open' and now() - se.in_at <= interval '16 hours' order by$a$,
  $b$and se.state = 'open' and now() - se.in_at <= interval '16 hours'
            and (se.work_day = public.dtf_today() or now() < (public.dtf_today()::timestamp at time zone 'Africa/Algiers') + interval '8 hours') order by$b$);
 perform pg_temp.patch('public.chronos_worker_day(uuid,date)',$a$'note', e.note) order by e.punched_at, e.id), '[]')$a$,
  $b$'note', e.note) order by e.punched_at, e.id), '[]') || nexus_chronos_private.day_auto_events(l.device_serial, l.pin, p_day)$b$);
 perform pg_temp.patch('public.chronos_worker_day(uuid,date)',$a$'issue', s.issue) order by s.seq), '[]')
                 from nexus_chronos_private.sessions s where s.device_serial = l.device_serial and s.pin = l.pin and s.work_day = p_day)$a$,
  $b$'issue', s.issue) order by s.in_at), '[]')
                 from nexus_chronos_private.day_sessions(l.device_serial, l.pin, p_day) s)$b$);
 perform pg_temp.patch('public.chronos_events(date,text,text)',$a$order by e.punched_at), '[]')$a$,
  $b$order by e.punched_at), '[]') || case when p_serial is not null and p_pin is not null then nexus_chronos_private.day_auto_events(p_serial, p_pin, p_day) else '[]'::jsonb end$b$);
 -- "Close without hours" on the new day settles only the night part; the evening and the morning punches stay.
 perform pg_temp.patch('public.chronos_day_close(text,text,date,text)',$a$  select min(s.in_at) into v_from from$a$,
  $b$  if exists (select 1 from nexus_chronos_private.day_sessions(p_serial, p_pin, p_day) d where d.auto_in and d.state <> 'closed') then
    insert into nexus_chronos_private.anomalies(device_serial, pin, work_day, ref_at, kind, severity, detail, resolved_at, resolved_by, resolution)
    select p_serial, p_pin, p_day, s.in_at, 'missing_out', 'review', jsonb_build_object('in_event', s.in_event), now(), auth.uid(), v_reason
      from nexus_chronos_private.day_sessions(p_serial, p_pin, p_day) d join nexus_chronos_private.sessions s on s.id = d.session_id
     where d.auto_in and d.state <> 'closed'
    on conflict (device_serial, pin, ref_at, kind) do update set resolved_at = now(), resolved_by = auth.uid(), resolution = v_reason;
    insert into nexus_chronos_private.audit(actor, kind, payload)
    values (auth.uid(), 'day_close', jsonb_build_object('serial', p_serial, 'pin', p_pin, 'day', p_day, 'ignored', 0, 'night', true, 'reason', v_reason));
    return 0;
  end if;
  select min(s.in_at) into v_from from$b$);
 perform pg_temp.patch('public.chronos_account_attendance(date,date)',$a$select s.id,s.worker_id,s.work_day,s.in_at,
 case when s.state='closed' and nexus_chronos_private.payroll_source(o.source,o.actor,o.note) and not o.ignored then s.out_at else null end,
 (s.state='anomaly' or (s.state='open' and s.in_at<now()-interval '16 hours'))::boolean$a$,
  $b$select case when d.auto_in then -s.id else s.id end,s.worker_id,g.day,d.in_at,
 case when d.state='closed' and (s.out_event is null or (nexus_chronos_private.payroll_source(o.source,o.actor,o.note) and not o.ignored)) then d.out_at else null end,
 (d.state='anomaly' or d.stale)::boolean$b$);
 perform pg_temp.patch('public.chronos_account_attendance(date,date)',$a$and s.work_day between p_from and p_to and s.in_at<=now()
 order by s.in_at desc$a$,$b$and s.work_day between p_from-1 and p_to and s.in_at<=now()
 and g.day between p_from and p_to
 order by d.in_at desc$b$);
 perform pg_temp.patch('public.chronos_account_attendance(date,date)',$a$ left join nexus_chronos_private.events o on o.id=s.out_event
$a$,$b$ left join nexus_chronos_private.events o on o.id=s.out_event
 cross join lateral (values(s.work_day),(s.work_day+1)) g(day)
 join lateral nexus_chronos_private.day_sessions(s.device_serial,s.pin,g.day) d on d.session_id=s.id
$b$);
end $m$;

CREATE OR REPLACE FUNCTION nexus_payroll_private.chronos_days(p_from date, p_to date, p_worker uuid)
 RETURNS TABLE(worker_id uuid, day date, minutes integer, review boolean, clock_in timestamptz, clock_out timestamptz, night_minutes integer)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
 with links as materialized(select * from nexus_payroll_private.chronos_links() l where (p_worker is null or l.worker_id=p_worker) and l.valid_from<=p_to and (l.valid_to is null or l.valid_to>=p_from)),
 matched as (
  select l.worker_id,s.work_day,s.in_at,case when c.carry then c.mid else s.out_at end out_at,s.minutes,c.carry,c.mid,
   (c.carry and exists(select 1 from nexus_chronos_private.anomalies a where a.device_serial=s.device_serial and a.pin=s.pin and a.ref_at=s.in_at and a.kind='missing_out' and a.resolved_at is not null)) settled,
   case when c.carry then (i.id is not null and not i.ignored and nexus_chronos_private.payroll_source(i.source,i.actor,i.note)
    and i.punched_at=s.in_at and i.device_serial=s.device_serial and i.pin=s.pin and i.local_day=s.work_day and i.status in (0,3,4,255)
    and (s.worker_id=l.worker_id or (s.worker_id is null and exists(select 1 from nexus_chronos_private.personnel n where n.id=l.worker_id))))
   else (s.state='closed' and s.out_at>s.in_at and s.out_at<=now() and s.minutes between 0 and 1440
    and s.minutes=floor(extract(epoch from s.out_at-s.in_at)/60)::integer
    and i.id is not null and o.id is not null and not i.ignored and not o.ignored
    and nexus_chronos_private.payroll_source(i.source,i.actor,i.note) and nexus_chronos_private.payroll_source(o.source,o.actor,o.note)
    and i.punched_at=s.in_at and o.punched_at=s.out_at
    and i.device_serial=s.device_serial and o.device_serial=s.device_serial and i.pin=s.pin and o.pin=s.pin
    and i.local_day=s.work_day
    and i.status in (0,3,4,255) and o.status in (1,2,5,255)
    and (nexus_chronos_private.link_at(s.device_serial,s.pin,o.local_day)).id=l.link_id
    and (s.worker_id=l.worker_id or (s.worker_id is null and exists(select 1 from nexus_chronos_private.personnel n where n.id=l.worker_id)))) end valid
  from nexus_chronos_private.sessions s join links l on l.link_id=(nexus_chronos_private.link_at(s.device_serial,s.pin,s.work_day)).id
  cross join lateral (select (s.work_day+1)::timestamp at time zone 'Africa/Algiers' mid,
   (s.out_at is null and nexus_chronos_private.night_carry(s.in_at) and now()>=(s.work_day+1)::timestamp at time zone 'Africa/Algiers') carry) c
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
  select m.worker_id,m.work_day as day,null::timestamptz cin from matched m where m.valid is not true
  -- the part after midnight stays unpaid until the exit punch arrives (or an admin settles it)
  union all select m.worker_id,m.work_day+1,m.mid from matched m where m.carry and m.valid is true and not m.settled
 ), warnings as (
  select distinct l.worker_id,a.work_day as day from nexus_chronos_private.anomalies a join links l on l.link_id=(nexus_chronos_private.link_at(a.device_serial,a.pin,a.work_day)).id
  where a.work_day between p_from and p_to and a.resolved_at is null and (a.severity='review' or a.kind='status_mismatch')
 ), flags as (
  select x.worker_id,x.day,min(x.cin) cin from (select worker_id,day,cin from bad union all select worker_id,day,null from warnings) x group by x.worker_id,x.day
 )
 select coalesce(g.worker_id,f.worker_id),coalesce(g.day,f.day),coalesce(g.minutes,0),
   f.day is not null or coalesce(g.minutes,0)>1440 or
   coalesce(g.raw_seconds,0)>coalesce((select sum(extract(epoch from upper(r)-lower(r))) from unnest(g.spans) r),0),
   coalesce(g.clock_in,f.cin),g.clock_out,coalesce(g.night_minutes,0)
 from grouped g full join flags f on f.worker_id=g.worker_id and f.day=g.day
 where coalesce(g.day,f.day) between p_from and p_to;
$function$;

-- Self-test on one real badge at simulated times; everything inside is rolled back.
DO $t$
declare fns text[] := array['nexus_chronos_private.day_sessions(text,text,date)','nexus_chronos_private.emit(text,text,boolean,bigint,timestamptz,smallint,date,bigint,timestamptz,smallint)','nexus_payroll_private.chronos_days(date,date,uuid)'];
 defs text[] := '{}'; x text; c record; got text; w uuid := '995436af-543e-4459-9161-235fe8d16072'; sn text := 'NYU7242600228';
begin
 foreach x in array fns loop defs := defs || pg_get_functiondef(x::regprocedure); end loop;
 for c in select * from (values
  ('live at 00:30', array['28 10:40','28 12:30','28 19:30'], '29 00:30', '28=380/0/false 29=0/0/true | 00:00-open'),
  ('exit at 03:00', array['28 10:40','28 12:30','28 19:30','29 03:00'], '29 10:00', '28=380/0/false 29=180/180/false | 00:00-closed'),
  ('no exit, back at 09:00', array['28 10:40','28 12:30','28 19:30','29 09:00','29 17:00'], '29 17:30', '28=380/0/false 29=480/0/true | 00:00-anomaly 09:00-closed'),
  ('day entry forgotten', array['28 10:00','29 09:00','29 17:00'], '29 17:30', '28=0/0/true 29=480/0/false | 09:00-closed'),
  ('exit exactly at midnight', array['28 19:30','29 00:00'], '29 10:00', '28=270/0/false | '),
  ('plain day', array['28 08:00','28 16:00'], '28 17:00', '28=480/0/false | ')) v(name,punches,at,want) loop
  begin
   foreach x in array defs loop execute replace(x,'now()',quote_literal('2026-12-'||c.at||'+01')||'::timestamptz'); end loop;
   update nexus_chronos_private.events set ignored=true where device_serial=sn and pin='18' and local_day>='2026-12-28';
   delete from nexus_chronos_private.anomalies where device_serial=sn and pin='18' and work_day>='2026-12-28';
   foreach x in array c.punches loop
    insert into nexus_chronos_private.events(event_key,device_serial,pin,punched_at,local_day,status,verify,source,note,actor)
    values(encode(sha256(convert_to('t'||x,'UTF8')),'hex'),sn,'18',('2026-12-'||x||'+01')::timestamptz,('2026-12-'||left(x,2))::date,255,77,'manual','self test',w);
   end loop;
   perform nexus_chronos_private.rebuild(sn,'18','2026-12-28 00:00+01');
   select coalesce(string_agg(to_char(day,'DD')||'='||minutes||'/'||night_minutes||'/'||review,' ' order by day),'')||' | '||
    coalesce((select string_agg(to_char(d.in_at at time zone 'Africa/Algiers','HH24:MI')||'-'||d.state,' ' order by d.in_at) from nexus_chronos_private.day_sessions(sn,'18','2026-12-29') d),'')
    into got from nexus_payroll_private.chronos_days('2026-12-28','2026-12-29',w);
   raise exception 'SELFTEST:%',got;
  exception when others then
   if sqlerrm not like 'SELFTEST:%' then raise; end if;
   if sqlerrm<>'SELFTEST:'||c.want then raise exception 'self test "%" got % want %',c.name,sqlerrm,c.want; end if;
  end;
 end loop;
end $t$;

COMMIT;
