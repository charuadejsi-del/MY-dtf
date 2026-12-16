CREATE TABLE public.dtf_gmail_onboarding (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 message_key text NOT NULL UNIQUE CHECK (message_key ~ '^[a-f0-9]{64}$'),
 sender text NOT NULL UNIQUE CHECK (length(sender) BETWEEN 3 AND 254 AND sender=lower(sender)),
 actor_id uuid NOT NULL REFERENCES auth.users(id),
 client_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 state text NOT NULL DEFAULT 'processing' CHECK (state IN ('processing','sent','review')),
 new_client boolean NOT NULL DEFAULT false,
 provider_id text,
 error_stage text,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.dtf_gmail_onboarding ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dtf_gmail_onboarding FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.dtf_gmail_onboarding TO service_role;
