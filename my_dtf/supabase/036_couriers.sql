-- 036 : Livreurs de l'atelier (Alger, Blida…) — affectation, suivi, encaissement et argent détenu.
-- Prérequis : 035 (valeur 'courier' ajoutée à dtf_role).

alter table public.dtf_orders
  add column if not exists courier_id uuid references public.dtf_profiles(id),
  add column if not exists courier_state text check (courier_state in ('assigned','picked','arrived','failed')),
  add column if not exists courier_assigned_at timestamptz,
  add column if not exists courier_picked_at timestamptz,
  add column if not exists courier_arrived_at timestamptz,
  add column if not exists courier_done_at timestamptz,
  add column if not exists courier_collected numeric(12,2),
  add column if not exists courier_fail_reason text,
  add column if not exists courier_attempts integer not null default 0;
create index if not exists dtf_orders_courier_idx on public.dtf_orders(courier_id) where courier_id is not null;

create table if not exists public.dtf_courier_settlements (
  id bigserial primary key,
  courier_id uuid not null references public.dtf_profiles(id),
  amount numeric(12,2) not null check (amount > 0),
  note text,
  received_by uuid references public.dtf_profiles(id),
  created_at timestamptz not null default now()
);
alter table public.dtf_courier_settlements enable row level security;
drop policy if exists "dtf versements livreur lecture" on public.dtf_courier_settlements;
create policy "dtf versements livreur lecture" on public.dtf_courier_settlements for select to authenticated
  using (dtf_is_staff_admin() or courier_id = (select auth.uid()));
grant select on public.dtf_courier_settlements to authenticated;
grant all on public.dtf_courier_settlements to service_role;
grant usage, select on sequence public.dtf_courier_settlements_id_seq to authenticated, service_role;

-- Argent détenu par un livreur = encaissé sur ses livraisons − versé à l'atelier
create or replace function public.dtf_courier_balance(p_courier uuid)
returns numeric language sql stable security definer set search_path to 'public'
as $$
  select coalesce((select sum(courier_collected) from dtf_orders where courier_id = p_courier and status = 'delivered' and courier_collected is not null), 0)
       - coalesce((select sum(amount) from dtf_courier_settlements where courier_id = p_courier), 0)
$$;

-- Fiche commande pour le livreur et l'atelier
create or replace function public.dtf_courier_card(p_order uuid)
returns jsonb language sql stable security definer set search_path to 'public'
as $$
  select jsonb_build_object(
    'id', o.id, 'code', o.code, 'status', o.status, 'courier_state', o.courier_state,
    'courier_id', o.courier_id, 'courier_name', (select full_name from dtf_profiles where id = o.courier_id),
    'delivery_mode', o.delivery_mode,
    'name', coalesce(o.ship_name, p.full_name), 'phone', coalesce(o.ship_phone, p.phone),
    'wilaya', coalesce((select ar from dtf_wilayas w where w.code = o.ship_wilaya_code), o.ship_wilaya),
    'wilaya_code', o.ship_wilaya_code, 'commune', o.ship_commune, 'address', o.ship_address,
    'billed_meters', o.billed_meters, 'total', coalesce(o.print_amount,0) + coalesce(o.delivery_fee,0),
    'paid', coalesce(o.amount_paid,0),
    'to_collect', greatest(coalesce(o.print_amount,0) + coalesce(o.delivery_fee,0) - coalesce(o.amount_paid,0), 0),
    'collected', o.courier_collected, 'fail_reason', o.courier_fail_reason, 'attempts', o.courier_attempts,
    'note', o.client_note,
    'assigned_at', o.courier_assigned_at, 'picked_at', o.courier_picked_at, 'arrived_at', o.courier_arrived_at, 'done_at', o.courier_done_at,
    'updated_at', o.updated_at)
  from dtf_orders o join dtf_profiles p on p.id = o.client_id
  where o.id = p_order
$$;
revoke all on function public.dtf_courier_card(uuid), public.dtf_courier_balance(uuid) from public, anon, authenticated;

create or replace function public.dtf_is_courier()
returns boolean language sql stable set search_path to 'public'
as $$ select coalesce(dtf_my_role() = 'courier', false) $$;

-- ===== Atelier (admin / gérant) =====
create or replace function public.dtf_courier_assign(p_order uuid, p_courier uuid)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare o dtf_orders;
begin
  if not dtf_is_staff_admin() then raise exception 'غير مسموح'; end if;
  perform dtf_require_shift();
  select * into o from dtf_orders where id = p_order for update;
  if o.id is null then raise exception 'طلبية غير موجودة'; end if;
  if p_courier is null then
    if o.courier_state is distinct from 'assigned' then raise exception 'لا يمكن سحب الطلبية بعد أن استلمها الموزّع'; end if;
    update dtf_orders set courier_id = null, courier_state = null, courier_assigned_at = null where id = p_order;
    return dtf_courier_card(p_order);
  end if;
  if not exists (select 1 from dtf_profiles where id = p_courier and role = 'courier' and active) then raise exception 'موزّع غير موجود'; end if;
  if o.delivery_mode = 'pickup' then raise exception 'هذه طلبية استلام من الورشة'; end if;
  if o.status <> 'printed' or coalesce(o.courier_state, 'failed') not in ('assigned', 'failed') then
    raise exception 'الطلبية يجب أن تكون مطبوعة وغير مسلّمة لموزّع آخر';
  end if;
  update dtf_orders set courier_id = p_courier, courier_state = 'assigned', courier_assigned_at = now(),
         courier_picked_at = null, courier_arrived_at = null, courier_done_at = null, carrier = 'livreur'
   where id = p_order;
  insert into dtf_order_events (order_id, actor_id, from_status, to_status, note)
  values (p_order, auth.uid(), o.status, o.status, 'أُسندت للموزّع ' || (select full_name from dtf_profiles where id = p_courier));
  insert into dtf_notifications (user_id, order_id, title, body)
  values (p_courier, p_order, 'طلبية جديدة للتوصيل #' || o.code, coalesce(o.ship_commune, '') || ' · ' || coalesce(o.ship_name, ''));
  begin perform nexus_push_private.personal_event(p_courier, 'pro', 'courier_task'); exception when others then null; end;
  return dtf_courier_card(p_order);
end $$;

create or replace function public.dtf_courier_board()
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$
declare d date := (now() at time zone 'Africa/Algiers')::date;
begin
  if not dtf_is_staff_admin() then raise exception 'غير مسموح'; end if;
  return jsonb_build_object(
    'couriers', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.full_name, 'phone', p.phone, 'active', p.active,
        'balance', dtf_courier_balance(p.id),
        'today_delivered', (select count(*) from dtf_orders o where o.courier_id = p.id and o.status = 'delivered' and (o.courier_done_at at time zone 'Africa/Algiers')::date = d),
        'today_collected', (select coalesce(sum(courier_collected), 0) from dtf_orders o where o.courier_id = p.id and o.status = 'delivered' and (o.courier_done_at at time zone 'Africa/Algiers')::date = d),
        'today_failed', (select count(*) from dtf_order_events e where e.actor_id = p.id and e.note like 'لم يتم التسليم%' and (e.created_at at time zone 'Africa/Algiers')::date = d),
        'orders', coalesce((select jsonb_agg(dtf_courier_card(o.id) order by o.courier_assigned_at)
                   from dtf_orders o where o.courier_id = p.id and o.courier_state in ('assigned','picked','arrived')), '[]'::jsonb)
      ) order by p.full_name) from dtf_profiles p where p.role = 'courier'), '[]'::jsonb),
    'ready', coalesce((select jsonb_agg(dtf_courier_card(o.id) order by (o.ship_wilaya_code in (9, 16)) desc, o.updated_at)
               from dtf_orders o where o.status = 'printed' and o.delivery_mode <> 'pickup'
                 and (o.courier_state is null or o.courier_state = 'failed')), '[]'::jsonb),
    'settlements', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'courier', (select full_name from dtf_profiles where id = s.courier_id),
                   'amount', s.amount, 'note', s.note, 'by', (select full_name from dtf_profiles where id = s.received_by), 'created_at', s.created_at) order by s.created_at desc)
               from (select * from dtf_courier_settlements order by created_at desc limit 30) s), '[]'::jsonb));
end $$;

create or replace function public.dtf_courier_settle(p_courier uuid, p_amount numeric, p_note text default null)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare bal numeric;
begin
  if not dtf_is_staff_admin() then raise exception 'غير مسموح'; end if;
  perform dtf_require_shift();
  bal := dtf_courier_balance(p_courier);
  if p_amount is null or p_amount <= 0 then raise exception 'المبلغ غير صحيح'; end if;
  if p_amount > bal + 0.001 then raise exception 'المبلغ أكبر مما عند الموزّع (%)', bal; end if;
  insert into dtf_courier_settlements (courier_id, amount, note, received_by) values (p_courier, round(p_amount, 2), nullif(trim(coalesce(p_note,'')), ''), auth.uid());
  insert into dtf_notifications (user_id, title, body) values (p_courier, 'تم استلام المال منك', round(p_amount, 2) || ' دج');
  return jsonb_build_object('balance', dtf_courier_balance(p_courier));
end $$;

-- ===== Livreur =====
create or replace function public.dtf_courier_my()
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$
declare d date := (now() at time zone 'Africa/Algiers')::date; u uuid := auth.uid();
begin
  if not dtf_is_courier() then raise exception 'هذا الحساب ليس حساب موزّع'; end if;
  return jsonb_build_object(
    'name', (select full_name from dtf_profiles where id = u),
    'balance', dtf_courier_balance(u),
    'today_delivered', (select count(*) from dtf_orders where courier_id = u and status = 'delivered' and (courier_done_at at time zone 'Africa/Algiers')::date = d),
    'today_collected', (select coalesce(sum(courier_collected), 0) from dtf_orders where courier_id = u and status = 'delivered' and (courier_done_at at time zone 'Africa/Algiers')::date = d),
    'orders', coalesce((select jsonb_agg(dtf_courier_card(id) order by case courier_state when 'arrived' then 0 when 'picked' then 1 else 2 end, courier_assigned_at)
               from dtf_orders where courier_id = u and courier_state in ('assigned','picked','arrived')), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(dtf_courier_card(id) order by courier_done_at desc)
               from (select id, courier_done_at from dtf_orders where courier_id = u and status = 'delivered' order by courier_done_at desc limit 40) h), '[]'::jsonb),
    'settlements', coalesce((select jsonb_agg(jsonb_build_object('amount', amount, 'note', note, 'created_at', created_at) order by created_at desc)
               from (select * from dtf_courier_settlements where courier_id = u order by created_at desc limit 20) s), '[]'::jsonb));
end $$;

create or replace function public.dtf_courier_step(p_order uuid, p_step text, p_amount numeric default null, p_reason text default null)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare o dtf_orders; due numeric; who text;
begin
  if not dtf_is_courier() then raise exception 'هذا الحساب ليس حساب موزّع'; end if;
  select * into o from dtf_orders where id = p_order for update;
  if o.id is null or o.courier_id is distinct from auth.uid() then raise exception 'هذه الطلبية ليست مسندة إليك'; end if;
  who := (select full_name from dtf_profiles where id = auth.uid());
  if p_step = 'pick' then
    if o.courier_state <> 'assigned' or o.status <> 'printed' then raise exception 'استلمت هذه الطلبية من قبل'; end if;
    update dtf_orders set status = 'shipped', courier_state = 'picked', courier_picked_at = now(), carrier = 'livreur', shipped_at = now() where id = p_order;
  elsif p_step = 'arrive' then
    if o.courier_state not in ('picked', 'arrived') then raise exception 'استلم الطلبية من الورشة أولاً'; end if;
    update dtf_orders set courier_state = 'arrived', courier_arrived_at = now() where id = p_order;
    insert into dtf_notifications (user_id, order_id, title, body) values (o.client_id, p_order, '#' || o.code || ' — الموزّع أمام بابك', 'موزّع الورشة ' || coalesce(who, '') || ' وصل لتسليم طلبيتك');
    begin perform nexus_push_private.personal_event(o.client_id, 'client', 'courier_here'); exception when others then null; end;
  elsif p_step = 'deliver' then
    if o.courier_state not in ('picked', 'arrived') then raise exception 'استلم الطلبية من الورشة أولاً'; end if;
    due := greatest(coalesce(o.print_amount,0) + coalesce(o.delivery_fee,0) - coalesce(o.amount_paid,0), 0);
    if p_amount is null or p_amount < 0 then raise exception 'اكتب المبلغ الذي قبضته'; end if;
    if p_amount > due + 0.001 then raise exception 'المبلغ أكبر من المطلوب (%)', due; end if;
    update dtf_orders set status = 'delivered', courier_state = null, courier_done_at = now(), courier_collected = round(p_amount, 2),
           amount_paid = coalesce(amount_paid, 0) + round(p_amount, 2), courier_fail_reason = null where id = p_order;
    insert into dtf_order_events (order_id, actor_id, from_status, to_status, note)
    values (p_order, auth.uid(), 'shipped', 'shipped', 'قبض الموزّع ' || round(p_amount, 2) || ' دج' || case when p_amount < due then ' (بقي ' || round(due - p_amount, 2) || ' دج)' else '' end);
  elsif p_step = 'fail' then
    if o.courier_state not in ('assigned', 'picked', 'arrived') then raise exception 'حالة غير صحيحة'; end if;
    if length(trim(coalesce(p_reason, ''))) < 2 then raise exception 'اكتب سبب عدم التسليم'; end if;
    update dtf_orders set status = 'printed', courier_state = 'failed', courier_id = null, courier_fail_reason = trim(p_reason),
           courier_attempts = courier_attempts + 1, courier_picked_at = null, courier_arrived_at = null where id = p_order;
    insert into dtf_order_events (order_id, actor_id, from_status, to_status, note)
    values (p_order, auth.uid(), o.status, 'printed', 'لم يتم التسليم: ' || trim(p_reason));
    insert into dtf_notifications (user_id, order_id, title, body)
    select id, p_order, 'لم يتم تسليم #' || o.code, coalesce(who, '') || ': ' || trim(p_reason) from dtf_profiles where role in ('admin', 'manager') and active;
    insert into dtf_notifications (user_id, order_id, title, body) values (o.client_id, p_order, '#' || o.code || ' — لم يتم التسليم اليوم', 'سيتصل بك فريق الورشة لتحديد موعد جديد');
  else
    raise exception 'خطوة غير معروفة';
  end if;
  return dtf_courier_card(p_order);
end $$;

-- Message client adapté quand la commande part avec un livreur de l'atelier
create or replace function public.dtf_on_order_change()
returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  if tg_op = 'INSERT' then
    insert into dtf_order_events (order_id, actor_id, to_status, note) values (new.id, auth.uid(), new.status, 'création');
    return null;
  end if;
  if new.status is distinct from old.status then
    insert into dtf_order_events (order_id, actor_id, from_status, to_status) values (new.id, auth.uid(), old.status, new.status);
    if new.status = 'shipped' and new.carrier = 'livreur' then
      insert into dtf_notifications (user_id, order_id, title, body)
      values (new.client_id, new.id, '#' || new.code || ' — طلبيتك مع موزّع الورشة', 'ستُسلَّم اليوم');
    elsif new.status = 'printed' and old.status = 'shipped' and new.courier_state = 'failed' then
      null; -- message dédié envoyé par dtf_courier_step
    elsif new.status <> 'new' then
      insert into dtf_notifications (user_id, order_id, title) values (new.client_id, new.id, '#' || new.code || ' — ' || dtf_status_label(new.status));
    end if;
  end if;
  if new.print_amount is distinct from old.print_amount then
    insert into dtf_notifications (user_id, order_id, title, body)
    values (new.client_id, new.id, '#' || new.code || ' — تم تحديث السعر',
            'الأمتار الحقيقية: ' || new.billed_meters || ' م — السعر: ' || new.print_amount || ' دج');
  end if;
  return null;
end $function$;

-- Notifications « pro » aussi pour le comptoir et les livreurs
create or replace function nexus_push_private.personal_event(u uuid, a text, k text)
returns void language plpgsql set search_path to ''
as $function$
declare t text;
begin
 if u is null or not exists(select 1 from public.dtf_profiles p where p.id=u and p.active and ((a='client' and p.role='client') or (a='pro' and p.role in ('manager','designer','printer','counter','courier')))) then return; end if;
 insert into public.dtf_personal_push_events(user_id,app,kind) values(u,a,k);
 if not exists(select 1 from public.dtf_personal_push_devices d where d.user_id=u and d.app=a and d.updated_at>now()-interval '30 days') then return; end if;
 t:=gen_random_uuid()::text||gen_random_uuid()::text;
 insert into nexus_push_private.personal_tickets values(t,u,a,clock_timestamp()+interval '90 seconds');
 perform net.http_post(url:='https://rgvstogngayhbyvijrbd.supabase.co/functions/v1/dtf-personal-push',
 headers:=jsonb_build_object('Content-Type','application/json','x-nexus-dispatch',t),body:='{}'::jsonb,timeout_milliseconds:=10000);
end $function$;

revoke all on function public.dtf_courier_card(uuid), public.dtf_courier_balance(uuid) from public, anon, authenticated;
grant execute on function public.dtf_is_courier(), public.dtf_courier_assign(uuid, uuid), public.dtf_courier_board(),
  public.dtf_courier_settle(uuid, numeric, text), public.dtf_courier_my(), public.dtf_courier_step(uuid, text, numeric, text) to authenticated;
revoke execute on function public.dtf_courier_assign(uuid, uuid), public.dtf_courier_board(),
  public.dtf_courier_settle(uuid, numeric, text), public.dtf_courier_my(), public.dtf_courier_step(uuid, text, numeric, text) from public, anon;
grant all on function public.dtf_courier_card(uuid), public.dtf_courier_balance(uuid) to service_role;
