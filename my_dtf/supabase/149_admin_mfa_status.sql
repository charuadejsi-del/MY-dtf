-- Own-account MFA status only. No global MFA enforcement in this compatibility phase.
CREATE OR REPLACE FUNCTION public.dtf_admin_mfa_status()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE u uuid:=auth.uid(); a text:=coalesce(auth.jwt()->>'aal','aal1');
BEGIN
 IF u IS NULL OR public.dtf_my_role() IS DISTINCT FROM 'admin' THEN
  RAISE EXCEPTION 'غير مسموح' USING ERRCODE='42501';
 END IF;
 RETURN jsonb_build_object('aal',a,
  'factors',coalesce((SELECT jsonb_agg(jsonb_build_object('id',f.id,'type',f.factor_type) ORDER BY f.created_at,f.id) FROM auth.mfa_factors f WHERE f.user_id=u AND f.status='verified'),'[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.dtf_admin_mfa_status() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.dtf_admin_mfa_status() TO authenticated;
