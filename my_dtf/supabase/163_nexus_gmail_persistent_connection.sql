-- Per-admin, encrypted Gmail connection. No direct browser access.
CREATE TABLE public.dtf_gmail_connections (
 owner_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 mailbox text NOT NULL CHECK (mailbox='charuadejsi@gmail.com'),
 encrypted_token text NOT NULL CHECK (length(encrypted_token) BETWEEN 40 AND 40000),
 revision uuid NOT NULL DEFAULT gen_random_uuid(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.dtf_gmail_connections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dtf_gmail_connections FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.dtf_gmail_connections TO service_role;
