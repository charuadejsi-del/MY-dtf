begin;
alter table public.dtf_machine_live add column live_run_key text;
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
    insert into dtf_machine_live as l (printer_key, machine_id, printer_name, source, connection, activity, job_name, progress, printed_m, planned_m, collector, read_at, updated_at, remaining_seconds, copies_done, copies_total, live_quality, live_run_key)
    values (r->>'printer_key', mid, r->>'printer_name', coalesce(r->>'source','unknown'), coalesce(r->>'connection','unknown'), coalesce(r->>'activity','unknown'),
            r->>'job_name', (r->>'progress')::numeric, (r->>'printed_m')::numeric, (r->>'planned_m')::numeric, left(p_collector, 80), (r->>'read_at')::timestamptz, now(), case when (r->>'remaining_seconds') ~ '^[0-9]{1,6}$' then (r->>'remaining_seconds')::integer end, case when (r->>'copies_done') ~ '^[0-9]{1,5}$' then (r->>'copies_done')::integer end, case when (r->>'copies_total') ~ '^[0-9]{1,5}$' then (r->>'copies_total')::integer end, case when r->>'live_quality' in ('consistent','ambiguous') then r->>'live_quality' else 'unknown' end, case when r->>'activity' in ('printing','paused') then nullif(left(r->>'live_run_key',256),'') end)
    on conflict (printer_key) do update set machine_id = excluded.machine_id, printer_name = excluded.printer_name, source = excluded.source,
      connection = excluded.connection, activity = excluded.activity, job_name = excluded.job_name, progress = excluded.progress,
      printed_m = excluded.printed_m, planned_m = excluded.planned_m, collector = excluded.collector, read_at = excluded.read_at, updated_at = now(), remaining_seconds=excluded.remaining_seconds, copies_done=excluded.copies_done, copies_total=excluded.copies_total, live_quality=excluded.live_quality, live_run_key=excluded.live_run_key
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
create table public.dtf_industrial_previews (
 machine_id uuid not null references public.dtf_machines(id) on delete cascade, run_key text not null, job_name text,
 jpeg_base64 text not null check(char_length(jpeg_base64) between 4 and 350000),
 uploaded_by uuid not null references public.dtf_profiles(id), uploaded_at timestamptz not null default now(),
 primary key(machine_id,run_key)
);
alter table public.dtf_industrial_previews enable row level security;
revoke all on public.dtf_industrial_previews from public,anon,authenticated;
grant select on public.dtf_industrial_previews to authenticated;
create policy industrial_preview_read on public.dtf_industrial_previews for select to authenticated using (
 public.dtf_industrial_machine_access(machine_id) and exists(select 1 from public.dtf_machine_live l where l.machine_id=dtf_industrial_previews.machine_id and l.live_run_key=dtf_industrial_previews.run_key and l.activity in ('printing','paused') and l.read_at>=now()-interval '45 seconds' and l.updated_at>=now()-interval '45 seconds')
);
create function public.dtf_industrial_attach_preview(p_machine uuid,p_run text,p_jpeg text) returns void language plpgsql security definer set search_path='' as $$
declare l public.dtf_machine_live;
begin
 if not public.dtf_is_staff_admin() then raise exception 'المعاينة خاصة بالإدارة'; end if;
 perform public.dtf_require_shift();
 if p_jpeg is null or char_length(p_jpeg)>350000 or left(p_jpeg,4)<>'/9j/' or p_jpeg !~ '^[A-Za-z0-9+/]+={0,2}$' then raise exception 'صورة المعاينة غير صالحة'; end if;
 select * into l from public.dtf_machine_live where machine_id=p_machine and live_run_key=p_run and activity in ('printing','paused') and read_at>=now()-interval '45 seconds' and updated_at>=now()-interval '45 seconds' for update;
 if not found then raise exception 'تغيّرت الطبعة أو انقطع الاتصال؛ حدّث الشاشة'; end if;
 insert into public.dtf_industrial_previews(machine_id,run_key,job_name,jpeg_base64,uploaded_by) values(p_machine,p_run,l.job_name,p_jpeg,auth.uid())
 on conflict(machine_id,run_key) do update set jpeg_base64=excluded.jpeg_base64,uploaded_by=excluded.uploaded_by,uploaded_at=now(),job_name=excluded.job_name;
end $$;
revoke all on function public.dtf_industrial_attach_preview(uuid,text,text) from public,anon;
grant execute on function public.dtf_industrial_attach_preview(uuid,text,text) to authenticated;
select cron.schedule('dtf-industrial-preview-cleanup','35 3 * * *',$$delete from public.dtf_industrial_previews where uploaded_at<now()-interval '7 days'$$);

create table public.dtf_industrial_maintenance(
 id uuid primary key default gen_random_uuid(), machine_id uuid not null references public.dtf_machines(id),
 title text not null check(char_length(trim(title)) between 1 and 120), due_date date not null,
 created_by uuid not null references public.dtf_profiles(id), created_at timestamptz not null default now(),
 done_at timestamptz, done_by uuid references public.dtf_profiles(id), done_note text check(char_length(done_note)<=500)
);
create index industrial_maintenance_due on public.dtf_industrial_maintenance(machine_id,due_date);
alter table public.dtf_industrial_maintenance enable row level security;
revoke all on public.dtf_industrial_maintenance from public,anon,authenticated;
grant select on public.dtf_industrial_maintenance to authenticated;
create policy industrial_maintenance_read on public.dtf_industrial_maintenance for select to authenticated using(public.dtf_industrial_machine_access(machine_id));
create function public.dtf_industrial_schedule(p_machine uuid,p_title text,p_date date) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.dtf_is_staff_admin() then raise exception 'الجدولة خاصة بالإدارة'; end if;
 perform public.dtf_require_shift();
 perform public.dtf_industrial_require_machine(p_machine);
 if p_title is null or char_length(trim(p_title)) not between 1 and 120 or p_date is null or p_date<(now() at time zone 'Africa/Algiers')::date then raise exception 'أدخل مهمة وتاريخاً صالحين'; end if;
 insert into public.dtf_industrial_maintenance(machine_id,title,due_date,created_by) values(p_machine,trim(p_title),p_date,auth.uid());
end $$;
create function public.dtf_industrial_maintenance_done(p_id uuid,p_note text) returns void language plpgsql security definer set search_path='' as $$
declare mid uuid;
begin
 if public.dtf_my_role() is null or public.dtf_my_role() not in ('admin','manager','printer') then raise exception 'غير مصرح'; end if;
 perform public.dtf_require_shift();
 select machine_id into mid from public.dtf_industrial_maintenance where id=p_id;
 perform public.dtf_industrial_require_machine(mid);
 update public.dtf_industrial_maintenance set done_at=now(),done_by=auth.uid(),done_note=left(trim(coalesce(p_note,'')),500) where id=p_id and done_at is null;
 if not found then raise exception 'تم إغلاق المهمة مسبقاً أو لم تعد موجودة'; end if;
end $$;
revoke all on function public.dtf_industrial_schedule(uuid,text,date),public.dtf_industrial_maintenance_done(uuid,text) from public,anon;
grant execute on function public.dtf_industrial_schedule(uuid,text,date),public.dtf_industrial_maintenance_done(uuid,text) to authenticated;
commit;