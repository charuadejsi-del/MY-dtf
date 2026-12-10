BEGIN;
SELECT set_config('request.jwt.claim.sub',(SELECT id::text FROM public.dtf_profiles WHERE active AND role='client' LIMIT 1),true) IS NOT NULL;
SET LOCAL ROLE authenticated;
DO $$ DECLARE j jsonb;BEGIN
 j:=public.dtf_client_snapshot();
 IF jsonb_typeof(j->'orders')<>'array' OR jsonb_typeof(j->'services')<>'array' OR j->'settings' IS NULL THEN RAISE EXCEPTION 'Invalid snapshot';END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(j->'orders') a WHERE a->>'client_id' IS DISTINCT FROM auth.uid()::text) OR EXISTS(SELECT 1 FROM jsonb_array_elements(j->'messages') a WHERE a->>'client_id' IS DISTINCT FROM auth.uid()::text) OR EXISTS(SELECT 1 FROM jsonb_array_elements(j->'notifications') a WHERE a->>'user_id' IS DISTINCT FROM auth.uid()::text) THEN RAISE EXCEPTION 'Cross-account data';END IF;
 IF jsonb_array_length(j->'orders')<>(SELECT count(*) FROM public.dtf_orders WHERE client_id=auth.uid()) THEN RAISE EXCEPTION 'Snapshot mismatch';END IF;
END $$;
ROLLBACK;