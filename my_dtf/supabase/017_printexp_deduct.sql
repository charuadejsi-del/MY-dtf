-- 017 — Déduction automatique du film par PrintExp (validée par le propriétaire le 29/11/2026).
-- Règle : sur une machine reliée à PrintExp (printexp_id) et déduction activée, PrintExp est la SEULE source
-- de consommation du rouleau. Les commandes restent suivies (prix, statuts) mais « بدء الطباعة » ne déduit plus,
-- et le déchet saisi à la main n'est gardé que pour les statistiques (le film a déjà été déduit par PrintExp).

alter table dtf_settings alter column printexp_auto_deduct set default true;
update dtf_settings set printexp_auto_deduct = true where id = 1;
alter table dtf_settings add column if not exists printexp_margin_cm numeric not null default 0
  check (printexp_margin_cm >= 0 and printexp_margin_cm <= 100);
alter table dtf_print_runs add column if not exists deducted_m numeric;

-- La machine est-elle comptée par PrintExp ?
create or replace function dtf_printexp_counts(p_machine uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select printexp_auto_deduct from dtf_settings where id = 1), false)
     and exists (select 1 from dtf_machines where id = p_machine and printexp_id is not null)
$$;

create or replace function dtf_start_printing(p_order uuid, p_machine uuid default null)
returns void language plpgsql security definer set search_path = public as $function$
declare m numeric; mid uuid := p_machine; ms dtf_machine_status;
begin
  perform dtf_require_shift();
  if dtf_my_role() not in ('admin', 'manager', 'printer') then raise exception 'خاص بالطابع'; end if;
  if mid is null then
    select id into mid from dtf_machines where active and status not in ('down', 'maintenance') order by code limit 1;
    if (select count(*) from dtf_machines where active and status not in ('down', 'maintenance')) > 1 then
      raise exception 'اختر الآلة التي ستطبع عليها';
    end if;
  end if;
  if mid is null then raise exception 'لا توجد آلة جاهزة. أضف آلة من صفحة «الآلات» أو غيّر حالتها.'; end if;
  select status into ms from dtf_machines where id = mid and active;
  if ms is null then raise exception 'الآلة غير موجودة'; end if;
  if ms in ('down', 'maintenance') then raise exception 'هذه الآلة في عطل أو صيانة'; end if;
  update dtf_orders
     set status = 'printing', machine_id = mid, print_started_at = now(),
         printer_id = case when dtf_my_role() = 'printer' then auth.uid() else printer_id end
   where id = p_order and status = 'ready_to_print'
     and (dtf_is_staff_admin() or printer_id is null or printer_id = auth.uid())
  returning billed_meters into m;
  if not found then raise exception 'هذه الطلبية أخذها طابع آخر أو لم تعد جاهزة للطباعة'; end if;
  update dtf_machines set status = 'running', status_note = null,
    status_since = case when status = 'running' then status_since else now() end, operator_id = auth.uid()
  where id = mid;
  if ms <> 'running' then
    insert into dtf_machine_events (machine_id, kind, from_status, to_status, actor_id) values (mid, 'status', ms, 'running', auth.uid());
  end if;
  -- Machine reliée à PrintExp : le film sera déduit par PrintExp à la fin réelle de l'impression.
  if not dtf_printexp_counts(mid) then
    perform dtf_consume_film(m, 'print', p_order, null, mid);
  end if;
end $function$;

create or replace function dtf_record_waste(p_meters numeric, p_note text, p_machine uuid)
returns void language plpgsql security definer set search_path = public as $function$
begin
  if dtf_my_role() not in ('admin', 'manager', 'printer') then raise exception 'غير مسموح'; end if;
  perform dtf_require_shift();
  if p_machine is null or not exists (select 1 from dtf_machines where id = p_machine) then raise exception 'اختر الآلة'; end if;
  if p_meters <= 0 or p_meters > 500 then raise exception 'عدد أمتار غير صحيح'; end if;
  if dtf_printexp_counts(p_machine) then
    -- Statistique seulement : le film imprimé puis jeté a déjà été déduit par PrintExp.
    insert into dtf_film_moves (roll_id, order_id, meters, kind, note, actor_id, machine_id)
    values (null, null, p_meters, 'waste', coalesce(p_note, '') || ' [إحصاء فقط — خصمه PrintExp]', auth.uid(), p_machine);
  else
    perform dtf_consume_film(p_meters, 'waste', null, p_note, p_machine);
  end if;
end $function$;

-- Réglages PrintExp (admin / gérant)
create or replace function dtf_set_printexp_settings(p_auto boolean, p_margin_cm numeric)
returns void language plpgsql security definer set search_path = public as $$
begin
  if dtf_my_role() not in ('admin','manager') then raise exception 'Réservé à l''administration'; end if;
  update dtf_settings set printexp_auto_deduct = coalesce(p_auto, printexp_auto_deduct),
    printexp_margin_cm = greatest(0, least(100, coalesce(p_margin_cm, printexp_margin_cm))) where id = 1;
end $$;
revoke all on function dtf_set_printexp_settings(boolean, numeric) from public, anon;
grant execute on function dtf_set_printexp_settings(boolean, numeric) to authenticated;

-- Rapport du collecteur : chaque passage NOUVEAU d'une machine reliée déduit son métrage une seule fois.
create or replace function dtf_printexp_report(p_collector text, p_live jsonb, p_runs jsonb)
returns text[] language plpgsql security definer set search_path = public as $$
declare r jsonb; mid uuid; acked text[] := '{}'; rid uuid; m numeric; margin numeric; oc text;
begin
  if dtf_my_role() is null or dtf_my_role() = 'client' then raise exception 'Réservé à l''équipe'; end if;
  select coalesce(printexp_margin_cm, 0) / 100 into margin from dtf_settings where id = 1;
  for r in select * from jsonb_array_elements(coalesce(p_live, '[]')) loop
    select id into mid from dtf_machines where printexp_id = r->>'printer_key';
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
    oc := coalesce(r->>'outcome','unknown');
    rid := null;
    insert into dtf_print_runs (run_key, printer_key, machine_id, source, source_run_id, job_name, planned_m, reported_m, outcome, started_at, ended_at, needs_review, review_note, collector, raw)
    values (r->>'run_key', r->>'printer_key', mid, coalesce(r->>'source','unknown'), r->>'source_run_id', r->>'job_name', (r->>'planned_m')::numeric, (r->>'reported_m')::numeric,
            oc, (r->>'started_at')::timestamptz, (r->>'ended_at')::timestamptz, coalesce((r->>'needs_review')::boolean, false), r->>'review_note', left(p_collector, 80), r->'raw')
    on conflict (run_key) do nothing
    returning id into rid;
    m := (r->>'reported_m')::numeric;
    if rid is not null and mid is not null and dtf_printexp_counts(mid) and coalesce(m, 0) > 0 then
      m := round(m + margin, 3);
      perform dtf_consume_film(m, case when oc = 'completed' then 'print' else 'waste' end::dtf_move_kind, null,
        'PrintExp: ' || coalesce(r->>'job_name', '—') || case oc when 'completed' then '' when 'cancelled' then ' (أُلغيت)' when 'failed' then ' (فشلت)' else ' (نتيجة غير معروفة)' end, mid);
      update dtf_print_runs set counted_in_stock = true, deducted_m = m where id = rid;
    end if;
    acked := acked || (r->>'run_key');
  end loop;
  return acked;
end $$;
revoke all on function dtf_printexp_report(text, jsonb, jsonb) from public, anon;
grant execute on function dtf_printexp_report(text, jsonb, jsonb) to authenticated;
