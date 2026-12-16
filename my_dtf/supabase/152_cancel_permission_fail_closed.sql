-- Fail closed when the caller has no active role. Preserve the cancellation policy.
CREATE OR REPLACE FUNCTION public.dtf_order_cancel_allowed(o public.dtf_orders)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
 SELECT auth.uid() IS NOT NULL AND coalesce(
   o.status IN ('new','in_design','ready_to_print','printing')
   AND (dtf_is_staff_admin()
     OR (dtf_my_role()='printer' AND (o.printer_id IS NULL OR o.printer_id=auth.uid()
       OR (o.machine_id IS NOT NULL AND dtf_industrial_machine_access(o.machine_id))))),false)
$function$;

-- Validate the explicit cancellation initiator; no changes to amounts or valid paths.
DO $patch$
DECLARE d text; a text:='if p_by not in (''client'',''workshop'') then'; b text:='if (p_by in (''client'',''workshop'')) is not true then';
BEGIN
 SELECT pg_get_functiondef('public.dtf_order_cancel(uuid,text,text)'::regprocedure) INTO d;
 IF strpos(d,b)>0 THEN RETURN;END IF;
 IF (length(d)-length(replace(d,a,'')))/length(a)<>1 THEN RAISE EXCEPTION 'Unexpected cancellation initiator guard';END IF;
 EXECUTE replace(d,a,b);
END $patch$;

-- Use an in-memory synthetic order record. Never update an actual order.
DO $test$
DECLARE u uuid:=gen_random_uuid(); a record; o public.dtf_orders; n integer:=0; denied boolean:=false;
BEGIN
 o.id:=gen_random_uuid();o.status:='ready_to_print';o.printer_id:=NULL;o.machine_id:=NULL;
 PERFORM set_config('request.jwt.claim.sub',u::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
 IF public.dtf_my_role() IS NOT NULL THEN RAISE EXCEPTION 'Unexpected synthetic role';END IF;
 IF public.dtf_order_cancel_allowed(o) IS DISTINCT FROM false THEN RAISE EXCEPTION 'Roleless user was not denied';END IF;
 BEGIN
  PERFORM public.dtf_order_cancel(o.id,'synthetic test',NULL);
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM='حدّد من طلب الإلغاء' THEN denied:=true;ELSE RAISE;END IF;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'Null cancellation initiator accepted';END IF;
 FOR a IN SELECT DISTINCT ON (role) id,role::text role FROM public.dtf_profiles WHERE active AND role IN ('admin','manager','printer','client') ORDER BY role,id LOOP
  PERFORM set_config('request.jwt.claim.sub',a.id::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',a.id,'role','authenticated')::text,true);
  IF public.dtf_order_cancel_allowed(o) IS DISTINCT FROM (a.role IN ('admin','manager','printer')) THEN RAISE EXCEPTION 'Unexpected role policy for %',a.role;END IF;
  IF a.role='printer' THEN
   o.printer_id:=gen_random_uuid();
   IF public.dtf_order_cancel_allowed(o) IS DISTINCT FROM false THEN RAISE EXCEPTION 'Unrelated printer allowed';END IF;
   o.printer_id:=a.id;
   IF public.dtf_order_cancel_allowed(o) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Assigned printer denied';END IF;
   o.printer_id:=NULL;
  END IF;
  o.status:='delivered';
  IF public.dtf_order_cancel_allowed(o) IS DISTINCT FROM false THEN RAISE EXCEPTION 'Delivered order allowed';END IF;
  o.status:='ready_to_print';n:=n+1;
 END LOOP;
 IF n<2 THEN RAISE EXCEPTION 'Insufficient role fixtures';END IF;
 IF has_function_privilege('anon','public.dtf_order_cancel(uuid,text,text)','EXECUTE') THEN RAISE EXCEPTION 'Anonymous cancellation grant';END IF;
END $test$;
