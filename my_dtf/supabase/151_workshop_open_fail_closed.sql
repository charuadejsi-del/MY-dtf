-- Reject sessions with no active workshop role before any opening/closing mutation.
DO $patch$
DECLARE d text; a text:='if dtf_my_role() not in (''admin'', ''manager'') then'; b text:='if auth.uid() is null or (dtf_my_role() in (''admin'', ''manager'')) is not true then';
BEGIN
 SELECT pg_get_functiondef('public.dtf_set_open(boolean,text)'::regprocedure) INTO d;
 IF strpos(d,b)>0 THEN RETURN;END IF;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'Unexpected dtf_set_open definition';END IF;
 EXECUTE replace(d,a,b);
END $patch$;
DO $test$
DECLARE u uuid:=gen_random_uuid(); denied boolean:=false; before_settings jsonb; after_settings jsonb; before_logs bigint; after_logs bigint;
BEGIN
 SELECT to_jsonb(s) INTO before_settings FROM public.dtf_settings s WHERE id=1;
 SELECT count(*) INTO before_logs FROM public.dtf_workshop_log;
 PERFORM set_config('request.jwt.claim.sub',u::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 IF public.dtf_my_role() IS NOT NULL THEN RAISE EXCEPTION 'Synthetic identity unexpectedly has a role';END IF;
 BEGIN
  PERFORM public.dtf_set_open(NOT coalesce((before_settings->>'is_open')::boolean,false),'synthetic test');
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM='خاص بالمدير والمسيّر' THEN denied:=true;ELSE RAISE;END IF;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'Missing role was not denied';END IF;
 SELECT to_jsonb(s) INTO after_settings FROM public.dtf_settings s WHERE id=1;
 SELECT count(*) INTO after_logs FROM public.dtf_workshop_log;
 IF before_settings IS DISTINCT FROM after_settings OR before_logs<>after_logs THEN RAISE EXCEPTION 'Denied operation changed data';END IF;
 IF has_function_privilege('anon','public.dtf_set_open(boolean,text)','EXECUTE') THEN RAISE EXCEPTION 'Anonymous grant';END IF;
END $test$;
