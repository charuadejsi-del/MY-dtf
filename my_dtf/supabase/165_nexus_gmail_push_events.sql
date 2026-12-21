CREATE TABLE public.dtf_gmail_push_events (
 history_id numeric(20,0) PRIMARY KEY CHECK(history_id>0),
 received_at timestamptz NOT NULL DEFAULT now(),
 processed_at timestamptz
);
ALTER TABLE public.dtf_gmail_push_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dtf_gmail_push_events FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.dtf_gmail_push_events TO service_role;