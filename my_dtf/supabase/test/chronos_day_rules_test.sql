-- Run on a throwaway database: psql -v ON_ERROR_STOP=1 -f test/chronos_day_rules_test.sql (from my_dtf/supabase)
-- Owner's day rules (191). Rate 10000 cents/h = 100 DA/h; meal 25 DA/h; 2026-12-20 Sunday, 2026-12-18 Friday.
DO $$BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;END IF;END$$;
CREATE SCHEMA nexus_payroll_private;
CREATE TABLE nexus_payroll_private.smart_policy_versions(id int,effective_day date,normal_minutes int,meal_cents_per_hour bigint,overtime_percent int,superseded_at timestamptz);
INSERT INTO nexus_payroll_private.smart_policy_versions VALUES(3,'2026-12-01',480,2500,150,null);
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


DO $$
DECLARE c record;
BEGIN
 FOR c IN SELECT * FROM (VALUES
  ('8h sunday',          date '2026-12-20',480,0,  100000::bigint),  -- 800 + meal 200
  ('11h sunday',         date '2026-12-20',660,0,  145000),          -- 800 + 200 + 3h x 150
  ('8h20 sunday',        date '2026-12-20',500,0,  105000),          -- minutes count: 20 min x 150
  ('6h sunday',          date '2026-12-20',360,0,   75000),          -- 600 + meal 150
  ('00-04 then 08-16',   date '2026-12-21',720,240,160000),          -- 1000 + 4h x 150, night not in the 8h
  ('8h friday',          date '2026-12-18',480,0,  140000),          -- 8h x 150 + meal 200
  ('10h friday',         date '2026-12-18',600,0,  170000),          -- + 2h x 150
  ('november unchanged', date '2026-11-20',660,0,  110000)           -- no policy: previous behaviour
 ) v(label,d,m,n,expected) LOOP
  IF (nexus_payroll_private.smart_daily(c.d,c.m,c.n,10000)->>'amount')::bigint<>c.expected THEN
   RAISE EXCEPTION '% : got %, expected %',c.label,nexus_payroll_private.smart_daily(c.d,c.m,c.n,10000)->>'amount',c.expected;
  END IF;
 END LOOP;
 IF nexus_payroll_private.smart_daily(date '2026-12-20',660,10000)<>nexus_payroll_private.smart_daily(date '2026-12-20',660,0,10000) THEN RAISE EXCEPTION '3-arg compatibility'; END IF;
 IF (nexus_payroll_private.smart_daily(date '2026-12-20',660,0,10000)->>'meal_cancelled')::boolean THEN RAISE EXCEPTION 'meal must never be cancelled'; END IF;
 RAISE NOTICE 'chronos_day_rules_test: OK';
END $$;
