-- Run on a throwaway database: psql -v ON_ERROR_STOP=1 -f test/payroll_discipline_test.sql (from my_dtf/supabase)
DO $$BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;END IF;END$$;
CREATE SCHEMA nexus_payroll_private;
CREATE TABLE nexus_payroll_private.rates(worker_id uuid,effective date,rate bigint);
CREATE TABLE nexus_payroll_private.discipline_events(worker_id uuid,day date,kind text,reason_label text,minutes int,status text,amount bigint default 0);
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


-- Worker A: 100 DA/h (10000 cents). Worker B: rate changes on 2026-12-15.
INSERT INTO nexus_payroll_private.rates VALUES ('00000000-0000-0000-0000-00000000000a','2026-01-01',10000),
 ('00000000-0000-0000-0000-00000000000b','2026-01-01',10000),('00000000-0000-0000-0000-00000000000b','2026-12-15',20000);
INSERT INTO nexus_payroll_private.discipline_events VALUES
 ('00000000-0000-0000-0000-00000000000a','2026-12-05','penalty','Retard',120,'pending',0),   -- counted without approval
 ('00000000-0000-0000-0000-00000000000a','2026-12-06','reward','Bon travail',60,'approved',10000),
 ('00000000-0000-0000-0000-00000000000a','2026-12-07','penalty','Annulee',90,'cancelled',0), -- excluded
 ('00000000-0000-0000-0000-00000000000a','2026-12-08','reward','Refusee',30,'rejected',0),   -- excluded
 ('00000000-0000-0000-0000-00000000000a','2026-11-20','reward','Novembre',60,'approved',10000),-- before 2026-12-01: legacy rule
 ('00000000-0000-0000-0000-00000000000b','2026-12-10','reward','R',120,'pending',0),
 ('00000000-0000-0000-0000-00000000000b','2026-12-20','penalty','P',60,'pending',0);
DO $$
DECLARE a jsonb:=nexus_payroll_private.discipline_period('00000000-0000-0000-0000-00000000000a','2026-11-01','2026-12-31');
        b jsonb:=nexus_payroll_private.discipline_period('00000000-0000-0000-0000-00000000000b','2026-12-01','2026-12-31');
BEGIN
 -- A: penalties 2 h, rewards 1 h -> net -1 h = -100 DA
 IF a->>'penalty_minutes'<>'120' OR a->>'reward_minutes'<>'60' OR a->>'net_minutes'<>'-60' OR (a->>'amount')::bigint<>-10000 THEN RAISE EXCEPTION 'A: %',a; END IF;
 IF jsonb_array_length(a->'items')<>2 THEN RAISE EXCEPTION 'A items: cancelled/rejected/november must be excluded %',a->'items'; END IF;
 -- B: reward 2 h at 100 DA, penalty 1 h at 200 DA (rate of its own day) -> +200 - 200 = 0 ; net minutes +60
 IF b->>'net_minutes'<>'60' OR (b->>'amount')::bigint<>0 THEN RAISE EXCEPTION 'B: %',b; END IF;
 -- Period filter: only events inside the period
 IF (nexus_payroll_private.discipline_period('00000000-0000-0000-0000-00000000000a','2026-12-06','2026-12-06')->>'amount')::bigint<>10000 THEN RAISE EXCEPTION 'period filter'; END IF;
 -- Legacy per-day reward only before 2026-12-01
 IF (nexus_payroll_private.discipline_reward('00000000-0000-0000-0000-00000000000a','2026-11-20')->>'reward_amount')::bigint<>10000 THEN RAISE EXCEPTION 'legacy november'; END IF;
 IF (nexus_payroll_private.discipline_reward('00000000-0000-0000-0000-00000000000a','2026-12-06')->>'reward_amount')::bigint<>0 THEN RAISE EXCEPTION 'december must not be counted twice'; END IF;
 -- Missing rate is reported
 IF NOT (nexus_payroll_private.discipline_period('00000000-0000-0000-0000-0000000000cc','2026-12-01','2026-12-31')->>'missing_rate')::boolean IS FALSE THEN RAISE EXCEPTION 'no events, no missing rate'; END IF;
 RAISE NOTICE 'payroll_discipline_test: OK';
END $$;
