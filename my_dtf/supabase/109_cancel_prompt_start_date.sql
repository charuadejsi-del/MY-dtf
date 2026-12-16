BEGIN;
-- Automatic cancellation prompts start on 10 Dec 2026 (Algiers time).
-- Old records remain available in quality history; order-specific recovery rules are unchanged.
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
 -- Permanent rollout boundary: actual end of print, never the date of a late import.
 AND r.ended_at >= (timestamp '2026-12-10 00:00:00' AT TIME ZONE 'Africa/Algiers')
 -- An apparently cancelled run which is still being read must not be assessed as a real stop.
 AND NOT EXISTS(SELECT 1 FROM public.dtf_machine_live l WHERE l.machine_id=r.machine_id AND l.printer_key=r.printer_key AND l.job_name=r.job_name AND l.activity IN ('printing','paused') AND l.read_at>=now()-interval '45 seconds' AND (l.live_run_key=r.run_key OR (l.read_at>r.ended_at AND l.printed_m>=r.reported_m)))
 ORDER BY r.created_at,r.id LIMIT 25
 )s;
 RETURN result;
END $function$

;
REVOKE ALL ON FUNCTION public.dtf_pending_cancel_assessments() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.dtf_pending_cancel_assessments() TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;