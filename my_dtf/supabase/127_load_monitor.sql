-- 127 — Surveillance de la charge Supabase pour l'application administrateur (12/12/2026).
-- Lecture seule des statistiques Postgres ; un échantillon toutes les 5 min (nettoyé après 7 jours).
-- Aucune clé secrète : réservé au rôle admin via dtf_load_monitor().
BEGIN;
CREATE SCHEMA IF NOT EXISTS nexus_monitor_private;
REVOKE ALL ON SCHEMA nexus_monitor_private FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS nexus_monitor_private.samples (
  at timestamptz PRIMARY KEY DEFAULT now(),
  api_calls bigint,        -- requêtes des applications (rôles authenticated, anon, service_role)
  internal_calls bigint,   -- travail interne Supabase (temps réel, auth, cron…)
  live_writes bigint,      -- relevés des machines (dtf_machine_live)
  conns int, active int
);
REVOKE ALL ON nexus_monitor_private.samples FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION nexus_monitor_private.counters()
RETURNS TABLE(api_calls bigint, internal_calls bigint, live_writes bigint, conns int, active int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
  SELECT
    (SELECT coalesce(sum(s.calls),0)::bigint FROM extensions.pg_stat_statements s JOIN pg_catalog.pg_roles r ON r.oid=s.userid
      WHERE r.rolname IN ('authenticated','anon','service_role')),
    (SELECT coalesce(sum(s.calls),0)::bigint FROM extensions.pg_stat_statements s JOIN pg_catalog.pg_roles r ON r.oid=s.userid
      WHERE r.rolname NOT IN ('authenticated','anon','service_role')),
    (SELECT coalesce(n_tup_upd+n_tup_ins,0)::bigint FROM pg_catalog.pg_stat_user_tables WHERE schemaname='public' AND relname='dtf_machine_live'),
    (SELECT count(*)::int FROM pg_catalog.pg_stat_activity WHERE datname=current_database()),
    (SELECT count(*)::int FROM pg_catalog.pg_stat_activity WHERE datname=current_database() AND state='active');
$fn$;
REVOKE ALL ON FUNCTION nexus_monitor_private.counters() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION nexus_monitor_private.sample()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
  INSERT INTO nexus_monitor_private.samples(at, api_calls, internal_calls, live_writes, conns, active)
  SELECT now(), c.api_calls, c.internal_calls, c.live_writes, c.conns, c.active FROM nexus_monitor_private.counters() c
  ON CONFLICT (at) DO NOTHING;
  DELETE FROM nexus_monitor_private.samples WHERE at < now() - interval '7 days';
END $fn$;
REVOKE ALL ON FUNCTION nexus_monitor_private.sample() FROM PUBLIC, anon, authenticated;

-- Tableau pour l'application admin : valeurs « maintenant » (depuis le dernier échantillon), série 24 h, machines.
CREATE OR REPLACE FUNCTION public.dtf_load_monitor()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE c record; l record; mins numeric; res jsonb;
BEGIN
  IF public.dtf_my_role() IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'Réservé à l''administrateur' USING ERRCODE='42501'; END IF;
  SELECT * INTO c FROM nexus_monitor_private.counters();
  SELECT * INTO l FROM nexus_monitor_private.samples ORDER BY at DESC LIMIT 1;
  mins := CASE WHEN l.at IS NULL THEN NULL ELSE greatest(extract(epoch FROM now()-l.at)/60.0, 0.5) END;
  res := jsonb_build_object(
    'at', now(),
    'since_min', round(mins,1),
    'api_pm', CASE WHEN mins IS NULL OR c.api_calls < l.api_calls THEN NULL ELSE round((c.api_calls-l.api_calls)/mins) END,
    'internal_pm', CASE WHEN mins IS NULL OR c.internal_calls < l.internal_calls THEN NULL ELSE round((c.internal_calls-l.internal_calls)/mins) END,
    'reports_pm', CASE WHEN mins IS NULL OR c.live_writes < l.live_writes THEN NULL ELSE round((c.live_writes-l.live_writes)/mins,1) END,
    'conns', c.conns, 'active', c.active,
    'db_mb', round(pg_catalog.pg_database_size(current_database())/1048576.0),
    'started_at', pg_catalog.pg_postmaster_start_time(),
    'cron_fail_1h', (SELECT count(*) FROM cron.job_run_details WHERE start_time > now()-interval '1 hour' AND status NOT IN ('succeeded','running')),
    'series', coalesce((
      SELECT jsonb_agg(jsonb_build_object('at', s.at, 'api_pm', s.api_pm, 'reports_pm', s.reports_pm) ORDER BY s.at)
      FROM (
        SELECT at,
          CASE WHEN api_calls >= lag(api_calls) OVER w THEN round((api_calls - lag(api_calls) OVER w) / greatest(extract(epoch FROM at - lag(at) OVER w)/60.0, 0.5)) END api_pm,
          CASE WHEN live_writes >= lag(live_writes) OVER w THEN round((live_writes - lag(live_writes) OVER w) / greatest(extract(epoch FROM at - lag(at) OVER w)/60.0, 0.5), 1) END reports_pm
        FROM nexus_monitor_private.samples WHERE at > now() - interval '25 hours'
        WINDOW w AS (ORDER BY at)
      ) s WHERE s.at > now() - interval '24 hours' AND s.api_pm IS NOT NULL), '[]'::jsonb),
    'machines', coalesce((
      SELECT jsonb_agg(jsonb_build_object('name', m.name, 'events', m.live_events, 'activity', lv.activity, 'connection', lv.connection,
        'read_at', lv.read_at, 'job', lv.job_name, 'collector', lv.collector) ORDER BY m.name)
      FROM public.dtf_machines m LEFT JOIN public.dtf_machine_live lv ON lv.printer_key = m.printexp_id
      WHERE m.active AND m.printexp_id IS NOT NULL), '[]'::jsonb)
  );
  RETURN res;
END $fn$;
REVOKE ALL ON FUNCTION public.dtf_load_monitor() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dtf_load_monitor() TO authenticated;

SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'nexus-load-sample';
SELECT cron.schedule('nexus-load-sample', '*/5 * * * *', 'select nexus_monitor_private.sample()');
SELECT nexus_monitor_private.sample();
COMMIT;
