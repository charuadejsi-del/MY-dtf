-- 075: smart recovery. Track physical attempts independently of billing, stock and collector.
-- Only cancellations linked to an active order AFTER this migration activate recovery.
create table nexus_quality_private.recovery_jobs(
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.dtf_orders(id),
 root_run_id uuid not null unique references public.dtf_print_runs(id),
 job_key text not null check(length(job_key)>0),
 target_m numeric check(target_m>0 and target_m::text not in ('NaN','Infinity','-Infinity')),
 created_at timestamptz not null default clock_timestamp(),
 unique(order_id,job_key)
);
create table nexus_quality_private.recovery_attempts(
 run_id uuid primary key references public.dtf_print_runs(id),
 job_id uuid not null references nexus_quality_private.recovery_jobs(id)
);
create index recovery_attempts_job_idx on nexus_quality_private.recovery_attempts(job_id);
alter table nexus_quality_private.recovery_jobs enable row level security;
alter table nexus_quality_private.recovery_attempts enable row level security;
revoke all on nexus_quality_private.recovery_jobs,nexus_quality_private.recovery_attempts from public,anon,authenticated;

-- Each physical attempt has at most one recovery file; do not infer different filenames.
create function nexus_quality_private.register_attempt(p_order uuid,p_run uuid,p_cancel boolean)
returns void language plpgsql security definer set search_path='' as $$
declare r public.dtf_print_runs; j uuid; k text; target numeric;
begin
 select * into r from public.dtf_print_runs where id=p_run and order_id=p_order;
 if r.id is null or r.ended_at is null or r.reported_m is null or r.reported_m<=0
 or r.reported_m::text in ('NaN','Infinity','-Infinity')
 or r.integrity_superseded_by is not null or r.integrity_dismissed_at is not null then return;end if;
 k:=lower(trim(coalesce(r.job_name,'')));
 if k='' then return;end if;
 select id into j from nexus_quality_private.recovery_jobs where order_id=p_order and job_key=k;
 if j is null and p_cancel then
   target:=case when r.planned_m>0 and r.planned_m::text not in ('NaN','Infinity','-Infinity') then r.planned_m end;
   insert into nexus_quality_private.recovery_jobs(order_id,root_run_id,job_key,target_m)
   values(p_order,p_run,k,target) on conflict(order_id,job_key) do nothing;
   select id into j from nexus_quality_private.recovery_jobs where order_id=p_order and job_key=k;
 end if;
 if j is not null then
   insert into nexus_quality_private.recovery_attempts(run_id,job_id) values(p_run,j) on conflict(run_id) do nothing;
 end if;
end$$;

create function nexus_quality_private.recovery_state(p_order uuid)
returns table(job_id uuid,root_run_id uuid,job_key text,target_m numeric,accepted_m numeric,remaining_m numeric,pending integer,ready boolean)
language sql stable security definer set search_path='' as $$
 select j.id,j.root_run_id,j.job_key,j.target_m,
   case when j.target_m is null then s.accepted else least(s.accepted,j.target_m) end,
   case when j.target_m is not null then greatest(j.target_m-s.accepted,0) end,
   s.pending,
   coalesce(j.target_m is not null and s.accepted>=j.target_m and s.pending=0,false)
 from nexus_quality_private.recovery_jobs j
 cross join lateral (
   select coalesce(sum(a.accepted_m) filter(where not coalesce(r.needs_review,true)),0) accepted,
     count(*) filter(where a.run_id is null or coalesce(r.needs_review,true))::integer pending
   from nexus_quality_private.recovery_attempts l
   join public.dtf_print_runs r on r.id=l.run_id
   left join nexus_quality_private.assessments a on a.run_id=r.id and a.reported_m=r.reported_m
   where l.job_id=j.id and r.order_id=j.order_id and r.integrity_superseded_by is null and r.integrity_dismissed_at is null
     and r.ended_at is not null and r.outcome in ('completed','cancelled','failed') and r.reported_m>0
 )s where j.order_id=p_order
$$;
-- Count each recovered file once, and distinct non-recovery completed files separately.
create function nexus_quality_private.order_ready(p_order uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select 1 from nexus_quality_private.recovery_state(p_order) s where not s.ready)
 and (
  (select count(*) from nexus_quality_private.recovery_state(p_order) s where s.ready)
  + (select count(distinct lower(trim(r.job_name))) from public.dtf_print_runs r
     left join nexus_quality_private.recovery_attempts l on l.run_id=r.id
     left join nexus_quality_private.assessments a on a.run_id=r.id
     where r.order_id=p_order and l.run_id is null and r.outcome='completed'
       and r.integrity_superseded_by is null and r.integrity_dismissed_at is null
       and not coalesce(r.needs_review,true) and r.reported_m>0
       and (a.run_id is null or (a.reported_m=r.reported_m and a.accepted_m=r.reported_m))
       and not exists(select 1 from nexus_quality_private.recovery_jobs j where j.order_id=p_order and j.job_key=lower(trim(r.job_name))))
 ) >= coalesce(public.dtf_order_expected_files(p_order),1)
$$;
create function nexus_quality_private.can_manage(p_order uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(auth.uid() is not null and exists(select 1 from public.dtf_orders o where o.id=p_order and
 (public.dtf_my_role() in ('admin','manager') or (public.dtf_my_role()='printer' and o.printer_id=auth.uid() and public.dtf_industrial_machine_access(o.machine_id)))),false)
$$;
revoke all on all functions in schema nexus_quality_private from public,anon,authenticated;

-- Missing target is supplied only once by an authorized worker after measuring the file.
create function public.dtf_recovery_target(p_job uuid,p_target numeric)
returns void language plpgsql security definer set search_path='' as $$
declare j nexus_quality_private.recovery_jobs; o public.dtf_orders;
begin
 select * into j from nexus_quality_private.recovery_jobs where id=p_job;
 if j.id is null or not nexus_quality_private.can_manage(j.order_id) then raise exception 'غير مسموح' using errcode='42501';end if;
 perform public.dtf_require_shift();
 select * into o from public.dtf_orders where id=j.order_id for update;
 if o.status not in ('ready_to_print','printing') then raise exception 'الطلبية مغلقة';end if;
 if p_target is null or p_target::text in ('NaN','Infinity','-Infinity') or p_target<=0 or p_target>100000 or p_target<>round(p_target,3) then raise exception 'أدخل طول الملف بالمتر';end if;
 update nexus_quality_private.recovery_jobs set target_m=p_target where id=j.id and target_m is null;
 if not found and (select target_m from nexus_quality_private.recovery_jobs where id=j.id) is distinct from p_target then raise exception 'الطول محدد مسبقاً';end if;
end$$;

-- Explicit association for a renamed continuation, never automatic fuzzy matching.
create function public.dtf_recovery_link(p_job uuid,p_run uuid)
returns void language plpgsql security definer set search_path='' as $$
declare j nexus_quality_private.recovery_jobs;r public.dtf_print_runs;o public.dtf_orders; prior uuid;
begin
 select * into j from nexus_quality_private.recovery_jobs where id=p_job;
 if j.id is null or not nexus_quality_private.can_manage(j.order_id) then raise exception 'غير مسموح' using errcode='42501';end if;
 perform public.dtf_require_shift();
 select * into o from public.dtf_orders where id=j.order_id for update;
 if o.status not in ('ready_to_print','printing') then raise exception 'الطلبية مغلقة';end if;
 select * into r from public.dtf_print_runs where id=p_run for update;
 if r.id is null or r.order_id is distinct from j.order_id or r.machine_id is distinct from o.machine_id
 or r.outcome not in ('completed','cancelled','failed') or r.ended_at is null or r.reported_m is null or r.reported_m<=0
 or r.integrity_superseded_by is not null or r.integrity_dismissed_at is not null
 or r.created_at<(select created_at from public.dtf_print_runs where id=j.root_run_id)
 then raise exception 'الطبعة ليست استكمالاً صالحاً لهذا الملف';end if;
 if public.dtf_my_role()='printer' and not exists(select 1 from nexus_station_private.run_owner w where w.run_id=r.id and w.worker_id=auth.uid()) then raise exception 'ليست طبعتك' using errcode='42501';end if;
 select job_id into prior from nexus_quality_private.recovery_attempts where run_id=p_run;
 if prior is not null and prior<>p_job then raise exception 'الطبعة مرتبطة بملف استرجاع آخر';end if;
 insert into nexus_quality_private.recovery_attempts(run_id,job_id) values(p_run,p_job) on conflict(run_id) do nothing;
end$$;
revoke all on function public.dtf_recovery_target(uuid,numeric),public.dtf_recovery_link(uuid,uuid) from public,anon,authenticated;
grant execute on function public.dtf_recovery_target(uuid,numeric),public.dtf_recovery_link(uuid,uuid) to authenticated;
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
    perform nexus_quality_private.register_attempt(oid,new.id,false);
    -- A recovery order is held until all mapped attempts have physical quality confirmation.
    -- Existing price, billed length and stock are deliberately not recalculated by retries.
    if exists(select 1 from nexus_quality_private.recovery_jobs j where j.order_id=oid) then return null;end if;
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
    perform nexus_quality_private.register_attempt(oid,new.id,true);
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
CREATE OR REPLACE FUNCTION public.dtf_finish_printing(p_order uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare mid uuid; recovering boolean; order_state dtf_order_status;
begin
  if dtf_my_role() is null or dtf_my_role() not in ('admin','manager','printer') then raise exception 'غير مسموح'; end if;
  perform dtf_require_shift();
  if dtf_my_role()='printer' then select machine_id into mid from dtf_orders where id=p_order and printer_id=auth.uid(); perform dtf_industrial_require_machine(mid); end if;
  select status into order_state from dtf_orders where id=p_order and (printer_id=auth.uid() or dtf_is_staff_admin()) for update;
  if not found then raise exception 'هذه الطلبية ليست في الطباعة باسمك';end if;
  recovering:=exists(select 1 from nexus_quality_private.recovery_jobs j where j.order_id=p_order);
  if recovering and not nexus_quality_private.order_ready(p_order) then
    raise exception 'أكمل تقييم جميع طبعات الاسترجاع والطول المتبقي قبل إنهاء الطلبية';
  end if;
  update dtf_orders set print_finished_at = now(),
    status = case when delivery_mode = 'pickup' then 'ready_pickup'::dtf_order_status else 'printed'::dtf_order_status end
  where id = p_order and (status = 'printing' or (recovering and status='ready_to_print')) and (printer_id = auth.uid() or dtf_is_staff_admin())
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
create or replace function public.dtf_quality_runs(p_from date,p_to date,p_machine uuid default null,p_before timestamptz default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare role_name text; result jsonb;
begin
 role_name:=public.dtf_my_role()::text;
 if auth.uid() is null or not coalesce(role_name in ('admin','manager','printer'),false) then raise exception 'غير مسموح' using errcode='42501';end if;
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>92 then raise exception 'الفترة غير صحيحة';end if;
 select coalesce(jsonb_agg(to_jsonb(s) order by s.created_at desc,s.id),'[]') into result from (
 select r.id,r.job_name,r.machine_id,m.name machine_name,r.outcome,r.planned_m,r.reported_m,r.deducted_m,r.counted_in_stock,r.needs_review,r.created_at,o.code order_code,w.worker_id,p.full_name worker_name,a.accepted_m,
 case when a.run_id is not null then a.reported_m-a.accepted_m end waste_m,
 case when a.run_id is not null and r.planned_m is not null then greatest(r.planned_m-a.accepted_m,0) end remaining_m,a.reason,a.at assessed_at,r.order_id,o.status::text order_status,
 j.job_id recovery_job_id,j.job_key recovery_job,j.target_m recovery_target_m,j.accepted_m recovery_accepted_m,j.remaining_m recovery_remaining_m,j.pending recovery_pending,j.ready recovery_ready,
 case when j.job_id is not null then nexus_quality_private.order_ready(r.order_id) end recovery_all_ready,
 case when j.job_id is null and o.status in ('ready_to_print','printing') and nexus_quality_private.can_manage(r.order_id) then
   coalesce((select jsonb_agg(jsonb_build_object('job_id',s.job_id,'job_key',s.job_key,'remaining_m',s.remaining_m)) from nexus_quality_private.recovery_state(r.order_id) s
     join public.dtf_print_runs root on root.id=s.root_run_id where root.created_at<=r.created_at and not s.ready),'[]'::jsonb)
 else '[]'::jsonb end recovery_candidates
 from public.dtf_print_runs r
 left join nexus_station_private.run_owner w on w.run_id=r.id
 left join public.dtf_profiles p on p.id=w.worker_id
 left join public.dtf_machines m on m.id=r.machine_id
 left join public.dtf_orders o on o.id=r.order_id
 left join nexus_quality_private.assessments a on a.run_id=r.id
 left join nexus_quality_private.recovery_attempts l on l.run_id=r.id
 left join lateral nexus_quality_private.recovery_state(r.order_id) j on j.job_id=l.job_id
 where r.integrity_superseded_by is null and r.integrity_dismissed_at is null and r.reported_m>0 and r.ended_at is not null and r.outcome in ('completed','cancelled','failed')
 and r.created_at>=p_from::timestamp at time zone 'Africa/Algiers' and r.created_at<(p_to+1)::timestamp at time zone 'Africa/Algiers'
 and (p_machine is null or r.machine_id=p_machine) and (p_before is null or r.created_at<p_before)
 and (role_name in ('admin','manager') or (w.worker_id=auth.uid() and public.dtf_industrial_machine_access(r.machine_id)))
 order by r.created_at desc,r.id limit 200
 )s;
 return result;
end$$;
-- Defense in depth: other order-status writers must not release an incomplete recovery.
create function nexus_quality_private.guard_recovery_finish() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.status in ('ready_to_print','printing') and new.status in ('printed','ready_pickup','shipped','delivered')
 and exists(select 1 from nexus_quality_private.recovery_jobs j where j.order_id=old.id) and not nexus_quality_private.order_ready(old.id)
 then raise exception 'الاسترجاع غير مكتمل؛ لا يمكن إصدار البون أو إنهاء الطلبية';end if;
 return new;
end$$;
revoke all on function nexus_quality_private.guard_recovery_finish() from public,anon,authenticated;
create trigger nexus_recovery_finish_guard before update of status on public.dtf_orders for each row execute function nexus_quality_private.guard_recovery_finish();
notify pgrst,'reload schema';
