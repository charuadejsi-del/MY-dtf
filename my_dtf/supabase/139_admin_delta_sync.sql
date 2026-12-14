-- Admin-only change markers. Existing clients and staff roles retain their existing grants.
ALTER TABLE public.dtf_section_events DROP CONSTRAINT dtf_section_events_section_check;
ALTER TABLE public.dtf_section_events ADD CONSTRAINT dtf_section_events_section_check CHECK(section IN ('bins','counter','ready','treasury','cashbox','stock','catalog','quotes_staff','attendance','confirmations','cut','trusted'));
DROP POLICY dtf_section_events_read ON public.dtf_section_events;
CREATE POLICY dtf_section_events_read ON public.dtf_section_events FOR SELECT TO authenticated USING (
 CASE section
  WHEN 'catalog' THEN (SELECT public.dtf_my_role()) IS NOT NULL
  WHEN 'cashbox' THEN (SELECT public.dtf_my_role())::text='admin'
  WHEN 'cut' THEN (SELECT public.dtf_my_role())::text='admin'
  WHEN 'trusted' THEN (SELECT public.dtf_my_role())::text='admin'
  WHEN 'ready' THEN (SELECT public.dtf_my_role())::text IN ('admin','manager','counter','printer','presser')
  WHEN 'quotes_staff' THEN (SELECT public.dtf_my_role())::text IN ('admin','manager')
  WHEN 'attendance' THEN (SELECT public.dtf_my_role())::text IN ('admin','manager')
  WHEN 'confirmations' THEN (SELECT public.dtf_my_role())::text IN ('admin','manager')
  ELSE (SELECT public.dtf_my_role())::text IN ('admin','manager','counter') END
);
CREATE TRIGGER nexus_admin_trust_insert AFTER INSERT ON public.dtf_profiles
 FOR EACH ROW WHEN (NEW.role::text='client' AND NEW.trusted) EXECUTE FUNCTION nexus_section_private.emit('trusted');
CREATE TRIGGER nexus_admin_trust_update AFTER UPDATE OF trusted,role ON public.dtf_profiles
 FOR EACH ROW WHEN ((OLD.role::text='client' AND OLD.trusted) IS DISTINCT FROM (NEW.role::text='client' AND NEW.trusted)) EXECUTE FUNCTION nexus_section_private.emit('trusted');
CREATE TRIGGER nexus_admin_trust_delete AFTER DELETE ON public.dtf_profiles
 FOR EACH ROW WHEN (OLD.role::text='client' AND OLD.trusted) EXECUTE FUNCTION nexus_section_private.emit('trusted');
CREATE TRIGGER nexus_admin_cut_insert AFTER INSERT ON public.dtf_orders
 FOR EACH ROW WHEN (NEW.opt_cut AND NEW.cut_done_at IS NULL AND NEW.status IN ('printing','printed')) EXECUTE FUNCTION nexus_section_private.emit('cut');
CREATE TRIGGER nexus_admin_cut_update AFTER UPDATE ON public.dtf_orders
 FOR EACH ROW WHEN ((OLD.opt_cut AND OLD.cut_done_at IS NULL AND OLD.status IN ('printing','printed') OR NEW.opt_cut AND NEW.cut_done_at IS NULL AND NEW.status IN ('printing','printed')) AND
  (OLD.status,OLD.opt_cut,OLD.cut_done_at,OLD.opt_label,OLD.billed_meters,OLD.service_id,OLD.client_id,OLD.print_finished_at,OLD.updated_at,OLD.delivery_mode) IS DISTINCT FROM
  (NEW.status,NEW.opt_cut,NEW.cut_done_at,NEW.opt_label,NEW.billed_meters,NEW.service_id,NEW.client_id,NEW.print_finished_at,NEW.updated_at,NEW.delivery_mode))
 EXECUTE FUNCTION nexus_section_private.emit('cut');
CREATE TRIGGER nexus_admin_cut_delete AFTER DELETE ON public.dtf_orders
 FOR EACH ROW WHEN (OLD.opt_cut AND OLD.cut_done_at IS NULL AND OLD.status IN ('printing','printed')) EXECUTE FUNCTION nexus_section_private.emit('cut');
-- File and client-name changes affect the display of an active cut order only.
CREATE OR REPLACE FUNCTION nexus_section_private.admin_cut_related() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE old_id uuid; new_id uuid;
BEGIN
 IF TG_TABLE_NAME='dtf_order_images' THEN
   IF TG_OP<>'INSERT' THEN old_id:=OLD.order_id;END IF;
   IF TG_OP<>'DELETE' THEN new_id:=NEW.order_id;END IF;
   IF NOT EXISTS(SELECT 1 FROM public.dtf_orders o WHERE o.id IN (old_id,new_id) AND o.opt_cut AND o.cut_done_at IS NULL AND o.status IN ('printing','printed')) THEN RETURN NULL;END IF;
 ELSE
   IF NOT EXISTS(SELECT 1 FROM public.dtf_orders o WHERE o.client_id=NEW.id AND o.opt_cut AND o.cut_done_at IS NULL AND o.status IN ('printing','printed')) THEN RETURN NULL;END IF;
 END IF;
 INSERT INTO public.dtf_section_events(section,transaction_id) VALUES('cut',pg_catalog.txid_current()) ON CONFLICT DO NOTHING;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION nexus_section_private.admin_cut_related() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER nexus_admin_cut_images AFTER INSERT OR UPDATE OR DELETE ON public.dtf_order_images FOR EACH ROW EXECUTE FUNCTION nexus_section_private.admin_cut_related();
CREATE TRIGGER nexus_admin_cut_name AFTER UPDATE OF full_name ON public.dtf_profiles FOR EACH ROW WHEN (OLD.full_name IS DISTINCT FROM NEW.full_name) EXECUTE FUNCTION nexus_section_private.admin_cut_related();

-- Admin Android recovery: inspect existing committed event journals, without new writes.
CREATE OR REPLACE FUNCTION public.dtf_admin_sync_checkpoint(p_cursor jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=auth.uid(); s pg_catalog.txid_snapshot:=pg_catalog.txid_current_snapshot();
 previous pg_catalog.txid_snapshot; previous_at timestamptz; now_at timestamptz:=statement_timestamp();
 reset_needed boolean:=true; changed text[]:=ARRAY[]::text[];
BEGIN
 IF u IS NULL OR public.dtf_my_role() IS DISTINCT FROM 'admin' THEN
  RAISE EXCEPTION 'Admin required' USING ERRCODE='42501';
 END IF;
 IF p_cursor IS NOT NULL AND jsonb_typeof(p_cursor)='object' AND length(p_cursor->>'snapshot')<=16000 AND p_cursor->>'owner'=u::text THEN
  BEGIN
   previous:=(p_cursor->>'snapshot')::pg_catalog.txid_snapshot;
   previous_at:=(p_cursor->>'at')::timestamptz;
   reset_needed:=NOT coalesce(previous_at BETWEEN now_at-interval '12 hours' AND now_at AND pg_catalog.txid_snapshot_xmax(previous)<=pg_catalog.txid_snapshot_xmax(s),false);
  EXCEPTION WHEN data_exception THEN reset_needed:=true;
  END;
 END IF;
 IF NOT reset_needed THEN
  SELECT coalesce(array_agg(DISTINCT e.section),ARRAY[]::text[]) INTO changed FROM (
   SELECT section,transaction_id FROM public.dtf_client_sync_events WHERE transaction_id>=pg_catalog.txid_snapshot_xmin(previous)
   UNION ALL
   SELECT section,transaction_id FROM public.dtf_section_events WHERE transaction_id>=pg_catalog.txid_snapshot_xmin(previous)
  ) e WHERE NOT pg_catalog.txid_visible_in_snapshot(e.transaction_id,previous);
 END IF;
 RETURN jsonb_build_object('cursor',jsonb_build_object('snapshot',s::text,'at',now_at,'owner',u),'reset',reset_needed,'sections',to_jsonb(changed));
END $$;
REVOKE ALL ON FUNCTION public.dtf_admin_sync_checkpoint(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.dtf_admin_sync_checkpoint(jsonb) TO authenticated;
