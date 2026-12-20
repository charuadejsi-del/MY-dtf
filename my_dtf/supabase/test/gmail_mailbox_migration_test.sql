-- Run on a throwaway database: psql -v ON_ERROR_STOP=1 -f test/gmail_mailbox_migration_test.sql (from my_dtf/supabase)
-- Fixture reproduces the live Gmail schema (163, 165, 166) plus minimal Supabase stubs.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS auth; CREATE TABLE IF NOT EXISTS auth.users(id uuid PRIMARY KEY);
CREATE SCHEMA IF NOT EXISTS net; CREATE SCHEMA IF NOT EXISTS cron;
CREATE TABLE IF NOT EXISTS net.calls(url text, headers jsonb, body jsonb);
CREATE OR REPLACE FUNCTION net.http_post(url text, headers jsonb, body jsonb) RETURNS bigint LANGUAGE sql AS
 $$ INSERT INTO net.calls VALUES (url, headers, body); SELECT 1::bigint $$;
CREATE TABLE IF NOT EXISTS cron.job(jobname text PRIMARY KEY, schedule text, command text);
CREATE OR REPLACE FUNCTION cron.schedule(n text, s text, c text) RETURNS bigint LANGUAGE sql AS
 $$ INSERT INTO cron.job VALUES (n, s, c) ON CONFLICT (jobname) DO UPDATE SET schedule=excluded.schedule, command=excluded.command; SELECT 1::bigint $$;
CREATE TABLE public.dtf_ship_config(id int PRIMARY KEY, functions_url text);
INSERT INTO public.dtf_ship_config VALUES (1, 'https://example.supabase.co/functions/v1/');
\i 163_nexus_gmail_persistent_connection.sql
\i 165_nexus_gmail_push_events.sql
\i 166_nexus_gmail_watch.sql

INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000001');
INSERT INTO public.dtf_gmail_connections(owner_id, mailbox, encrypted_token, watch_history_id, watch_expires_at)
 VALUES ('00000000-0000-0000-0000-000000000001', 'charuadejsi@gmail.com', repeat('x', 60), '76194', now() + interval '5 days');
INSERT INTO public.dtf_gmail_push_events(history_id) SELECT g FROM generate_series(1000, 1107) g; -- 108 existing events

\i 188_gmail_mailbox_migration.sql

DO $$
DECLARE n int;
BEGIN
  -- Existing journal preserved and attributed to the old mailbox.
  SELECT count(*) INTO n FROM dtf_gmail_push_events WHERE mailbox='charuadejsi@gmail.com';
  IF n <> 108 THEN RAISE EXCEPTION 'expected 108 preserved events, got %', n; END IF;
  -- Same history_id from the new mailbox is accepted (no silent loss).
  INSERT INTO dtf_gmail_push_events(mailbox, history_id) VALUES ('debiebgraphic@gmail.com', 1000);
  -- Duplicate notification for the same mailbox is still deduplicated.
  INSERT INTO dtf_gmail_push_events(mailbox, history_id) VALUES ('debiebgraphic@gmail.com', 1000) ON CONFLICT (mailbox, history_id) DO NOTHING;
  SELECT count(*) INTO n FROM dtf_gmail_push_events WHERE history_id=1000;
  IF n <> 2 THEN RAISE EXCEPTION 'per-mailbox dedup broken: %', n; END IF;
  BEGIN INSERT INTO dtf_gmail_push_events(mailbox, history_id) VALUES ('Upper@Gmail.com', 5);
    RAISE EXCEPTION 'uppercase mailbox accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
  -- Connection accepts the new mailbox and still accepts the old one (rollback), nothing else.
  UPDATE dtf_gmail_connections SET mailbox='debiebgraphic@gmail.com';
  UPDATE dtf_gmail_connections SET mailbox='charuadejsi@gmail.com';
  BEGIN UPDATE dtf_gmail_connections SET mailbox='other@gmail.com';
    RAISE EXCEPTION 'unknown mailbox accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
  -- Cron: no HTTP call while the watch has > 2 days left.
  PERFORM dtf_gmail_watch_cron();
  SELECT count(*) INTO n FROM net.calls; IF n <> 0 THEN RAISE EXCEPTION 'unneeded call'; END IF;
  -- Cron: exactly one call with the server key when renewal is due.
  UPDATE dtf_gmail_connections SET watch_expires_at = now() + interval '1 day';
  PERFORM dtf_gmail_watch_cron();
  SELECT count(*) INTO n FROM net.calls
   WHERE url='https://example.supabase.co/functions/v1/dtf-gmail-watch'
     AND headers->>'x-cron-key' = (SELECT cron_key FROM dtf_gmail_cron_config WHERE id=1);
  IF n <> 1 THEN RAISE EXCEPTION 'expected one renewal call, got %', n; END IF;
  SELECT count(*) INTO n FROM cron.job WHERE jobname='dtf-gmail-watch-renew' AND command='select public.dtf_gmail_watch_cron()';
  IF n <> 1 THEN RAISE EXCEPTION 'cron job missing'; END IF;
  -- Key and cron function are not reachable from client roles.
  IF has_table_privilege('anon','dtf_gmail_cron_config','SELECT') OR has_table_privilege('authenticated','dtf_gmail_cron_config','SELECT') THEN RAISE EXCEPTION 'cron key exposed'; END IF;
  IF has_function_privilege('anon','dtf_gmail_watch_cron()','EXECUTE') OR has_function_privilege('authenticated','dtf_gmail_watch_cron()','EXECUTE') THEN RAISE EXCEPTION 'cron function exposed'; END IF;
  IF length((SELECT cron_key FROM dtf_gmail_cron_config)) < 32 THEN RAISE EXCEPTION 'weak key'; END IF;
  RAISE NOTICE 'gmail_mailbox_migration_test: OK';
END $$;
