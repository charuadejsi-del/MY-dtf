-- Combine the existing authenticated station report and its optional lease lookup.
-- The original report RPC, machine readings, accounting and leases are unchanged.
CREATE FUNCTION public.dtf_switch_report_envelope(p_key text,p_token text,p_collector text,p_live jsonb,p_runs jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO ''
AS $function$
DECLARE
  acked text[];
  events text[] := ARRAY[]::text[];
BEGIN
  acked := public.dtf_switch_report(p_key,p_token,p_collector,p_live,p_runs);
  BEGIN
    IF EXISTS (SELECT 1 FROM public.dtf_machine_live l WHERE l.printer_key=p_key AND l.lease_until>clock_timestamp()) THEN
      events := ARRAY[p_key];
    END IF;
  EXCEPTION WHEN OTHERS THEN
    events := ARRAY[]::text[];
  END;
  RETURN jsonb_build_object('acked',coalesce(acked,ARRAY[]::text[]),'events',events);
END;
$function$;
REVOKE ALL ON FUNCTION public.dtf_switch_report_envelope(text,text,text,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.dtf_switch_report_envelope(text,text,text,jsonb,jsonb) TO service_role;
DO $verify$
BEGIN
  IF has_function_privilege('anon','public.dtf_switch_report_envelope(text,text,text,jsonb,jsonb)','EXECUTE')
    OR has_function_privilege('authenticated','public.dtf_switch_report_envelope(text,text,text,jsonb,jsonb)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.dtf_switch_report_envelope(text,text,text,jsonb,jsonb)','EXECUTE') THEN
    RAISE EXCEPTION 'Station envelope permissions invalid';
  END IF;
  BEGIN
    PERFORM public.dtf_switch_report_envelope('__invalid_validation_station__',repeat('0',64),'test','[]'::jsonb,'[]'::jsonb);
    RAISE EXCEPTION 'Invalid station token accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$verify$;
NOTIFY pgrst,'reload schema';
