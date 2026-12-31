-- 201 · Gmail mailbox replaced: debiebgraphic@gmail.com -> debibdtf@gmail.com (owner's request, 22-12-2026).
-- Additive: previous mailboxes stay allowed for rollback; no inbox, push event or order data is touched.
ALTER TABLE public.dtf_gmail_connections DROP CONSTRAINT dtf_gmail_connections_mailbox_check;
ALTER TABLE public.dtf_gmail_connections ADD CONSTRAINT dtf_gmail_connections_mailbox_check
  CHECK (mailbox IN ('debibdtf@gmail.com','debiebgraphic@gmail.com','charuadejsi@gmail.com'));
