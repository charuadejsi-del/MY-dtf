-- Migration 193 — AUTHENTIC commercial workspace, isolated from debieb operations.
-- Applied to Supabase rgvstogngayhbyvijrbd before publishing admin UI.
-- No mutation of existing dtf_* structures. Orders here do NOT create print jobs or cash records.
CREATE TABLE IF NOT EXISTS public.authentic_products (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 sku text NOT NULL UNIQUE CHECK (char_length(trim(sku)) BETWEEN 2 AND 60),
 title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 180),
 description text NOT NULL DEFAULT '',
 category text NOT NULL DEFAULT 'Boîtes personnalisées',
 unit text NOT NULL DEFAULT 'pièce',
 sale_price numeric(12,2) NOT NULL DEFAULT 0 CHECK(sale_price >= 0),
 box_cost numeric(12,2) NOT NULL DEFAULT 0 CHECK(box_cost >= 0),
 mounting_price numeric(12,2) NOT NULL DEFAULT 0 CHECK(mounting_price >= 0),
 pressing_price numeric(12,2) NOT NULL DEFAULT 0 CHECK(pressing_price >= 0),
 meters_per_unit numeric(12,4) NOT NULL DEFAULT 0 CHECK(meters_per_unit >= 0),
 active boolean NOT NULL DEFAULT true,
 created_by uuid REFERENCES auth.users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS authentic_products_active_idx ON public.authentic_products(active,title);

CREATE TABLE IF NOT EXISTS public.authentic_orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 code text GENERATED ALWAYS AS ('AUTH-' || upper(substr(replace(id::text,'-',''),1,10))) STORED UNIQUE,
 client_name text NOT NULL CHECK (char_length(trim(client_name)) BETWEEN 2 AND 180),
 client_phone text NOT NULL DEFAULT '',
 product_id uuid NOT NULL REFERENCES public.authentic_products(id) ON DELETE RESTRICT,
 quantity integer NOT NULL CHECK(quantity>0 AND quantity<=100000),
 meters numeric(12,4) NOT NULL DEFAULT 0 CHECK(meters>=0),
 price_per_meter numeric(12,2) NOT NULL DEFAULT 0 CHECK(price_per_meter>=0),
 mounting_total numeric(12,2) NOT NULL DEFAULT 0 CHECK(mounting_total>=0),
 pressing_total numeric(12,2) NOT NULL DEFAULT 0 CHECK(pressing_total>=0),
 boxes_total numeric(12,2) NOT NULL DEFAULT 0 CHECK(boxes_total>=0),
 sale_total numeric(12,2) NOT NULL DEFAULT 0 CHECK(sale_total>=0),
 production_total numeric(12,2) GENERATED ALWAYS AS (round(meters * price_per_meter + mounting_total + pressing_total + boxes_total,2)) STORED,
 notes text NOT NULL DEFAULT '',
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','confirmed','cancelled')),
 source text NOT NULL DEFAULT 'authentic_admin' CHECK(source IN ('authentic_admin')),
 created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS authentic_orders_created_idx ON public.authentic_orders(created_at DESC);
CREATE INDEX IF NOT EXISTS authentic_orders_state_idx ON public.authentic_orders(state,created_at DESC);
CREATE INDEX IF NOT EXISTS authentic_orders_client_idx ON public.authentic_orders(client_name);
CREATE OR REPLACE FUNCTION public.authentic_touch_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $fn$
BEGIN NEW.updated_at=now(); RETURN NEW; END; $fn$;
REVOKE ALL ON FUNCTION public.authentic_touch_updated_at() FROM PUBLIC;
DROP TRIGGER IF EXISTS authentic_products_updated ON public.authentic_products;
CREATE TRIGGER authentic_products_updated BEFORE UPDATE ON public.authentic_products FOR EACH ROW EXECUTE FUNCTION public.authentic_touch_updated_at();
DROP TRIGGER IF EXISTS authentic_orders_updated ON public.authentic_orders;
CREATE TRIGGER authentic_orders_updated BEFORE UPDATE ON public.authentic_orders FOR EACH ROW EXECUTE FUNCTION public.authentic_touch_updated_at();

ALTER TABLE public.authentic_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.authentic_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.authentic_products, public.authentic_orders FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.authentic_products, public.authentic_orders TO authenticated;
DROP POLICY IF EXISTS authentic_products_admin_select ON public.authentic_products;
DROP POLICY IF EXISTS authentic_products_admin_insert ON public.authentic_products;
DROP POLICY IF EXISTS authentic_products_admin_update ON public.authentic_products;
DROP POLICY IF EXISTS authentic_orders_admin_select ON public.authentic_orders;
DROP POLICY IF EXISTS authentic_orders_admin_insert ON public.authentic_orders;
DROP POLICY IF EXISTS authentic_orders_admin_update ON public.authentic_orders;

CREATE POLICY authentic_products_admin_select ON public.authentic_products FOR SELECT TO authenticated
 USING (EXISTS(SELECT 1 FROM public.dtf_profiles p WHERE p.id=(SELECT auth.uid()) AND p.role='admin' AND p.active));
CREATE POLICY authentic_products_admin_insert ON public.authentic_products FOR INSERT TO authenticated
 WITH CHECK (EXISTS(SELECT 1 FROM public.dtf_profiles p WHERE p.id=(SELECT auth.uid()) AND p.role='admin' AND p.active));
CREATE POLICY authentic_products_admin_update ON public.authentic_products FOR UPDATE TO authenticated
 USING (EXISTS(SELECT 1 FROM public.dtf_profiles p WHERE p.id=(SELECT auth.uid()) AND p.role='admin' AND p.active))
 WITH CHECK (EXISTS(SELECT 1 FROM public.dtf_profiles p WHERE p.id=(SELECT auth.uid()) AND p.role='admin' AND p.active));
CREATE POLICY authentic_orders_admin_select ON public.authentic_orders FOR SELECT TO authenticated
 USING (EXISTS(SELECT 1 FROM public.dtf_profiles p WHERE p.id=(SELECT auth.uid()) AND p.role='admin' AND p.active));
CREATE POLICY authentic_orders_admin_insert ON public.authentic_orders FOR INSERT TO authenticated
 WITH CHECK (created_by=(SELECT auth.uid()) AND EXISTS(SELECT 1 FROM public.dtf_profiles p WHERE p.id=(SELECT auth.uid()) AND p.role='admin' AND p.active));
CREATE POLICY authentic_orders_admin_update ON public.authentic_orders FOR UPDATE TO authenticated
 USING (EXISTS(SELECT 1 FROM public.dtf_profiles p WHERE p.id=(SELECT auth.uid()) AND p.role='admin' AND p.active))
 WITH CHECK (EXISTS(SELECT 1 FROM public.dtf_profiles p WHERE p.id=(SELECT auth.uid()) AND p.role='admin' AND p.active));

COMMENT ON TABLE public.authentic_orders IS
'AUTHENTIC sales quotes only: not an atelier production order or cash transaction.';
