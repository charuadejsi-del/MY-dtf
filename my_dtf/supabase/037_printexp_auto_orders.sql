-- 037 : PrintExp pilote les commandes. Un fichier nommé « MD125 … » est reconnu :
--  début de la passe → commande 125 « في الطباعة » sur la machine ; fin → « مطبوعة » avec les mètres réels
--  (prix recalculé) ; passe annulée/échouée → retour « تنتظر الطباعة » (le film part en gaspillage).
--  Les passes sans numéro peuvent être liées à la main (dtf_printexp_link).

create table if not exists public.dtf_printexp_links (
  printer_key text not null,
  job_name text not null,
  order_id uuid not null references public.dtf_orders(id) on delete cascade,
  linked_by uuid references public.dtf_profiles(id),
  auto boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (printer_key, job_name)
);
alter table public.dtf_printexp_links enable row level security;
create policy "dtf liens printexp lecture" on public.dtf_printexp_links for select to authenticated
  using (coalesce(dtf_my_role() in ('admin','manager','printer'), false));
grant select on public.dtf_printexp_links to authenticated;
grant all on public.dtf_printexp_links to service_role;

-- Numéro de commande lu dans un nom de passe : « MD125 Fares pro », « md_0125-logo »…
create or replace function public.dtf_job_order_code(p_job text)
returns bigint language sql immutable set search_path to 'public'
as $$ select (regexp_match(coalesce(p_job,''), '(?:^|[^A-Za-z0-9])MD[ _-]?0*([0-9]{1,9})(?![0-9])', 'i'))[1]::bigint $$;

-- Commande liée à une passe (lien manuel/automatique d'abord, sinon numéro dans le nom)
create or replace function public.dtf_job_order(p_printer text, p_job text)
returns uuid language sql stable security definer set search_path to 'public'
as $$
  select coalesce(
    (select order_id from dtf_printexp_links where printer_key = p_printer and job_name = p_job),
    (select id from dtf_orders where code = dtf_job_order_code(p_job)))
$$;

-- Démarrage automatique (appelé à chaque lecture « en impression »)
create or replace function public.dtf_auto_start(p_order uuid, p_machine uuid, p_printer text, p_job text, p_auto boolean)
returns boolean language plpgsql security definer set search_path to 'public'
as $$
declare o dtf_orders; ms dtf_machine_status; op uuid; mname text;
begin
  select * into o from dtf_orders where id = p_order for update;
  if o.id is null or o.status <> 'ready_to_print' then return false; end if;
  select status, assigned_operator_id, name into ms, op, mname from dtf_machines where id = p_machine and active;
  if ms is null then return false; end if;
  update dtf_orders set status = 'printing', machine_id = p_machine, print_started_at = now(),
         printer_id = coalesce(printer_id, op, case when dtf_my_role() = 'printer' then auth.uid() end)
   where id = p_order;
  insert into dtf_printexp_links (printer_key, job_name, order_id, linked_by, auto) values (p_printer, p_job, p_order, auth.uid(), p_auto)
  on conflict (printer_key, job_name) do update set order_id = excluded.order_id, linked_by = excluded.linked_by, auto = excluded.auto, created_at = now();
  insert into dtf_order_events (order_id, actor_id, from_status, to_status, note)
  values (p_order, auth.uid(), 'ready_to_print', 'printing', 'بدأت الطباعة ' || case when p_auto then 'تلقائياً ' else '' end || 'من PrintExp — ' || coalesce(mname, '') || ' · ' || left(p_job, 120));
  if ms <> 'running' then
    update dtf_machines set status = 'running', status_note = null, status_since = now() where id = p_machine;
    insert into dtf_machine_events (machine_id, kind, from_status, to_status, actor_id) values (p_machine, 'status', ms, 'running', auth.uid());
  end if;
  if not dtf_printexp_counts(p_machine) and coalesce(o.billed_meters, 0) > 0 then
    perform dtf_consume_film(o.billed_meters, 'print', p_order, null, p_machine);
  end if;
  return true;
end $$;

create or replace function public.dtf_live_order_trg()
returns trigger language plpgsql security definer set search_path to 'public'
as $$
declare oid uuid;
begin
  if new.machine_id is null or new.activity not in ('printing', 'paused') or nullif(trim(coalesce(new.job_name, '')), '') is null then return null; end if;
  if tg_op = 'UPDATE' and new.job_name is not distinct from old.job_name and old.activity in ('printing', 'paused') then return null; end if;
  oid := dtf_job_order(new.printer_key, new.job_name);
  if oid is not null then perform dtf_auto_start(oid, new.machine_id, new.printer_key, new.job_name, true); end if;
  return null;
exception when others then raise warning 'PrintExp auto start failed: %', sqlerrm; return null;
end $$;
create trigger dtf_live_order after insert or update of activity, job_name on public.dtf_machine_live
  for each row execute function public.dtf_live_order_trg();

-- Fin de passe : mètres réels, prix recalculé, statut ; annulée/échouée → retour en file
create or replace function public.dtf_run_order_trg()
returns trigger language plpgsql security definer set search_path to 'public'
as $$
declare oid uuid; o dtf_orders; p record; mname text; cm numeric;
begin
  if new.outcome not in ('completed', 'cancelled', 'failed') or new.machine_id is null then return null; end if;
  oid := dtf_job_order(new.printer_key, new.job_name);
  if oid is null then return null; end if;
  update dtf_print_runs set order_id = oid where id = new.id and order_id is null;
  select * into o from dtf_orders where id = oid for update;
  select name into mname from dtf_machines where id = new.machine_id;
  if new.outcome = 'completed' then
    if o.status = 'ready_to_print' then perform dtf_auto_start(oid, new.machine_id, new.printer_key, new.job_name, true); select * into o from dtf_orders where id = oid; end if;
    if coalesce(new.reported_m, 0) <= 0 then return null; end if;
    if o.status = 'printing' then
      cm := round(new.reported_m * 100, 1);
    elsif o.status in ('printed', 'ready_pickup') and o.print_finished_at is not null then
      cm := round(coalesce(o.final_length_cm, 0) + new.reported_m * 100, 1);   -- fichier supplémentaire de la même commande
    else
      return null;
    end if;
    select * into p from dtf_price(cm, o.client_id);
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
    update dtf_orders set status = 'ready_to_print', print_started_at = null where id = oid;
    insert into dtf_order_events (order_id, actor_id, from_status, to_status, note)
    values (oid, auth.uid(), 'printing', 'ready_to_print',
            case new.outcome when 'cancelled' then 'أُلغيت الطبعة في PrintExp' else 'فشلت الطبعة في PrintExp' end ||
            ' — هدر ' || round(coalesce(new.reported_m, 0), 2) || ' م · ' || coalesce(mname, ''));
    -- le lien reste : relancer le même fichier redémarre la même commande
    if not exists (select 1 from dtf_orders where machine_id = new.machine_id and status = 'printing') then
      update dtf_machines set status = 'idle', status_since = now() where id = new.machine_id and status = 'running';
    end if;
  end if;
  return null;
exception when others then raise warning 'PrintExp order update failed: %', sqlerrm; return null;
end $$;
create trigger dtf_run_order after insert on public.dtf_print_runs
  for each row execute function public.dtf_run_order_trg();

-- Passes en cours non reconnues (pour les lier à la main)
create or replace function public.dtf_printexp_unlinked()
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$
begin
  if coalesce(dtf_my_role() in ('admin','manager','printer'), false) is false then raise exception 'غير مسموح'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('machine_id', l.machine_id, 'machine', m.name, 'printer_key', l.printer_key,
            'job_name', l.job_name, 'activity', l.activity, 'printed_m', l.printed_m) order by m.name)
    from dtf_machine_live l join dtf_machines m on m.id = l.machine_id and m.active
    where l.activity in ('printing', 'paused') and l.read_at > now() - interval '2 minutes'
      and nullif(trim(coalesce(l.job_name, '')), '') is not null
      and dtf_job_order(l.printer_key, l.job_name) is null
      and (dtf_my_role() <> 'printer' or m.assigned_operator_id = auth.uid())), '[]'::jsonb);
end $$;

-- Lien manuel d'une passe à une commande (démarre la commande si elle attend)
create or replace function public.dtf_printexp_link(p_printer text, p_job text, p_order uuid)
returns void language plpgsql security definer set search_path to 'public'
as $$
declare mid uuid; st dtf_order_status;
begin
  if coalesce(dtf_my_role() in ('admin','manager','printer'), false) is false then raise exception 'غير مسموح'; end if;
  perform dtf_require_shift();
  select id into mid from dtf_machines where printexp_id = p_printer and active;
  if mid is null then raise exception 'هذه الطابعة غير مربوطة بآلة'; end if;
  if dtf_my_role() = 'printer' then perform dtf_industrial_require_machine(mid); end if;
  select status into st from dtf_orders where id = p_order;
  if st is null then raise exception 'طلبية غير موجودة'; end if;
  if st not in ('ready_to_print', 'printing') then raise exception 'الطلبية ليست في انتظار الطباعة'; end if;
  insert into dtf_printexp_links (printer_key, job_name, order_id, linked_by, auto) values (p_printer, p_job, p_order, auth.uid(), false)
  on conflict (printer_key, job_name) do update set order_id = excluded.order_id, linked_by = excluded.linked_by, auto = false, created_at = now();
  if st = 'ready_to_print' then perform dtf_auto_start(p_order, mid, p_printer, p_job, false); end if;
end $$;

revoke all on function public.dtf_auto_start(uuid, uuid, text, text, boolean), public.dtf_live_order_trg(), public.dtf_run_order_trg(),
  public.dtf_job_order(text, text) from public, anon, authenticated;
grant execute on function public.dtf_job_order_code(text), public.dtf_printexp_unlinked(), public.dtf_printexp_link(text, text, uuid) to authenticated;
revoke execute on function public.dtf_printexp_unlinked(), public.dtf_printexp_link(text, text, uuid) from public, anon;
grant all on function public.dtf_auto_start(uuid, uuid, text, text, boolean), public.dtf_job_order(text, text) to service_role;
