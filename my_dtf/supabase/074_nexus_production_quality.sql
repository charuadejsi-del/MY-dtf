-- 074: downstream production completion only; do not change telemetry or stock.
CREATE OR REPLACE FUNCTION public.dtf_order_printed_files(p_order uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select count(distinct lower(trim(job_name)))::int from dtf_print_runs
  where order_id = p_order and outcome = 'completed' and integrity_superseded_by is null and integrity_dismissed_at is null and not needs_review and coalesce(reported_m, 0) > 0
$function$;
CREATE OR REPLACE FUNCTION public.dtf_run_order_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare oid uuid; o dtf_orders; p record; mname text; cm numeric;
begin
  if new.outcome not in ('completed', 'cancelled', 'failed') or new.machine_id is null then return null; end if;
  oid := dtf_job_order(new.printer_key, new.job_name);
  if oid is null then return null; end if;
  select * into o from dtf_orders where id = oid for update;
  if not exists(select 1 from dtf_machines where id=new.machine_id and service_id=o.service_id) or (o.machine_id is not null and o.machine_id<>new.machine_id) then return null; end if;
  select name into mname from dtf_machines where id = new.machine_id;
  if new.outcome = 'completed' then
    if o.status = 'ready_to_print' then if not dtf_auto_start(oid, new.machine_id, new.printer_key, new.job_name, true) then return null; end if; select * into o from dtf_orders where id = oid; end if;
    if o.machine_id is distinct from new.machine_id then return null; end if;
    update dtf_print_runs set order_id=oid where id=new.id and order_id is null;
    if coalesce(new.reported_m, 0) <= 0 or new.needs_review or new.integrity_superseded_by is not null or new.integrity_dismissed_at is not null then return null; end if;
    -- A multi-file order requires the operator's explicit full-production confirmation.
    -- Keep the existing collector, raw measurements and stock accounting untouched.
    if dtf_order_expected_files(oid)>1 then
      if o.status='printing' then
        insert into dtf_order_events(order_id,actor_id,from_status,to_status,note) values(oid,auth.uid(),o.status,o.status,'ملف مطبوع — تأكيد جميع الملفات قبل الإنهاء: '||left(coalesce(new.job_name,''),120));
      end if;
      return null;
    end if;
    if o.status = 'printing' then
      cm := round(new.reported_m * 100, 1);
    elsif o.status in ('printed', 'ready_pickup') and o.print_finished_at is not null then
      cm := round(coalesce(o.final_length_cm, 0) + new.reported_m * 100, 1);
    else
      return null;
    end if;
    select * into p from dtf_price(cm, o.client_id, o.service_id);
    update dtf_orders set final_length_cm = cm, billed_meters = p.billed_meters, print_amount = p.print_amount, price_per_meter = p.price_per_meter,
           status = case when status = 'printing' then (case when delivery_mode = 'pickup' then 'ready_pickup' else 'printed' end)::dtf_order_status else status end,
           print_finished_at = coalesce(case when status = 'printing' then now() end, print_finished_at)
     where id = oid;
    insert into dtf_order_events (order_id, actor_id, from_status, to_status, note)
    values (oid, auth.uid(), o.status, (select status from dtf_orders where id = oid),
            'انتهت الطباعة في PrintExp — ' || coalesce(mname, '') || ' · ' || round(new.reported_m, 2) || ' م' ||
            case when o.status <> 'printing' then ' (ملف إضافي)' else '' end);
    if not exists (select 1 from dtf_orders where machine_id = new.machine_id and status = 'printing') then
      update dtf_machines set status = 'idle', status_since = now() where id = new.machine_id and status = 'running';
    end if;
  else
    if o.status <> 'printing' or o.machine_id is distinct from new.machine_id then return null; end if;
    update dtf_print_runs set order_id=oid where id=new.id and order_id is null;
    update dtf_orders set status = 'ready_to_print', print_started_at = null where id = oid;
    insert into dtf_order_events (order_id, actor_id, from_status, to_status, note)
    values (oid, auth.uid(), 'printing', 'ready_to_print',
            case new.outcome when 'cancelled' then 'أُلغيت الطبعة في PrintExp' else 'فشلت الطبعة في PrintExp' end ||
            ' — هدر ' || round(coalesce(new.reported_m, 0), 2) || ' م · ' || coalesce(mname, ''));
    update dtf_printexp_links set order_id = order_id where false;
    if not exists (select 1 from dtf_orders where machine_id = new.machine_id and status = 'printing') then
      update dtf_machines set status = 'idle', status_since = now() where id = new.machine_id and status = 'running';
    end if;
  end if;
  return null;
exception when others then raise warning 'PrintExp order update failed: %', sqlerrm; return null;
end $function$;
CREATE OR REPLACE FUNCTION public.dtf_slip_due_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare oid uuid;
begin
  if new.outcome <> 'completed' or new.machine_id is null or new.needs_review or new.integrity_dismissed_at is not null or new.integrity_superseded_by is not null then return null; end if;
  select order_id into oid from dtf_print_runs where id = new.id;
  oid := coalesce(oid, dtf_job_order(new.printer_key, new.job_name));
  if oid is null then return null; end if;
  if dtf_order_printed_files(oid) >= dtf_order_expected_files(oid) then
    update dtf_orders set slip_due_at = now(), slip_machine_id = new.machine_id
     where id = oid and slip_due_at is null and slip_printed_at is null
       and status in ('printed', 'ready_pickup') and print_finished_at is not null;
  end if;
  return null;
exception when others then raise warning 'slip due failed: %', sqlerrm; return null;
end $function$;
CREATE OR REPLACE FUNCTION public.dtf_finish_printing(p_order uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare mid uuid;
begin
  if dtf_my_role() is null or dtf_my_role() not in ('admin','manager','printer') then raise exception 'غير مسموح'; end if;
  perform dtf_require_shift();
  if dtf_my_role()='printer' then select machine_id into mid from dtf_orders where id=p_order and printer_id=auth.uid(); perform dtf_industrial_require_machine(mid); end if;
  update dtf_orders set print_finished_at = now(),
    status = case when delivery_mode = 'pickup' then 'ready_pickup'::dtf_order_status else 'printed'::dtf_order_status end
  where id = p_order and status = 'printing' and (printer_id = auth.uid() or dtf_is_staff_admin())
  returning machine_id into mid;
  if not found then raise exception 'هذه الطلبية ليست في الطباعة باسمك'; end if;
  -- The existing explicit operator confirmation means all physical files are finished.
  update dtf_orders set slip_due_at=coalesce(slip_due_at,now()),slip_machine_id=coalesce(slip_machine_id,mid)
    where id=p_order and status in ('printed','ready_pickup') and slip_printed_at is null and mid is not null;
  if mid is not null and not exists (select 1 from dtf_orders where machine_id = mid and status = 'printing') then
    update dtf_machines set status = 'idle', status_since = now() where id = mid and status = 'running';
    insert into dtf_machine_events (machine_id, kind, from_status, to_status, actor_id) values (mid, 'status', 'running', 'idle', auth.uid());
  end if;
end $function$;
-- Immutable quality assessment: partition the already reported physical length.
create schema nexus_quality_private;
revoke all on schema nexus_quality_private from public,anon,authenticated;
create table nexus_quality_private.assessments(
 run_id uuid primary key references public.dtf_print_runs(id),
 request_id uuid not null unique, actor uuid not null, at timestamptz not null default clock_timestamp(),
 reported_m numeric not null check(reported_m>0), accepted_m numeric not null check(accepted_m>=0 and accepted_m<=reported_m),
 reason text not null check(length(reason) between 3 and 450)
);
alter table nexus_quality_private.assessments enable row level security;
revoke all on nexus_quality_private.assessments from public,anon,authenticated;
create function public.dtf_quality_assess(p_run uuid,p_accepted numeric,p_reason text,p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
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
 insert into nexus_quality_private.assessments(run_id,request_id,actor,reported_m,accepted_m,reason) values(p_run,p_request,auth.uid(),r.reported_m,p_accepted,trim(p_reason)) returning * into a;
 return to_jsonb(a);
end$$;
create function public.dtf_quality_runs(p_from date,p_to date,p_machine uuid default null,p_before timestamptz default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare role_name text; result jsonb;
begin
 role_name:=public.dtf_my_role()::text;
 if auth.uid() is null or not coalesce(role_name in ('admin','manager','printer'),false) then raise exception 'غير مسموح' using errcode='42501';end if;
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>92 then raise exception 'الفترة غير صحيحة';end if;
 select coalesce(jsonb_agg(to_jsonb(s) order by s.created_at desc,s.id),'[]') into result from (
 select r.id,r.job_name,r.machine_id,m.name machine_name,r.outcome,r.planned_m,r.reported_m,r.deducted_m,r.counted_in_stock,r.needs_review,r.created_at,o.code order_code,w.worker_id,p.full_name worker_name,a.accepted_m,
 case when a.run_id is not null then a.reported_m-a.accepted_m end waste_m,
 case when a.run_id is not null and r.planned_m is not null then greatest(r.planned_m-a.accepted_m,0) end remaining_m,a.reason,a.at assessed_at
 from public.dtf_print_runs r
 left join nexus_station_private.run_owner w on w.run_id=r.id
 left join public.dtf_profiles p on p.id=w.worker_id
 left join public.dtf_machines m on m.id=r.machine_id
 left join public.dtf_orders o on o.id=r.order_id
 left join nexus_quality_private.assessments a on a.run_id=r.id
 where r.integrity_superseded_by is null and r.integrity_dismissed_at is null and r.reported_m>0 and r.ended_at is not null and r.outcome in ('completed','cancelled','failed')
 and r.created_at>=p_from::timestamp at time zone 'Africa/Algiers' and r.created_at<(p_to+1)::timestamp at time zone 'Africa/Algiers'
 and (p_machine is null or r.machine_id=p_machine) and (p_before is null or r.created_at<p_before)
 and (role_name in ('admin','manager') or (w.worker_id=auth.uid() and public.dtf_industrial_machine_access(r.machine_id)))
 order by r.created_at desc,r.id limit 200
 )s;
 return result;
end$$;
revoke all on function public.dtf_quality_assess(uuid,numeric,text,uuid),public.dtf_quality_runs(date,date,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.dtf_quality_assess(uuid,numeric,text,uuid),public.dtf_quality_runs(date,date,uuid,timestamptz) to authenticated;
notify pgrst,'reload schema';
