BEGIN;
-- A separate read endpoint prevents paging/history tabs from hiding a pending cancellation.
CREATE OR REPLACE FUNCTION public.dtf_pending_cancel_assessments()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR public.dtf_my_role() IS DISTINCT FROM 'printer' THEN RAISE EXCEPTION 'غير مسموح' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.created_at,s.id),'[]'::jsonb) INTO result FROM (
 SELECT r.id,r.job_name,r.machine_id,m.name machine_name,r.outcome,r.planned_m,r.reported_m,r.deducted_m,r.counted_in_stock,r.needs_review,r.created_at,r.started_at,r.ended_at,r.order_id,o.code order_code,o.status::text order_status,
  pr.val->>'target_m' order_target_m,pr.val->>'accepted_m' order_accepted_m,pr.val->>'remaining_m' order_remaining_m
 FROM public.dtf_print_runs r
 JOIN nexus_station_private.run_owner w ON w.run_id=r.id AND w.worker_id=auth.uid()
 JOIN public.dtf_machines m ON m.id=r.machine_id
 LEFT JOIN public.dtf_orders o ON o.id=r.order_id
 LEFT JOIN LATERAL (SELECT nexus_quality_private.production_progress(o.id) val) pr ON o.id IS NOT NULL
 WHERE r.source='printexp' AND r.outcome IN ('cancelled','failed') AND r.ended_at IS NOT NULL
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
END $fn$;
REVOKE ALL ON FUNCTION public.dtf_pending_cancel_assessments() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.dtf_pending_cancel_assessments() TO authenticated;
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
    insert into dtf_machine_live as l (printer_key, machine_id, printer_name, source, connection, activity, job_name, progress, printed_m, planned_m, collector, read_at, updated_at, remaining_seconds, copies_done, copies_total, live_quality, live_run_key, reader_diagnostic, speed_m_h)
    values (r->>'printer_key', mid, r->>'printer_name', coalesce(r->>'source','unknown'), coalesce(r->>'connection','unknown'), coalesce(r->>'activity','unknown'),
            r->>'job_name', (r->>'progress')::numeric, (r->>'printed_m')::numeric, (r->>'planned_m')::numeric, left(p_collector, 80), (r->>'read_at')::timestamptz, now(), case when (r->>'remaining_seconds') ~ '^[0-9]{1,6}$' then (r->>'remaining_seconds')::integer end, case when (r->>'copies_done') ~ '^[0-9]{1,5}$' then (r->>'copies_done')::integer end, case when (r->>'copies_total') ~ '^[0-9]{1,5}$' then (r->>'copies_total')::integer end, case when r->>'live_quality' in ('consistent','ambiguous') then r->>'live_quality' else 'unknown' end, case when r->>'activity' in ('printing','paused') then nullif(left(r->>'live_run_key',256),'') end, left(r->>'reader_diagnostic',120), case when (r->>'speed_m_h') ~ '^[0-9]{1,4}([.][0-9]{1,4})?$' and r->>'live_quality'='consistent' and r->>'activity'='printing' then (r->>'speed_m_h')::numeric end)
    on conflict (printer_key) do update set machine_id = excluded.machine_id, printer_name = excluded.printer_name, source = excluded.source,
      connection = excluded.connection, activity = excluded.activity, job_name = excluded.job_name, progress = excluded.progress,
      printed_m = excluded.printed_m, planned_m = excluded.planned_m, collector = excluded.collector, read_at = excluded.read_at, updated_at = now(), remaining_seconds=excluded.remaining_seconds, copies_done=excluded.copies_done, copies_total=excluded.copies_total, live_quality=excluded.live_quality, live_run_key=excluded.live_run_key, reader_diagnostic=excluded.reader_diagnostic, speed_m_h=excluded.speed_m_h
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
CREATE OR REPLACE FUNCTION public.dtf_film_to_supplies()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c dtf_cost_settings;
begin
  if new.kind not in ('print', 'waste') or new.meters <= 0 then return new; end if;
  select * into c from dtf_cost_settings where id = 1;
  perform dtf_supply_apply('ink', new.kind::text, -round(new.meters * c.ink_ml_per_m, 2), new.order_id, case when new.note ~ '^PrintExp run:[0-9a-f-]{36} ' then split_part(new.note,' ',2) else null end);
  perform dtf_supply_apply('powder', new.kind::text, -round(new.meters * c.powder_g_per_m, 2), new.order_id, case when new.note ~ '^PrintExp run:[0-9a-f-]{36} ' then split_part(new.note,' ',2) else null end);
  return new;
end $function$
;
-- Classify already-debited film and supplies without a second physical stock debit.
-- Only entries bearing the unique server-generated run identifier are eligible.
CREATE OR REPLACE FUNCTION nexus_quality_private.classify_cancel_stock(p_run uuid,p_accepted numeric)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE r public.dtf_print_runs; f public.dtf_film_moves; s public.dtf_supply_moves; prefix text; ratio numeric; good numeric; total numeric; new_id bigint;
BEGIN
 SELECT * INTO STRICT r FROM public.dtf_print_runs WHERE id=p_run FOR UPDATE;
 IF r.outcome NOT IN ('cancelled','failed') OR NOT r.counted_in_stock OR r.needs_review OR r.reported_m<=0 OR p_accepted<=0 THEN RETURN;END IF;
 prefix:='PrintExp run:'||r.id::text||' ';
 SELECT coalesce(sum(meters),0) INTO total FROM public.dtf_film_moves WHERE machine_id=r.machine_id AND kind='waste' AND left(note,length(prefix))=prefix;
 IF total=0 THEN RETURN; END IF; -- historical, untagged movements remain untouched
 IF total IS DISTINCT FROM r.deducted_m THEN RAISE EXCEPTION 'تحتاج حركة المخزون إلى مراجعة المدير'; END IF;
 ratio:=least(p_accepted/r.reported_m,1);
 FOR f IN SELECT * FROM public.dtf_film_moves WHERE machine_id=r.machine_id AND kind='waste' AND left(note,length(prefix))=prefix ORDER BY id FOR UPDATE LOOP
  good:=round(f.meters*ratio,3);
  IF good=f.meters THEN
   UPDATE public.dtf_film_moves SET kind='print',note=f.note||' [quality classified]' WHERE id=f.id;
  ELSIF good>0 THEN
   UPDATE public.dtf_film_moves SET meters=f.meters-good,note=f.note||' [quality waste]' WHERE id=f.id;
   -- Insert adjustment first so the existing AFTER INSERT trigger never deducts ink twice.
   INSERT INTO public.dtf_film_moves(roll_id,order_id,meters,kind,note,actor_id,created_at,machine_id)
    VALUES(f.roll_id,f.order_id,good,'adjust',f.note||' [quality accepted]',f.actor_id,f.created_at,f.machine_id) RETURNING id INTO new_id;
   UPDATE public.dtf_film_moves SET kind='print' WHERE id=new_id;
  END IF;
 END LOOP;
 FOR s IN SELECT * FROM public.dtf_supply_moves WHERE note='run:'||r.id::text AND move='waste' AND qty<0 ORDER BY id FOR UPDATE LOOP
  good:=round(s.qty*ratio,2);
  IF good=s.qty THEN UPDATE public.dtf_supply_moves SET move='print',note=s.note||' [quality classified]' WHERE id=s.id;
  ELSIF good<0 THEN
   UPDATE public.dtf_supply_moves SET qty=s.qty-good,note=s.note||' [quality waste]' WHERE id=s.id;
   INSERT INTO public.dtf_supply_moves(kind,move,qty,order_id,note,actor_id,created_at)
    VALUES(s.kind,'print',good,s.order_id,s.note||' [quality accepted]',s.actor_id,s.created_at);
  END IF;
 END LOOP;
END $fn$;
REVOKE ALL ON FUNCTION nexus_quality_private.classify_cancel_stock(uuid,numeric) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.dtf_quality_assess(p_run uuid, p_accepted numeric, p_reason text, p_request uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.dtf_print_runs;a nexus_quality_private.assessments; role_name text;
begin
 role_name:=public.dtf_my_role()::text;
 if auth.uid() is null or not coalesce(role_name in ('admin','manager','printer'),false) then raise exception 'غير مسموح' using errcode='42501';end if;
 select * into r from public.dtf_print_runs where id=p_run for update;
 if r.id is null or r.machine_id is null or r.integrity_superseded_by is not null or r.integrity_dismissed_at is not null or r.ended_at is null or r.outcome not in ('completed','cancelled','failed') or not coalesce(r.reported_m>0,false) then raise exception 'الطبعة غير متاحة للمراجعة';end if;
 if role_name='printer' and not (public.dtf_industrial_machine_access(r.machine_id) and exists(select 1 from nexus_station_private.run_owner w where w.run_id=r.id and w.worker_id=auth.uid())) then raise exception 'ليست طبعتك' using errcode='42501';end if;
 perform public.dtf_require_shift();
 if p_request is null or p_accepted is null or p_accepted::text in ('NaN','Infinity','-Infinity') or p_accepted<>round(p_accepted,3) or p_accepted<0 or p_accepted>r.reported_m or length(trim(coalesce(p_reason,''))) not between 3 and 450 then raise exception 'تحقق من الطول والسبب';end if;
 select * into a from nexus_quality_private.assessments where run_id=p_run;
 if found then
 if a.request_id=p_request and a.actor=auth.uid() and a.accepted_m=p_accepted and a.reason=trim(p_reason) then return to_jsonb(a);end if;
 raise exception 'سبق تقييم الطبعة؛ لا يجوز تكرارها';
 end if;
 if r.outcome in ('cancelled','failed') and r.needs_review then raise exception 'أكد طول الطباعة من مراجعة قراءة الآلة أولاً';end if;
 if r.outcome in ('cancelled','failed') and exists(select 1 from public.dtf_machine_live l where l.machine_id=r.machine_id and l.printer_key=r.printer_key and l.job_name=r.job_name and l.activity in ('printing','paused') and l.read_at>=now()-interval '45 seconds' and (l.live_run_key=r.run_key or (l.read_at>r.ended_at and l.printed_m>=r.reported_m))) then raise exception 'قد تكون الطبعة ما زالت مستمرة — تحقق من PrintExp';end if;
 perform nexus_quality_private.classify_cancel_stock(r.id,p_accepted);
 insert into nexus_quality_private.assessments(run_id,request_id,actor,reported_m,accepted_m,reason) values(p_run,p_request,auth.uid(),r.reported_m,p_accepted,trim(p_reason)) returning * into a;
 return to_jsonb(a);
end$function$
;
NOTIFY pgrst,'reload schema';
COMMIT;
