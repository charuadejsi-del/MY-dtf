-- Public display metadata only. RLS/grants remain unchanged.
-- No stock, customer-specific prices, profiles, payments or machine readings are added.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='dtf_services') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.dtf_services;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='dtf_option_colors') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.dtf_option_colors;
  END IF;
END $$;
