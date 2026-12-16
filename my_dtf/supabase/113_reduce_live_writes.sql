-- 113 — Réduire la charge Supabase sans changer ce qui est affiché.
-- 1) Une ligne dtf_machine_live n'est réécrite que si une valeur utile change,
--    ou si la dernière écriture date de plus de 15 s (fraîcheur < 45 s conservée).
-- 2) dtf_switch_report : verrou FOR SHARE au lieu de FOR UPDATE sur la machine
--    (empêche toujours une modification/révocation concurrente, mais les rapports
--    ne s'attendent plus les uns les autres).
-- 3) Retrait de Realtime de dtf_attendance, qu'aucune application n'écoute
--    (dtf_supplies reste : l'APK équipe l'écoute).
-- Aucune donnée n'est modifiée. Réversible : remplacer la condition ajoutée par
-- l'ancienne `where excluded.read_at >= l.read_at;` et FOR SHARE par FOR UPDATE.

do $mig$
declare
  old_where constant text := 'where excluded.read_at >= l.read_at;';
  new_where constant text := 'where excluded.read_at >= l.read_at and (l.updated_at < now() - interval ''15 seconds'' or (l.machine_id, l.printer_name, l.source, l.connection, l.activity, l.job_name, l.progress, l.printed_m, l.planned_m, l.collector, l.remaining_seconds, l.copies_done, l.copies_total, l.live_quality, l.live_run_key, l.reader_diagnostic, l.speed_m_h, l.tracked_seconds, l.tracked_run_key, l.tracked_order_id) is distinct from (excluded.machine_id, excluded.printer_name, excluded.source, excluded.connection, excluded.activity, excluded.job_name, excluded.progress, excluded.printed_m, excluded.planned_m, excluded.collector, excluded.remaining_seconds, excluded.copies_done, excluded.copies_total, excluded.live_quality, excluded.live_run_key, excluded.reader_diagnostic, excluded.speed_m_h, excluded.tracked_seconds, excluded.tracked_run_key, excluded.tracked_order_id));';
  f regprocedure;
  d text;
begin
  foreach f in array array['public.dtf_printexp_report(text,jsonb,jsonb)'::regprocedure,
                           'nexus_station_private.device_report_core(text,jsonb,jsonb,uuid)'::regprocedure] loop
    d := pg_get_functiondef(f);
    if position(new_where in d) > 0 then continue; end if;           -- déjà appliqué
    if (length(d) - length(replace(d, old_where, ''))) / length(old_where) <> 1 then
      raise exception '113: condition attendue introuvable ou multiple dans %', f;
    end if;
    execute replace(d, old_where, new_where);
  end loop;

  d := pg_get_functiondef('public.dtf_switch_report(text,text,text,jsonb,jsonb)'::regprocedure);
  if position('WHERE id=mid FOR UPDATE;' in d) > 0 then
    execute replace(d, 'WHERE id=mid FOR UPDATE;', 'WHERE id=mid FOR SHARE;');
  elsif position('WHERE id=mid FOR SHARE;' in d) = 0 then
    raise exception '113: verrou attendu introuvable dans dtf_switch_report';
  end if;
end $mig$;

do $pub$
begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'dtf_attendance') then
    alter publication supabase_realtime drop table public.dtf_attendance;
  end if;
end $pub$;
