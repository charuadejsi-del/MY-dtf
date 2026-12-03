begin;
alter table public.dtf_print_runs add column integrity_superseded_by uuid references public.dtf_print_runs(id), add column integrity_reconciled_at timestamptz;
create index dtf_integrity_chain_idx on public.dtf_print_runs(machine_id,printer_key,job_name,ended_at);
-- Never delete or modify inventory movements: original fragments are preserved for audit.
create policy integrity_visible_runs on public.dtf_print_runs as restrictive for select to authenticated using(integrity_superseded_by is null);
revoke update on public.dtf_print_runs from anon,authenticated;
create function nexus_push_private.integrity_reconcile(p_terminal uuid) returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 with recursive chain as (
 select r.id,r.machine_id,r.printer_key,r.collector,r.job_name,r.planned_m,r.reported_m,r.started_at,array[r.id] as visited
 from public.dtf_print_runs r where r.id=p_terminal and r.source='printexp' and r.outcome='completed' and r.counted_in_stock and not r.needs_review and r.reported_m>=r.planned_m-0.03 and r.planned_m>0
 union all
 select a.id,a.machine_id,a.printer_key,a.collector,a.job_name,a.planned_m,a.reported_m,a.started_at,c.visited||a.id
 from chain c join public.dtf_print_runs a on a.machine_id=c.machine_id and a.printer_key=c.printer_key and a.collector=c.collector and a.job_name=c.job_name and a.planned_m=c.planned_m and a.ended_at=c.started_at
 where a.source='printexp' and a.outcome='unknown' and a.needs_review and not a.counted_in_stock and a.integrity_superseded_by is null and a.review_note='الآلة توقفت دون أن يذكر PrintExp سبب التوقف' and a.reported_m>0 and a.reported_m<c.reported_m and not a.id=any(c.visited)
 )
 update public.dtf_print_runs r set integrity_superseded_by=p_terminal,integrity_reconciled_at=now()
 where r.id in (select id from chain where id<>p_terminal) and not r.counted_in_stock;
 get diagnostics n=row_count;
 return n;
end $$;
revoke all on function nexus_push_private.integrity_reconcile(uuid) from public,anon,authenticated;
create function public.dtf_print_integrity_audit() returns table(job_name text, fragment_m numeric, fragment_end timestamptz, final_run_id uuid, final_m numeric, reconciled_at timestamptz)
language sql stable security definer set search_path='' as $$
 select a.job_name,a.reported_m,a.ended_at,b.id,b.reported_m,a.integrity_reconciled_at from public.dtf_print_runs a join public.dtf_print_runs b on b.id=a.integrity_superseded_by
 where public.dtf_my_role() in ('admin','manager') order by a.ended_at desc limit 1000
$$;
revoke all on function public.dtf_print_integrity_audit() from public,anon;
grant execute on function public.dtf_print_integrity_audit() to authenticated;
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
    insert into dtf_machine_live as l (printer_key, machine_id, printer_name, source, connection, activity, job_name, progress, printed_m, planned_m, collector, read_at, updated_at, remaining_seconds, copies_done, copies_total, live_quality, live_run_key, reader_diagnostic, speed_m_h)
    values (r->>'printer_key', mid, r->>'printer_name', coalesce(r->>'source','unknown'), coalesce(r->>'connection','unknown'), coalesce(r->>'activity','unknown'),
            r->>'job_name', (r->>'progress')::numeric, (r->>'printed_m')::numeric, (r->>'planned_m')::numeric, left(p_collector, 80), (r->>'read_at')::timestamptz, now(), case when (r->>'remaining_seconds') ~ '^[0-9]{1,6}$' then (r->>'remaining_seconds')::integer end, case when (r->>'copies_done') ~ '^[0-9]{1,5}$' then (r->>'copies_done')::integer end, case when (r->>'copies_total') ~ '^[0-9]{1,5}$' then (r->>'copies_total')::integer end, case when r->>'live_quality' in ('consistent','ambiguous') then r->>'live_quality' else 'unknown' end, case when r->>'activity' in ('printing','paused') then nullif(left(r->>'live_run_key',256),'') end, left(r->>'reader_diagnostic',120), case when (r->>'speed_m_h') ~ '^[0-9]{1,4}([.][0-9]{1,4})?$' and r->>'live_quality'='consistent' and r->>'activity'='printing' then (r->>'speed_m_h')::numeric end)
    on conflict (printer_key) do update set machine_id = excluded.machine_id, printer_name = excluded.printer_name, source = excluded.source,
      connection = excluded.connection, activity = excluded.activity, job_name = excluded.job_name, progress = excluded.progress,
      printed_m = excluded.printed_m, planned_m = excluded.planned_m, collector = excluded.collector, read_at = excluded.read_at, updated_at = now(), remaining_seconds=excluded.remaining_seconds, copies_done=excluded.copies_done, copies_total=excluded.copies_total, live_quality=excluded.live_quality, live_run_key=excluded.live_run_key, reader_diagnostic=excluded.reader_diagnostic, speed_m_h=excluded.speed_m_h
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
end $function$;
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
  if r.integrity_superseded_by is not null then raise exception 'هذا سجل جزئي من طبعة مكتملة، لا يجوز خصمه مرة أخرى'; end if;
  if r.counted_in_stock then raise exception 'هذه الطبعة خُصمت من قبل'; end if;
  perform dtf_industrial_require_machine(r.machine_id);
  perform dtf_require_shift();
  if r.source='printexp' and r.outcome='unknown' and exists(select 1 from dtf_print_runs n where n.machine_id=r.machine_id and n.printer_key=r.printer_key and n.collector=r.collector and n.job_name=r.job_name and n.planned_m=r.planned_m and n.started_at=r.ended_at and n.reported_m>r.reported_m) then raise exception 'هناك سجل متابعة لهذه الطبعة؛ راجع السجل الأخير فقط'; end if;
  if r.source='printexp' and r.outcome='unknown' and exists(select 1 from dtf_machine_live l where l.machine_id=r.machine_id and l.printer_key=r.printer_key and l.job_name=r.job_name and l.activity in ('printing','paused') and l.read_at>r.ended_at and l.read_at>=now()-interval '45 seconds' and l.printed_m>=r.reported_m) then raise exception 'قد تكون الطبعة مستمرة؛ انتظر حتى تتأكد من انتهائها'; end if;
  if r.source='printexp' and exists(select 1 from dtf_print_runs a where a.machine_id=r.machine_id and a.printer_key=r.printer_key and a.collector=r.collector and a.job_name=r.job_name and a.planned_m=r.planned_m and a.ended_at=r.started_at and a.counted_in_stock and a.reported_m<r.reported_m) then raise exception 'تم خصم جزء سابق مرتبط بهذه الطبعة؛ يلزم تدقيق المخزون'; end if;
  if r.machine_id is null then raise exception 'الطابعة غير مربوطة بآلة'; end if;
  perform dtf_consume_film(round(p_meters, 3), case when p_completed then 'print' else 'waste' end::dtf_move_kind, null,
    'PrintExp: ' || coalesce(r.job_name, '—') || ' (تأكيد يدوي)', r.machine_id);
  update dtf_print_runs set counted_in_stock = true, deducted_m = round(p_meters, 3), reported_m = coalesce(nullif(reported_m, 0), round(p_meters, 3)),
    outcome = case when outcome = 'unknown' then (case when p_completed then 'completed' else 'cancelled' end) else outcome end,
    needs_review = false, review_note = 'أكّده ' || coalesce((select split_part(full_name, ' ', 1) from dtf_profiles where id = auth.uid()), 'الفريق') || ': ' || round(p_meters, 2) || ' م'
  where id = p_run;
  perform nexus_push_private.integrity_reconcile(p_run);
end $function$;

do $$ declare x record; begin
 for x in select id from public.dtf_print_runs where source='printexp' and outcome='completed' and counted_in_stock and not needs_review and planned_m>0 and reported_m>=planned_m-0.03 order by ended_at loop
  perform nexus_push_private.integrity_reconcile(x.id);
 end loop;
end $$;
commit;