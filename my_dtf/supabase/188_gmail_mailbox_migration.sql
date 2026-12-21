-- Gmail mailbox migration: charuadejsi@gmail.com -> debiebgraphic@gmail.com
-- No data is deleted. Existing push events stay attached to the old mailbox.
BEGIN;

-- 1. Push journal: history identifiers become unique per mailbox, not globally.
-- Compatible with the push function currently in production, which still does
--   upsert({history_id}, {onConflict:"history_id", ignoreDuplicates:true})
-- * the DEFAULT tags its rows with the old mailbox;
-- * the transitional UNIQUE (history_id) keeps its ON CONFLICT (history_id) target valid.
-- Both are removed by 189, only after the mailbox-aware function is deployed and before the
-- new mailbox is connected. The 108 existing events are kept and tagged with the old mailbox.
ALTER TABLE public.dtf_gmail_push_events
  ADD COLUMN mailbox text NOT NULL DEFAULT 'charuadejsi@gmail.com'
  CHECK (mailbox = lower(mailbox) AND length(mailbox) BETWEEN 3 AND 254);
ALTER TABLE public.dtf_gmail_push_events DROP CONSTRAINT dtf_gmail_push_events_pkey;
ALTER TABLE public.dtf_gmail_push_events ADD CONSTRAINT dtf_gmail_push_events_history_id_transition UNIQUE (history_id);
ALTER TABLE public.dtf_gmail_push_events ADD CONSTRAINT dtf_gmail_push_events_pkey PRIMARY KEY (mailbox, history_id);
CREATE INDEX IF NOT EXISTS dtf_gmail_push_events_mailbox_received ON public.dtf_gmail_push_events (mailbox, received_at DESC);

-- 2. Connection: allow the new mailbox; keep the old one allowed for rollback.
ALTER TABLE public.dtf_gmail_connections DROP CONSTRAINT dtf_gmail_connections_mailbox_check;
ALTER TABLE public.dtf_gmail_connections ADD CONSTRAINT dtf_gmail_connections_mailbox_check
  CHECK (mailbox IN ('debiebgraphic@gmail.com','charuadejsi@gmail.com'));

-- 3. Automatic watch renewal: server-only key, cron calls the function only when a watch expires within 2 days.
CREATE TABLE IF NOT EXISTS public.dtf_gmail_cron_config (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  cron_key text NOT NULL DEFAULT replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
INSERT INTO public.dtf_gmail_cron_config (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.dtf_gmail_cron_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dtf_gmail_cron_config FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.dtf_gmail_cron_config TO service_role;

CREATE OR REPLACE FUNCTION public.dtf_gmail_watch_cron() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE u text; k text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM dtf_gmail_connections
                 WHERE watch_expires_at IS NOT NULL AND watch_expires_at < now() + interval '2 days') THEN
    RETURN;
  END IF;
  SELECT coalesce(functions_url, '') INTO u FROM dtf_ship_config WHERE id = 1;
  SELECT cron_key INTO k FROM dtf_gmail_cron_config WHERE id = 1;
  IF coalesce(u, '') = '' OR k IS NULL THEN RETURN; END IF;
  PERFORM net.http_post(
    url := rtrim(u, '/') || '/dtf-gmail-watch',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', k),
    body := '{}'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.dtf_gmail_watch_cron() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('dtf-gmail-watch-renew', '41 */6 * * *', 'select public.dtf_gmail_watch_cron()');

COMMIT;
