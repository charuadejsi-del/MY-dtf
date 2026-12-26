-- 195_authentic_storefront_catalog_checkout.sql
-- Applied first to Supabase project rgvstogngayhbyvijrbd on 2026-12-21.
-- Storefront data is shared with AUTHENTIC admin; private production costs are NEVER public.
ALTER TABLE public.authentic_products ADD COLUMN IF NOT EXISTS photo_path text
CHECK (photo_path IS NULL OR (length(photo_path)<=500 AND photo_path !~ '(^/|[.][.]|\\)'));

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('authentic-product-images','authentic-product-images',true,5242880,ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT(id) DO NOTHING;
DROP POLICY IF EXISTS authentic_product_image_admin_upload ON storage.objects;
CREATE POLICY authentic_product_image_admin_upload ON storage.objects FOR INSERT TO authenticated
WITH CHECK(bucket_id='authentic-product-images' AND EXISTS(
 SELECT 1 FROM public.dtf_profiles p WHERE p.id=(SELECT auth.uid()) AND p.role='admin' AND p.active));
DROP POLICY IF EXISTS authentic_product_image_admin_select ON storage.objects;
CREATE POLICY authentic_product_image_admin_select ON storage.objects FOR SELECT TO authenticated
USING(bucket_id='authentic-product-images' AND EXISTS(
 SELECT 1 FROM public.dtf_profiles p WHERE p.id=(SELECT auth.uid()) AND p.role='admin' AND p.active));

CREATE OR REPLACE FUNCTION public.authentic_shop_catalog()
RETURNS TABLE(id uuid,sku text,title text,description text,category text,unit text,sale_price numeric,photo_path text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $fn$
 SELECT p.id,p.sku,p.title,p.description,p.category,p.unit,p.sale_price,p.photo_path
 FROM public.authentic_products p WHERE p.active=true ORDER BY p.created_at DESC LIMIT 500
$fn$;
REVOKE ALL ON FUNCTION public.authentic_shop_catalog() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.authentic_shop_catalog() TO anon,authenticated;

ALTER TABLE public.authentic_orders DROP CONSTRAINT IF EXISTS authentic_orders_source_check;
ALTER TABLE public.authentic_orders ADD CONSTRAINT authentic_orders_source_check CHECK(source IN ('authentic_admin','authentic_shop'));
CREATE TABLE IF NOT EXISTS public.authentic_shop_checkouts (
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 token uuid NOT NULL,
 result jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,token)
);
CREATE INDEX IF NOT EXISTS authentic_shop_checkouts_rate_idx ON public.authentic_shop_checkouts(user_id,created_at DESC);
ALTER TABLE public.authentic_shop_checkouts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.authentic_shop_checkouts FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.authentic_shop_checkout(
 p_lines jsonb,p_client_name text,p_client_phone text,p_client_note text,p_token uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE
 uid uuid:=auth.uid();
 existing jsonb; item jsonb;
 prod public.authentic_products%ROWTYPE;
 qty integer;
 created public.authentic_orders%ROWTYPE;
 result_ids jsonb:='[]'::jsonb;
 total numeric:=0; count_new integer:=0;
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
 IF jsonb_typeof(p_lines)<>'array' OR jsonb_array_length(p_lines) NOT BETWEEN 1 AND 8 THEN
   RAISE EXCEPTION 'Panier invalide' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(uid::text,0));
 SELECT c.result INTO existing FROM public.authentic_shop_checkouts c WHERE c.user_id=uid AND c.token=p_token;
 IF existing IS NOT NULL THEN RETURN existing; END IF;
 SELECT count(*) INTO count_new FROM public.authentic_shop_checkouts c
 WHERE c.user_id=uid AND c.created_at>now()-interval '1 hour';
 IF count_new>=5 THEN RAISE EXCEPTION 'Trop de commandes, réessayez plus tard' USING ERRCODE='22023'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
   IF NOT item ? 'product_id' OR NOT item ? 'quantity' OR
     (item->>'quantity') !~ '^[0-9]{1,5}$' THEN RAISE EXCEPTION 'Article non valide' USING ERRCODE='22023'; END IF;
   qty:=(item->>'quantity')::integer;
   IF qty<1 OR qty>5000 THEN RAISE EXCEPTION 'Quantité hors limites' USING ERRCODE='22023'; END IF;
   SELECT * INTO prod FROM public.authentic_products WHERE id=(item->>'product_id')::uuid AND active;
   IF NOT FOUND THEN RAISE EXCEPTION 'Produit indisponible' USING ERRCODE='22023'; END IF;
   INSERT INTO public.authentic_orders(
     client_name,client_phone,product_id,quantity,meters,price_per_meter,
     mounting_total,pressing_total,boxes_total,sale_total,notes,state,source,created_by
   ) VALUES (
     client_name,client_phone,prod.id,qty,round(qty*prod.meters_per_unit,4),0,
     round(qty*prod.mounting_price,2),round(qty*prod.pressing_price,2),round(qty*prod.box_cost,2),
     round(qty*prod.sale_price,2),client_note,'draft','authentic_shop',uid
   ) RETURNING * INTO created;
   result_ids:=result_ids||jsonb_build_array(jsonb_build_object('id',created.id,'code',created.code));
   total:=total+created.sale_total;
 END LOOP;
 existing:=jsonb_build_object('orders',result_ids,'total',total,'status','received');
 INSERT INTO public.authentic_shop_checkouts(user_id,token,result) VALUES(uid,p_token,existing);
 RETURN existing;
END $fn$;
REVOKE ALL ON FUNCTION public.authentic_shop_checkout(jsonb,text,text,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.authentic_shop_checkout(jsonb,text,text,text,uuid) TO authenticated;
COMMENT ON FUNCTION public.authentic_shop_checkout(jsonb,text,text,text,uuid) IS
'Server-priced commercial draft orders. Confirmed email only; rate-limited, idempotent.';
