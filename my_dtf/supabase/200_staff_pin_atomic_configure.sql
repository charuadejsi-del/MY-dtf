-- Atomic staff PIN replacement. Never delete a working PIN before its replacement exists.
CREATE TABLE IF NOT EXISTS nexus_security_private.staff_pin_admin_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 actor uuid NOT NULL, worker uuid NOT NULL, action text NOT NULL CHECK(action IN ('initial','replace')),
 at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE nexus_security_private.staff_pin_admin_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON nexus_security_private.staff_pin_admin_audit FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.dtf_staff_pin_status()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR public.dtf_my_role() IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'غير مسموح' USING ERRCODE='42501'; END IF;
 RETURN coalesce((SELECT jsonb_object_agg(p.id::text,s.user_id IS NOT NULL)
 FROM public.dtf_profiles p LEFT JOIN public.dtf_staff_pins s ON s.user_id=p.id
 WHERE p.active AND p.deleted_at IS NULL AND p.role NOT IN ('admin','client')),'{}'::jsonb);
END $$;
CREATE OR REPLACE FUNCTION public.dtf_staff_pin_configure(p_worker uuid,p_pin text,p_expected_existing boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor_id uuid:=auth.uid(); existing boolean;
BEGIN
 IF actor_id IS NULL OR public.dtf_my_role() IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'غير مسموح' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM auth.mfa_factors f WHERE f.user_id=actor_id AND f.status='verified')
 AND coalesce(auth.jwt()->>'aal','')<>'aal2' THEN RAISE EXCEPTION 'أكمل التحقق بخطوتين أولاً' USING ERRCODE='42501';END IF;
 IF p_worker IS NULL OR p_worker=actor_id OR p_expected_existing IS NULL OR p_pin IS NULL OR p_pin !~ '^[0-9]{4,6}$' THEN RAISE EXCEPTION 'تحقق من العامل والرمز' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('staff-pin:'||p_worker::text,0));
 PERFORM 1 FROM public.dtf_profiles WHERE id=p_worker AND active AND deleted_at IS NULL AND role NOT IN ('admin','client') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'حساب العامل غير متاح' USING ERRCODE='42501'; END IF;
 SELECT EXISTS(SELECT 1 FROM public.dtf_staff_pins WHERE user_id=p_worker) INTO existing;
 IF existing IS DISTINCT FROM p_expected_existing THEN RAISE EXCEPTION 'تغيّرت حالة الرمز — حدّث القائمة وأعد المحاولة' USING ERRCODE='40001'; END IF;
 INSERT INTO public.dtf_staff_pins(user_id,pin_hash) VALUES(p_worker,extensions.crypt(p_pin,extensions.gen_salt('bf')))
 ON CONFLICT(user_id) DO UPDATE SET pin_hash=excluded.pin_hash,updated_at=now();
 DELETE FROM nexus_security_private.staff_pin_attempts WHERE user_id=p_worker;
 -- Only clear the affected worker's throttle; preserve station-wide rate limits.
 DELETE FROM nexus_station_private.switch_attempts WHERE scope='worker:'||p_worker::text;
 INSERT INTO nexus_security_private.staff_pin_admin_audit(actor,worker,action) VALUES(actor_id,p_worker,CASE WHEN existing THEN 'replace' ELSE 'initial' END);
END $$;
REVOKE ALL ON FUNCTION public.dtf_staff_pin_status(),public.dtf_staff_pin_configure(uuid,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.dtf_staff_pin_status(),public.dtf_staff_pin_configure(uuid,text,boolean) TO authenticated;
NOTIFY pgrst,'reload schema';
