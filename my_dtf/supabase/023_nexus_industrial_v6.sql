begin;
alter table public.dtf_machines add column assigned_operator_id uuid references public.dtf_profiles(id) on delete set null;
create unique index dtf_industrial_one_machine on public.dtf_machines(assigned_operator_id) where assigned_operator_id is not null;
alter table public.dtf_orders add column industrial_priority integer not null default 0 check(industrial_priority between 0 and 2);
create table public.dtf_machine_handover (
 id uuid primary key default gen_random_uuid(), machine_id uuid not null references public.dtf_machines(id),
 operator_id uuid not null references public.dtf_profiles(id), assigned_by uuid references public.dtf_profiles(id),
 started_at timestamptz not null default now(), ended_at timestamptz,
 start_roll_code bigint, start_roll_m numeric, end_roll_code bigint, end_roll_m numeric,
 start_status text, end_status text
);
create unique index dtf_handover_open on public.dtf_machine_handover(machine_id) where ended_at is null;
create index dtf_handover_operator on public.dtf_machine_handover(operator_id,started_at desc);
alter table public.dtf_machine_handover enable row level security;
revoke all on public.dtf_machine_handover from public,anon,authenticated;
grant select on public.dtf_machine_handover to authenticated;
create policy industrial_handover_read on public.dtf_machine_handover for select to authenticated using (public.dtf_is_staff_admin() or (public.dtf_my_role()='printer' and operator_id=auth.uid()));
create function public.dtf_industrial_machine_access(p_machine uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(auth.uid() is not null and (public.dtf_my_role() in ('admin','manager') or (public.dtf_my_role()='printer' and exists(select 1 from public.dtf_machines m where m.id=p_machine and m.active and m.assigned_operator_id=auth.uid()))),false)
$$;
revoke all on function public.dtf_industrial_machine_access(uuid) from public,anon;
grant execute on function public.dtf_industrial_machine_access(uuid) to authenticated;
create function public.dtf_industrial_require_machine(p_machine uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.dtf_industrial_machine_access(p_machine) then raise exception 'الآلة غير مخصصة لحسابك'; end if;
 perform 1 from public.dtf_machines m where m.id=p_machine and m.active for update;
 if not found or not public.dtf_industrial_machine_access(p_machine) then raise exception 'الآلة غير متاحة أو تغيّر التعيين'; end if;
end $$;
revoke all on function public.dtf_industrial_require_machine(uuid) from public,anon,authenticated;
create function public.dtf_industrial_assign(p_machine uuid,p_operator uuid) returns void language plpgsql security definer set search_path='' as $$
declare m public.dtf_machines; r public.dtf_rolls; ts timestamptz:=clock_timestamp();
begin
 if public.dtf_my_role() is distinct from 'admin' then raise exception 'التعيين خاص بالمدير'; end if;
 perform pg_catalog.pg_advisory_xact_lock(73001334);
 select * into m from public.dtf_machines where id=p_machine and active for update;
 if not found then raise exception 'الآلة غير متاحة'; end if;
 if m.assigned_operator_id is not distinct from p_operator then return; end if;
 if exists(select 1 from public.dtf_orders o where o.machine_id=m.id and o.status='printing') or exists(select 1 from public.dtf_machine_live l where l.machine_id=m.id and l.printer_key=m.printexp_id and l.activity in ('printing','paused') and l.read_at>=now()-interval '45 seconds' and l.updated_at>=now()-interval '45 seconds') then raise exception 'أنهِ الطباعة الجارية قبل تغيير العامل'; end if;
 if p_operator is not null then
  if not exists(select 1 from public.dtf_profiles p where p.id=p_operator and p.role='printer' and p.active) then raise exception 'اختر طابعاً نشطاً'; end if;
  if exists(select 1 from public.dtf_machines x where x.id<>m.id and x.assigned_operator_id=p_operator) then raise exception 'هذا العامل مسؤول عن آلة أخرى. ألغ تعيينه أولاً'; end if;
 end if;
 select * into r from public.dtf_rolls where machine_id=m.id and status='active' limit 1;
 update public.dtf_machine_handover set ended_at=ts,end_roll_code=r.code,end_roll_m=r.remaining_m,end_status=m.status::text where machine_id=m.id and ended_at is null;
 update public.dtf_machines set assigned_operator_id=p_operator,operator_id=p_operator where id=m.id;
 if p_operator is not null then
  insert into public.dtf_machine_handover(machine_id,operator_id,assigned_by,started_at,start_roll_code,start_roll_m,start_status) values(m.id,p_operator,auth.uid(),ts,r.code,r.remaining_m,m.status::text);
  begin perform nexus_push_private.personal_event(p_operator,'pro','assignment'); exception when others then raise warning 'Assignment push failed'; end;
 end if;
end $$;
revoke all on function public.dtf_industrial_assign(uuid,uuid) from public,anon;
grant execute on function public.dtf_industrial_assign(uuid,uuid) to authenticated;
create function public.dtf_industrial_queue(p_order uuid,p_machine uuid,p_priority integer) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.dtf_is_staff_admin() then raise exception 'غير مصرح'; end if;
 perform public.dtf_require_shift();
 if p_priority is null or p_priority not between 0 and 2 then raise exception 'أولوية غير صالحة'; end if;
 if p_machine is not null and not exists(select 1 from public.dtf_machines where id=p_machine and active) then raise exception 'الآلة غير متاحة'; end if;
 update public.dtf_orders set machine_id=p_machine,printer_id=null,industrial_priority=p_priority where id=p_order and status='ready_to_print';
 if not found then raise exception 'الطلبية ليست جاهزة للطباعة'; end if;
end $$;
revoke all on function public.dtf_industrial_queue(uuid,uuid,integer) from public,anon;
grant execute on function public.dtf_industrial_queue(uuid,uuid,integer) to authenticated;
CREATE OR REPLACE FUNCTION public.dtf_activate_roll(p_machine uuid, p_roll uuid DEFAULT NULL::uuid)
 RETURNS dtf_rolls
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r dtf_rolls; mname text;
begin
  if dtf_my_role() is null or dtf_my_role() not in ('admin', 'manager', 'printer') then raise exception 'غير مسموح'; end if;
  perform dtf_require_shift();
  perform dtf_industrial_require_machine(p_machine);
  select name into mname from dtf_machines where id = p_machine and active;
  if mname is null then raise exception 'اختر الآلة'; end if;
  update dtf_rolls set status = 'finished', finished_at = now() where status = 'active' and machine_id = p_machine;
  update dtf_rolls set status = 'active', activated_at = now(), machine_id = p_machine
  where id = coalesce(p_roll, (select id from dtf_rolls where status = 'stock' order by purchased_at, code limit 1))
    and status = 'stock'
  returning * into r;
  if r.id is null then raise exception 'لا يوجد رولو في المخزون'; end if;
  insert into dtf_machine_events (machine_id, kind, note, actor_id) values (p_machine, 'roll', 'تركيب الرولو رقم ' || r.code, auth.uid());
  return r;
end $function$;

CREATE OR REPLACE FUNCTION public.dtf_can_see_order(p_order uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from dtf_orders o
    where o.id = p_order and (
      o.client_id = auth.uid()
      or dtf_is_staff_admin()
      or (dtf_my_role() = 'designer' and o.designer_id = auth.uid())
      or (dtf_my_role() = 'printer' and ((o.status = 'ready_to_print' and (o.printer_id is null or o.printer_id=auth.uid()) and exists(select 1 from dtf_machines m where m.active and m.assigned_operator_id=auth.uid() and (o.machine_id is null or o.machine_id=m.id))) or (o.printer_id=auth.uid() and (o.status<>'printing' or dtf_industrial_machine_access(o.machine_id)))))
    )
  )
$function$;

CREATE OR REPLACE FUNCTION public.dtf_confirm_print_run(p_run uuid, p_meters numeric, p_completed boolean DEFAULT true)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r dtf_print_runs;
begin
  if dtf_my_role() is null or dtf_my_role() not in ('admin','manager','printer') then raise exception 'غير مسموح'; end if;
  if p_meters is null or p_meters <= 0 or p_meters > 500 then raise exception 'عدد أمتار غير صحيح'; end if;
  select * into r from dtf_print_runs where id = p_run for update;
  if r.id is null then raise exception 'الطبعة غير موجودة'; end if;
  if r.counted_in_stock then raise exception 'هذه الطبعة خُصمت من قبل'; end if;
  perform dtf_industrial_require_machine(r.machine_id);
  perform dtf_require_shift();
  if r.machine_id is null then raise exception 'الطابعة غير مربوطة بآلة'; end if;
  perform dtf_consume_film(round(p_meters, 3), case when p_completed then 'print' else 'waste' end::dtf_move_kind, null,
    'PrintExp: ' || coalesce(r.job_name, '—') || ' (تأكيد يدوي)', r.machine_id);
  update dtf_print_runs set counted_in_stock = true, deducted_m = round(p_meters, 3), reported_m = coalesce(nullif(reported_m, 0), round(p_meters, 3)),
    outcome = case when outcome = 'unknown' then (case when p_completed then 'completed' else 'cancelled' end) else outcome end,
    needs_review = false, review_note = 'أكّده ' || coalesce((select split_part(full_name, ' ', 1) from dtf_profiles where id = auth.uid()), 'الفريق') || ': ' || round(p_meters, 2) || ' م'
  where id = p_run;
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
  if mid is not null and not exists (select 1 from dtf_orders where machine_id = mid and status = 'printing') then
    update dtf_machines set status = 'idle', status_since = now() where id = mid and status = 'running';
    insert into dtf_machine_events (machine_id, kind, from_status, to_status, actor_id) values (mid, 'status', 'running', 'idle', auth.uid());
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.dtf_machine_board()
 RETURNS TABLE(id uuid, code bigint, name text, width_cm numeric, model text, status dtf_machine_status, status_note text, status_since timestamp with time zone, active boolean, operator_name text, roll_code bigint, roll_remaining numeric, roll_length numeric, alert_m numeric, job_id uuid, job_code bigint, job_meters numeric, job_started timestamp with time zone, jobs_running integer, meters_today numeric, waste_today numeric, meters_7d numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
begin
  if dtf_my_role() is null or dtf_my_role() = 'client' then raise exception 'Réservé à l''équipe'; end if;
  return query
  select m.id, m.code, m.name, m.width_cm, m.model, m.status, m.status_note, m.status_since, m.active,
         split_part(op.full_name, ' ', 1),
         r.code, r.remaining_m, r.length_m, (select roll_alert_m from dtf_settings where id = 1),
         j.id, j.code, j.billed_meters, j.print_started_at,
         (select count(*)::int from dtf_orders o where o.machine_id = m.id and o.status = 'printing'),
         coalesce((select sum(f.meters) from dtf_film_moves f where f.machine_id = m.id and f.kind = 'print' and f.created_at >= date_trunc('day', now() at time zone 'Africa/Algiers') at time zone 'Africa/Algiers'), 0),
         coalesce((select sum(f.meters) from dtf_film_moves f where f.machine_id = m.id and f.kind = 'waste' and f.created_at >= date_trunc('day', now() at time zone 'Africa/Algiers') at time zone 'Africa/Algiers'), 0),
         coalesce((select sum(f.meters) from dtf_film_moves f where f.machine_id = m.id and f.kind = 'print' and f.created_at >= now() - interval '7 days'), 0)
  from dtf_machines m
  left join dtf_profiles op on op.id = m.assigned_operator_id
  left join dtf_rolls r on r.machine_id = m.id and r.status = 'active'
  left join lateral (select o.id, o.code, o.billed_meters, o.print_started_at from dtf_orders o
                     where o.machine_id = m.id and o.status = 'printing' order by o.print_started_at desc limit 1) j on true
  where dtf_my_role() <> 'printer' or (m.active and m.assigned_operator_id=auth.uid())
  order by m.active desc, m.code;
end $function$;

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
    select id into mid from dtf_machines where printexp_id = r->>'printer_key';
    if dtf_my_role()='printer' then perform dtf_industrial_require_machine(mid); end if;
    insert into dtf_machine_live as l (printer_key, machine_id, printer_name, source, connection, activity, job_name, progress, printed_m, planned_m, collector, read_at, updated_at)
    values (r->>'printer_key', mid, r->>'printer_name', coalesce(r->>'source','unknown'), coalesce(r->>'connection','unknown'), coalesce(r->>'activity','unknown'),
            r->>'job_name', (r->>'progress')::numeric, (r->>'printed_m')::numeric, (r->>'planned_m')::numeric, left(p_collector, 80), (r->>'read_at')::timestamptz, now())
    on conflict (printer_key) do update set machine_id = excluded.machine_id, printer_name = excluded.printer_name, source = excluded.source,
      connection = excluded.connection, activity = excluded.activity, job_name = excluded.job_name, progress = excluded.progress,
      printed_m = excluded.printed_m, planned_m = excluded.planned_m, collector = excluded.collector, read_at = excluded.read_at, updated_at = now()
      where excluded.read_at >= l.read_at;
  end loop;
  for r in select * from jsonb_array_elements(coalesce(p_runs, '[]')) loop
    select id into mid from dtf_machines where printexp_id = r->>'printer_key';
    if dtf_my_role()='printer' then perform dtf_industrial_require_machine(mid); end if;
    oc := coalesce(r->>'outcome','unknown');
    rev := coalesce((r->>'needs_review')::boolean, false);
    rid := null;
    insert into dtf_print_runs (run_key, printer_key, machine_id, source, source_run_id, job_name, planned_m, reported_m, outcome, started_at, ended_at, needs_review, review_note, collector, raw)
    values (r->>'run_key', r->>'printer_key', mid, coalesce(r->>'source','unknown'), r->>'source_run_id', r->>'job_name', (r->>'planned_m')::numeric, (r->>'reported_m')::numeric,
            oc, (r->>'started_at')::timestamptz, (r->>'ended_at')::timestamptz, rev, r->>'review_note', left(p_collector, 80), r->'raw')
    on conflict (run_key) do nothing
    returning id into rid;
    m := (r->>'reported_m')::numeric;
    if rid is not null and not rev and mid is not null and dtf_printexp_counts(mid) and coalesce(m, 0) > 0 then
      m := round(m + margin, 3);
      perform dtf_consume_film(m, case when oc = 'completed' then 'print' else 'waste' end::dtf_move_kind, null,
        'PrintExp: ' || coalesce(r->>'job_name', '—') || case oc when 'completed' then '' when 'cancelled' then ' (أُلغيت)' when 'failed' then ' (فشلت)' else ' (نتيجة غير معروفة)' end, mid);
      update dtf_print_runs set counted_in_stock = true, deducted_m = m where id = rid;
    end if;
    acked := acked || (r->>'run_key');
  end loop;
  return acked;
end $function$;

CREATE OR REPLACE FUNCTION public.dtf_record_waste(p_meters numeric, p_note text, p_machine uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if dtf_my_role() is null or dtf_my_role() not in ('admin', 'manager', 'printer') then raise exception 'غير مسموح'; end if;
  perform dtf_require_shift();
  perform dtf_industrial_require_machine(p_machine);
  if p_machine is null or not exists (select 1 from dtf_machines where id = p_machine) then raise exception 'اختر الآلة'; end if;
  if p_meters <= 0 or p_meters > 500 then raise exception 'عدد أمتار غير صحيح'; end if;
  if dtf_printexp_counts(p_machine) then
    insert into dtf_film_moves (roll_id, order_id, meters, kind, note, actor_id, machine_id)
    values (null, null, p_meters, 'waste', coalesce(p_note, '') || ' [إحصاء فقط — خصمه PrintExp]', auth.uid(), p_machine);
  else
    perform dtf_consume_film(p_meters, 'waste', null, p_note, p_machine);
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.dtf_set_machine_status(p_machine uuid, p_status dtf_machine_status, p_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare m dtf_machines;
begin
  if dtf_my_role() is null or dtf_my_role() not in ('admin', 'manager', 'printer') then raise exception 'غير مسموح'; end if;
  perform dtf_require_shift();
  perform dtf_industrial_require_machine(p_machine);
  select * into m from dtf_machines where id = p_machine for update;
  if m.id is null then raise exception 'الآلة غير موجودة'; end if;
  if p_status in ('maintenance', 'down') and coalesce(trim(p_note), '') = '' then raise exception 'اكتب السبب'; end if;
  if m.status = p_status and coalesce(m.status_note, '') = coalesce(p_note, '') then return; end if;
  update dtf_machines set status = p_status, status_note = nullif(trim(p_note), ''), status_since = now()
  where id = p_machine;
  insert into dtf_machine_events (machine_id, kind, from_status, to_status, note, actor_id)
  values (p_machine, 'status', m.status, p_status, nullif(trim(p_note), ''), auth.uid());
  if p_status = 'down' then
    insert into dtf_notifications (user_id, title, body)
    select id, 'عطل في ' || m.name, p_note from dtf_profiles where role in ('admin', 'manager') and active;
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.dtf_set_printexp_id(p_machine uuid, p_key text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare k text := nullif(trim(p_key), '');
begin
  if dtf_my_role() is null or dtf_my_role() not in ('admin','manager') then raise exception 'Réservé à l''administration'; end if;
  update dtf_machines set printexp_id = null where printexp_id = k and id <> p_machine;
  update dtf_machines set printexp_id = k where id = p_machine;
  update dtf_machine_live set machine_id = null where machine_id = p_machine and printer_key is distinct from k;
  if k is not null then
    update dtf_machine_live set machine_id = p_machine where printer_key = k;
    update dtf_print_runs set machine_id = p_machine where printer_key = k and machine_id is null;
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.dtf_start_printing(p_order uuid, p_machine uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare m numeric; mid uuid := p_machine; ms dtf_machine_status;
begin
  perform dtf_require_shift();
  if dtf_my_role() is null or dtf_my_role() not in ('admin', 'manager', 'printer') then raise exception 'خاص بالطابع'; end if;
  if dtf_my_role()='printer' then
    if mid is null then select id into mid from dtf_machines where active and assigned_operator_id=auth.uid(); end if;
    perform dtf_industrial_require_machine(mid);
  end if;
  if mid is null then
    select id into mid from dtf_machines where active and status not in ('down', 'maintenance') order by code limit 1;
    if (select count(*) from dtf_machines where active and status not in ('down', 'maintenance')) > 1 then
      raise exception 'اختر الآلة التي ستطبع عليها';
    end if;
  end if;
  if mid is null then raise exception 'لا توجد آلة جاهزة. أضف آلة من صفحة «الآلات» أو غيّر حالتها.'; end if;
  perform dtf_industrial_require_machine(mid);
  select status into ms from dtf_machines where id = mid and active;
  if ms is null then raise exception 'الآلة غير موجودة'; end if;
  if ms in ('down', 'maintenance') then raise exception 'هذه الآلة في عطل أو صيانة'; end if;
  update dtf_orders
     set status = 'printing', machine_id = mid, print_started_at = now(),
         printer_id = case when dtf_my_role() = 'printer' then auth.uid() else printer_id end
   where id = p_order and status = 'ready_to_print'
     and (dtf_is_staff_admin() or ((printer_id is null or printer_id = auth.uid()) and (machine_id is null or machine_id=mid)))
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
end $function$;

CREATE OR REPLACE FUNCTION public.dtf_work_orders()
 RETURNS TABLE(id uuid, code bigint, status dtf_order_status, billed_meters numeric, estimated_length_cm numeric, final_length_cm numeric, client_note text, delivery_mode dtf_delivery_mode, designer_id uuid, printer_id uuid, machine_id uuid, print_started_at timestamp with time zone, created_at timestamp with time zone, updated_at timestamp with time zone, client_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
#variable_conflict use_column
declare r dtf_role := dtf_my_role();
begin
  if r is null or r = 'client' then raise exception 'Réservé au personnel'; end if;
  return query
  select o.id, o.code, o.status, o.billed_meters, o.estimated_length_cm, o.final_length_cm, o.client_note,
         o.delivery_mode, o.designer_id, o.printer_id, o.machine_id, o.print_started_at, o.created_at, o.updated_at,
         split_part(p.full_name, ' ', 1)
  from dtf_orders o join dtf_profiles p on p.id = o.client_id
  where (r = 'designer' and o.designer_id = auth.uid() and (o.status in ('in_design', 'ready_to_print', 'printing') or o.updated_at > now() - interval '1 day'))
     or (r = 'printer' and ((o.status = 'ready_to_print' and (o.printer_id is null or o.printer_id=auth.uid()) and exists(select 1 from dtf_machines m where m.active and m.assigned_operator_id=auth.uid() and (o.machine_id is null or o.machine_id=m.id)))
                            or (o.printer_id = auth.uid() and (o.status <> 'printing' and o.updated_at > now() - interval '1 day' or (o.status='printing' and dtf_industrial_machine_access(o.machine_id))))))
     or (r in ('admin', 'manager') and o.status in ('in_design', 'ready_to_print', 'printing'))
  order by o.industrial_priority desc,o.updated_at;
end $function$;
alter policy "dtf machines lecture" on public.dtf_machines using (public.dtf_my_role() in ('admin','manager','designer') or (public.dtf_my_role()='printer' and public.dtf_industrial_machine_access(id)));
alter policy "dtf rouleaux lecture" on public.dtf_rolls using (public.dtf_my_role() in ('admin','manager','designer') or (public.dtf_my_role()='printer' and public.dtf_industrial_machine_access(machine_id)));
alter policy "dtf machines journal lecture" on public.dtf_machine_events using (public.dtf_my_role() in ('admin','manager','designer') or (public.dtf_my_role()='printer' and public.dtf_industrial_machine_access(machine_id)));
alter policy "live_staff_read" on public.dtf_machine_live using (public.dtf_my_role() in ('admin','manager','designer') or (public.dtf_my_role()='printer' and public.dtf_industrial_machine_access(machine_id)));
alter policy "runs_staff_read" on public.dtf_print_runs using (public.dtf_my_role() in ('admin','manager','designer') or (public.dtf_my_role()='printer' and public.dtf_industrial_machine_access(machine_id)));
alter policy "dtf mouvements lecture" on public.dtf_film_moves using (public.dtf_my_role() in ('admin','manager','designer') or (public.dtf_my_role()='printer' and public.dtf_industrial_machine_access(machine_id)));

create table public.dtf_industrial_samples (
 id bigint generated always as identity primary key, machine_id uuid not null references public.dtf_machines(id), printer_key text not null, job_name text, activity text not null, progress numeric, printed_m numeric, planned_m numeric, read_at timestamptz not null
);
create index industrial_samples_machine_time on public.dtf_industrial_samples(machine_id,read_at desc);
alter table public.dtf_industrial_samples enable row level security;
revoke all on public.dtf_industrial_samples from public,anon,authenticated;
grant select on public.dtf_industrial_samples to authenticated;
create policy industrial_samples_read on public.dtf_industrial_samples for select to authenticated using(public.dtf_industrial_machine_access(machine_id));
create function nexus_push_private.industrial_sample() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.machine_id is not null and new.activity in ('printing','paused','error') and new.read_at between now()-interval '2 minutes' and now()+interval '15 seconds'
 and not exists(select 1 from public.dtf_industrial_samples s where s.machine_id=new.machine_id and s.read_at>=new.read_at-interval '30 seconds') then
 insert into public.dtf_industrial_samples(machine_id,printer_key,job_name,activity,progress,printed_m,planned_m,read_at) values(new.machine_id,new.printer_key,new.job_name,new.activity,new.progress,new.printed_m,new.planned_m,new.read_at);
 end if;
 return new;
exception when others then raise warning 'Industrial sample failed'; return new;
end $$;
revoke all on function nexus_push_private.industrial_sample() from public,anon,authenticated;
create trigger industrial_sample after insert or update on public.dtf_machine_live for each row execute function nexus_push_private.industrial_sample();
select cron.schedule('dtf-industrial-sample-cleanup','25 3 * * *',$$delete from public.dtf_industrial_samples where read_at<now()-interval '30 days'$$);
create function public.dtf_industrial_report(p_machine uuid) returns table(id uuid,operator_id uuid,operator_name text,started_at timestamptz,ended_at timestamptz,start_roll_m numeric,end_roll_m numeric,completed_runs bigint,confirmed_m numeric,failed_runs bigint,logged_waste_m numeric)
language sql stable security definer set search_path='' as $$
 select h.id,h.operator_id,p.full_name,h.started_at,h.ended_at,h.start_roll_m,h.end_roll_m,
 (select count(*) from public.dtf_print_runs r where r.machine_id=h.machine_id and r.started_at>=h.started_at and r.ended_at<=coalesce(h.ended_at,now()) and r.outcome='completed' and not r.needs_review),
 coalesce((select sum(r.reported_m) from public.dtf_print_runs r where r.machine_id=h.machine_id and r.started_at>=h.started_at and r.ended_at<=coalesce(h.ended_at,now()) and r.outcome='completed' and not r.needs_review),0),
 (select count(*) from public.dtf_print_runs r where r.machine_id=h.machine_id and r.started_at>=h.started_at and r.ended_at<=coalesce(h.ended_at,now()) and r.outcome in ('failed','cancelled')),
 coalesce((select sum(f.meters) from public.dtf_film_moves f where f.machine_id=h.machine_id and f.actor_id=h.operator_id and f.kind='waste' and f.created_at>=h.started_at and f.created_at<coalesce(h.ended_at,now()) and coalesce(f.note,'') not like 'PrintExp:%'),0)
 from public.dtf_machine_handover h join public.dtf_profiles p on p.id=h.operator_id
 where h.machine_id=p_machine and (public.dtf_is_staff_admin() or (public.dtf_my_role()='printer' and h.operator_id=auth.uid()))
 order by h.started_at desc limit 100
$$;
revoke all on function public.dtf_industrial_report(uuid) from public,anon;
grant execute on function public.dtf_industrial_report(uuid) to authenticated;
commit;