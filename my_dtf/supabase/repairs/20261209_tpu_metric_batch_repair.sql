BEGIN;
CREATE TABLE IF NOT EXISTS nexus_station_private.metric_repair_audit(
 repair_key text NOT NULL, entity text NOT NULL, entity_id text NOT NULL,
 original_row jsonb NOT NULL, repaired_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(repair_key,entity,entity_id)
);
ALTER TABLE nexus_station_private.metric_repair_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON nexus_station_private.metric_repair_audit FROM PUBLIC,anon,authenticated;
DO $repair$
DECLARE batch CONSTANT timestamptz:='2026-12-09 17:19:04.848356+00'; k CONSTANT text:='TPU-unverified-metric-20261209'; mid uuid; rollid uuid; n int; amount numeric;
BEGIN
 IF EXISTS(SELECT 1 FROM nexus_station_private.metric_repair_audit WHERE repair_key=k) THEN RETURN;END IF;
 SELECT id INTO mid FROM public.dtf_machines WHERE service_id='uvtpu' AND printexp_id='PX-DEBIEB-UV-TPU' FOR UPDATE;
 IF mid IS NULL THEN RETURN;END IF;
 PERFORM 1 FROM public.dtf_print_runs WHERE machine_id=mid AND created_at=batch FOR UPDATE;
 IF NOT FOUND THEN RETURN;END IF;
 IF (SELECT count(*) FROM public.dtf_print_runs WHERE machine_id=mid AND created_at=batch)<>44
 OR (SELECT count(*) FROM public.dtf_print_runs WHERE machine_id=mid AND created_at=batch AND counted_in_stock)<>22
 OR (SELECT sum(deducted_m) FROM public.dtf_print_runs WHERE machine_id=mid AND created_at=batch) IS DISTINCT FROM 3394.040
 OR EXISTS(SELECT 1 FROM public.dtf_print_runs r WHERE r.machine_id=mid AND r.created_at=batch AND
 (r.order_id IS NOT NULL OR r.integrity_superseded_by IS NOT NULL OR r.integrity_dismissed_at IS NOT NULL OR coalesce(r.consumed_m,0)<>0 OR EXISTS(SELECT 1 FROM nexus_quality_private.assessments a WHERE a.run_id=r.id) OR EXISTS(SELECT 1 FROM nexus_quality_private.recovery_attempts a WHERE a.run_id=r.id) OR EXISTS(SELECT 1 FROM nexus_quality_private.recovery_jobs a WHERE a.root_run_id=r.id))) THEN RAISE EXCEPTION 'TPU batch differs; manual audit required';END IF;
 PERFORM 1 FROM public.dtf_film_moves WHERE created_at=batch FOR UPDATE;
 PERFORM 1 FROM public.dtf_supply_moves WHERE created_at=batch FOR UPDATE;
 IF (SELECT count(*) FROM public.dtf_film_moves WHERE created_at=batch)<>23 OR EXISTS(SELECT 1 FROM public.dtf_film_moves WHERE created_at=batch AND (machine_id IS DISTINCT FROM mid OR kind NOT IN ('print','waste') OR order_id IS NOT NULL))
 OR (SELECT sum(meters) FROM public.dtf_film_moves WHERE created_at=batch) IS DISTINCT FROM 3394.040
 OR (SELECT sum(meters) FROM public.dtf_film_moves WHERE created_at=batch AND roll_id IS NOT NULL) IS DISTINCT FROM 100
 OR (SELECT count(DISTINCT roll_id) FROM public.dtf_film_moves WHERE created_at=batch)<>1 THEN RAISE EXCEPTION 'Film batch differs';END IF;
 IF (SELECT count(*) FROM public.dtf_supply_moves WHERE created_at=batch)<>46
 OR EXISTS(SELECT 1 FROM public.dtf_supply_moves WHERE created_at=batch AND (kind NOT IN ('ink','powder') OR move NOT IN ('print','waste') OR qty>=0 OR order_id IS NOT NULL))
 OR (SELECT sum(qty) FROM public.dtf_supply_moves WHERE created_at=batch AND kind='ink') IS DISTINCT FROM -67880.80
 OR (SELECT sum(qty) FROM public.dtf_supply_moves WHERE created_at=batch AND kind='powder') IS DISTINCT FROM -67880.80 THEN RAISE EXCEPTION 'Supply batch differs';END IF;
 SELECT roll_id INTO rollid FROM public.dtf_film_moves WHERE created_at=batch AND roll_id IS NOT NULL LIMIT 1;
 PERFORM 1 FROM public.dtf_rolls WHERE id=rollid AND machine_id=mid AND length_m=100 AND remaining_m=0 AND status='finished' FOR UPDATE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM public.dtf_rolls WHERE machine_id=mid AND status='active')
 OR EXISTS(SELECT 1 FROM public.dtf_film_moves WHERE roll_id=rollid AND created_at>batch) THEN RAISE EXCEPTION 'Roll changed; manual review required';END IF;
 PERFORM 1 FROM public.dtf_supplies WHERE kind IN ('ink','powder') FOR UPDATE;
 INSERT INTO nexus_station_private.metric_repair_audit(repair_key,entity,entity_id,original_row)
 SELECT k,'run',r.id::text,to_jsonb(r) FROM public.dtf_print_runs r WHERE r.machine_id=mid AND r.created_at=batch
 UNION ALL SELECT k,'film_move',f.id::text,to_jsonb(f) FROM public.dtf_film_moves f WHERE f.created_at=batch
 UNION ALL SELECT k,'supply_move',s.id::text,to_jsonb(s) FROM public.dtf_supply_moves s WHERE s.created_at=batch
 UNION ALL SELECT k,'roll',r.id::text,to_jsonb(r) FROM public.dtf_rolls r WHERE r.id=rollid
 UNION ALL SELECT k,'supply',s.kind,to_jsonb(s) FROM public.dtf_supplies s WHERE s.kind IN ('ink','powder');
 -- Neutralize exactly the erroneous debit, retaining the source rows and their original values in the audit.
 UPDATE public.dtf_supplies s SET stock=s.stock-v.qty,alerted=(s.stock-v.qty<=s.alert),updated_at=now()
 FROM (SELECT kind,sum(qty) qty FROM public.dtf_supply_moves WHERE created_at=batch GROUP BY kind) v WHERE s.kind=v.kind;
 UPDATE public.dtf_supply_moves SET move='adjust',qty=0,note=concat_ws(' · ',nullif(note,''),'إلغاء خصم قياس غير مؤكد: '||qty::text||' ('||k||')') WHERE created_at=batch;
 UPDATE public.dtf_film_moves SET kind='adjust',meters=0,note='إلغاء خصم قياس غير مؤكد: '||meters::text||' م — '||k||' · '||coalesce(note,'') WHERE created_at=batch;
 UPDATE public.dtf_rolls SET remaining_m=100,status='active',finished_at=NULL,alerted=false WHERE id=rollid;
 UPDATE public.dtf_print_runs r SET raw=coalesce(r.raw,'{}'::jsonb)||jsonb_build_object('unit_quarantine',true,'metric_units_verified',false,'original_planned_m',r.planned_m,'original_reported_m',r.reported_m,'original_deducted_m',r.deducted_m,'original_measured_m',r.raw->'measured_m','measured_m',null,'repair_key',k),planned_m=NULL,reported_m=NULL,deducted_m=NULL,counted_in_stock=false,needs_review=true,review_note=concat_ws(' · ',nullif(r.review_note,''),'وحدة القياس غير مؤكدة؛ أُلغي الخصم الخاطئ فقط — أدخل الأمتار الفعلية بعد مراجعة PrintExp') WHERE r.machine_id=mid AND r.created_at=batch;
 IF (SELECT count(*) FROM public.dtf_print_runs WHERE machine_id=mid AND created_at=batch AND needs_review AND NOT counted_in_stock)<>44 THEN RAISE EXCEPTION 'Repair verification failed';END IF;
END $repair$;
COMMIT;