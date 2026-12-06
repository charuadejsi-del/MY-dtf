-- 042 : bon automatique en fin d'impression + boîte de retrait (06/12/2026).
--  Bon : quand tous les fichiers d'une commande sont imprimés (PrintExp / PrinterManager), le bon est dû sur la
--  machine du dernier fichier ; le programme Windows de cette machine l'imprime sur sa petite imprimante.
--  Boîte : le client scanne le QR de sa commande dans son application / son site (connecté), voit le montant,
--  déclare avoir payé (ou dette s'il y a droit) → commande remise ; l'administration confirme chaque matin.

alter table public.dtf_orders add column if not exists slip_due_at timestamptz;
alter table public.dtf_orders add column if not exists slip_machine_id uuid references public.dtf_machines(id) on delete set null;
alter table public.dtf_orders add column if not exists slip_printed_at timestamptz;
alter table public.dtf_orders add column if not exists box_state text check (box_state in ('declared', 'credit', 'confirmed', 'partial', 'unpaid'));
alter table public.dtf_orders add column if not exists box_at timestamptz;
alter table public.dtf_orders add column if not exists box_declared numeric;
alter table public.dtf_orders add column if not exists box_confirmed_at timestamptz;
alter table public.dtf_orders add column if not exists box_confirmed_by uuid references public.dtf_profiles(id);
create index if not exists dtf_orders_slip_due_idx on public.dtf_orders (slip_machine_id) where slip_due_at is not null and slip_printed_at is null;
create index if not exists dtf_orders_box_idx on public.dtf_orders (box_at) where box_state in ('declared', 'credit');

-- Nombre de fichiers attendus : un fichier par image pour une commande « fichier prêt », un fichier pour une commande à concevoir.
create or replace function public.dtf_order_expected_files(p_order uuid)
returns int language sql stable security definer set search_path to 'public' as $$
  select case when o.order_kind = 'ready' then greatest((select count(*) from dtf_order_images i where i.order_id = o.id), 1)::int else 1 end
  from dtf_orders o where o.id = p_order
$$;
create or replace function public.dtf_order_printed_files(p_order uuid)
returns int language sql stable security definer set search_path to 'public' as $$
  select count(distinct lower(trim(job_name)))::int from dtf_print_runs
  where order_id = p_order and outcome = 'completed' and integrity_superseded_by is null and coalesce(reported_m, 0) > 0
$$;

-- Après chaque passe terminée (le déclencheur « dtf_run_order » a déjà rattaché la passe à sa commande).
create or replace function public.dtf_slip_due_trg()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare oid uuid;
begin
  if new.outcome <> 'completed' or new.machine_id is null then return null; end if;
  select order_id into oid from dtf_print_runs where id = new.id;
  oid := coalesce(oid, dtf_job_order(new.printer_key, new.job_name));
  if oid is null then return null; end if;
  if dtf_order_printed_files(oid) >= dtf_order_expected_files(oid) then
    update dtf_orders set slip_due_at = now(), slip_machine_id = new.machine_id
     where id = oid and slip_due_at is null and slip_printed_at is null
       and status in ('printing', 'printed', 'ready_pickup');
  end if;
  return null;
exception when others then raise warning 'slip due failed: %', sqlerrm; return null;
end $$;
drop trigger if exists dtf_slip_due on public.dtf_print_runs;
create trigger dtf_slip_due after insert on public.dtf_print_runs
  for each row execute function public.dtf_slip_due_trg();

-- Contenu du bon (équipe).
create or replace function public.dtf_slip_card(p_order uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare o dtf_orders; c dtf_profiles; mn text; cen text;
begin
  if dtf_my_role() is null or dtf_my_role() not in ('admin', 'manager', 'printer', 'counter') then raise exception 'غير مسموح'; end if;
  select * into o from dtf_orders where id = p_order; if not found then raise exception 'الطلبية غير موجودة'; end if;
  select * into c from dtf_profiles where id = o.client_id;
  select name into mn from dtf_machines where id = o.slip_machine_id;
  select name into cen from dtf_ship_centers where center_id = o.ship_center_id;
  return jsonb_build_object('order_id', o.id, 'code', o.code, 'client_name', c.full_name, 'client_phone', c.phone,
    'ship_name', o.ship_name, 'ship_phone', o.ship_phone, 'delivery_mode', o.delivery_mode, 'carrier', o.carrier,
    'courier_id', o.courier_id, 'ship_wilaya', o.ship_wilaya, 'ship_commune', o.ship_commune, 'ship_address', o.ship_address,
    'center_name', cen, 'tracking_number', o.tracking_number, 'pickup_code', o.pickup_code, 'billed_meters', o.billed_meters,
    'files', (select count(*) from dtf_order_images where order_id = o.id), 'machine', mn, 'status', o.status);
end $$;

-- Bons à imprimer par le programme Windows d'un poste (machines lues par ce poste).
create or replace function public.dtf_slips_due(p_collector text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
begin
  if dtf_my_role() is null or dtf_my_role() not in ('admin', 'manager', 'printer') then raise exception 'غير مسموح'; end if;
  return coalesce((select jsonb_agg(dtf_slip_card(o.id) || jsonb_build_object('machine_id', o.slip_machine_id) order by o.slip_due_at)
    from dtf_orders o
    where o.slip_due_at is not null and o.slip_printed_at is null and o.slip_due_at > now() - interval '2 days'
      and exists (select 1 from dtf_machine_live l where l.machine_id = o.slip_machine_id and l.collector = left(p_collector, 80))), '[]'::jsonb);
end $$;

create or replace function public.dtf_slip_done(p_order uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if dtf_my_role() is null or dtf_my_role() not in ('admin', 'manager', 'printer', 'counter') then raise exception 'غير مسموح'; end if;
  update dtf_orders set slip_printed_at = now(), slip_due_at = coalesce(slip_due_at, now()) where id = p_order;
end $$;

-- ---------- Boîte de retrait (client connecté) ----------
create or replace function public.dtf_box_find(p_code text)
returns dtf_orders language plpgsql stable security definer set search_path to 'public' as $$
declare c text := (regexp_match(coalesce(p_code, ''), '([0-9]{10})'))[1]; o dtf_orders;
begin
  if dtf_my_role() is distinct from 'client' then raise exception 'سجّل الدخول بحساب الزبون'; end if;
  if c is null then raise exception 'كود غير صحيح'; end if;
  select * into o from dtf_orders where pickup_code = c;
  if o.id is null then raise exception 'كود غير صحيح'; end if;
  if o.client_id <> auth.uid() then raise exception 'هذه الطلبية ليست لك'; end if;
  return o;
end $$;

create or replace function public.dtf_box_lookup(p_code text)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare o dtf_orders := dtf_box_find(p_code); credit boolean; total numeric; due numeric;
begin
  select credit_allowed into credit from dtf_profiles where id = o.client_id;
  total := coalesce(o.print_amount, 0) + coalesce(o.delivery_fee, 0);
  due := greatest(total - coalesce(o.amount_paid, 0), 0);
  return jsonb_build_object('order_id', o.id, 'code', o.code, 'status', o.status, 'delivery_mode', o.delivery_mode,
    'meters', o.billed_meters, 'files', (select count(*) from dtf_order_images where order_id = o.id),
    'total', total, 'paid', coalesce(o.amount_paid, 0), 'due', due, 'credit_allowed', coalesce(credit, false),
    'can_claim', o.delivery_mode = 'pickup' and o.status = 'ready_pickup', 'box_state', o.box_state, 'box_at', o.box_at);
end $$;

create or replace function public.dtf_box_claim(p_code text, p_credit boolean default false)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare o dtf_orders := dtf_box_find(p_code); credit boolean; due numeric; st text;
begin
  select * into o from dtf_orders where id = o.id for update;
  if o.delivery_mode <> 'pickup' then raise exception 'هذه الطلبية ليست للاستلام من الورشة'; end if;
  if o.status = 'delivered' then raise exception 'استُلمت هذه الطلبية من قبل'; end if;
  if o.status <> 'ready_pickup' then raise exception 'الطلبية ليست جاهزة للاستلام بعد'; end if;
  select credit_allowed into credit from dtf_profiles where id = o.client_id;
  due := greatest(coalesce(o.print_amount, 0) + coalesce(o.delivery_fee, 0) - coalesce(o.amount_paid, 0), 0);
  if coalesce(p_credit, false) and due > 0 then
    if not coalesce(credit, false) then raise exception 'غير مسموح لك بالدَّين — ضع المبلغ في الصندوق'; end if;
    st := 'credit';
    update dtf_orders set status = 'delivered', box_state = st, box_at = now(), box_declared = 0 where id = o.id;
  else
    st := 'declared';
    update dtf_orders set status = 'delivered', box_state = st, box_at = now(), box_declared = due,
           amount_paid = coalesce(amount_paid, 0) + due where id = o.id;
  end if;
  insert into dtf_order_events (order_id, actor_id, from_status, to_status, note)
  values (o.id, auth.uid(), o.status, 'delivered', case when st = 'credit' then 'استلمها الزبون من الصندوق — دَين ' || round(due, 2) || ' دج'
    else 'استلمها الزبون من الصندوق — صرّح بدفع ' || round(due, 2) || ' دج (بانتظار التأكيد)' end);
  insert into dtf_notifications (user_id, order_id, title, body)
  select p.id, o.id, 'استلام من الصندوق — طلبية #' || o.code,
         case when st = 'credit' then 'دَين ' || round(due, 2) || ' دج' else 'صرّح بدفع ' || round(due, 2) || ' دج — أكّد عند عدّ الصندوق' end
  from dtf_profiles p where p.role in ('admin', 'manager') and coalesce(p.active, true);
  return jsonb_build_object('ok', true, 'state', st, 'amount', due, 'code', o.code);
end $$;

-- ---------- Confirmation du matin (admin / gérant) ----------
create or replace function public.dtf_box_pending()
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not dtf_is_staff_admin() then raise exception 'خاص بالمدير والمسيّر'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('order_id', o.id, 'code', o.code, 'client', p.full_name, 'phone', p.phone,
      'state', o.box_state, 'declared', o.box_declared, 'at', o.box_at,
      'total', coalesce(o.print_amount, 0) + coalesce(o.delivery_fee, 0), 'paid', coalesce(o.amount_paid, 0)) order by o.box_at)
    from dtf_orders o join dtf_profiles p on p.id = o.client_id where o.box_state in ('declared', 'credit')), '[]'::jsonb);
end $$;

-- p_received : montant réellement trouvé (null = le montant déclaré). Le manque redevient une dette du client.
create or replace function public.dtf_box_confirm(p_order uuid, p_received numeric default null)
returns void language plpgsql security definer set search_path to 'public' as $$
declare o dtf_orders; got numeric; miss numeric;
begin
  if not dtf_is_staff_admin() then raise exception 'خاص بالمدير والمسيّر'; end if;
  select * into o from dtf_orders where id = p_order for update;
  if o.id is null or o.box_state not in ('declared', 'credit') then raise exception 'لا توجد عملية صندوق بانتظار التأكيد لهذه الطلبية'; end if;
  if o.box_state = 'credit' then
    update dtf_orders set box_state = 'confirmed', box_confirmed_at = now(), box_confirmed_by = auth.uid() where id = p_order;
    return;
  end if;
  got := greatest(least(coalesce(p_received, o.box_declared, 0), coalesce(o.box_declared, 0)), 0);
  miss := coalesce(o.box_declared, 0) - got;
  if got > 0 then
    insert into dtf_payments (order_id, amount, method, note, received_by) values (p_order, round(got, 2), 'cash', 'صندوق الاستلام', auth.uid());
  end if;
  update dtf_orders set amount_paid = greatest(coalesce(amount_paid, 0) - miss, 0),
         box_state = case when miss <= 0.001 then 'confirmed' when got > 0 then 'partial' else 'unpaid' end,
         box_confirmed_at = now(), box_confirmed_by = auth.uid() where id = p_order;
  insert into dtf_order_events (order_id, actor_id, from_status, to_status, note)
  values (p_order, auth.uid(), o.status, o.status, case when miss <= 0.001 then 'تأكيد دفع الصندوق ' || round(got, 2) || ' دج'
    else 'الصندوق: وُجد ' || round(got, 2) || ' دج من ' || round(o.box_declared, 2) || ' — الباقي دَين' end);
end $$;

revoke all on function public.dtf_order_expected_files(uuid), public.dtf_order_printed_files(uuid), public.dtf_slip_due_trg(), public.dtf_box_find(text) from public, anon, authenticated;
revoke all on function public.dtf_slip_card(uuid), public.dtf_slips_due(text), public.dtf_slip_done(uuid), public.dtf_box_lookup(text),
  public.dtf_box_claim(text, boolean), public.dtf_box_pending(), public.dtf_box_confirm(uuid, numeric) from public, anon;
grant execute on function public.dtf_slip_card(uuid), public.dtf_slips_due(text), public.dtf_slip_done(uuid), public.dtf_box_lookup(text),
  public.dtf_box_claim(text, boolean), public.dtf_box_pending(), public.dtf_box_confirm(uuid, numeric) to authenticated;
