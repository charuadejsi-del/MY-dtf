-- Preserve both former and new owners, but write each section marker once per statement.
DO $patch$
DECLARE d text; old_decl text:='stmt text; scopes text[]:=ARRAY[TG_ARGV[0]];'; new_decl text:='stmt text; union_stmt text;';
 old_write text:='EXECUTE ''INSERT INTO public.dtf_client_sync_events(owner_id,section,transaction_id) SELECT x.owner_id,$1,pg_catalog.txid_current() FROM (''||stmt||'') AS x(owner_id) ON CONFLICT DO NOTHING'' USING TG_ARGV[0];';
 new_write text:='union_stmt := concat_ws('' UNION '',union_stmt,stmt);';
BEGIN
 SELECT pg_get_functiondef('nexus_section_private.emit_client_sync()'::regprocedure) INTO d;
 IF strpos(d,'union_stmt text;')=0 THEN
  IF strpos(d,old_decl)=0 OR strpos(d,old_write)=0 OR strpos(d,' END LOOP;')=0 THEN RAISE EXCEPTION 'Unexpected sync emitter definition'; END IF;
  d:=replace(replace(d,old_decl,new_decl),old_write,new_write);
  d:=replace(d,' END LOOP;', ' END LOOP;'||chr(10)||' IF union_stmt IS NOT NULL THEN EXECUTE ''INSERT INTO public.dtf_client_sync_events(owner_id,section,transaction_id) SELECT x.owner_id,$1,pg_catalog.txid_current() FROM (''||union_stmt||'') AS x(owner_id) ON CONFLICT DO NOTHING'' USING TG_ARGV[0]; END IF;');
  EXECUTE d;
 END IF;
END $patch$;
DO $test$
DECLARE a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); n int;
BEGIN
 BEGIN
  CREATE TEMP TABLE nexus_sync_probe(client_id uuid) ON COMMIT DROP;
  CREATE TRIGGER nexus_sync_probe_update AFTER UPDATE ON nexus_sync_probe REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION nexus_section_private.emit_client_sync('orders','client_id');
  INSERT INTO nexus_sync_probe VALUES(a),(a);
  UPDATE nexus_sync_probe SET client_id=b;
  SELECT count(*) INTO n FROM public.dtf_client_sync_events WHERE owner_id IN(a,b) AND section='orders' AND transaction_id=txid_current();
  IF n<>2 THEN RAISE EXCEPTION 'Sync emitter failed old/new owner test: %',n; END IF;
  RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='Rollback synthetic verification';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
 END;
END $test$;
DO $cron$
DECLARE j record;
BEGIN
 FOR j IN SELECT * FROM (VALUES ('dtf-personal-push-cleanup','19 3 * * *'),('purge_cron_history','21 3 * * *'),('dtf-section-events-cleanup','31 3 * * *')) AS v(name,target) LOOP
  IF NOT EXISTS(SELECT 1 FROM cron.job WHERE jobname=j.name AND schedule IN ('17 3 * * *',j.target) AND active) THEN RAISE EXCEPTION 'Unexpected schedule for %',j.name; END IF;
  PERFORM cron.alter_job((SELECT jobid FROM cron.job WHERE jobname=j.name),schedule:=j.target);
 END LOOP;
END $cron$;
