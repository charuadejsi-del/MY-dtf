-- Migration 197 — AUTHENTIC : ventes multi-articles, paiements, options produit, liaison atelier.
-- Projet autorisé : rgvstogngayhbyvijrbd. Aucune table, fonction ou trigger dtf_* n'est modifié :
-- la liaison appelle les fonctions existantes du comptoir (dtf_manual_begin / dtf_counter_create_product_order).
-- La liaison atelier est ÉTEINTE par défaut (authentic_settings.workshop_link = false).

ALTER TABLE public.authentic_products
 ADD COLUMN IF NOT EXISTS featured boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS gallery text[] NOT NULL DEFAULT '{}',
 ADD COLUMN IF NOT EXISTS colors text[] NOT NULL DEFAULT '{}',
 ADD COLUMN IF NOT EXISTS sizes text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.authentic_products DROP CONSTRAINT IF EXISTS authentic_products_options_check;
ALTER TABLE public.authentic_products ADD CONSTRAINT authentic_products_options_check CHECK(
 cardinality(gallery)<=9 AND cardinality(colors)<=24 AND cardinality(sizes)<=24
 AND array_position(gallery,NULL) IS NULL AND array_position(colors,NULL) IS NULL AND array_position(sizes,NULL) IS NULL
 AND length(array_to_string(gallery,'|'))<=2500 AND array_to_string(gallery,'|') !~ '(^/|[|]/|[.][.]|\\)'
 AND length(array_to_string(colors,'|'))<=800 AND length(array_to_string(sizes,'|'))<=800);

CREATE TABLE IF NOT EXISTS public.authentic_settings(
 id boolean PRIMARY KEY DEFAULT true CHECK(id),
 workshop_link boolean NOT NULL DEFAULT false,
 client_id uuid,
 price_per_meter numeric(12,2) NOT NULL DEFAULT 0 CHECK(price_per_meter>=0),
 service_id text,
 updated_by uuid, updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(NOT workshop_link OR client_id IS NOT NULL)
);
INSERT INTO public.authentic_settings(id) VALUES(true) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.authentic_sales(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 num bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
 client_name text NOT NULL CHECK(char_length(trim(client_name)) BETWEEN 2 AND 180),
 client_phone text NOT NULL DEFAULT '' CHECK(char_length(client_phone)<=40),
 user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 source text NOT NULL DEFAULT 'authentic_admin' CHECK(source IN('authentic_admin','authentic_shop')),
 note text NOT NULL DEFAULT '' CHECK(char_length(note)<=2000),
 stage text NOT NULL DEFAULT 'received' CHECK(stage IN('received','confirmed','in_production','ready','delivered','cancelled')),
 promised_at timestamptz,
 dtf_order_id uuid UNIQUE REFERENCES public.dtf_orders(id) ON DELETE SET NULL,
 workshop_total numeric(12,2) CHECK(workshop_total>=0),
 request_id uuid UNIQUE,
 cancel_reason text,
 created_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
 confirmed_at timestamptz, delivered_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS authentic_sales_created_idx ON public.authentic_sales(created_at DESC);
CREATE INDEX IF NOT EXISTS authentic_sales_user_idx ON public.authentic_sales(user_id,created_at DESC) WHERE user_id IS NOT NULL;

ALTER TABLE public.authentic_orders
 ADD COLUMN IF NOT EXISTS sale_id uuid REFERENCES public.authentic_sales(id) ON DELETE RESTRICT,
 ADD COLUMN IF NOT EXISTS color text NOT NULL DEFAULT '',
 ADD COLUMN IF NOT EXISTS size text NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS authentic_orders_sale_idx ON public.authentic_orders(sale_id);

CREATE TABLE IF NOT EXISTS public.authentic_payments(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 sale_id uuid NOT NULL REFERENCES public.authentic_sales(id) ON DELETE RESTRICT,
 amount numeric(12,2) NOT NULL CHECK(amount>0),
 method text NOT NULL CHECK(method IN('cash','transfer','other')),
 note text NOT NULL DEFAULT '' CHECK(char_length(note)<=300),
 request_id uuid NOT NULL UNIQUE,
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 voided_at timestamptz, voided_by uuid, void_reason text
);
CREATE INDEX IF NOT EXISTS authentic_payments_sale_idx ON public.authentic_payments(sale_id);

-- Tout passe par les fonctions ci-dessous : aucun accès direct aux nouvelles tables.
ALTER TABLE public.authentic_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.authentic_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.authentic_payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.authentic_settings,public.authentic_sales,public.authentic_payments FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.authentic_require_admin() RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.dtf_profiles p WHERE p.id=auth.uid() AND p.active AND p.role='admin') THEN
  RAISE EXCEPTION 'Accès réservé aux administrateurs AUTHENTIC' USING ERRCODE='42501'; END IF;
 RETURN auth.uid();
END $f$;
REVOKE ALL ON FUNCTION public.authentic_require_admin() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.authentic_sale_code(p_num bigint) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path='' AS $f$ SELECT 'AUT-'||lpad(p_num::text,greatest(5,length(p_num::text)),'0') $f$;
REVOKE ALL ON FUNCTION public.authentic_sale_code(bigint) FROM PUBLIC,anon,authenticated;

-- Étape réelle : l'atelier fait foi dès qu'une commande debieb est liée (lecture seule, aucun trigger).
CREATE OR REPLACE FUNCTION public.authentic_live_stage(p_stage text,p_dtf text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path='' AS $f$
 SELECT CASE WHEN p_stage IN('cancelled','delivered') OR p_dtf IS NULL THEN p_stage
  WHEN p_dtf IN('ready_pickup','shipped','delivered') THEN 'ready'
  WHEN p_dtf IN('cancelled','rejected') THEN 'confirmed'
  ELSE 'in_production' END $f$;
REVOKE ALL ON FUNCTION public.authentic_live_stage(text,text) FROM PUBLIC,anon,authenticated;

-- Une ligne créée sans vente (ancienne interface) reçoit automatiquement sa vente.
CREATE OR REPLACE FUNCTION public.authentic_orders_attach_sale() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF NEW.sale_id IS NULL THEN
  INSERT INTO public.authentic_sales(client_name,client_phone,source,user_id,created_by)
  VALUES(NEW.client_name,left(NEW.client_phone,40),NEW.source,CASE WHEN NEW.source='authentic_shop' THEN NEW.created_by END,NEW.created_by)
  RETURNING id INTO NEW.sale_id;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION public.authentic_orders_attach_sale() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS authentic_orders_attach_sale_tg ON public.authentic_orders;
CREATE TRIGGER authentic_orders_attach_sale_tg BEFORE INSERT ON public.authentic_orders FOR EACH ROW EXECUTE FUNCTION public.authentic_orders_attach_sale();

CREATE OR REPLACE FUNCTION public.authentic_orders_sync_sale() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF NEW.state IS DISTINCT FROM OLD.state AND coalesce(current_setting('authentic.rpc',true),'')<>'on' THEN
  UPDATE public.authentic_sales s SET stage=CASE NEW.state WHEN 'confirmed' THEN 'confirmed' ELSE 'cancelled' END,
   confirmed_at=CASE WHEN NEW.state='confirmed' THEN now() END,updated_at=now()
  WHERE s.id=NEW.sale_id AND s.stage='received' AND NOT EXISTS(SELECT 1 FROM public.authentic_orders x WHERE x.sale_id=s.id AND x.state='draft');
 END IF;
 RETURN NULL;
END $f$;
REVOKE ALL ON FUNCTION public.authentic_orders_sync_sale() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS authentic_orders_sync_sale_tg ON public.authentic_orders;
CREATE TRIGGER authentic_orders_sync_sale_tg AFTER UPDATE OF state ON public.authentic_orders FOR EACH ROW EXECUTE FUNCTION public.authentic_orders_sync_sale();

-- Le contenu d'une ligne reste verrouillé, sauf depuis les fonctions serveur contrôlées.
CREATE OR REPLACE FUNCTION public.authentic_orders_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $f$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.state<>'draft' THEN RAISE EXCEPTION 'Les commandes doivent être créées en brouillon' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF coalesce(current_setting('authentic.rpc',true),'')='on' THEN RETURN NEW; END IF;
 IF OLD.state<>'draft' THEN RAISE EXCEPTION 'Commande verrouillée après confirmation ou annulation' USING ERRCODE='23514'; END IF;
 IF (to_jsonb(NEW)-'state'-'updated_at'-'production_total'-'code') IS DISTINCT FROM (to_jsonb(OLD)-'state'-'updated_at'-'production_total'-'code') THEN
  RAISE EXCEPTION 'Modification du contenu interdite : créez une nouvelle commande' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION public.authentic_orders_guard() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.authentic_admin_board() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 PERFORM public.authentic_require_admin();
 RETURN jsonb_build_object(
  'settings',(SELECT to_jsonb(s)-'id'-'updated_by' FROM public.authentic_settings s),
  'services',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',v.id,'name',v.name) ORDER BY v.name),'[]') FROM public.dtf_services v WHERE v.active),
  'sales',(SELECT coalesce(jsonb_agg(x.j ORDER BY x.created_at DESC),'[]') FROM (
   SELECT s.created_at,to_jsonb(s)-'created_by'-'request_id'||jsonb_build_object(
    'code',public.authentic_sale_code(s.num),'live_stage',public.authentic_live_stage(s.stage,o.status::text),
    'dtf',CASE WHEN o.id IS NOT NULL THEN jsonb_build_object('code',o.code,'status',o.status,'total',o.print_amount,'paid',o.amount_paid) END,
    'lines',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',l.id,'product_id',l.product_id,'title',p.title,'sku',p.sku,'unit',p.unit,'photo_path',p.photo_path,
      'quantity',l.quantity,'color',l.color,'size',l.size,'notes',l.notes,'state',l.state,'sale_total',l.sale_total,'meters',l.meters,'price_per_meter',l.price_per_meter,
      'mounting_total',l.mounting_total,'pressing_total',l.pressing_total,'boxes_total',l.boxes_total,'production_total',l.production_total) ORDER BY l.created_at,l.id),'[]')
      FROM public.authentic_orders l JOIN public.authentic_products p ON p.id=l.product_id WHERE l.sale_id=s.id),
    'payments',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',y.id,'amount',y.amount,'method',y.method,'note',y.note,'at',y.created_at,'voided',y.voided_at IS NOT NULL,'void_reason',y.void_reason) ORDER BY y.created_at),'[]') FROM public.authentic_payments y WHERE y.sale_id=s.id)
   ) j FROM public.authentic_sales s LEFT JOIN public.dtf_orders o ON o.id=s.dtf_order_id ORDER BY s.created_at DESC LIMIT 500) x));
END $f$;

CREATE OR REPLACE FUNCTION public.authentic_sale_create(p_request uuid,p_client_name text,p_client_phone text,p_note text,p_promised timestamptz,p_lines jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE uid uuid:=public.authentic_require_admin(); sid uuid; i jsonb; p public.authentic_products%ROWTYPE; q integer; u numeric;
BEGIN
 IF p_request IS NULL THEN RAISE EXCEPTION 'Demande invalide' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('authentic-sale:'||p_request::text,0));
 SELECT id INTO sid FROM public.authentic_sales WHERE request_id=p_request; IF sid IS NOT NULL THEN RETURN sid; END IF;
 IF p_lines IS NULL OR jsonb_typeof(p_lines)<>'array' OR jsonb_array_length(p_lines) NOT BETWEEN 1 AND 30 THEN RAISE EXCEPTION 'Ajoutez au moins un article' USING ERRCODE='22023'; END IF;
 INSERT INTO public.authentic_sales(client_name,client_phone,note,promised_at,request_id,created_by)
 VALUES(trim(coalesce(p_client_name,'')),trim(coalesce(p_client_phone,'')),trim(coalesce(p_note,'')),p_promised,p_request,uid) RETURNING id INTO sid;
 FOR i IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
  SELECT * INTO p FROM public.authentic_products WHERE id=(i->>'product_id')::uuid AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Produit indisponible' USING ERRCODE='22023'; END IF;
  q:=(i->>'quantity')::integer; u:=coalesce((i->>'unit_price')::numeric,p.sale_price);
  IF q IS NULL OR q NOT BETWEEN 1 AND 100000 OR u<0 OR u<>round(u,2) THEN RAISE EXCEPTION 'Quantité ou prix invalide' USING ERRCODE='22023'; END IF;
  INSERT INTO public.authentic_orders(sale_id,client_name,client_phone,product_id,quantity,color,size,meters,price_per_meter,mounting_total,pressing_total,boxes_total,sale_total,notes,state,source,created_by)
  VALUES(sid,trim(p_client_name),trim(coalesce(p_client_phone,'')),p.id,q,left(coalesce(i->>'color',''),80),left(coalesce(i->>'size',''),80),round(q*p.meters_per_unit,4),0,
   round(q*p.mounting_price,2),round(q*p.pressing_price,2),round(q*p.box_cost,2),round(q*u,2),left(trim(coalesce(i->>'note','')),800),'draft','authentic_admin',uid);
 END LOOP;
 RETURN sid;
END $f$;

CREATE OR REPLACE FUNCTION public.authentic_sale_confirm(p_sale uuid,p_price_per_meter numeric,p_promised timestamptz) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE s public.authentic_sales%ROWTYPE;
BEGIN
 PERFORM public.authentic_require_admin();
 SELECT * INTO s FROM public.authentic_sales WHERE id=p_sale FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Vente introuvable' USING ERRCODE='22023'; END IF;
 IF public.authentic_live_stage(s.stage,(SELECT o.status::text FROM public.dtf_orders o WHERE o.id=s.dtf_order_id)) NOT IN('received','confirmed') THEN RAISE EXCEPTION 'Cette vente a déjà avancé. Actualisez.' USING ERRCODE='22023'; END IF;
 IF p_price_per_meter IS NULL OR p_price_per_meter<0 OR p_price_per_meter>1000000 OR p_price_per_meter<>round(p_price_per_meter,2) THEN RAISE EXCEPTION 'Prix du mètre invalide' USING ERRCODE='22023'; END IF;
 PERFORM set_config('authentic.rpc','on',true);
 UPDATE public.authentic_orders SET price_per_meter=p_price_per_meter WHERE sale_id=s.id AND state<>'cancelled';
 UPDATE public.authentic_orders SET state='confirmed' WHERE sale_id=s.id AND state='draft';
 PERFORM set_config('authentic.rpc','off',true);
 UPDATE public.authentic_sales SET stage='confirmed',promised_at=coalesce(p_promised,promised_at),confirmed_at=coalesce(confirmed_at,now()),updated_at=now() WHERE id=s.id;
END $f$;

-- Crée UNE commande normale dans debieb Graphic, au nom du client « AUTHENTIC ».
-- Ni le client final, ni le prix de vente, ni la marge n'y figurent.
CREATE OR REPLACE FUNCTION public.authentic_sale_transfer(p_sale uuid,p_draft uuid,p_service text,p_needs_design boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE s public.authentic_sales%ROWTYPE; g public.authentic_settings%ROWTYPE; items jsonb; brief text; tot numeric; card jsonb; d public.dtf_orders%ROWTYPE;
BEGIN
 PERFORM public.authentic_require_admin();
 SELECT * INTO s FROM public.authentic_sales WHERE id=p_sale FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Vente introuvable' USING ERRCODE='22023'; END IF;
 -- Double clic : la commande existante est renvoyée. Une commande atelier annulée peut être renvoyée.
 SELECT o.* INTO d FROM public.dtf_orders o WHERE o.id=s.dtf_order_id;
 IF d.id IS NOT NULL AND d.status NOT IN('cancelled','rejected') THEN RETURN jsonb_build_object('id',d.id,'code',d.code::text); END IF;
 SELECT * INTO g FROM public.authentic_settings;
 IF NOT g.workshop_link THEN RAISE EXCEPTION 'La liaison avec l’atelier est désactivée dans les réglages AUTHENTIC' USING ERRCODE='22023'; END IF;
 IF public.authentic_live_stage(s.stage,d.status::text)<>'confirmed' THEN RAISE EXCEPTION 'Confirmez la vente avant de l’envoyer à l’atelier' USING ERRCODE='22023'; END IF;
 IF s.promised_at IS NULL OR s.promised_at<=now() THEN RAISE EXCEPTION 'Indiquez une date de remise future' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.dtf_manual_drafts m WHERE m.id=p_draft AND m.client_id=g.client_id AND m.created_by=auth.uid() AND m.committed_at IS NULL) THEN RAISE EXCEPTION 'Dossier de fichiers invalide' USING ERRCODE='22023'; END IF;
 SELECT jsonb_agg(jsonb_build_object('origin','customer','product_name',left(x.title,120),'variant_name',left(concat_ws(' · ',x.sku,nullif(x.color,''),nullif(x.size,'')),180),
   'quantity',x.quantity,'print_price',x.up,'press_price',x.pp,'press_required',x.pp>0) ORDER BY x.created_at,x.id),
  sum(x.quantity*(x.up+x.pp)),
  string_agg(x.title||' × '||x.quantity||CASE WHEN x.notes<>'' THEN E'\n'||x.notes ELSE '' END,E'\n\n' ORDER BY x.created_at,x.id)
 INTO items,tot,brief FROM (SELECT l.id,l.created_at,l.quantity,l.color,l.size,l.notes,p.title,p.sku,
   round((l.meters*l.price_per_meter+l.mounting_total+l.boxes_total)/l.quantity,2) up,round(l.pressing_total/l.quantity,2) pp
  FROM public.authentic_orders l JOIN public.authentic_products p ON p.id=l.product_id WHERE l.sale_id=s.id AND l.state='confirmed') x;
 IF items IS NULL THEN RAISE EXCEPTION 'Aucun article confirmé' USING ERRCODE='22023'; END IF;
 card:=public.dtf_counter_create_product_order(p_draft,p_service,NULL,items,s.promised_at,coalesce(p_needs_design,false),0,'cash',
  'AUTHENTIC '||public.authentic_sale_code(s.num)||CASE WHEN s.note<>'' THEN E'\n'||s.note ELSE '' END||E'\n\n'||brief);
 UPDATE public.authentic_sales SET dtf_order_id=(card->>'id')::uuid,workshop_total=tot,stage='in_production',updated_at=now() WHERE id=s.id;
 RETURN jsonb_build_object('id',card->>'id','code',card->>'code');
END $f$;

CREATE OR REPLACE FUNCTION public.authentic_sale_stage(p_sale uuid,p_stage text,p_allow_debt boolean DEFAULT false) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE s public.authentic_sales%ROWTYPE; live text; due numeric;
BEGIN
 PERFORM public.authentic_require_admin();
 SELECT * INTO s FROM public.authentic_sales WHERE id=p_sale FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Vente introuvable' USING ERRCODE='22023'; END IF;
 live:=public.authentic_live_stage(s.stage,(SELECT o.status::text FROM public.dtf_orders o WHERE o.id=s.dtf_order_id));
 IF live=p_stage THEN RETURN; END IF;
 IF p_stage IN('in_production','ready') AND s.dtf_order_id IS NOT NULL THEN RAISE EXCEPTION 'L’étape est suivie par l’atelier' USING ERRCODE='22023'; END IF;
 IF NOT ((live='confirmed' AND p_stage='in_production') OR (live='in_production' AND p_stage IN('ready','confirmed')) OR (live='ready' AND p_stage IN('delivered','in_production'))) THEN
  RAISE EXCEPTION 'Passage d’étape impossible' USING ERRCODE='22023'; END IF;
 IF p_stage='delivered' THEN
  due:=(SELECT coalesce(sum(sale_total),0) FROM public.authentic_orders WHERE sale_id=s.id AND state='confirmed')-(SELECT coalesce(sum(amount),0) FROM public.authentic_payments WHERE sale_id=s.id AND voided_at IS NULL);
  IF due>0 AND NOT coalesce(p_allow_debt,false) THEN RAISE EXCEPTION 'Il reste % DA à encaisser',due USING ERRCODE='22023'; END IF;
 END IF;
 UPDATE public.authentic_sales SET stage=p_stage,delivered_at=CASE WHEN p_stage='delivered' THEN now() END,updated_at=now() WHERE id=s.id;
END $f$;

CREATE OR REPLACE FUNCTION public.authentic_sale_cancel(p_sale uuid,p_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE s public.authentic_sales%ROWTYPE;
BEGIN
 PERFORM public.authentic_require_admin();
 SELECT * INTO s FROM public.authentic_sales WHERE id=p_sale FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Vente introuvable' USING ERRCODE='22023'; END IF;
 IF s.stage='cancelled' THEN RETURN; END IF;
 IF s.stage='delivered' THEN RAISE EXCEPTION 'Une vente remise ne peut pas être annulée' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM public.authentic_payments WHERE sale_id=s.id AND voided_at IS NULL) THEN RAISE EXCEPTION 'Annulez d’abord les paiements encaissés' USING ERRCODE='22023'; END IF;
 -- La règle de l'atelier s'applique : impossible dès que l'impression a commencé.
 IF s.dtf_order_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.dtf_orders WHERE id=s.dtf_order_id AND status NOT IN('cancelled','rejected')) THEN PERFORM public.dtf_counter_cancel_order(s.dtf_order_id); END IF;
 PERFORM set_config('authentic.rpc','on',true);
 UPDATE public.authentic_orders SET state='cancelled' WHERE sale_id=s.id AND state<>'cancelled';
 PERFORM set_config('authentic.rpc','off',true);
 UPDATE public.authentic_production_requests SET state='cancelled',updated_at=now() WHERE authentic_order_id IN(SELECT id FROM public.authentic_orders WHERE sale_id=s.id);
 UPDATE public.authentic_sales SET stage='cancelled',cancel_reason=left(trim(coalesce(p_reason,'')),300),updated_at=now() WHERE id=s.id;
END $f$;

CREATE OR REPLACE FUNCTION public.authentic_payment_add(p_sale uuid,p_amount numeric,p_method text,p_note text,p_request uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE uid uuid:=public.authentic_require_admin(); s public.authentic_sales%ROWTYPE; due numeric; pid uuid;
BEGIN
 SELECT * INTO s FROM public.authentic_sales WHERE id=p_sale FOR UPDATE;
 IF NOT FOUND OR s.stage IN('received','cancelled') THEN RAISE EXCEPTION 'Confirmez la vente avant d’encaisser' USING ERRCODE='22023'; END IF;
 SELECT id INTO pid FROM public.authentic_payments WHERE request_id=p_request; IF pid IS NOT NULL THEN RETURN pid; END IF;
 due:=(SELECT coalesce(sum(sale_total),0) FROM public.authentic_orders WHERE sale_id=s.id AND state='confirmed')-(SELECT coalesce(sum(amount),0) FROM public.authentic_payments WHERE sale_id=s.id AND voided_at IS NULL);
 IF p_amount IS NULL OR p_amount<=0 OR p_amount<>round(p_amount,2) OR p_amount>due THEN RAISE EXCEPTION 'Montant invalide : il reste % DA',due USING ERRCODE='22023'; END IF;
 INSERT INTO public.authentic_payments(sale_id,amount,method,note,request_id,created_by) VALUES(s.id,p_amount,p_method,left(trim(coalesce(p_note,'')),300),p_request,uid) RETURNING id INTO pid;
 RETURN pid;
END $f$;

CREATE OR REPLACE FUNCTION public.authentic_payment_void(p_payment uuid,p_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE uid uuid:=public.authentic_require_admin();
BEGIN
 IF length(trim(coalesce(p_reason,'')))<3 THEN RAISE EXCEPTION 'Indiquez le motif' USING ERRCODE='22023'; END IF;
 UPDATE public.authentic_payments SET voided_at=now(),voided_by=uid,void_reason=left(trim(p_reason),300) WHERE id=p_payment AND voided_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Paiement introuvable ou déjà annulé' USING ERRCODE='22023'; END IF;
END $f$;

CREATE OR REPLACE FUNCTION public.authentic_settings_save(p_link boolean,p_price_per_meter numeric,p_service text,p_phone text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE uid uuid:=public.authentic_require_admin(); g public.authentic_settings%ROWTYPE; ph text:=public.dtf_manual_phone(p_phone);
BEGIN
 SELECT * INTO g FROM public.authentic_settings FOR UPDATE;
 IF p_service IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.dtf_services WHERE id=p_service AND active) THEN RAISE EXCEPTION 'Service inconnu' USING ERRCODE='22023'; END IF;
 IF p_link AND g.client_id IS NULL THEN
  IF ph !~ '^0[0-9]{9}$' THEN RAISE EXCEPTION 'Téléphone AUTHENTIC invalide' USING ERRCODE='22023'; END IF;
  IF EXISTS(SELECT 1 FROM public.dtf_profiles WHERE role='client' AND public.dtf_manual_phone(phone)=ph) THEN RAISE EXCEPTION 'Ce téléphone appartient déjà à un client debieb Graphic' USING ERRCODE='22023'; END IF;
  INSERT INTO public.dtf_profiles(id,role,full_name,phone,counter_only,credit_allowed) VALUES(gen_random_uuid(),'client','AUTHENTIC',ph,true,true) RETURNING id INTO g.client_id;
 END IF;
 UPDATE public.authentic_settings SET workshop_link=coalesce(p_link,false),client_id=g.client_id,price_per_meter=coalesce(p_price_per_meter,0),service_id=p_service,updated_by=uid,updated_at=now() WHERE id;
END $f$;

DO $g$ DECLARE f text; BEGIN
 FOREACH f IN ARRAY ARRAY['authentic_admin_board()','authentic_sale_create(uuid,text,text,text,timestamptz,jsonb)','authentic_sale_confirm(uuid,numeric,timestamptz)',
  'authentic_sale_transfer(uuid,uuid,text,boolean)','authentic_sale_stage(uuid,text,boolean)','authentic_sale_cancel(uuid,text)',
  'authentic_payment_add(uuid,numeric,text,text,uuid)','authentic_payment_void(uuid,text)','authentic_settings_save(boolean,numeric,text,text)'] LOOP
  EXECUTE 'REVOKE ALL ON FUNCTION public.'||f||' FROM PUBLIC,anon'; EXECUTE 'GRANT EXECUTE ON FUNCTION public.'||f||' TO authenticated';
 END LOOP; END $g$;

-- Boutique : options et photos en plus ; mêmes noms de colonnes qu'avant, le site actuel continue de fonctionner.
DROP FUNCTION IF EXISTS public.authentic_shop_catalog();
CREATE FUNCTION public.authentic_shop_catalog()
RETURNS TABLE(id uuid,sku text,title text,description text,category text,unit text,sale_price numeric,photo_path text,featured boolean,gallery text[],colors text[],sizes text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT p.id,p.sku,p.title,p.description,p.category,p.unit,p.sale_price,p.photo_path,p.featured,p.gallery,p.colors,p.sizes
 FROM public.authentic_products p WHERE p.active ORDER BY p.created_at DESC LIMIT 500 $f$;
REVOKE ALL ON FUNCTION public.authentic_shop_catalog() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.authentic_shop_catalog() TO anon,authenticated;

CREATE OR REPLACE FUNCTION public.authentic_shop_checkout(p_lines jsonb,p_client_name text,p_client_phone text,p_client_note text,p_token uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE uid uuid:=auth.uid(); existing jsonb; item jsonb; prod public.authentic_products%ROWTYPE; qty integer; sale public.authentic_sales%ROWTYPE; total numeric:=0; count_new integer; line_note text; c text; z text;
 client_name text:=trim(coalesce(p_client_name,'')); client_phone text:=trim(coalesce(p_client_phone,'')); client_note text:=trim(coalesce(p_client_note,''));
BEGIN
 IF uid IS NULL THEN RAISE EXCEPTION 'Connectez-vous avant de commander' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=uid AND u.email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'E-mail non confirmé' USING ERRCODE='42501'; END IF;
 IF p_token IS NULL OR length(client_name) NOT BETWEEN 2 AND 180 OR length(client_phone) NOT BETWEEN 8 AND 30 OR length(client_note)>1200 THEN RAISE EXCEPTION 'Coordonnées invalides' USING ERRCODE='22023'; END IF;
 IF p_lines IS NULL OR jsonb_typeof(p_lines)<>'array' OR jsonb_array_length(p_lines) NOT BETWEEN 1 AND 8 THEN RAISE EXCEPTION 'Panier invalide' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(uid::text,0));
 SELECT k.result INTO existing FROM public.authentic_shop_checkouts k WHERE k.user_id=uid AND k.token=p_token;
 IF existing IS NOT NULL THEN RETURN existing; END IF;
 SELECT count(*) INTO count_new FROM public.authentic_shop_checkouts k WHERE k.user_id=uid AND k.created_at>now()-interval '1 hour';
 IF count_new>=5 THEN RAISE EXCEPTION 'Trop de commandes, réessayez plus tard' USING ERRCODE='22023'; END IF;
 INSERT INTO public.authentic_sales(client_name,client_phone,user_id,source,note,created_by) VALUES(client_name,client_phone,uid,'authentic_shop',client_note,uid) RETURNING * INTO sale;
 FOR item IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
  IF jsonb_typeof(item)<>'object' OR coalesce(item->>'quantity','') !~ '^[0-9]{1,5}$' OR coalesce(item->>'product_id','') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN RAISE EXCEPTION 'Article non valide' USING ERRCODE='22023'; END IF;
  qty:=(item->>'quantity')::integer;
  IF qty<1 OR qty>5000 THEN RAISE EXCEPTION 'Quantité hors limites' USING ERRCODE='22023'; END IF;
  line_note:=trim(coalesce(item->>'note','')); c:=coalesce(item->>'color',''); z:=coalesce(item->>'size','');
  IF length(line_note)>800 THEN RAISE EXCEPTION 'Instructions trop longues' USING ERRCODE='22023'; END IF;
  SELECT * INTO prod FROM public.authentic_products WHERE id=(item->>'product_id')::uuid AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Produit indisponible' USING ERRCODE='22023'; END IF;
  IF (c<>'' AND NOT c=ANY(prod.colors)) OR (z<>'' AND NOT z=ANY(prod.sizes)) THEN RAISE EXCEPTION 'Option indisponible, actualisez votre panier' USING ERRCODE='22023'; END IF;
  -- Le prix du navigateur sert uniquement à refuser une commande dont le prix vu n'est plus le bon.
  IF item ? 'unit_price' AND ((item->>'unit_price') IS NULL OR (item->>'unit_price') !~ '^[0-9]{1,10}([.][0-9]{1,2})?$' OR (item->>'unit_price')::numeric<>prod.sale_price) THEN RAISE EXCEPTION 'Le prix a changé, actualisez votre panier' USING ERRCODE='22023'; END IF;
  INSERT INTO public.authentic_orders(sale_id,client_name,client_phone,product_id,quantity,color,size,meters,price_per_meter,mounting_total,pressing_total,boxes_total,sale_total,notes,state,source,created_by)
  VALUES(sale.id,client_name,client_phone,prod.id,qty,c,z,round(qty*prod.meters_per_unit,4),0,round(qty*prod.mounting_price,2),round(qty*prod.pressing_price,2),round(qty*prod.box_cost,2),round(qty*prod.sale_price,2),line_note,'draft','authentic_shop',uid);
  total:=total+round(qty*prod.sale_price,2);
 END LOOP;
 existing:=jsonb_build_object('orders',jsonb_build_array(jsonb_build_object('id',sale.id,'code',public.authentic_sale_code(sale.num))),'total',total,'status','received');
 INSERT INTO public.authentic_shop_checkouts(user_id,token,result) VALUES(uid,p_token,existing);
 RETURN existing;
END $f$;
REVOKE ALL ON FUNCTION public.authentic_shop_checkout(jsonb,text,text,text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.authentic_shop_checkout(jsonb,text,text,text,uuid) TO authenticated;

DROP FUNCTION IF EXISTS public.authentic_shop_my_orders();
CREATE FUNCTION public.authentic_shop_my_orders()
RETURNS TABLE(id uuid,code text,product_id uuid,product_title text,product_sku text,unit text,photo_path text,quantity integer,total numeric,notes text,stage text,created_at timestamptz,
 sale_id uuid,color text,size text,sale_total numeric,paid numeric,promised_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $f$
 SELECT l.id,public.authentic_sale_code(s.num),l.product_id,p.title,p.sku,p.unit,p.photo_path,l.quantity,l.sale_total,l.notes,
  CASE public.authentic_live_stage(s.stage,o.status::text) WHEN 'in_production' THEN 'workshop' ELSE public.authentic_live_stage(s.stage,o.status::text) END,
  s.created_at,s.id,l.color,l.size,sum(l.sale_total) OVER(PARTITION BY s.id),
  (SELECT coalesce(sum(y.amount),0) FROM public.authentic_payments y WHERE y.sale_id=s.id AND y.voided_at IS NULL),s.promised_at
 FROM public.authentic_sales s JOIN public.authentic_orders l ON l.sale_id=s.id JOIN public.authentic_products p ON p.id=l.product_id
 LEFT JOIN public.dtf_orders o ON o.id=s.dtf_order_id
 WHERE auth.uid() IS NOT NULL AND s.user_id=auth.uid() AND s.source='authentic_shop'
 ORDER BY s.created_at DESC,l.created_at LIMIT 200 $f$;
REVOKE ALL ON FUNCTION public.authentic_shop_my_orders() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.authentic_shop_my_orders() TO authenticated;
