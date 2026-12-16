-- NEXUS SMART EMAIL: bounded Admin web import, no changes to production/relay.
CREATE TABLE public.dtf_gmail_imports (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 message_key text NOT NULL UNIQUE CHECK (message_key ~ '^[a-f0-9]{64}$'),
 actor_id uuid NOT NULL,
 sender text NOT NULL CHECK (length(sender) BETWEEN 3 AND 254),
 sender_name text NOT NULL CHECK (length(sender_name) BETWEEN 1 AND 160),
 subject text NOT NULL DEFAULT '' CHECK (length(subject)<=500),
 service_id text NOT NULL,
 length_cm numeric NOT NULL CHECK (length_cm>0 AND length_cm<=10000000),
 width_cm numeric NOT NULL CHECK (width_cm>0 AND width_cm<=10000),
 height_cm numeric NOT NULL CHECK (height_cm>0 AND height_cm<=10000),
 quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 100000),
 file_name text NOT NULL CHECK (length(file_name) BETWEEN 1 AND 200),
 file_size bigint NOT NULL CHECK (file_size BETWEEN 1 AND 10485760),
 client_id uuid,
 new_client boolean NOT NULL DEFAULT false,
 state text NOT NULL DEFAULT 'processing' CHECK (state IN ('processing','committed','failed')),
 invite_state text NOT NULL DEFAULT 'not_required' CHECK (invite_state IN ('not_required','pending','sent','failed')),
 error_stage text,
 created_at timestamptz NOT NULL DEFAULT now(),
 committed_at timestamptz
);
ALTER TABLE public.dtf_gmail_imports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dtf_gmail_imports FROM PUBLIC, anon, authenticated;
GRANT SELECT,INSERT,UPDATE ON public.dtf_gmail_imports TO service_role;
CREATE UNIQUE INDEX dtf_gmail_one_processing_sender ON public.dtf_gmail_imports(lower(sender)) WHERE state='processing';
CREATE FUNCTION public.dtf_gmail_find_account(p_email text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',u.id,'confirmed',u.email_confirmed_at IS NOT NULL,'role',p.role,'active',p.active,'deleted',p.deleted_at IS NOT NULL OR u.deleted_at IS NOT NULL,'counter_only',p.counter_only,'phone',p.phone,'name',p.full_name)),'[]'::jsonb)
 FROM auth.users u LEFT JOIN public.dtf_profiles p ON p.id=u.id
 WHERE lower(u.email)=lower(trim(p_email));
$$;
REVOKE ALL ON FUNCTION public.dtf_gmail_find_account(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.dtf_gmail_find_account(text) TO service_role;
-- Only the authorized initiating Admin can commit a server-registered and uploaded import.
CREATE FUNCTION public.dtf_gmail_commit(p_import uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j public.dtf_gmail_imports; d public.dtf_manual_drafts; f public.dtf_manual_files; c public.dtf_profiles; p record; o public.dtf_orders;
BEGIN
 IF auth.uid() IS NULL OR public.dtf_my_role() IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'Admin requis' USING ERRCODE='42501'; END IF;
 SELECT * INTO j FROM public.dtf_gmail_imports WHERE id=p_import AND actor_id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Import non disponible' USING ERRCODE='42501'; END IF;
 IF j.state='committed' THEN SELECT * INTO o FROM public.dtf_orders WHERE id=j.id; IF o.id IS NULL THEN RAISE EXCEPTION 'Commande importée indisponible'; END IF; RETURN jsonb_build_object('id',o.id,'code',o.code); END IF;
 IF j.state<>'processing' OR j.created_at<now()-interval '20 minutes' OR j.client_id IS NULL THEN RAISE EXCEPTION 'Import expiré ou non disponible'; END IF;
 SELECT * INTO c FROM public.dtf_profiles WHERE id=j.client_id AND role='client' AND active AND deleted_at IS NULL AND NOT counter_only;
 IF c.id IS NULL THEN RAISE EXCEPTION 'Client non disponible'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.dtf_services WHERE id=j.service_id AND active) THEN RAISE EXCEPTION 'Service indisponible'; END IF;
 SELECT * INTO d FROM public.dtf_manual_drafts WHERE id=j.id AND client_id=j.client_id AND created_by=j.actor_id AND committed_at IS NULL FOR UPDATE;
 IF d.id IS NULL THEN RAISE EXCEPTION 'Brouillon indisponible'; END IF;
 IF (SELECT count(*) FROM public.dtf_manual_files WHERE draft_id=d.id)<>1 THEN RAISE EXCEPTION 'Fichier non enregistré'; END IF;
 SELECT * INTO f FROM public.dtf_manual_files WHERE draft_id=d.id;
 IF f.file_name IS DISTINCT FROM j.file_name OR f.file_size IS DISTINCT FROM j.file_size OR NOT starts_with(f.key,j.actor_id::text||'/'||j.id::text||'/') THEN RAISE EXCEPTION 'Fichier non conforme'; END IF;
 SELECT * INTO p FROM public.dtf_price(j.length_cm,j.client_id,j.service_id);
 INSERT INTO public.dtf_orders(id,client_id,status,estimated_length_cm,price_per_meter,billed_meters,print_amount,delivery_mode,delivery_fee,ship_name,ship_phone,client_note,order_kind,service_id,order_source,order_type,created_by,request_id,pickup_destination)
 VALUES(j.id,c.id,'new',j.length_cm,p.price_per_meter,p.billed_meters,p.print_amount,'pickup',0,c.full_name,nullif(c.phone,''),'[Gmail] '||j.subject,'design',j.service_id,'app','print',j.actor_id,j.id,'counter')
 RETURNING * INTO o;
 INSERT INTO public.dtf_order_images(order_id,storage_path,width_cm,height_cm,quantity,storage,file_name,file_size)
 VALUES(o.id,f.key,j.width_cm,j.height_cm,j.quantity,'r2',f.file_name,f.file_size);
 UPDATE public.dtf_manual_drafts SET committed_at=now() WHERE id=d.id;
 UPDATE public.dtf_gmail_imports SET state='committed',committed_at=now() WHERE id=j.id;
 RETURN jsonb_build_object('id',o.id,'code',o.code);
END $$;
REVOKE ALL ON FUNCTION public.dtf_gmail_commit(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.dtf_gmail_commit(uuid) TO authenticated;

