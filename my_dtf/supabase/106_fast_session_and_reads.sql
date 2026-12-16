BEGIN;
-- Batch existing authorized reads, not new elevated table access.
CREATE OR REPLACE FUNCTION public.dtf_fast_boot()
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE profile jsonb;role_name text;cfg jsonb;team jsonb;pin jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE='42501';END IF;
 SELECT to_jsonb(p),p.role::text INTO profile,role_name FROM public.dtf_profiles p WHERE p.id=auth.uid() AND p.active AND p.role<>'client';
 IF profile IS NULL THEN RAISE EXCEPTION 'هذا الحساب ليس من فريق الورشة' USING ERRCODE='42501';END IF;
 SELECT to_jsonb(s) INTO cfg FROM public.dtf_settings s LIMIT 1;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'full_name',p.full_name,'role',p.role,'active',p.active,'phone',p.phone) ORDER BY p.full_name),'[]'::jsonb) INTO team FROM public.dtf_profiles p WHERE p.role<>'client';
 IF role_name<>'admin' THEN SELECT to_jsonb(x) INTO pin FROM public.dtf_pin_status() x;END IF;
 RETURN jsonb_build_object('profile',profile,'settings',cfg,'staff',team,'pin',pin);
END $fn$;
REVOKE ALL ON FUNCTION public.dtf_fast_boot() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.dtf_fast_boot() TO authenticated;
CREATE OR REPLACE FUNCTION public.dtf_station_activate(p_key text,p_token text,p_pin text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE a public.dtf_attendance;info jsonb;
BEGIN
 IF auth.uid() IS NULL OR public.dtf_my_role()::text IS DISTINCT FROM 'printer' THEN RAISE EXCEPTION 'غير مسموح' USING ERRCODE='42501';END IF;
 a:=public.dtf_clock_in(p_pin);
 info:=public.dtf_station_claim(p_key,p_token);
 RETURN info||jsonb_build_object('clock_in',a.clock_in);
END $fn$;
REVOKE ALL ON FUNCTION public.dtf_station_activate(text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.dtf_station_activate(text,text,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.dtf_fast_board()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $fn$
DECLARE rows jsonb;lives jsonb;ids jsonb;clients jsonb:='[]'::jsonb;
BEGIN
 IF auth.uid() IS NULL OR public.dtf_my_role() IS NULL THEN RAISE EXCEPTION 'Unauthorized' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(b)),'[]'::jsonb) INTO rows FROM public.dtf_machine_board() b;
 SELECT coalesce(jsonb_agg(to_jsonb(l)),'[]'::jsonb) INTO lives FROM public.dtf_machine_live l;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',m.id,'printexp_id',m.printexp_id,'assigned_operator_id',m.assigned_operator_id)),'[]'::jsonb) INTO ids FROM public.dtf_machines m;
 IF public.dtf_my_role()::text IN ('admin','manager','printer') THEN clients:=coalesce(public.dtf_active_print_clients(),'[]'::jsonb);END IF;
 RETURN jsonb_build_object('rows',rows,'live',lives,'ids',ids,'clients',clients);
END $fn$;
REVOKE ALL ON FUNCTION public.dtf_fast_board() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.dtf_fast_board() TO authenticated;
CREATE OR REPLACE FUNCTION public.dtf_fast_print_queue()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF auth.uid() IS NULL OR public.dtf_my_role()::text IS DISTINCT FROM 'printer' THEN RAISE EXCEPTION 'غير مسموح' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('orders',public.dtf_work_orders_confirmation(),'recovery',public.dtf_recovery_queue(),'manual',public.dtf_manual_pending_prints());
END $fn$;
REVOKE ALL ON FUNCTION public.dtf_fast_print_queue() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.dtf_fast_print_queue() TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;