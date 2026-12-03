begin;
alter table public.dtf_print_runs add column integrity_dismissed_at timestamptz;
create policy integrity_dismissed_hidden on public.dtf_print_runs as restrictive for select to authenticated using(integrity_dismissed_at is null);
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
  if r.integrity_dismissed_at is not null then raise exception 'هذا سجل جزئي مستبعد من المراجعة ولا يجوز خصمه'; end if;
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
commit;