-- Client-owned, transaction-committed change journal. No order, message, amount,
-- file path or profile payload is copied. Separate from v136 for old APK compatibility.
CREATE TABLE IF NOT EXISTS public.dtf_client_sync_events (
 owner_id uuid NOT NULL,
 section text NOT NULL CHECK(section IN ('orders','messages','notifications','profile','config','colors','details')),
 transaction_id bigint NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(owner_id,section,transaction_id)
);
CREATE INDEX IF NOT EXISTS dtf_client_sync_events_created_at ON public.dtf_client_sync_events(created_at);
ALTER TABLE public.dtf_client_sync_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dtf_client_sync_events FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.dtf_client_sync_events TO authenticated;
DROP POLICY IF EXISTS dtf_client_sync_events_own ON public.dtf_client_sync_events;
CREATE POLICY dtf_client_sync_events_own ON public.dtf_client_sync_events FOR SELECT TO authenticated
 USING ((SELECT public.dtf_my_role())='client' AND (owner_id=(SELECT auth.uid()) OR owner_id='00000000-0000-0000-0000-000000000000'::uuid));
CREATE OR REPLACE FUNCTION nexus_section_private.emit_client_sync() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE rel text; owner_col text:=TG_ARGV[1]; stmt text; scopes text[]:=ARRAY[TG_ARGV[0]];
BEGIN
 IF TG_LEVEL<>'STATEMENT' OR owner_col NOT IN ('global','client_id','user_id','id','order_id') THEN
  RAISE EXCEPTION 'Invalid sync trigger configuration';
 END IF;
 FOR rel IN SELECT unnest(CASE TG_OP WHEN 'INSERT' THEN ARRAY['new_rows'] WHEN 'DELETE' THEN ARRAY['old_rows'] ELSE ARRAY['old_rows','new_rows'] END) LOOP
  IF owner_col='global' THEN
   stmt:=format('SELECT DISTINCT %L::uuid FROM %I','00000000-0000-0000-0000-000000000000',rel);
  ELSIF owner_col='order_id' THEN
   stmt:=format('SELECT DISTINCT o.client_id FROM %I r JOIN public.dtf_orders o ON o.id=r.order_id WHERE o.client_id IS NOT NULL',rel);
  ELSIF owner_col='user_id' OR owner_col='id' THEN
   stmt:=format('SELECT DISTINCT r.%I FROM %I r JOIN public.dtf_profiles p ON p.id=r.%I WHERE p.role::text=''client''',owner_col,rel,owner_col);
  ELSE
   stmt:=format('SELECT DISTINCT r.%I FROM %I r WHERE r.%I IS NOT NULL',owner_col,rel,owner_col);
  END IF;
  EXECUTE 'INSERT INTO public.dtf_client_sync_events(owner_id,section,transaction_id) SELECT x.owner_id,$1,pg_catalog.txid_current() FROM ('||stmt||') AS x(owner_id) ON CONFLICT DO NOTHING' USING TG_ARGV[0];
 END LOOP;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION nexus_section_private.emit_client_sync() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS nexus_client_sync_insert ON public.dtf_orders;
CREATE TRIGGER nexus_client_sync_insert AFTER INSERT ON public.dtf_orders REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('orders','client_id');
DROP TRIGGER IF EXISTS nexus_client_sync_update ON public.dtf_orders;
CREATE TRIGGER nexus_client_sync_update AFTER UPDATE ON public.dtf_orders REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('orders','client_id');
DROP TRIGGER IF EXISTS nexus_client_sync_delete ON public.dtf_orders;
CREATE TRIGGER nexus_client_sync_delete AFTER DELETE ON public.dtf_orders REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('orders','client_id');
DROP TRIGGER IF EXISTS nexus_client_sync_insert ON public.dtf_messages;
CREATE TRIGGER nexus_client_sync_insert AFTER INSERT ON public.dtf_messages REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('messages','client_id');
DROP TRIGGER IF EXISTS nexus_client_sync_update ON public.dtf_messages;
CREATE TRIGGER nexus_client_sync_update AFTER UPDATE ON public.dtf_messages REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('messages','client_id');
DROP TRIGGER IF EXISTS nexus_client_sync_delete ON public.dtf_messages;
CREATE TRIGGER nexus_client_sync_delete AFTER DELETE ON public.dtf_messages REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('messages','client_id');
DROP TRIGGER IF EXISTS nexus_client_sync_insert ON public.dtf_notifications;
CREATE TRIGGER nexus_client_sync_insert AFTER INSERT ON public.dtf_notifications REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('notifications','user_id');
DROP TRIGGER IF EXISTS nexus_client_sync_update ON public.dtf_notifications;
CREATE TRIGGER nexus_client_sync_update AFTER UPDATE ON public.dtf_notifications REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('notifications','user_id');
DROP TRIGGER IF EXISTS nexus_client_sync_delete ON public.dtf_notifications;
CREATE TRIGGER nexus_client_sync_delete AFTER DELETE ON public.dtf_notifications REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('notifications','user_id');
DROP TRIGGER IF EXISTS nexus_client_sync_insert ON public.dtf_profiles;
CREATE TRIGGER nexus_client_sync_insert AFTER INSERT ON public.dtf_profiles REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('profile','id');
DROP TRIGGER IF EXISTS nexus_client_sync_update ON public.dtf_profiles;
CREATE TRIGGER nexus_client_sync_update AFTER UPDATE ON public.dtf_profiles REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('profile','id');
DROP TRIGGER IF EXISTS nexus_client_sync_delete ON public.dtf_profiles;
CREATE TRIGGER nexus_client_sync_delete AFTER DELETE ON public.dtf_profiles REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('profile','id');
DROP TRIGGER IF EXISTS nexus_client_sync_insert ON public.dtf_settings;
CREATE TRIGGER nexus_client_sync_insert AFTER INSERT ON public.dtf_settings REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('config','global');
DROP TRIGGER IF EXISTS nexus_client_sync_update ON public.dtf_settings;
CREATE TRIGGER nexus_client_sync_update AFTER UPDATE ON public.dtf_settings REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('config','global');
DROP TRIGGER IF EXISTS nexus_client_sync_delete ON public.dtf_settings;
CREATE TRIGGER nexus_client_sync_delete AFTER DELETE ON public.dtf_settings REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('config','global');
DROP TRIGGER IF EXISTS nexus_client_sync_insert ON public.dtf_services;
CREATE TRIGGER nexus_client_sync_insert AFTER INSERT ON public.dtf_services REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('config','global');
DROP TRIGGER IF EXISTS nexus_client_sync_update ON public.dtf_services;
CREATE TRIGGER nexus_client_sync_update AFTER UPDATE ON public.dtf_services REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('config','global');
DROP TRIGGER IF EXISTS nexus_client_sync_delete ON public.dtf_services;
CREATE TRIGGER nexus_client_sync_delete AFTER DELETE ON public.dtf_services REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('config','global');
DROP TRIGGER IF EXISTS nexus_client_sync_insert ON public.dtf_option_colors;
CREATE TRIGGER nexus_client_sync_insert AFTER INSERT ON public.dtf_option_colors REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('colors','global');
DROP TRIGGER IF EXISTS nexus_client_sync_update ON public.dtf_option_colors;
CREATE TRIGGER nexus_client_sync_update AFTER UPDATE ON public.dtf_option_colors REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('colors','global');
DROP TRIGGER IF EXISTS nexus_client_sync_delete ON public.dtf_option_colors;
CREATE TRIGGER nexus_client_sync_delete AFTER DELETE ON public.dtf_option_colors REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('colors','global');
DROP TRIGGER IF EXISTS nexus_client_sync_insert ON public.dtf_order_events;
CREATE TRIGGER nexus_client_sync_insert AFTER INSERT ON public.dtf_order_events REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('details','order_id');
DROP TRIGGER IF EXISTS nexus_client_sync_update ON public.dtf_order_events;
CREATE TRIGGER nexus_client_sync_update AFTER UPDATE ON public.dtf_order_events REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('details','order_id');
DROP TRIGGER IF EXISTS nexus_client_sync_delete ON public.dtf_order_events;
CREATE TRIGGER nexus_client_sync_delete AFTER DELETE ON public.dtf_order_events REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('details','order_id');
DROP TRIGGER IF EXISTS nexus_client_sync_insert ON public.dtf_order_images;
CREATE TRIGGER nexus_client_sync_insert AFTER INSERT ON public.dtf_order_images REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('details','order_id');
DROP TRIGGER IF EXISTS nexus_client_sync_update ON public.dtf_order_images;
CREATE TRIGGER nexus_client_sync_update AFTER UPDATE ON public.dtf_order_images REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('details','order_id');
DROP TRIGGER IF EXISTS nexus_client_sync_delete ON public.dtf_order_images;
CREATE TRIGGER nexus_client_sync_delete AFTER DELETE ON public.dtf_order_images REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('details','order_id');
DROP TRIGGER IF EXISTS nexus_client_sync_insert ON public.dtf_order_items;
CREATE TRIGGER nexus_client_sync_insert AFTER INSERT ON public.dtf_order_items REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('details','order_id');
DROP TRIGGER IF EXISTS nexus_client_sync_update ON public.dtf_order_items;
CREATE TRIGGER nexus_client_sync_update AFTER UPDATE ON public.dtf_order_items REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('details','order_id');
DROP TRIGGER IF EXISTS nexus_client_sync_delete ON public.dtf_order_items;
CREATE TRIGGER nexus_client_sync_delete AFTER DELETE ON public.dtf_order_items REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('details','order_id');
DROP TRIGGER IF EXISTS nexus_client_sync_insert ON public.dtf_payments;
CREATE TRIGGER nexus_client_sync_insert AFTER INSERT ON public.dtf_payments REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('details','order_id');
DROP TRIGGER IF EXISTS nexus_client_sync_update ON public.dtf_payments;
CREATE TRIGGER nexus_client_sync_update AFTER UPDATE ON public.dtf_payments REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('details','order_id');
DROP TRIGGER IF EXISTS nexus_client_sync_delete ON public.dtf_payments;
CREATE TRIGGER nexus_client_sync_delete AFTER DELETE ON public.dtf_payments REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('details','order_id');
DROP TRIGGER IF EXISTS nexus_client_sync_insert ON public.dtf_ratings;
CREATE TRIGGER nexus_client_sync_insert AFTER INSERT ON public.dtf_ratings REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('details','order_id');
DROP TRIGGER IF EXISTS nexus_client_sync_update ON public.dtf_ratings;
CREATE TRIGGER nexus_client_sync_update AFTER UPDATE ON public.dtf_ratings REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('details','order_id');
DROP TRIGGER IF EXISTS nexus_client_sync_delete ON public.dtf_ratings;
CREATE TRIGGER nexus_client_sync_delete AFTER DELETE ON public.dtf_ratings REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('details','order_id');
DROP TRIGGER IF EXISTS nexus_client_sync_insert ON nexus_group_private.groups;
CREATE TRIGGER nexus_client_sync_insert AFTER INSERT ON nexus_group_private.groups REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('details','client_id');
DROP TRIGGER IF EXISTS nexus_client_sync_update ON nexus_group_private.groups;
CREATE TRIGGER nexus_client_sync_update AFTER UPDATE ON nexus_group_private.groups REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('details','client_id');
DROP TRIGGER IF EXISTS nexus_client_sync_delete ON nexus_group_private.groups;
CREATE TRIGGER nexus_client_sync_delete AFTER DELETE ON nexus_group_private.groups REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('details','client_id');
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='dtf_client_sync_events') THEN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.dtf_client_sync_events;
 END IF;
END $$;
SELECT cron.schedule('dtf-client-sync-cleanup','29 3 * * *',$job$DELETE FROM public.dtf_client_sync_events WHERE created_at<now()-interval '2 days'$job$);
-- MVCC snapshot, not MAX(transaction_id): a lower transaction id may commit later.
-- An invalid/expired cursor requests a conservative reset, never a guessed delta.
CREATE OR REPLACE FUNCTION public.dtf_client_sync_checkpoint(p_cursor jsonb DEFAULT NULL) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE u uuid:=auth.uid(); s pg_catalog.txid_snapshot:=pg_catalog.txid_current_snapshot();
 previous pg_catalog.txid_snapshot; previous_at timestamptz; now_at timestamptz:=statement_timestamp();
 reset_needed boolean:=true; changed text[]:=ARRAY[]::text[];
BEGIN
 IF u IS NULL OR public.dtf_my_role() IS DISTINCT FROM 'client' THEN
  RAISE EXCEPTION 'Compte client requis' USING ERRCODE='42501';
 END IF;
 IF p_cursor IS NOT NULL AND jsonb_typeof(p_cursor)='object' AND length(p_cursor->>'snapshot')<=16000 THEN
  BEGIN
   previous:=(p_cursor->>'snapshot')::pg_catalog.txid_snapshot;
   previous_at:=(p_cursor->>'at')::timestamptz;
   reset_needed:=NOT coalesce(previous_at BETWEEN now_at-interval '12 hours' AND now_at AND pg_catalog.txid_snapshot_xmax(previous)<=pg_catalog.txid_snapshot_xmax(s),false);
  EXCEPTION WHEN data_exception THEN reset_needed:=true;
  END;
 END IF;
 IF NOT reset_needed THEN
  SELECT coalesce(array_agg(DISTINCT e.section),ARRAY[]::text[]) INTO changed FROM (
    SELECT j.section,j.transaction_id FROM public.dtf_client_sync_events j
     WHERE j.owner_id IN (u,'00000000-0000-0000-0000-000000000000'::uuid) AND j.transaction_id>=pg_catalog.txid_snapshot_xmin(previous)
    UNION ALL
    SELECT j.section,j.transaction_id FROM public.dtf_client_refresh_events j
     WHERE j.user_id=u AND j.transaction_id>=pg_catalog.txid_snapshot_xmin(previous)
    UNION ALL
    SELECT j.section,j.transaction_id FROM public.dtf_section_events j
     WHERE j.section='catalog' AND j.transaction_id>=pg_catalog.txid_snapshot_xmin(previous)
  ) e WHERE NOT pg_catalog.txid_visible_in_snapshot(e.transaction_id,previous);
 END IF;
 RETURN jsonb_build_object('cursor',jsonb_build_object('snapshot',s::text,'at',now_at),'reset',reset_needed,'sections',to_jsonb(changed));
END $$;
REVOKE ALL ON FUNCTION public.dtf_client_sync_checkpoint(jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.dtf_client_sync_checkpoint(jsonb) TO authenticated;
