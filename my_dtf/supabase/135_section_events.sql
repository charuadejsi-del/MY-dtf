-- Scoped, transaction-committed invalidation only; no money, client identity, or order payload.
-- The event table is append-only for writers and read-only for authorized applications.
CREATE TABLE IF NOT EXISTS public.dtf_section_events (
  section text NOT NULL CHECK (section IN ('bins','counter','ready','treasury','cashbox','stock','catalog','quotes_staff')),
  transaction_id bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(section,transaction_id)
);
CREATE INDEX IF NOT EXISTS dtf_section_events_created_at ON public.dtf_section_events(created_at);
ALTER TABLE public.dtf_section_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dtf_section_events FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.dtf_section_events TO authenticated;
DROP POLICY IF EXISTS dtf_section_events_read ON public.dtf_section_events;
CREATE POLICY dtf_section_events_read ON public.dtf_section_events FOR SELECT TO authenticated USING (
  CASE section
    WHEN 'catalog' THEN (SELECT public.dtf_my_role()) IS NOT NULL
    WHEN 'cashbox' THEN (SELECT public.dtf_my_role())::text='admin'
    WHEN 'ready' THEN (SELECT public.dtf_my_role())::text IN ('admin','manager','counter','printer','presser')
    WHEN 'quotes_staff' THEN (SELECT public.dtf_my_role())::text IN ('admin','manager')
    ELSE (SELECT public.dtf_my_role())::text IN ('admin','manager','counter')
  END
);
CREATE SCHEMA IF NOT EXISTS nexus_section_private;
REVOKE ALL ON SCHEMA nexus_section_private FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION nexus_section_private.emit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s text;
BEGIN
  IF TG_LEVEL='STATEMENT' THEN
    IF TG_OP='DELETE' THEN
      IF NOT EXISTS(SELECT 1 FROM old_rows) THEN RETURN NULL; END IF;
    ELSE
      IF NOT EXISTS(SELECT 1 FROM new_rows) THEN RETURN NULL; END IF;
    END IF;
  END IF;
  FOREACH s IN ARRAY TG_ARGV LOOP
    INSERT INTO public.dtf_section_events(section,transaction_id)
      VALUES(s,pg_catalog.txid_current()) ON CONFLICT DO NOTHING;
  END LOOP;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION nexus_section_private.emit() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS nexus_section_insert ON public.dtf_bins;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON public.dtf_bins REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('bins');
DROP TRIGGER IF EXISTS nexus_section_update ON public.dtf_bins;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON public.dtf_bins REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('bins');
DROP TRIGGER IF EXISTS nexus_section_delete ON public.dtf_bins;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON public.dtf_bins REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('bins');
DROP TRIGGER IF EXISTS nexus_section_insert ON public.dtf_bin_assignments;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON public.dtf_bin_assignments REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('bins','counter','ready');
DROP TRIGGER IF EXISTS nexus_section_update ON public.dtf_bin_assignments;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON public.dtf_bin_assignments REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('bins','counter','ready');
DROP TRIGGER IF EXISTS nexus_section_delete ON public.dtf_bin_assignments;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON public.dtf_bin_assignments REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('bins','counter','ready');
DROP TRIGGER IF EXISTS nexus_section_insert ON public.dtf_bin_settings;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON public.dtf_bin_settings REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('bins');
DROP TRIGGER IF EXISTS nexus_section_update ON public.dtf_bin_settings;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON public.dtf_bin_settings REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('bins');
DROP TRIGGER IF EXISTS nexus_section_delete ON public.dtf_bin_settings;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON public.dtf_bin_settings REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('bins');
DROP TRIGGER IF EXISTS nexus_section_insert ON public.dtf_order_items;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON public.dtf_order_items REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('counter','ready');
DROP TRIGGER IF EXISTS nexus_section_update ON public.dtf_order_items;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON public.dtf_order_items REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('counter','ready');
DROP TRIGGER IF EXISTS nexus_section_delete ON public.dtf_order_items;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON public.dtf_order_items REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('counter','ready');
DROP TRIGGER IF EXISTS nexus_section_insert ON public.dtf_payments;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON public.dtf_payments REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('counter','treasury','cashbox');
DROP TRIGGER IF EXISTS nexus_section_update ON public.dtf_payments;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON public.dtf_payments REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('counter','treasury','cashbox');
DROP TRIGGER IF EXISTS nexus_section_delete ON public.dtf_payments;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON public.dtf_payments REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('counter','treasury','cashbox');
DROP TRIGGER IF EXISTS nexus_section_insert ON public.dtf_products;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON public.dtf_products REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock','catalog');
DROP TRIGGER IF EXISTS nexus_section_update ON public.dtf_products;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON public.dtf_products REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock','catalog');
DROP TRIGGER IF EXISTS nexus_section_delete ON public.dtf_products;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON public.dtf_products REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock','catalog');
DROP TRIGGER IF EXISTS nexus_section_insert ON public.dtf_product_variants;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON public.dtf_product_variants REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock','catalog');
DROP TRIGGER IF EXISTS nexus_section_update ON public.dtf_product_variants;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON public.dtf_product_variants REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock','catalog');
DROP TRIGGER IF EXISTS nexus_section_delete ON public.dtf_product_variants;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON public.dtf_product_variants REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock','catalog');
DROP TRIGGER IF EXISTS nexus_section_insert ON public.dtf_stock_moves;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON public.dtf_stock_moves REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock');
DROP TRIGGER IF EXISTS nexus_section_update ON public.dtf_stock_moves;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON public.dtf_stock_moves REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock');
DROP TRIGGER IF EXISTS nexus_section_delete ON public.dtf_stock_moves;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON public.dtf_stock_moves REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock');
DROP TRIGGER IF EXISTS nexus_section_insert ON public.dtf_supplier_payments;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON public.dtf_supplier_payments REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('treasury','cashbox','stock');
DROP TRIGGER IF EXISTS nexus_section_update ON public.dtf_supplier_payments;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON public.dtf_supplier_payments REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('treasury','cashbox','stock');
DROP TRIGGER IF EXISTS nexus_section_delete ON public.dtf_supplier_payments;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON public.dtf_supplier_payments REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('treasury','cashbox','stock');
DROP TRIGGER IF EXISTS nexus_section_insert ON public.dtf_supplier_purchases;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON public.dtf_supplier_purchases REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock','treasury');
DROP TRIGGER IF EXISTS nexus_section_update ON public.dtf_supplier_purchases;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON public.dtf_supplier_purchases REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock','treasury');
DROP TRIGGER IF EXISTS nexus_section_delete ON public.dtf_supplier_purchases;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON public.dtf_supplier_purchases REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock','treasury');
DROP TRIGGER IF EXISTS nexus_section_insert ON public.dtf_suppliers;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON public.dtf_suppliers REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock');
DROP TRIGGER IF EXISTS nexus_section_update ON public.dtf_suppliers;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON public.dtf_suppliers REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock');
DROP TRIGGER IF EXISTS nexus_section_delete ON public.dtf_suppliers;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON public.dtf_suppliers REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock');
DROP TRIGGER IF EXISTS nexus_section_insert ON public.dtf_courier_settlements;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON public.dtf_courier_settlements REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('treasury','cashbox');
DROP TRIGGER IF EXISTS nexus_section_update ON public.dtf_courier_settlements;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON public.dtf_courier_settlements REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('treasury','cashbox');
DROP TRIGGER IF EXISTS nexus_section_delete ON public.dtf_courier_settlements;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON public.dtf_courier_settlements REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('treasury','cashbox');
DROP TRIGGER IF EXISTS nexus_section_insert ON nexus_treasury_private.accounts;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON nexus_treasury_private.accounts REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('treasury');
DROP TRIGGER IF EXISTS nexus_section_update ON nexus_treasury_private.accounts;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON nexus_treasury_private.accounts REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('treasury');
DROP TRIGGER IF EXISTS nexus_section_delete ON nexus_treasury_private.accounts;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON nexus_treasury_private.accounts REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('treasury');
DROP TRIGGER IF EXISTS nexus_section_insert ON nexus_treasury_private.config;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON nexus_treasury_private.config REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('treasury');
DROP TRIGGER IF EXISTS nexus_section_update ON nexus_treasury_private.config;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON nexus_treasury_private.config REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('treasury');
DROP TRIGGER IF EXISTS nexus_section_delete ON nexus_treasury_private.config;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON nexus_treasury_private.config REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('treasury');
DROP TRIGGER IF EXISTS nexus_section_insert ON nexus_treasury_private.journal;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON nexus_treasury_private.journal REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('treasury');
DROP TRIGGER IF EXISTS nexus_section_update ON nexus_treasury_private.journal;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON nexus_treasury_private.journal REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('treasury');
DROP TRIGGER IF EXISTS nexus_section_delete ON nexus_treasury_private.journal;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON nexus_treasury_private.journal REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('treasury');
DROP TRIGGER IF EXISTS nexus_section_insert ON nexus_treasury_private.pending;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON nexus_treasury_private.pending REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('treasury');
DROP TRIGGER IF EXISTS nexus_section_update ON nexus_treasury_private.pending;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON nexus_treasury_private.pending REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('treasury');
DROP TRIGGER IF EXISTS nexus_section_delete ON nexus_treasury_private.pending;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON nexus_treasury_private.pending REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('treasury');
DROP TRIGGER IF EXISTS nexus_section_insert ON nexus_treasury_private.sessions;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON nexus_treasury_private.sessions REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('treasury');
DROP TRIGGER IF EXISTS nexus_section_update ON nexus_treasury_private.sessions;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON nexus_treasury_private.sessions REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('treasury');
DROP TRIGGER IF EXISTS nexus_section_delete ON nexus_treasury_private.sessions;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON nexus_treasury_private.sessions REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('treasury');
DROP TRIGGER IF EXISTS nexus_section_insert ON nexus_cash_private.classified;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON nexus_cash_private.classified REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('cashbox');
DROP TRIGGER IF EXISTS nexus_section_update ON nexus_cash_private.classified;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON nexus_cash_private.classified REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('cashbox');
DROP TRIGGER IF EXISTS nexus_section_delete ON nexus_cash_private.classified;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON nexus_cash_private.classified REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('cashbox');
DROP TRIGGER IF EXISTS nexus_section_insert ON nexus_cash_private.manual;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON nexus_cash_private.manual REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('cashbox');
DROP TRIGGER IF EXISTS nexus_section_update ON nexus_cash_private.manual;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON nexus_cash_private.manual REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('cashbox');
DROP TRIGGER IF EXISTS nexus_section_delete ON nexus_cash_private.manual;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON nexus_cash_private.manual REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('cashbox');
DROP TRIGGER IF EXISTS nexus_section_insert ON nexus_cash_private.opening;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON nexus_cash_private.opening REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('cashbox');
DROP TRIGGER IF EXISTS nexus_section_update ON nexus_cash_private.opening;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON nexus_cash_private.opening REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('cashbox');
DROP TRIGGER IF EXISTS nexus_section_delete ON nexus_cash_private.opening;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON nexus_cash_private.opening REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('cashbox');
DROP TRIGGER IF EXISTS nexus_section_insert ON nexus_payroll_private.advances;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON nexus_payroll_private.advances REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('cashbox','treasury');
DROP TRIGGER IF EXISTS nexus_section_update ON nexus_payroll_private.advances;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON nexus_payroll_private.advances REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('cashbox','treasury');
DROP TRIGGER IF EXISTS nexus_section_delete ON nexus_payroll_private.advances;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON nexus_payroll_private.advances REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('cashbox','treasury');
DROP TRIGGER IF EXISTS nexus_section_insert ON nexus_payroll_private.slips;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON nexus_payroll_private.slips REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('cashbox','treasury');
DROP TRIGGER IF EXISTS nexus_section_update ON nexus_payroll_private.slips;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON nexus_payroll_private.slips REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('cashbox','treasury');
DROP TRIGGER IF EXISTS nexus_section_delete ON nexus_payroll_private.slips;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON nexus_payroll_private.slips REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('cashbox','treasury');
DROP TRIGGER IF EXISTS nexus_section_insert ON nexus_materials_private.reserve;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON nexus_materials_private.reserve REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock');
DROP TRIGGER IF EXISTS nexus_section_update ON nexus_materials_private.reserve;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON nexus_materials_private.reserve REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock');
DROP TRIGGER IF EXISTS nexus_section_delete ON nexus_materials_private.reserve;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON nexus_materials_private.reserve REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock');
DROP TRIGGER IF EXISTS nexus_section_insert ON nexus_materials_private.reserve_issues;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON nexus_materials_private.reserve_issues REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock');
DROP TRIGGER IF EXISTS nexus_section_update ON nexus_materials_private.reserve_issues;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON nexus_materials_private.reserve_issues REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock');
DROP TRIGGER IF EXISTS nexus_section_delete ON nexus_materials_private.reserve_issues;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON nexus_materials_private.reserve_issues REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock');
DROP TRIGGER IF EXISTS nexus_section_insert ON nexus_materials_private.invoices;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON nexus_materials_private.invoices REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock');
DROP TRIGGER IF EXISTS nexus_section_update ON nexus_materials_private.invoices;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON nexus_materials_private.invoices REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock');
DROP TRIGGER IF EXISTS nexus_section_delete ON nexus_materials_private.invoices;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON nexus_materials_private.invoices REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock');
DROP TRIGGER IF EXISTS nexus_section_insert ON nexus_materials_private.invoice_lines;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON nexus_materials_private.invoice_lines REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock');
DROP TRIGGER IF EXISTS nexus_section_update ON nexus_materials_private.invoice_lines;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON nexus_materials_private.invoice_lines REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock');
DROP TRIGGER IF EXISTS nexus_section_delete ON nexus_materials_private.invoice_lines;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON nexus_materials_private.invoice_lines REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock');
DROP TRIGGER IF EXISTS nexus_section_insert ON nexus_materials_private.roll_purchases;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON nexus_materials_private.roll_purchases REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock');
DROP TRIGGER IF EXISTS nexus_section_update ON nexus_materials_private.roll_purchases;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON nexus_materials_private.roll_purchases REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock');
DROP TRIGGER IF EXISTS nexus_section_delete ON nexus_materials_private.roll_purchases;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON nexus_materials_private.roll_purchases REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('stock');
DROP TRIGGER IF EXISTS nexus_section_insert ON public.dtf_client_quotes;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON public.dtf_client_quotes REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('quotes_staff');
DROP TRIGGER IF EXISTS nexus_section_update ON public.dtf_client_quotes;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON public.dtf_client_quotes REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('quotes_staff');
DROP TRIGGER IF EXISTS nexus_section_delete ON public.dtf_client_quotes;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON public.dtf_client_quotes REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('quotes_staff');
DROP TRIGGER IF EXISTS nexus_section_insert ON public.dtf_services;
CREATE TRIGGER nexus_section_insert AFTER INSERT ON public.dtf_services REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('catalog');
DROP TRIGGER IF EXISTS nexus_section_update ON public.dtf_services;
CREATE TRIGGER nexus_section_update AFTER UPDATE ON public.dtf_services REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('catalog');
DROP TRIGGER IF EXISTS nexus_section_delete ON public.dtf_services;
CREATE TRIGGER nexus_section_delete AFTER DELETE ON public.dtf_services REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit('catalog');
DROP TRIGGER IF EXISTS nexus_section_profile_details ON public.dtf_profiles;
CREATE TRIGGER nexus_section_profile_details AFTER UPDATE OF full_name,phone,credit_allowed ON public.dtf_profiles
FOR EACH ROW WHEN ((OLD.full_name,OLD.phone,OLD.credit_allowed) IS DISTINCT FROM (NEW.full_name,NEW.phone,NEW.credit_allowed))
EXECUTE FUNCTION nexus_section_private.emit('bins','counter');
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='dtf_section_events') THEN
   ALTER PUBLICATION supabase_realtime ADD TABLE public.dtf_section_events;
 END IF;
END $$;
-- Only delete expired invalidation metadata, never operational data.
SELECT cron.schedule('dtf-section-events-cleanup','17 3 * * *',$job$DELETE FROM public.dtf_section_events WHERE created_at<now()-interval '2 days'$job$);
