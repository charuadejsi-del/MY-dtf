-- Protect private business data against stale sessions of disabled accounts.
-- Preserve existing ownership and staff checks; keep profile onboarding/status reads intact.
DO $migration$
DECLARE t text; definition text; patched text;
BEGIN
  SELECT pg_get_functiondef('public.dtf_can_see_order(uuid)'::regprocedure) INTO definition;
  IF position('o.client_id = auth.uid() AND public.dtf_my_role() IS NOT NULL' in definition)=0 THEN
    patched := replace(definition, 'o.client_id = auth.uid()', '(o.client_id = auth.uid() AND public.dtf_my_role() IS NOT NULL)');
    IF patched = definition THEN RAISE EXCEPTION 'Unexpected order authorization function; refusing patch'; END IF;
    EXECUTE patched;
  END IF;
  FOREACH t IN ARRAY ARRAY['dtf_orders','dtf_order_images','dtf_messages','dtf_notifications','dtf_client_service_prices','dtf_payments','dtf_ratings'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS nexus_active_account_required ON public.%I',t);
    EXECUTE format('CREATE POLICY nexus_active_account_required ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.dtf_my_role()) IS NOT NULL) WITH CHECK ((SELECT public.dtf_my_role()) IS NOT NULL)',t);
  END LOOP;
  DROP POLICY IF EXISTS nexus_active_account_private_files ON storage.objects;
  CREATE POLICY nexus_active_account_private_files ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated
    USING (bucket_id NOT IN ('dtf-images','eco-designs') OR (SELECT public.dtf_my_role()) IS NOT NULL)
    WITH CHECK (bucket_id NOT IN ('dtf-images','eco-designs') OR (SELECT public.dtf_my_role()) IS NOT NULL);
END
$migration$;
