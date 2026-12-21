-- Backdate the initial approved policy to 1 December, without touching payroll snapshots.
ALTER TABLE nexus_payroll_private.smart_policy_versions
 DROP CONSTRAINT smart_policy_versions_effective_day_check,
 ADD CONSTRAINT smart_policy_versions_effective_day_check CHECK(effective_day>=date '2026-12-01'),
 ADD COLUMN superseded_at timestamptz;
DO $backdate$
DECLARE seed nexus_payroll_private.smart_policy_versions;
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('chronos-smart-policy',0));
 SELECT * INTO STRICT seed FROM nexus_payroll_private.smart_policy_versions WHERE effective_day=date '2026-12-19' AND normal_minutes=480 AND meal_cents_per_hour=2500 AND overtime_percent=150;
 IF (SELECT count(*) FROM nexus_payroll_private.smart_policy_versions)<>1 THEN RAISE EXCEPTION 'Policy changed since inspection'; END IF;
 IF EXISTS(SELECT 1 FROM nexus_payroll_private.periods WHERE from_day<=date '2026-12-18' AND to_day>=date '2026-12-01') THEN RAISE EXCEPTION 'Closed payroll period overlaps backdate'; END IF;
 UPDATE nexus_payroll_private.smart_policy_versions SET superseded_at=now() WHERE id=seed.id;
 INSERT INTO nexus_payroll_private.smart_policy_versions(effective_day,normal_minutes,meal_cents_per_hour,overtime_percent) VALUES(date '2026-12-01',seed.normal_minutes,seed.meal_cents_per_hour,seed.overtime_percent);
END $backdate$;
CREATE OR REPLACE FUNCTION nexus_payroll_private.smart_daily(p_day date,p_minutes integer,p_rate bigint)
RETURNS jsonb LANGUAGE sql STABLE STRICT SET search_path TO '' AS $smart$
 WITH policy AS (
 SELECT * FROM nexus_payroll_private.smart_policy_versions WHERE superseded_at IS NULL AND effective_day<=p_day ORDER BY effective_day DESC,id DESC LIMIT 1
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


CREATE OR REPLACE FUNCTION public.chronos_smart_policy_get()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $get$
DECLARE d date := (now() AT TIME ZONE 'Africa/Algiers')::date; result jsonb;
BEGIN
 PERFORM nexus_payroll_private.require_admin();
 SELECT jsonb_build_object('today',d,'earliest_effective',date '2026-12-01',
 'revision',(SELECT max(id) FROM nexus_payroll_private.smart_policy_versions),
 'active',(SELECT to_jsonb(v)-'changed_by' FROM nexus_payroll_private.smart_policy_versions v WHERE superseded_at IS NULL AND effective_day<=d ORDER BY effective_day DESC,id DESC LIMIT 1),
 'scheduled',coalesce((SELECT jsonb_agg(to_jsonb(v)-'changed_by' ORDER BY effective_day) FROM (SELECT DISTINCT ON(effective_day) * FROM nexus_payroll_private.smart_policy_versions WHERE superseded_at IS NULL AND effective_day>d ORDER BY effective_day,id DESC) v),'[]'::jsonb),
 'history',coalesce((SELECT jsonb_agg(to_jsonb(v)-'changed_by' ORDER BY id DESC) FROM (SELECT * FROM nexus_payroll_private.smart_policy_versions ORDER BY id DESC LIMIT 50) v),'[]'::jsonb)) INTO result;
 RETURN result;
END $get$;
REVOKE ALL ON FUNCTION public.chronos_smart_policy_get() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.chronos_smart_policy_get() TO authenticated;


CREATE OR REPLACE FUNCTION public.chronos_smart_policy_save(p_effective_day date,p_normal_minutes integer,p_meal_cents_per_hour integer,p_overtime_percent integer,p_expected_revision bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $save$
DECLARE d date := (now() AT TIME ZONE 'Africa/Algiers')::date; current_revision bigint;
BEGIN
 PERFORM nexus_payroll_private.require_admin();
 IF p_effective_day IS NULL OR p_effective_day<date '2026-12-01' OR p_effective_day>d+366 OR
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
DECLARE d date; v jsonb;
BEGIN
 FOR d IN SELECT g::date FROM generate_series(date '2026-12-01',date '2026-12-19',interval '1 day') g LOOP
 v:=nexus_payroll_private.smart_daily(d,780,30000);
 IF (v->>'amount')::bigint<>485000 OR (v->>'meal_amount')::bigint<>20000 OR (v->>'policy_effective_day')::date<>date '2026-12-01' THEN RAISE EXCEPTION 'Retroactive policy regression'; END IF;
 END LOOP;
 IF (nexus_payroll_private.smart_daily(date '2026-11-30',780,30000)->>'amount')::bigint<>390000 THEN RAISE EXCEPTION 'Pre-policy historical regression'; END IF;
END $verify$;
