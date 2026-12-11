-- 118 — Application livreur « pro » : tournée, report, code de remise, remise d'argent à confirmer, statistiques.

alter table public.dtf_orders
  add column if not exists courier_postponed_to date,
  add column if not exists courier_verified boolean not null default false;

-- Demandes « j'ai remis l'argent à l'atelier » : confirmées automatiquement quand le gérant enregistre la réception.
create table if not exists public.dtf_courier_handovers (
  id bigserial primary key,
  courier_id uuid not null references public.dtf_profiles(id),
  amount numeric(12,2) not null check (amount > 0),
  note text,
  status text not null default 'pending' check (status in ('pending','confirmed','rejected')),
  created_at timestamptz not null default now(),
  decided_by uuid, decided_at timestamptz, settlement_id bigint
);
create index if not exists dtf_courier_handovers_pending on public.dtf_courier_handovers(courier_id) where status = 'pending';
alter table public.dtf_courier_handovers enable row level security;
drop policy if exists "dtf handovers lecture" on public.dtf_courier_handovers;
create policy "dtf handovers lecture" on public.dtf_courier_handovers for select to authenticated
  using (courier_id = (select auth.uid()) or (select dtf_is_staff_admin()));

create or replace function public.dtf_courier_card(p_order uuid)
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_build_object(
    'id', o.id, 'code', o.code, 'status', o.status, 'courier_state', o.courier_state, 'courier_id', o.courier_id,
    'courier_name', (select full_name from dtf_profiles where id = o.courier_id), 'delivery_mode', o.delivery_mode,
    'name', coalesce(o.ship_name, p.full_name), 'phone', coalesce(o.ship_phone, p.phone),
    'wilaya', coalesce((select ar from dtf_wilayas w where w.code = o.ship_wilaya_code), o.ship_wilaya), 'wilaya_code', o.ship_wilaya_code,
    'commune', o.ship_commune, 'address', o.ship_address, 'billed_meters', o.billed_meters,
    'total', coalesce(o.print_amount,0) + coalesce(o.delivery_fee,0), 'delivery_fee', coalesce(o.delivery_fee,0), 'paid', coalesce(o.amount_paid,0),
    'to_collect', greatest(coalesce(o.print_amount,0) + coalesce(o.delivery_fee,0) - coalesce(o.amount_paid,0), 0),
    'collected', o.courier_collected, 'fail_reason', o.courier_fail_reason, 'attempts', o.courier_attempts, 'note', o.client_note,
    'postponed_to', o.courier_postponed_to, 'verified', o.courier_verified, 'service', o.service_id,
    'assigned_at', o.courier_assigned_at, 'picked_at', o.courier_picked_at, 'arrived_at', o.courier_arrived_at, 'done_at', o.courier_done_at, 'updated_at', o.updated_at)
  from dtf_orders o join dtf_profiles p on p.id = o.client_id where o.id = p_order
$$;

drop function if exists public.dtf_courier_step(uuid, text, numeric, text);
create or replace function public.dtf_courier_step(p_order uuid, p_step text, p_amount numeric default null, p_reason text default null, p_code text default null, p_date date default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare o dtf_orders; due numeric; who text; today date := (now() at time zone 'Africa/Algiers')::date;
begin
  if not dtf_is_courier() then raise exception 'هذا الحساب ليس حساب موزّع'; end if;
  select * into o from dtf_orders where id = p_order for update;
  if o.id is null or o.courier_id is distinct from auth.uid() then raise exception 'هذه الطلبية ليست مسندة إليك'; end if;
  who := (select full_name from dtf_profiles where id = auth.uid());
  if p_step = 'pick' then
    if o.courier_state <> 'assigned' or o.status <> 'printed' then raise exception 'استلمت هذه الطلبية من قبل'; end if;
    update dtf_orders set status = 'shipped', courier_state = 'picked', courier_picked_at = now(), carrier = 'livreur', shipped_at = now(),
      pickup_code = coalesce(pickup_code, dtf_new_pickup_code()) where id = p_order;
    insert into dtf_notifications (user_id, order_id, title, body)
    values (o.client_id, p_order, '#' || o.code || ' — طلبيتك في الطريق', 'خرج بها الموزّع ' || coalesce(who, '') || '. أظهر رمز التسليم من التطبيق عند الاستلام');
  elsif p_step = 'arrive' then
    if o.courier_state not in ('picked', 'arrived') then raise exception 'استلم الطلبية من الورشة أولاً'; end if;
    update dtf_orders set courier_state = 'arrived', courier_arrived_at = now() where id = p_order;
    insert into dtf_notifications (user_id, order_id, title, body) values (o.client_id, p_order, '#' || o.code || ' — الموزّع أمام بابك', 'موزّع الورشة ' || coalesce(who, '') || ' وصل لتسليم طلبيتك');
    begin perform nexus_push_private.personal_event(o.client_id, 'client', 'courier_here'); exception when others then null; end;
  elsif p_step = 'deliver' then
    if o.courier_state not in ('picked', 'arrived') then raise exception 'استلم الطلبية من الورشة أولاً'; end if;
    if nullif(trim(coalesce(p_code, '')), '') is not null and upper(regexp_replace(p_code, '[^0-9A-Za-z]', '', 'g')) is distinct from upper(regexp_replace(coalesce(o.pickup_code, ''), '[^0-9A-Za-z]', '', 'g')) then
      raise exception 'رمز التسليم غير صحيح';
    end if;
    due := greatest(coalesce(o.print_amount,0) + coalesce(o.delivery_fee,0) - coalesce(o.amount_paid,0), 0);
    if p_amount is null or p_amount < 0 then raise exception 'اكتب المبلغ الذي قبضته'; end if;
    if p_amount > due + 0.001 then raise exception 'المبلغ أكبر من المطلوب (%)', due; end if;
    if p_amount < due - 0.001 and length(trim(coalesce(p_reason, ''))) < 2 then raise exception 'اكتب سبب المبلغ الناقص'; end if;
    update dtf_orders set status = 'delivered', courier_state = null, courier_done_at = now(), courier_collected = round(p_amount, 2),
      amount_paid = coalesce(amount_paid, 0) + round(p_amount, 2), courier_fail_reason = null, courier_postponed_to = null,
      courier_verified = nullif(trim(coalesce(p_code, '')), '') is not null where id = p_order;
    insert into dtf_order_events (order_id, actor_id, from_status, to_status, note)
    values (p_order, auth.uid(), 'shipped', 'shipped', 'قبض الموزّع ' || round(p_amount, 2) || ' دج'
      || case when p_amount < due then ' (بقي ' || round(due - p_amount, 2) || ' دج' || coalesce(' — ' || nullif(trim(p_reason), ''), '') || ')' else '' end
      || case when nullif(trim(coalesce(p_code, '')), '') is not null then ' — مؤكَّد برمز الزبون' else '' end);
  elsif p_step = 'postpone' then
    if o.courier_state not in ('assigned', 'picked', 'arrived') then raise exception 'حالة غير صحيحة'; end if;
    if length(trim(coalesce(p_reason, ''))) < 2 then raise exception 'اكتب سبب التأجيل'; end if;
    if p_date is null or p_date < today or p_date > today + 30 then raise exception 'اختر تاريخاً بين اليوم و30 يوماً'; end if;
    update dtf_orders set courier_postponed_to = p_date, courier_fail_reason = trim(p_reason), courier_attempts = courier_attempts + 1,
      courier_state = case when courier_state = 'arrived' then 'picked' else courier_state end where id = p_order;
    insert into dtf_order_events (order_id, actor_id, from_status, to_status, note) values (p_order, auth.uid(), o.status, o.status, 'أُجّلت إلى ' || p_date || ': ' || trim(p_reason));
    insert into dtf_notifications (user_id, order_id, title, body) values (o.client_id, p_order, '#' || o.code || ' — موعد توصيل جديد', 'سيمرّ الموزّع يوم ' || to_char(p_date, 'DD/MM'));
  elsif p_step = 'fail' then
    if o.courier_state not in ('assigned', 'picked', 'arrived') then raise exception 'حالة غير صحيحة'; end if;
    if length(trim(coalesce(p_reason, ''))) < 2 then raise exception 'اكتب سبب عدم التسليم'; end if;
    update dtf_orders set status = 'printed', courier_state = 'failed', courier_id = null, courier_fail_reason = trim(p_reason), courier_attempts = courier_attempts + 1,
      courier_picked_at = null, courier_arrived_at = null, courier_postponed_to = null where id = p_order;
    insert into dtf_order_events (order_id, actor_id, from_status, to_status, note) values (p_order, auth.uid(), o.status, 'printed', 'لم يتم التسليم: ' || trim(p_reason));
    insert into dtf_notifications (user_id, order_id, title, body) select id, p_order, 'لم يتم تسليم #' || o.code, coalesce(who, '') || ': ' || trim(p_reason) from dtf_profiles where role in ('admin', 'manager') and active;
    insert into dtf_notifications (user_id, order_id, title, body) values (o.client_id, p_order, '#' || o.code || ' — لم يتم التسليم اليوم', 'سيتصل بك فريق الورشة لتحديد موعد جديد');
  else raise exception 'خطوة غير معروفة'; end if;
  return dtf_courier_card(p_order);
end $$;
revoke all on function public.dtf_courier_step(uuid, text, numeric, text, text, date) from public, anon;
grant execute on function public.dtf_courier_step(uuid, text, numeric, text, text, date) to authenticated;

create or replace function public.dtf_courier_handover_request(p_amount numeric, p_note text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare u uuid := auth.uid(); free numeric;
begin
  if not dtf_is_courier() then raise exception 'هذا الحساب ليس حساب موزّع'; end if;
  free := dtf_courier_balance(u) - coalesce((select sum(amount) from dtf_courier_handovers where courier_id = u and status = 'pending'), 0);
  if p_amount is null or p_amount <= 0 then raise exception 'المبلغ غير صحيح'; end if;
  if p_amount > free + 0.001 then raise exception 'المبلغ أكبر مما معك (%)', round(free, 2); end if;
  insert into dtf_courier_handovers(courier_id, amount, note) values (u, round(p_amount, 2), nullif(trim(coalesce(p_note, '')), ''));
  insert into dtf_notifications (user_id, title, body)
  select id, 'الموزّع ' || (select full_name from dtf_profiles where id = u) || ' سلّم مالاً', round(p_amount, 2) || ' دج — أكّد الاستلام من صفحة الموزّعين'
  from dtf_profiles where role in ('admin', 'manager') and active;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.dtf_courier_handover_reject(p_id bigint, p_note text default null)
returns void language plpgsql security definer set search_path to 'public' as $$
declare h dtf_courier_handovers;
begin
  if not dtf_is_staff_admin() then raise exception 'غير مسموح'; end if;
  update dtf_courier_handovers set status = 'rejected', decided_by = auth.uid(), decided_at = now(), note = coalesce(nullif(trim(p_note), ''), note)
  where id = p_id and status = 'pending' returning * into h;
  if h.id is null then raise exception 'الطلب غير موجود أو عولج'; end if;
  insert into dtf_notifications (user_id, title, body) values (h.courier_id, 'لم يُؤكَّد استلام ' || h.amount || ' دج', coalesce(nullif(trim(p_note), ''), 'راجع المسيّر'));
end $$;

-- Toute réception enregistrée (caisse ou trésorerie) confirme les demandes en attente du livreur, dans l'ordre, jusqu'au montant reçu.
create or replace function public.dtf_courier_settlement_close_handovers()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare h record; left_amt numeric := new.amount;
begin
  for h in select * from dtf_courier_handovers where courier_id = new.courier_id and status = 'pending' order by created_at loop
    exit when h.amount > left_amt + 0.001;
    update dtf_courier_handovers set status = 'confirmed', decided_by = new.received_by, decided_at = now(), settlement_id = new.id where id = h.id;
    left_amt := left_amt - h.amount;
  end loop;
  return new;
end $$;
drop trigger if exists dtf_courier_settlement_close on public.dtf_courier_settlements;
create trigger dtf_courier_settlement_close after insert on public.dtf_courier_settlements for each row execute function public.dtf_courier_settlement_close_handovers();

create or replace function public.dtf_courier_my()
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare d date := (now() at time zone 'Africa/Algiers')::date; u uuid := auth.uid(); wd int; wf int;
begin
  if not dtf_is_courier() then raise exception 'هذا الحساب ليس حساب موزّع'; end if;
  select count(*) into wd from dtf_orders where courier_id = u and status = 'delivered' and (courier_done_at at time zone 'Africa/Algiers')::date > d - 7;
  select count(*) into wf from dtf_order_events e where e.actor_id = u and (e.note like 'لم يتم التسليم%' or e.note like 'أُجّلت%') and (e.created_at at time zone 'Africa/Algiers')::date > d - 7;
  return jsonb_build_object(
    'name', (select full_name from dtf_profiles where id = u),
    'balance', dtf_courier_balance(u),
    'pending_handover', coalesce((select sum(amount) from dtf_courier_handovers where courier_id = u and status = 'pending'), 0),
    'today_delivered', (select count(*) from dtf_orders where courier_id = u and status = 'delivered' and (courier_done_at at time zone 'Africa/Algiers')::date = d),
    'today_collected', (select coalesce(sum(courier_collected), 0) from dtf_orders where courier_id = u and status = 'delivered' and (courier_done_at at time zone 'Africa/Algiers')::date = d),
    'today_handed', (select coalesce(sum(amount), 0) from dtf_courier_settlements where courier_id = u and (created_at at time zone 'Africa/Algiers')::date = d),
    'week_delivered', wd, 'week_failed', wf,
    'success_rate', case when wd + wf = 0 then null else round(100.0 * wd / (wd + wf)) end,
    'orders', coalesce((select jsonb_agg(dtf_courier_card(id) order by case courier_state when 'arrived' then 0 when 'picked' then 1 else 2 end, courier_postponed_to nulls first, ship_commune, courier_assigned_at)
      from dtf_orders where courier_id = u and courier_state in ('assigned','picked','arrived')), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(dtf_courier_card(id) order by courier_done_at desc) from (select id, courier_done_at from dtf_orders where courier_id = u and status = 'delivered' order by courier_done_at desc limit 40) h), '[]'::jsonb),
    'settlements', coalesce((select jsonb_agg(jsonb_build_object('amount', amount, 'note', note, 'created_at', created_at) order by created_at desc) from (select * from dtf_courier_settlements where courier_id = u order by created_at desc limit 20) s), '[]'::jsonb),
    'handovers', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'amount', amount, 'note', note, 'status', status, 'created_at', created_at) order by created_at desc) from (select * from dtf_courier_handovers where courier_id = u order by created_at desc limit 20) h), '[]'::jsonb),
    'days', coalesce((select jsonb_agg(jsonb_build_object('day', g.day,
        'delivered', (select count(*) from dtf_orders where courier_id = u and status = 'delivered' and (courier_done_at at time zone 'Africa/Algiers')::date = g.day),
        'collected', (select coalesce(sum(courier_collected), 0) from dtf_orders where courier_id = u and status = 'delivered' and (courier_done_at at time zone 'Africa/Algiers')::date = g.day),
        'handed', (select coalesce(sum(amount), 0) from dtf_courier_settlements where courier_id = u and (created_at at time zone 'Africa/Algiers')::date = g.day)) order by g.day desc)
      from (select (d - i) as day from generate_series(0, 13) i) g), '[]'::jsonb));
end $$;

-- Tableau des livreurs (gérant) : + demandes de remise en attente.
do $mig$
declare src text;
begin
  src := pg_get_functiondef('public.dtf_courier_board()'::regprocedure);
  if position('pending_handover' in src) = 0 then
    src := regexp_replace(src, '''balance'',\s*dtf_courier_balance\(p\.id\),',
      '''balance'', dtf_courier_balance(p.id), ''pending_handover'', coalesce((select sum(h.amount) from dtf_courier_handovers h where h.courier_id = p.id and h.status = ''pending''), 0), ''handovers'', coalesce((select jsonb_agg(jsonb_build_object(''id'', h.id, ''amount'', h.amount, ''note'', h.note, ''created_at'', h.created_at) order by h.created_at) from dtf_courier_handovers h where h.courier_id = p.id and h.status = ''pending''), ''[]''::jsonb),');
    execute src;
  end if;
end $mig$;

revoke all on function public.dtf_courier_handover_request(numeric, text) from public, anon;
revoke all on function public.dtf_courier_handover_reject(bigint, text) from public, anon;
revoke all on function public.dtf_courier_settlement_close_handovers() from public, anon, authenticated;
grant execute on function public.dtf_courier_handover_request(numeric, text) to authenticated;
grant execute on function public.dtf_courier_handover_reject(bigint, text) to authenticated;
