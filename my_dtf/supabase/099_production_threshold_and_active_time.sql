BEGIN;
ALTER TABLE public.dtf_machine_live ADD COLUMN IF NOT EXISTS tracked_seconds bigint, ADD COLUMN IF NOT EXISTS tracked_run_key text, ADD COLUMN IF NOT EXISTS tracked_order_id uuid;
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
CREATE OR REPLACE FUNCTION nexus_quality_private.production_progress(p_order uuid)
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT jsonb_build_object('enabled',o.order_type='print' AND coalesce(public.dtf_printexp_counts(o.machine_id),false) AND t.target>0,
 'target_m',t.target,'accepted_m',s.accepted,'remaining_m',greatest(t.target-s.accepted,0),
 'pending',s.pending,'passes',s.passes,'elapsed_seconds',s.elapsed_seconds,
 'ready',t.target>0 AND s.accepted>=t.target AND s.pending=0
 AND NOT EXISTS(select 1 from nexus_quality_private.recovery_state(o.id) z where not z.ready))
 FROM public.dtf_orders o
 CROSS JOIN LATERAL (select greatest(coalesce(nullif(o.final_length_cm,0),o.estimated_length_cm,0)/100,0) target) t
 CROSS JOIN LATERAL (
  select coalesce(sum(case when not r.needs_review and r.reported_m>0 then
       case when a.run_id is not null then a.accepted_m when r.outcome='completed' then r.reported_m else 0 end else 0 end),0) accepted,
    count(*) filter(where r.reported_m>0 and (r.needs_review or (r.outcome<>'completed' and a.run_id is null))) pending,
    count(*) filter(where r.outcome='completed' and not r.needs_review and r.reported_m>0) passes,
    coalesce(sum(case when r.raw->>'timing_basis'='observed_printing_samples' and (r.raw->>'active_seconds') ~ '^[0-9]{1,8}$' then least((r.raw->>'active_seconds')::numeric,greatest(0,extract(epoch from r.ended_at-r.started_at))) else greatest(0,extract(epoch from (r.ended_at-coalesce(
      (select min(prev.started_at) from public.dtf_print_runs prev where prev.order_id=o.id and prev.integrity_dismissed_at is not null and prev.raw->>'correction'='false_counter_reset' and prev.raw->>'continued_run_key'=r.run_key),r.started_at)))) end),0)::bigint elapsed_seconds
  from public.dtf_print_runs r
  left join nexus_quality_private.assessments a on a.run_id=r.id and a.reported_m=r.reported_m
  where r.order_id=o.id and r.integrity_superseded_by is null and r.integrity_dismissed_at is null and r.ended_at is not null
 )s WHERE o.id=p_order
$function$
;
CREATE OR REPLACE FUNCTION public.dtf_pending_cancel_assessments()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR public.dtf_my_role() IS DISTINCT FROM 'printer' THEN RAISE EXCEPTION 'غير مسموح' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.created_at,s.id),'[]'::jsonb) INTO result FROM (
 SELECT r.id,r.job_name,r.machine_id,m.name machine_name,r.outcome,r.planned_m,r.reported_m,r.deducted_m,r.counted_in_stock,r.needs_review,r.created_at,r.started_at,r.ended_at,r.order_id,o.code order_code,o.status::text order_status,
  pr.val->>'target_m' order_target_m,pr.val->>'accepted_m' order_accepted_m,pr.val->>'remaining_m' order_remaining_m
 FROM public.dtf_print_runs r
 JOIN public.dtf_machines m ON m.id=r.machine_id
 LEFT JOIN public.dtf_orders o ON o.id=r.order_id
 LEFT JOIN LATERAL (SELECT nexus_quality_private.production_progress(o.id) val) pr ON o.id IS NOT NULL
 WHERE nexus_quality_private.quality_worker(r.id)=auth.uid() AND r.source in ('printexp','printermanager') AND r.outcome IN ('cancelled','failed') AND r.ended_at IS NOT NULL
 AND NOT coalesce(r.needs_review,true) AND r.reported_m>0 AND r.reported_m::text NOT IN ('NaN','Infinity','-Infinity')
 AND r.integrity_dismissed_at IS NULL AND r.integrity_superseded_by IS NULL
 AND public.dtf_industrial_machine_access(r.machine_id)
 AND NOT EXISTS(SELECT 1 FROM nexus_quality_private.assessments a WHERE a.run_id=r.id)
 AND (o.status IN ('ready_to_print','printing') OR (r.created_at >= timestamptz '2026-12-09 12:00:00+00' AND r.created_at>=now()-interval '7 days'))
 -- An apparently cancelled run which is still being read must not be assessed as a real stop.
 AND NOT EXISTS(SELECT 1 FROM public.dtf_machine_live l WHERE l.machine_id=r.machine_id AND l.printer_key=r.printer_key AND l.job_name=r.job_name AND l.activity IN ('printing','paused') AND l.read_at>=now()-interval '45 seconds' AND (l.live_run_key=r.run_key OR (l.read_at>r.ended_at AND l.printed_m>=r.reported_m)))
 ORDER BY r.created_at,r.id LIMIT 25
 )s;
 RETURN result;
END $function$
;
NOTIFY pgrst,'reload schema';
COMMIT;
