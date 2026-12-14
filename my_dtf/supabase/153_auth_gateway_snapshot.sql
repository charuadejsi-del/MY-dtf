-- Only aggregate Auth gateway counts; no credentials, IPs, user identifiers or raw logs.
CREATE TABLE IF NOT EXISTS nexus_security_private.auth_token_snapshot(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 window_start timestamptz NOT NULL,
 window_end timestamptz NOT NULL,
 collected_at timestamptz NOT NULL DEFAULT now(),
 login_ok bigint NOT NULL CHECK(login_ok>=0),
 login_failed bigint NOT NULL CHECK(login_failed>=0),
 refresh_ok bigint NOT NULL CHECK(refresh_ok>=0),
 refresh_failed bigint NOT NULL CHECK(refresh_failed>=0),
 rate_limited bigint NOT NULL CHECK(rate_limited>=0),
 token_requests bigint NOT NULL CHECK(token_requests>=0),
 CHECK(window_end-window_start=interval '24 hours'),
 CHECK(window_end<=collected_at),
 CHECK(token_requests>=login_ok+login_failed+refresh_ok+refresh_failed),
 CHECK(rate_limited<=token_requests)
);
ALTER TABLE nexus_security_private.auth_token_snapshot ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE nexus_security_private.auth_token_snapshot FROM PUBLIC,anon,authenticated;
DO $patch$
DECLARE d text; a text:=' ''events'',coalesce('; b text;
BEGIN
 SELECT pg_get_functiondef('public.dtf_security_overview()'::regprocedure) INTO d;
 IF strpos(d,'''auth_token_metrics''')>0 THEN RETURN; END IF;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'Unexpected security overview';END IF;
 b:=$extra$ 'auth_token_metrics',(SELECT jsonb_build_object('window_start',s.window_start,'window_end',s.window_end,'collected_at',s.collected_at,'login_ok',s.login_ok,'login_failed',s.login_failed,'refresh_ok',s.refresh_ok,'refresh_failed',s.refresh_failed,'rate_limited',s.rate_limited,'token_requests',s.token_requests,'stale',s.window_end<now()-interval '2 hours') FROM nexus_security_private.auth_token_snapshot s WHERE singleton),
$extra$;
 EXECUTE replace(d,a,b||chr(10)||a);
END $patch$;
DO $test$
DECLARE u uuid:=gen_random_uuid(); a uuid; v jsonb; denied boolean:=false;
BEGIN
 IF has_table_privilege('anon','nexus_security_private.auth_token_snapshot','SELECT') OR has_table_privilege('authenticated','nexus_security_private.auth_token_snapshot','SELECT') OR has_table_privilege('authenticated','nexus_security_private.auth_token_snapshot','INSERT') OR has_table_privilege('authenticated','nexus_security_private.auth_token_snapshot','UPDATE') THEN RAISE EXCEPTION 'Snapshot grant not private';END IF;
 PERFORM set_config('request.jwt.claim.sub',u::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 BEGIN PERFORM public.dtf_security_overview(); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Non-admin accepted';END IF;
 SELECT id INTO a FROM public.dtf_profiles WHERE active AND role='admin' LIMIT 1;
 IF a IS NULL THEN RAISE EXCEPTION 'Missing admin fixture';END IF;
 PERFORM set_config('request.jwt.claim.sub',a::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
 v:=public.dtf_security_overview();
 IF NOT(v ? 'auth_token_metrics') THEN RAISE EXCEPTION 'Missing auth metrics';END IF;
 IF has_function_privilege('anon','public.dtf_security_overview()','EXECUTE') THEN RAISE EXCEPTION 'Anonymous overview grant';END IF;
END $test$;
