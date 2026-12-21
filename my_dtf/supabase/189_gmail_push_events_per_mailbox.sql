-- Gmail cutover step. Apply ONLY after the mailbox-aware dtf-gmail-push (writes mailbox,
-- onConflict "mailbox,history_id") is deployed, and BEFORE connecting debiebgraphic@gmail.com.
-- Guard: refuses to run while the transitional objects are missing (wrong order) — no data change.
BEGIN;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'dtf_gmail_push_events_history_id_transition') THEN
    RAISE EXCEPTION '188 not applied or 189 already applied';
  END IF;
END $$;
-- New mailbox history ids may equal old ones: global uniqueness must go.
ALTER TABLE public.dtf_gmail_push_events DROP CONSTRAINT dtf_gmail_push_events_history_id_transition;
-- Every writer must now state its mailbox explicitly.
ALTER TABLE public.dtf_gmail_push_events ALTER COLUMN mailbox DROP DEFAULT;
COMMIT;
