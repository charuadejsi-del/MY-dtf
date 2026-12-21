-- Apply the administrator's base discount to unfinished base-program cycles.
-- Preserve credited orders, other cycle terms and issued coupons.
SELECT pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('nexus-rewards-base-settings',0));
CREATE OR REPLACE FUNCTION nexus_rewards_private.sync_open_base_discount(p_version bigint)
RETURNS integer LANGUAGE plpgsql SET search_path='' AS $fn$
DECLARE current_rule nexus_rewards_private.settings; old_rule nexus_rewards_private.settings; replacement bigint; affected integer; total integer:=0;
BEGIN
 SELECT * INTO STRICT current_rule FROM nexus_rewards_private.settings WHERE version=p_version;
 FOR old_rule IN
  SELECT s.* FROM nexus_rewards_private.settings s
  WHERE s.discount_pct IS DISTINCT FROM current_rule.discount_pct
    AND EXISTS (SELECT 1 FROM nexus_rewards_private.cycles c WHERE c.settings_version=s.version AND c.completed_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM nexus_rewards_private.coupons q WHERE q.cycle_id=c.id))
    AND NOT EXISTS (SELECT 1 FROM nexus_rewards_private.campaigns a WHERE a.settings_version=s.version)
 LOOP
  IF (old_rule.target,old_rule.minimum_credit,old_rule.minimum_use,old_rule.discount_cap,old_rule.valid_days,old_rule.services)
     IS NOT DISTINCT FROM (current_rule.target,current_rule.minimum_credit,current_rule.minimum_use,current_rule.discount_cap,current_rule.valid_days,current_rule.services)
  THEN replacement:=p_version;
  ELSE
   INSERT INTO nexus_rewards_private.settings(target,discount_pct,minimum_credit,minimum_use,discount_cap,valid_days,services)
   VALUES(old_rule.target,current_rule.discount_pct,old_rule.minimum_credit,old_rule.minimum_use,old_rule.discount_cap,old_rule.valid_days,old_rule.services)
   RETURNING version INTO replacement;
  END IF;
  UPDATE nexus_rewards_private.cycles c SET settings_version=replacement
  WHERE c.settings_version=old_rule.version AND c.completed_at IS NULL
    AND NOT EXISTS(SELECT 1 FROM nexus_rewards_private.coupons q WHERE q.cycle_id=c.id);
  GET DIAGNOSTICS affected=ROW_COUNT;
  total:=total+affected;
 END LOOP;
 RETURN total;
END $fn$;
REVOKE ALL ON FUNCTION nexus_rewards_private.sync_open_base_discount(bigint) FROM PUBLIC,anon,authenticated;
DO $patch$
DECLARE d text; v text;
BEGIN
 SELECT pg_get_functiondef('nexus_rewards_private.reconcile(uuid)'::regprocedure) INTO d;
 IF position('nexus-rewards-base-settings' in d)=0 THEN
  v:=replace(d,'perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(''nexus-rewards:''||o.client_id::text,0));','perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended(''nexus-rewards-base-settings'',0));'||chr(10)||' perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(''nexus-rewards:''||o.client_id::text,0));');
  IF v=d THEN RAISE EXCEPTION 'Unexpected reconciliation definition'; END IF;
  EXECUTE v;
 END IF;
 SELECT pg_get_functiondef('public.dtf_rewards_admin_settings(integer,numeric,numeric,numeric,numeric,integer,text[],text)'::regprocedure) INTO d;
 IF position('sync_open_base_discount' in d)=0 THEN
  v:=replace(d,'select settings_version into old_v from nexus_rewards_private.control where singleton for update;','perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(''nexus-rewards-base-settings'',0));'||chr(10)||' select settings_version into old_v from nexus_rewards_private.control where singleton for update;');
  IF v=d THEN RAISE EXCEPTION 'Unexpected settings lock definition'; END IF;
  d:=v;
  v:=replace(d,'update nexus_rewards_private.control set settings_version=v where singleton;','update nexus_rewards_private.control set settings_version=v where singleton;'||chr(10)||' perform nexus_rewards_private.sync_open_base_discount(v);');
  IF v=d THEN RAISE EXCEPTION 'Unexpected settings update definition'; END IF;
  EXECUTE v;
 END IF;
END $patch$;
SELECT nexus_rewards_private.sync_open_base_discount(settings_version) FROM nexus_rewards_private.control WHERE singleton;
