-- Extend the existing read-only overview without extra client polling.
DO $patch$
DECLARE d text; anchor text:=' ''events'',coalesce('; extra text;
BEGIN
 SELECT pg_get_functiondef('public.dtf_security_overview()'::regprocedure) INTO d;
 IF strpos(d,'''staff_pin_locked''')>0 THEN RETURN;END IF;
 IF (length(d)-length(replace(d,anchor,'')))/length(anchor)<>1 THEN RAISE EXCEPTION 'Unexpected overview definition';END IF;
 extra:=$extra$ 'staff_pin_locked',(SELECT count(*) FROM nexus_security_private.staff_pin_attempts WHERE failures>=5 AND window_start>now()-interval '15 minutes'),
 'staff_pin_failures',(SELECT coalesce(sum(failures),0) FROM nexus_security_private.staff_pin_attempts WHERE window_start>now()-interval '15 minutes'),
 'admin_accounts',coalesce((SELECT jsonb_agg(jsonb_build_object('name',p.full_name,'mfa',EXISTS(SELECT 1 FROM auth.mfa_factors f WHERE f.user_id=p.id AND f.status='verified'),'sessions',s.total,'aal2',s.strong) ORDER BY p.full_name,p.id) FROM public.dtf_profiles p CROSS JOIN LATERAL (SELECT count(*) total,count(*) FILTER(WHERE a.aal::text='aal2') strong FROM auth.sessions a WHERE a.user_id=p.id AND coalesce(a.updated_at,a.created_at)>now()-interval '24 hours' AND (a.not_after IS NULL OR a.not_after>now())) s WHERE p.active AND p.role='admin'),'[]'::jsonb),
 'session_devices',coalesce((SELECT jsonb_agg(jsonb_build_object('device',x.device,'count',x.n) ORDER BY x.device) FROM (SELECT CASE WHEN user_agent ILIKE '%Electron%' THEN 'windows_app' WHEN user_agent ILIKE '%Android%' OR user_agent ILIKE '%ktor%' THEN 'android' WHEN user_agent ILIKE '%iPhone%' OR user_agent ILIKE '%iPad%' THEN 'ios' WHEN user_agent ILIKE '%Mozilla%' THEN 'browser' ELSE 'unknown' END device,count(*) n FROM auth.sessions WHERE coalesce(updated_at,created_at)>now()-interval '24 hours' AND (not_after IS NULL OR not_after>now()) GROUP BY 1) x),'[]'::jsonb),
 'auth_log_available',(SELECT EXISTS(SELECT 1 FROM auth.audit_log_entries WHERE created_at>now()-interval '24 hours')),
 'last_sample',(SELECT max(d.end_time) FROM cron.job_run_details d JOIN cron.job j ON j.jobid=d.jobid WHERE j.jobname='nexus-security-signals' AND d.status='succeeded'),
$extra$;
 EXECUTE replace(d,anchor,extra||chr(10)||anchor);
END $patch$;
DO $test$
DECLARE a uuid; u uuid:=gen_random_uuid(); v jsonb; denied boolean:=false;
BEGIN
 SELECT id INTO a FROM public.dtf_profiles WHERE active AND role='admin' LIMIT 1;
 IF a IS NULL THEN RAISE EXCEPTION 'No admin';END IF;
 PERFORM set_config('request.jwt.claim.sub',u::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 BEGIN PERFORM public.dtf_security_overview();EXCEPTION WHEN insufficient_privilege THEN denied:=true;END;
 IF NOT denied THEN RAISE EXCEPTION 'Unauthorized';END IF;
 PERFORM set_config('request.jwt.claim.sub',a::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
 v:=public.dtf_security_overview();
 IF NOT(v ?& ARRAY['staff_pin_locked','staff_pin_failures','admin_accounts','session_devices','auth_log_available','last_sample']) THEN RAISE EXCEPTION 'Missing V3 fields';END IF;
 IF jsonb_array_length(v->'admin_accounts')<>(v->>'admins')::int THEN RAISE EXCEPTION 'Admin totals mismatch';END IF;
 IF (SELECT coalesce(sum((x->>'count')::int),0) FROM jsonb_array_elements(v->'session_devices') x)<>(v->>'recent_sessions')::int THEN RAISE EXCEPTION 'Session totals mismatch';END IF;
 IF has_function_privilege('anon','public.dtf_security_overview()','EXECUTE') THEN RAISE EXCEPTION 'Invalid grants';END IF;
END $test$;
