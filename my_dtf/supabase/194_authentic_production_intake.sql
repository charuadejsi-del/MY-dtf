-- 194_authentic_production_intake.sql
-- Applied in Supabase project rgvstogngayhbyvijrbd before source publication.
-- AUTHENTIC intake is preparatory only. Does not create dtf_orders, stocks or payments.
CREATE TABLE IF NOT EXISTS public.authentic_production_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 authentic_order_id uuid NOT NULL UNIQUE REFERENCES public.authentic_orders(id) ON DELETE RESTRICT,
 state text NOT NULL DEFAULT 'awaiting_artwork' CHECK (state IN ('awaiting_artwork','ready_for_review','transferred','cancelled')),
 client_name text NOT NULL,
 client_phone text NOT NULL DEFAULT '',
 product_title text NOT NULL,
 product_sku text NOT NULL,
 quantity integer NOT NULL CHECK (quantity > 0),
 meters numeric(12,4) NOT NULL CHECK(meters >= 0),
 print_total numeric(12,2) NOT NULL CHECK(print_total >= 0),
 mounting_total numeric(12,2) NOT NULL CHECK(mounting_total >= 0),
 pressing_total numeric(12,2) NOT NULL CHECK(pressing_total >= 0),
 boxes_total numeric(12,2) NOT NULL CHECK(boxes_total >= 0),
 production_total numeric(12,2) NOT NULL CHECK(production_total >= 0),
 sale_total numeric(12,2) NOT NULL CHECK(sale_total >= 0),
 notes text NOT NULL DEFAULT '',
 dtf_order_id uuid UNIQUE REFERENCES public.dtf_orders(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS authentic_production_requests_state_time_idx ON public.authentic_production_requests(state,created_at DESC);
ALTER TABLE public.authentic_production_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.authentic_production_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.authentic_production_requests TO authenticated;
DROP POLICY IF EXISTS authentic_production_requests_admin_read ON public.authentic_production_requests;
CREATE POLICY authentic_production_requests_admin_read ON public.authentic_production_requests FOR SELECT TO authenticated
 USING (EXISTS(SELECT 1 FROM public.dtf_profiles p WHERE p.id=(SELECT auth.uid()) AND p.active AND p.role='admin'));

CREATE OR REPLACE FUNCTION public.authentic_orders_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $fn$
BEGIN
 IF TG_OP='INSERT' THEN
   IF NEW.state <> 'draft' THEN RAISE EXCEPTION 'Les commandes doivent être créées en brouillon' USING ERRCODE='23514'; END IF;
   RETURN NEW;
 END IF;
 IF OLD.state <> 'draft' THEN RAISE EXCEPTION 'Commande verrouillée après confirmation ou annulation' USING ERRCODE='23514'; END IF;
 IF NEW.id <> OLD.id OR NEW.created_by <> OLD.created_by OR NEW.product_id <> OLD.product_id
  OR NEW.quantity <> OLD.quantity OR NEW.sale_total <> OLD.sale_total
  OR NEW.meters <> OLD.meters OR NEW.price_per_meter <> OLD.price_per_meter
  OR NEW.mounting_total <> OLD.mounting_total OR NEW.pressing_total <> OLD.pressing_total
  OR NEW.boxes_total <> OLD.boxes_total
  OR NEW.client_name <> OLD.client_name OR NEW.client_phone <> OLD.client_phone
  OR NEW.notes <> OLD.notes THEN
  RAISE EXCEPTION 'Modification du contenu interdite : créez une nouvelle commande' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.authentic_orders_guard() FROM PUBLIC;
DROP TRIGGER IF EXISTS authentic_orders_guard_tg ON public.authentic_orders;
CREATE TRIGGER authentic_orders_guard_tg BEFORE INSERT OR UPDATE ON public.authentic_orders
 FOR EACH ROW EXECUTE FUNCTION public.authentic_orders_guard();

CREATE OR REPLACE FUNCTION public.authentic_production_enqueue()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE p public.authentic_products%ROWTYPE;
BEGIN
 IF OLD.state <> 'draft' OR NEW.state <> 'confirmed' THEN RETURN NEW; END IF;
 IF auth.uid() IS NULL OR NOT EXISTS (
   SELECT 1 FROM public.dtf_profiles x WHERE x.id=auth.uid() AND x.active AND x.role='admin'
 ) THEN RAISE EXCEPTION 'Accès interdit' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM public.authentic_products WHERE id=NEW.product_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Produit introuvable'; END IF;
 INSERT INTO public.authentic_production_requests
   (authentic_order_id, client_name, client_phone, product_title, product_sku,
    quantity, meters, print_total, mounting_total, pressing_total, boxes_total, production_total, sale_total, notes)
 VALUES
   (NEW.id, NEW.client_name, NEW.client_phone, p.title, p.sku,
    NEW.quantity, NEW.meters, ROUND(NEW.meters*NEW.price_per_meter,2),
    NEW.mounting_total, NEW.pressing_total, NEW.boxes_total, NEW.production_total, NEW.sale_total, NEW.notes)
 ON CONFLICT (authentic_order_id) DO NOTHING;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.authentic_production_enqueue() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS authentic_orders_enqueue_tg ON public.authentic_orders;
CREATE TRIGGER authentic_orders_enqueue_tg AFTER UPDATE OF state ON public.authentic_orders
 FOR EACH ROW WHEN (OLD.state='draft' AND NEW.state='confirmed')
 EXECUTE FUNCTION public.authentic_production_enqueue();

COMMENT ON TABLE public.authentic_production_requests IS
'Automatic immutable intake snapshots for AUTHENTIC confirmed orders. Awaiting artwork; NO implicit DTF order, production, inventory or cash side effects.';
