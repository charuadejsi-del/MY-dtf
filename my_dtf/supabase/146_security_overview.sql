-- Read-only administrator security overview. No secrets, personal identifiers, new tables or polling.
CREATE OR REPLACE FUNCTION public.dtf_security_overview()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF auth.uid() IS NULL OR public.dtf_my_role() IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'غير مسموح' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object(
 'at',now(),
 'admins',(SELECT count(*) FROM public.dtf_profiles WHERE active AND role='admin'),
 'admins_mfa',(SELECT count(*) FROM public.dtf_profiles p WHERE p.active AND p.role='admin' AND EXISTS(SELECT 1 FROM auth.mfa_factors f WHERE f.user_id=p.id AND f.status='verified')),
 'recent_sessions',(SELECT count(*) FROM auth.sessions WHERE coalesce(updated_at,created_at)>now()-interval '24 hours' AND (not_after IS NULL OR not_after>now())),
 'password_requests',(SELECT count(*) FROM public.dtf_password_requests WHERE created_at>now()-interval '24 hours'),
 'permission_changes',(SELECT count(*) FROM nexus_access_private.audit WHERE at>now()-interval '24 hours'),
 'pin_limited_scopes',(SELECT count(*) FROM nexus_station_private.switch_attempts WHERE window_start>=now()-interval '15 minutes' AND attempts>CASE WHEN scope LIKE 'worker:%' THEN 5 ELSE 20 END),
 'auth_audit_rows',(SELECT count(*) FROM auth.audit_log_entries WHERE created_at>now()-interval '24 hours'),
 'events',coalesce((SELECT jsonb_agg(jsonb_build_object('at',e.at,'kind',e.kind) ORDER BY e.at DESC) FROM (
 SELECT at,'permission_change'::text kind FROM nexus_access_private.audit WHERE at>now()-interval '24 hours'
 UNION ALL SELECT created_at,'password_request'::text FROM public.dtf_password_requests WHERE created_at>now()-interval '24 hours'
 ORDER BY at DESC LIMIT 20) e),'[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.dtf_security_overview() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.dtf_security_overview() TO authenticated;
DO $test$
DECLARE admin_id uuid; other_id uuid:=gen_random_uuid(); v jsonb; denied boolean:=false;
BEGIN
 SELECT id INTO admin_id FROM public.dtf_profiles WHERE active AND role='admin' LIMIT 1;
 IF admin_id IS NULL THEN RAISE EXCEPTION 'No active admin for verification'; END IF;
 PERFORM set_config('request.jwt.claim.sub',other_id::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',other_id,'role','authenticated')::text,true);
 BEGIN PERFORM public.dtf_security_overview(); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Unauthorized access'; END IF;
 PERFORM set_config('request.jwt.claim.sub',admin_id::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'role','authenticated')::text,true);
 v:=public.dtf_security_overview();
 IF NOT(v ?& ARRAY['admins','admins_mfa','recent_sessions','auth_audit_rows','events']) OR (v->>'admins')::int<1 THEN RAISE EXCEPTION 'Invalid admin response'; END IF;
 IF has_function_privilege('anon','public.dtf_security_overview()','EXECUTE') OR NOT has_function_privilege('authenticated','public.dtf_security_overview()','EXECUTE') THEN RAISE EXCEPTION 'Invalid grants'; END IF;
END $test$;
