-- Limited server-only helpers for Gmail imports. No table grants to draft tables.
CREATE FUNCTION public.dtf_gmail_retry_ready(p_import uuid,p_actor uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT EXISTS(
 SELECT 1 FROM public.dtf_gmail_imports j
 JOIN public.dtf_profiles a ON a.id=j.actor_id AND a.role='admin' AND a.active AND a.deleted_at IS NULL
 WHERE j.id=p_import AND j.actor_id=p_actor AND j.state='failed'
 AND j.error_stage='configuration d’envoi des invitations' AND j.client_id IS NULL
 AND NOT EXISTS(SELECT 1 FROM public.dtf_orders o WHERE o.id=j.id)
 AND NOT EXISTS(SELECT 1 FROM public.dtf_manual_drafts d WHERE d.id=j.id)
 );
$fn$;
CREATE FUNCTION public.dtf_gmail_prepare_draft(p_import uuid,p_actor uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE j public.dtf_gmail_imports;
BEGIN
 SELECT * INTO j FROM public.dtf_gmail_imports WHERE id=p_import AND actor_id=p_actor FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Import non disponible'; END IF;
 IF j.state<>'processing' OR j.client_id IS NULL OR j.created_at<now()-interval '20 minutes' THEN RAISE EXCEPTION 'Import non disponible'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.dtf_profiles a WHERE a.id=p_actor AND a.role='admin' AND a.active AND a.deleted_at IS NULL) THEN RAISE EXCEPTION 'Admin requis'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.dtf_profiles c JOIN auth.users u ON u.id=c.id WHERE c.id=j.client_id AND c.role='client' AND c.active AND c.deleted_at IS NULL AND NOT c.counter_only AND lower(u.email)=lower(j.sender) AND u.deleted_at IS NULL) THEN RAISE EXCEPTION 'Client non disponible'; END IF;
 INSERT INTO public.dtf_manual_drafts(id,created_by,client_id) VALUES(j.id,j.actor_id,j.client_id);
 RETURN j.id;
END;
$fn$;
REVOKE ALL ON FUNCTION public.dtf_gmail_retry_ready(uuid,uuid),public.dtf_gmail_prepare_draft(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.dtf_gmail_retry_ready(uuid,uuid),public.dtf_gmail_prepare_draft(uuid,uuid) TO service_role;
