-- 202 · Correct mailbox address: debiebdtf@gmail.com (201 used a mistyped address, never connected).
ALTER TABLE public.dtf_gmail_connections DROP CONSTRAINT dtf_gmail_connections_mailbox_check;
ALTER TABLE public.dtf_gmail_connections ADD CONSTRAINT dtf_gmail_connections_mailbox_check
  CHECK (mailbox IN ('debiebdtf@gmail.com','debiebgraphic@gmail.com','charuadejsi@gmail.com'));
