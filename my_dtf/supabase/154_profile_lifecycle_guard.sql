-- Protect account lifecycle and recovery metadata against direct non-admin writes.
-- Existing privileged RPCs retain their behavior; normal profile edits stay available.
CREATE OR REPLACE FUNCTION public.dtf_profile_sensitive_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $function$
BEGIN
 IF current_user NOT IN ('authenticated','anon') THEN RETURN NEW; END IF;
 IF public.dtf_my_role()::text='admin' THEN RETURN NEW; END IF;
 IF TG_OP='INSERT' THEN
   IF NEW.special_price IS NOT NULL OR NEW.credit_allowed IS DISTINCT FROM false
      OR NEW.invoice_enabled IS DISTINCT FROM false OR NEW.active IS DISTINCT FROM true
      OR NEW.role::text IS DISTINCT FROM 'client'
      OR NEW.deleted_at IS NOT NULL OR NEW.deleted_by IS NOT NULL
      OR NEW.stopped_at IS NOT NULL OR NEW.stopped_by IS NOT NULL
      OR NEW.must_change_password IS DISTINCT FROM false OR NEW.temp_pw_expires_at IS NOT NULL THEN
     RAISE EXCEPTION 'حقول الحساب الحساسة خاصة بالإدارة' USING ERRCODE='42501';
   END IF;
 ELSIF (NEW.special_price,NEW.credit_allowed,NEW.invoice_enabled,NEW.active,NEW.created_at,
        NEW.deleted_at,NEW.deleted_by,NEW.stopped_at,NEW.stopped_by,NEW.must_change_password,NEW.temp_pw_expires_at)
    IS DISTINCT FROM (OLD.special_price,OLD.credit_allowed,OLD.invoice_enabled,OLD.active,OLD.created_at,
        OLD.deleted_at,OLD.deleted_by,OLD.stopped_at,OLD.stopped_by,OLD.must_change_password,OLD.temp_pw_expires_at) THEN
   RAISE EXCEPTION 'حقول الحساب الحساسة خاصة بالإدارة' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $function$;
REVOKE ALL ON FUNCTION public.dtf_profile_sensitive_guard() FROM PUBLIC,anon,authenticated;
