BEGIN;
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
       case when a.run_id is not null then a.accepted_m when r.outcome='completed' then case when r.source='printermanager' and r.raw->>'completion_evidence'='printermanager_history' and r.raw->>'completion_threshold_pct'='95' and r.reported_m>0 and r.planned_m>0 and r.reported_m>=r.planned_m*0.95 and coalesce(r.raw->>'explicit_cancel','false')='false' then greatest(r.reported_m,r.planned_m) else r.reported_m end else 0 end else 0 end),0) accepted,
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
CREATE OR REPLACE FUNCTION nexus_quality_private.recovery_state(p_order uuid)
 RETURNS TABLE(job_id uuid, root_run_id uuid, job_key text, target_m numeric, accepted_m numeric, remaining_m numeric, pending integer, ready boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select j.id,j.root_run_id,j.job_key,j.target_m,
   case when j.target_m is null then s.accepted else least(s.accepted,j.target_m) end,
   case when j.target_m is not null then greatest(j.target_m-s.accepted,0) end,
   s.pending,
   coalesce(j.target_m is not null and s.accepted>=j.target_m and s.pending=0,false)
 from nexus_quality_private.recovery_jobs j
 cross join lateral (
   select coalesce(sum(case when a.run_id is not null then a.accepted_m when r.outcome='completed' then case when r.source='printermanager' and r.raw->>'completion_evidence'='printermanager_history' and r.raw->>'completion_threshold_pct'='95' and r.reported_m>0 and r.planned_m>0 and r.reported_m>=r.planned_m*0.95 and coalesce(r.raw->>'explicit_cancel','false')='false' then greatest(r.reported_m,r.planned_m) else r.reported_m end else 0 end) filter(where not coalesce(r.needs_review,true)),0) accepted,
     count(*) filter(where (a.run_id is null and r.outcome<>'completed') or coalesce(r.needs_review,true))::integer pending
   from nexus_quality_private.recovery_attempts l
   join public.dtf_print_runs r on r.id=l.run_id
   left join nexus_quality_private.assessments a on a.run_id=r.id and a.reported_m=r.reported_m
   where l.job_id=j.id and r.order_id=j.order_id and r.integrity_superseded_by is null and r.integrity_dismissed_at is null
     and r.ended_at is not null and r.outcome in ('completed','cancelled','failed') and r.reported_m>0
 )s where j.order_id=p_order
$function$
;
COMMIT;
