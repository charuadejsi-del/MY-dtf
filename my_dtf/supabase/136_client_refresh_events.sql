-- Per-customer invalidation. Only the owning authenticated client can read
-- the section marker. No quotes, balances, prices, or profile data are published.
CREATE TABLE IF NOT EXISTS public.dtf_client_refresh_events (
 user_id uuid NOT NULL,
 section text NOT NULL CHECK(section IN ('pricing','quotes')),
 transaction_id bigint NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(user_id,section,transaction_id)
);
CREATE INDEX IF NOT EXISTS dtf_client_refresh_events_created_at ON public.dtf_client_refresh_events(created_at);
ALTER TABLE public.dtf_client_refresh_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dtf_client_refresh_events FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.dtf_client_refresh_events TO authenticated;
DROP POLICY IF EXISTS dtf_client_refresh_events_own ON public.dtf_client_refresh_events;
CREATE POLICY dtf_client_refresh_events_own ON public.dtf_client_refresh_events FOR SELECT TO authenticated
 USING (user_id=(SELECT auth.uid()) AND (SELECT public.dtf_my_role())='client');
CREATE OR REPLACE FUNCTION nexus_section_private.emit_client() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE old_id uuid; new_id uuid;
BEGIN
 IF TG_TABLE_NAME='dtf_profiles' THEN
   new_id:=NEW.id;
 ELSE
   IF TG_OP<>'INSERT' THEN old_id:=OLD.client_id; END IF;
   IF TG_OP<>'DELETE' THEN new_id:=NEW.client_id; END IF;
 END IF;
 IF old_id IS NOT NULL THEN
  INSERT INTO public.dtf_client_refresh_events(user_id,section,transaction_id)
   VALUES(old_id,TG_ARGV[0],pg_catalog.txid_current()) ON CONFLICT DO NOTHING;
 END IF;
 IF new_id IS NOT NULL AND new_id IS DISTINCT FROM old_id THEN
  INSERT INTO public.dtf_client_refresh_events(user_id,section,transaction_id)
   VALUES(new_id,TG_ARGV[0],pg_catalog.txid_current()) ON CONFLICT DO NOTHING;
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION nexus_section_private.emit_client() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS nexus_client_refresh ON public.dtf_client_service_prices;
CREATE TRIGGER nexus_client_refresh AFTER INSERT OR UPDATE OR DELETE ON public.dtf_client_service_prices
 FOR EACH ROW EXECUTE FUNCTION nexus_section_private.emit_client('pricing');
DROP TRIGGER IF EXISTS nexus_client_refresh ON public.dtf_client_quotes;
CREATE TRIGGER nexus_client_refresh AFTER INSERT OR UPDATE OR DELETE ON public.dtf_client_quotes
 FOR EACH ROW EXECUTE FUNCTION nexus_section_private.emit_client('quotes');
DROP TRIGGER IF EXISTS nexus_client_price_refresh ON public.dtf_profiles;
CREATE TRIGGER nexus_client_price_refresh AFTER UPDATE OF special_price ON public.dtf_profiles
 FOR EACH ROW WHEN (OLD.special_price IS DISTINCT FROM NEW.special_price)
 EXECUTE FUNCTION nexus_section_private.emit_client('pricing');
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='dtf_client_refresh_events') THEN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.dtf_client_refresh_events;
 END IF;
END $$;
SELECT cron.schedule('dtf-client-refresh-cleanup','23 3 * * *',$job$DELETE FROM public.dtf_client_refresh_events WHERE created_at<now()-interval '2 days'$job$);
