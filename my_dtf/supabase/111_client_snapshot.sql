-- Read-only aggregate: existing RLS remains enforced (SECURITY INVOKER).
CREATE OR REPLACE FUNCTION public.dtf_client_snapshot()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path TO '' AS $$
DECLARE u uuid:=auth.uid();
BEGIN
 IF u IS NULL OR public.dtf_my_role() IS DISTINCT FROM 'client' THEN RAISE EXCEPTION 'Compte client requis' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object(
 'settings',(SELECT to_jsonb(s) FROM public.dtf_settings s LIMIT 1),
 'orders',coalesce((SELECT jsonb_agg(to_jsonb(o) ORDER BY o.created_at DESC) FROM (SELECT * FROM public.dtf_orders WHERE client_id=u ORDER BY created_at DESC LIMIT 1000) o),'[]'::jsonb),
 'messages',coalesce((SELECT jsonb_agg(to_jsonb(m) ORDER BY m.created_at) FROM (SELECT * FROM public.dtf_messages WHERE client_id=u ORDER BY created_at LIMIT 500) m),'[]'::jsonb),
 'notifications',coalesce((SELECT jsonb_agg(to_jsonb(n) ORDER BY n.created_at DESC) FROM (SELECT * FROM public.dtf_notifications WHERE user_id=u ORDER BY created_at DESC LIMIT 100) n),'[]'::jsonb),
 'services',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.sort) FROM public.dtf_services s),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.dtf_client_snapshot() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.dtf_client_snapshot() TO authenticated;
NOTIFY pgrst,'reload schema';