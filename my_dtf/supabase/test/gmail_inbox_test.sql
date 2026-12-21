-- Run on a throwaway database: psql -v ON_ERROR_STOP=1 -f test/gmail_inbox_test.sql (from my_dtf/supabase)
-- Fixture: live Gmail schema (163, 165, 166, 188, 189), Supabase default grants and minimal stubs.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $$;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
CREATE SCHEMA IF NOT EXISTS auth; CREATE TABLE IF NOT EXISTS auth.users(id uuid PRIMARY KEY);
CREATE SCHEMA IF NOT EXISTS net; CREATE SCHEMA IF NOT EXISTS cron;
CREATE TABLE IF NOT EXISTS net.calls(url text, headers jsonb, body jsonb);
CREATE OR REPLACE FUNCTION net.http_post(url text, headers jsonb, body jsonb) RETURNS bigint LANGUAGE sql AS
 $$ INSERT INTO net.calls VALUES (url, headers, body); SELECT 1::bigint $$;
CREATE TABLE IF NOT EXISTS cron.job(jobname text PRIMARY KEY, schedule text, command text);
CREATE OR REPLACE FUNCTION cron.schedule(n text, s text, c text) RETURNS bigint LANGUAGE sql AS
 $$ INSERT INTO cron.job VALUES (n, s, c) ON CONFLICT (jobname) DO UPDATE SET schedule=excluded.schedule, command=excluded.command; SELECT 1::bigint $$;
CREATE TABLE public.dtf_ship_config(id int PRIMARY KEY, functions_url text);
INSERT INTO public.dtf_ship_config VALUES (1, 'https://example.supabase.co/functions/v1');
-- Section events stub (shape of 135/139).
CREATE OR REPLACE FUNCTION public.dtf_my_role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_setting('test.role', true) $$;
CREATE TABLE public.dtf_section_events(section text NOT NULL, transaction_id bigint NOT NULL, created_at timestamptz DEFAULT clock_timestamp(), PRIMARY KEY(section,transaction_id));
ALTER TABLE public.dtf_section_events ADD CONSTRAINT dtf_section_events_section_check CHECK(section IN ('bins','counter','ready','treasury','cashbox','stock','catalog','quotes_staff','attendance','confirmations','cut','trusted'));
ALTER TABLE public.dtf_section_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY dtf_section_events_read ON public.dtf_section_events FOR SELECT TO authenticated USING (true);
CREATE SCHEMA nexus_section_private;
CREATE OR REPLACE FUNCTION nexus_section_private.emit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN INSERT INTO public.dtf_section_events(section,transaction_id) VALUES(TG_ARGV[0],pg_catalog.txid_current()) ON CONFLICT DO NOTHING; RETURN NULL; END $$;

\i 163_nexus_gmail_persistent_connection.sql
\i 165_nexus_gmail_push_events.sql
\i 166_nexus_gmail_watch.sql
INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000001');
INSERT INTO public.dtf_gmail_push_events(history_id) SELECT g FROM generate_series(1000, 1107) g;
\i 188_gmail_mailbox_migration.sql
\i 189_gmail_push_events_per_mailbox.sql
INSERT INTO public.dtf_gmail_connections(owner_id, mailbox, encrypted_token, watch_history_id, watch_expires_at)
 VALUES ('00000000-0000-0000-0000-000000000001', 'debiebgraphic@gmail.com', repeat('x', 60), '10054269', now() + interval '7 days');
INSERT INTO public.dtf_gmail_push_events(mailbox, history_id) VALUES ('debiebgraphic@gmail.com', 10054241);

\i 190_gmail_inbox.sql

DO $$
DECLARE n int; failed boolean;
BEGIN
  -- Existing data untouched.
  SELECT count(*) INTO n FROM dtf_gmail_push_events WHERE mailbox='charuadejsi@gmail.com'; IF n<>108 THEN RAISE EXCEPTION 'old events %', n; END IF;
  -- Cron: first backfill pending -> one call with the ingest job.
  PERFORM dtf_gmail_ingest_cron();
  SELECT count(*) INTO n FROM net.calls WHERE url='https://example.supabase.co/functions/v1/dtf-gmail-watch' AND body='{"job":"ingest"}'::jsonb
    AND headers->>'x-cron-key'=(SELECT cron_key FROM dtf_gmail_cron_config); IF n<>1 THEN RAISE EXCEPTION 'backfill call %', n; END IF;
  -- Cron: lease held -> no call.
  UPDATE dtf_gmail_connections SET ingest_lease_until=now()+interval '1 minute';
  PERFORM dtf_gmail_ingest_cron(); SELECT count(*) INTO n FROM net.calls; IF n<>1 THEN RAISE EXCEPTION 'call during lease'; END IF;
  -- Cron: backfilled, pending notification -> call; nothing pending -> no call; old-mailbox events never count.
  UPDATE dtf_gmail_connections SET ingest_lease_until=NULL, ingest_backfilled_at=now();
  PERFORM dtf_gmail_ingest_cron(); SELECT count(*) INTO n FROM net.calls; IF n<>2 THEN RAISE EXCEPTION 'pending call'; END IF;
  UPDATE dtf_gmail_push_events SET processed_at=now() WHERE mailbox='debiebgraphic@gmail.com';
  PERFORM dtf_gmail_ingest_cron(); SELECT count(*) INTO n FROM net.calls; IF n<>2 THEN RAISE EXCEPTION 'idle call (old mailbox events must not count)'; END IF;
  -- Inbox: insert emits the admin-only 'gmail' marker; duplicates are ignored.
  INSERT INTO dtf_gmail_inbox(mailbox,message_id,sender,from_header,subject,sent_at,services,width_cm,height_cm,quantity,file_names)
   VALUES('debiebgraphic@gmail.com','m1','buyer@shop.test','Buyer <buyer@shop.test>','Commande',now(),ARRAY['dtf'],30,40,10,ARRAY['logo.png']);
  INSERT INTO dtf_gmail_inbox(mailbox,message_id,sender,from_header,sent_at) VALUES('debiebgraphic@gmail.com','m1','buyer@shop.test','x',now()) ON CONFLICT DO NOTHING;
  SELECT count(*) INTO n FROM dtf_gmail_inbox; IF n<>1 THEN RAISE EXCEPTION 'duplicate'; END IF;
  SELECT count(*) INTO n FROM dtf_section_events WHERE section='gmail'; IF n<>1 THEN RAISE EXCEPTION 'gmail marker %', n; END IF;
  -- Invalid values refused.
  failed:=false; BEGIN INSERT INTO dtf_gmail_inbox(mailbox,message_id,sender,from_header,sent_at,services) VALUES('debiebgraphic@gmail.com','m2','a@b.test','x',now(),ARRAY['rm -rf']); EXCEPTION WHEN check_violation THEN failed:=true; END;
  IF NOT failed THEN RAISE EXCEPTION 'unknown service accepted'; END IF;
  failed:=false; BEGIN INSERT INTO dtf_gmail_inbox(mailbox,message_id,sender,from_header,sent_at) VALUES('debiebgraphic@gmail.com','../x','a@b.test','x',now()); EXCEPTION WHEN check_violation THEN failed:=true; END;
  IF NOT failed THEN RAISE EXCEPTION 'bad message id accepted'; END IF;
  -- Mailbox change resets intake state only.
  UPDATE dtf_gmail_connections SET ingest_history_id='10054300', ingest_backfilled_at=now();
  UPDATE dtf_gmail_connections SET encrypted_token=repeat('y',60);
  IF (SELECT ingest_history_id FROM dtf_gmail_connections)<>'10054300' THEN RAISE EXCEPTION 'reset on same mailbox'; END IF;
  UPDATE dtf_gmail_connections SET mailbox='charuadejsi@gmail.com';
  IF (SELECT ingest_history_id IS NOT NULL OR ingest_backfilled_at IS NOT NULL FROM dtf_gmail_connections) THEN RAISE EXCEPTION 'no reset on mailbox change'; END IF;
  -- Privileges: inbox invisible to client roles, service_role cannot rewrite or delete it; cron function private.
  IF has_table_privilege('anon','dtf_gmail_inbox','SELECT') OR has_table_privilege('authenticated','dtf_gmail_inbox','SELECT')
     OR has_table_privilege('service_role','dtf_gmail_inbox','UPDATE') OR has_table_privilege('service_role','dtf_gmail_inbox','DELETE')
     OR NOT has_table_privilege('service_role','dtf_gmail_inbox','INSERT') THEN RAISE EXCEPTION 'inbox privileges'; END IF;
  IF has_function_privilege('anon','dtf_gmail_ingest_cron()','EXECUTE') OR has_function_privilege('authenticated','dtf_gmail_ingest_cron()','EXECUTE') THEN RAISE EXCEPTION 'cron exposed'; END IF;
  SELECT count(*) INTO n FROM cron.job WHERE jobname='dtf-gmail-ingest' AND schedule='* * * * *'; IF n<>1 THEN RAISE EXCEPTION 'cron job'; END IF;
  -- Section policy: gmail marker readable by admin only (other sections keep their rules).
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polname='dtf_section_events_read' AND pg_get_expr(polqual,polrelid) LIKE '%''gmail''::text THEN%admin%') THEN RAISE EXCEPTION 'gmail policy'; END IF;
  RAISE NOTICE 'gmail_inbox_test: OK';
END $$;
