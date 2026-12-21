BEGIN;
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
   select coalesce(sum(case when a.run_id is not null then a.accepted_m when r.outcome='completed' then r.reported_m else 0 end) filter(where not coalesce(r.needs_review,true)),0) accepted,
     count(*) filter(where (a.run_id is null and r.outcome<>'completed') or coalesce(r.needs_review,true))::integer pending
   from nexus_quality_private.recovery_attempts l
   join public.dtf_print_runs r on r.id=l.run_id
   left join nexus_quality_private.assessments a on a.run_id=r.id and a.reported_m=r.reported_m
   where l.job_id=j.id and r.order_id=j.order_id and r.integrity_superseded_by is null and r.integrity_dismissed_at is null
     and r.ended_at is not null and r.outcome in ('completed','cancelled','failed') and r.reported_m>0
 )s where j.order_id=p_order
$function$
;

CREATE OR REPLACE FUNCTION nexus_quality_private.production_progress(p_order uuid)
RETURNS jsonb LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('enabled',o.order_type='print' AND coalesce(public.dtf_printexp_counts(o.machine_id),false) AND t.target>0,
 'target_m',t.target,'accepted_m',s.accepted,'remaining_m',greatest(t.target-s.accepted,0),
 'pending',s.pending,'passes',s.passes,'elapsed_seconds',s.elapsed_seconds,
 'ready',t.target>0 AND s.accepted>=t.target AND s.pending=0
 AND NOT EXISTS(select 1 from nexus_quality_private.recovery_state(o.id) z where not z.ready))
 FROM public.dtf_orders o
 CROSS JOIN LATERAL (select greatest(coalesce(nullif(o.final_length_cm,0),o.estimated_length_cm,0)/100,0) target) t
 CROSS JOIN LATERAL (
  select coalesce(sum(case when not r.needs_review and r.reported_m>0 then
       case when a.run_id is not null then a.accepted_m when r.outcome='completed' then r.reported_m else 0 end else 0 end),0) accepted,
    count(*) filter(where r.reported_m>0 and (r.needs_review or (r.outcome<>'completed' and a.run_id is null))) pending,
    count(*) filter(where r.outcome='completed' and not r.needs_review and r.reported_m>0) passes,
    coalesce(sum(greatest(0,extract(epoch from (r.ended_at-coalesce(
      (select min(prev.started_at) from public.dtf_print_runs prev where prev.order_id=o.id and prev.integrity_dismissed_at is not null and prev.raw->>'correction'='false_counter_reset' and prev.raw->>'continued_run_key'=r.run_key),r.started_at))))),0)::bigint elapsed_seconds
  from public.dtf_print_runs r
  left join nexus_quality_private.assessments a on a.run_id=r.id and a.reported_m=r.reported_m
  where r.order_id=o.id and r.integrity_superseded_by is null and r.integrity_dismissed_at is null and r.ended_at is not null
 )s WHERE o.id=p_order
$$;
REVOKE ALL ON FUNCTION nexus_quality_private.production_progress(uuid) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION nexus_quality_private.guard_production_finish()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE pr jsonb;
BEGIN
 if old.status in ('ready_to_print','printing') and new.status in ('printed','ready_pickup','shipped','delivered') then
  pr:=nexus_quality_private.production_progress(old.id);
  if coalesce((pr->>'enabled')::boolean,false) and not coalesce((pr->>'ready')::boolean,false) then
   raise exception 'الطلبية لم تكتمل — يجب إكمال الأمتار الصالحة وتقييم الطبعات أولاً';
  end if;
 end if;
 return new;
END $$;
REVOKE ALL ON FUNCTION nexus_quality_private.guard_production_finish() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS nexus_production_finish_guard ON public.dtf_orders;
CREATE TRIGGER nexus_production_finish_guard BEFORE UPDATE OF status ON public.dtf_orders FOR EACH ROW EXECUTE FUNCTION nexus_quality_private.guard_production_finish();

CREATE OR REPLACE FUNCTION public.dtf_run_order_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare oid uuid; o dtf_orders; p record; mname text; cm numeric; pr jsonb; next_live boolean;
begin
  if new.outcome not in ('completed', 'cancelled', 'failed') or new.machine_id is null then return null; end if;
  oid := dtf_job_order(new.printer_key, new.job_name);
  if oid is null then return null; end if;
  select * into o from dtf_orders where id = oid for update;
  if not exists(select 1 from dtf_machines where id=new.machine_id and service_id=o.service_id) or (o.machine_id is not null and o.machine_id<>new.machine_id) then return null; end if;
  select name into mname from dtf_machines where id = new.machine_id;
  if o.order_type='print' and coalesce(dtf_printexp_counts(new.machine_id),false) and coalesce(nullif(o.final_length_cm,0),o.estimated_length_cm,0)>0 then
    if o.status not in ('ready_to_print','printing') then return null; end if;
    if o.status='ready_to_print' then
      if not dtf_auto_start(oid,new.machine_id,new.printer_key,new.job_name,true) then return null;end if;
      select * into o from dtf_orders where id=oid;
    end if;
    if o.machine_id is distinct from new.machine_id then return null;end if;
    update dtf_print_runs set order_id=oid where id=new.id and order_id is null;
    perform nexus_quality_private.register_attempt(oid,new.id,new.outcome in ('cancelled','failed'));
    pr:=nexus_quality_private.production_progress(oid);
    select exists(select 1 from dtf_machine_live l where l.machine_id=new.machine_id and l.printer_key=new.printer_key
      and l.activity in ('printing','paused') and l.live_run_key is not null and l.live_run_key<>new.run_key
      and l.read_at>new.ended_at and l.read_at>=now()-interval '45 seconds' and dtf_job_order(l.printer_key,l.job_name)=oid) into next_live;
    if coalesce((pr->>'ready')::boolean,false) and not next_live and dtf_order_expected_files(oid)<=1 then
      update dtf_orders set status=case when delivery_mode='pickup' then 'ready_pickup' else 'printed' end::dtf_order_status, print_finished_at=now() where id=oid;
    elsif not next_live then
      update dtf_orders set status='ready_to_print',print_started_at=null,print_finished_at=null,slip_due_at=null,slip_machine_id=null where id=oid;
    end if;
    insert into dtf_order_events(order_id,actor_id,from_status,to_status,note)
      values(oid,auth.uid(),o.status,(select status from dtf_orders where id=oid),
        'إنتاج تراكمي: '||(pr->>'accepted_m')||' / '||(pr->>'target_m')||' م — المتبقي '||(pr->>'remaining_m')||' م');
    if not exists(select 1 from dtf_orders where machine_id=new.machine_id and status='printing')
       and not exists(select 1 from dtf_machine_live l where l.machine_id=new.machine_id and l.activity in ('printing','paused') and l.read_at>new.ended_at and l.read_at>=now()-interval '45 seconds') then
      update dtf_machines set status='idle',status_since=now() where id=new.machine_id and status='running';
    end if;
    return null;
  end if;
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
end $function$
;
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
    if upper(coalesce(r->>'printer_key','')) like 'ECO-%' then
      perform nexus_push_private.eco_collect(p_collector,r,false);
      continue;
    end if;
    select id into mid from dtf_machines where printexp_id = r->>'printer_key';
    if dtf_my_role()='printer' then perform dtf_industrial_require_machine(mid); end if;
    insert into dtf_machine_live as l (printer_key, machine_id, printer_name, source, connection, activity, job_name, progress, printed_m, planned_m, collector, read_at, updated_at, remaining_seconds, copies_done, copies_total, live_quality, live_run_key, reader_diagnostic, speed_m_h)
    values (r->>'printer_key', mid, r->>'printer_name', coalesce(r->>'source','unknown'), coalesce(r->>'connection','unknown'), coalesce(r->>'activity','unknown'),
            r->>'job_name', (r->>'progress')::numeric, (r->>'printed_m')::numeric, (r->>'planned_m')::numeric, left(p_collector, 80), (r->>'read_at')::timestamptz, now(), case when (r->>'remaining_seconds') ~ '^[0-9]{1,6}$' then (r->>'remaining_seconds')::integer end, case when (r->>'copies_done') ~ '^[0-9]{1,5}$' then (r->>'copies_done')::integer end, case when (r->>'copies_total') ~ '^[0-9]{1,5}$' then (r->>'copies_total')::integer end, case when r->>'live_quality' in ('consistent','ambiguous') then r->>'live_quality' else 'unknown' end, case when r->>'activity' in ('printing','paused') then nullif(left(r->>'live_run_key',256),'') end, left(r->>'reader_diagnostic',120), case when (r->>'speed_m_h') ~ '^[0-9]{1,4}([.][0-9]{1,4})?$' and r->>'live_quality'='consistent' and r->>'activity'='printing' then (r->>'speed_m_h')::numeric end)
    on conflict (printer_key) do update set machine_id = excluded.machine_id, printer_name = excluded.printer_name, source = excluded.source,
      connection = excluded.connection, activity = excluded.activity, job_name = excluded.job_name, progress = excluded.progress,
      printed_m = excluded.printed_m, planned_m = excluded.planned_m, collector = excluded.collector, read_at = excluded.read_at, updated_at = now(), remaining_seconds=excluded.remaining_seconds, copies_done=excluded.copies_done, copies_total=excluded.copies_total, live_quality=excluded.live_quality, live_run_key=excluded.live_run_key, reader_diagnostic=excluded.reader_diagnostic, speed_m_h=excluded.speed_m_h
      where excluded.read_at >= l.read_at;
  end loop;
  for r in select * from jsonb_array_elements(coalesce(p_runs, '[]')) loop
    if upper(coalesce(r->>'printer_key','')) like 'ECO-%' then
      perform nexus_push_private.eco_collect(p_collector,r,true);
      acked := acked || (r->>'run_key');
      continue;
    end if;
    select id into mid from dtf_machines where printexp_id = r->>'printer_key';
    if dtf_my_role()='printer' then perform dtf_industrial_require_machine(mid); end if;
    oc := coalesce(r->>'outcome','unknown');
    rev := coalesce((r->>'needs_review')::boolean, false);
    if exists(select 1 from dtf_print_runs a where a.machine_id=mid and a.printer_key=r->>'printer_key' and a.collector=left(p_collector,80) and a.job_name=r->>'job_name' and a.planned_m=(r->>'planned_m')::numeric and a.ended_at=(r->>'started_at')::timestamptz and a.counted_in_stock and a.reported_m<(r->>'reported_m')::numeric) then
      rev:=true; r:=r||jsonb_build_object('review_note','تم خصم جزء سابق مرتبط بهذه الطبعة؛ يلزم تدقيق المخزون');
    end if;
    rid := null;
    insert into dtf_print_runs (run_key, printer_key, machine_id, source, source_run_id, job_name, planned_m, reported_m, outcome, started_at, ended_at, needs_review, review_note, collector, raw)
    values (r->>'run_key', r->>'printer_key', mid, coalesce(r->>'source','unknown'), r->>'source_run_id', r->>'job_name', (r->>'planned_m')::numeric, (r->>'reported_m')::numeric,
            oc, (r->>'started_at')::timestamptz, (r->>'ended_at')::timestamptz, rev, r->>'review_note', left(p_collector, 80), r->'raw')
    on conflict (run_key) do nothing
    returning id into rid;
    m := (r->>'reported_m')::numeric;
    if rid is not null and exists(select 1 from dtf_print_runs a join dtf_print_runs b on b.id=rid where a.machine_id=b.machine_id and a.printer_key=b.printer_key and a.collector=b.collector and a.job_name=b.job_name and a.planned_m=b.planned_m and a.ended_at=b.started_at and a.counted_in_stock and a.reported_m<b.reported_m) then
      rev:=true;
      update dtf_print_runs set needs_review=true,review_note='تم خصم جزء سابق مرتبط بهذه الطبعة؛ يلزم تدقيق المخزون' where id=rid;
    end if;
    if rid is not null and not rev and mid is not null and dtf_printexp_counts(mid) and coalesce(m, 0) > 0 then
      m := round(m + margin, 3);
      perform dtf_consume_film(m, case when oc = 'completed' then 'print' else 'waste' end::dtf_move_kind, null,
        'PrintExp: ' || coalesce(r->>'job_name', '—') || case oc when 'completed' then '' when 'cancelled' then ' (أُلغيت)' when 'failed' then ' (فشلت)' else ' (نتيجة غير معروفة)' end, mid);
      update dtf_print_runs set counted_in_stock = true, deducted_m = m where id = rid;
    end if;
    if rid is not null then perform nexus_push_private.integrity_reconcile(rid); end if;
    acked := acked || (r->>'run_key');
  end loop;
  return acked;
end $function$
;
CREATE OR REPLACE FUNCTION public.dtf_finish_printing(p_order uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare mid uuid; recovering boolean; order_state dtf_order_status; pr jsonb; tracked boolean;
begin
  if dtf_my_role() is null or dtf_my_role() not in ('admin','manager','printer') then raise exception 'غير مسموح'; end if;
  perform dtf_require_shift();
  if dtf_my_role()='printer' then select machine_id into mid from dtf_orders where id=p_order and printer_id=auth.uid(); perform dtf_industrial_require_machine(mid); end if;
  select status into order_state from dtf_orders where id=p_order and (printer_id=auth.uid() or dtf_is_staff_admin()) for update;
  if not found then raise exception 'هذه الطلبية ليست في الطباعة باسمك';end if;
  pr:=nexus_quality_private.production_progress(p_order);
  tracked:=coalesce((pr->>'enabled')::boolean,false);
  if tracked and not coalesce((pr->>'ready')::boolean,false) then raise exception 'الطلبية لم تكتمل — المتبقي % م',pr->>'remaining_m';end if;
  recovering:=exists(select 1 from nexus_quality_private.recovery_jobs j where j.order_id=p_order);
  if recovering and not nexus_quality_private.order_ready(p_order) then
    raise exception 'أكمل تقييم جميع طبعات الاسترجاع والطول المتبقي قبل إنهاء الطلبية';
  end if;
  update dtf_orders set print_finished_at = now(),
    status = case when delivery_mode = 'pickup' then 'ready_pickup'::dtf_order_status else 'printed'::dtf_order_status end
  where id = p_order and (status = 'printing' or ((recovering or tracked) and status='ready_to_print')) and (printer_id = auth.uid() or dtf_is_staff_admin())
  returning machine_id into mid;
  if not found then raise exception 'هذه الطلبية ليست في الطباعة باسمك'; end if;
  -- The existing explicit operator confirmation means all physical files are finished.
  update dtf_orders set slip_due_at=coalesce(slip_due_at,now()),slip_machine_id=coalesce(slip_machine_id,mid)
    where id=p_order and status in ('printed','ready_pickup') and slip_printed_at is null and mid is not null;
  if mid is not null and not exists (select 1 from dtf_orders where machine_id = mid and status = 'printing') then
    update dtf_machines set status = 'idle', status_since = now() where id = mid and status = 'running';
    insert into dtf_machine_events (machine_id, kind, from_status, to_status, actor_id) values (mid, 'status', 'running', 'idle', auth.uid());
  end if;
end $function$
;
CREATE OR REPLACE FUNCTION public.dtf_work_orders_confirmation()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
 if auth.uid() is null or dtf_my_role() is null or dtf_my_role()='client' then raise exception 'غير مسموح';end if;
 if dtf_my_role() not in ('admin','manager','designer','printer') then return coalesce((select jsonb_agg(to_jsonb(w)) from dtf_work_orders() w),'[]'::jsonb);end if;
 return coalesce((select jsonb_agg(to_jsonb(w)||dtf_confirmation_info(w.id)||jsonb_build_object('bins',nexus_bins_private.info(w.id),'production',nexus_quality_private.production_progress(w.id))) from dtf_work_orders() w),'[]'::jsonb);
end $function$
;
CREATE OR REPLACE FUNCTION public.dtf_live_order_trg()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare oid uuid;
begin
  if new.machine_id is null or new.activity not in ('printing', 'paused') or nullif(trim(coalesce(new.job_name, '')), '') is null then return null; end if;
  oid := dtf_job_order(new.printer_key, new.job_name);
  if tg_op='UPDATE' and new.job_name is not distinct from old.job_name and old.activity in ('printing','paused') and new.live_run_key is not distinct from old.live_run_key
     and not exists(select 1 from dtf_orders o where o.id=oid and o.status='ready_to_print' and o.order_type='print' and dtf_printexp_counts(new.machine_id)) then return null;end if;
  if new.live_run_key is not null and exists(select 1 from dtf_print_runs r where r.run_key=new.live_run_key and r.ended_at is not null) then return null;end if;
  if oid is not null then perform dtf_auto_start(oid, new.machine_id, new.printer_key, new.job_name, true); end if;
  return null;
exception when others then raise warning 'PrintExp auto start failed: %', sqlerrm; return null;
end $function$
;
COMMIT;
