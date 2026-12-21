BEGIN;
CREATE TABLE IF NOT EXISTS nexus_station_private.device_enrollments(machine_id uuid NOT NULL REFERENCES public.dtf_machines(id),enrolled_at timestamptz NOT NULL,revoked_at timestamptz,PRIMARY KEY(machine_id,enrolled_at));
ALTER TABLE nexus_station_private.device_enrollments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON nexus_station_private.device_enrollments FROM PUBLIC,anon,authenticated;
INSERT INTO nexus_station_private.device_enrollments(machine_id,enrolled_at) SELECT machine_id,paired_at FROM nexus_station_private.devices ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION nexus_station_private.enrollment_history() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF TG_OP IN ('UPDATE','DELETE') THEN UPDATE nexus_station_private.device_enrollments SET revoked_at=clock_timestamp() WHERE machine_id=OLD.machine_id AND revoked_at IS NULL;END IF;
 IF TG_OP IN ('INSERT','UPDATE') THEN INSERT INTO nexus_station_private.device_enrollments(machine_id,enrolled_at) VALUES(NEW.machine_id,clock_timestamp()) ON CONFLICT DO NOTHING;RETURN NEW;END IF;
 RETURN OLD;
END $fn$;
REVOKE ALL ON FUNCTION nexus_station_private.enrollment_history() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS nexus_device_enrollment_history ON nexus_station_private.devices;
CREATE TRIGGER nexus_device_enrollment_history AFTER INSERT OR UPDATE OR DELETE ON nexus_station_private.devices FOR EACH ROW EXECUTE FUNCTION nexus_station_private.enrollment_history();
CREATE OR REPLACE FUNCTION nexus_station_private.run_segments(p_run uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE r public.dtf_print_runs;first_worker uuid;pts jsonb;res jsonb;total numeric;secs bigint;good numeric;quality_known boolean;quality_review boolean;items jsonb;
BEGIN
 SELECT * INTO r FROM public.dtf_print_runs WHERE id=p_run;
 IF r.id IS NULL OR r.integrity_dismissed_at IS NOT NULL OR r.integrity_superseded_by IS NOT NULL OR r.started_at IS NULL OR r.ended_at IS NULL THEN RETURN NULL;END IF;
 -- Only the paired-era runs or runs crossing a recorded handover use the new model.
 IF NOT EXISTS(SELECT 1 FROM nexus_station_private.device_enrollments d WHERE d.machine_id=r.machine_id AND d.enrolled_at<r.ended_at AND (d.revoked_at IS NULL OR d.revoked_at>r.started_at)) AND NOT EXISTS(SELECT 1 FROM nexus_station_private.handover_boundaries b WHERE b.machine_id=r.machine_id AND b.at BETWEEN r.started_at AND r.ended_at) THEN RETURN NULL;END IF;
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
END $function$
;
CREATE OR REPLACE FUNCTION public.dtf_switch_production(p_days integer DEFAULT 7)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE role_name text:=public.dtf_my_role()::text;result jsonb;
BEGIN
 IF auth.uid() IS NULL OR coalesce(role_name,'client') NOT IN ('admin','manager','printer') OR p_days IS NULL OR p_days NOT BETWEEN 1 AND 30 THEN RAISE EXCEPTION 'غير مسموح' USING ERRCODE='42501';END IF;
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
END $function$
;
CREATE OR REPLACE FUNCTION public.dtf_staff_stats(p_from date, p_to date)
 RETURNS TABLE(user_id uuid, full_name text, role dtf_role, active boolean, orders_done integer, meters numeric, avg_minutes numeric, issues integer, days_worked integer, hours_worked numeric, late_days integer, forgot_out integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
begin
  if not dtf_is_staff_admin() then raise exception 'Réservé à l''administration'; end if;
  return query
  with ev as (
    select e.order_id, e.to_status, min(e.created_at) as at
    from dtf_order_events e
    where e.created_at >= p_from and e.created_at < p_to + 1
    group by e.order_id, e.to_status
  ),
  design as (
    select o.designer_id as uid, count(*)::int as n, sum(o.billed_meters) as m,
           avg(extract(epoch from (b.at - a.at)) / 60) as mins
    from dtf_orders o join ev a on a.order_id = o.id and a.to_status = 'in_design'
                      join ev b on b.order_id = o.id and b.to_status = 'ready_to_print'
    group by o.designer_id
  ),
  print_legacy as (
    select o.printer_id as uid, count(*)::int as n, sum(o.billed_meters) as m,
           avg(extract(epoch from (b.at - a.at)) / 60) as mins
    from dtf_orders o join ev a on a.order_id = o.id and a.to_status = 'printing'
                      join ev b on b.order_id = o.id and b.to_status in ('printed', 'ready_pickup')
    WHERE NOT EXISTS(SELECT 1 FROM public.dtf_print_runs r JOIN nexus_station_private.device_enrollments d ON d.machine_id=r.machine_id AND d.enrolled_at<r.ended_at AND (d.revoked_at IS NULL OR d.revoked_at>r.started_at) WHERE r.order_id=o.id AND r.integrity_dismissed_at IS NULL AND r.integrity_superseded_by IS NULL)
    group by o.printer_id
  ),
  shared_run_worker AS (
    SELECT r.id,(s->>'worker_id')::uuid uid,sum(coalesce((s->>'accepted_m')::numeric,0)) m,
    CASE WHEN bool_and(s->>'active_seconds' IS NOT NULL) THEN sum((s->>'active_seconds')::numeric)/60 END mins
    FROM public.dtf_print_runs r
    CROSS JOIN LATERAL jsonb_array_elements(nexus_station_private.run_segments(r.id)->'segments') s
    WHERE r.ended_at >= p_from::timestamp AT TIME ZONE 'Africa/Algiers' AND r.ended_at < (p_to+1)::timestamp AT TIME ZONE 'Africa/Algiers'
     AND r.integrity_dismissed_at IS NULL AND r.integrity_superseded_by IS NULL AND s->>'worker_id' IS NOT NULL AND (s->>'meters')::numeric>0
    GROUP BY r.id,(s->>'worker_id')::uuid
  ),
  print_combined AS (
    SELECT uid,n,m,mins FROM print_legacy
    UNION ALL SELECT uid,1,m,mins FROM shared_run_worker
  ),
  print AS (SELECT uid,sum(n)::int n,sum(m) m,sum(mins*n) FILTER(WHERE mins IS NOT NULL)/NULLIF(sum(n) FILTER(WHERE mins IS NOT NULL),0) mins FROM print_combined GROUP BY uid),
  manage as (
    select o.manager_id as uid, count(*)::int as n, sum(o.billed_meters) as m,
           avg(extract(epoch from (b.at - o.created_at)) / 60) as mins
    from dtf_orders o join ev b on b.order_id = o.id and b.to_status in ('in_design', 'rejected')
    group by o.manager_id
  ),
  iss as (
    select x.uid, count(*)::int as n from (
      select designer_id as uid from dtf_issues where created_at >= p_from and created_at < p_to + 1
      union all
      select printer_id from dtf_issues where created_at >= p_from and created_at < p_to + 1
    ) x where x.uid is not null group by x.uid
  ),
  att as (
    select a.user_id as uid, count(distinct a.work_date)::int as d,
           sum(extract(epoch from (coalesce(a.clock_out, now()) - a.clock_in)) / 3600) as h,
           count(*) filter (where (a.clock_in at time zone 'Africa/Algiers')::time > time '08:15')::int as late,
           count(*) filter (where a.auto_closed)::int as forgot
    from dtf_attendance a where a.work_date between p_from and p_to group by a.user_id
  )
  select pr.id, pr.full_name, pr.role, pr.active,
         coalesce(case pr.role when 'designer' then d.n when 'printer' then pt.n else mg.n end, 0),
         coalesce(case pr.role when 'designer' then d.m when 'printer' then pt.m else mg.m end, 0),
         round(coalesce(case pr.role when 'designer' then d.mins when 'printer' then pt.mins else mg.mins end, 0)::numeric, 1),
         coalesce(i.n, 0), coalesce(at.d, 0), round(coalesce(at.h, 0)::numeric, 1),
         coalesce(at.late, 0), coalesce(at.forgot, 0)
  from dtf_profiles pr
  left join design d on d.uid = pr.id
  left join print pt on pt.uid = pr.id
  left join manage mg on mg.uid = pr.id
  left join iss i on i.uid = pr.id
  left join att at on at.uid = pr.id
  where pr.role in ('manager', 'designer', 'printer');
end $function$
;
NOTIFY pgrst,'reload schema';
COMMIT;
