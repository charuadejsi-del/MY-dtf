-- Aggregate anomaly signals only. Never collect identities, tokens, IPs or PINs.
CREATE SCHEMA IF NOT EXISTS nexus_security_private;
REVOKE ALL ON SCHEMA nexus_security_private FROM PUBLIC,anon,authenticated;
CREATE TABLE IF NOT EXISTS nexus_security_private.alerts(
 kind text NOT NULL CHECK(kind IN ('pin_limit','password_burst','permission_burst')),
 bucket timestamptz NOT NULL,
 at timestamptz NOT NULL,
 severity text NOT NULL CHECK(severity IN ('medium','high')),
 observed_count bigint NOT NULL CHECK(observed_count>0),
 PRIMARY KEY(kind,bucket)
);
ALTER TABLE nexus_security_private.alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE nexus_security_private.alerts FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION nexus_security_private.classify(p_pin bigint,p_password bigint,p_permissions bigint)
RETURNS TABLE(kind text,severity text,observed_count bigint)
LANGUAGE sql IMMUTABLE SET search_path='' AS $fn$
 SELECT v.kind,v.severity,v.n FROM (VALUES ('pin_limit','high',p_pin,1::bigint),('password_burst','medium',p_password,5::bigint),('permission_burst','medium',p_permissions,3::bigint)) AS v(kind,severity,n,threshold) WHERE v.n>=v.threshold
$fn$;
REVOKE ALL ON FUNCTION nexus_security_private.classify(bigint,bigint,bigint) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION nexus_security_private.sample()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE ts timestamptz:=now(); pin_count bigint; password_count bigint; permission_count bigint;
BEGIN
 SELECT count(*) INTO pin_count FROM nexus_station_private.switch_attempts WHERE window_start>=ts-interval '15 minutes' AND attempts>CASE WHEN scope LIKE 'worker:%' THEN 5 ELSE 20 END;
 SELECT count(*) INTO password_count FROM public.dtf_password_requests WHERE created_at>=ts-interval '15 minutes';
 SELECT count(*) INTO permission_count FROM nexus_access_private.audit WHERE at>=ts-interval '15 minutes';
 INSERT INTO nexus_security_private.alerts(kind,bucket,at,severity,observed_count)
 SELECT c.kind,date_trunc('hour',ts),ts,c.severity,c.observed_count FROM nexus_security_private.classify(pin_count,password_count,permission_count) c
 ON CONFLICT(kind,bucket) DO NOTHING;
 DELETE FROM nexus_security_private.alerts WHERE bucket<ts-interval '30 days';
END $fn$;
REVOKE ALL ON FUNCTION nexus_security_private.sample() FROM PUBLIC,anon,authenticated;
DO $patch$
DECLARE d text; old_text text:=' ''events'',coalesce('; new_text text:=' ''alerts'',coalesce((SELECT jsonb_agg(jsonb_build_object(''kind'',a.kind,''at'',a.at,''severity'',a.severity,''count'',a.observed_count) ORDER BY a.at DESC) FROM (SELECT kind,at,severity,observed_count FROM nexus_security_private.alerts WHERE at>now()-interval ''24 hours'' ORDER BY at DESC LIMIT 20) a),''[]''::jsonb),'||chr(10)||' ''events'',coalesce(';
BEGIN
 SELECT pg_get_functiondef('public.dtf_security_overview()'::regprocedure) INTO d;
 IF strpos(d,'nexus_security_private.alerts')=0 THEN
  IF (length(d)-length(replace(d,old_text,'')))/length(old_text)<>1 THEN RAISE EXCEPTION 'Unexpected overview';END IF;
  EXECUTE replace(d,old_text,new_text);
 END IF;
END $patch$;
DO $test$
DECLARE n bigint; v jsonb; a uuid; denied boolean:=false; u uuid:=gen_random_uuid();
BEGIN
 SELECT count(*) INTO n FROM nexus_security_private.classify(0,4,2); IF n<>0 THEN RAISE EXCEPTION 'Threshold false positive'; END IF;
 SELECT count(*) INTO n FROM nexus_security_private.classify(1,5,3); IF n<>3 THEN RAISE EXCEPTION 'Threshold missing'; END IF;
 IF has_table_privilege('authenticated','nexus_security_private.alerts','SELECT') OR has_function_privilege('authenticated','nexus_security_private.sample()','EXECUTE') OR has_function_privilege('anon','public.dtf_security_overview()','EXECUTE') THEN RAISE EXCEPTION 'Invalid grants'; END IF;
 PERFORM set_config('request.jwt.claim.sub',u::text,true);PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 BEGIN PERFORM public.dtf_security_overview(); EXCEPTION WHEN insufficient_privilege THEN denied:=true;END;
 IF NOT denied THEN RAISE EXCEPTION 'Nonadmin accepted';END IF;
 SELECT id INTO a FROM public.dtf_profiles WHERE active AND role='admin' LIMIT 1;
 PERFORM set_config('request.jwt.claim.sub',a::text,true);PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
 v:=public.dtf_security_overview();
 IF jsonb_typeof(v->'alerts') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Alerts missing';END IF;
END $test$;
SELECT cron.schedule('nexus-security-signals','4,19,34,49 * * * *','select nexus_security_private.sample()');
SELECT nexus_security_private.sample();
