BEGIN;
CREATE OR REPLACE FUNCTION nexus_station_private.guard_metric_units(r jsonb,mid uuid,is_run boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path='' AS $fn$
DECLARE svc text;w text;verified text;reason text:='وحدة قياس PrintExp غير مؤكدة — أدخل الأمتار الفعلية بعد التحقق';raw jsonb;
BEGIN
 IF r->>'source' IS DISTINCT FROM 'printexp' THEN RETURN r;END IF;
 SELECT service_id INTO svc FROM public.dtf_machines WHERE id=mid;
 raw:=CASE WHEN jsonb_typeof(r->'raw')='object' THEN r->'raw' ELSE '{}'::jsonb END;
 w:=CASE WHEN is_run THEN raw->>'width_m' ELSE r->>'width_m' END;
 verified:=CASE WHEN is_run THEN raw->>'metric_units_verified' ELSE r->>'metric_units_verified' END;
 IF (svc='uvtpu' AND verified IS DISTINCT FROM 'true') OR verified='false' OR (CASE WHEN w ~ '^[0-9]+([.][0-9]+)?$' THEN w::numeric>5 ELSE false END) THEN
  IF is_run THEN
   RETURN r||jsonb_build_object('planned_m',null,'reported_m',null,'needs_review',true,'review_note',concat_ws(' · ',nullif(r->>'review_note',''),reason),'raw',raw||jsonb_build_object('unit_quarantine',true,'original_planned_m',r->'planned_m','original_reported_m',r->'reported_m','original_width_m',raw->'width_m','measured_m',null,'metric_units_verified',false));
  ELSE
   RETURN r||jsonb_build_object('planned_m',null,'printed_m',null,'speed_m_h',null,'live_quality','ambiguous','reader_diagnostic','units_unverified');
  END IF;
 END IF;
 RETURN r;
END $fn$;
REVOKE ALL ON FUNCTION nexus_station_private.guard_metric_units(jsonb,uuid,boolean) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.dtf_printexp_report(p_collector text, p_live jsonb, p_runs jsonb)
 RETURNS text[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r jsonb; mid uuid; acked text[] := '{}'; rid uuid; m numeric; margin numeric; oc text; rev boolean;
begin
  if dtf_my_role() is null or dtf_my_role() not in ('admin','manager','printer') then raise exception 'Réservé à l''équipe'; end if;
  select coalesce(printexp_margin_cm, 0) / 100 into margin from dtf_settings where id = 1;
  for r in select * from jsonb_array_elements(coalesce(p_live, '[]')) loop
    if upper(coalesce(r->>'printer_key','')) like 'ECO-%' then
      perform nexus_push_private.eco_collect(p_collector,r,false);
      continue;
    end if;
    select id into mid from dtf_machines where printexp_id = r->>'printer_key';
    if dtf_my_role()='printer' then perform dtf_industrial_require_machine(mid); end if;
    r:=nexus_station_private.guard_metric_units(r,mid,false);
    insert into dtf_machine_live as l (printer_key, machine_id, printer_name, source, connection, activity, job_name, progress, printed_m, planned_m, collector, read_at, updated_at, remaining_seconds, copies_done, copies_total, live_quality, live_run_key, reader_diagnostic, speed_m_h, tracked_seconds, tracked_run_key, tracked_order_id)
    values (r->>'printer_key', mid, r->>'printer_name', coalesce(r->>'source','unknown'), coalesce(r->>'connection','unknown'), coalesce(r->>'activity','unknown'),
            r->>'job_name', (r->>'progress')::numeric, (r->>'printed_m')::numeric, (r->>'planned_m')::numeric, left(p_collector, 80), (r->>'read_at')::timestamptz, now(), case when (r->>'remaining_seconds') ~ '^[0-9]{1,6}$' then (r->>'remaining_seconds')::integer end, case when (r->>'copies_done') ~ '^[0-9]{1,5}$' then (r->>'copies_done')::integer end, case when (r->>'copies_total') ~ '^[0-9]{1,5}$' then (r->>'copies_total')::integer end, case when r->>'live_quality' in ('consistent','ambiguous') then r->>'live_quality' else 'unknown' end, case when r->>'activity' in ('printing','paused') then nullif(left(r->>'live_run_key',256),'') end, left(r->>'reader_diagnostic',120), case when (r->>'speed_m_h') ~ '^[0-9]{1,4}([.][0-9]{1,4})?$' and r->>'live_quality'='consistent' and r->>'activity'='printing' then (r->>'speed_m_h')::numeric end, case when (r->>'tracked_seconds') ~ '^[0-9]{1,8}$' then (r->>'tracked_seconds')::bigint end, nullif(left(r->>'tracked_run_key',256),''), case when mid is not null and nullif(r->>'tracked_run_key','') is not null and nullif(r->>'tracked_job_name','') is not null then public.dtf_job_order(r->>'printer_key',r->>'tracked_job_name') end)
    on conflict (printer_key) do update set machine_id = excluded.machine_id, printer_name = excluded.printer_name, source = excluded.source,
      connection = excluded.connection, activity = excluded.activity, job_name = excluded.job_name, progress = excluded.progress,
      printed_m = excluded.printed_m, planned_m = excluded.planned_m, collector = excluded.collector, read_at = excluded.read_at, updated_at = now(), remaining_seconds=excluded.remaining_seconds, copies_done=excluded.copies_done, copies_total=excluded.copies_total, live_quality=excluded.live_quality, live_run_key=excluded.live_run_key, reader_diagnostic=excluded.reader_diagnostic, speed_m_h=excluded.speed_m_h, tracked_seconds=excluded.tracked_seconds, tracked_run_key=excluded.tracked_run_key, tracked_order_id=excluded.tracked_order_id
      where excluded.read_at >= l.read_at;
  end loop;
  for r in select * from jsonb_array_elements(coalesce(p_runs, '[]')) loop
    if upper(coalesce(r->>'printer_key','')) like 'ECO-%' then
      perform nexus_push_private.eco_collect(p_collector,r,true);
      acked := acked || (r->>'run_key');
      continue;
    end if;
    select id into mid from dtf_machines where printexp_id = r->>'printer_key';
    if dtf_my_role()='printer' then perform dtf_industrial_require_machine(mid); end if;
    r:=nexus_station_private.guard_metric_units(r,mid,true);
    oc := coalesce(r->>'outcome','unknown');
    rev := coalesce((r->>'needs_review')::boolean, false);
    if exists(select 1 from dtf_print_runs a where a.machine_id=mid and a.printer_key=r->>'printer_key' and a.collector=left(p_collector,80) and a.job_name=r->>'job_name' and a.planned_m=(r->>'planned_m')::numeric and a.ended_at=(r->>'started_at')::timestamptz and a.counted_in_stock and a.reported_m<(r->>'reported_m')::numeric) then
      rev:=true; r:=r||jsonb_build_object('review_note','تم خصم جزء سابق مرتبط بهذه الطبعة؛ يلزم تدقيق المخزون');
    end if;
    rid := null;
    insert into dtf_print_runs (run_key, printer_key, machine_id, source, source_run_id, job_name, planned_m, reported_m, outcome, started_at, ended_at, needs_review, review_note, collector, raw)
    values (r->>'run_key', r->>'printer_key', mid, coalesce(r->>'source','unknown'), r->>'source_run_id', r->>'job_name', (r->>'planned_m')::numeric, (r->>'reported_m')::numeric,
            oc, (r->>'started_at')::timestamptz, (r->>'ended_at')::timestamptz, rev, r->>'review_note', left(p_collector, 80), r->'raw')
    on conflict (run_key) do nothing
    returning id into rid;
    m := (r->>'reported_m')::numeric;
    if rid is not null and exists(select 1 from dtf_print_runs a join dtf_print_runs b on b.id=rid where a.machine_id=b.machine_id and a.printer_key=b.printer_key and a.collector=b.collector and a.job_name=b.job_name and a.planned_m=b.planned_m and a.ended_at=b.started_at and a.counted_in_stock and a.reported_m<b.reported_m) then
      rev:=true;
      update dtf_print_runs set needs_review=true,review_note='تم خصم جزء سابق مرتبط بهذه الطبعة؛ يلزم تدقيق المخزون' where id=rid;
    end if;
    if rid is not null and not rev and mid is not null and dtf_printexp_counts(mid) and coalesce(m, 0) > 0 then
      m := round(m + margin, 3);
      perform dtf_consume_film(m, case when oc = 'completed' then 'print' else 'waste' end::dtf_move_kind, null,
        (case when oc in ('cancelled','failed') then 'PrintExp run:'||rid::text||' ' else 'PrintExp: ' end) || coalesce(r->>'job_name', '—') || case oc when 'completed' then '' when 'cancelled' then ' (أُلغيت)' when 'failed' then ' (فشلت)' else ' (نتيجة غير معروفة)' end, mid);
      update dtf_print_runs set counted_in_stock = true, deducted_m = m where id = rid;
    end if;
    if rid is not null then perform nexus_push_private.integrity_reconcile(rid); end if;
    acked := acked || (r->>'run_key');
  end loop;
  return acked;
end $function$
;
CREATE OR REPLACE FUNCTION nexus_station_private.device_report_core(p_collector text, p_live jsonb, p_runs jsonb, p_machine uuid)
 RETURNS text[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r jsonb; mid uuid; acked text[] := '{}'; rid uuid; m numeric; margin numeric; oc text; rev boolean;
begin
  if p_machine is null then raise exception 'Invalid device';end if;
  select coalesce(printexp_margin_cm, 0) / 100 into margin from dtf_settings where id = 1;
  for r in select * from jsonb_array_elements(coalesce(p_live, '[]')) loop
    if upper(coalesce(r->>'printer_key','')) like 'ECO-%' then
      RAISE EXCEPTION 'Unsupported device source';
    end if;
    select id into mid from dtf_machines where printexp_id = r->>'printer_key';
    if mid IS DISTINCT FROM p_machine THEN RAISE EXCEPTION 'Invalid device machine';END IF;
    r:=nexus_station_private.guard_metric_units(r,mid,false);
    insert into dtf_machine_live as l (printer_key, machine_id, printer_name, source, connection, activity, job_name, progress, printed_m, planned_m, collector, read_at, updated_at, remaining_seconds, copies_done, copies_total, live_quality, live_run_key, reader_diagnostic, speed_m_h, tracked_seconds, tracked_run_key, tracked_order_id)
    values (r->>'printer_key', mid, r->>'printer_name', coalesce(r->>'source','unknown'), coalesce(r->>'connection','unknown'), coalesce(r->>'activity','unknown'),
            r->>'job_name', (r->>'progress')::numeric, (r->>'printed_m')::numeric, (r->>'planned_m')::numeric, left(p_collector, 80), (r->>'read_at')::timestamptz, now(), case when (r->>'remaining_seconds') ~ '^[0-9]{1,6}$' then (r->>'remaining_seconds')::integer end, case when (r->>'copies_done') ~ '^[0-9]{1,5}$' then (r->>'copies_done')::integer end, case when (r->>'copies_total') ~ '^[0-9]{1,5}$' then (r->>'copies_total')::integer end, case when r->>'live_quality' in ('consistent','ambiguous') then r->>'live_quality' else 'unknown' end, case when r->>'activity' in ('printing','paused') then nullif(left(r->>'live_run_key',256),'') end, left(r->>'reader_diagnostic',120), case when (r->>'speed_m_h') ~ '^[0-9]{1,4}([.][0-9]{1,4})?$' and r->>'live_quality'='consistent' and r->>'activity'='printing' then (r->>'speed_m_h')::numeric end, case when (r->>'tracked_seconds') ~ '^[0-9]{1,8}$' then (r->>'tracked_seconds')::bigint end, nullif(left(r->>'tracked_run_key',256),''), case when mid is not null and nullif(r->>'tracked_run_key','') is not null and nullif(r->>'tracked_job_name','') is not null then public.dtf_job_order(r->>'printer_key',r->>'tracked_job_name') end)
    on conflict (printer_key) do update set machine_id = excluded.machine_id, printer_name = excluded.printer_name, source = excluded.source,
      connection = excluded.connection, activity = excluded.activity, job_name = excluded.job_name, progress = excluded.progress,
      printed_m = excluded.printed_m, planned_m = excluded.planned_m, collector = excluded.collector, read_at = excluded.read_at, updated_at = now(), remaining_seconds=excluded.remaining_seconds, copies_done=excluded.copies_done, copies_total=excluded.copies_total, live_quality=excluded.live_quality, live_run_key=excluded.live_run_key, reader_diagnostic=excluded.reader_diagnostic, speed_m_h=excluded.speed_m_h, tracked_seconds=excluded.tracked_seconds, tracked_run_key=excluded.tracked_run_key, tracked_order_id=excluded.tracked_order_id
      where excluded.read_at >= l.read_at;
  end loop;
  for r in select * from jsonb_array_elements(coalesce(p_runs, '[]')) loop
    if upper(coalesce(r->>'printer_key','')) like 'ECO-%' then
      RAISE EXCEPTION 'Unsupported device source';
    end if;
    select id into mid from dtf_machines where printexp_id = r->>'printer_key';
    if mid IS DISTINCT FROM p_machine THEN RAISE EXCEPTION 'Invalid device machine';END IF;
    r:=nexus_station_private.guard_metric_units(r,mid,true);
    oc := coalesce(r->>'outcome','unknown');
    rev := coalesce((r->>'needs_review')::boolean, false);
    if exists(select 1 from dtf_print_runs a where a.machine_id=mid and a.printer_key=r->>'printer_key' and a.collector=left(p_collector,80) and a.job_name=r->>'job_name' and a.planned_m=(r->>'planned_m')::numeric and a.ended_at=(r->>'started_at')::timestamptz and a.counted_in_stock and a.reported_m<(r->>'reported_m')::numeric) then
      rev:=true; r:=r||jsonb_build_object('review_note','تم خصم جزء سابق مرتبط بهذه الطبعة؛ يلزم تدقيق المخزون');
    end if;
    rid := null;
    insert into dtf_print_runs (run_key, printer_key, machine_id, source, source_run_id, job_name, planned_m, reported_m, outcome, started_at, ended_at, needs_review, review_note, collector, raw)
    values (r->>'run_key', r->>'printer_key', mid, coalesce(r->>'source','unknown'), r->>'source_run_id', r->>'job_name', (r->>'planned_m')::numeric, (r->>'reported_m')::numeric,
            oc, (r->>'started_at')::timestamptz, (r->>'ended_at')::timestamptz, rev, r->>'review_note', left(p_collector, 80), r->'raw')
    on conflict (run_key) do nothing
    returning id into rid;
    m := (r->>'reported_m')::numeric;
    if rid is not null and exists(select 1 from dtf_print_runs a join dtf_print_runs b on b.id=rid where a.machine_id=b.machine_id and a.printer_key=b.printer_key and a.collector=b.collector and a.job_name=b.job_name and a.planned_m=b.planned_m and a.ended_at=b.started_at and a.counted_in_stock and a.reported_m<b.reported_m) then
      rev:=true;
      update dtf_print_runs set needs_review=true,review_note='تم خصم جزء سابق مرتبط بهذه الطبعة؛ يلزم تدقيق المخزون' where id=rid;
    end if;
    if rid is not null and not rev and mid is not null and dtf_printexp_counts(mid) and coalesce(m, 0) > 0 then
      m := round(m + margin, 3);
      perform dtf_consume_film(m, case when oc = 'completed' then 'print' else 'waste' end::dtf_move_kind, null,
        (case when oc in ('cancelled','failed') then 'PrintExp run:'||rid::text||' ' else 'PrintExp: ' end) || coalesce(r->>'job_name', '—') || case oc when 'completed' then '' when 'cancelled' then ' (أُلغيت)' when 'failed' then ' (فشلت)' else ' (نتيجة غير معروفة)' end, mid);
      update dtf_print_runs set counted_in_stock = true, deducted_m = m where id = rid;
    end if;
    if rid is not null then perform nexus_push_private.integrity_reconcile(rid); end if;
    acked := acked || (r->>'run_key');
  end loop;
  return acked;
end $function$
;
COMMIT;