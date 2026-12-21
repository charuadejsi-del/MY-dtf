-- Global effective-dated SMART PAYROLL X policy; historical snapshots remain immutable.
CREATE TABLE nexus_payroll_private.smart_policy_versions (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 effective_day date NOT NULL CHECK (effective_day>=date '2026-12-19'),
 normal_minutes integer NOT NULL CHECK (normal_minutes BETWEEN 60 AND 1440),
 meal_cents_per_hour integer NOT NULL CHECK (meal_cents_per_hour BETWEEN 0 AND 1000000),
 overtime_percent integer NOT NULL CHECK (overtime_percent BETWEEN 100 AND 500),
 changed_by uuid,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE nexus_payroll_private.smart_policy_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON nexus_payroll_private.smart_policy_versions FROM PUBLIC,anon,authenticated;
CREATE INDEX smart_policy_effective_idx ON nexus_payroll_private.smart_policy_versions(effective_day DESC,id DESC);
INSERT INTO nexus_payroll_private.smart_policy_versions(effective_day,normal_minutes,meal_cents_per_hour,overtime_percent) VALUES(date '2026-12-19',480,2500,150);

CREATE OR REPLACE FUNCTION nexus_payroll_private.smart_daily(p_day date,p_minutes integer,p_rate bigint)
RETURNS jsonb LANGUAGE sql STABLE STRICT SET search_path TO '' AS $smart$
 WITH policy AS (
 SELECT * FROM nexus_payroll_private.smart_policy_versions WHERE effective_day<=p_day ORDER BY effective_day DESC,id DESC LIMIT 1
 ), split AS (
 SELECT least(p_minutes,coalesce(p.normal_minutes,p_minutes)) normal,
 greatest(p_minutes-coalesce(p.normal_minutes,p_minutes),0) extra,
 p.id AS policy_id,p.effective_day,p.normal_minutes AS threshold,p.meal_cents_per_hour,p.overtime_percent
 FROM (SELECT 1) seed LEFT JOIN policy p ON true
 ), valued AS (
 SELECT *,round(normal*p_rate::numeric/60)::bigint base,
 round(normal*coalesce(meal_cents_per_hour,0)::numeric/60)::bigint meal,
 round(extra*p_rate::numeric*coalesce(overtime_percent,100)/6000)::bigint overtime FROM split
 )
 SELECT jsonb_build_object('normal_minutes',normal,'overtime_minutes',extra,'normal_amount',base,'meal_amount',meal,'overtime_amount',overtime,'amount',base+meal+overtime,'smart_policy',policy_id IS NOT NULL,'policy_id',policy_id,'policy_effective_day',effective_day,'policy_normal_minutes',threshold,'policy_meal_cents_per_hour',meal_cents_per_hour,'policy_overtime_percent',overtime_percent) FROM valued
 WHERE p_minutes>=0 AND p_minutes<=1440 AND p_rate>=0;
$smart$;
REVOKE ALL ON FUNCTION nexus_payroll_private.smart_daily(date,integer,bigint) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.chronos_smart_policy_get()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $get$
DECLARE d date := (now() AT TIME ZONE 'Africa/Algiers')::date; result jsonb;
BEGIN
 PERFORM nexus_payroll_private.require_admin();
 SELECT jsonb_build_object('today',d,'earliest_effective',d+1,
 'revision',(SELECT max(id) FROM nexus_payroll_private.smart_policy_versions),
 'active',(SELECT to_jsonb(v)-'changed_by' FROM nexus_payroll_private.smart_policy_versions v WHERE effective_day<=d ORDER BY effective_day DESC,id DESC LIMIT 1),
 'scheduled',coalesce((SELECT jsonb_agg(to_jsonb(v)-'changed_by' ORDER BY effective_day) FROM (SELECT DISTINCT ON(effective_day) * FROM nexus_payroll_private.smart_policy_versions WHERE effective_day>d ORDER BY effective_day,id DESC) v),'[]'::jsonb),
 'history',coalesce((SELECT jsonb_agg(to_jsonb(v)-'changed_by' ORDER BY id DESC) FROM (SELECT * FROM nexus_payroll_private.smart_policy_versions ORDER BY id DESC LIMIT 50) v),'[]'::jsonb)) INTO result;
 RETURN result;
END $get$;
REVOKE ALL ON FUNCTION public.chronos_smart_policy_get() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.chronos_smart_policy_get() TO authenticated;

CREATE FUNCTION public.chronos_smart_policy_save(p_effective_day date,p_normal_minutes integer,p_meal_cents_per_hour integer,p_overtime_percent integer,p_expected_revision bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $save$
DECLARE d date := (now() AT TIME ZONE 'Africa/Algiers')::date; current_revision bigint;
BEGIN
 PERFORM nexus_payroll_private.require_admin();
 IF p_effective_day IS NULL OR p_effective_day<=d OR p_effective_day>d+366 OR
 p_normal_minutes IS NULL OR p_normal_minutes NOT BETWEEN 60 AND 1440 OR
 p_meal_cents_per_hour IS NULL OR p_meal_cents_per_hour NOT BETWEEN 0 AND 1000000 OR
 p_overtime_percent IS NULL OR p_overtime_percent NOT BETWEEN 100 AND 500
 THEN RAISE EXCEPTION 'قيم إعدادات الأجور غير صالحة'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('chronos-smart-policy',0));
 SELECT max(id) INTO current_revision FROM nexus_payroll_private.smart_policy_versions;
 IF current_revision IS DISTINCT FROM p_expected_revision THEN RAISE EXCEPTION 'تم تغيير الإعدادات، حدّث الصفحة وأعد المحاولة'; END IF;
 INSERT INTO nexus_payroll_private.smart_policy_versions(effective_day,normal_minutes,meal_cents_per_hour,overtime_percent,changed_by)
 VALUES(p_effective_day,p_normal_minutes,p_meal_cents_per_hour,p_overtime_percent,auth.uid());
 RETURN public.chronos_smart_policy_get();
END $save$;
REVOKE ALL ON FUNCTION public.chronos_smart_policy_save(date,integer,integer,integer,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.chronos_smart_policy_save(date,integer,integer,integer,bigint) TO authenticated;

DO $verify$
DECLARE a jsonb; n integer; future date := greatest(date '2026-12-20',(now() AT TIME ZONE 'Africa/Algiers')::date+1);
BEGIN
 FOR n IN 0..1440 LOOP
 a:=nexus_payroll_private.smart_daily(date '2026-12-19',n,30000);
 IF (a->>'normal_minutes')::int+(a->>'overtime_minutes')::int<>n OR (a->>'meal_amount')::bigint>20000 OR (a->>'amount')::bigint<>(a->>'normal_amount')::bigint+(a->>'meal_amount')::bigint+(a->>'overtime_amount')::bigint THEN RAISE EXCEPTION 'policy invariant failed'; END IF;
 END LOOP;
 IF (nexus_payroll_private.smart_daily(date '2026-12-19',780,30000)->>'amount')::bigint<>485000 OR (nexus_payroll_private.smart_daily(date '2026-12-18',780,30000)->>'amount')::bigint<>390000 THEN RAISE EXCEPTION 'historical policy regression'; END IF;
 BEGIN
 INSERT INTO nexus_payroll_private.smart_policy_versions(effective_day,normal_minutes,meal_cents_per_hour,overtime_percent) VALUES(future,420,3000,200);
 a:=nexus_payroll_private.smart_daily(future,540,30000);
 IF (a->>'normal_minutes')::int<>420 OR (a->>'overtime_minutes')::int<>120 OR (a->>'meal_amount')::bigint<>21000 OR (a->>'amount')::bigint<>351000 THEN RAISE EXCEPTION 'changed policy example failed'; END IF;
 RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='rollback synthetic policy';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
 END;
END $verify$;
