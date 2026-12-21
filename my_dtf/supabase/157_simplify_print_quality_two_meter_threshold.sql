-- Simplify quality classification without changing PrintExp collection or stock deductions.
-- Only confirmed terminal cancellations/failures from industrial readers under 2 m are automatic waste.
CREATE OR REPLACE FUNCTION nexus_quality_private.short_cancel_auto_waste(p_source text,p_outcome text,p_reported numeric)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $fn$
 SELECT coalesce(p_source in ('printexp','printermanager') AND p_outcome in ('cancelled','failed')
 AND p_reported>=0 AND p_reported<2 AND p_reported::text NOT IN ('NaN','Infinity','-Infinity'),false)
$fn$;
REVOKE ALL ON FUNCTION nexus_quality_private.short_cancel_auto_waste(text,text,numeric) FROM PUBLIC,anon,authenticated;
DO $patch$
DECLARE d text; v text; k text;
BEGIN
 -- Keep the original measurements, accepted assessments, 95% evidence and integrity review.
 SELECT pg_get_functiondef('nexus_quality_private.production_progress(uuid)'::regprocedure) INTO d;
 v:=replace(d,$a$(r.outcome<>'completed' and a.run_id is null)$a$,$b$(r.outcome<>'completed' and a.run_id is null and not nexus_quality_private.short_cancel_auto_waste(r.source::text,r.outcome::text,r.reported_m))$b$);
 IF v=d THEN RAISE EXCEPTION 'Unexpected production_progress definition'; END IF; EXECUTE v;
 SELECT pg_get_functiondef('nexus_quality_private.recovery_state(uuid)'::regprocedure) INTO d;
 v:=replace(d,$a$(a.run_id is null and r.outcome<>'completed')$a$,$b$(a.run_id is null and r.outcome<>'completed' and not nexus_quality_private.short_cancel_auto_waste(r.source::text,r.outcome::text,r.reported_m))$b$);
 IF v=d THEN RAISE EXCEPTION 'Unexpected recovery_state definition'; END IF; EXECUTE v;
 SELECT pg_get_functiondef('public.dtf_pending_cancel_assessments()'::regprocedure) INTO d;
 v:=replace(d,$a$AND r.reported_m>0 AND r.reported_m::text$a$,$b$AND r.reported_m>=2 AND r.reported_m::text$b$);
 IF v=d THEN RAISE EXCEPTION 'Unexpected pending assessment definition'; END IF; EXECUTE v;
 SELECT pg_get_functiondef('public.dtf_quality_runs(date,date,uuid,timestamptz)'::regprocedure) INTO d;
 v:=replace(d,$a$a.accepted_m,
 case when a.run_id is not null then a.reported_m-a.accepted_m end waste_m,
 case when a.run_id is not null and r.planned_m is not null then greatest(r.planned_m-a.accepted_m,0) end remaining_m,a.reason,a.at assessed_at$a$,$b$coalesce(a.accepted_m,qa.automatic_m) accepted_m,
 case when a.run_id is not null then a.reported_m-a.accepted_m when qa.automatic_m is not null then r.reported_m-qa.automatic_m end waste_m,
 case when r.planned_m is not null and coalesce(a.accepted_m,qa.automatic_m) is not null then greatest(r.planned_m-coalesce(a.accepted_m,qa.automatic_m),0) end remaining_m,
 coalesce(a.reason,case when qa.automatic_m is not null then case when r.outcome='completed' then 'صالحة تلقائياً — طباعة مكتملة' else 'تالفة تلقائياً — أقل من مترين' end end) reason,a.at assessed_at,
 (a.run_id is null and qa.automatic_m is not null) automatic_quality,
 (a.run_id is null and qa.automatic_m is null and not coalesce(r.needs_review,true) and r.outcome in ('cancelled','failed')) requires_quality_assessment$b$);
 IF v=d THEN RAISE EXCEPTION 'Unexpected quality result columns'; END IF; d:=v;
 v:=replace(d,$a$left join nexus_quality_private.assessments a on a.run_id=r.id$a$,$b$left join nexus_quality_private.assessments a on a.run_id=r.id
 left join lateral (select case when not coalesce(r.needs_review,true) and r.reported_m::text not in ('NaN','Infinity','-Infinity') then
 case when r.outcome='completed' then r.reported_m when nexus_quality_private.short_cancel_auto_waste(r.source::text,r.outcome::text,r.reported_m) then 0::numeric end end automatic_m) qa on true$b$);
 IF v=d THEN RAISE EXCEPTION 'Unexpected quality result joins'; END IF; EXECUTE v;
 SELECT pg_get_functiondef('public.dtf_quality_assess(uuid,numeric,text,uuid)'::regprocedure) INTO d;
 -- Keep auth, shift, worker, lock, live-run and stock protections intact.
 v:=replace(d,$a$perform public.dtf_require_shift();
 if p_request$a$,$b$perform public.dtf_require_shift();
 if length(trim(coalesce(p_reason,'')))=0 then
   p_reason:=case when p_accepted=0 then 'الجزء المطبوع تالف بالكامل' when p_accepted=r.reported_m then 'الجزء المطبوع صالح بالكامل' else 'الجزء المطبوع صالح جزئياً' end;
 end if;
 if p_request$b$);
 IF v=d THEN RAISE EXCEPTION 'Unexpected assessment validation'; END IF; d:=v;
 -- Old apps may still submit an obsolete evaluation dialog. Do not modify automatically classified runs.
 v:=replace(d,$a$perform nexus_quality_private.classify_cancel_stock(r.id,p_accepted);$a$,$b$if not coalesce(r.needs_review,true) and (r.outcome='completed' or nexus_quality_private.short_cancel_auto_waste(r.source::text,r.outcome::text,r.reported_m)) then
  return jsonb_build_object('run_id',r.id,'reported_m',r.reported_m,'accepted_m',case when r.outcome='completed' then r.reported_m else 0 end,'automatic_quality',true);
 end if;
 perform nexus_quality_private.classify_cancel_stock(r.id,p_accepted);$b$);
 IF v=d THEN RAISE EXCEPTION 'Unexpected assessment write'; END IF; EXECUTE v;
 -- Boundary tests; a failure rolls back the migration.
 IF NOT nexus_quality_private.short_cancel_auto_waste('printexp','cancelled',0)
 OR NOT nexus_quality_private.short_cancel_auto_waste('printexp','cancelled',1.999)
 OR nexus_quality_private.short_cancel_auto_waste('printexp','cancelled',2)
 OR nexus_quality_private.short_cancel_auto_waste('printermanager','cancelled',2.001)
 OR nexus_quality_private.short_cancel_auto_waste('printexp','completed',1)
 OR nexus_quality_private.short_cancel_auto_waste('printexp','unknown',1)
 OR nexus_quality_private.short_cancel_auto_waste('printexp','cancelled',NULL)
 OR nexus_quality_private.short_cancel_auto_waste('printexp','cancelled','NaN'::numeric)
 THEN RAISE EXCEPTION 'Quality boundary tests failed'; END IF;
END $patch$;
