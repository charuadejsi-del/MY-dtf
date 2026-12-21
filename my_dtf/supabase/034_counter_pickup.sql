-- 034 : Comptoir (retrait à l'atelier) — code de retrait, paiements par versements, droit à la dette.
-- Prérequis : 033 (valeur 'counter' ajoutée à dtf_role).

alter table public.dtf_profiles add column if not exists credit_allowed boolean not null default false;
alter table public.dtf_orders add column if not exists pickup_code text unique;
alter table public.dtf_orders add column if not exists pickup_label_at timestamptz;

create table if not exists public.dtf_payments (
  id bigserial primary key,
  order_id uuid not null references public.dtf_orders(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  method text not null default 'cash' check (method in ('cash','transfer','other')),
  note text,
  received_by uuid references public.dtf_profiles(id),
  created_at timestamptz not null default now()
);
create index if not exists dtf_payments_order_idx on public.dtf_payments(order_id);
create index if not exists dtf_payments_day_idx on public.dtf_payments(created_at);
alter table public.dtf_payments enable row level security;

create or replace function public.dtf_is_counter()
returns boolean language sql stable set search_path to 'public'
as $$ select coalesce(dtf_my_role() in ('admin','manager','counter'), false) $$;

drop policy if exists "dtf paiements lecture" on public.dtf_payments;
create policy "dtf paiements lecture" on public.dtf_payments for select to authenticated
  using (dtf_is_counter() or exists (select 1 from dtf_orders o where o.id = order_id and o.client_id = (select auth.uid())));
grant select on public.dtf_payments to authenticated;
grant all on public.dtf_payments to service_role;
grant usage, select on sequence public.dtf_payments_id_seq to authenticated, service_role;

-- Pointage obligatoire aussi pour le comptoir
create or replace function public.dtf_require_shift()
returns void language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if dtf_my_role() in ('manager', 'designer', 'printer', 'counter') and dtf_open_shift(auth.uid()) is null then
    raise exception 'سجّل دخولك بالرمز السري أولاً';
  end if;
end $function$;

-- Code de retrait : 10 chiffres (lisible par toute douchette, insensible à la disposition du clavier)
create or replace function public.dtf_new_pickup_code()
returns text language plpgsql volatile set search_path to 'public'
as $$
declare c text;
begin
  loop
    c := lpad((floor(random() * 1e10))::bigint::text, 10, '0');
    exit when left(c, 1) <> '0' and not exists (select 1 from dtf_orders where pickup_code = c);
  end loop;
  return c;
end $$;

create or replace function public.dtf_pickup_code_trg()
returns trigger language plpgsql security definer set search_path to 'public'
as $$
begin
  if new.status = 'ready_pickup' and new.pickup_code is null then
    new.pickup_code := dtf_new_pickup_code();
  end if;
  return new;
end $$;
drop trigger if exists dtf_pickup_code on public.dtf_orders;
create trigger dtf_pickup_code before insert or update of status on public.dtf_orders
  for each row execute function public.dtf_pickup_code_trg();
update public.dtf_orders set pickup_code = dtf_new_pickup_code() where status = 'ready_pickup' and pickup_code is null;

-- Vue JSON d'une commande pour le comptoir
create or replace function public.dtf_counter_card(p_order uuid)
returns jsonb language sql stable security definer set search_path to 'public'
as $$
  select jsonb_build_object(
    'id', o.id, 'code', o.code, 'status', o.status, 'delivery_mode', o.delivery_mode,
    'pickup_code', o.pickup_code, 'pickup_label_at', o.pickup_label_at,
    'billed_meters', o.billed_meters, 'price_per_meter', o.price_per_meter,
    'print_amount', o.print_amount, 'delivery_fee', o.delivery_fee,
    'total', coalesce(o.print_amount,0) + coalesce(o.delivery_fee,0),
    'paid', coalesce(o.amount_paid,0),
    'remaining', greatest(coalesce(o.print_amount,0) + coalesce(o.delivery_fee,0) - coalesce(o.amount_paid,0), 0),
    'client_note', o.client_note, 'created_at', o.created_at, 'updated_at', o.updated_at,
    'client_id', p.id, 'client_name', p.full_name, 'client_phone', p.phone, 'credit_allowed', p.credit_allowed,
    'payments', coalesce((select jsonb_agg(jsonb_build_object('id', y.id, 'amount', y.amount, 'method', y.method, 'note', y.note,
                 'created_at', y.created_at, 'by', (select full_name from dtf_profiles where id = y.received_by)) order by y.created_at)
               from dtf_payments y where y.order_id = o.id), '[]'::jsonb))
  from dtf_orders o join dtf_profiles p on p.id = o.client_id
  where o.id = p_order
$$;
revoke all on function public.dtf_counter_card(uuid) from public, anon, authenticated;

create or replace function public.dtf_counter_lookup(p_code text)
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$
declare c text := regexp_replace(coalesce(p_code,''), '[^0-9]', '', 'g'); oid uuid;
begin
  if not dtf_is_counter() then raise exception 'غير مسموح'; end if;
  if length(c) = 0 then raise exception 'رمز فارغ'; end if;
  select id into oid from dtf_orders where pickup_code = c;
  if oid is null and length(c) <= 7 then
    select id into oid from dtf_orders where code::text = c and delivery_mode = 'pickup';
  end if;
  if oid is null then raise exception 'لا توجد طلبية بهذا الرمز'; end if;
  return dtf_counter_card(oid);
end $$;

create or replace function public.dtf_counter_orders()
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$
begin
  if not dtf_is_counter() then raise exception 'غير مسموح'; end if;
  return coalesce((select jsonb_agg(dtf_counter_card(o.id) order by o.updated_at desc)
    from dtf_orders o
    where o.delivery_mode = 'pickup'
      and (o.status = 'ready_pickup'
           or (o.status = 'delivered' and coalesce(o.print_amount,0) + coalesce(o.delivery_fee,0) - coalesce(o.amount_paid,0) > 0))), '[]'::jsonb);
end $$;

create or replace function public.dtf_counter_pay(p_order uuid, p_amount numeric, p_method text default 'cash', p_note text default null)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare o dtf_orders; rem numeric; pid bigint;
begin
  if not dtf_is_counter() then raise exception 'غير مسموح'; end if;
  perform dtf_require_shift();
  select * into o from dtf_orders where id = p_order for update;
  if o.id is null or o.delivery_mode <> 'pickup' then raise exception 'ليست طلبية استلام من الورشة'; end if;
  if o.status not in ('ready_pickup','delivered') then raise exception 'الطلبية ليست جاهزة للاستلام بعد'; end if;
  rem := coalesce(o.print_amount,0) + coalesce(o.delivery_fee,0) - coalesce(o.amount_paid,0);
  if p_amount is null or p_amount <= 0 then raise exception 'المبلغ غير صحيح'; end if;
  if p_amount > rem + 0.001 then raise exception 'المبلغ أكبر من المتبقي (%)', rem; end if;
  insert into dtf_payments (order_id, amount, method, note, received_by)
  values (p_order, round(p_amount, 2), coalesce(nullif(p_method,''), 'cash'), nullif(trim(coalesce(p_note,'')), ''), auth.uid())
  returning id into pid;
  update dtf_orders set amount_paid = coalesce(amount_paid,0) + round(p_amount, 2) where id = p_order;
  insert into dtf_order_events (order_id, actor_id, from_status, to_status, note)
  values (p_order, auth.uid(), o.status, o.status, 'دفع ' || round(p_amount, 2) || ' دج');
  return dtf_counter_card(p_order) || jsonb_build_object('payment_id', pid, 'payment_amount', round(p_amount, 2));
end $$;

create or replace function public.dtf_counter_deliver(p_order uuid)
returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare o dtf_orders; rem numeric; ok boolean;
begin
  if not dtf_is_counter() then raise exception 'غير مسموح'; end if;
  perform dtf_require_shift();
  select * into o from dtf_orders where id = p_order for update;
  if o.id is null or o.delivery_mode <> 'pickup' then raise exception 'ليست طلبية استلام من الورشة'; end if;
  if o.status <> 'ready_pickup' then raise exception 'الطلبية ليست في حالة «جاهزة للاستلام»'; end if;
  rem := coalesce(o.print_amount,0) + coalesce(o.delivery_fee,0) - coalesce(o.amount_paid,0);
  select credit_allowed into ok from dtf_profiles where id = o.client_id;
  if rem > 0.001 and not coalesce(ok, false) then
    raise exception 'بقي % دج — هذا الزبون غير مسموح له بالدَّين (يتطلب موافقة المدير)', round(rem, 2);
  end if;
  update dtf_orders set status = 'delivered' where id = p_order;
  return dtf_counter_card(p_order);
end $$;

create or replace function public.dtf_counter_label_printed(p_order uuid)
returns void language plpgsql security definer set search_path to 'public'
as $$
begin
  if not dtf_is_counter() then raise exception 'غير مسموح'; end if;
  update dtf_orders set pickup_label_at = now() where id = p_order and delivery_mode = 'pickup';
end $$;

create or replace function public.dtf_counter_today(p_day date default null)
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $$
declare d date := coalesce(p_day, (now() at time zone 'Africa/Algiers')::date);
begin
  if not dtf_is_counter() then raise exception 'غير مسموح'; end if;
  return jsonb_build_object(
    'day', d,
    'collected', coalesce((select sum(amount) from dtf_payments where (created_at at time zone 'Africa/Algiers')::date = d), 0),
    'payments', (select count(*) from dtf_payments where (created_at at time zone 'Africa/Algiers')::date = d),
    'by_method', coalesce((select jsonb_object_agg(method, s) from (select method, sum(amount) s from dtf_payments
                  where (created_at at time zone 'Africa/Algiers')::date = d group by method) x), '{}'::jsonb),
    'delivered', (select count(*) from dtf_order_events e join dtf_orders o on o.id = e.order_id
                  where e.to_status = 'delivered' and e.from_status is distinct from 'delivered' and o.delivery_mode = 'pickup'
                    and (e.created_at at time zone 'Africa/Algiers')::date = d),
    'waiting', (select count(*) from dtf_orders where delivery_mode = 'pickup' and status = 'ready_pickup'),
    'debts_total', coalesce((select sum(coalesce(print_amount,0) + coalesce(delivery_fee,0) - coalesce(amount_paid,0)) from dtf_orders
                  where delivery_mode = 'pickup' and status = 'delivered' and coalesce(print_amount,0) + coalesce(delivery_fee,0) - coalesce(amount_paid,0) > 0), 0),
    'debts_count', (select count(*) from dtf_orders where delivery_mode = 'pickup' and status = 'delivered'
                  and coalesce(print_amount,0) + coalesce(delivery_fee,0) - coalesce(amount_paid,0) > 0));
end $$;

create or replace function public.dtf_set_credit_allowed(p_client uuid, p_allowed boolean)
returns void language plpgsql security definer set search_path to 'public'
as $$
begin
  if dtf_my_role() is distinct from 'admin' then raise exception 'هذه العملية خاصة بالمدير'; end if;
  update dtf_profiles set credit_allowed = coalesce(p_allowed, false) where id = p_client and role = 'client';
  if not found then raise exception 'زبون غير موجود'; end if;
end $$;

-- Un client ne peut pas s'accorder lui-même le droit à la dette
create or replace function public.dtf_guard_credit()
returns trigger language plpgsql security definer set search_path to 'public'
as $$
begin
  if new.credit_allowed is distinct from old.credit_allowed and dtf_my_role() is distinct from 'admin'
     and coalesce(current_setting('role', true), '') <> 'service_role' and auth.uid() is not null then
    raise exception 'هذه العملية خاصة بالمدير';
  end if;
  return new;
end $$;
drop trigger if exists dtf_guard_credit on public.dtf_profiles;
create trigger dtf_guard_credit before update of credit_allowed on public.dtf_profiles
  for each row execute function public.dtf_guard_credit();

revoke all on function public.dtf_new_pickup_code(), public.dtf_pickup_code_trg(), public.dtf_guard_credit() from public, anon, authenticated;
grant execute on function public.dtf_is_counter(), public.dtf_counter_lookup(text), public.dtf_counter_orders(),
  public.dtf_counter_pay(uuid, numeric, text, text), public.dtf_counter_deliver(uuid), public.dtf_counter_label_printed(uuid),
  public.dtf_counter_today(date), public.dtf_set_credit_allowed(uuid, boolean) to authenticated;
revoke execute on function public.dtf_counter_lookup(text), public.dtf_counter_orders(),
  public.dtf_counter_pay(uuid, numeric, text, text), public.dtf_counter_deliver(uuid), public.dtf_counter_label_printed(uuid),
  public.dtf_counter_today(date), public.dtf_set_credit_allowed(uuid, boolean) from public, anon;
grant all on function public.dtf_counter_card(uuid) to service_role;
