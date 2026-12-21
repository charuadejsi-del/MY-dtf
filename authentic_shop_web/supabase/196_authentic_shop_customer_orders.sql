-- Migration 196 — AUTHENTIC V3 : instructions par article, contrôle du prix vu, historique client.
-- Projet autorisé : rgvstogngayhbyvijrbd. Aucune table dtf_* modifiée, aucun droit de table ajouté.
-- Rétrocompatible : même signature de authentic_shop_checkout ; `note` et `unit_price` sont facultatifs par ligne.

CREATE OR REPLACE FUNCTION public.authentic_shop_checkout(p_lines jsonb, p_client_name text, p_client_phone text, p_client_note text, p_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE
 uid uuid:=auth.uid();
 existing jsonb;
 item jsonb;
 prod public.authentic_products%ROWTYPE;
 qty integer;
 created public.authentic_orders%ROWTYPE;
 result_ids jsonb:='[]'::jsonb;
 total numeric:=0;
 count_new integer:=0;
 line_note text;
 client_name text:=trim(coalesce(p_client_name,''));
 client_phone text:=trim(coalesce(p_client_phone,''));
 client_note text:=trim(coalesce(p_client_note,''));
BEGIN
 IF uid IS NULL THEN RAISE EXCEPTION 'Connectez-vous avant de commander' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=uid AND u.email_confirmed_at IS NOT NULL) THEN
   RAISE EXCEPTION 'E-mail non confirmé' USING ERRCODE='42501';
 END IF;
 IF p_token IS NULL OR length(client_name) NOT BETWEEN 2 AND 180 OR length(client_phone) NOT BETWEEN 8 AND 30
 OR length(client_note)>1200 THEN RAISE EXCEPTION 'Coordonnées invalides' USING ERRCODE='22023'; END IF;
 IF p_lines IS NULL OR jsonb_typeof(p_lines)<>'array' OR jsonb_array_length(p_lines) NOT BETWEEN 1 AND 8 THEN
   RAISE EXCEPTION 'Panier invalide' USING ERRCODE='22023'; END IF;
 -- Verrou par client : jetons dupliqués et limite horaire à l'abri des courses.
 PERFORM pg_advisory_xact_lock(hashtextextended(uid::text,0));
 SELECT c.result INTO existing FROM public.authentic_shop_checkouts c WHERE c.user_id=uid AND c.token=p_token;
 IF existing IS NOT NULL THEN RETURN existing; END IF;
 SELECT count(*) INTO count_new FROM public.authentic_shop_checkouts c
  WHERE c.user_id=uid AND c.created_at > now()-interval '1 hour';
 IF count_new>=5 THEN RAISE EXCEPTION 'Trop de commandes, réessayez plus tard' USING ERRCODE='22023'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
   IF jsonb_typeof(item)<>'object' OR coalesce(item->>'quantity','') !~ '^[0-9]{1,5}$'
      OR coalesce(item->>'product_id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN
     RAISE EXCEPTION 'Article non valide' USING ERRCODE='22023';
   END IF;
   qty:=(item->>'quantity')::integer;
   IF qty<1 OR qty>5000 THEN RAISE EXCEPTION 'Quantité hors limites' USING ERRCODE='22023'; END IF;
   line_note:=trim(coalesce(item->>'note',''));
   IF length(line_note)>800 THEN RAISE EXCEPTION 'Instructions trop longues' USING ERRCODE='22023'; END IF;
   SELECT * INTO prod FROM public.authentic_products WHERE id=(item->>'product_id')::uuid AND active;
   IF NOT FOUND THEN RAISE EXCEPTION 'Produit indisponible' USING ERRCODE='22023'; END IF;
   -- Le prix du navigateur n'est JAMAIS utilisé : il sert seulement à refuser une commande
   -- dont le client a vu un prix différent du prix actuel.
   IF item ? 'unit_price' AND ((item->>'unit_price') IS NULL OR (item->>'unit_price') !~ '^[0-9]{1,10}([.][0-9]{1,2})?$'
      OR (item->>'unit_price')::numeric<>prod.sale_price) THEN
     RAISE EXCEPTION 'Le prix a changé, actualisez votre panier' USING ERRCODE='22023';
   END IF;
   INSERT INTO public.authentic_orders(
    client_name,client_phone,product_id,quantity,meters,price_per_meter,
    mounting_total,pressing_total,boxes_total,sale_total,notes,state,source,created_by
   ) VALUES(
    client_name,client_phone,prod.id,qty,round(qty*prod.meters_per_unit,4),0,
    round(qty*prod.mounting_price,2),round(qty*prod.pressing_price,2),
    round(qty*prod.box_cost,2),round(qty*prod.sale_price,2),
    concat_ws(E'\n',nullif(line_note,''),nullif(client_note,'')),
    'draft','authentic_shop',uid
   ) RETURNING * INTO created;
   result_ids:=result_ids||jsonb_build_array(jsonb_build_object('id',created.id,'code',created.code));
   total:=total+created.sale_total;
 END LOOP;
 existing:=jsonb_build_object('orders',result_ids,'total',total,'status','received');
 INSERT INTO public.authentic_shop_checkouts(user_id,token,result) VALUES(uid,p_token,existing);
 RETURN existing;
END $function$;
REVOKE ALL ON FUNCTION public.authentic_shop_checkout(jsonb,text,text,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.authentic_shop_checkout(jsonb,text,text,text,uuid) TO authenticated;

-- Historique : aucun paramètre d'identité (pas d'IDOR possible), le client est toujours auth.uid().
-- Aucun coût interne, mètre, marge ou identifiant d'atelier n'est renvoyé.
CREATE OR REPLACE FUNCTION public.authentic_shop_my_orders()
RETURNS TABLE(id uuid,code text,product_id uuid,product_title text,product_sku text,unit text,photo_path text,
 quantity integer,total numeric,notes text,stage text,created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $function$
 SELECT o.id,o.code,o.product_id,p.title,p.sku,p.unit,p.photo_path,o.quantity,o.sale_total,o.notes,
  CASE WHEN o.state='cancelled' OR r.state='cancelled' THEN 'cancelled'
       WHEN o.state='draft' THEN 'received'
       WHEN r.state='transferred' THEN 'workshop'
       WHEN r.state='ready_for_review' THEN 'artwork_ready'
       ELSE 'confirmed' END,
  o.created_at
 FROM public.authentic_orders o
 JOIN public.authentic_products p ON p.id=o.product_id
 LEFT JOIN public.authentic_production_requests r ON r.authentic_order_id=o.id
 WHERE auth.uid() IS NOT NULL AND o.created_by=auth.uid() AND o.source='authentic_shop'
 ORDER BY o.created_at DESC LIMIT 100
$function$;
REVOKE ALL ON FUNCTION public.authentic_shop_my_orders() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.authentic_shop_my_orders() TO authenticated;

CREATE INDEX IF NOT EXISTS authentic_orders_customer_idx ON public.authentic_orders(created_by,created_at DESC) WHERE source='authentic_shop';
