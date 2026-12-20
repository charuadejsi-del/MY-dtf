-- Automatic Gmail intake for Nexus Smart Email.
-- Push notification -> dtf-gmail-watch {job:"ingest"} -> classified rows here -> admin view refreshes live.
-- Only messages classified as Debieb Graphic work are stored (bounded text preview, file names, detected values).
-- No attachment is downloaded. Account creation and invitations stay manual (dtf_gmail_onboarding, unchanged).
BEGIN;

CREATE TABLE public.dtf_gmail_inbox (
  mailbox text NOT NULL CHECK (mailbox = lower(mailbox) AND length(mailbox) BETWEEN 3 AND 254),
  message_id text NOT NULL CHECK (message_id ~ '^[A-Za-z0-9_-]{1,200}$'),
  sender text NOT NULL CHECK (sender = lower(sender) AND length(sender) BETWEEN 3 AND 254),
  from_header text NOT NULL CHECK (length(from_header) <= 500),
  subject text NOT NULL DEFAULT '' CHECK (length(subject) <= 500),
  sent_at timestamptz NOT NULL,
  text_preview text NOT NULL DEFAULT '' CHECK (length(text_preview) <= 1000),
  file_names text[] NOT NULL DEFAULT '{}' CHECK (cardinality(file_names) <= 20),
  services text[] NOT NULL DEFAULT '{}' CHECK (services <@ ARRAY['dtf','uvdtf','uvtpu','autocollant','sublimation']),
  width_cm numeric CHECK (width_cm IS NULL OR (width_cm > 0 AND width_cm <= 10000)),
  height_cm numeric CHECK (height_cm IS NULL OR (height_cm > 0 AND height_cm <= 10000)),
  quantity int CHECK (quantity IS NULL OR (quantity > 0 AND quantity <= 100000)),
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (mailbox, message_id)
);
CREATE INDEX dtf_gmail_inbox_recent ON public.dtf_gmail_inbox (mailbox, sent_at DESC);
ALTER TABLE public.dtf_gmail_inbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dtf_gmail_inbox FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON public.dtf_gmail_inbox TO service_role;

-- Intake cursor is separate from the watch cursor, so watch renewal and intake never overwrite each other.
ALTER TABLE public.dtf_gmail_connections
  ADD COLUMN ingest_history_id text CHECK (ingest_history_id IS NULL OR ingest_history_id ~ '^[1-9][0-9]{0,19}$'),
  ADD COLUMN ingest_backfilled_at timestamptz,
  ADD COLUMN ingest_lease_until timestamptz;

-- A different mailbox never inherits the previous mailbox intake state.
CREATE OR REPLACE FUNCTION public.dtf_gmail_reset_ingest() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.mailbox IS DISTINCT FROM OLD.mailbox THEN
    NEW.ingest_history_id := NULL; NEW.ingest_backfilled_at := NULL; NEW.ingest_lease_until := NULL;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.dtf_gmail_reset_ingest() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER dtf_gmail_reset_ingest BEFORE UPDATE OF mailbox ON public.dtf_gmail_connections
  FOR EACH ROW EXECUTE FUNCTION public.dtf_gmail_reset_ingest();

CREATE INDEX dtf_gmail_push_events_pending ON public.dtf_gmail_push_events (mailbox) WHERE processed_at IS NULL;

-- Live refresh of the admin view: admin-only section marker (same mechanism as 'cut' / 'trusted').
ALTER TABLE public.dtf_section_events DROP CONSTRAINT dtf_section_events_section_check;
ALTER TABLE public.dtf_section_events ADD CONSTRAINT dtf_section_events_section_check CHECK(section IN ('bins','counter','ready','treasury','cashbox','stock','catalog','quotes_staff','attendance','confirmations','cut','trusted','gmail'));
DROP POLICY dtf_section_events_read ON public.dtf_section_events;
CREATE POLICY dtf_section_events_read ON public.dtf_section_events FOR SELECT TO authenticated USING (
 CASE section
  WHEN 'catalog' THEN (SELECT public.dtf_my_role()) IS NOT NULL
  WHEN 'cashbox' THEN (SELECT public.dtf_my_role())::text='admin'
  WHEN 'cut' THEN (SELECT public.dtf_my_role())::text='admin'
  WHEN 'trusted' THEN (SELECT public.dtf_my_role())::text='admin'
  WHEN 'gmail' THEN (SELECT public.dtf_my_role())::text='admin'
  WHEN 'ready' THEN (SELECT public.dtf_my_role())::text IN ('admin','manager','counter','printer','presser')
  WHEN 'quotes_staff' THEN (SELECT public.dtf_my_role())::text IN ('admin','manager')
  WHEN 'attendance' THEN (SELECT public.dtf_my_role())::text IN ('admin','manager')
  WHEN 'confirmations' THEN (SELECT public.dtf_my_role())::text IN ('admin','manager')
  ELSE (SELECT public.dtf_my_role())::text IN ('admin','manager','counter') END
);
CREATE TRIGGER nexus_admin_gmail_insert AFTER INSERT ON public.dtf_gmail_inbox
  FOR EACH ROW EXECUTE FUNCTION nexus_section_private.emit('gmail');

-- Fallback scheduler: calls the worker only when a notification of the connected mailbox is pending,
-- or the first backfill has not run. Nothing is sent otherwise.
CREATE OR REPLACE FUNCTION public.dtf_gmail_ingest_cron() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE u text; k text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM dtf_gmail_connections c
    WHERE c.watch_history_id IS NOT NULL
      AND (c.ingest_lease_until IS NULL OR c.ingest_lease_until < now())
      AND (c.ingest_backfilled_at IS NULL OR EXISTS (
        SELECT 1 FROM dtf_gmail_push_events e
        WHERE e.mailbox = c.mailbox AND e.processed_at IS NULL AND e.received_at > now() - interval '7 days'))
  ) THEN RETURN; END IF;
  SELECT coalesce(functions_url, '') INTO u FROM dtf_ship_config WHERE id = 1;
  SELECT cron_key INTO k FROM dtf_gmail_cron_config WHERE id = 1;
  IF coalesce(u, '') = '' OR k IS NULL THEN RETURN; END IF;
  PERFORM net.http_post(
    url := rtrim(u, '/') || '/dtf-gmail-watch',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', k),
    body := '{"job":"ingest"}'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.dtf_gmail_ingest_cron() FROM PUBLIC, anon, authenticated;
SELECT cron.schedule('dtf-gmail-ingest', '* * * * *', 'select public.dtf_gmail_ingest_cron()');

COMMIT;
