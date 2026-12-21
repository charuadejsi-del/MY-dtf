
ALTER TABLE public.dtf_gmail_imports
 ADD COLUMN delivery_mode public.dtf_delivery_mode NOT NULL DEFAULT 'pickup',
 ADD COLUMN recipient_name text CHECK (length(recipient_name)<=160),
 ADD COLUMN recipient_phone text CHECK (recipient_phone IS NULL OR recipient_phone ~ '^0[567][0-9]{8}$'),
 ADD COLUMN ship_wilaya_code integer,
 ADD COLUMN ship_commune text CHECK (length(ship_commune)<=160),
 ADD COLUMN ship_address text CHECK (length(ship_address)<=500);
CREATE OR REPLACE FUNCTION public.dtf_gmail_commit(p_import uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE
 j public.dtf_gmail_imports;
 d public.dtf_manual_drafts;
 f public.dtf_manual_files;
 c public.dtf_profiles;
 p record;
 o public.dtf_orders;
 r public.dtf_ship_rates;
 cm public.dtf_ship_communes;
 fee numeric;
 wil text;
BEGIN
 IF auth.uid() IS NULL OR public.dtf_my_role() IS DISTINCT FROM 'admin' THEN
  RAISE EXCEPTION 'Admin requis' USING ERRCODE='42501';
 END IF;
 SELECT * INTO j FROM public.dtf_gmail_imports WHERE id=p_import AND actor_id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Import non disponible' USING ERRCODE='42501'; END IF;
 IF j.state='committed' THEN
  SELECT * INTO o FROM public.dtf_orders WHERE id=j.id;
  IF o.id IS NULL THEN RAISE EXCEPTION 'Commande importée indisponible'; END IF;
  RETURN jsonb_build_object('id',o.id,'code',o.code);
 END IF;
 IF j.state<>'processing' OR j.created_at<now()-interval '20 minutes' OR j.client_id IS NULL THEN RAISE EXCEPTION 'Import expiré ou non disponible'; END IF;
 SELECT * INTO c FROM public.dtf_profiles WHERE id=j.client_id AND role='client' AND active AND deleted_at IS NULL AND NOT counter_only;
 IF c.id IS NULL THEN RAISE EXCEPTION 'Client non disponible'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.dtf_services WHERE id=j.service_id AND active) THEN RAISE EXCEPTION 'Service indisponible'; END IF;
 SELECT * INTO d FROM public.dtf_manual_drafts WHERE id=j.id AND client_id=j.client_id AND created_by=j.actor_id AND committed_at IS NULL FOR UPDATE;
 IF d.id IS NULL THEN RAISE EXCEPTION 'Brouillon indisponible'; END IF;
 IF (SELECT count(*) FROM public.dtf_manual_files WHERE draft_id=d.id)<>1 THEN RAISE EXCEPTION 'Fichier non enregistré'; END IF;
 SELECT * INTO f FROM public.dtf_manual_files WHERE draft_id=d.id;
 IF f.file_name IS DISTINCT FROM j.file_name OR f.file_size IS DISTINCT FROM j.file_size OR NOT starts_with(f.key,j.actor_id::text||'/'||j.id::text||'/') THEN RAISE EXCEPTION 'Fichier non conforme'; END IF;
 IF j.delivery_mode <> 'pickup' THEN
  IF coalesce(length(trim(j.recipient_name)),0)<2 THEN RAISE EXCEPTION 'Nom de livraison requis'; END IF;
  IF coalesce(j.recipient_phone,'') !~ '^0[567][0-9]{8}$' THEN RAISE EXCEPTION 'Telephone de livraison invalide'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.dtf_ship_config WHERE id=1 AND default_carrier='yalidine') THEN RAISE EXCEPTION 'Yalidine indisponible'; END IF;
  SELECT * INTO r FROM public.dtf_ship_rates WHERE wilaya_code=j.ship_wilaya_code AND carrier='yalidine';
  SELECT * INTO cm FROM public.dtf_ship_communes WHERE wilaya_code=j.ship_wilaya_code AND name=j.ship_commune AND carrier='yalidine';
  IF r.wilaya_code IS NULL OR cm.name IS NULL THEN RAISE EXCEPTION 'Destination Yalidine invalide'; END IF;
  IF j.delivery_mode='stopdesk' AND NOT coalesce(cm.has_desk,false) THEN RAISE EXCEPTION 'Stop desk indisponible'; END IF;
  IF j.delivery_mode='home' AND coalesce(length(trim(j.ship_address)),0)=0 THEN RAISE EXCEPTION 'Adresse requise'; END IF;
  IF j.delivery_mode='stopdesk' THEN fee:=coalesce(cm.desk,r.desk); ELSE fee:=coalesce(cm.home,r.home); END IF;
  IF coalesce(fee,0)<=0 THEN RAISE EXCEPTION 'Tarif Yalidine indisponible'; END IF;
  wil:=r.name;
 END IF;
 SELECT * INTO p FROM public.dtf_price(j.length_cm,j.client_id,j.service_id);
 INSERT INTO public.dtf_orders(id,client_id,status,estimated_length_cm,price_per_meter,billed_meters,print_amount,delivery_mode,delivery_fee,ship_name,ship_phone,ship_wilaya,ship_commune,ship_address,ship_wilaya_code,ship_fee,client_note,order_kind,service_id,order_source,order_type,created_by,request_id,pickup_destination)
 VALUES(j.id,c.id,'new',j.length_cm,p.price_per_meter,p.billed_meters,p.print_amount,j.delivery_mode,0,coalesce(nullif(j.recipient_name,''),c.full_name),coalesce(nullif(j.recipient_phone,''),nullif(c.phone,'')),wil,CASE WHEN j.delivery_mode<>'pickup' THEN j.ship_commune END,CASE WHEN j.delivery_mode<>'pickup' THEN j.ship_address END,CASE WHEN j.delivery_mode<>'pickup' THEN j.ship_wilaya_code END,fee,'[Gmail] '||j.subject,'design',j.service_id,'app','print',j.actor_id,j.id,CASE WHEN j.delivery_mode='pickup' THEN 'counter' END)
 RETURNING * INTO o;
 INSERT INTO public.dtf_order_images(order_id,storage_path,width_cm,height_cm,quantity,storage,file_name,file_size)
 VALUES(o.id,f.key,j.width_cm,j.height_cm,j.quantity,'r2',f.file_name,f.file_size);
 UPDATE public.dtf_manual_drafts SET committed_at=now() WHERE id=d.id;
 UPDATE public.dtf_gmail_imports SET state='committed',committed_at=now() WHERE id=j.id;
 RETURN jsonb_build_object('id',o.id,'code',o.code);
END;
$fn$;
REVOKE ALL ON FUNCTION public.dtf_gmail_commit(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.dtf_gmail_commit(uuid) TO authenticated;

