BEGIN;
CREATE OR REPLACE FUNCTION public.dtf_switch_report(p_key text, p_token text, p_collector text, p_live jsonb, p_runs jsonb)
 RETURNS text[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE mid uuid:=nexus_station_private.valid_device(p_key,p_token);r jsonb;
BEGIN
 IF mid IS NULL THEN RAISE EXCEPTION 'الحاسوب غير موثق' USING ERRCODE='42501';END IF;
 IF jsonb_typeof(p_live) IS DISTINCT FROM 'array' OR jsonb_typeof(p_runs) IS DISTINCT FROM 'array' OR jsonb_array_length(p_live)>1 OR jsonb_array_length(p_runs)>100 THEN RAISE EXCEPTION 'Invalid report';END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(p_live) UNION ALL SELECT value FROM jsonb_array_elements(p_runs) LOOP
  IF r->>'printer_key' IS DISTINCT FROM p_key OR coalesce(r->>'source','') NOT IN ('printexp','printermanager') THEN RAISE EXCEPTION 'Invalid machine report';END IF;
 END LOOP;
 PERFORM 1 FROM public.dtf_machines WHERE id=mid FOR UPDATE;
 RETURN nexus_station_private.device_report_core(left(p_collector,80),p_live,p_runs,mid);
END $function$
;
CREATE OR REPLACE FUNCTION nexus_design_private.order_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare f nexus_design_private.files;
begin
 if new.status=old.status or (not nexus_design_private.required_order(old.id) and not (old.status='in_design' and (old.return_reason is not null or (old.order_kind='design' and old.order_type='print' and (old.order_source='app' or old.needs_design)))) and not exists(select 1 from nexus_design_private.files where order_id=old.id and state<>'abandoned')) then return new;end if;
 if old.status='in_design' and new.status='ready_to_print' then
  if not exists(select 1 from nexus_design_private.files a where a.order_id=old.id and a.kind='prepared' and a.state='published' and not exists(select 1 from nexus_design_private.files b where b.order_id=a.order_id and b.version=a.version and b.kind='return' and b.state='published')) then raise exception 'ارفع ملف التصميم النهائي وأرسله للطباعة أولاً';end if;
 elsif old.status='ready_to_print' and new.status='printing' then
  select * into f from nexus_design_private.files where order_id=old.id and kind='prepared' and state='published' order by version desc limit 1;
  if f.id is null or f.downloaded_at is null or (auth.uid() is distinct from f.download_actor and not public.dtf_is_staff_admin() and coalesce(auth.role(),'')<>'service_role') then raise exception 'نزّل آخر ملف جاهز للطباعة من برنامج Windows أولاً';end if;
 elsif old.status='ready_to_print' and new.status='new' then
  select * into f from nexus_design_private.files where order_id=old.id and kind='prepared' and state='published' order by version desc limit 1;
  if not exists(select 1 from nexus_design_private.files b where b.order_id=old.id and b.version=coalesce(f.version,1) and b.kind='return' and b.state='published' and (f.id is not null or b.legacy_return)) then raise exception 'ارفع الملف الأصلي المرفوض قبل إرجاع الطلبية';end if;
 end if;
 return new;
end$function$
;
-- Pure allocation: each boundary is cumulative measured meters, never a second print run.
CREATE OR REPLACE FUNCTION nexus_station_private.split_run(p_total numeric,p_active bigint,p_first uuid,p_points jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $fn$
DECLARE point jsonb;worker uuid:=p_first;prev numeric:=0;curr numeric;prev_time bigint:=0;curr_time bigint;out jsonb:='[]';valid_time boolean:=p_active IS NOT NULL;
BEGIN
 IF p_total IS NULL OR p_total<0 OR p_total::text IN ('NaN','Infinity','-Infinity') THEN RETURN jsonb_build_object('review',true,'reason','invalid_total','segments','[]'::jsonb);END IF;
 FOR point IN SELECT value FROM jsonb_array_elements(coalesce(p_points,'[]')) LOOP
  IF NOT coalesce((point->>'reliable')::boolean,false) OR point->>'meters' IS NULL OR (point->>'old_worker')::uuid IS DISTINCT FROM worker THEN RETURN jsonb_build_object('review',true,'reason','uncertain_boundary','segments','[]'::jsonb);END IF;
  curr:=(point->>'meters')::numeric;curr_time:=(point->>'active_seconds')::bigint;
  IF curr::text IN ('NaN','Infinity','-Infinity') OR curr<prev OR curr>p_total THEN RETURN jsonb_build_object('review',true,'reason','invalid_boundary','segments','[]'::jsonb);END IF;
  IF curr_time IS NULL OR curr_time<prev_time OR curr_time>p_active THEN valid_time:=false;END IF;
  out:=out||jsonb_build_array(jsonb_build_object('worker_id',worker,'from_m',prev,'to_m',curr,'meters',curr-prev,'active_seconds',CASE WHEN valid_time THEN curr_time-prev_time END,'boundary_at',point->>'at'));
  prev:=curr;prev_time:=curr_time;worker:=(point->>'new_worker')::uuid;
 END LOOP;
 out:=out||jsonb_build_array(jsonb_build_object('worker_id',worker,'from_m',prev,'to_m',p_total,'meters',p_total-prev,'active_seconds',CASE WHEN valid_time THEN p_active-prev_time END));
 IF NOT valid_time THEN SELECT jsonb_agg(value||jsonb_build_object('active_seconds',NULL) ORDER BY ordinality) INTO out FROM jsonb_array_elements(out) WITH ORDINALITY;END IF;
 RETURN jsonb_build_object('review',false,'segments',out);
END $fn$;
REVOKE ALL ON FUNCTION nexus_station_private.split_run(numeric,bigint,uuid,jsonb) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION nexus_station_private.run_segments(p_run uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE r public.dtf_print_runs;first_worker uuid;pts jsonb;res jsonb;total numeric;secs bigint;good numeric;quality_known boolean;quality_review boolean;items jsonb;
BEGIN
 SELECT * INTO r FROM public.dtf_print_runs WHERE id=p_run;
 IF r.id IS NULL OR r.integrity_dismissed_at IS NOT NULL OR r.integrity_superseded_by IS NOT NULL OR r.started_at IS NULL OR r.ended_at IS NULL THEN RETURN NULL;END IF;
 -- Only the paired-era runs or runs crossing a recorded handover use the new model.
 IF NOT EXISTS(SELECT 1 FROM nexus_station_private.devices d WHERE d.machine_id=r.machine_id AND d.paired_at<=r.started_at) AND NOT EXISTS(SELECT 1 FROM nexus_station_private.handover_boundaries b WHERE b.machine_id=r.machine_id AND b.at BETWEEN r.started_at AND r.ended_at) THEN RETURN NULL;END IF;
 IF r.needs_review OR r.reported_m IS NULL OR r.reported_m<=0 OR r.outcome NOT IN ('completed','cancelled','failed') THEN RETURN jsonb_build_object('review',true,'reason','run_review','segments','[]'::jsonb);END IF;
 total:=r.reported_m;
 -- Use reported physical meters for attribution; never invent a missing 5% as a measured worker contribution.
 IF r.raw->>'completion_threshold_pct'='95' AND (r.raw->>'measured_m') ~ '^[0-9]+([.][0-9]+)?$' THEN total:=least(total,(r.raw->>'measured_m')::numeric);END IF;
 IF r.raw->>'timing_basis'='observed_printing_samples' AND (r.raw->>'active_seconds') ~ '^[0-9]{1,8}$' THEN secs:=(r.raw->>'active_seconds')::bigint;END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('old_worker',b.old_worker,'new_worker',b.new_worker,'meters',b.meters,'active_seconds',b.active_seconds,'at',b.at,'reliable',b.reliable AND b.run_key=r.run_key) ORDER BY b.at,b.id),'[]'::jsonb) INTO pts
 FROM nexus_station_private.handover_boundaries b WHERE b.machine_id=r.machine_id AND b.at>r.started_at AND b.at<r.ended_at;
 IF jsonb_array_length(pts)>0 THEN first_worker:=(pts->0->>'old_worker')::uuid;
 ELSE SELECT h.operator_id INTO first_worker FROM public.dtf_machine_handover h WHERE h.machine_id=r.machine_id AND h.started_at<=r.started_at AND (h.ended_at IS NULL OR h.ended_at>=r.ended_at) ORDER BY h.started_at DESC LIMIT 1;END IF;
 res:=nexus_station_private.split_run(total,secs,first_worker,pts);
 IF coalesce((res->>'review')::boolean,true) THEN RETURN res||jsonb_build_object('physical_m',total,'unallocated_m',total);END IF;
 SELECT a.accepted_m INTO good FROM nexus_quality_private.assessments a WHERE a.run_id=r.id AND a.reported_m=r.reported_m;
 quality_known:=good IS NOT NULL OR r.outcome='completed';IF good IS NULL AND r.outcome='completed' THEN good:=r.reported_m;END IF;
 quality_review:=quality_known AND good>0 AND good<r.reported_m AND jsonb_array_length(res->'segments')>1;
 SELECT jsonb_agg(value||jsonb_build_object('accepted_m',CASE WHEN NOT quality_known OR quality_review THEN NULL WHEN good=0 THEN 0 WHEN good>=r.reported_m THEN (value->>'meters')::numeric ELSE least(good,total) END,
 'waste_m',CASE WHEN NOT quality_known OR quality_review THEN NULL WHEN good=0 THEN (value->>'meters')::numeric WHEN good>=r.reported_m THEN 0 ELSE total-least(good,total) END) ORDER BY ordinality) INTO items FROM jsonb_array_elements(res->'segments') WITH ORDINALITY;
 RETURN res||jsonb_build_object('segments',items,'physical_m',total,'credit_difference_m',greatest(r.reported_m-total,0),'quality_pending',NOT quality_known,'quality_review',quality_review,'unallocated_m',coalesce((SELECT sum((v->>'meters')::numeric) FROM jsonb_array_elements(items) v WHERE v->>'worker_id' IS NULL),0));
END $fn$;
REVOKE ALL ON FUNCTION nexus_station_private.run_segments(uuid) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.dtf_switch_production(p_days integer DEFAULT 7)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $fn$
DECLARE role_name text:=public.dtf_my_role()::text;result jsonb;
BEGIN
 IF auth.uid() IS NULL OR role_name NOT IN ('admin','manager','printer') OR p_days IS NULL OR p_days NOT BETWEEN 1 AND 30 THEN RAISE EXCEPTION 'غير مسموح' USING ERRCODE='42501';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.ended_at DESC),'[]'::jsonb) INTO result FROM (
 SELECT r.id,r.machine_id,r.job_name,r.order_id,o.code order_code,r.outcome,r.reported_m,r.started_at,r.ended_at,m.name machine_name,
 CASE WHEN role_name IN ('admin','manager') THEN q.parts ELSE q.parts||jsonb_build_object('segments',coalesce((SELECT jsonb_agg(v) FROM jsonb_array_elements(q.parts->'segments') v WHERE v->>'worker_id'=auth.uid()::text),'[]'::jsonb)) END allocation
 FROM public.dtf_print_runs r JOIN public.dtf_machines m ON m.id=r.machine_id LEFT JOIN public.dtf_orders o ON o.id=r.order_id
 CROSS JOIN LATERAL (SELECT nexus_station_private.run_segments(r.id) parts) q
 WHERE r.ended_at>=((now() AT TIME ZONE 'Africa/Algiers')::date-(p_days-1))::timestamp AT TIME ZONE 'Africa/Algiers'
 AND r.integrity_dismissed_at IS NULL AND r.integrity_superseded_by IS NULL
 AND q.parts IS NOT NULL AND (role_name IN ('admin','manager') OR EXISTS(SELECT 1 FROM jsonb_array_elements(q.parts->'segments') v WHERE v->>'worker_id'=auth.uid()::text))
 ORDER BY r.ended_at DESC LIMIT 1000)s;
 RETURN result;
END $fn$;
REVOKE ALL ON FUNCTION public.dtf_switch_production(integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.dtf_switch_production(integer) TO authenticated;
-- A cancellation is assessed by the last responsible operator, not invariably the person who began the job.
CREATE OR REPLACE FUNCTION nexus_quality_private.quality_worker(p_run uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT CASE WHEN EXISTS(SELECT 1 FROM nexus_station_private.handover_boundaries b WHERE b.machine_id=r.machine_id AND b.at>r.started_at AND b.at<r.ended_at)
 THEN (SELECT b.new_worker FROM nexus_station_private.handover_boundaries b WHERE b.machine_id=r.machine_id AND b.at>r.started_at AND b.at<r.ended_at ORDER BY b.at DESC,b.id DESC LIMIT 1)
 ELSE coalesce((SELECT w.worker_id FROM nexus_station_private.run_owner w WHERE w.run_id=r.id),(SELECT h.operator_id FROM public.dtf_machine_handover h WHERE h.machine_id=r.machine_id AND h.started_at<=r.started_at AND (h.ended_at IS NULL OR h.ended_at>=r.ended_at) ORDER BY h.started_at DESC LIMIT 1)) END
 FROM public.dtf_print_runs r WHERE r.id=p_run
$fn$;
REVOKE ALL ON FUNCTION nexus_quality_private.quality_worker(uuid) FROM PUBLIC,anon,authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
