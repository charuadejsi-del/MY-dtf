-- Fail closed on nullable role/ownership checks. Preserve existing authorized roles and function bodies.
DO $patch$
DECLARE f regprocedure; d text; old_guard text; new_guard text;
BEGIN
 FOR f,old_guard,new_guard IN SELECT * FROM (VALUES
 ('public.dtf_client_service_prices_of(uuid)'::regprocedure,
 'if not (p_client = auth.uid() or dtf_is_staff_admin() or dtf_my_role() = ''counter'') then',
 'if auth.uid() is null or dtf_my_role() is null or (p_client = auth.uid() or dtf_is_staff_admin() or dtf_my_role() = ''counter'') is not true then'),
 ('public.dtf_client_detail(uuid)'::regprocedure,
 'if not (dtf_is_staff_admin() or dtf_my_role() = ''counter'') then',
 'if auth.uid() is null or (dtf_is_staff_admin() or dtf_my_role() = ''counter'') is not true then'),
 ('public.dtf_clients_board(text)'::regprocedure,
 'if not (dtf_is_staff_admin() or dtf_my_role() = ''counter'') then',
 'if auth.uid() is null or (dtf_is_staff_admin() or dtf_my_role() = ''counter'') is not true then'),
 ('public.dtf_order_unclaim(uuid)'::regprocedure,
 'if not (dtf_is_staff_admin() or o.printer_id = auth.uid()) then',
 'if auth.uid() is null or dtf_my_role() is null or (dtf_is_staff_admin() or o.printer_id = auth.uid()) is not true then')
 ) AS v(f,old_guard,new_guard) LOOP
  SELECT pg_get_functiondef(f) INTO d;
  IF strpos(d,new_guard)>0 THEN CONTINUE; END IF;
  IF (length(d)-length(replace(d,old_guard,'')))/length(old_guard)<>1 THEN RAISE EXCEPTION 'Unexpected definition for %',f; END IF;
  EXECUTE replace(d,old_guard,new_guard);
 END LOOP;
END $patch$;

-- Negative verification with an unassigned synthetic identity; no customer records are returned or changed.
DO $verify$
DECLARE u uuid:=gen_random_uuid(); f text; denied boolean; actual_role text;
BEGIN
 IF EXISTS(SELECT 1 FROM public.dtf_profiles WHERE id=u) THEN RAISE EXCEPTION 'Unexpected test identity'; END IF;
 PERFORM set_config('request.jwt.claim.sub',u::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 SELECT public.dtf_my_role()::text INTO actual_role;
 IF auth.uid() IS DISTINCT FROM u OR actual_role IS NOT NULL THEN RAISE EXCEPTION 'Invalid test identity'; END IF;
 FOREACH f IN ARRAY ARRAY['select public.dtf_client_service_prices_of($1)','select public.dtf_client_detail($1)','select public.dtf_clients_board($1::text)'] LOOP
  denied:=false;
  BEGIN
   EXECUTE f USING u;
  EXCEPTION WHEN raise_exception THEN
   IF SQLERRM <> 'غير مسموح' THEN RAISE; END IF;
   denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Unauthorized request accepted'; END IF;
 END LOOP;
 IF (false OR NULL::boolean) IS TRUE THEN RAISE EXCEPTION 'Invalid authorization predicate'; END IF;
END $verify$;
