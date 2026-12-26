-- Migration 198 — services proposés à AUTHENTIC : seulement ceux qui ont une machine active.
CREATE OR REPLACE FUNCTION public.authentic_admin_services() RETURNS TABLE(id text,name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 PERFORM public.authentic_require_admin();
 RETURN QUERY SELECT v.id::text,v.name::text FROM public.dtf_services v
  WHERE v.active AND EXISTS(SELECT 1 FROM public.dtf_machines m WHERE m.active AND m.service_id=v.id) ORDER BY v.name;
END $f$;
REVOKE ALL ON FUNCTION public.authentic_admin_services() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.authentic_admin_services() TO authenticated;
