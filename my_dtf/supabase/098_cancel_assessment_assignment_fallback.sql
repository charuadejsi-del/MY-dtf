BEGIN;

CREATE OR REPLACE FUNCTION nexus_quality_private.quality_worker(p_run uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT coalesce((SELECT w.worker_id FROM nexus_station_private.run_owner w WHERE w.run_id=r.id),
 (SELECT h.operator_id FROM public.dtf_machine_handover h
   WHERE h.machine_id=r.machine_id AND h.started_at<=r.started_at AND (h.ended_at IS NULL OR h.ended_at>=r.ended_at)
   ORDER BY h.started_at DESC LIMIT 1))
 FROM public.dtf_print_runs r WHERE r.id=p_run
$fn$;
REVOKE ALL ON FUNCTION nexus_quality_private.quality_worker(uuid) FROM PUBLIC,anon,authenticated;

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
 WHERE nexus_quality_private.quality_worker(r.id)=auth.uid() AND r.source='printexp' AND r.outcome IN ('cancelled','failed') AND r.ended_at IS NOT NULL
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
 if role_name='printer' and not (public.dtf_industrial_machine_access(r.machine_id) and coalesce(nexus_quality_private.quality_worker(r.id)=auth.uid(),false)) then raise exception 'ليست طبعتك' using errcode='42501';end if;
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
CREATE OR REPLACE FUNCTION public.dtf_quality_runs(p_from date, p_to date, p_machine uuid DEFAULT NULL::uuid, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare role_name text; result jsonb;
begin
 role_name:=public.dtf_my_role()::text;
 if auth.uid() is null or not coalesce(role_name in ('admin','manager','printer'),false) then raise exception 'غير مسموح' using errcode='42501';end if;
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>92 then raise exception 'الفترة غير صحيحة';end if;
 select coalesce(jsonb_agg(to_jsonb(s) order by s.created_at desc,s.id),'[]') into result from (
 select r.id,r.job_name,r.machine_id,m.name machine_name,r.outcome,r.planned_m,r.reported_m,r.deducted_m,r.counted_in_stock,r.needs_review,r.created_at,o.code order_code,nexus_quality_private.quality_worker(r.id) worker_id,p.full_name worker_name,a.accepted_m,
 case when a.run_id is not null then a.reported_m-a.accepted_m end waste_m,
 case when a.run_id is not null and r.planned_m is not null then greatest(r.planned_m-a.accepted_m,0) end remaining_m,a.reason,a.at assessed_at,r.order_id,o.status::text order_status,
 j.job_id recovery_job_id,j.job_key recovery_job,j.target_m recovery_target_m,j.accepted_m recovery_accepted_m,j.remaining_m recovery_remaining_m,j.pending recovery_pending,j.ready recovery_ready,
 case when j.job_id is not null then nexus_quality_private.order_ready(r.order_id) end recovery_all_ready,
 case when j.job_id is null and o.status in ('ready_to_print','printing') and nexus_quality_private.can_manage(r.order_id) then
   coalesce((select jsonb_agg(jsonb_build_object('job_id',s.job_id,'job_key',s.job_key,'remaining_m',s.remaining_m)) from nexus_quality_private.recovery_state(r.order_id) s
     join public.dtf_print_runs root on root.id=s.root_run_id where root.created_at<=r.created_at and not s.ready),'[]'::jsonb)
 else '[]'::jsonb end recovery_candidates
 from public.dtf_print_runs r
 left join public.dtf_profiles p on p.id=nexus_quality_private.quality_worker(r.id)
 left join public.dtf_machines m on m.id=r.machine_id
 left join public.dtf_orders o on o.id=r.order_id
 left join nexus_quality_private.assessments a on a.run_id=r.id
 left join nexus_quality_private.recovery_attempts l on l.run_id=r.id
 left join lateral nexus_quality_private.recovery_state(r.order_id) j on j.job_id=l.job_id
 where r.integrity_superseded_by is null and r.integrity_dismissed_at is null and r.reported_m>0 and r.ended_at is not null and r.outcome in ('completed','cancelled','failed')
 and r.created_at>=p_from::timestamp at time zone 'Africa/Algiers' and r.created_at<(p_to+1)::timestamp at time zone 'Africa/Algiers'
 and (p_machine is null or r.machine_id=p_machine) and (p_before is null or r.created_at<p_before)
 and (role_name in ('admin','manager') or (nexus_quality_private.quality_worker(r.id)=auth.uid() and public.dtf_industrial_machine_access(r.machine_id)))
 order by r.created_at desc,r.id limit 200
 )s;
 return result;
end$function$
;
CREATE OR REPLACE FUNCTION public.dtf_start_printing(p_order uuid, p_machine uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare m numeric; mid uuid := p_machine; ms dtf_machine_status; o dtf_orders; svc text;
begin
  perform dtf_require_shift();
  if dtf_my_role() is null or dtf_my_role() not in ('admin', 'manager', 'printer') then raise exception 'خاص بالطابع'; end if;
  select * into o from dtf_orders where id=p_order for update;
  if o.needs_confirmation then raise exception 'هذه الطلبية تحتاج تأكيداً قبل الطباعة'; end if;
  if o.id is null or o.status<>'ready_to_print' then raise exception 'هذه الطلبية أخذها طابع آخر أو لم تعد جاهزة للطباعة'; end if;
  if dtf_my_role()='printer' then
    if mid is null then select id into mid from dtf_machines where active and assigned_operator_id=auth.uid() and service_id=o.service_id; end if;
    perform dtf_industrial_require_machine(mid);
  end if;
  if mid is null then
    select id into mid from dtf_machines where active and service_id=o.service_id and (o.machine_id is null or id=o.machine_id) and status not in ('down', 'maintenance') order by code limit 1;
    if (select count(*) from dtf_machines where active and service_id=o.service_id and (o.machine_id is null or id=o.machine_id) and status not in ('down', 'maintenance')) > 1 then
      raise exception 'اختر الآلة التي ستطبع عليها';
    end if;
  end if;
  if mid is null then raise exception 'لا توجد آلة جاهزة. أضف آلة من صفحة «الآلات» أو غيّر حالتها.'; end if;
  perform dtf_industrial_require_machine(mid);
  select status,service_id into ms,svc from dtf_machines where id = mid and active;
  if ms is null then raise exception 'الآلة غير موجودة'; end if;
  if svc is distinct from o.service_id then raise exception 'هذه الآلة لا تطابق خدمة الطلبية'; end if;
  if o.machine_id is not null and o.machine_id<>mid then raise exception 'الطلبية مرتبطة بآلة أخرى'; end if;
  if o.order_type='products' and coalesce(o.billed_meters,0)<=0 and not dtf_printexp_counts(mid) then raise exception 'أدخل طول الطباعة الفعلي من محطة الطباعة قبل البدء'; end if;
  if exists(select 1 from public.dtf_print_runs r where r.order_id=o.id and r.ended_at is not null and r.outcome in ('cancelled','failed') and r.reported_m>0 and r.integrity_superseded_by is null and r.integrity_dismissed_at is null and not exists(select 1 from nexus_quality_private.assessments a where a.run_id=r.id)) then
    raise exception 'قيّم الجزء الصالح من الطبعة الملغاة قبل استئناف هذه الطلبية';
  end if;
  if ms in ('down', 'maintenance') then raise exception 'هذه الآلة في عطل أو صيانة'; end if;
  update dtf_orders
     set status = 'printing', machine_id = mid, print_started_at = now(),
         printer_id = case when dtf_my_role() = 'printer' then auth.uid() else printer_id end
   where id = p_order and status = 'ready_to_print'
     and (machine_id is null or machine_id=mid) and service_id=svc
     and (dtf_is_staff_admin() or (printer_id is null or printer_id = auth.uid()))
  returning billed_meters into m;
  if not found then raise exception 'هذه الطلبية أخذها طابع آخر أو لم تعد جاهزة للطباعة'; end if;
  update dtf_machines set status = 'running', status_note = null,
    status_since = case when status = 'running' then status_since else now() end
  where id = mid;
  if ms <> 'running' then
    insert into dtf_machine_events (machine_id, kind, from_status, to_status, actor_id) values (mid, 'status', ms, 'running', auth.uid());
  end if;
  if not dtf_printexp_counts(mid) then
    perform dtf_consume_film(m, 'print', p_order, null, mid);
  end if;
end $function$
;
NOTIFY pgrst,'reload schema';
COMMIT;
